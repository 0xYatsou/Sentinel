import { INTERVAL_MS, type Candle, type Interval } from '@sentinel/core';
import {
  hlCandlesSchema,
  hlFundingHistorySchema,
  hlMetaAndAssetCtxsSchema,
  type HlAssetCtx,
  type HlCandle,
} from './schemas.ts';

export const HL_INFO_URL = 'https://api.hyperliquid.xyz/info';
export const HL_WS_URL = 'wss://api.hyperliquid.xyz/ws';
/** L'API ne conserve que les 5 000 bougies les plus récentes par intervalle. */
export const HL_MAX_CANDLES = 5000;
/** Funding Hyperliquid : payé chaque heure. */
export const HL_FUNDING_INTERVAL_HOURS = 1;

export class SourceError extends Error {
  constructor(
    message: string,
    readonly source: string,
  ) {
    super(message);
    this.name = 'SourceError';
  }
}

type Fetch = typeof fetch;

async function info(
  body: unknown,
  signal?: AbortSignal,
  fetchImpl: Fetch = fetch,
): Promise<unknown> {
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
  if (signal) init.signal = signal;
  const res = await fetchImpl(HL_INFO_URL, init);
  if (!res.ok) throw new SourceError(`Hyperliquid a répondu ${res.status}`, 'hyperliquid');
  return res.json();
}

export function toCandle(c: HlCandle): Candle {
  return { openTime: c.t, closeTime: c.T, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v };
}

/** Historique de bougies (prix du dernier échange, en USDC). */
export async function fetchCandles(
  coin: string,
  interval: Interval,
  count: number,
  options: { signal?: AbortSignal; now?: number; fetchImpl?: Fetch } = {},
): Promise<Candle[]> {
  if (interval === '1M')
    throw new SourceError('Intervalle mensuel non pris en charge ici', 'hyperliquid');
  const now = options.now ?? Date.now();
  const n = Math.min(count, HL_MAX_CANDLES);
  const startTime = now - n * INTERVAL_MS[interval];
  const raw = await info(
    { type: 'candleSnapshot', req: { coin, interval, startTime, endTime: now } },
    options.signal,
    options.fetchImpl,
  );
  const parsed = hlCandlesSchema.safeParse(raw);
  if (!parsed.success)
    throw new SourceError('Réponse de bougies Hyperliquid invalide', 'hyperliquid');
  return parsed.data.filter((c) => c.s === coin && c.i === interval).map(toCandle);
}

export interface HlMarketContext extends HlAssetCtx {
  coin: string;
}

/** Contexte de marché : funding estimé, OI, mark, oracle, prix de la veille. */
export async function fetchAssetContexts(
  options: { signal?: AbortSignal; fetchImpl?: Fetch } = {},
): Promise<Map<string, HlMarketContext>> {
  const raw = await info({ type: 'metaAndAssetCtxs' }, options.signal, options.fetchImpl);
  const parsed = hlMetaAndAssetCtxsSchema.safeParse(raw);
  if (!parsed.success)
    throw new SourceError('Réponse de contexte Hyperliquid invalide', 'hyperliquid');
  const [meta, ctxs] = parsed.data;
  const out = new Map<string, HlMarketContext>();
  meta.universe.forEach((asset, i) => {
    const ctx = ctxs[i];
    if (ctx && !asset.isDelisted) out.set(asset.name, { coin: asset.name, ...ctx });
  });
  return out;
}

/** Funding réalisé (historique horaire). */
export async function fetchFundingHistory(
  coin: string,
  startTime: number,
  options: { signal?: AbortSignal; fetchImpl?: Fetch } = {},
) {
  const raw = await info(
    { type: 'fundingHistory', coin, startTime },
    options.signal,
    options.fetchImpl,
  );
  const parsed = hlFundingHistorySchema.safeParse(raw);
  if (!parsed.success)
    throw new SourceError('Historique de funding Hyperliquid invalide', 'hyperliquid');
  return parsed.data;
}
