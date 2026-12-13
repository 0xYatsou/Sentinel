import { describe, expect, it } from 'vitest';
import { closedCandles, findGaps, mergeCandle, mergeCandles } from './candles.ts';
import type { Candle } from './market.ts';

const H = 3_600_000;
const c = (i: number, close = 100 + i): Candle => ({
  openTime: i * H,
  closeTime: (i + 1) * H - 1,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
});

describe('mergeCandle', () => {
  it('ajoute une bougie plus récente', () => {
    expect(mergeCandle([c(0)], c(1))).toHaveLength(2);
  });

  it('remplace la bougie en cours (même ouverture)', () => {
    const out = mergeCandle([c(0), c(1)], c(1, 999));
    expect(out).toHaveLength(2);
    expect(out[1]?.close).toBe(999);
  });

  it('dédoublonne : renvoie la même référence si la bougie est identique', () => {
    const s = [c(0), c(1)];
    expect(mergeCandle(s, c(1))).toBe(s);
    expect(mergeCandle(s, c(0))).toBe(s);
  });

  it('insère une bougie manquante à sa place (rattrapage)', () => {
    const out = mergeCandles([c(0), c(3)], [c(2), c(1)]);
    expect(out.map((x) => x.openTime)).toEqual([0, H, 2 * H, 3 * H]);
  });
});

describe('closedCandles / findGaps', () => {
  it('exclut la bougie ouverte', () => {
    const now = 2 * H + 10;
    expect(closedCandles([c(0), c(1), c(2)], now)).toHaveLength(2);
  });

  it('trouve les ouvertures manquantes', () => {
    expect(findGaps([c(0), c(3)], H)).toEqual([H, 2 * H]);
  });
});
