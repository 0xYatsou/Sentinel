import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HyperliquidCalendarStream, fetchChartCandles } from './calendar.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-16T10:00:00Z');
const utc = (s: string) => Date.parse(`${s}T00:00:00Z`);

/** Réponse simulée : la bougie du jour `t` vaut son rang depuis le 1er janvier 2026. */
const day = (t: number) => {
  const n = (t - utc('2026-01-01')) / DAY;
  return {
    t,
    T: t + DAY - 1,
    s: 'BTC',
    i: '1d',
    o: String(1000 + n),
    h: String(1010 + n),
    l: String(990 + n),
    c: String(1001 + n),
    v: '2',
    n: 1,
  };
};
function api() {
  const asked: { interval: string; startTime: number }[] = [];
  const fetchImpl = vi.fn(async (_: unknown, init?: RequestInit) => {
    const { req } = JSON.parse(String(init?.body)) as { req: (typeof asked)[number] };
    asked.push(req);
    const first = Math.floor(req.startTime / DAY) * DAY;
    const count = Math.floor((NOW - first) / DAY) + 1;
    return new Response(
      JSON.stringify(Array.from({ length: count }, (_, i) => day(first + i * DAY))),
    );
  }) as unknown as typeof fetch;
  return { asked, fetchImpl };
}

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => void vi.useRealTimers());

describe('semaines et mois Hyperliquid', () => {
  it('demande des bougies journalières et renvoie des semaines du lundi', async () => {
    const { asked, fetchImpl } = api();
    const weeks = await fetchChartCandles('BTC', '1w', 3, { fetchImpl });
    expect(asked[0]?.interval).toBe('1d');
    expect(weeks.map((c) => c.openTime)).toEqual(
      ['2026-11-30', '2026-12-07', '2026-12-14'].map(utc),
    );
    expect(weeks[1]?.volume).toBe(14);
  });

  it('renvoie des mois entiers, du 1er', async () => {
    const months = await fetchChartCandles('BTC', '1M', 2, { fetchImpl: api().fetchImpl });
    expect(months.map((c) => c.openTime)).toEqual(['2026-11-01', '2026-12-01'].map(utc));
    expect(months[0]?.volume).toBe(60);
  });

  it('laisse les autres intervalles inchangés', async () => {
    const { asked, fetchImpl } = api();
    await fetchChartCandles('BTC', '1d', 3, { fetchImpl });
    expect(asked[0]).toMatchObject({ interval: '1d', startTime: NOW - 3 * DAY });
  });

  it('met à jour la semaine en cours avec la bougie du jour', async () => {
    const onCandle = vi.fn();
    const socket = { readyState: 0, send: vi.fn(), close: vi.fn(), addEventListener: vi.fn() };
    const s = new HyperliquidCalendarStream(
      {
        coin: 'BTC',
        interval: '1w',
        fetchImpl: api().fetchImpl,
        createSocket: () => socket as unknown as WebSocket,
      },
      { onCandle },
    );
    const push = (h: string) =>
      s['stream'].handleMessage(
        JSON.stringify({ channel: 'candle', data: { ...day(utc('2026-12-16')), h } }),
      );
    s['lastTry'] = NOW;
    push('1500');
    // Jours précédents inconnus : une semaine réduite à mercredi serait fausse.
    expect(onCandle).not.toHaveBeenCalled();
    s.start();
    await vi.advanceTimersByTimeAsync(0);
    push('2000');
    expect(onCandle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        openTime: utc('2026-12-14'),
        closeTime: utc('2026-12-21') - 1,
        open: 1000 + (utc('2026-12-14') - utc('2026-01-01')) / DAY,
        high: 2000,
        volume: 6,
      }),
    );
    s.close();
  });
});
