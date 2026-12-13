import { ema } from './ema.ts';
import { detectCross, type CrossDirection } from './crossover.ts';
import type { Candle } from './market.ts';

export interface TrendCell {
  /** Position actuelle de l'EMA rapide par rapport à la lente (dernière clôture confirmée). */
  state: CrossDirection | 'equal' | null;
  /** Dernier croisement confirmé sur l'historique chargé, ou null si aucun. */
  lastCross: {
    direction: CrossDirection;
    /** Ancienneté en bougies clôturées (0 = la dernière clôture). */
    barsAgo: number;
    /** Heure de clôture de la bougie du croisement (ms UTC). */
    time: number;
  } | null;
  /** Heure de clôture de la dernière bougie utilisée. */
  asOf: number | null;
}

/**
 * Même moteur que le graphique et les alertes : EMA sur clôtures confirmées uniquement,
 * croisement selon la règle du cahier des charges.
 * `closed` doit exclure la bougie en cours.
 */
export function scanTrend(closed: readonly Candle[], fast = 9, slow = 26): TrendCell {
  const closes = closed.map((c) => c.close);
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const n = closed.length;
  const lf = f[n - 1];
  const ls = s[n - 1];
  if (lf == null || ls == null)
    return { state: null, lastCross: null, asOf: closed.at(-1)?.closeTime ?? null };
  const state: TrendCell['state'] = lf > ls ? 'bullish' : lf < ls ? 'bearish' : 'equal';
  let lastCross: TrendCell['lastCross'] = null;
  for (let i = n - 1; i >= 1; i--) {
    const pf = f[i - 1];
    const ps = s[i - 1];
    const cf = f[i];
    const cs = s[i];
    if (pf == null || ps == null || cf == null || cs == null) break;
    const direction = detectCross(pf, ps, cf, cs);
    if (direction) {
      lastCross = { direction, barsAgo: n - 1 - i, time: (closed[i] as Candle).closeTime };
      break;
    }
  }
  return { state, lastCross, asOf: (closed[n - 1] as Candle).closeTime };
}

/** Sens commun à toutes les unités de temps, ou null si elles divergent ou manquent. */
export function alignment(cells: readonly (TrendCell | null | undefined)[]): CrossDirection | null {
  if (cells.length === 0) return null;
  const first = cells[0]?.state;
  if (first !== 'bullish' && first !== 'bearish') return null;
  return cells.every((c) => c?.state === first) ? first : null;
}
