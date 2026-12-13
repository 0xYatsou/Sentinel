import type { Candle } from './market.ts';

/**
 * Fusionne une bougie (flux temps réel ou rattrapage) dans une série triée.
 * - même heure d'ouverture : remplacement (mise à jour de la bougie en cours) ;
 * - plus récente : ajout ;
 * - plus ancienne : insertion à sa place si absente, sinon remplacement.
 * Renvoie la même référence si rien ne change.
 */
export function mergeCandle(series: readonly Candle[], candle: Candle): readonly Candle[] {
  const last = series.at(-1);
  if (!last || candle.openTime > last.openTime) return [...series, candle];
  if (candle.openTime === last.openTime) {
    if (sameCandle(last, candle)) return series;
    return [...series.slice(0, -1), candle];
  }
  const idx = lowerBound(series, candle.openTime);
  const existing = series[idx];
  if (existing && existing.openTime === candle.openTime) {
    if (sameCandle(existing, candle)) return series;
    const copy = series.slice();
    copy[idx] = candle;
    return copy;
  }
  const copy = series.slice();
  copy.splice(idx, 0, candle);
  return copy;
}

/** Fusionne plusieurs bougies (ex. réponse REST de rattrapage après reconnexion). */
export function mergeCandles(
  series: readonly Candle[],
  candles: readonly Candle[],
): readonly Candle[] {
  let out = series;
  for (const c of [...candles].sort((a, b) => a.openTime - b.openTime)) out = mergeCandle(out, c);
  return out;
}

/** Bougies clôturées à l'instant `now` (la bougie en cours est exclue). */
export function closedCandles(series: readonly Candle[], now: number): readonly Candle[] {
  let end = series.length;
  while (end > 0 && (series[end - 1] as Candle).closeTime >= now) end--;
  return end === series.length ? series : series.slice(0, end);
}

/** Trous détectés dans une série régulière : ouvertures manquantes. */
export function findGaps(series: readonly Candle[], intervalMs: number): number[] {
  const missing: number[] = [];
  for (let i = 1; i < series.length; i++) {
    const prev = series[i - 1] as Candle;
    const cur = series[i] as Candle;
    for (let t = prev.openTime + intervalMs; t < cur.openTime; t += intervalMs) missing.push(t);
  }
  return missing;
}

function lowerBound(series: readonly Candle[], openTime: number): number {
  let lo = 0;
  let hi = series.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((series[mid] as Candle).openTime < openTime) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function sameCandle(a: Candle, b: Candle): boolean {
  return (
    a.closeTime === b.closeTime &&
    a.open === b.open &&
    a.high === b.high &&
    a.low === b.low &&
    a.close === b.close &&
    a.volume === b.volume
  );
}
