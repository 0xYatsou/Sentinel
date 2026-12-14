import { describe, expect, it } from 'vitest';
import { candleCloseTime, groupDailyCandles, periodStart } from './calendarBars.ts';
import type { Candle } from './market.ts';

const DAY = 86_400_000;
const utc = (s: string) => Date.parse(`${s}T00:00:00Z`);
/** Jours consécutifs : ouverture i, haut i + 10, bas i - 10, clôture i + 1, volume 1. */
const days = (from: string, count: number): Candle[] =>
  Array.from({ length: count }, (_, i) => ({
    openTime: utc(from) + i * DAY,
    closeTime: utc(from) + (i + 1) * DAY - 1,
    open: 100 + i,
    high: 110 + i,
    low: 90 + i,
    close: 101 + i,
    volume: 1,
  }));

describe('périodes de calendrier', () => {
  it('commence la semaine le lundi et le mois le 1er, en UTC', () => {
    expect(periodStart(utc('2026-12-20') + DAY - 1, '1w')).toBe(utc('2026-12-14'));
    expect(periodStart(utc('2026-12-14'), '1w', -1)).toBe(utc('2026-12-07'));
    expect(periodStart(utc('2026-01-15'), '1M', -1)).toBe(utc('2025-12-01'));
  });

  it('donne à chaque mois sa vraie durée', () => {
    expect(candleCloseTime(utc('2028-02-01'), '1M')).toBe(utc('2028-03-01') - 1);
    expect(candleCloseTime(utc('2026-12-01'), '1M')).toBe(utc('2027-01-01') - 1);
    expect(candleCloseTime(utc('2026-12-14'), '1w')).toBe(utc('2026-12-21') - 1);
    expect(candleCloseTime(utc('2026-12-14'), '1m')).toBe(utc('2026-12-14') + 59_999);
  });
});

describe('groupDailyCandles', () => {
  it('cumule ouverture, extrêmes, clôture et volume', () => {
    const weeks = groupDailyCandles(days('2026-12-07', 9), '1w');
    expect(weeks).toEqual([
      {
        openTime: utc('2026-12-07'),
        closeTime: utc('2026-12-14') - 1,
        open: 100,
        high: 116,
        low: 90,
        close: 107,
        volume: 7,
      },
      {
        openTime: utc('2026-12-14'),
        closeTime: utc('2026-12-21') - 1,
        open: 107,
        high: 118,
        low: 97,
        close: 109,
        volume: 2,
      },
    ]);
  });

  it('écarte une première période incomplète, sauf si elle est seule', () => {
    expect(groupDailyCandles(days('2026-11-05', 40), '1M').map((c) => c.openTime)).toEqual([
      utc('2026-12-01'),
    ]);
    expect(groupDailyCandles(days('2026-12-05', 5), '1M')).toHaveLength(1);
    expect(groupDailyCandles([], '1w')).toEqual([]);
  });

  it('ne modifie pas les bougies reçues', () => {
    const input = days('2026-12-07', 3);
    groupDailyCandles(input, '1w');
    expect(input).toEqual(days('2026-12-07', 3));
  });
});
