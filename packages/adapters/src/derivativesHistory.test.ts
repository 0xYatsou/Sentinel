import { describe, expect, it, vi } from 'vitest';
import { fetchFundingPayments, fetchOpenInterestHistory } from './derivativesHistory.ts';
import { oneSidedOi } from './bybit/index.ts';

const H = 3_600_000;
const NOW = 1_797_181_200_000;
const urls = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map((c) => String(c[0]));

describe('historique de funding', () => {
  it('Hyperliquid : enchaîne les pages de 500 sans doublon', async () => {
    const since = NOW - 30 * 24 * H;
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const { startTime } = JSON.parse(String(init?.body)) as { startTime: number };
      const first = Math.ceil((startTime - since) / H);
      const rows = [];
      for (let i = first; i < 720 && rows.length < 500; i++)
        rows.push({ coin: 'BTC', fundingRate: '0.0000125', premium: '0', time: since + i * H });
      return Response.json(rows);
    });
    const rows = await fetchFundingPayments('hyperliquid', 'BTC', 30, { now: NOW, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(rows).toHaveLength(720);
    expect(new Set(rows.map((r) => r.time)).size).toBe(720);
  });

  it('remet les réponses dans l’ordre et borne la période', async () => {
    const list = [0, 8, 16, 24 * 40].map((h) => ({
      fundingRate: '-0.0001',
      fundingRateTimestamp: String(NOW - h * H),
    }));
    const fetchImpl = vi.fn(async () => Response.json({ retCode: 0, result: { list } }));
    const rows = await fetchFundingPayments('bybit', 'BTC', 30, { now: NOW, fetchImpl });
    expect(rows.map((r) => r.time)).toEqual([NOW - 16 * H, NOW - 8 * H, NOW]);
  });

  it('refuse une réponse en erreur', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ code: '51000', data: [] }));
    await expect(fetchFundingPayments('okx', 'BTC', 7, { now: NOW, fetchImpl })).rejects.toThrow(
      /OKX/,
    );
  });
});

describe('historique d’Open Interest', () => {
  it('Bybit : un seul côté de chaque contrat', async () => {
    expect(oneSidedOi({ openInterest: 74_048.991, singleOpenInterest: 37_024.496 })).toBe(
      37_024.496,
    );
    expect(oneSidedOi({ openInterest: 100 })).toBe(50);
    expect(oneSidedOi({})).toBeUndefined();
    const list = [{ openInterest: '200', singleOpenInterest: '100', timestamp: String(NOW) }];
    const fetchImpl = vi.fn(async () => Response.json({ retCode: 0, result: { list } }));
    expect(await fetchOpenInterestHistory('bybit', 'BTC', '1h', 168, { fetchImpl })).toEqual([
      { time: NOW, openInterest: 100 },
    ]);
  });

  it('OKX : passe par le relais, deux pages, actif de base', async () => {
    const fetchImpl = vi.fn(async (url: unknown) => {
      const end = Number(new URLSearchParams(String(url).split('?')[1]).get('end') ?? NOW + H);
      const data = Array.from({ length: 100 }, (_, i) => [
        String(end - (i + 1) * H),
        '9',
        '5',
        '1',
      ]);
      return Response.json({ code: '0', data });
    });
    const opts = { fetchImpl, okxBase: '/api/okx/open-interest' };
    const rows = await fetchOpenInterestHistory('okx', 'BTC', '1h', 168, opts);
    expect(rows).toHaveLength(168);
    expect(rows.at(-1)).toEqual({ time: NOW, openInterest: 5 });
    expect(urls(fetchImpl)).toEqual([
      '/api/okx/open-interest?instId=BTC-USDT-SWAP&period=1H&limit=100',
      `/api/okx/open-interest?instId=BTC-USDT-SWAP&period=1H&limit=100&end=${NOW - 99 * H}`,
    ]);
  });
});
