import type { Candle } from './market.ts';

/**
 * Indicateurs complémentaires, calculés sur bougies (clôtures pour RSI).
 * Conventions documentées ici et dans le README ; chaque fonction renvoie un tableau
 * aligné sur l'entrée, `null` tant que l'indicateur n'est pas défini.
 */

/**
 * Index à partir duquel une EMA de période N est affichée : 4 × N.
 * Au-delà, l'influence de la graine SMA est inférieure à (1 - 2/(N+1))^(3N) ≈ 0,25 %.
 * Exemple : l'EMA 200 n'apparaît qu'à partir de la 800e bougie chargée.
 */
export const emaDisplayFrom = (period: number) => 4 * period;

/** Bougies chargées pour le graphique : de quoi stabiliser l'EMA 200 et garder ~200 bougies visibles. */
export const CHART_HISTORY_BARS = 1000;

/**
 * RSI de Wilder (période 14 par défaut).
 * - Graine : moyennes simples des hausses et des baisses sur les N premières variations ;
 * - ensuite moyenne lissée de Wilder : moy(t) = (moy(t-1) × (N-1) + valeur(t)) / N ;
 * - RSI = 100 - 100 / (1 + moyHausses / moyBaisses) ; 100 si aucune baisse, 50 si aucun mouvement.
 * Première valeur à l'index N.
 */
export function rsi(closes: readonly number[], period = 14): (number | null)[] {
  checkPeriod(period, 'RSI');
  const out: (number | null)[] = new Array<number | null>(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = at(closes, i) - at(closes, i - 1);
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  out[period] = rsiValue(gain, loss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = at(closes, i) - at(closes, i - 1);
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = rsiValue(gain, loss);
  }
  return out;
}

function rsiValue(gain: number, loss: number): number {
  if (loss === 0) return gain === 0 ? 50 : 100;
  return 100 - 100 / (1 + gain / loss);
}

/** Moyenne simple sur une série pouvant contenir des `null` en tête. */
export function sma(values: readonly (number | null)[], period: number): (number | null)[] {
  checkPeriod(period, 'SMA');
  const out: (number | null)[] = new Array<number | null>(values.length).fill(null);
  let run = 0;
  for (let i = 0; i < values.length; i++) {
    run = values[i] == null ? 0 : run + 1;
    if (run < period) continue;
    // Somme recalculée sur la fenêtre : pas de dérive d'arrondi (périodes courtes).
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += values[j] as number;
    out[i] = sum / period;
  }
  return out;
}

export interface StochRsi {
  /** %K lissé (0 à 100). */
  k: (number | null)[];
  /** %D = moyenne de %K (0 à 100). */
  d: (number | null)[];
}

/**
 * Stoch RSI (14, 14, 3, 3) : stochastique du RSI sur `stochPeriod` bougies,
 * %K = SMA(`kSmooth`) de la stochastique, %D = SMA(`dSmooth`) de %K.
 * Si le RSI est plat sur la fenêtre, la stochastique vaut 50 (convention).
 */
export function stochRsi(
  closes: readonly number[],
  rsiPeriod = 14,
  stochPeriod = 14,
  kSmooth = 3,
  dSmooth = 3,
): StochRsi {
  checkPeriod(stochPeriod, 'Stoch RSI');
  const r = rsi(closes, rsiPeriod);
  const raw: (number | null)[] = new Array<number | null>(r.length).fill(null);
  for (let i = 0; i < r.length; i++) {
    const v = r[i];
    if (v == null || i < rsiPeriod + stochPeriod - 1) continue;
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = i - stochPeriod + 1; j <= i; j++) {
      const x = r[j] as number;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    raw[i] = hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100;
  }
  const k = sma(raw, kSmooth);
  return { k, d: sma(k, dSmooth) };
}

/**
 * VWAP de séance, ancré chaque jour à 00:00 UTC (convention SENTINEL) :
 * somme(prix typique × volume) / somme(volume), prix typique = (haut + bas + clôture) / 3.
 * Le volume est celui de la plateforme affichée, en actif de base : ce n'est pas un VWAP global.
 * Sans volume depuis l'ancrage, la valeur vaut `null`.
 */
export function vwapDaily(candles: readonly Candle[]): (number | null)[] {
  const DAY = 86_400_000;
  const out: (number | null)[] = new Array<number | null>(candles.length).fill(null);
  let day = Number.NaN;
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i] as Candle;
    const d = Math.floor(c.openTime / DAY);
    if (d !== day) {
      day = d;
      pv = 0;
      vol = 0;
    }
    pv += ((c.high + c.low + c.close) / 3) * c.volume;
    vol += c.volume;
    out[i] = vol > 0 ? pv / vol : null;
  }
  return out;
}

function checkPeriod(period: number, name: string) {
  if (!Number.isInteger(period) || period < 1) {
    throw new RangeError(`Période ${name} invalide : ${period}`);
  }
}

function at(values: readonly number[], i: number): number {
  const v = values[i];
  if (v === undefined || !Number.isFinite(v)) {
    throw new TypeError(`Clôture non numérique à l'index ${i}`);
  }
  return v;
}
