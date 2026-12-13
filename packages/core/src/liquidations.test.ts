import { describe, expect, it } from 'vitest';
import { LIQUIDATION_WINDOWS, sumLiquidations } from './liquidations.ts';

const H = 3_600_000;
const NOW = 1_797_181_200_000;

describe('sommes de liquidations', () => {
  const samples = [
    { time: NOW - 30 * H, long: 1000, short: 1000 },
    { time: NOW - 24 * H, long: 8, short: 0 },
    { time: NOW - 5 * H, long: 0, short: 4 },
    { time: NOW - H, long: 2, short: 0 },
    { time: NOW - 1, long: 1, short: 3 },
    { time: NOW + 1, long: 500, short: 500 },
  ];

  it('cumule longs, shorts et total sur 1 h, 12 h et 24 h', () => {
    expect(LIQUIDATION_WINDOWS.map((w) => sumLiquidations(samples, NOW, w.ms))).toEqual([
      { long: 3, short: 3, total: 6 },
      { long: 3, short: 7, total: 10 },
      { long: 11, short: 7, total: 18 },
    ]);
  });

  it('vaut zéro sans liquidation', () => {
    expect(sumLiquidations([], NOW, H)).toEqual({ long: 0, short: 0, total: 0 });
  });
});
