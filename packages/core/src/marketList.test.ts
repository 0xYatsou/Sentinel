import { describe, expect, it } from 'vitest';
import { selectMarkets, type MarketListing, type MarketSort } from './marketList.ts';

const row = (coin: string, over: Partial<MarketListing> = {}): MarketListing => ({
  coin,
  label: coin.split(':').at(-1) ?? coin,
  dex: null,
  category: 'crypto',
  maxLeverage: 10,
  markPx: 1,
  delta24h: 0,
  change24h: 0,
  funding8h: 0,
  volume24h: 1,
  openInterest: 1,
  ...over,
});
const rows = [
  row('ETH', { volume24h: 50, change24h: -0.02 }),
  row('BTC', { volume24h: 90, change24h: 0.01 }),
  row('NEW', { volume24h: 10, change24h: null }),
  row('xyz:NVDA', { volume24h: 70, category: 'stocks', change24h: 0.05 }),
  row('BETH', { volume24h: 99 }),
];
const byVolume: MarketSort = { key: 'volume24h', descending: true };
const pick = (o: Partial<Parameters<typeof selectMarkets>[1]>) =>
  selectMarkets(rows, {
    query: '',
    filter: 'all',
    favorites: new Set(),
    sort: byVolume,
    ...o,
  }).map((r) => r.coin);

describe('liste des marchés', () => {
  it('filtre par catégorie et par favoris', () => {
    expect(pick({ filter: 'stocks' })).toEqual(['xyz:NVDA']);
    expect(pick({ filter: 'favorites', favorites: new Set(['ETH', 'BTC']) })).toEqual([
      'BTC',
      'ETH',
    ]);
  });

  it('cherche dans toute la liste, début de nom en premier', () => {
    expect(pick({ query: ' eth ', filter: 'stocks' })).toEqual(['ETH', 'BETH']);
    expect(pick({ query: 'xyz:' })).toEqual(['xyz:NVDA']);
    expect(pick({ query: 'zzz' })).toEqual([]);
  });

  it('trie dans les deux sens, valeurs absentes à la fin', () => {
    const asc = pick({ sort: { key: 'change24h', descending: false } });
    const desc = pick({ sort: { key: 'change24h', descending: true } });
    expect(asc[0]).toBe('ETH');
    expect(desc[0]).toBe('xyz:NVDA');
    expect([asc.at(-1), desc.at(-1)]).toEqual(['NEW', 'NEW']);
    expect(pick({ sort: { key: 'label', descending: false } })[0]).toBe('BETH');
  });

  it('ne modifie pas la liste reçue', () => {
    pick({});
    expect(rows[0]?.coin).toBe('ETH');
  });
});
