import { z } from 'zod';
import {
  DAILY_SERIES_IDS,
  MACRO_KINDS,
  cleanHistory,
  type HistoryPoint,
  type Observation,
} from '@sentinel/core';
import { SourceError } from './errors.ts';

/** Marchés hors exchanges : or, marché crypto global, sentiment et séries journalières FRED. */

export const GOLD_URL = 'https://api.gold-api.com/price/XAU';
export const CRYPTO_GLOBAL_URL = 'https://api.coingecko.com/api/v3/global';
export const SENTIMENT_URL = 'https://api.alternative.me/fng/?limit=30';
export const SENTIMENT_HISTORY_URL = 'https://api.alternative.me/fng/?limit=1826';
export const BTC_CAP_HISTORY_URL =
  'https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=365&interval=daily';
/** L'historique de l'or au comptant exige une clé : PAXG, or tokenisé coté sur Hyperliquid. */
export const GOLD_HISTORY_URL = 'https://api.hyperliquid.xyz/info';
export const goldHistoryBody = (from: number, to: number) =>
  JSON.stringify({
    type: 'candleSnapshot',
    req: { coin: 'PAXG', interval: '1d', startTime: from, endTime: to },
  });

const finite = z.number().refine(Number.isFinite);
const positive = finite.refine((n) => n > 0);
const time = z.number().int().positive();

function parse<T>(schema: z.ZodType<T>, raw: unknown, source: string): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new SourceError(`Réponse ${source} invalide`, source);
  return r.data;
}

export const goldSchema = z.object({ price: positive, time });
/** Prix indicatif de l'once en USD ; gold-api.com ne précise pas la place d'origine. */
export function parseGold(raw: unknown): z.infer<typeof goldSchema> {
  const r = parse(
    z.object({
      symbol: z.literal('XAU'),
      currency: z.literal('USD'),
      price: positive,
      updatedAt: z.iso.datetime(),
    }),
    raw,
    'gold-api',
  );
  return { price: r.price, time: Date.parse(r.updatedAt) };
}

export const cryptoSchema = z.object({
  /** Capitalisation totale en USD et variation sur 24 h glissantes (proportion). */
  marketCap: positive,
  change24h: finite,
  /** Parts de la capitalisation totale (proportions). */
  btcDominance: positive,
  usdtDominance: positive,
  time,
});
export function parseCryptoGlobal(raw: unknown): z.infer<typeof cryptoSchema> {
  const { data } = parse(
    z.object({
      data: z.object({
        total_market_cap: z.object({ usd: positive }),
        market_cap_percentage: z.object({ btc: positive, usdt: positive }),
        market_cap_change_percentage_24h_usd: finite,
        updated_at: z.number().int().positive(),
      }),
    }),
    raw,
    'CoinGecko',
  );
  return {
    marketCap: data.total_market_cap.usd,
    change24h: data.market_cap_change_percentage_24h_usd / 100,
    btcDominance: data.market_cap_percentage.btc / 100,
    usdtDominance: data.market_cap_percentage.usdt / 100,
    time: data.updated_at * 1000,
  };
}

export const sentimentSchema = z.object({
  value: z.number().min(0).max(100),
  previous: z.number().min(0).max(100).nullable(),
  classification: z.string().max(40),
  time,
  /** Trente derniers jours, du plus ancien au plus récent. */
  trend: z.array(z.number()).default([]),
});
export function parseSentiment(raw: unknown): z.infer<typeof sentimentSchema> {
  const index = z
    .string()
    .regex(/^\d{1,3}$/)
    .transform(Number)
    .pipe(z.number().max(100));
  const row = z.object({
    value: index,
    value_classification: z.string().max(40),
    timestamp: z.string().regex(/^\d+$/).transform(Number),
  });
  const { data } = parse(z.object({ data: z.array(row).min(1) }), raw, 'alternative.me');
  const [last, previous] = data;
  if (!last) throw new SourceError('Réponse alternative.me vide', 'alternative.me');
  return {
    value: last.value,
    previous: previous?.value ?? null,
    classification: last.value_classification,
    time: last.timestamp * 1000,
    trend: data.map((d) => d.value).reverse(),
  };
}

