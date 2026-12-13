import { ema } from './ema.ts';

export type CrossDirection = 'bullish' | 'bearish';

export interface Cross {
  /** Index de la bougie clôturée sur laquelle le croisement est confirmé. */
  index: number;
  direction: CrossDirection;
  fast: number;
  slow: number;
}

/**
 * Règle du cahier des charges :
 * - haussier si EMA rapide précédente ≤ EMA lente précédente puis EMA rapide actuelle > EMA lente actuelle ;
 * - baissier si EMA rapide précédente ≥ EMA lente précédente puis EMA rapide actuelle < EMA lente actuelle.
 * L'égalité ne déclenche donc jamais seule : elle compte comme « avant » le croisement.
 */
export function detectCross(
  prevFast: number,
  prevSlow: number,
  fast: number,
  slow: number,
): CrossDirection | null {
  if (prevFast <= prevSlow && fast > slow) return 'bullish';
  if (prevFast >= prevSlow && fast < slow) return 'bearish';
  return null;
}

/**
 * Tous les croisements sur une série de clôtures CONFIRMÉES.
 * L'appelant ne doit jamais inclure la bougie en cours : une alerte par clôture confirmée.
 */
export function findCrosses(
  closedCloses: readonly number[],
  fastPeriod = 9,
  slowPeriod = 26,
): Cross[] {
  const f = ema(closedCloses, fastPeriod);
  const s = ema(closedCloses, slowPeriod);
  const crosses: Cross[] = [];
  for (let i = 1; i < closedCloses.length; i++) {
    const pf = f[i - 1];
    const ps = s[i - 1];
    const cf = f[i];
    const cs = s[i];
    if (pf == null || ps == null || cf == null || cs == null) continue;
    const direction = detectCross(pf, ps, cf, cs);
    if (direction) crosses.push({ index: i, direction, fast: cf, slow: cs });
  }
  return crosses;
}

/** Dernier croisement et son ancienneté en nombre de bougies clôturées. */
export function lastCross(
  closedCloses: readonly number[],
  fastPeriod = 9,
  slowPeriod = 26,
): (Cross & { barsAgo: number }) | null {
  const all = findCrosses(closedCloses, fastPeriod, slowPeriod);
  const last = all.at(-1);
  if (!last) return null;
  return { ...last, barsAgo: closedCloses.length - 1 - last.index };
}
