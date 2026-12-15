import { emaDisplayFrom, sma, vwapDaily } from './indicators.ts';
import { ema } from './ema.ts';
import type { Candle } from './market.ts';
import { atr } from './signalPro.ts';
import type { Side } from './fiveMin.ts';
import { dateKey, wallTime } from './tz.ts';

/**
 * BTC5m (cassures et replis) : reprise neutre de l'indicateur Pine « BTC5m » de l'utilisateur,
 * prévu pour des bougies de 5 minutes. Repère les cassures d'un range (range d'ouverture de
 * Londres ou de New York pendant leur fenêtre, sinon range de la dernière heure) et les replis
 * sur le niveau cassé, avec une qualité : dorée, normale ou pâle. Ni achat ni vente, ni entrée,
 * ni stop, ni objectif, ni taille de position, ni suivi de trade.
 */

export interface Btc5mOptions {
  /** Range hors session : nombre de bougies (12 = 1 h). */
  boxLength: number;
  openingMinAtr: number;
  openingMaxAtr: number;
  boxMinAtr: number;
  boxMaxAtr: number;
  /** Repli : délai maximum après la cassure, en bougies. */
  retestBars: number;
  /** Repli : tolérance autour du niveau cassé, en ATR. */
  retestTolerance: number;
  cooldown: number;
  /** Unité supérieure (durée d'une bougie) et période de son EMA. */
  higherMs: number;
  higherLength: number;
  vwap: boolean;
  volumeLength: number;
  volumeFactor: number;
  /** Afficher aussi les repères pâles (un filtre manque). */
  weak: boolean;
}

/** Réglages du script d'origine. */
export const BTC5M_DEFAULTS: Btc5mOptions = {
  boxLength: 12,
  openingMinAtr: 0.5,
  openingMaxAtr: 3,
  boxMinAtr: 1,
  boxMaxAtr: 4,
  retestBars: 12,
  retestTolerance: 0.2,
  cooldown: 3,
  higherMs: 3_600_000,
  higherLength: 50,
  vwap: true,
  volumeLength: 20,
  volumeFactor: 1,
  weak: true,
};

export type OpeningSession = 'london' | 'newYork';
export type RangeKind = OpeningSession | 'hour';
export type Quality = 'gold' | 'normal' | 'weak';

/** Sessions du script : range d'ouverture puis fenêtre dorée, du lundi au vendredi, heure locale. */
export const OPENING_SESSIONS: Record<
  OpeningSession,
  { timeZone: string; range: [number, number]; window: [number, number] }
> = {
  london: {
    timeZone: 'Europe/London',
    range: [8 * 60, 8 * 60 + 15],
    window: [8 * 60 + 15, 10 * 60],
  },
  newYork: {
    timeZone: 'America/New_York',
    range: [9 * 60 + 30, 9 * 60 + 45],
    window: [9 * 60 + 45, 11 * 60 + 30],
  },
};

export interface OpeningRange {
  session: OpeningSession;
  /** Ouverture de la première bougie du range. */
  start: number;
  /** Fin de la dernière bougie de la fenêtre dorée reçue. */
  end: number;
  high: number;
  low: number;
}

export interface Btc5mSignal {
  index: number;
  side: Side;
  kind: 'breakout' | 'retest';
  quality: Quality;
  range: RangeKind;
}

export interface Btc5mReading {
  index: number;
  /** Fenêtre dorée en cours, range d'ouverture en formation, ou rien. */
  session: { name: OpeningSession; phase: 'range' | 'window' } | null;
  higher: Side | null;
  aboveVwap: boolean | null;
  volumeOk: boolean;
  range: RangeKind;
  rangeSize: number;
  rangeState: 'ok' | 'small' | 'large' | null;
}

export interface Btc5m {
  signals: Btc5mSignal[];
  ranges: OpeningRange[];
  last: Btc5mReading | null;
}

