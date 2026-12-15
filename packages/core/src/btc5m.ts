import { emaDisplayFrom, sma, vwapDaily } from './indicators.ts';
import { ema } from './ema.ts';
import type { Candle } from './market.ts';
import { atr } from './signalPro.ts';
import type { Side } from './fiveMin.ts';
import { wallTime } from './tz.ts';

/**
 * BTC5m — Cassures & Replis : traduction fidèle du script Pine « BTC5m.pine » de l'utilisateur
 * (version 6), à sa demande expresse du 15/12/2026. Mêmes calculs, même ordre d'évaluation,
 * mêmes réglages par défaut, y compris les signaux ACHAT / VENTE, l'entrée, le stop, l'objectif,
 * la taille en BTC et le suivi du trade. Affichage seulement : aucun ordre, aucune connexion à
 * une plateforme. Les numéros de ligne cités renvoient au script d'origine.
 *
 * Différences inévitables : l'historique de 5 min chargé est plus court que sur TradingView (les
 * états du script partent de la première bougie chargée), et la bougie en cours est lue comme
 * TradingView la lit à l'instant du calcul.
 */

export interface Btc5mOptions {
  /** « Range hors session : nb de bougies (12 = 1h) » */
  boxLength: number;
  openingMinAtr: number;
  openingMaxAtr: number;
  boxMinAtr: number;
  boxMaxAtr: number;
  /** « Repli : délai max après la cassure (bougies) » */
  retestBars: number;
  /** « Repli : tolérance autour du niveau cassé (x ATR) » */
  retestTolerance: number;
  cooldown: number;
  /** « Tendance : unité supérieure » (durée d'une bougie) et « Tendance : EMA ». */
  higherMs: number;
  higherLength: number;
  vwap: boolean;
  volumeLength: number;
  volumeFactor: number;
  /** « Risque par trade ($) » */
  riskUsd: number;
  /** « Pas de quantité BTC (Hyperliquid = 0.00001) » */
  qtyStep: number;
  /** « Objectif (en R) » */
  tpR: number;
  slAtr: number;
  slMinAtr: number;
  /** « Alerte « sortir » si TP non atteint après N bougies » */
  exitBars: number;
  /** « Arrêter le suivi du trade après N bougies » */
  maxBars: number;
  /** « Afficher les signaux pâles (un filtre manque) » */
  weak: boolean;
  levels: boolean;
  boxes: boolean;
  /** « Afficher le range 1h hors session » */
  range: boolean;
  vwapLine: boolean;
  dashboard: boolean;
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
  riskUsd: 50,
  qtyStep: 0.00001,
  tpR: 2,
  slAtr: 1,
  slMinAtr: 0.3,
  exitBars: 3,
  maxBars: 24,
  weak: true,
  levels: true,
  boxes: true,
  range: false,
  vwapLine: true,
  dashboard: true,
};

/** Couleurs du script : dorée, achat, vente, pâle. */
export const BTC5M_COLORS = {
  gold: '#FFC107',
  buy: '#00C853',
  sell: '#FF1744',
  weak: '#9E9E9E',
  /** `color.blue` de TradingView. */
  entry: '#2196F3',
  time: '#FF9800',
  vwap: '#9C27B0',
} as const;

export type OpeningSession = 'london' | 'newYork';
/** 2 = doré, 1 = normal, 0 = pâle (ligne 196 du script). */
export type Quality = 0 | 1 | 2;

/** Sessions du script (lignes 11 à 14), du lundi au vendredi, heure locale de chaque place. */
export const OPENING_SESSIONS: Record<
  OpeningSession,
  { timeZone: string; range: [number, number]; window: [number, number]; label: string }
> = {
  london: {
    timeZone: 'Europe/London',
    range: [8 * 60, 8 * 60 + 15],
    window: [8 * 60 + 15, 10 * 60],
    label: 'Londres',
  },
  newYork: {
    timeZone: 'America/New_York',
    range: [9 * 60 + 30, 9 * 60 + 45],
    window: [9 * 60 + 45, 11 * 60 + 30],
    label: 'New York',
  },
};

export interface Btc5mSignal {
  index: number;
  side: Side;
  breakout: boolean;
  quality: Quality;
  entry: number;
  sl: number;
  tp: number;
  qty: number;
  /** Dernière bougie jusqu'où les lignes Entrée / SL / TP sont prolongées. */
  end: number;
  /** Fin du suivi du trade ; `null` s'il est encore suivi. */
  exit: Btc5mTradeEnd | null;
}

/**
 * Fin d'un trade suivi par le script : SL ou TP touché (SL d'abord si les deux le sont dans la
 * même bougie), suivi arrêté après N bougies, ou remplacé par un signal de sens inverse.
 * Ces deux derniers cas se lisent à la clôture de la bougie.
 */