/** Observations FRED ; « . » signale une valeur non publiée, qui est écartée. */
export function parseFred(raw: unknown): Observation[] {
  const { observations } = parse(
    z.object({
      observations: z.array(
        z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), value: z.string() }),
      ),
    }),
    raw,
    'FRED',
  );
  return observations.flatMap(({ date, value }) =>
    /^-?\d+(\.\d+)?$/.test(value) ? [{ date, value: Number(value) }] : [],
  );
}

export const fredHistory = (raw: unknown): HistoryPoint[] =>
  cleanHistory(
    parseFred(raw).map((o) => ({ time: Date.parse(`${o.date}T00:00:00Z`), value: o.value })),
  );

/** Clôtures journalières du perpétuel PAXG ; la dernière bougie est celle du jour en cours. */
export function parseGoldHistory(raw: unknown): HistoryPoint[] {
  const close = z
    .string()
    .regex(/^\d+(\.\d+)?$/)
    .transform(Number)
    .pipe(positive);
  const rows = parse(
    z.array(z.object({ t: time, s: z.literal('PAXG'), c: close })),
    raw,
    'Hyperliquid',
  );
  return cleanHistory(rows.map((r) => ({ time: r.t, value: r.c })));
}

export function parseBtcCapHistory(raw: unknown): HistoryPoint[] {
  const { market_caps: rows } = parse(
    z.object({ market_caps: z.array(z.tuple([time, finite])) }),
    raw,
    'CoinGecko',
  );
  return cleanHistory(rows.flatMap(([t, value]) => (value > 0 ? [{ time: t, value }] : [])));
}

export function parseSentimentHistory(raw: unknown): HistoryPoint[] {
  const { data } = parse(
    z.object({
      data: z.array(
        z.object({ value: z.string().regex(/^\d{1,3}$/), timestamp: z.string().regex(/^\d+$/) }),
      ),
    }),
    raw,
    'alternative.me',
  );
  return cleanHistory(
    data.map((d) => ({ time: Number(d.timestamp) * 1000, value: Number(d.value) })),
  );
}

/** Réponse de `/api/markets/history/:id`. */
export const historySchema = z.object({
  points: z.array(z.object({ time, value: finite })),
  /** Vrai si la source n'a pas répondu : points anciens ou absents. */
  stale: z.boolean(),
});
export type MarketHistory = z.infer<typeof historySchema>;

/** Réponse de `/api/markets/live`. Une source en panne vaut `null`. */
export const liveMarketsSchema = z.object({
  gold: goldSchema.nullable(),
  crypto: cryptoSchema.nullable(),
  sentiment: sentimentSchema.nullable(),
});
export type LiveMarkets = z.infer<typeof liveMarketsSchema>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Réponse de `/api/markets/daily`. */
export const dailyMarketsSchema = z.object({
  /** Faux si la clé FRED n'est pas configurée dans le service. */
  configured: z.boolean(),
  quotes: z.array(
    z.object({
      id: z.enum(DAILY_SERIES_IDS),
      date: day,
      value: finite,
      change: finite.nullable(),
      previousDate: day.nullable(),
      trend: z.array(finite).default([]),
    }),
  ),
  figures: z.partialRecord(
    z.enum(MACRO_KINDS),
    z.object({
      period: day,
      stats: z.array(
        z.object({
          label: z.string(),
          value: finite,
          unit: z.enum(['percent', 'jobs']),
          signed: z.boolean(),
        }),
      ),
    }),
  ),
  /** Identifiants FRED sans réponse valide. */
  failed: z.array(z.string()),
});
export type DailyMarkets = z.infer<typeof dailyMarketsSchema>;
