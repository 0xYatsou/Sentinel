import { ema } from './ema.ts';
import { emaDisplayFrom, rsi, sma, vwapDaily } from './indicators.ts';
import type { Candle } from './market.ts';

/**
 * 5Min (reprise après repli) : reprise neutre de l'indicateur Pine « 5Min » de l'utilisateur,
 * prévu pour des bougies de 5 minutes. Seule la lecture du marché est reprise : ni achat ni
 * vente, ni entrée, ni stop, ni objectif, ni taille de position, ni statistiques de trades.
 */

export interface FiveMinOptions {
  fast: number;
  slow: number;
  trend: number;
  /** Filtre VWAP : clôture du bon côté du VWAP de la journée UTC. */
  vwap: boolean;
  /** Filtre d'unité supérieure : dernière bougie clôturée face à son EMA. */
  higher: boolean;
  higherMs: number;
  higherLength: number;
  /** Bougies dans lesquelles le prix doit avoir touché l'EMA rapide. */
  pullBars: number;
  rsi: number;
  rsiHigh: number;
  rsiLow: number;
  volume: boolean;
  volumeLength: number;
  volumeFactor: number;
  /** Bougies minimum entre deux repères. */
  cooldown: number;
}

/** Réglages du script d'origine. */
export const FIVE_MIN_DEFAULTS: FiveMinOptions = {
  fast: 9,
  slow: 21,
  trend: 50,
  vwap: true,
  higher: true,
  higherMs: 15 * 60_000,
  higherLength: 50,
  pullBars: 3,
  rsi: 7,
  rsiHigh: 75,
  rsiLow: 25,
  volume: true,
  volumeLength: 20,
  volumeFactor: 1,
  cooldown: 3,
};

export type Side = 'up' | 'down';

export interface FiveMinReading {
  index: number;
  /** Tendance en 5 min : EMA de tendance, EMA rapide contre lente, VWAP et unité supérieure. */
  trend: Side | 'none';
  /** Dernière bougie d'unité supérieure clôturée, au-dessus ou sous son EMA. */
  higher: Side | null;
  aboveVwap: boolean | null;
  rsi: number;
}

export interface FiveMin {
  /** Reprises après repli, sur bougies clôturées. */
  signals: { index: number; side: Side }[];
  last: FiveMinReading | null;
}

/**
 * Tendance d'unité supérieure par bougie, sans repeint : bougies regroupées par période
 * (15 min par défaut, alignées sur l'heure UTC), seules les périodes complètes comptent, et
 * chaque bougie lit la période complète qui précède la sienne. `null` tant que l'EMA n'est
 * pas stabilisée (4 × période) ou si la période précédente manque.
 */
export function higherTrend(
  candles: readonly Candle[],
  periodMs: number,
  length: number,
): (Side | null)[] {
  // Durée couverte par période : complète quand ses bougies la couvrent entièrement.
  const covered = new Map<number, { ms: number; close: number }>();
  for (const c of candles) {
    const start = Math.floor(c.openTime / periodMs) * periodMs;
    const b = covered.get(start) ?? { ms: 0, close: c.close };
    covered.set(start, { ms: b.ms + c.closeTime + 1 - c.openTime, close: c.close });
  }
  const buckets = [...covered]
    .filter(([, b]) => b.ms === periodMs)
    .map(([start, b]) => ({ start, close: b.close }));
  const e = ema(
    buckets.map((b) => b.close),
    length,
  );
  const byStart = new Map<number, Side | null>();
  const from = emaDisplayFrom(length);
  buckets.forEach((b, k) => {
    const v = e[k];
    byStart.set(
      b.start,
      k < from || v == null || b.close === v ? null : b.close > v ? 'up' : 'down',
    );
  });
  return candles.map((c) => {
    const start = Math.floor(c.openTime / periodMs) * periodMs;
    return byStart.get(start - periodMs) ?? null;
  });
}

/**
 * Reprise haussière : tendance haussière (clôture > EMA de tendance, EMA rapide > lente,
 * clôture > VWAP, unité supérieure haussière), le plus bas des `pullBars` dernières bougies a
 * touché l'EMA rapide, puis clôture au-dessus d'elle, bougie verte, au-dessus du plus haut
 * précédent, RSI entre 50 et le seuil haut, volume au-dessus de sa moyenne, et au moins
 * `cooldown` bougies depuis le repère précédent. Reprise baissière : l'inverse.
 * Seules les `closed` premières bougies (clôturées) sont lues.
 */
export function fiveMin(
  candles: readonly Candle[],
  closed: number,
  options: Partial<FiveMinOptions> = {},
): FiveMin {
  const o = { ...FIVE_MIN_DEFAULTS, ...options };
  const closes = candles.map((c) => c.close);
  const fast = ema(closes, o.fast);
  const slow = ema(closes, o.slow);
  const trend = ema(closes, o.trend);
  const vwap = vwapDaily(candles);
  const r = rsi(closes, o.rsi);
  const avgVolume = sma(
    candles.map((c) => c.volume),
    o.volumeLength,
  );
  const higher = o.higher ? higherTrend(candles, o.higherMs, o.higherLength) : [];
  const end = Math.min(closed, candles.length);
  const signals: FiveMin['signals'] = [];
  let last: FiveMinReading | null = null;
  let lastSignal = -Infinity;

  for (let i = Math.max(emaDisplayFrom(o.trend), o.pullBars, 1); i < end; i++) {
    const c = candles[i] as Candle;
    const prev = candles[i - 1] as Candle;
    const f = fast[i];
    const s = slow[i];
    const t = trend[i];
    const rv = r[i];
    const v = vwap[i] ?? null;
    if (f == null || s == null || t == null || rv == null) continue;
    const h = o.higher ? (higher[i] ?? null) : null;
    const vwapUp = !o.vwap || (v !== null && c.close > v);
    const vwapDown = !o.vwap || (v !== null && c.close < v);
    const up = c.close > t && f > s && vwapUp && (!o.higher || h === 'up');
    const down = c.close < t && f < s && vwapDown && (!o.higher || h === 'down');
    last = {
      index: i,
      trend: up ? 'up' : down ? 'down' : 'none',
      higher: h,
      aboveVwap: v === null ? null : c.close > v,
      rsi: rv,
    };

    const avg = avgVolume[i];
    const volumeOk = !o.volume || (avg != null && c.volume > avg * o.volumeFactor);
    if (!volumeOk || i - lastSignal < o.cooldown) continue;
    const window = candles.slice(i - o.pullBars + 1, i + 1);
    const lowest = Math.min(...window.map((x) => x.low));
    const highest = Math.max(...window.map((x) => x.high));
    const resumeUp = lowest <= f && c.close > f && c.close > c.open && c.close > prev.high;
    const resumeDown = highest >= f && c.close < f && c.close < c.open && c.close < prev.low;
    let side: Side | null = null;
    if (up && resumeUp && rv > 50 && rv < o.rsiHigh) side = 'up';
    else if (down && resumeDown && rv < 50 && rv > o.rsiLow) side = 'down';
    if (side) {
      signals.push({ index: i, side });
      lastSignal = i;
    }
  }
  return { signals, last };
}
