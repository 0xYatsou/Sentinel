import { describe, expect, it } from 'vitest';
import { detectCross, findCrosses, lastCross } from './crossover.ts';

describe('detectCross', () => {
  it('détecte un croisement haussier strict', () => {
    expect(detectCross(1, 2, 3, 2)).toBe('bullish');
  });

  it("traite l'égalité précédente comme « avant » le croisement", () => {
    expect(detectCross(2, 2, 2.1, 2)).toBe('bullish');
    expect(detectCross(2, 2, 1.9, 2)).toBe('bearish');
  });

  it("ne déclenche pas quand l'égalité est atteinte sans être franchie", () => {
    expect(detectCross(1, 2, 2, 2)).toBeNull();
    expect(detectCross(3, 2, 2, 2)).toBeNull();
  });

  it('ne déclenche pas sans changement de position', () => {
    expect(detectCross(3, 2, 4, 2)).toBeNull();
  });
});

describe('findCrosses / lastCross', () => {
  // Série simulée réservée aux tests : baisse régulière puis hausse régulière.
  const down = Array.from({ length: 40 }, (_, i) => 100 - i);
  const up = Array.from({ length: 30 }, (_, i) => 61 + i * 2);
  const closes = [...down, ...up];

  it('trouve un seul croisement haussier après le retournement', () => {
    const crosses = findCrosses(closes);
    expect(crosses).toHaveLength(1);
    expect(crosses[0]?.direction).toBe('bullish');
    expect(crosses[0]?.index).toBeGreaterThan(40);
  });

  it("calcule l'ancienneté en bougies clôturées", () => {
    const last = lastCross(closes);
    expect(last).not.toBeNull();
    expect(last?.barsAgo).toBe(closes.length - 1 - (last?.index ?? 0));
  });

  it("ne renvoie rien tant que l'EMA lente n'est pas définie", () => {
    expect(findCrosses(down.slice(0, 26))).toEqual([]);
  });
});
