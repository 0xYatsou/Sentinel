import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyMarkets, LiveMarkets, MarketHistory } from '@sentinel/adapters/markets';
import { app } from './app.ts';
import type { Env } from './env.ts';
import { clearMarketsMemory } from './markets.ts';

const KEY = 'cle-fred-de-test';
const env: Env = { APP_ENV: 'local', FRED_API_KEY: KEY };
const observations = [
  { date: '2026-12-10', value: '110' },
  { date: '2026-12-09', value: '100' },
];

describe('API /api/markets', () => {
  const log = vi.fn();
  beforeEach(() => {
    log.mockClear();
    clearMarketsMemory();
    vi.spyOn(console, 'error').mockImplementation(log);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('calcule les séries journalières côté service', async () => {
    const upstream = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({ observations }),
    );
    vi.stubGlobal('fetch', upstream);
    const res = await app.request('/api/markets/daily', {}, env);
    const body = (await res.json()) as DailyMarkets;
    expect(body.configured).toBe(true);
    expect(body.failed).toEqual([]);
    expect(body.quotes).toHaveLength(10);
    expect(body.quotes.find((q) => q.id === 'sp500')?.change).toBeCloseTo(0.1, 10);
    expect(upstream).toHaveBeenCalledTimes(21);
    for (const [url] of upstream.mock.calls) {
      expect(new URL(url).hostname).toBe('api.stlouisfed.org');
    }
  });

  it('n’expose jamais la clé FRED, ni dans la réponse ni dans les journaux', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('SP500')) throw new Error(`échec de ${url}`);
        return new Response(`refusé : ${url}`, { status: 400 });
      }),
    );
    const res = await app.request('/api/markets/daily', {}, env);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).not.toContain(KEY);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(KEY);
  });

  it('ne redemande pas une source déjà lue, ni une source qui vient de refuser', async () => {
    const ok = vi.fn(async () => Response.json({ observations }));
    vi.stubGlobal('fetch', ok);
    await app.request('/api/markets/daily', {}, env);
    await app.request('/api/markets/daily', {}, env);
    expect(ok).toHaveBeenCalledTimes(21);

    clearMarketsMemory();
    const refused = vi.fn(async () => new Response('', { status: 429 }));
    vi.stubGlobal('fetch', refused);
    await app.request('/api/markets/daily', {}, env);
    await app.request('/api/markets/daily', {}, env);
    expect(refused).toHaveBeenCalledTimes(21);
  });

  it('garde la dernière valeur connue pendant une panne, en le signalant', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-13T16:00:00Z'), toFake: ['Date'] });
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ observations })),
      );
      await app.request('/api/markets/daily', {}, env);
      vi.setSystemTime(Date.parse('2026-12-13T17:30:00Z'));
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('', { status: 403 })),
      );
      const res = await app.request('/api/markets/daily', {}, env);
      const body = (await res.json()) as DailyMarkets;
      expect(body.quotes.find((q) => q.id === 'sp500')).toMatchObject({
        date: '2026-12-10',
        value: 110,
      });
      expect(body.failed).toHaveLength(21);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sans clé, n’appelle pas FRED et le signale', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    const res = await app.request('/api/markets/daily', {}, { APP_ENV: 'local' });
    expect(await res.json()).toMatchObject({ configured: false, quotes: [] });
    expect(upstream).not.toHaveBeenCalled();
  });

  it('garde les sources en direct valides quand une autre est en panne', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('gold-api')
          ? Response.json({
              symbol: 'XAU',
              currency: 'USD',
              price: 3000,
              updatedAt: '2026-12-13T16:43:29Z',
            })
          : new Response('', { status: 429 }),
      ),
    );
    const res = await app.request('/api/markets/live', {}, env);
    const body = (await res.json()) as LiveMarkets;
    expect(body.gold?.price).toBe(3000);
    expect(body.crypto).toBeNull();
    expect(body.sentiment).toBeNull();
  });

  it('sert l’historique d’un indicateur connu, sans exposer la clé', async () => {
    const upstream = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({ observations }),
    );
    vi.stubGlobal('fetch', upstream);
    const res = await app.request('/api/markets/history/sp500', {}, env);
    const text = await res.text();
    expect(text).not.toContain(KEY);
    expect((JSON.parse(text) as MarketHistory).points.map((p) => p.value)).toEqual([100, 110]);
    expect(upstream.mock.calls[0]?.[0]).toContain('series_id=SP500');
  });

  it('refuse un indicateur hors liste, sans appel externe', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    for (const id of ['SP500', 'toString', '..%2Fhealth']) {
      expect((await app.request(`/api/markets/history/${id}`, {}, env)).status).toBe(404);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it('signale un historique indisponible sans l’inventer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 429 })),
    );
    const res = await app.request('/api/markets/history/gold', {}, env);
    expect(await res.json()).toEqual({ points: [], stale: true });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
