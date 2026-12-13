import { describe, expect, it, vi } from 'vitest';
import fx from '../../fixtures/bybit-linear.json' with { type: 'json' };
import { SourceError } from '../errors.ts';
import { throttlePatches } from '../http.ts';
import {
  BybitStream,
  byInterval,
  fetchKlines,
  fetchRealizedFunding,
  fetchSnapshot,
  verifyInstruments,
} from './index.ts';

function router(status = 200) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const routes: Record<string, unknown> = {
      '/v5/market/kline': fx.kline,
      '/v5/market/instruments-info': fx.instruments,
      '/v5/market/tickers': fx.tickers,
      '/v5/market/funding/history': fx.fundingHistory,
    };
    return new Response(JSON.stringify(routes[url.pathname] ?? {}), { status });
  }) as unknown as typeof fetch;
}

describe('Bybit REST (format documenté)', () => {
  it('remet les bougies dans l’ordre chronologique', async () => {
    const k = await fetchKlines('BTC', '1h', 2, { fetchImpl: router() });
    expect(k.map((c) => c.openTime)).toEqual([1797170400000, 1797174000000]);
    expect(k[1]).toMatchObject({ close: 47960, volume: 1074.6, closeTime: 1797177599999 });
  });

  it('traduit les intervalles', () => {
    expect(byInterval('4h')).toBe('240');
    expect(byInterval('1d')).toBe('D');
  });

  it('vérifie l’instrument BTC', async () => {
    const ok = await verifyInstruments({ fetchImpl: router() });
    expect(ok.get('BTC')).toBe(true);
  });

  it('construit un instantané USDT', async () => {
    const s = await fetchSnapshot('BTC', { fetchImpl: router() });
    expect(s).toMatchObject({
      markPx: 47967.4,
      indexPx: 47995.1,
      fundingRate: 0.0001,
      fundingIntervalHours: 8,
      nextFundingTime: 1797177600000,
      openInterest: 26000.0615,
      change24h: -0.00288,
    });
  });

  it('lit le dernier funding réalisé', async () => {
    expect(await fetchRealizedFunding('BTC', { fetchImpl: router() })).toEqual({
      rate: 0.00005,
      time: 1797148800000,
    });
  });

  it('explique la restriction géographique (403)', async () => {
    const err = await fetchKlines('BTC', '1h', 2, { fetchImpl: router(403) }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.message).toContain('restriction géographique');
  });
});

describe('Bybit WebSocket (format documenté)', () => {
  it('route bougie et ticker (instantané puis delta partiel)', () => {
    const onCandle = vi.fn();
    const onSnapshot = vi.fn();
    const s = new BybitStream('BTC', '1h', { onCandle, onSnapshot });
    s.handleMessage(JSON.stringify(fx.wsKline));
    s.handleMessage(JSON.stringify(fx.wsTickerSnapshot));
    expect(onCandle).toHaveBeenCalledWith(
      expect.objectContaining({ openTime: 1797174000000, close: 47991.1 }),
    );
    expect(onSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ markPx: 47967.4, fundingIntervalHours: 8 }),
    );
  });

  it('ignore un autre intervalle', () => {
    const onCandle = vi.fn();
    new BybitStream('BTC', '4h', { onCandle }).handleMessage(JSON.stringify(fx.wsKline));
    expect(onCandle).not.toHaveBeenCalled();
  });
});

describe('Limitation de cadence des tickers', () => {
  it('cumule les champs et transmet au plus une fois par seconde', () => {
    let t = 0;
    const emit = vi.fn();
    const push = throttlePatches<{ a: number; b: number }>(emit, 1000, () => t);
    push({ a: 1 });
    t = 100;
    push({ b: 2 });
    t = 400;
    push({ a: 3 });
    t = 1000;
    push({});
    expect(emit.mock.calls).toEqual([[{ a: 1 }], [{ a: 3, b: 2 }]]);
  });
});
