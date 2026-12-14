import { describe, expect, it } from 'vitest';
import {
  completeAlert,
  defaultAlertRules,
  mergeRules,
  nextCandleLoad,
  serverWatchProblem,
  type AlertRule,
} from './index.ts';

const rules = defaultAlertRules();
const pick = (id: string): AlertRule => {
  const r = rules.find((x) => x.id === id);
  if (!r) throw new Error('règle de test absente');
  return r;
};
const btc = pick('default:cross:BTC');
const macro = pick('default:macro');
const briefing = pick('default:briefing');
const ids = (list: readonly AlertRule[]) => list.map((r) => r.id);

describe('partage de la surveillance', () => {
  it('confie au serveur les marchés Hyperliquid et le calendrier seulement', () => {
    expect(serverWatchProblem(btc)).toBeNull();
    expect(serverWatchProblem(macro)).toBeNull();
    expect(serverWatchProblem(briefing)).toBe('briefing');
    const { market } = btc;
    if (!market) throw new Error('marché attendu');
    expect(serverWatchProblem({ ...btc, market: { ...market, exchange: 'binance' } })).toBe(
      'Binance',
    );
    const ratio = { type: 'ratio', source: 'okx', side: 'above', value: 2 } as const;
    expect(serverWatchProblem({ ...btc, conditions: [...btc.conditions, ratio] })).toBe(
      'ratio long/short',
    );
  });

  it('attend la clôture suivante, ou réessaie tant que la dernière bougie manque', () => {
    const HOUR = 3_600_000;
    const bar = { openTime: 0, closeTime: HOUR - 1, open: 1, high: 1, low: 1, close: 1, volume: 1 };
    expect(nextCandleLoad([bar], '1h', HOUR + 5_000)).toBe(2 * HOUR + 3_000);
    expect(nextCandleLoad([], '1h', HOUR + 5_000)).toBe(HOUR + 50_000);
  });
});

describe('mergeRules', () => {
  it('réunit des changements faits sur deux appareils', () => {
    const renamed = { ...btc, name: 'Renommée ici', revision: 5 };
    const off = { ...macro, enabled: false, revision: 6 };
    const mine = { ...btc, id: 'nouvelle-ici' };
    const merged = mergeRules(
      [btc, macro, briefing],
      [mine, renamed, macro, briefing],
      [{ ...btc, id: 'nouvelle-ailleurs' }, btc, off, briefing],
    );
    expect(ids(merged)).toEqual([
      'nouvelle-ici',
      'nouvelle-ailleurs',
      btc.id,
      macro.id,
      briefing.id,
    ]);
    expect(merged[2]).toEqual(renamed);
    expect(merged[3]).toEqual(off);
  });

  it('respecte les suppressions des deux côtés', () => {
    expect(ids(mergeRules([btc, macro], [macro], [btc, macro]))).toEqual([macro.id]);
    expect(ids(mergeRules([btc, macro], [btc, macro], [macro]))).toEqual([macro.id]);
  });
});

describe('completeAlert', () => {
  it('date le dernier échange dans le fuseau choisi et respecte la pause', () => {
    const at = Date.UTC(2026, 11, 14, 12, 0, 0);
    const a = completeAlert(
      btc,
      { id: 'x', title: 't', lines: [], late: false },
      { value: 46_000, at },
      {
        timeZone: 'Europe/Paris',
        pausedUntil: at + 1,
        quiet: { on: false, from: '22:00', to: '07:00', allowCritical: true },
      },
      at,
    );
    expect(a.lines[0]?.text).toContain('USDC à 13:00:00');
    expect(a.muted).toBe('pause');
    expect(a.market).toBe('BTC · Perpétuel · Hyperliquid');
  });
});
