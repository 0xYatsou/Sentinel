import { describe, expect, it } from 'vitest';
import { fiveMin, higherTrend } from './fiveMin.ts';
import type { Candle } from './market.ts';

const M5 = 5 * 60_000;
const bar = (i: number, open: number, close: number, volume = 10): Candle => ({
  openTime: i * M5,
  closeTime: (i + 1) * M5 - 1,
  open,
  high: Math.max(open, close) + 0.2,
  low: Math.min(open, close) - 0.2,
  close,
  volume,
});

/**
 * Hausse régulière avec un repli tous les 12 bougies : trois bougies rouges qui reviennent
 * sur l'EMA 9, puis une bougie verte franche, plus volumineuse.
 */
function trending(n: number, sign = 1): Candle[] {
  const out: Candle[] = [];
  let p = 1000;
  for (let i = 0; i < n; i++) {
    const k = i % 12;
    const step = k >= 8 && k <= 10 ? -1.2 : k === 11 ? 2.5 : 0.8;
    const open = p;
    p += sign * step;
    out.push(bar(i, open, p, k === 11 ? 30 : 10));
  }
  return out;
}

describe('unité supérieure', () => {
  it('lit la période complète précédente, jamais celle en cours', () => {
    const cs = trending(900);
    const h = higherTrend(cs, 15 * 60_000, 50);
    // 200 périodes de 15 min nécessaires (4 × 50), soit 600 bougies, plus la période en cours.
    expect(h[602]).toBeNull();
    expect(h[603]).toBe('up');
    // Les trois bougies d'une même période lisent la même valeur.
    expect(new Set([h[603], h[604], h[605]]).size).toBe(1);
    expect(higherTrend(trending(900, -1), 15 * 60_000, 50)[899]).toBe('down');
  });

  it('une période incomplète ne compte pas', () => {
    const cs = trending(900).filter((c) => c.openTime !== 700 * M5);
    const h = higherTrend(cs, 15 * 60_000, 50);
    // La bougie 700 manque : la période 699-701 est incomplète, la suivante ne lit rien.
    const after = cs.findIndex((c) => c.openTime === 702 * M5);
    expect(h[after]).toBeNull();
  });
});

describe('5Min, reprise après repli', () => {
  it('repère les reprises haussières, espacées, sur bougies clôturées', () => {
    const cs = trending(900);
    const r = fiveMin(cs, cs.length);
    expect(r.signals.length).toBeGreaterThan(5);
    expect(r.signals.every((s) => s.side === 'up' && s.index >= 603)).toBe(true);
    // Chaque reprise est la bougie verte qui suit le repli.
    expect(r.signals.every((s) => s.index % 12 === 11)).toBe(true);
    expect(r.last).toMatchObject({ trend: 'up', higher: 'up' });
  });

  it('reprises baissières en baisse', () => {
    const cs = trending(900, -1).map((c) => ({ ...c, volume: c.volume }));
    const r = fiveMin(cs, cs.length);
    expect(r.signals.length).toBeGreaterThan(5);
    expect(r.signals.every((s) => s.side === 'down')).toBe(true);
  });

  it('respecte le délai entre deux repères', () => {
    const cs = trending(900);
    const r = fiveMin(cs, cs.length, { cooldown: 20 });
    for (let k = 1; k < r.signals.length; k++) {
      const a = r.signals[k - 1]?.index ?? 0;
      expect((r.signals[k]?.index ?? 0) - a).toBeGreaterThanOrEqual(20);
    }
  });

  it('ignore la bougie en cours et un volume trop faible', () => {
    const cs = trending(900);
    const all = fiveMin(cs, cs.length).signals.at(-1)?.index ?? -1;
    expect(fiveMin(cs, all).signals.some((s) => s.index === all)).toBe(false);
    const quiet = cs.map((c) => ({ ...c, volume: 10 }));
    expect(fiveMin(quiet, quiet.length).signals).toEqual([]);
    expect(fiveMin(quiet, quiet.length, { volume: false }).signals.length).toBeGreaterThan(5);
  });
});
