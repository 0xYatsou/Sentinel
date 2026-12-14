import {
  binanceSource,
  binanceSpotSource,
  bitgetSource,
  bitgetSpotSource,
  bybitSource,
  bybitSpotSource,
  hyperliquidSource,
  hyperliquidSpotSource,
  okxSource,
  okxSpotSource,
  type MarketSource,
} from '@sentinel/adapters';
import { EXCHANGE_NAMES, type ExchangeId, type MarketKind } from '@sentinel/core';

export const SOURCES: Record<ExchangeId, MarketSource> = {
  hyperliquid: hyperliquidSource,
  binance: binanceSource,
  bybit: bybitSource,
  okx: okxSource,
  bitget: bitgetSource,
};

/** Marchés spot, par plateforme. */
export const SPOT_SOURCES: Record<ExchangeId, MarketSource> = {
  hyperliquid: hyperliquidSpotSource,
  binance: binanceSpotSource,
  bybit: bybitSpotSource,
  okx: okxSpotSource,
  bitget: bitgetSpotSource,
};

export const sourceFor = (exchange: ExchangeId, kind: MarketKind): MarketSource =>
  (kind === 'spot' ? SPOT_SOURCES : SOURCES)[exchange];

export const hasCoin = (source: MarketSource, coin: string): boolean =>
  source.accepts ? source.accepts(coin) : source.coins.includes(coin);

export const KIND_ORDER: readonly MarketKind[] = ['perp', 'spot'];
export const KIND_LABEL: Record<MarketKind, string> = { perp: 'Perpétuel', spot: 'Spot' };

/** Hyperliquid par défaut, Binance en second, puis Bybit, OKX et Bitget (cahier des charges). */
export const EXCHANGE_ORDER: readonly ExchangeId[] = [
  'hyperliquid',
  'binance',
  'bybit',
  'okx',
  'bitget',
];
export const EXCHANGE_LABEL: Record<ExchangeId, string> = EXCHANGE_NAMES;