/**
 * Tendance d'unité supérieure par bougie, sans repeint : chaque bougie lit la dernière bougie
 * d'unité supérieure close avant son ouverture, face à son EMA (`null` avant 4 × la période).
 */
export function higherTrendFrom(
  candles: readonly Candle[],
  higher: readonly Candle[],
  length: number,
): (Side | null)[] {
  const e = ema(
    higher.map((c) => c.close),
    length,
  );
  const from = emaDisplayFrom(length);
  const out: (Side | null)[] = [];
  let k = -1;
  for (const c of candles) {
    while (k + 1 < higher.length && (higher[k + 1] as Candle).closeTime < c.openTime) k++;
    const h = higher[k];
    const v = e[k];
    out.push(k < from || !h || v == null || h.close === v ? null : h.close > v ? 'up' : 'down');
  }
  return out;
}

interface SessionState {
  high: number;
  low: number;
  day: string;
  start: number;
  inRange: boolean;
}

const minuteOf = (w: { hour: number; minute: number }) => w.hour * 60 + w.minute;
const within = (m: number, [a, b]: [number, number]) => m >= a && m < b;

/**
 * Cassure : clôture au-delà du range alors que la précédente ne l'était pas, bougie de même
 * sens, range de taille correcte (en ATR 14). Repli : dans le délai, le prix revient sur le
 * niveau cassé (à la tolérance près) et clôture du bon côté, bougie de même sens ; un repli
 * repéré n'est plus repris, et une clôture au-delà du milieu du range l'annule.
 * Qualité : tendance d'unité supérieure, VWAP et volume alignés ; dorée si, en plus, le range
 * est un range d'ouverture et la fenêtre dorée est en cours ; pâle si un filtre manque.
 */
