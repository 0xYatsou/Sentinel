import { ema } from './ema.ts';
import { rsi } from './indicators.ts';
import type { Candle } from './market.ts';
import { atr, macd, rma, trueRange } from './signalPro.ts';
import type { Side } from './fiveMin.ts';

/**
 * Labo 2 pour 1 : méthodes publiques connues, fixées à l'avance, testées en 1 h et 4 h avec les
 * mêmes règles de trade. Réglages choisis sur la période d'apprentissage (2021-2024), jugés sur
 * une période jamais vue (2025 à aujourd'hui). Outil d'étude : aucun ordre, aucune
 * recommandation ; les résultats passés ne disent rien des résultats futurs.
 *
 * Règles communes : entrée à la clôture de la bougie du signal, stop à `stopAtr` × ATR 14, objectif
 * à 2 fois le risque, une position à la fois, sortie au stop ou à l'objectif seulement (le stop
 * d'abord si les deux sont touchés dans la même bougie), frais à l'entrée et à la sortie.
 * Résultats en R (multiples du risque), donc indépendants de la taille.
 */

export type LabMethodId = 'emaCross' | 'donchian' | 'rsiPullback' | 'supertrend' | 'macd';

export interface LabMethod {
  id: LabMethodId;
  label: string;
  /** Repère court affiché sous la flèche. */
  short: string;
  rule: string;
  /** Nom et valeurs testées du réglage propre à la méthode. */
  param: { label: string; values: readonly number[] };
}

export const LAB_METHODS: readonly LabMethod[] = [
  {
    id: 'emaCross',
    label: 'Croisement d’EMA',
    short: 'EMA',
    rule: 'L’EMA rapide croise l’EMA 50, dans le sens de l’EMA 200.',
    param: { label: 'EMA rapide', values: [10, 20, 30] },
  },
  {
    id: 'donchian',
    label: 'Cassure de Donchian',
    short: 'Donchian',
    rule: 'Clôture au-dessus du plus haut (ou sous le plus bas) des N bougies précédentes.',
    param: { label: 'Bougies', values: [20, 40, 55] },
  },
  {
    id: 'rsiPullback',
    label: 'Repli RSI dans la tendance',
    short: 'RSI',
    rule: 'Le RSI 14 repasse au-dessus du seuil (sous 100 − seuil), dans le sens de l’EMA 200.',
    param: { label: 'Seuil RSI', values: [30, 35, 40] },
  },
  {
    id: 'supertrend',
    label: 'Supertrend',
    short: 'Supertrend',
    rule: 'Changement de sens du Supertrend (ATR 10).',
    param: { label: 'Multiple d’ATR', values: [2, 3, 4] },
  },
  {
    id: 'macd',
    label: 'Croisement MACD',
    short: 'MACD',
    rule: 'Le MACD 12/26 croise sa ligne de signal 9, dans le sens de l’EMA de tendance.',
    param: { label: 'EMA de tendance', values: [100, 200] },
  },
];

/** Stops testés, en multiples de l'ATR 14. */
export const LAB_STOPS: readonly number[] = [1, 1.5, 2, 3];
/** Objectif : 2 fois le risque. */
export const LAB_TP_R = 2;
/** Trades minimum sur la période d'apprentissage pour retenir un réglage. */
export const LAB_MIN_TRAIN_TRADES = 30;

const up = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null && a > b;
const down = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null && a < b;

function supertrendDirection(candles: readonly Candle[], mult: number): number[] {
  const a = rma(trueRange(candles), 10);
  const dir: number[] = [];
  let upper = NaN;
  let lower = NaN;
  let d = 1;
  candles.forEach((c, i) => {
    const v = a[i];
    const prev = candles[i - 1];
    if (v == null || !prev) {
      dir.push(0);
      return;
    }
    const mid = (c.high + c.low) / 2;
    const basicUp = mid + mult * v;
    const basicLow = mid - mult * v;
    const prevUpper = upper;
    const prevLower = lower;
    upper =
      Number.isNaN(prevUpper) || prev.close > prevUpper ? basicUp : Math.min(basicUp, prevUpper);
    lower =
      Number.isNaN(prevLower) || prev.close < prevLower ? basicLow : Math.max(basicLow, prevLower);
    if (d === -1 && !Number.isNaN(prevUpper) && c.close > prevUpper) d = 1;
    else if (d === 1 && !Number.isNaN(prevLower) && c.close < prevLower) d = -1;
    dir.push(d);
  });
  return dir;
}

