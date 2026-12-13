import { OKX_RATIO_RELAY, fetchLongShort, hyperliquidSource } from '@sentinel/adapters';
import { macroCalendarSchema } from '@sentinel/adapters/macro';
import { dailyMarketsSchema, liveMarketsSchema } from '@sentinel/adapters/markets';
import { newsSchema } from '@sentinel/adapters/news';
import {
  EMA_WARMUP_BARS,
  INTERVAL_MS,
  buildBriefing,
  closedCandles,
  computeLevels,
  lastClosedSession,
  mergeMacroEvents,
  nextSession,
  scanTrend,
  scheduledMacroEvents,
  type Briefing,
  type BriefingKind,
  type Candle,
} from '@sentinel/core';

const QUARTER = INTERVAL_MS['15m'];
const TREND_INTERVALS = ['1h', '4h', '1d'] as const;

/** Clôture de la bougie 15 min qui se termine exactement à `instant`, sinon `null`. */
const priceAt = (candles: readonly Candle[], instant: number) =>
  candles.find((c) => c.openTime + QUARTER === instant)?.close ?? null;

/**
 * Rassemble les données d'un briefing. Chaque source est indépendante : une panne laisse un manque
 * signalé. `null` si rien n'a répondu, pour réessayer au lieu d'archiver un briefing vide.
 */
export async function collectBriefing(
  kind: BriefingKind,
  archive: readonly Briefing[],
  signal: AbortSignal,
): Promise<Briefing | null> {
  const now = Date.now();
  const session = nextSession(now);
  const previous = lastClosedSession(now);
  const source = hyperliquidSource;

  const orNull = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
  const api = <T>(path: string, parse: (raw: unknown) => T) =>
    orNull(
      fetch(path, { signal }).then(async (res) => {
        if (!res.ok) throw new Error(`réponse ${res.status}`);
        return parse(await res.json());
      }),
    );
  const bars = previous ? Math.ceil((now - previous.close) / QUARTER) + 4 : 4;

  const [quarters, trends, snapshot, ratios, live, daily, macro, news] = await Promise.all([
    Promise.all(
      source.coins.map((coin) => orNull(source.fetchCandles(coin, '15m', bars, { signal }))),
    ),
    Promise.all(
      TREND_INTERVALS.map((i) =>
        orNull(source.fetchCandles('BTC', i, EMA_WARMUP_BARS + 140, { signal })),
      ),
    ),
    source.derivatives ? orNull(source.derivatives.fetchSnapshot('BTC', { signal })) : null,
    orNull(fetchLongShort('binance', 'BTC', '1h', { signal, okxBase: OKX_RATIO_RELAY })),
    api('/api/markets/live', (raw) => liveMarketsSchema.parse(raw)),
    api('/api/markets/daily', (raw) => dailyMarketsSchema.parse(raw)),
    api('/api/macro/calendar', (raw) => macroCalendarSchema.parse(raw)),
    api('/api/news', (raw) => newsSchema.parse(raw)),
  ]);
  signal.throwIfAborted();
  if (quarters.every((q) => !q) && !live && !news) return null;

  const btc = quarters[source.coins.indexOf('BTC')] ?? null;
  const dailyCandles = trends[TREND_INTERVALS.indexOf('1d')];
  const accounts = ratios?.rows.find((r) => r.id === 'accounts')?.value;
  const last = archive.find((b) => b.kind !== 'manual') ?? null;

  return buildBriefing({
    kind,
    now,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    session,
    previous,
    prices: source.coins.map((coin, i) => {
      const candles = quarters[i];
      return {
        coin,
        price: candles?.at(-1)?.close ?? null,
        previousClose: candles && previous ? priceAt(candles, previous.close) : null,
      };
    }),
    btcAtOpen: btc && session ? priceAt(btc, session.open) : null,
    btcDailyOpen: dailyCandles ? computeLevels(dailyCandles, now).dailyOpen : null,
    btcTrend: TREND_INTERVALS.map((interval, i) => {
      const candles = trends[i];
      return { interval, cell: candles ? scanTrend(closedCandles(candles, now)) : null };
    }),
    btcFunding: snapshot
      ? { rate: snapshot.fundingRate, intervalHours: snapshot.fundingIntervalHours }
      : null,
    btcOpenInterest: snapshot?.openInterest ?? null,
    ratio:
      ratios && accounts
        ? {
            exchange: 'Binance',
            instrument: ratios.instrument,
            ratio: accounts.ratio,
            longShare: accounts.longShare,
          }
        : null,
    gold: live?.gold ?? null,
    daily: daily?.quotes ?? [],
    events: mergeMacroEvents(macro?.events ?? [], scheduledMacroEvents()),
    news: news?.items ?? null,
    failed: [...(macro?.failed ?? ['BEA', 'Fed (calendrier)']), ...(news?.failed ?? [])],
    last,
  });
}
