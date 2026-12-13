import { describe, expect, it, vi } from 'vitest';
import okx from '../fixtures/okx-swap.json' with { type: 'json' };
import bg from '../fixtures/bitget-usdt-futures.json' with { type: 'json' };
import by from '../fixtures/bybit-linear.json' with { type: 'json' };
import { fetchLongShort, fromRatio, fromShares, isRatioExchange } from './ratios.ts';

function router(routes: Record<string, unknown>) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    return new Response(JSON.stringify(routes[url.pathname] ?? {}), { status: 200 });
  }) as unknown as typeof fetch;
}

describe('Ratios long/short multi-plateformes', () => {
  it('déduit les parts d’un ratio et inversement', () => {
    const r = fromRatio(3, 1);
    expect(r.longShare).toBeCloseTo(0.75, 10);
    expect(fromShares(0.75, 0.25, 1).ratio).toBeCloseTo(3, 10);
  });

  it('exclut Hyperliquid, qui ne publie pas de ratio', () => {
    expect(isRatioExchange('hyperliquid')).toBe(false);
    expect(isRatioExchange('okx')).toBe(true);
  });

  it('OKX : trois ratios (réponses réelles), période 1H', async () => {
    const base = '/api/v5/rubik/stat/contracts';
    const f = router({
      [`${base}/long-short-account-ratio-contract`]: okx.ratioAccounts,
      [`${base}/long-short-account-ratio-contract-top-trader`]: okx.ratioTopAccounts,
      [`${base}/long-short-position-ratio-contract-top-trader`]: okx.ratioTopPositions,
    });
    const s = await fetchLongShort('okx', 'BTC', '1h', { fetchImpl: f });
    expect(s.period).toBe('1H');
    expect(s.instrument).toBe('BTC-USDT-SWAP');
    expect(s.rows.map((r) => r.id)).toEqual(['accounts', 'topAccounts', 'topPositions']);
    const [ts, value] = okx.ratioAccounts.data[0] ?? [];
    expect(s.rows[0]?.value).toMatchObject({ ratio: Number(value), time: Number(ts) });
  });

  it('Bitget : ratio par comptes, dernière valeur publiée (réponse réelle)', async () => {
    const f = router({ '/api/v2/mix/market/account-long-short': bg.accountLongShort });
    const s = await fetchLongShort('bitget', 'BTC', '1d', { fetchImpl: f });
    expect(s.period).toBe('1Dutc');
    const last = bg.accountLongShort.data.at(-1);
    expect(s.rows[0]?.value).toMatchObject({
      ratio: Number(last?.longShortAccountRatio),
      time: Number(last?.ts),
    });
  });

  it('Bybit : parts des détenteurs converties en ratio (format documenté)', async () => {
    const f = router({ '/v5/market/account-ratio': by.accountRatio });
    const s = await fetchLongShort('bybit', 'BTC', '15m', { fetchImpl: f });
    expect(s.period).toBe('15min');
    expect(s.rows[0]?.value?.ratio).toBeCloseTo(0.6812 / 0.3188, 6);
  });
});
