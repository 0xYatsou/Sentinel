import type { ExchangeId, MarketKind } from '@sentinel/core';
import { SOURCES, hasCoin, sourceFor } from '../market/sources.ts';

/** Un marché précis : le même actif sur deux plateformes a deux prix. */
export interface MarketRef {
  exchange: ExchangeId;
  kind: MarketKind;
  coin: string;
}

/**
 * Clé enregistrée. Un perpétuel Hyperliquid garde son seul identifiant, format des premiers
 * favoris ; les autres marchés s'écrivent « binance/perp/DOGE ».
 */
export const marketKey = ({ exchange, kind, coin }: MarketRef): string =>
  exchange === 'hyperliquid' && kind === 'perp' ? coin : `${exchange}/${kind}/${coin}`;

/** Lit une clé enregistrée ; nul si elle ne désigne aucun marché possible. */
export function parseMarketKey(key: string): MarketRef | null {
  const parts = key.split('/');
  const [exchange, kind, coin] = parts.length === 1 ? ['hyperliquid', 'perp', key] : parts;
  if (parts.length > 3 || !coin || !exchange || !Object.hasOwn(SOURCES, exchange)) return null;
  if (kind !== 'perp' && kind !== 'spot') return null;
  const ref: MarketRef = { exchange: exchange as ExchangeId, kind, coin };
  return hasCoin(sourceFor(ref.exchange, kind), coin) ? ref : null;
}
