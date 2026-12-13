import {
  binanceSource,
  bitgetSource,
  bybitSource,
  hyperliquidSource,
  okxSource,
  type MarketSource,
} from '@sentinel/adapters';
import { EXCHANGE_NAMES, type ExchangeId } from '@sentinel/core';

export const SOURCES: Record<ExchangeId, MarketSource> = {
  hyperliquid: hyperliquidSource,
  binance: binanceSource,
  bybit: bybitSource,
  okx: okxSource,
  bitget: bitgetSource,
};

/** Hyperliquid par défaut, Binance en second, puis Bybit, OKX et Bitget (cahier des charges). */
export const EXCHANGE_ORDER: readonly ExchangeId[] = [
  'hyperliquid',
  'binance',
  'bybit',
  'okx',
  'bitget',
];
export const EXCHANGE_LABEL: Record<ExchangeId, string> = EXCHANGE_NAMES;
