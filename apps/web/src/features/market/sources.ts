import { binanceSource, hyperliquidSource, type MarketSource } from '@sentinel/adapters';
import type { ExchangeId } from '@sentinel/core';

export const SOURCES: Record<ExchangeId, MarketSource> = {
  hyperliquid: hyperliquidSource,
  binance: binanceSource,
};

/** Hyperliquid par défaut, Binance en second (cahier des charges). */
export const EXCHANGE_ORDER: readonly ExchangeId[] = ['hyperliquid', 'binance'];
export const EXCHANGE_LABEL: Record<ExchangeId, string> = {
  hyperliquid: 'Hyperliquid',
  binance: 'Binance',
};