/** Signal de chaque bougie, lu à sa clôture : 1 achat, -1 vente, 0 rien. */
export function labSignals(candles: readonly Candle[], method: LabMethodId, p: number): Int8Array {
  const n = candles.length;
  const out = new Int8Array(n);
  const close = candles.map((c) => c.close);
  if (method === 'emaCross') {
    const f = ema(close, p);
    const s = ema(close, 50);
    const t = ema(close, 200);
    for (let i = 1; i < n; i++) {
      if (up(f[i], s[i]) && !up(f[i - 1], s[i - 1]) && up(close[i], t[i])) out[i] = 1;
      else if (down(f[i], s[i]) && !down(f[i - 1], s[i - 1]) && down(close[i], t[i])) out[i] = -1;
    }
  } else if (method === 'donchian') {
    for (let i = p; i < n; i++) {
      let hi = -Infinity;
      let lo = Infinity;
      for (let k = i - p; k < i; k++) {
        const c = candles[k] as Candle;
        hi = Math.max(hi, c.high);
        lo = Math.min(lo, c.low);
      }
      const c = close[i] as number;
      const prev = close[i - 1] as number;
      if (c > hi && prev <= hi) out[i] = 1;
      else if (c < lo && prev >= lo) out[i] = -1;
    }
  } else if (method === 'rsiPullback') {
    const r = rsi(close, 14);
    const t = ema(close, 200);
    for (let i = 1; i < n; i++) {
      const a = r[i - 1];
      const b = r[i];
      if (a == null || b == null) continue;
      if (a <= p && b > p && up(close[i], t[i])) out[i] = 1;
      else if (a >= 100 - p && b < 100 - p && down(close[i], t[i])) out[i] = -1;
    }
  } else if (method === 'supertrend') {
    const d = supertrendDirection(candles, p);
    for (let i = 1; i < n; i++) {
      const a = d[i - 1];
      const b = d[i];
      if (a && b && a !== b) out[i] = b > 0 ? 1 : -1;
    }
  } else {
    const m = macd(close);
    const t = ema(close, p);
    for (let i = 1; i < n; i++) {
      if (up(m.line[i], m.signal[i]) && !up(m.line[i - 1], m.signal[i - 1]) && up(close[i], t[i]))
        out[i] = 1;
      else if (
        down(m.line[i], m.signal[i]) &&
        !down(m.line[i - 1], m.signal[i - 1]) &&
        down(close[i], t[i])
      )
        out[i] = -1;
    }
  }
  return out;
}

export interface LabTrade {
  entryIndex: number;
  /** -1 tant que le trade est ouvert. */
  exitIndex: number;
  entryTime: number;
  exitTime: number | null;
  side: Side;
  entry: number;
  sl: number;
  tp: number;
  exit: number | null;
  reason: 'SL' | 'TP' | null;
  grossR: number;
  feeR: number;
  netR: number;
}

/**
 * Rejoue les signaux : une position à la fois, sortie au stop ou à l'objectif. `closed` : bougies
 * clôturées (la bougie en cours ne déclenche rien et ne clôt rien). Le dernier trade peut rester
 * ouvert (`reason` nul).
 */
export function labTrades(
  candles: readonly Candle[],
  closed: number,
  signals: Int8Array,
  stopAtr: number,
  feeRate: number,
): LabTrade[] {
  const a = atr(candles, 14);
  const trades: LabTrade[] = [];
  let open: LabTrade | null = null;
  for (let i = 0; i < closed; i++) {
    const c = candles[i] as Candle;
    if (open && i > open.entryIndex) {
      const long = open.side === 'up';
      const hitSl = long ? c.low <= open.sl : c.high >= open.sl;
      const hitTp = long ? c.high >= open.tp : c.low <= open.tp;
      if (hitSl || hitTp) {
        const exit = hitSl ? open.sl : open.tp;
        const risk = Math.abs(open.entry - open.sl);
        open.exitIndex = i;
        open.exitTime = c.closeTime + 1;
        open.exit = exit;
        open.reason = hitSl ? 'SL' : 'TP';
        open.grossR = hitSl ? -1 : LAB_TP_R;
        open.feeR = (feeRate * (open.entry + exit)) / risk;
        open.netR = open.grossR - open.feeR;
        open = null;
      }
    }
    const s = signals[i];
    const v = a[i];
    if (!open && s && v != null && v > 0) {
      const dir = s > 0 ? 1 : -1;
      const risk = stopAtr * v;
      open = {
        entryIndex: i,
        exitIndex: -1,
        entryTime: c.closeTime + 1,
        exitTime: null,
        side: dir > 0 ? 'up' : 'down',
        entry: c.close,
        sl: c.close - dir * risk,
        tp: c.close + dir * risk * LAB_TP_R,
        exit: null,
        reason: null,
        grossR: 0,
        feeR: 0,
        netR: 0,
      };
      trades.push(open);
    }
  }
  return trades;
}