export function btc5m(
  candles: readonly Candle[],
  closed: number,
  higher: readonly (Side | null)[],
  options: Partial<Btc5mOptions> = {},
): Btc5m {
  const o = { ...BTC5M_DEFAULTS, ...options };
  const a = atr(candles, 14);
  const vwap = vwapDaily(candles);
  const avgVolume = sma(
    candles.map((c) => c.volume),
    o.volumeLength,
  );
  const states: Record<OpeningSession, SessionState | null> = { london: null, newYork: null };
  const ranges: OpeningRange[] = [];
  const signals: Btc5mSignal[] = [];
  let last: Btc5mReading | null = null;
  let retest: {
    side: Side;
    level: number;
    mid: number;
    index: number;
    opening: boolean;
    range: RangeKind;
    used: boolean;
  } | null = null;
  let lastSignal = -Infinity;
  const end = Math.min(closed, candles.length);

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i] as Candle;
    const phase: Partial<Record<OpeningSession, 'range' | 'window'>> = {};
    for (const name of ['london', 'newYork'] as const) {
      const spec = OPENING_SESSIONS[name];
      const w = wallTime(c.openTime, spec.timeZone);
      const day = dateKey(c.openTime, spec.timeZone);
      const weekday = w.weekday >= 1 && w.weekday <= 5;
      const m = minuteOf(w);
      const inRange = weekday && within(m, spec.range);
      const inWindow = weekday && within(m, spec.window);
      const s = states[name];
      if (inRange && !s?.inRange) {
        states[name] = { high: c.high, low: c.low, day, start: c.openTime, inRange: true };
      } else if (inRange && s) {
        s.high = Math.max(s.high, c.high);
        s.low = Math.min(s.low, c.low);
      } else if (s) s.inRange = false;
      const now = states[name];
      if (inRange) phase[name] = 'range';
      if (inWindow && now?.day === day) {
        phase[name] = 'window';
        const r = ranges.find((x) => x.session === name && x.start === now.start);
        if (r) r.end = c.closeTime + 1;
        else
          ranges.push({
            session: name,
            start: now.start,
            end: c.closeTime + 1,
            high: now.high,
            low: now.low,
          });
      }
    }
    if (i >= end || i < o.boxLength) continue;

    const atrV = a[i];
    const prev = candles[i - 1] as Candle;
    const window = candles.slice(i - o.boxLength, i);
    const opening: OpeningSession | null =
      phase.london === 'window' ? 'london' : phase.newYork === 'window' ? 'newYork' : null;
    const st = opening ? states[opening] : null;
    const kind: RangeKind = opening ?? 'hour';
    const hi = st ? st.high : Math.max(...window.map((x) => x.high));
    const lo = st ? st.low : Math.min(...window.map((x) => x.low));
    const mid = (hi + lo) / 2;
    const size = hi - lo;
    const minA = opening ? o.openingMinAtr : o.boxMinAtr;
    const maxA = opening ? o.openingMaxAtr : o.boxMaxAtr;
    const sizeOk = atrV != null && size >= minA * atrV && size <= maxA * atrV;
    const avg = avgVolume[i];
    const volumeOk = avg != null && c.volume > avg * o.volumeFactor;
    const v = vwap[i] ?? null;
    const h = higher[i] ?? null;

    // Repli annulé : retour au-delà du milieu du range, ou délai dépassé.
    if (retest) {
      const back = retest.side === 'up' ? c.close < retest.mid : c.close > retest.mid;
      if (back || i - retest.index > o.retestBars) retest = null;
    }
    const brkUp = sizeOk && c.close > hi && prev.close <= hi && c.close > c.open;
    const brkDn = sizeOk && c.close < lo && prev.close >= lo && c.close < c.open;
    const tol = o.retestTolerance * (atrV ?? 0);
    const r = retest;
    const retUp =
      !brkUp &&
      r?.side === 'up' &&
      !r.used &&
      i - r.index >= 2 &&
      c.low <= r.level + tol &&
      c.close > r.level &&
      c.close > c.open;
    const retDn =
      !brkDn &&
      r?.side === 'down' &&
      !r.used &&
      i - r.index >= 2 &&
      c.high >= r.level - tol &&
      c.close < r.level &&
      c.close < c.open;
    if (brkUp || brkDn)
      retest = {
        side: brkUp ? 'up' : 'down',
        level: brkUp ? hi : lo,
        mid,
        index: i,
        opening: opening !== null,
        range: kind,
        used: false,
      };

    const up = (brkUp || retUp) && !(brkDn || retDn);
    const down = (brkDn || retDn) && !(brkUp || retUp);
    if ((up || down) && i - lastSignal >= o.cooldown) {
      const side: Side = up ? 'up' : 'down';
      const breakout = up ? brkUp : brkDn;
      const aligned =
        h === side && (!o.vwap || (v !== null && (up ? c.close > v : c.close < v))) && volumeOk;
      const fromOpening = breakout ? opening !== null : (r?.opening ?? false);
      const quality: Quality =
        aligned && fromOpening && opening !== null ? 'gold' : aligned ? 'normal' : 'weak';
      if (quality !== 'weak' || o.weak) {
        signals.push({
          index: i,
          side,
          kind: breakout ? 'breakout' : 'retest',
          quality,
          range: breakout ? kind : (r?.range ?? kind),
        });
        lastSignal = i;
        if (!breakout && r) r.used = true;
      }
    }

    const forming: OpeningSession | null =
      phase.london === 'range' ? 'london' : phase.newYork === 'range' ? 'newYork' : null;
    last = {
      index: i,
      session: opening
        ? { name: opening, phase: 'window' }
        : forming
          ? { name: forming, phase: 'range' }
          : null,
      higher: h,
      aboveVwap: v === null ? null : c.close > v,
      volumeOk,
      range: kind,
      rangeSize: size,
      rangeState:
        atrV == null ? null : size < minA * atrV ? 'small' : size > maxA * atrV ? 'large' : 'ok',
    };
  }
  return { signals, ranges, last };
}
