import { describe, expect, it, vi } from 'vitest';
import { fetchLatestMarketLiquidation, fetchMarketLiquidations } from './marketLiquidations.ts';

// Extraits de réponses réelles du 13/12/2026 : nombres pour le marché, chaînes pour un actif.
const MARKET = {
  success: true,
  data: [
    { exchange: 'binance', long_usd: 26517435.37, short_usd: 36327173.38, cnt: 25422 },
    { exchange: 'htx', long_usd: 3413053.5, short_usd: 3460905.96, cnt: 793 },
    { exchange: 'nouvelle', long_usd: 0, short_usd: 12, cnt: 1 },
  ],
};
const BTC = {
  success: true,
  coin: 'BTC',
  data: [{ exchange: 'gate', long_usd: '1862174.57', short_usd: '3621738.98', cnt: 805 }],
};
const reply = (body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body));

describe('liquidations de tout le marché', () => {
  it('additionnables par plateforme, sans HTX compté des deux côtés', async () => {
    const rows = await fetchMarketLiquidations('24h', null, { fetchImpl: reply(MARKET) });
    expect(rows).toEqual([
      { venue: 'Binance', long: 26517435.37, short: 36327173.38 },
      { venue: 'nouvelle', long: 0, short: 12 },
    ]);
  });

  it('lit un actif et sa période', async () => {
    const fetchImpl = reply(BTC);
    const rows = await fetchMarketLiquidations('12h', 'BTC', { fetchImpl });
    expect(rows).toEqual([{ venue: 'Gate', long: 1862174.57, short: 3621738.98 }]);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain('coin-exchanges?coin=BTC&range=12h');
  });

  it('accepte un actif sans liquidation, pas un marché vide', async () => {
    const fetchImpl = reply({ success: true, data: [] });
    await expect(fetchMarketLiquidations('1h', 'HYPE', { fetchImpl })).resolves.toEqual([]);
    await expect(fetchMarketLiquidations('24h', null, { fetchImpl })).rejects.toThrow(/CoinBoss/);
  });

  it('refuse une erreur ou un montant inconnu', async () => {
    for (const body of [
      { success: false, code: 'RATE_LIMITED' },
      { success: true, data: [{ exchange: 'okx', long_usd: null, short_usd: 1 }] },
    ])
      await expect(fetchMarketLiquidations('1h', null, { fetchImpl: reply(body) })).rejects.toThrow(
        /CoinBoss/,
      );
  });

  it('date la dernière liquidation reçue', async () => {
    const fetchImpl = reply({ success: true, data: [{ timestamp: 1797187917076 }] });
    await expect(fetchLatestMarketLiquidation({ fetchImpl })).resolves.toBe(1797187917076);
  });
});
