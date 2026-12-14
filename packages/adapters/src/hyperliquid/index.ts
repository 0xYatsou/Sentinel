import { INTERVALS, nextFundingTime, type Instrument } from '@sentinel/core';
import type { DerivativesSnapshot, MarketSource } from '../source.ts';
import { fetchAssetContexts, fetchFundingHistory, HL_FUNDING_INTERVAL_HOURS } from './rest.ts';
import { isHlCoin, splitHlCoin } from './markets.ts';
import type { HlAssetCtx } from './schemas.ts';
import { fetchChartCandles, openHyperliquidStream } from './calendar.ts';

export * from './schemas.ts';
export * from './rest.ts';
export * from './markets.ts';
export * from './stream.ts';
export * from './calendar.ts';

/** Perpétuels du briefing et favoris de départ, vérifiés dans `metaAndAssetCtxs` le 13/12/2026. */
export const HL_PERPS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const;
export type HlPerp = (typeof HL_PERPS)[number];

/** Les perpétuels Hyperliquid sont marginés et réglés en USDC. */
export function hlPerpInstrument(coin: string): Instrument {
  const { label: base } = splitHlCoin(coin);
  return { exchange: 'hyperliquid', symbol: coin, base, quote: 'USDC', kind: 'perp' };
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
  kind: 'perp',
  exchange: 'hyperliquid',
  label: 'Hyperliquid',
  quote: 'USDC',
  coins: HL_PERPS,
  accepts: isHlCoin,
  intervals: INTERVALS,
  instrument: hlPerpInstrument,
  fetchCandles: (coin, interval, count, opts) =>
    fetchChartCandles(coin, interval, count, { signal: opts?.signal }),
  openStream(coin, interval, h) {
    return openHyperliquidStream(
      { coin, interval },
      {
        onCandle: h.onCandle,
        onContext: (ctx) => h.onSnapshot?.(snapshotFromCtx(ctx)),
        onState: h.onState,
        onReconnected: h.onReconnected,
      },
    );
  },
  derivatives: {
    async fetchSnapshot(coin, opts) {
      const { dex } = splitHlCoin(coin);
      const ctxs = await fetchAssetContexts({ signal: opts?.signal, dex });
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
    snapshotPollMs: null,
  },
};

/**
 * Paires spot Hyperliquid contre USDC, vérifiées dans `spotMeta` le 13/12/2026.
 * BTC, ETH et SOL y sont des jetons « Unit » (UBTC, UETH, USOL) adossés aux actifs natifs.
 */
export const HL_SPOT: Record<string, { pair: string; name: string }> = {
  BTC: { pair: '@142', name: 'UBTC/USDC' },
  ETH: { pair: '@151', name: 'UETH/USDC' },
  SOL: { pair: '@156', name: 'USOL/USDC' },
  HYPE: { pair: '@107', name: 'HYPE/USDC' },
};

function hlSpotPair(coin: string): string {
  const p = HL_SPOT[coin];
  if (!p) throw new Error(`Paire spot ${coin} inconnue sur Hyperliquid`);
  return p.pair;
}

export const hyperliquidSpotSource: MarketSource = {
  kind: 'spot',
  exchange: 'hyperliquid',
  label: 'Hyperliquid spot',
  quote: 'USDC',
  coins: Object.keys(HL_SPOT),
  intervals: INTERVALS,
  instrument: (coin) => ({
    exchange: 'hyperliquid',
    symbol: HL_SPOT[coin]?.name ?? coin,
    base: coin,
    quote: 'USDC',
    kind: 'spot',
  }),
  fetchCandles: async (coin, interval, count, opts) =>
    fetchChartCandles(hlSpotPair(coin), interval, count, { signal: opts?.signal }),
  openStream(coin, interval, h) {
    return openHyperliquidStream(
      { coin: hlSpotPair(coin), interval, context: false },
      { onCandle: h.onCandle, onState: h.onState, onReconnected: h.onReconnected },
    );
  },
  derivatives: null,
};
