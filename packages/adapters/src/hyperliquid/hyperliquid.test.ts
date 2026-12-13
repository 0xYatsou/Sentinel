import { describe, expect, it, vi } from 'vitest';
import candlesFixture from '../../fixtures/hl-candles-btc-1h.json' with { type: 'json' };
import metaFixture from '../../fixtures/hl-meta-and-asset-ctxs.json' with { type: 'json' };
import wsFixture from '../../fixtures/hl-ws-messages.json' with { type: 'json' };
import { fetchAssetContexts, fetchCandles, SourceError } from './rest.ts';
import { HyperliquidStream } from './stream.ts';

const fakeFetch = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('Hyperliquid REST (réponses réelles enregistrées)', () => {
  it('normalise les bougies', async () => {
    const candles = await fetchCandles('BTC', '1h', 320, { fetchImpl: fakeFetch(candlesFixture) });
    expect(candles).toHaveLength(320);
    const first = candles[0];
    expect(first?.closeTime).toBe((first?.openTime ?? 0) + 3_600_000 - 1);
    expect(typeof first?.close).toBe('number');
  });

  it('rejette les bougies d’un autre actif', async () => {
    const candles = await fetchCandles('ETH', '1h', 10, { fetchImpl: fakeFetch(candlesFixture) });
    expect(candles).toEqual([]);
  });

  it('lit funding, OI, mark et oracle par actif', async () => {
    const ctxs = await fetchAssetContexts({ fetchImpl: fakeFetch(metaFixture) });
    expect([...ctxs.keys()]).toEqual(['BTC', 'ETH', 'SOL', 'HYPE']);
    const btc = ctxs.get('BTC');
    expect(btc?.markPx).toBeGreaterThan(0);
    expect(btc?.openInterest).toBeGreaterThan(0);
  });

  it('signale une réponse invalide au lieu de l’afficher', async () => {
    await expect(
      fetchCandles('BTC', '1h', 10, { fetchImpl: fakeFetch([{ t: 'x' }]) }),
    ).rejects.toBeInstanceOf(SourceError);
  });

  it('signale une erreur HTTP', async () => {
    await expect(fetchCandles('BTC', '1h', 10, { fetchImpl: fakeFetch({}, 429) })).rejects.toThrow(
      '429',
    );
  });
});

describe('Hyperliquid WebSocket', () => {
  it('route bougie et contexte du bon actif, ignore le reste', () => {
    const onCandle = vi.fn();
    const onContext = vi.fn();
    const s = new HyperliquidStream({ coin: 'BTC', interval: '1m' }, { onCandle, onContext });
    for (const m of wsFixture) s.handleMessage(JSON.stringify(m));
    expect(onCandle).toHaveBeenCalledTimes(1);
    expect(onContext).toHaveBeenCalledTimes(1);

    const other = new HyperliquidStream({ coin: 'BTC', interval: '1h' }, { onCandle: vi.fn() });
    const spy = vi.fn();
    other['handlers'].onCandle = spy;
    for (const m of wsFixture) other.handleMessage(JSON.stringify(m));
    expect(spy).not.toHaveBeenCalled();
  });

  it('se reconnecte progressivement, comble les trous et ignore un flux fermé', () => {
    vi.useFakeTimers();
    const sockets: FakeSocket[] = [];
    const states: string[] = [];
    const onReconnected = vi.fn();
    const onCandle = vi.fn();
    const s = new HyperliquidStream(
      {
        coin: 'BTC',
        interval: '1m',
        backoffMs: [100, 200],
        createSocket: () => {
          const fs = new FakeSocket();
          sockets.push(fs);
          return fs as unknown as WebSocket;
        },
      },
      { onState: (st) => states.push(st), onReconnected, onCandle },
    );
    s.start();
    sockets[0]?.open();
    expect(sockets[0]?.sent).toHaveLength(2);
    sockets[0]?.drop();
    vi.advanceTimersByTime(100);
    sockets[1]?.open();
    expect(onReconnected).toHaveBeenCalledTimes(1);
    expect(states).toEqual(['connecting', 'live', 'reconnecting', 'reconnecting', 'live']);

    s.close();
    // Message tardif de l'ancien abonnement : ignoré.
    sockets[1]?.emit(JSON.stringify(wsFixture[2]));
    expect(onCandle).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

class FakeSocket {
  readonly OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  drop() {
    this.readyState = 3;
    this.onclose?.();
  }
  emit(data: string) {
    this.onmessage?.({ data });
  }
}
