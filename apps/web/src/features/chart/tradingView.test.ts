import { describe, expect, it } from 'vitest';
import { tradingViewFrame, tradingViewSymbol } from './tradingView.ts';

describe('marché TradingView', () => {
  it('désigne la même plateforme, la même devise et le même type', () => {
    expect(tradingViewSymbol('binance', 'perp', 'BTC')).toBe('BINANCE:BTCUSDT.P');
    expect(tradingViewSymbol('okx', 'spot', 'LINK')).toBe('OKX:LINKUSDT');
    expect(tradingViewSymbol('hyperliquid', 'perp', 'kPEPE')).toBe('HYPERLIQUID:KPEPEUSDC.P');
  });

  it('n’invente pas les marchés d’opérateurs tiers', () => {
    expect(tradingViewSymbol('hyperliquid', 'perp', 'xyz:NVDA')).toBeNull();
  });

  it('transmet le marché et l’intervalle au cadre', () => {
    const url = new URL(tradingViewFrame('BYBIT:ETHUSDT.P', '4h', 'Europe/Paris'));
    expect(url.origin).toBe('https://www.tradingview-widget.com');
    expect(JSON.parse(decodeURIComponent(url.hash.slice(1)))).toMatchObject({
      symbol: 'BYBIT:ETHUSDT.P',
      interval: '240',
      timezone: 'Europe/Paris',
    });
  });
});
