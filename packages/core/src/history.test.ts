import { describe, expect, it } from 'vitest';
import {
  SAMPLE_EVERY_MS,
  addSample,
  changeBetween,
  cleanHistory,
  hasRange,
  historyStats,
  rangeStart,
} from './history.ts';

const DAY = 86_400_000;
const days = (n: number) => Array.from({ length: n }, (_, i) => ({ time: i * DAY, value: i }));

describe('historique d’un indicateur', () => {
  it('trie et dédoublonne en gardant la dernière valeur reçue', () => {
    expect(
      cleanHistory([
        { time: 2, value: 1 },
        { time: 1, value: 5 },
        { time: 2, value: 3 },
      ]),
    ).toEqual([
      { time: 1, value: 5 },
      { time: 2, value: 3 },
    ]);
  });

  it('compte la période depuis le dernier point publié', () => {
    const points = days(400);
    expect(rangeStart(points, '1m')).toBe(399 - 30);
    expect(rangeStart(points, '1y')).toBe(399 - 365);
    expect(rangeStart(points, 'all')).toBe(0);
    expect(rangeStart([], '1m')).toBe(0);
  });

  it('ne propose pas une période plus longue que l’historique', () => {
    expect(hasRange(days(60), '1m')).toBe(true);
    expect(hasRange(days(60), '3m')).toBe(false);
    expect(hasRange(days(60), 'all')).toBe(true);
  });

  it('donne bornes et extrêmes', () => {
    const p = [3, 1, 4, 2].map((value, time) => ({ time, value }));
    expect(historyStats(p)).toEqual({ first: p[0], last: p[3], min: p[1], max: p[2] });
    expect(historyStats([])).toBeNull();
  });

  it('exprime la variation dans l’unité de l’indicateur', () => {
    expect(changeBetween(100, 110, 'percent')).toBeCloseTo(0.1);
    expect(changeBetween(4.2, 4.25, 'basisPoints')).toBeCloseTo(5);
    expect(changeBetween(20, 18, 'points')).toBe(-2);
    expect(changeBetween(-37, 10, 'percent')).toBeNull();
  });
});

describe('relevés locaux', () => {
  it('espace les relevés et oublie les plus anciens', () => {
    const one = addSample([], { time: 0, value: 55 });
    expect(addSample(one, { time: SAMPLE_EVERY_MS - 1, value: 56 })).toBe(one);
    expect(addSample(one, { time: SAMPLE_EVERY_MS, value: 56 })).toHaveLength(2);
    expect(addSample(one, { time: 91 * DAY, value: 57 })).toHaveLength(1);
  });
});
