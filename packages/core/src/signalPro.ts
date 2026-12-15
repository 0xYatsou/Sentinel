import { ema } from './ema.ts';
import { emaDisplayFrom, rsi, sma } from './indicators.ts';
import type { Candle } from './market.ts';

/**
 * SignalPro (confluence) : reprise neutre de l'indicateur Pine « SignalPro » de l'utilisateur.
 * Seule la lecture de tendance est reprise : ni signal d'achat ou de vente, ni entrée, ni
 * stop, ni objectif, ni position. Conventions de calcul de TradingView (moyennes de Wilder,
 * EMA amorcées par une moyenne simple) ; de légers écarts restent possibles sur les premières
 * bougies d'une série.
 */

export interface SignalProOptions {
  fast: number;
  slow: number;
  trend: number;
  rsi: number;
  /** Au-delà, pas de confluence haussière (surachat). */
  rsiHigh: number;
  /** En deçà, pas de confluence baissière (survente). */
  rsiLow: number;
  adx: number;
  adxMin: number;
  atr: number;
  /** Filtre de volume : volume au-dessus de sa moyenne sur `volumeLength` bougies. */
  volume: boolean;
  volumeLength: number;
}

/** Réglages du script d'origine. */
export const SIGNAL_PRO_DEFAULTS: SignalProOptions = {
  fast: 9,
  slow: 21,
  trend: 200,
  rsi: 14,
  rsiHigh: 70,
  rsiLow: 30,
  adx: 14,
  adxMin: 20,
  atr: 14,
  volume: false,
  volumeLength: 20,
};

/** `up` : confluence haussière ; `down` : baissière ; `none` : aucune. */
export type Confluence = 'up' | 'down' | 'none';

export interface SignalProReading {
  index: number;
  state: Confluence;
  /** Clôture au-dessus de l'EMA de tendance de fond. */
  trendUp: boolean;
  rsi: number;
  macdAbove: boolean;
  adx: number;
  diUp: boolean;
  atr: number;
}

export interface SignalPro {
  emaSlow: (number | null)[];
  emaTrend: (number | null)[];
  /** État par bougie clôturée ; `null` si l'historique ne suffit pas, ou bougie en cours. */
  state: (Confluence | null)[];
  /** Bougies clôturées où une confluence commence. */
  starts: { index: number; state: 'up' | 'down' }[];
  /** Dernière bougie clôturée dont l'état est connu. */
  last: SignalProReading | null;
}

/** Valeurs d'une bougie, vérifiées définies. */
type Readings = [number, number, number, number, number, number, number, number, number, number];

/** Moyenne lissée de Wilder (`ta.rma`), amorcée par la moyenne simple des N premières valeurs. */
export function rma(values: readonly (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array<number | null>(values.length).fill(null);
  let prev: number | null = null;
  let run: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null) {
      prev = null;
      run = [];
      continue;
    }
    if (prev === null) {
      run.push(v);
      if (run.length < period) continue;
      prev = run.reduce((a, b) => a + b, 0) / period;
    } else prev = (prev * (period - 1) + v) / period;
    out[i] = prev;
  }
  return out;
}

/** EMA d'une série qui commence par des `null` (ligne de signal du MACD). */
function emaFrom(values: readonly (number | null)[], period: number): (number | null)[] {
  const first = values.findIndex((v) => v != null);
  if (first < 0) return values.map(() => null);
  const tail = ema(values.slice(first) as number[], period);
  return [...new Array<null>(first).fill(null), ...tail];
}

/** Variation vraie : la première bougie, sans clôture précédente, vaut haut - bas. */
export function trueRange(candles: readonly Candle[]): number[] {
  return candles.map((c, i) => {
    const prev = candles[i - 1];
    if (!prev) return c.high - c.low;
    return Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
  });
}

/** ATR de Wilder (`ta.atr`). */
export const atr = (candles: readonly Candle[], period = 14) => rma(trueRange(candles), period);

/** MACD (12, 26, 9) sur clôtures : ligne et ligne de signal. */
export function macd(closes: readonly number[], fast = 12, slow = 26, signal = 9) {
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const line = f.map((v, i) => {
    const w = s[i];
    return v == null || w == null ? null : v - w;
  });
  return { line, signal: emaFrom(line, signal) };
}