export interface Btc5mTradeEnd {
  index: number;
  price: number;
  reason: 'SL' | 'TP' | 'Fin du suivi' | 'Signal inverse';
}

export interface Btc5mExit {
  index: number;
  kind: 'SL' | 'TP' | 'TEMPS';
  /** Prix du repère : stop, objectif ou clôture. */
  price: number;
  side: Side;
}

export interface Btc5mBox {
  session: OpeningSession;
  start: number;
  end: number;
  high: number;
  low: number;
}

/** Tableau de bord, lu sur la dernière bougie comme `barstate.islast`. */
export interface Btc5mDashboard {
  session: string;
  goldWindow: boolean;
  higher: Side | null;
  /** `close > vwapV` : faux aussi sans VWAP, comme dans le script. */
  aboveVwap: boolean;
  volumeOk: boolean;
  rangeName: string;
  rangeSize: number | null;
  sizeState: 'OK' | 'trop petit' | 'trop grand';
  trade: { side: Side; qty: number } | null;
}

export interface Btc5m {
  signals: Btc5mSignal[];
  exits: Btc5mExit[];
  boxes: Btc5mBox[];
  /** VWAP (`ta.vwap(hlc3)`, journée UTC). */
  vwap: (number | null)[];
  /** Range 1h hors session (lignes 262 et 263) : `null` pendant un range d'ouverture. */
  rangeHigh: (number | null)[];
  rangeLow: (number | null)[];
  dashboard: Btc5mDashboard | null;
}

/**
 * Tendance d'unité supérieure, comme `request.security(…, ta.ema(close, n)[1], lookahead_on)` :
 * chaque bougie lit la dernière bougie d'unité supérieure close avant son ouverture, face à son
 * EMA. `null` tant que l'EMA n'est pas stabilisée (4 × période) sur l'historique reçu.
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

const within = (m: number, [a, b]: [number, number]) => m >= a && m < b;

const HOUR = 3_600_000;
/** Heure murale par heure UTC : Londres et New York changent d'heure à l'heure pile. */
const wallCache = new Map<string, { weekday: number; minutes: number }>();
function localMinutes(t: number, timeZone: string): { weekday: number; minutes: number } {
  const start = Math.floor(t / HOUR) * HOUR;
  const key = `${timeZone}:${start}`;
  let base = wallCache.get(key);
  if (!base) {
    const w = wallTime(start, timeZone);
    base = { weekday: w.weekday, minutes: w.hour * 60 + w.minute };
    if (wallCache.size > 200_000) wallCache.clear();
    wallCache.set(key, base);
  }
  return { weekday: base.weekday, minutes: base.minutes + Math.floor((t - start) / 60_000) };
}

/** `time(timeframe.period, session, tz)` non nul : bougie ouverte dans la plage, lundi à vendredi. */
function inSession(openTime: number, timeZone: string, range: [number, number]): boolean {
  const w = localMinutes(openTime, timeZone);
  return w.weekday >= 1 && w.weekday <= 5 && within(w.minutes, range);
}

/**
 * Exécute le script bougie par bougie. `closed` : nombre de bougies clôturées
 * (`barstate.isconfirmed` faux pour la bougie en cours, qui ne déclenche donc aucun signal).
 * `higher` : tendance d'unité supérieure par bougie (voir `higherTrendFrom`).
 */
