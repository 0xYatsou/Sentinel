import { describe, expect, it, vi } from 'vitest';
import fx from '../../fixtures/bitget-usdt-futures.json' with { type: 'json' };
import { SourceError } from '../errors.ts';
import {
  BitgetStream,
  bgGranularity,
  fetchCandles,
  fetchRealizedFunding,
  fetchSnapshot,
  verifyInstruments,
} from './index.ts';

function router(status = 200) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const base = '/api/v2/mix/market';
    const routes: Record<string, unknown> = {
      [`${base}/candles`]: fx.candles,
      [`${base}/contracts`]: fx.contracts,
      [`${base}/ticker`]: fx.ticker,
      [`${base}/current-fund-rate`]: fx.currentFundRate,
      [`${base}/history-fund-rate`]: fx.historyFundRate,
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

describe('Bitget REST (réponses réelles)', () => {
  it('normalise les bougies, volume en actif de base', async () => {
    const k = await fetchCandles('BTC', '1h', 3, { fetchImpl: router() });
    const row = one(fx.candles.data, 0);
    expect(k).toHaveLength(3);
    expect(k[0]).toMatchObject({ openTime: num(row[0]), close: num(row[4]), volume: num(row[5]) });
  });

  it('utilise la journée UTC', () => {
    expect(bgGranularity('1d')).toBe('1Dutc');
  });

  it('vérifie les instruments suivis', async () => {
    const ok = await verifyInstruments({ fetchImpl: router() });
    expect(ok.get('BTC')).toBe(true);
  });

  it('construit un instantané USDT avec la période de funding publiée', async () => {
    const s = await fetchSnapshot('BTC', { fetchImpl: router() });
    const t = one(fx.ticker.data, 0);
    expect(s.markPx).toBe(num(t.markPrice));
    expect(s.indexPx).toBe(num(t.indexPrice));
    expect(s.openInterest).toBe(num(t.holdingAmount));
    expect(s.change24h).toBe(num(t.change24h));
    expect(s.volume24hQuote).toBe(num(t.quoteVolume));
    expect(s.fundingIntervalHours).toBe(8);
    expect(s.nextFundingTime).toBe(num(one(fx.currentFundRate.data, 0).nextUpdate));
  });

  it('lit le dernier funding réalisé', async () => {
    const r = await fetchRealizedFunding('BTC', { fetchImpl: router() });
    const h = one(fx.historyFundRate.data, 0);
    expect(r).toEqual({ rate: num(h.fundingRate), time: num(h.fundingTime) });
  });

  it('signale un échec réseau', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const err = await fetchCandles('BTC', '1h', 2, { fetchImpl: failing }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.message).toContain('injoignable');
  });
});

describe('Bitget WebSocket (messages réels)', () => {
  it('route bougie et ticker du bon symbole', () => {
    const onCandle = vi.fn();
    const onSnapshot = vi.fn();
    const s = new BitgetStream('BTC', '1h', { onCandle, onSnapshot });
    s.handleMessage(JSON.stringify(fx.wsCandle));
    s.handleMessage(JSON.stringify(fx.wsTicker));
    expect(onCandle).toHaveBeenCalledWith(
      expect.objectContaining({ openTime: 1797174000000, close: 47990.9, volume: 300.0803 }),
    );
    expect(onSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ markPx: 47990.9, nextFundingTime: 1797177600000 }),
    );
  });

  it('ignore un autre intervalle ou un autre symbole', () => {
    const onCandle = vi.fn();
    new BitgetStream('BTC', '4h', { onCandle }).handleMessage(JSON.stringify(fx.wsCandle));
    new BitgetStream('ETH', '1h', { onCandle }).handleMessage(JSON.stringify(fx.wsCandle));
    expect(onCandle).not.toHaveBeenCalled();
  });
});
