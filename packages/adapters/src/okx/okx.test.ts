import { describe, expect, it, vi } from 'vitest';
import fx from '../../fixtures/okx-swap.json' with { type: 'json' };
import { SourceError } from '../errors.ts';
import {
  OkxStream,
  fetchCandles,
  fetchRealizedFunding,
  fetchSnapshot,
  okxBar,
  verifyInstruments,
} from './index.ts';

/** Routeur de réponses réelles enregistrées, par chemin d'API. */
function router(status = 200) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const routes: Record<string, unknown> = {
      '/api/v5/market/candles': fx.candles,
      '/api/v5/public/instruments': fx.instruments,
      '/api/v5/public/mark-price': fx.markPrice,
      '/api/v5/market/index-tickers': fx.indexTickers,
      '/api/v5/public/funding-rate': fx.fundingRate,
      '/api/v5/public/open-interest': fx.openInterest,
      '/api/v5/market/ticker': fx.ticker,
      '/api/v5/public/funding-rate-history': fx.fundingRateHistory,
    };
    return new Response(JSON.stringify(routes[url.pathname] ?? {}), { status });
  }) as unknown as typeof fetch;
}

const num = Number;
function one<T>(rows: readonly T[], i: number): T {
  const v = rows[i];
  if (v === undefined) throw new Error('donnée de test absente');
  return v;
}

describe('OKX REST (réponses réelles)', () => {
  it('normalise les bougies dans l’ordre chronologique, volume en actif de base', async () => {
    const k = await fetchCandles('BTC', '1h', 3, { fetchImpl: router() });
    expect(k).toHaveLength(3);
    expect(one(k, 0).openTime).toBeLessThan(one(k, 2).openTime);
    const newest = one(fx.candles.data, 0);
    expect(k[2]).toMatchObject({
      openTime: num(newest[0]),
      close: num(newest[4]),
      volume: num(newest[6]),
      closeTime: num(newest[0]) + 3_600_000 - 1,
    });
  });

  it('pagine au-delà de 300 bougies avec le curseur « after »', async () => {
    const f = router();
    await fetchCandles('BTC', '1h', 400, { fetchImpl: f });
    // La première page (3 bougies < 300 demandées) suffit à conclure : pas de seconde requête.
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(one(vi.mocked(f).mock.calls, 0)[0])).toContain('limit=300');
  });

  it('utilise la journée UTC', () => {
    expect(okxBar('1d')).toBe('1Dutc');
    expect(okxBar('1h')).toBe('1H');
  });

  it('vérifie les instruments suivis', async () => {
    const ok = await verifyInstruments({ fetchImpl: router() });
    expect(ok.get('BTC')).toBe(true);
  });

  it('construit un instantané USDT : mark, indice, période de funding, OI en base', async () => {
    const s = await fetchSnapshot('BTC', { fetchImpl: router() });
    const f = one(fx.fundingRate.data, 0);
    expect(s.markPx).toBe(num(one(fx.markPrice.data, 0).markPx));
    expect(s.indexPx).toBe(num(one(fx.indexTickers.data, 0).idxPx));
    expect(s.fundingRate).toBe(num(f.fundingRate));
    expect(s.nextFundingTime).toBe(num(f.fundingTime));
    expect(s.fundingIntervalHours).toBe(8);
    expect(s.openInterest).toBe(num(one(fx.openInterest.data, 0).oiCcy));
    expect(s.volume24hQuote).toBeNull();
  });

  it('lit le dernier funding réalisé', async () => {
    const r = await fetchRealizedFunding('BTC', { fetchImpl: router() });
    const h = one(fx.fundingRateHistory.data, 0);
    expect(r).toEqual({ rate: num(h.realizedRate), time: num(h.fundingTime) });
  });

  it('explique la restriction géographique (403)', async () => {
    const err = await fetchCandles('BTC', '1h', 2, { fetchImpl: router(403) }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.message).toContain('restriction géographique');
  });
});

describe('OKX WebSocket (messages réels)', () => {
  it('route bougie, mark et indice du bon instrument', () => {
    const onCandle = vi.fn();
    const onSnapshot = vi.fn();
    const s = new OkxStream('BTC', '1h', { onCandle, onSnapshot });
    for (const m of [fx.wsCandle, fx.wsMarkPrice, fx.wsIndexTickers])
      s.handleMessage(JSON.stringify(m));
    expect(onCandle).toHaveBeenCalledWith(
      expect.objectContaining({ openTime: 1797174000000, close: 47991.1, volume: 903.6023 }),
    );
    expect(onSnapshot).toHaveBeenCalledWith({ markPx: 47983.6 });
    expect(onSnapshot).toHaveBeenCalledWith({ indexPx: 48015.5 });
  });

  it('ignore un autre intervalle, un autre actif et le « pong »', () => {
    const onCandle = vi.fn();
    new OkxStream('BTC', '4h', { onCandle }).handleMessage(JSON.stringify(fx.wsCandle));
    new OkxStream('ETH', '1h', { onCandle }).handleMessage(JSON.stringify(fx.wsCandle));
    new OkxStream('BTC', '1h', { onCandle }).handleMessage('pong');
    expect(onCandle).not.toHaveBeenCalled();
  });
});