export function btc5m(
  candles: readonly Candle[],
  closed: number,
  higher: readonly (Side | null)[],
  options: Partial<Btc5mOptions> = {},
): Btc5m {
  const o = { ...BTC5M_DEFAULTS, ...options };
  const atrS = atr(candles, 14);
  const vwap = vwapDaily(candles);
  const volAvg = sma(
    candles.map((c) => c.volume),
    o.volumeLength,
  );

  // f_session (lignes 63 à 77) : var hi, lo, startBar par place.
  const sess = {
    london: { hi: NaN, lo: NaN, start: NaN, inOr: false, box: null as Btc5mBox | null },
    newYork: { hi: NaN, lo: NaN, start: NaN, inOr: false, box: null as Btc5mBox | null },
  };
  // Suivi du trade (lignes 98 à 106).
  let tDir = 0;
  let tSl = NaN;
  let tTp = NaN;
  let tQty = NaN;
  let tBar = NaN;
  let tTimeAlert = false;
  let current: Btc5mSignal | null = null;
  // Dernier niveau cassé (lignes 146 à 151).
  let rDir = 0;
  let rLvl = NaN;
  let rMid = NaN;
  let rBar = NaN;
  let rIsOR = false;
  let rUsed = false;
  let lastSig = -100000;

  const signals: Btc5mSignal[] = [];
  const exits: Btc5mExit[] = [];
  const boxes: Btc5mBox[] = [];
  let dashboard: Btc5mDashboard | null = null;
  const rangeHigh: (number | null)[] = [];
  const rangeLow: (number | null)[] = [];

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i] as Candle;
    const prev = candles[i - 1];
    const a = atrS[i] ?? NaN;
    const v = vwap[i] ?? NaN;
    const avg = volAvg[i];
    const volOk = avg != null && c.volume > avg * o.volumeFactor;
    const h = higher[i] ?? null;
    const htfUp = h === 'up';
    const htfDn = h === 'down';

    // Ranges d'ouverture.
    const flags = {} as Record<OpeningSession, { inOr: boolean; inAct: boolean; wasOr: boolean }>;
    for (const name of ['london', 'newYork'] as const) {
      const spec = OPENING_SESSIONS[name];
      const s = sess[name];
      const inOr = inSession(c.openTime, spec.timeZone, spec.range);
      const inAct = inSession(c.openTime, spec.timeZone, spec.window);
      const wasOr = s.inOr;
      if (inOr && !wasOr) {
        s.hi = c.high;
        s.lo = c.low;
        s.start = c.openTime;
      } else if (inOr) {
        s.hi = Math.max(s.hi, c.high);
        s.lo = Math.min(s.lo, c.low);
      }
      s.inOr = inOr;
      flags[name] = { inOr, inAct, wasOr };
    }
    const lon = flags.london;
    const ny = flags.newYork;
    const goldWindow = lon.inAct || ny.inAct;

    // Range utilisé (lignes 82 à 95).
    let boxHi = NaN;
    let boxLo = NaN;
    if (i >= o.boxLength) {
      boxHi = -Infinity;
      boxLo = Infinity;
      for (let k = i - o.boxLength; k < i; k++) {
        const b = candles[k] as Candle;
        boxHi = Math.max(boxHi, b.high);
        boxLo = Math.min(boxLo, b.low);
      }
    }
    const useLon = lon.inAct && !Number.isNaN(sess.london.hi);
    const useNy = ny.inAct && !Number.isNaN(sess.newYork.hi) && !useLon;
    const isOR = useLon || useNy;
    const rngHi = useLon ? sess.london.hi : useNy ? sess.newYork.hi : boxHi;
    const rngLo = useLon ? sess.london.lo : useNy ? sess.newYork.lo : boxLo;
    const rngMid = (rngHi + rngLo) / 2;
    const rngSz = rngHi - rngLo;
    const minA = isOR ? o.openingMinAtr : o.boxMinAtr;
    const maxA = isOR ? o.openingMaxAtr : o.boxMaxAtr;
    const sizeOk = rngSz >= minA * a && rngSz <= maxA * a;
    rangeHigh.push(isOR || Number.isNaN(rngHi) ? null : rngHi);
    rangeLow.push(isOR || Number.isNaN(rngLo) ? null : rngLo);
    const rngName = useLon ? 'range Londres' : useNy ? 'range New York' : 'range 1h';

    // Suivi du trade en cours (lignes 108 à 140).
    let exitMsg = '';
    if (tDir === 1) {
      if (c.low <= tSl) exitMsg = 'SL';
      else if (c.high >= tTp) exitMsg = 'TP';
    } else if (tDir === -1) {
      if (c.high >= tSl) exitMsg = 'SL';
      else if (c.low <= tTp) exitMsg = 'TP';
    }
    let endTrade = exitMsg === 'SL' || exitMsg === 'TP';
    if (tDir !== 0 && !endTrade) {
      if (!tTimeAlert && i - tBar >= o.exitBars) {
        exitMsg = 'TEMPS';
        tTimeAlert = true;
      } else if (i - tBar >= o.maxBars) endTrade = true;
    }
    if (tDir !== 0 && current) current.end = i;
    if (exitMsg && tDir !== 0) {
      const side: Side = tDir === 1 ? 'up' : 'down';
      exits.push({
        index: i,
        kind: exitMsg as Btc5mExit['kind'],
        price: exitMsg === 'SL' ? tSl : exitMsg === 'TP' ? tTp : c.close,
        side,
      });
    }
    if (endTrade && current)
      current.exit =
        exitMsg === 'SL' || exitMsg === 'TP'
          ? { index: i, price: exitMsg === 'SL' ? tSl : tTp, reason: exitMsg }
          : { index: i, price: c.close, reason: 'Fin du suivi' };
    if (endTrade) {
      tDir = 0;
      current = null;
    }

    // Cassures et replis (lignes 145 à 186).
    if (rDir === 1 && (c.close < rMid || i - rBar > o.retestBars)) rDir = 0;
    if (rDir === -1 && (c.close > rMid || i - rBar > o.retestBars)) rDir = 0;
    const prevClose = prev?.close ?? NaN;
    const brkUp = sizeOk && c.close > rngHi && prevClose <= rngHi && c.close > c.open;
    const brkDn = sizeOk && c.close < rngLo && prevClose >= rngLo && c.close < c.open;
    const retUp =
      !brkUp &&
      rDir === 1 &&
      !rUsed &&
      i - rBar >= 2 &&
      c.low <= rLvl + o.retestTolerance * a &&
      c.close > rLvl &&
      c.close > c.open;
    const retDn =
      !brkDn &&
      rDir === -1 &&
      !rUsed &&
      i - rBar >= 2 &&
      c.high >= rLvl - o.retestTolerance * a &&
      c.close < rLvl &&
      c.close < c.open;
    const retMid = rMid;
    const retIsOR = rIsOR;
    if (brkUp || brkDn) {
      rDir = brkUp ? 1 : -1;
      rLvl = brkUp ? rngHi : rngLo;
      rMid = rngMid;
      rBar = i;
      rIsOR = isOR;
      rUsed = false;
    }

    // Qualité du signal (lignes 189 à 203).
    const longOk = htfUp && (!o.vwap || c.close > v) && volOk;
    const shortOk = htfDn && (!o.vwap || c.close < v) && volOk;
    const confirmed = i < closed;
    const upSig = confirmed && (brkUp || retUp) && !(brkDn || retDn);
    const dnSig = confirmed && (brkDn || retDn) && !(brkUp || retUp);
    const sigIsOR = (upSig && brkUp) || (dnSig && brkDn) ? isOR : retIsOR;
    const sigOk = upSig ? longOk : shortOk;
    const quality: Quality = sigOk && sigIsOR && goldWindow ? 2 : sigOk ? 1 : 0;
    const cooldownOk = i - lastSig >= o.cooldown;
    const fireLong = upSig && cooldownOk && tDir !== 1 && (quality > 0 || o.weak);
    const fireShort = dnSig && cooldownOk && tDir !== -1 && (quality > 0 || o.weak);

    // Nouveau signal (lignes 213 à 248).
    if (fireLong || fireShort) {
      const dir = fireLong ? 1 : -1;
      if (current) current.exit = { index: i, price: c.close, reason: 'Signal inverse' };
      const isBrk = dir === 1 ? brkUp : brkDn;
      const midLvl = isBrk ? rngMid : retMid;
      const slMax = c.close - dir * o.slAtr * a;
      const slMin = c.close - dir * o.slMinAtr * a;
      const sl =
        dir === 1
          ? Math.min(Math.max(midLvl, slMax), slMin)
          : Math.max(Math.min(midLvl, slMax), slMin);
      const risk = Math.abs(c.close - sl);
      // `syminfo.pointvalue` vaut 1 sur un perp BTC coté en USDC.
      const qty = Math.floor(o.riskUsd / risk / o.qtyStep) * o.qtyStep;
      tDir = dir;
      tSl = sl;
      tTp = c.close + dir * risk * o.tpR;
      tQty = qty;
      tBar = i;
      tTimeAlert = false;
      lastSig = i;
      if (!isBrk) rUsed = true;
      current = {
        index: i,
        side: dir === 1 ? 'up' : 'down',
        breakout: isBrk,
        quality,
        entry: c.close,
        sl,
        tp: tTp,
        qty: tQty,
        end: i + 1,
        exit: null,
      };
      signals.push(current);
    }

    // Rectangles des ranges d'ouverture (lignes 262 à 276).
    for (const name of ['london', 'newYork'] as const) {
      const f = flags[name];
      const s = sess[name];
      if (f.wasOr && !f.inOr) {
        s.box = { session: name, start: s.start, end: c.openTime, high: s.hi, low: s.lo };
        boxes.push(s.box);
      } else if (f.inAct && s.box) s.box.end = c.openTime;
    }

    if (i === candles.length - 1) {
      dashboard = {
        session: lon.inAct
          ? 'Londres ★'
          : ny.inAct
            ? 'New York ★'
            : lon.inOr
              ? 'Londres (range en cours)'
              : ny.inOr
                ? 'New York (range en cours)'
                : 'Hors session',
        goldWindow,
        higher: h,
        aboveVwap: c.close > v,
        volumeOk: volOk,
        rangeName: rngName,
        rangeSize: Number.isNaN(rngSz) ? null : rngSz,
        sizeState: sizeOk ? 'OK' : rngSz < minA * a ? 'trop petit' : 'trop grand',
        trade: tDir === 0 ? null : { side: tDir === 1 ? 'up' : 'down', qty: tQty },
      };
    }
  }
  return { signals, exits, boxes, vwap, rangeHigh, rangeLow, dashboard };
}
