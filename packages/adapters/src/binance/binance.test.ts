import { beforeEach, describe, expect, it, vi } from 'vitest';
import fx from '../../fixtures/binance-usdm.json' with { type: 'json' };
import { SourceError } from '../errors.ts';
import {
  BinanceStream,
  fetchKlineHistory,
  fetchKlines,
  fetchRatios,
  fetchRealizedFunding,
  fetchSnapshot,
  fundingIntervalHours,
  ratioPeriodFor,
  resetFundingCache,
  verifyInstruments,
} from './index.ts';

/** Routeur de réponses réelles enregistrées, par chemin d'API. */
function router(status = 200) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const routes: Record<string, unknown> = {
      '/fapi/v1/klines': fx.klines,
      '/fapi/v1/exchangeInfo': { symbols: fx.exchangeInfoSymbols },
      '/fapi/v1/premiumIndex': fx.premiumIndex,
      '/fapi/v1/openInterest': fx.openInterest,
      '/fapi/v1/ticker/24hr': fx.ticker24hr,
      '/fapi/v1/fundingRate': fx.fundingRate,
      '/fapi/v1/fundingInfo': fx.fundingInfo,
      '/futures/data/globalLongShortAccountRatio': fx.globalLongShortAccountRatio,
      '/futures/data/topLongShortAccountRatio': fx.topLongShortAccountRatio,
      '/futures/data/topLongShortPositionRatio': fx.topLongShortPositionRatio,
    };
    return new Response(JSON.stringify(routes[url.pathname] ?? {}), { status });
  }) as unknown as typeof fetch;
}

beforeEach(() => resetFundingCache());

describe('Binance USDⓈ-M REST (réponses réelles)', () => {
  it('normalise les bougies', async () => {
    const k = await fetchKlines('BTC', '1h', 2, { fetchImpl: router() });
    expect(k).toHaveLength(2);
    expect(k[0]).toMatchObject({ openTime: 1797166800000, close: 47856.7, volume: 10318.313 });
  });

  it('vérifie les instruments suivis', async () => {
    const ok = await verifyInstruments({ fetchImpl: router() });
    expect([...ok.values()].every(Boolean)).toBe(true);
  });

  it('construit un instantané USDT avec funding 8 h pour BTC', async () => {
    const s = await fetchSnapshot('BTC', { fetchImpl: router() });
    expect(s.markPx).toBeCloseTo(47797.69, 2);
    expect(s.indexPx).toBeCloseTo(47829.89, 2);
    expect(s.fundingIntervalHours).toBe(8);
    expect(s.openInterest).toBeCloseTo(106166.464, 3);
    expect(s.change24h).toBeCloseTo(-0.00569, 6);
  });

  it('lit la période de funding spécifique (HYPE : 4 h)', async () => {
    expect(await fundingIntervalHours('HYPE', { fetchImpl: router() })).toBe(4);
  });

  it('lit le dernier funding réalisé', async () => {
    const f = await fetchRealizedFunding('BTC', { fetchImpl: router() });
    expect(f).toEqual({ rate: -0.0000022, time: 1797148800000 });
  });

  it('sépare ratio de comptes et ratio de positions', async () => {
    const r = await fetchRatios('BTC', '1h', { fetchImpl: router() });
    expect(r.globalAccounts?.ratio).toBeCloseTo(2.1878, 4);
    expect(r.topAccounts?.ratio).toBeCloseTo(2.4141, 4);
    expect(r.topPositions?.ratio).toBeCloseTo(1.5587, 4);
  });

  it('choisit une période de ratio valide', () => {
    expect(ratioPeriodFor('4h')).toBe('4h');
    expect(ratioPeriodFor('1w')).toBe('1d');
    expect(ratioPeriodFor('1m')).toBe('5m');
  });

  it('explique la restriction géographique (451)', async () => {
    const err = await fetchKlines('BTC', '1h', 2, { fetchImpl: router(451) }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.message).toContain('restriction géographique');
  });
});

describe('Binance WebSocket', () => {
  it('route bougie et prix de marque du bon symbole', () => {
    const onCandle = vi.fn();
    const onSnapshot = vi.fn();
    const s = new BinanceStream('BTC', '1m', { onCandle, onSnapshot });
    for (const m of fx.wsMessages) s.handleMessage(JSON.stringify(m));
    expect(onCandle).toHaveBeenCalledWith(
      expect.objectContaining({ openTime: 1797172380000, close: 47805.4 }),
    );
    expect(onSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ fundingRate: -0.00000037, nextFundingTime: 1797177600000 }),
    );
  });

  it('ignore un autre intervalle ou un autre symbole', () => {
    const onCandle = vi.fn();
    new BinanceStream('BTC', '1h', { onCandle }).handleMessage(JSON.stringify(fx.wsMessages[0]));
    new BinanceStream('ETH', '1m', { onCandle }).handleMessage(JSON.stringify(fx.wsMessages[0]));
    expect(onCandle).not.toHaveBeenCalled();
  });
});

describe('Binance : erreurs réseau', () => {
  it('traduit un échec réseau en message explicite', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const err = await fetchKlines('BTC', '1h', 2, { fetchImpl: failing }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.message).toContain('injoignable');
  });
});

describe('Binance : long historique', () => {
  /** 4 000 bougies de 5 min servies par pages, comme l'API (`endTime`, `limit`). */
  const M5 = 300_000;
  const fake = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const limit = Number(url.searchParams.get('limit'));
    const end = Number(url.searchParams.get('endTime') ?? 4000 * M5);
    const last = Math.min(3999, Math.floor(end / M5));
    const rows = [];
    for (let i = Math.max(0, last - limit + 1); i <= last; i++)
      rows.push([i * M5, '1', '2', '0.5', '1.5', '10', (i + 1) * M5 - 1, '0', 1, '0', '0', '0']);
    return new Response(JSON.stringify(rows));
  }) as unknown as typeof fetch;

  it('remonte page par page, dans l’ordre et sans doublon', async () => {
    const c = await fetchKlineHistory('BTC', '5m', 3500, { fetchImpl: fake });
    expect(c).toHaveLength(3500);
    expect(c[0]?.openTime).toBe(500 * M5);
    expect(c.at(-1)?.openTime).toBe(3999 * M5);
    expect(c.every((k, i) => i === 0 || k.openTime - (c[i - 1]?.openTime ?? 0) === M5)).toBe(true);
  });

  it('s’arrête au début de la cotation', async () => {
    const c = await fetchKlineHistory('BTC', '5m', 10_000, { fetchImpl: fake });
    expect(c).toHaveLength(4000);
    expect(c[0]?.openTime).toBe(0);
  });
});
