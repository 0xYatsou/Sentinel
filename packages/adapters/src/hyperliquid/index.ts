import type { Instrument } from '@sentinel/core';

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
