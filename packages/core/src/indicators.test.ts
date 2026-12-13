import { describe, expect, it } from 'vitest';
import { emaDisplayFrom, rsi, sma, stochRsi, vwapDaily } from './indicators.ts';
import type { Candle } from './market.ts';

/** Série de référence de Wilder publiée par StockCharts (RSI 14). */
const WILDER = [
  44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28,
  46.28, 46.0, 46.03, 46.41, 46.22, 45.64,
];

describe('RSI de Wilder', () => {
  it('reproduit les valeurs de référence', () => {
    const r = rsi(WILDER, 14);
    expect(r.slice(0, 14).every((v) => v === null)).toBe(true);
    const expected = [70.53, 66.32, 66.55, 69.41, 66.36, 57.97];
    // StockCharts arrondit ses moyennes intermédiaires : écart toléré inférieur à 0,1 point.
    expected.forEach((v, i) => expect(Math.abs((r[14 + i] ?? 0) - v)).toBeLessThan(0.1));
  });

  it('vaut 100 sans baisse et 50 sans mouvement', () => {
    expect(rsi([1, 2, 3, 4], 3)[3]).toBe(100);
    expect(rsi([5, 5, 5, 5], 3)[3]).toBe(50);
  });

  it('refuse une période invalide', () => {
    expect(() => rsi(WILDER, 0)).toThrow(RangeError);
  });
});

describe('SMA et Stoch RSI', () => {
  it('ignore les null de tête', () => {
    expect(sma([null, 1, 2, 3, 4], 2)).toEqual([null, null, 1.5, 2.5, 3.5]);
  });

  it('reste entre 0 et 100 et démarre après les préchauffages', () => {
    const closes = Array.from({ length: 120 }, (_, i) => 100 + 10 * Math.sin(i / 5) + i * 0.1);
    const { k, d } = stochRsi(closes);
    const firstK = k.findIndex((v) => v != null);
    const firstD = d.findIndex((v) => v != null);
    expect(firstK).toBe(14 + 14 - 1 + 2);
    expect(firstD).toBe(firstK + 2);
    for (const v of [...k, ...d]) if (v != null) expect(v).toBeGreaterThanOrEqual(0);
    for (const v of [...k, ...d]) if (v != null) expect(v).toBeLessThanOrEqual(100);
  });
});

describe('VWAP de séance (ancrage 00:00 UTC)', () => {
  const H = 3_600_000;
  const day = Date.UTC(2026, 11, 13);
  const c = (t: number, h: number, l: number, cl: number, v: number): Candle => ({
    openTime: t,
    closeTime: t + H - 1,
    open: cl,
    high: h,
    low: l,
    close: cl,
    volume: v,
  });

  it('cumule prix typique × volume et repart à minuit UTC', () => {
    const v = vwapDaily([
      c(day - H, 30, 30, 30, 5),
      c(day, 12, 9, 9, 1), // prix typique 10
      c(day + H, 21, 18, 21, 3), // prix typique 20
    ]);
    expect(v[0]).toBe(30);
    expect(v[1]).toBe(10);
    expect(v[2]).toBe((10 * 1 + 20 * 3) / 4);
  });

  it('renvoie null sans volume', () => {
    expect(vwapDaily([c(day, 2, 1, 1, 0)])[0]).toBeNull();
  });
});

describe('Affichage des EMA longues', () => {
  it('attend 4 × la période', () => {
    expect(emaDisplayFrom(200)).toBe(800);
    expect(emaDisplayFrom(50)).toBe(200);
  });
});