export interface LabStats {
  trades: number;
  winRate: number | null;
  /** Somme des résultats, en R. */
  netR: number;
  grossR: number;
  feeR: number;
  avgR: number | null;
  profitFactor: number | null;
  /** Plus forte baisse de la courbe cumulée, en R. */
  maxDrawdownR: number;
}

/** Statistiques des trades clos. */
export function labStats(trades: readonly LabTrade[]): LabStats {
  const done = trades.filter((t) => t.reason !== null);
  let cum = 0;
  let peak = 0;
  let dd = 0;
  let won = 0;
  let lost = 0;
  let wins = 0;
  for (const t of done) {
    cum += t.netR;
    peak = Math.max(peak, cum);
    dd = Math.max(dd, peak - cum);
    if (t.netR > 0) {
      wins++;
      won += t.netR;
    } else lost -= t.netR;
  }
  return {
    trades: done.length,
    winRate: done.length ? wins / done.length : null,
    netR: cum,
    grossR: done.reduce((s, t) => s + t.grossR, 0),
    feeR: done.reduce((s, t) => s + t.feeR, 0),
    avgR: done.length ? cum / done.length : null,
    profitFactor: lost > 0 ? won / lost : null,
    maxDrawdownR: dd,
  };
}

export interface LabConfig {
  method: LabMethodId;
  p: number;
  stopAtr: number;
}

export interface LabRow {
  method: LabMethod;
  /** Réglage retenu sur la période d'apprentissage. */
  config: LabConfig;
  train: LabStats;
  test: LabStats;
  /** Résultat net de la période de test, 1re puis 2e moitié, en R. */
  testHalves: [number, number];
  /** Tous les réglages essayés, avec leur résultat d'apprentissage et de test. */
  grid: { p: number; stopAtr: number; train: LabStats; test: LabStats }[];
  /** Courbe cumulée (R) du réglage retenu, sortie par sortie, avec la limite apprentissage / test. */
  equity: { time: number; value: number }[];
}

/**
 * Étude complète d'une unité : chaque méthode, chaque réglage, apprentissage avant `split`,
 * test à partir de `split` (trades rangés selon leur heure d'entrée).
 */
export function labStudy(
  candles: readonly Candle[],
  closed: number,
  split: number,
  feeRate: number,
  methods: readonly LabMethod[] = LAB_METHODS,
): LabRow[] {
  const end = candles.at(-1)?.closeTime ?? split;
  const mid = split + (end - split) / 2;
  return methods.map((method) => {
    const grid: LabRow['grid'] = [];
    const runs: { config: LabConfig; trades: LabTrade[] }[] = [];
    for (const p of method.param.values) {
      const signals = labSignals(candles, method.id, p);
      for (const stopAtr of LAB_STOPS) {
        const trades = labTrades(candles, closed, signals, stopAtr, feeRate);
        const train = labStats(trades.filter((t) => t.entryTime < split));
        const test = labStats(trades.filter((t) => t.entryTime >= split));
        grid.push({ p, stopAtr, train, test });
        runs.push({ config: { method: method.id, p, stopAtr }, trades });
      }
    }
    // Choix sur l'apprentissage seulement : meilleur total en R avec assez de trades.
    let best = 0;
    grid.forEach((g, k) => {
      const b = grid[best];
      const enough = g.train.trades >= LAB_MIN_TRAIN_TRADES;
      const bEnough = b ? b.train.trades >= LAB_MIN_TRAIN_TRADES : false;
      if (!b || (enough && !bEnough) || (enough === bEnough && g.train.netR > b.train.netR))
        best = k;
    });
    const chosen = grid[best] as LabRow['grid'][number];
    const run = runs[best] as (typeof runs)[number];
    const testTrades = run.trades.filter((t) => t.entryTime >= split && t.reason !== null);
    const testHalves: [number, number] = [0, 0];
    for (const t of testTrades) testHalves[t.entryTime < mid ? 0 : 1] += t.netR;
    let cum = 0;
    const equity = run.trades
      .filter((t) => t.reason !== null && t.exitTime !== null)
      .map((t) => ({ time: t.exitTime as number, value: (cum += t.netR) }));
    return {
      method,
      config: run.config,
      train: chosen.train,
      test: chosen.test,
      testHalves,
      grid,
      equity,
    };
  });
}

export const labMethod = (id: LabMethodId) =>
  LAB_METHODS.find((m) => m.id === id) ?? (LAB_METHODS[0] as LabMethod);
