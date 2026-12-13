import { nextFundingTime, type Instrument } from '@sentinel/core';
import type { DerivativesSnapshot, MarketSource } from '../source.ts';
import {
  fetchAssetContexts,
  fetchCandles,
  fetchFundingHistory,
  HL_FUNDING_INTERVAL_HOURS,
} from './rest.ts';
import type { HlAssetCtx } from './schemas.ts';
import { HyperliquidStream } from './stream.ts';

export * from './schemas.ts';
export * from './rest.ts';
export * from './stream.ts';

/** Perpétuels Hyperliquid suivis, vérifiés dans `metaAndAssetCtxs` le 13/12/2026. */
export const HL_PERPS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const;
export type HlPerp = (typeof HL_PERPS)[number];

/** Les perpétuels Hyperliquid sont marginés et réglés en USDC. */
export function hlPerpInstrument(coin: string): Instrument {
  return { exchange: 'hyperliquid', symbol: coin, base: coin, quote: 'USDC', kind: 'perp' };
}

export function snapshotFromCtx(ctx: HlAssetCtx, now = Date.now()): DerivativesSnapshot {
  return {
    markPx: ctx.markPx,
    indexPx: ctx.oraclePx,
    fundingRate: ctx.funding,
    fundingIntervalHours: HL_FUNDING_INTERVAL_HOURS,
    nextFundingTime: nextFundingTime(now, HL_FUNDING_INTERVAL_HOURS),
    openInterest: ctx.openInterest,
    change24h: ctx.prevDayPx > 0 ? ctx.markPx / ctx.prevDayPx - 1 : null,
    change24hBasis: 'prix mark comparé au prix d’il y a 24 h',
    volume24hQuote: ctx.dayNtlVlm,
  };
}

export const hyperliquidSource: MarketSource = {
  exchange: 'hyperliquid',
  label: 'Hyperliquid',
  quote: 'USDC',
  coins: HL_PERPS,
  intervals: ['5m', '15m', '1h', '4h', '1d'],
  instrument: hlPerpInstrument,
  fetchCandles: (coin, interval, count, opts) =>
    fetchCandles(coin, interval, count, { signal: opts?.signal }),
  async fetchSnapshot(coin, opts) {
    const ctxs = await fetchAssetContexts({ signal: opts?.signal });
    const ctx = ctxs.get(coin);
    if (!ctx) throw new Error(`Instrument ${coin} introuvable sur Hyperliquid`);
    return snapshotFromCtx(ctx);
  },
  async fetchRealizedFunding(coin, opts) {
    const rows = await fetchFundingHistory(coin, Date.now() - 6 * 3_600_000, {
      signal: opts?.signal,
    });
    const last = rows.at(-1);
    return last ? { rate: last.fundingRate, time: last.time } : null;
  },
  openStream(coin, interval, h) {
    return new HyperliquidStream(
      { coin, interval },
      {
        onCandle: h.onCandle,
        onContext: (ctx) => h.onSnapshot?.(snapshotFromCtx(ctx)),
        onState: h.onState,
        onReconnected: h.onReconnected,
      },
    );
  },
  snapshotPollMs: null,
};
