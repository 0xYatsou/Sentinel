import { describe, expect, it } from 'vitest';
import { ema, emaStep } from './ema.ts';

describe('ema', () => {
  it('laisse les N-1 premières valeurs indéfinies et amorce avec la moyenne simple', () => {
    const out = ema([1, 2, 3, 4, 5], 3);
    expect(out.slice(0, 2)).toEqual([null, null]);
    expect(out[2]).toBe(2);
  });

  it('applique k = 2/(N+1) ensuite', () => {
    const out = ema([1, 2, 3, 4, 5], 3);
    // k = 0,5 : 4×0,5 + 2×0,5 = 3 ; puis 5×0,5 + 3×0,5 = 4
    expect(out[3]).toBeCloseTo(3, 12);
    expect(out[4]).toBeCloseTo(4, 12);
  });

  it("renvoie uniquement des null si l'historique est trop court", () => {
    expect(ema([1, 2], 9)).toEqual([null, null]);
  });

  it('refuse une période invalide et une clôture non numérique', () => {
    expect(() => ema([1, 2, 3], 0)).toThrow(RangeError);
    expect(() => ema([1, Number.NaN, 3], 2)).toThrow(TypeError);
  });

  it('emaStep donne le même résultat que le calcul complet', () => {
    const closes = [10, 11, 12, 11, 13, 14, 15, 13, 12, 16, 17];
    const full = ema(closes, 9);
    const step = emaStep(full[9] as number, closes[10] as number, 9);
    expect(step).toBeCloseTo(full[10] as number, 12);
  });
});
