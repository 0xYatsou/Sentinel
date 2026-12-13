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

const TIMEOUT_MS = 10_000;
/** CoinGecko refuse les requêtes sans client déclaré. Nom générique, sans donnée personnelle. */
const HEADERS = { accept: 'application/json', 'user-agent': 'market-dashboard/1.0' };

/** Après un échec, la source est laissée au repos au lieu d'être sollicitée à chaque page ouverte. */
const PAUSE_MS = 5 * 60_000;
/** Requêtes simultanées vers FRED, qui refuse les rafales. */
const FRED_BATCH = 4;

interface Entry {
  data: unknown;
  /** Pas de nouvelle requête avant cet instant. */
  until: number;
  ok: boolean;
}
/**
 * Dernière réponse valide par source. Données publiques identiques pour tous, jamais liées à une
 * requête ni à la clé. Simple économie d'appels : perdue sans conséquence si l'instance redémarre.
 */
const memory = new Map<string, Entry>();
export const clearMarketsMemory = () => memory.clear();

interface Loaded<T> {
  /** Dernière valeur valide, éventuellement antérieure à une panne ; `null` si aucune. */
  data: T | null;
  ok: boolean;
}

/**
 * Lecture d'une source publique. L'adresse n'est jamais journalisée, car celle de FRED contient
 * la clé : seuls la source et l'état le sont.
 */
async function load<T>(
  source: string,
  url: string,
  ttlSeconds: number,
  parse: (raw: unknown) => T,
  body?: string,
): Promise<Loaded<T>> {
  // Une source est toujours lue avec le même analyseur : le type mémorisé est donc le bon.
  const known = memory.get(source) as (Entry & Loaded<T>) | undefined;
  if (known && Date.now() < known.until) return { data: known.data, ok: known.ok };
  let reason = 'injoignable';
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body
        ? // Une requête POST n'est pas identifiée par son adresse : pas de cache Cloudflare.
          { method: 'POST', body, headers: { ...HEADERS, 'content-type': 'application/json' } }
        : {
            headers: HEADERS,
            cf: {
              cacheTtlByStatus: { '200-299': ttlSeconds, '300-599': 0 },
              cacheEverything: true,
            },
          }),
    });
    reason = res.ok ? 'réponse invalide' : `réponse ${res.status}`;
    if (res.ok) {
      const data = parse(await res.json());
      memory.set(source, { data, ok: true, until: Date.now() + ttlSeconds * 1000 });
      return { data, ok: true };
    }
  } catch {
    // Détail volontairement ignoré : le message d'erreur pourrait contenir l'adresse.
  }
  console.error(JSON.stringify({ level: 'error', message: 'Source indisponible', source, reason }));
  const data = known?.data ?? null;
  memory.set(source, { data, ok: false, until: Date.now() + PAUSE_MS });
  return { data, ok: false };
}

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
  const failed: string[] = [];
  const series = new Map<string, Observation[]>();
  for (let i = 0; i < ids.length; i += FRED_BATCH) {
    await Promise.all(
      ids.slice(i, i + FRED_BATCH).map(async (id) => {
        const { data, ok } = await load(
          `FRED ${id}`,
          fredUrl(id, key, { limit: String(FRED_OBSERVATIONS) }),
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
