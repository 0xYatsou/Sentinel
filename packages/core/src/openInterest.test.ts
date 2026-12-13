import { describe, expect, it } from 'vitest';
import { fundingSummary } from './funding.ts';
import type { Candle } from './market.ts';
import { syncPriceOi } from './openInterest.ts';
import { sessionRanges } from './sessions.ts';

const H = 3_600_000;
const candle = (openTime: number, close: number, step = H, patch = {}): Candle => ({
  openTime,
  closeTime: openTime + step - 1,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
  ...patch,
});

describe('prix et Open Interest', () => {
  it('associe chaque relevé à la clôture du même instant et écarte les autres', () => {
    const points = syncPriceOi(
      [
        { time: 3 * H, openInterest: 110 },
        { time: H, openInterest: 100 },
        { time: 2 * H, openInterest: 90 },
        { time: 2.5 * H, openInterest: 999 },
        { time: 9 * H, openInterest: 999 },
      ],
      [candle(0, 50), candle(H, 55), candle(2 * H, 45)],
    );
    expect(points.map((p) => [p.time / H, p.price, p.openInterest])).toEqual([
      [1, 50, 100],
      [2, 55, 90],
      [3, 45, 110],
    ]);
    expect(points[0]).toMatchObject({ priceChange: 0, oiChange: 0 });
    expect(points[2]?.priceChange).toBeCloseTo(-0.1);
    expect(points[2]?.oiChange).toBeCloseTo(0.1);
    expect(syncPriceOi([], [candle(0, 1)])).toEqual([]);
  });
});

describe('résumé du funding', () => {
  it('ramène la moyenne à 8 h selon la durée couverte, quelle que soit la période native', () => {
    const hourly = Array.from({ length: 24 }, (_, i) => ({ time: i * H, rate: 0.00001 }));
    const s = fundingSummary(hourly);
    expect(s?.total).toBeCloseTo(0.00024);
    expect(s?.average8h).toBeCloseTo(0.00008);
    const eight = [0.0001, -0.0003, 0.0002].map((rate, i) => ({ time: i * 8 * H, rate }));
    const e = fundingSummary(eight);
    expect(e?.average8h).toBeCloseTo(0);
    expect(e?.min.rate).toBe(-0.0003);
    expect(e?.max.time).toBe(16 * H);
    expect(e?.positiveShare).toBeCloseTo(2 / 3);
    expect(fundingSummary(eight.slice(0, 1))).toBeNull();
  });
});

describe('haut et bas par session', () => {
  const Q = H / 4;
  const from = Date.parse('2026-12-10T00:00:00Z');
  const series = (to: string) => {
    const out: Candle[] = [];
    for (let t = from; t < Date.parse(to); t += Q) {
      out.push(candle(t, 100, Q, { high: 100 + (t - from) / H, low: 100 - (t - from) / H }));
    }
    return out;
  };

  it('prend la plage en cours, sinon la dernière terminée, vendredi compris le dimanche', () => {
    const now = Date.parse('2026-12-11T10:10:00Z');
    const r = sessionRanges(series('2026-12-11T10:15:00Z'), now);
    const at = (venue: string) => r.find((x) => x.venue === venue);
    expect(at('london')).toMatchObject({ active: true, start: Date.parse('2026-12-11T08:00:00Z') });
    expect(at('london')?.high).toBe(134);
    expect(at('tokyo')).toMatchObject({ active: false, end: Date.parse('2026-12-11T09:00:00Z') });
    expect(at('newYork')?.start).toBe(Date.parse('2026-12-10T13:00:00Z'));
    const sunday = Date.parse('2026-12-13T12:00:00Z');
    const late = sessionRanges(series('2026-12-13T12:00:00Z'), sunday);
    expect(late.every((x) => !x.active)).toBe(true);
    expect(late.find((x) => x.venue === 'newYork')?.start).toBe(Date.parse('2026-12-11T13:00:00Z'));
  });

  it('omet une plage incomplète', () => {
    const now = Date.parse('2026-12-11T10:10:00Z');
    const holed = series('2026-12-11T10:15:00Z').filter(
      (c) => c.openTime !== Date.parse('2026-12-11T03:00:00Z'),
    );
    expect(sessionRanges(holed, now).map((r) => r.venue)).toEqual(['london', 'newYork']);
  });
});