/** +DI, −DI et ADX de Wilder (`ta.dmi`), même période pour le lissage. */
export function dmi(candles: readonly Candle[], period = 14) {
  const tr = trueRange(candles).map((v, i) => (i === 0 ? null : v));
  const plusDm: (number | null)[] = [null];
  const minusDm: (number | null)[] = [null];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i] as Candle;
    const p = candles[i - 1] as Candle;
    const up = c.high - p.high;
    const down = p.low - c.low;
    plusDm.push(up > down && up > 0 ? up : 0);
    minusDm.push(down > up && down > 0 ? down : 0);
  }
  const trS = rma(tr, period);
  const plusS = rma(plusDm, period);
  const minusS = rma(minusDm, period);
  const plus: (number | null)[] = [];
  const minus: (number | null)[] = [];
  const dx: (number | null)[] = [];
  for (let i = 0; i < candles.length; i++) {
    const t = trS[i];
    const pv = plusS[i];
    const mv = minusS[i];
    if (t == null || pv == null || mv == null || t === 0) {
      plus.push(null);
      minus.push(null);
      dx.push(null);
      continue;
    }
    const pd = (100 * pv) / t;
    const md = (100 * mv) / t;
    plus.push(pd);
    minus.push(md);
    const sum = pd + md;
    dx.push((Math.abs(pd - md) / (sum === 0 ? 1 : sum)) * 100);
  }
  return { plus, minus, adx: rma(dx, period) };
}

/**
 * Confluence de SignalPro sur les `closed` premières bougies (bougies clôturées) : la bougie
 * en cours n'a pas d'état, comme dans le script, qui attend la clôture.
 * Haussière : clôture > EMA de fond, EMA rapide > EMA lente, RSI entre 50 et le seuil haut,
 * MACD au-dessus de son signal, ADX au-dessus du minimum avec +DI > −DI, volume si filtré.
 * Baissière : l'inverse. L'état n'est donné qu'une fois l'EMA de fond stabilisée (4 × période).
 */
export function signalPro(
  candles: readonly Candle[],
  closed: number,
  options: Partial<SignalProOptions> = {},
): SignalPro {
  const o = { ...SIGNAL_PRO_DEFAULTS, ...options };
  const closes = candles.map((c) => c.close);
  const emaFast = ema(closes, o.fast);
  const emaSlow = ema(closes, o.slow);
  const emaTrend = ema(closes, o.trend);
  const r = rsi(closes, o.rsi);
  const m = macd(closes);
  const d = dmi(candles, o.adx);
  const a = atr(candles, o.atr);
  const avgVolume = o.volume
    ? sma(
        candles.map((c) => c.volume),
        o.volumeLength,
      )
    : [];
  const from = emaDisplayFrom(o.trend);
  const end = Math.min(closed, candles.length);

  const state: (Confluence | null)[] = new Array<Confluence | null>(candles.length).fill(null);
  const starts: SignalPro['starts'] = [];
  let last: SignalProReading | null = null;
  for (let i = from; i < end; i++) {
    const close = closes[i] as number;
    const values = [
      emaFast[i],
      emaSlow[i],
      emaTrend[i],
      r[i],
      m.line[i],
      m.signal[i],
      d.adx[i],
      d.plus[i],
      d.minus[i],
      a[i],
    ];
    if (values.some((v) => v == null)) continue;
    const [fast, slow, trend, rv, ml, ms, adx, plus, minus, atrV] = values as Readings;
    const avg = avgVolume[i];
    const volumeOk = !o.volume || (avg != null && (candles[i] as Candle).volume > avg);
    const strong = adx > o.adxMin;
    const up =
      close > trend &&
      fast > slow &&
      rv > 50 &&
      rv < o.rsiHigh &&
      ml > ms &&
      strong &&
      plus > minus &&
      volumeOk;
    const down =
      close < trend &&
      fast < slow &&
      rv < 50 &&
      rv > o.rsiLow &&
      ml < ms &&
      strong &&
      minus > plus &&
      volumeOk;
    const s: Confluence = up ? 'up' : down ? 'down' : 'none';
    const prev = state[i - 1];
    if (s !== 'none' && prev != null && prev !== s) starts.push({ index: i, state: s });
    state[i] = s;
    last = {
      index: i,
      state: s,
      trendUp: close > trend,
      rsi: rv,
      macdAbove: ml > ms,
      adx,
      diUp: plus > minus,
      atr: atrV,
    };
  }
  return { emaSlow, emaTrend, state, starts, last };
}
