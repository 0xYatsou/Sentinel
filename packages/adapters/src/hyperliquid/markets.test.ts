import { describe, expect, it, vi } from 'vitest';
import { hlPerpInstrument } from './index.ts';
import { fetchMarketList, isHlCoin, splitHlCoin } from './markets.ts';

// Extraits de réponses réelles du 14/12/2026.
const ctx = (over: Record<string, string>) => ({
  funding: '0.0000125',
  openInterest: '10',
  prevDayPx: '100',
  dayNtlVlm: '5000',
  premium: '0',
  oraclePx: '110',
  markPx: '110',
  midPx: '110',
  ...over,
});
const asset = (name: string, over = {}) => ({ name, szDecimals: 2, maxLeverage: 10, ...over });
const BOOKS: Record<string, unknown> = {
  '': [
    { universe: [asset('BTC', { maxLeverage: 40 }), asset('OLD', { isDelisted: true })] },
    [ctx({}), ctx({})],
  ],
  xyz: [{ universe: [asset('xyz:NVDA'), asset('xyz:SMCI')] }, [ctx({}), ctx({ prevDayPx: '0' })]],
  para: [{ universe: [asset('para:10Y')] }, [ctx({})]],
};
const api = (broken: readonly string[] = []) =>
  vi.fn<typeof fetch>(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { type: string; dex?: string };
    if (body.type === 'perpCategories')
      return Response.json([
        ['xyz:NVDA', 'stocks'],
        ['para:10Y', 'rates'],
      ]);
    const dex = body.dex ?? '';
    return dex in BOOKS && !broken.includes(dex)
      ? Response.json(BOOKS[dex])
      : new Response('', { status: 500 });
  });

describe('liste des marchés Hyperliquid', () => {
  it('réunit les opérateurs, sans les marchés retirés', async () => {
    const { markets, failed } = await fetchMarketList({ fetchImpl: api() });
    expect(markets.map((m) => [m.coin, m.label, m.dex, m.category])).toEqual([
      ['BTC', 'BTC', null, 'crypto'],
      ['xyz:NVDA', 'NVDA', 'xyz', 'stocks'],
      ['xyz:SMCI', 'SMCI', 'xyz', 'other'],
      ['para:10Y', '10Y', 'para', 'other'],
    ]);
    // « io » ne répond pas : ses marchés sont signalés absents.
    expect(failed).toEqual(['io']);
  });

  it('calcule variation, funding sur 8 h et Open Interest en valeur', async () => {
    const { markets } = await fetchMarketList({ fetchImpl: api() });
    const [btc, , smci] = markets;
    expect(btc?.maxLeverage).toBe(40);
    expect(btc?.delta24h).toBeCloseTo(10);
    expect(btc?.change24h).toBeCloseTo(0.1);
    expect(btc?.funding8h).toBeCloseTo(0.0001);
    expect(btc?.openInterest).toBeCloseTo(1100);
    expect(smci?.change24h).toBeNull();
  });

  it('échoue si Hyperliquid même ne répond pas', async () => {
    await expect(fetchMarketList({ fetchImpl: api(['']) })).rejects.toThrow('500');
  });

  it('reconnaît les identifiants lus par SENTINEL', () => {
    expect(splitHlCoin('xyz:NVDA')).toEqual({ dex: 'xyz', label: 'NVDA' });
    expect(['BTC', 'kPEPE', 'xyz:XYZ100', 'para:10Y'].every(isHlCoin)).toBe(true);
    expect(['', 'flx:TSLA', 'xyz:', 'a b', '<b>', 'xyz:NVDA:1'].some(isHlCoin)).toBe(false);
    expect(hlPerpInstrument('xyz:NVDA')).toMatchObject({ symbol: 'xyz:NVDA', base: 'NVDA' });
  });
});
