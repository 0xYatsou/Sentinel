import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncRequest } from '@sentinel/adapters/sync';
import {
  DEFAULT_ALERT_SETTINGS,
  INTERVAL_MS,
  defaultAlertRules,
  type AlertCondition,
  type AlertRule,
} from '@sentinel/core';
import { app } from '../app.ts';
import type { Env } from '../env.ts';
import { synchronise } from '../store.ts';
import { testDatabase } from '../testDb.ts';
import { runPass } from './pass.ts';

const MINUTE = 60_000;
const T0 = Date.UTC(2026, 11, 14, 12, 0, 10);
const { channels, quiet } = DEFAULT_ALERT_SETTINGS;
const SETTINGS = { channels, quiet, pausedUntil: null, timeZone: 'Europe/Paris' };

let db: D1Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await testDatabase());
}, 30_000);
afterAll(() => close());

/** Marché simulé : prix constant, modifiable pendant le test. */
let price = 100;
let now = T0;
let down = false;
const calls: { type: string; interval?: string; bars: number }[] = [];

beforeEach(async () => {
  price = 100;
  now = T0;
  down = false;
  calls.length = 0;
  await db.batch([
    db.prepare('DELETE FROM documents'),
    db.prepare('DELETE FROM alerts'),
    db.prepare('DELETE FROM rule_checks'),
    db.prepare('DELETE FROM feeds'),
    db.prepare(
      "UPDATE watch SET started_at = 0, checked_at = NULL, failing = 0, gaps = '[]', usage = '{}'",
    ),
  ]);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      if (down) throw new TypeError('réseau');
      if (!input.includes('hyperliquid')) return new Response('refusé', { status: 503 });
      const body = JSON.parse(String(init?.body));
      if (body.type !== 'candleSnapshot') {
        calls.push({ type: body.type, bars: 0 });
        return Response.json({});
      }
      const { coin, interval, startTime } = body.req as {
        coin: string;
        interval: keyof typeof INTERVAL_MS;
        startTime: number;
      };
      const ms = INTERVAL_MS[interval];
      const first = Math.floor(startTime / ms) * ms;
      const bars = Array.from({ length: Math.floor((now - first) / ms) + 1 }, (_, i) => {
        const t = first + i * ms;
        const p = String(price);
        return { t, T: t + ms - 1, s: coin, i: interval, o: p, h: p, l: p, c: p, v: '1', n: 1 };
      });
      calls.push({ type: body.type, interval, bars: bars.length });
      return Response.json(bars);
    }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.useFakeTimers({ now, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const at = (t: number) => {
  now = t;
  vi.setSystemTime(t);
  return runPass(db, t);
};
const request = (patch: Partial<SyncRequest> = {}): SyncRequest => ({
  known: { rules: 0, settings: 0, alerts: 0 },
  alerts: [],
  readUntil: null,
  clearUntil: null,
  ...patch,
});
const rule = (id: string, coin: string, conditions: AlertCondition[]): AlertRule => ({
  id,
  name: id,
  enabled: true,
  priority: 'important',
  market: { exchange: 'hyperliquid', kind: 'perp', coin, base: coin, quote: 'USDC' },
  combine: 'all',
  conditions,
  cooldown: 0,
  revision: 1,
});
const above = rule('prix', 'BTC', [{ type: 'price', side: 'above', value: 150 }]);

describe('passage de surveillance', () => {
  it('alerte une seule fois au franchissement, avec le prix constaté', async () => {
    await synchronise(db, request({ rules: [above], settings: SETTINGS }));
    expect(await at(T0)).toMatchObject({ checked: 1, alerts: 0 });
    price = 160;
    expect(await at(T0 + MINUTE)).toMatchObject({ alerts: 1 });
    expect(await at(T0 + 2 * MINUTE)).toMatchObject({ alerts: 0 });
    const { alerts, watch } = await synchronise(db, request());
    expect(alerts).toHaveLength(1);
    expect(alerts?.[0]).toMatchObject({ ruleId: 'prix', late: false, read: false, muted: null });
    expect(alerts?.[0]?.lines.at(-1)?.text).toMatch(/Dernier échange : 160.* USDC/);
    expect(watch).toMatchObject({ checkedAt: T0 + 2 * MINUTE, failing: false });
    expect(watch.rules['prix']?.state).toBe('met');
  });

  it('ne lance pas deux passages en même temps', async () => {
    const both = await Promise.all([runPass(db, T0), runPass(db, T0)]);
    expect(both.filter((r) => r === null)).toHaveLength(1);
  });

  it('étale les historiques complets, puis ne demande que les bougies manquantes', async () => {
    await synchronise(db, request({ rules: defaultAlertRules(), settings: SETTINGS }));
    const waiting: number[] = [];
    for (let i = 0; i < 8; i++) {
      const before = calls.filter((c) => c.bars > 50).length;
      waiting.push((await at(T0 + i * MINUTE))?.waiting ?? -1);
      expect(calls.filter((c) => c.bars > 50).length - before).toBeLessThanOrEqual(2);
    }
    expect(waiting[0]).toBeGreaterThan(0);
    expect(waiting.at(-1)).toBe(0);
    expect(calls.filter((c) => c.type === 'candleSnapshot')).toHaveLength(8);
    calls.length = 0;
    await at(T0 + 30 * MINUTE);
    expect(calls).toHaveLength(0);
    await at(T0 + 61 * MINUTE);
    expect(calls.map((c) => c.interval)).toEqual(['1h', '1h', '1h', '1h']);
    expect(Math.max(...calls.map((c) => c.bars))).toBeLessThan(6);
    const { watch } = await synchronise(db, request());
    expect(watch.rules['default:cross:BTC']?.lines.every((l) => !l.blocked)).toBe(true);
    // Le briefing reste au navigateur.
    expect(watch.rules['default:briefing']).toBeUndefined();
  });

  it('signale une interruption et une alerte constatée après elle', async () => {
    await synchronise(db, request({ rules: [above], settings: SETTINGS }));
    await at(T0);
    price = 160;
    await at(T0 + 30 * MINUTE);
    const { alerts, watch } = await synchronise(db, request());
    expect(alerts?.[0]?.late).toBe(true);
    expect(watch.gaps).toEqual([{ from: T0, to: T0 + 30 * MINUTE }]);
  });

  it('ne compte pas un passage sans réponse comme un contrôle réussi', async () => {
    await synchronise(db, request({ rules: [above], settings: SETTINGS }));
    await at(T0);
    down = true;
    expect(await at(T0 + MINUTE)).toMatchObject({ alerts: 0, failed: 1 });
    const { watch } = await synchronise(db, request());
    expect(watch).toMatchObject({ checkedAt: T0, failing: true });
    expect(watch.rules['prix']).toMatchObject({ state: 'blocked' });
  });

  it('oublie une règle supprimée et ses relevés', async () => {
    await synchronise(db, request({ rules: [above, ...defaultAlertRules()], settings: SETTINGS }));
    await at(T0);
    await synchronise(db, request({ known: { rules: 1, settings: 1, alerts: 0 }, rules: [] }));
    await at(T0 + MINUTE);
    const left = await db
      .prepare('SELECT (SELECT COUNT(*) FROM feeds) + (SELECT COUNT(*) FROM rule_checks) AS n')
      .first<{ n: number }>();
    expect(left?.n).toBe(0);
  });
});

describe('synchronisation', () => {
  it('refuse une écriture partie d’une ancienne version et rend la dernière', async () => {
    await synchronise(db, request({ rules: [above] }));
    const other = await synchronise(db, request({ rules: [] }));
    expect(other.revisions.rules).toBe(1);
    expect(other.rules).toEqual([above]);
    const next = await synchronise(
      db,
      request({ known: { rules: 1, settings: 0, alerts: 0 }, rules: [] }),
    );
    expect(next.revisions.rules).toBe(2);
    expect(next.rules).toBeUndefined();
  });

  it('partage lecture et effacement, sans le son propre à l’appareil', async () => {
    const record = {
      id: 'a',
      title: 't',
      lines: [],
      late: false,
      ruleId: 'r',
      rule: 'r',
      priority: 'info' as const,
      at: T0,
      market: null,
      muted: null,
      read: false,
      sound: 'played' as const,
      system: null,
    };
    await synchronise(db, request({ alerts: [record, record] }));
    const read = await synchronise(db, request({ readUntil: T0 }));
    expect(read.alerts).toEqual([{ ...record, read: true, sound: null }]);
    expect((await synchronise(db, request({ clearUntil: T0 }))).alerts).toEqual([]);
  });
});

describe('accès à l’API', () => {
  const post = (url: string, headers: Record<string, string>, body: unknown = request()) =>
    app.request(url, { method: 'POST', headers, body: JSON.stringify(body) }, {
      APP_ENV: 'local',
      DB: db,
    } as Env);
  const json = { 'content-type': 'application/json' };

  it('sert cet ordinateur seulement', async () => {
    expect((await post('http://127.0.0.1:8787/api/sync', json)).status).toBe(200);
    expect((await post('https://sentinel.exemple.workers.dev/api/sync', json)).status).toBe(403);
    const foreign = { ...json, 'sec-fetch-site': 'cross-site' };
    expect((await post('http://127.0.0.1:8787/api/sync', foreign)).status).toBe(403);
  });

  it('refuse un autre format, une demande invalide ou un fuseau inconnu', async () => {
    const url = 'http://localhost/api/sync';
    expect((await post(url, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await post(url, json, { known: {} })).status).toBe(400);
    const zone = request({ settings: { ...SETTINGS, timeZone: 'Mars/Olympus' } });
    expect((await post(url, json, zone)).status).toBe(400);
    const many = Array.from({ length: 31 }, (_, i) => ({ ...above, id: String(i) }));
    expect((await post(url, json, request({ rules: many }))).status).toBe(400);
  });
});
