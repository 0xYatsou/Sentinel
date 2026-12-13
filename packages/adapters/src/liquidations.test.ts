import { describe, expect, it, vi } from 'vitest';
import { fetchLiquidations } from './liquidations.ts';

const MIN = 60_000;
const DAY = 86_400_000;
const NOW = 1_797_181_200_000;

interface Order {
  side: string;
  sz: string;
  bkPx: string;
  ts: string;
}
const order = (ts: number, side = 'sell', sz = '1'): Order => ({
  side,
  sz,
  bkPx: '50000',
  ts: String(ts),
});

/** OKX simulé : `after` renvoie les ordres strictement antérieurs, du plus récent au plus ancien. */
const okx = (orders: Order[], page = 100) =>
  vi.fn(async (input: unknown) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/instruments'))
      return Response.json({
        code: '0',
        data: [{ ctVal: '0.01', ctMult: '1', ctValCcy: 'BTC', settleCcy: 'USDT' }],
      });
    const after = Number(url.searchParams.get('after') ?? Infinity);
    const details = orders
      .filter((o) => Number(o.ts) < after)
      .sort((a, b) => Number(b.ts) - Number(a.ts))
      .slice(0, page);
    return Response.json({
      code: '0',
      data: details.length ? [{ instId: 'BTC-USDT-SWAP', details }] : [],
    });
  });
const sum = (rows: readonly { long: number; short: number }[]) =>
  rows.reduce((a, r) => ({ long: a.long + r.long, short: a.short + r.short }), {
    long: 0,
    short: 0,
  });

describe('liquidations OKX', () => {
  it('compte une vente forcée comme un long liquidé, en USDT', async () => {
    const fetchImpl = okx([order(NOW - MIN, 'sell', '2'), order(NOW - 2 * MIN, 'buy', '3')]);
    const book = await fetchLiquidations('okx', 'BTC', null, { now: NOW, fetchImpl, pauseMs: 0 });
    expect(sum(book.samples)).toEqual({ long: 1000, short: 1500 });
    expect(book.since).toBe(NOW - DAY);
  });

  it('ne perd ni ne double les ordres de la même milliseconde entre deux pages', async () => {
    const times = [1, 2, 3, 3, 3, 4, 5, 5].map((m) => NOW - m * MIN);
    const fetchImpl = okx(
      times.map((t) => order(t)),
      4,
    );
    const book = await fetchLiquidations('okx', 'BTC', null, { now: NOW, fetchImpl, pauseMs: 0 });
    expect(book.samples).toHaveLength(8);
  });

  it('annonce la période réellement lue si l’historique est trop long', async () => {
    const orders = Array.from({ length: 40 }, (_, i) => order(NOW - (i + 1) * MIN));
    const book = await fetchLiquidations('okx', 'BTC', null, {
      now: NOW,
      fetchImpl: okx(orders, 10),
      pauseMs: 0,
      maxPages: 2,
    });
    expect(book.since).toBeGreaterThan(NOW - 20 * MIN);
    expect(book.samples.every((s) => s.time >= book.since)).toBe(true);
  });

  it('complète le relevé précédent sans doublon et oublie ce qui a plus de 24 h', async () => {
    const old = order(NOW - DAY + MIN);
    const recent = order(NOW - 2 * MIN);
    const first = await fetchLiquidations('okx', 'BTC', null, {
      now: NOW,
      fetchImpl: okx([old, recent]),
      pauseMs: 0,
    });
    expect(first.samples).toHaveLength(2);
    const later = NOW + 2 * MIN;
    const fetchImpl = okx([old, recent, order(NOW + MIN)]);
    const next = await fetchLiquidations('okx', 'BTC', first, {
      now: later,
      fetchImpl,
      pauseMs: 0,
    });
    expect(next.samples.map((s) => s.time).sort()).toEqual([NOW - 2 * MIN, NOW + MIN]);
    expect(next.since).toBe(later - DAY);
    // La valeur du contrat n'est pas redemandée.
    expect(fetchImpl.mock.calls.some((c) => String(c[0]).includes('/instruments'))).toBe(false);
  });
});

describe('liquidations Gate', () => {
  it('lit les tranches de 5 minutes en USDT', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json([
        { time: (NOW - DAY) / 1000, long_liq_usd: 249105.8, short_liq_usd: 276.4 },
        { time: (NOW - 5 * MIN) / 1000, long_liq_usd: 0, short_liq_usd: 3046.6 },
      ]),
    );
    const book = await fetchLiquidations('gate', 'BTC', null, { now: NOW, fetchImpl });
    expect(book.since).toBe(NOW - DAY);
    expect(book.samples[1]).toEqual({ time: NOW - 5 * MIN, long: 0, short: 3046.6 });
  });

  it('refuse une réponse vide ou invalide', async () => {
    for (const body of [[], { label: 'ERREUR' }]) {
      const fetchImpl = vi.fn(async () => Response.json(body));
      await expect(fetchLiquidations('gate', 'BTC', null, { fetchImpl })).rejects.toThrow(/Gate/);
    }
  });
});
