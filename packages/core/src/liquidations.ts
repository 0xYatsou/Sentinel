/** Positions liquidées à un instant (ou sur une courte barre), en valeur USDT. */
export interface LiquidationSample {
  time: number;
  long: number;
  short: number;
}

export interface LiquidationSum {
  long: number;
  short: number;
  total: number;
}

const HOUR = 3_600_000;
export const LIQUIDATION_WINDOWS = [
  { id: '1h', label: '1 h', ms: HOUR },
  { id: '12h', label: '12 h', ms: 12 * HOUR },
  { id: '24h', label: '24 h', ms: 24 * HOUR },
] as const;

/** Somme glissante : les `windowMs` dernières millisecondes, borne ancienne incluse. */
export function sumLiquidations(
  samples: readonly LiquidationSample[],
  now: number,
  windowMs: number,
): LiquidationSum {
  let long = 0;
  let short = 0;
  for (const s of samples) {
    if (s.time < now - windowMs || s.time > now) continue;
    long += s.long;
    short += s.short;
  }
  return { long, short, total: long + short };
}
