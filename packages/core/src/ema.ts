/**
 * Moyenne mobile exponentielle (EMA) calculée sur les clôtures.
 *
 * Convention de préchauffage (documentée et testée) :
 * - la première valeur d'EMA de période N est la moyenne simple des N premières clôtures ;
 * - les N - 1 premières positions valent `null` (EMA non définie) ;
 * - ensuite EMA(t) = clôture(t) × k + EMA(t - 1) × (1 - k), avec k = 2 / (N + 1).
 *
 * Pour une valeur stable, il faut charger nettement plus d'historique que N
 * (voir `EMA_WARMUP_BARS`) : l'influence de la graine SMA décroît en (1 - k)^n.
 */
export function ema(closes: readonly number[], period: number): (number | null)[] {
  if (!Number.isInteger(period) || period < 1) {
    throw new RangeError(`Période EMA invalide : ${period}`);
  }
  const out: (number | null)[] = new Array<number | null>(closes.length).fill(null);
  if (closes.length < period) return out;

  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) {
    const c = closes[i] as number;
    assertFinite(c, i);
    sum += c;
  }
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < closes.length; i++) {
    const c = closes[i] as number;
    assertFinite(c, i);
    prev = c * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Une étape incrémentale, utilisée par le Worker pour éviter tout recalcul complet. */
export function emaStep(previous: number, close: number, period: number): number {
  const k = 2 / (period + 1);
  return close * k + previous * (1 - k);
}

/**
 * Nombre de bougies d'historique chargées avant la première valeur affichée.
 * Avec 10 × la période la plus longue (26), l'écart résiduel lié à la graine SMA
 * est inférieur à (1 - 2/27)^234 ≈ 1e-8 de l'écart initial.
 */
export const EMA_WARMUP_BARS = 260;

function assertFinite(value: number, index: number): void {
  if (!Number.isFinite(value)) {
    throw new TypeError(`Clôture non numérique à l'index ${index}`);
  }
}
