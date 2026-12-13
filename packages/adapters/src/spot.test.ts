import { describe, expect, it, vi } from 'vitest';
import { hyperliquidSpotSource, HL_SPOT } from './hyperliquid/index.ts';
import { OkxStream, okxSpotSource } from './okx/index.ts';
import { bitgetSpotSource } from './bitget/index.ts';
import { binanceSpotSource } from './binance/index.ts';
import { bybitSpotSource } from './bybit/index.ts';

const fetchSpy = (body: unknown) =>
  vi.fn(async (input: string | URL | Request) =>
    String(input) ? new Response(JSON.stringify(body)) : Response.error(),
  );

describe('Marchés spot', () => {
  it('n’exposent aucune donnée de dérivés', () => {
    for (const s of [
      hyperliquidSpotSource,
      binanceSpotSource,
      bybitSpotSource,
      okxSpotSource,
      bitgetSpotSource,
    ]) {
      expect(s.kind).toBe('spot');
      expect(s.derivatives).toBeNull();
      expect(s.instrument('BTC').kind).toBe('spot');
    }
  });

  it('Hyperliquid : paires « Unit » contre USDC vérifiées dans spotMeta', () => {
    expect(HL_SPOT.BTC).toEqual({ pair: '@142', name: 'UBTC/USDC' });
    expect(hyperliquidSpotSource.instrument('BTC')).toMatchObject({
      symbol: 'UBTC/USDC',
      quote: 'USDC',
    });
  });

  it('OKX spot : paire BTC-USDT et volume en actif de base (colonne 5)', async () => {
    const f = fetchSpy({
      code: '0',
      data: [['1797174000000', '1', '2', '0.5', '1.5', '215.3', '10329790.9', '10329790.9', '0']],
    });
    vi.stubGlobal('fetch', f);
    const k = await okxSpotSource.fetchCandles('BTC', '1h', 1);
    expect(String(f.mock.calls[0]?.[0])).toContain('instId=BTC-USDT&');
    expect(k[0]?.volume).toBe(215.3);
    vi.unstubAllGlobals();
  });

  it('OKX spot : le flux ignore prix mark et indice', () => {
    const onCandle = vi.fn();
    const onSnapshot = vi.fn();
    const s = new OkxStream('BTC', '1h', { onCandle, onSnapshot }, { spot: true });
    s.handleMessage(
      JSON.stringify({
        arg: { channel: 'candle1H', instId: 'BTC-USDT' },
        data: [['1797174000000', '1', '2', '0.5', '1.5', '215.3', '1', '1', '0']],
      }),
    );
    expect(onCandle).toHaveBeenCalledWith(expect.objectContaining({ volume: 215.3 }));
    expect(onSnapshot).not.toHaveBeenCalled();
  });

  it('Bitget spot : granularité « 5min » et journée UTC', async () => {
    const f = fetchSpy({ code: '00000', data: [] });
    vi.stubGlobal('fetch', f);
    await bitgetSpotSource.fetchCandles('BTC', '5m', 2);
    await bitgetSpotSource.fetchCandles('BTC', '1d', 2);
    expect(String(f.mock.calls[0]?.[0])).toContain(
      '/spot/market/candles?symbol=BTCUSDT&granularity=5min',
    );
    expect(String(f.mock.calls[1]?.[0])).toContain('granularity=1Dutc');
    vi.unstubAllGlobals();
  });
});
