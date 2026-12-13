import { describe, expect, it } from 'vitest';
import type { Candle } from './market.ts';
import { alignment, scanTrend } from './scanner.ts';

const H = 3_600_000;
const series = (closes: number[]): Candle[] =>
  closes.map((c, i) => ({
    openTime: i * H,
    closeTime: (i + 1) * H - 1,
    open: c,
    high: c,
    low: c,
    close: c,
    volume: 1,
  }));

// Séries simulées réservées aux tests.
const down = Array.from({ length: 60 }, (_, i) => 200 - i);
const up = Array.from({ length: 20 }, (_, i) => 141 + i * 3);

describe('scanTrend', () => {
  it('renvoie un état inconnu sans historique suffisant', () => {
    expect(scanTrend(series(down.slice(0, 20))).state).toBeNull();
  });

  it('détecte la tendance baissière sans croisement dans l’historique', () => {
    const r = scanTrend(series(down));
    expect(r.state).toBe('bearish');
    expect(r.lastCross).toBeNull();
  });

  it('donne le sens et l’ancienneté du dernier croisement', () => {
    const closed = series([...down, ...up]);
    const r = scanTrend(closed);
    expect(r.state).toBe('bullish');
    expect(r.lastCross?.direction).toBe('bullish');
    const idx = closed.length - 1 - (r.lastCross?.barsAgo ?? 0);
    expect(r.lastCross?.time).toBe(closed[idx]?.closeTime);
    expect(r.asOf).toBe(closed.at(-1)?.closeTime);
  });
});

describe('alignment', () => {
  const bull = { state: 'bullish' as const, lastCross: null, asOf: 0 };
  const bear = { state: 'bearish' as const, lastCross: null, asOf: 0 };
  it('signale un alignement complet', () => {
    expect(alignment([bull, bull, bull])).toBe('bullish');
  });
  it('refuse un alignement partiel ou incomplet', () => {
    expect(alignment([bull, bear])).toBeNull();
    expect(alignment([bull, null])).toBeNull();
  });
});
