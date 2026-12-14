import { describe, expect, it } from 'vitest';
import {
  fredHistory,
  parseBtcCapHistory,
  parseCryptoGlobal,
  parseFred,
  parseGold,
  parseGoldHistory,
  parseSentiment,
  parseSentimentHistory,
} from './markets.ts';

// Formats réels relevés le 13/12/2026, valeurs d'exemple.
const gold = {
  currency: 'USD',
  price: 3000.5,
  symbol: 'XAU',
  updatedAt: '2026-12-13T16:43:29Z',
};
const crypto = {
  data: {
    total_market_cap: { btc: 1, usd: 2e12 },
    market_cap_percentage: { btc: 55, usdt: 10 },
    market_cap_change_percentage_24h_usd: -5,
    updated_at: 1_797_179_999,
  },
};

describe('or', () => {
  it('lit le prix et son heure', () => {
    expect(parseGold(gold)).toEqual({ price: 3000.5, time: Date.parse('2026-12-13T16:43:29Z') });
  });
  it('refuse une autre devise, un autre métal ou un prix nul', () => {
    for (const patch of [{ currency: 'EUR' }, { symbol: 'XAG' }, { price: 0 }]) {
      expect(() => parseGold({ ...gold, ...patch })).toThrow('gold-api invalide');
    }
  });
});

describe('marché crypto global', () => {
  it('convertit les pourcentages en proportions et les secondes en millisecondes', () => {
    expect(parseCryptoGlobal(crypto)).toEqual({
      marketCap: 2e12,
      change24h: -0.05,
      btcDominance: 0.55,
      usdtDominance: 0.1,
      time: 1_797_179_999_000,
    });
  });
  it('refuse un message d’erreur de quota', () => {
    expect(() => parseCryptoGlobal({ status: { error_code: 429 } })).toThrow('CoinGecko invalide');
  });
});

describe('sentiment', () => {
  const row = { value: '7', value_classification: 'Extreme Fear', timestamp: '1797120000' };
  it('lit l’indice du jour et celui de la veille', () => {
    expect(parseSentiment({ data: [row, { ...row, value: '9' }] })).toEqual({
      value: 7,
      previous: 9,
      classification: 'Extreme Fear',
      time: 1_797_120_000_000,
      trend: [9, 7],
    });
  });
  it('refuse un indice hors de 0 à 100', () => {
    expect(() => parseSentiment({ data: [{ ...row, value: '101' }] })).toThrow('invalide');
    expect(() => parseSentiment({ data: [] })).toThrow('invalide');
  });
});

describe('FRED', () => {
  it('écarte les valeurs non publiées sans les remplacer', () => {
    const observations = [
      { date: '2026-12-10', value: '84.21' },
      { date: '2026-12-09', value: '.' },
      { date: '2020-04-20', value: '-36.98' },
    ];
    expect(parseFred({ observations })).toEqual([
      { date: '2026-12-10', value: 84.21 },
      { date: '2020-04-20', value: -36.98 },
    ]);
  });
  it('refuse une réponse d’erreur', () => {
    expect(() => parseFred({ error_code: 400 })).toThrow('FRED invalide');
  });
});

describe('historiques', () => {
  const day = Date.parse('2026-12-11T00:00:00Z');
  it('FRED : jours en UTC, du plus ancien au plus récent', () => {
    const observations = [
      { date: '2026-12-11', value: '2' },
      { date: '2026-12-10', value: '1' },
      { date: '2026-12-09', value: '.' },
    ];
    expect(fredHistory({ observations })).toEqual([
      { time: day - 86_400_000, value: 1 },
      { time: day, value: 2 },
    ]);
  });
  it('or tokenisé : clôtures de PAXG seulement', () => {
    expect(parseGoldHistory([{ t: day, s: 'PAXG', c: '3704.5' }])).toEqual([
      { time: day, value: 3704.5 },
    ]);
    expect(() => parseGoldHistory([{ t: day, s: 'BTC', c: '3704.5' }])).toThrow('invalide');
  });
  it('capitalisation BTC : écarte les valeurs nulles', () => {
    const market_caps = [
      [day, 1e12],
      [day + 1, 0],
    ];
    expect(parseBtcCapHistory({ market_caps })).toEqual([{ time: day, value: 1e12 }]);
  });
  it('sentiment : convertit les secondes et trie', () => {
    const data = [
      { value: '7', timestamp: '200' },
      { value: '9', timestamp: '100' },
    ];
    expect(parseSentimentHistory({ data }).map((p) => p.value)).toEqual([9, 7]);
  });
});
