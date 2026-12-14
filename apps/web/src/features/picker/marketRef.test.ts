import { describe, expect, it } from 'vitest';
import { marketKey, parseMarketKey, type MarketRef } from './marketRef.ts';

describe('clé d’un marché favori', () => {
  it('garde le format des premiers favoris pour Hyperliquid', () => {
    const nvda: MarketRef = { exchange: 'hyperliquid', kind: 'perp', coin: 'xyz:NVDA' };
    expect(marketKey(nvda)).toBe('xyz:NVDA');
    expect(parseMarketKey('xyz:NVDA')).toEqual(nvda);
  });

  it('distingue plateforme et type de marché', () => {
    const doge: MarketRef = { exchange: 'binance', kind: 'spot', coin: 'DOGE' };
    expect(marketKey(doge)).toBe('binance/spot/DOGE');
    expect(parseMarketKey('binance/spot/DOGE')).toEqual(doge);
  });

  it('refuse une clé illisible', () => {
    for (const key of [
      '',
      'binance/perp',
      'kraken/perp/BTC',
      'toString/perp/BTC',
      'binance/options/BTC',
      'binance/perp/xyz:NVDA',
      'hyperliquid/spot/DOGE',
      'binance/perp/BTC/1',
    ])
      expect(parseMarketKey(key)).toBeNull();
  });
});
