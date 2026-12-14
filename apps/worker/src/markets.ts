import {
  BTC_CAP_HISTORY_URL,
  CRYPTO_GLOBAL_URL,
  GOLD_HISTORY_URL,
  GOLD_URL,
  SENTIMENT_HISTORY_URL,
  SENTIMENT_URL,
  fredHistory,
  goldHistoryBody,
  parseBtcCapHistory,
  parseCryptoGlobal,
  parseFred,
  parseGold,
  parseGoldHistory,
  parseSentiment,
  parseSentimentHistory,
  type DailyMarkets,
  type LiveMarkets,
  type MarketHistory,
} from '@sentinel/adapters/markets';
import {
  DAILY_OBSERVATIONS,
  DAILY_SERIES,
  DAILY_SERIES_IDS,
  FRED_OBSERVATIONS,
  HISTORY_YEARS,
  MACRO_SERIES,
  MACRO_SERIES_IDS,
  dailyQuote,
  macroFigures,
  type HistoryId,
  type HistoryPoint,
  type MacroSeriesId,
  type Observation,
} from '@sentinel/core';
import { loadJson, type Loaded } from './source.ts';

/** Requêtes simultanées vers FRED, qui refuse les rafales. */
const FRED_BATCH = 4;

const load = <T>(
  name: string,
  url: string,
  ttlSeconds: number,
  parse: (raw: unknown) => T,
  body?: string,
) => loadJson({ name, url, ttlSeconds, ...(body ? { body } : {}) }, parse);

/** Chaque valeur porte son heure : une valeur conservée pendant une panne se voit à sa date. */
export async function liveMarkets(): Promise<LiveMarkets> {
  const [gold, crypto, sentiment] = await Promise.all([
    load('gold-api', GOLD_URL, 30, parseGold),
    load('CoinGecko', CRYPTO_GLOBAL_URL, 300, parseCryptoGlobal),
    load('alternative.me', SENTIMENT_URL, 1800, parseSentiment),
  ]);
  return { gold: gold.data, crypto: crypto.data, sentiment: sentiment.data };
}

const fredUrl = (series: string, key: string, window: Record<string, string>) =>
  `https://api.stlouisfed.org/fred/series/observations?${new URLSearchParams({
    series_id: series,
    file_type: 'json',
    sort_order: 'desc',
    ...window,
    api_key: key,
  }).toString()}`;

/** Séries journalières et dernières valeurs macro : 21 requêtes au plus par heure. */
export async function dailyMarkets(key: string | undefined): Promise<DailyMarkets> {
  if (!key) return { configured: false, quotes: [], figures: {}, failed: [] };
  const ids = [
    ...DAILY_SERIES_IDS.map((id) => DAILY_SERIES[id].fred),
    ...MACRO_SERIES_IDS.map((id) => MACRO_SERIES[id]),
  ];
  const daily = new Set<string>(DAILY_SERIES_IDS.map((id) => DAILY_SERIES[id].fred));
  const failed: string[] = [];
  const series = new Map<string, Observation[]>();
  for (let i = 0; i < ids.length; i += FRED_BATCH) {
    await Promise.all(
      ids.slice(i, i + FRED_BATCH).map(async (id) => {
        const { data, ok } = await load(
          `FRED ${id}`,
          fredUrl(id, key, {
            limit: String(daily.has(id) ? DAILY_OBSERVATIONS : FRED_OBSERVATIONS),
          }),
          3600,
          parseFred,
        );
        if (!ok) failed.push(id);
        series.set(id, data ?? []);
      }),
    );
  }
  const of = (id: string) => series.get(id) ?? [];
  const macro: Partial<Record<MacroSeriesId, Observation[]>> = {};
  for (const id of MACRO_SERIES_IDS) macro[id] = of(MACRO_SERIES[id]);
  return {
    configured: true,
    quotes: DAILY_SERIES_IDS.map((id) => dailyQuote(id, of(DAILY_SERIES[id].fred))).filter(
      (q) => q !== null,
    ),
    figures: macroFigures(macro),
    failed,
  };
}

const HISTORY_TTL = 6 * 3600;

/** Historique d'un indicateur, demandé seulement à l'ouverture de son graphique. */
export async function marketHistory(
  id: HistoryId,
  key: string | undefined,
  now: number,
): Promise<MarketHistory> {
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - HISTORY_YEARS);
  const name = `Historique ${id}`;
  const read = async (): Promise<Loaded<HistoryPoint[]>> => {
    switch (id) {
      case 'gold': {
        const body = goldHistoryBody(from.getTime(), now);
        return load(name, GOLD_HISTORY_URL, 900, parseGoldHistory, body);
      }
      case 'btcCap':
        return load(name, BTC_CAP_HISTORY_URL, HISTORY_TTL, parseBtcCapHistory);
      case 'sentiment':
        return load(name, SENTIMENT_HISTORY_URL, 3600, parseSentimentHistory);
      default: {
        if (!key) return { data: null, ok: false };
        const start = { observation_start: from.toISOString().slice(0, 10) };
        return load(name, fredUrl(DAILY_SERIES[id].fred, key, start), HISTORY_TTL, fredHistory);
      }
    }
  };
  const { data, ok } = await read();
  return { points: data ?? [], stale: !ok };
}
