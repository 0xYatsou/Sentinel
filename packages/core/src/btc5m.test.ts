import { describe, expect, it } from 'vitest';
import { btc5m, higherTrendFrom } from './btc5m.ts';
import type { Side } from './fiveMin.ts';
import type { Candle } from './market.ts';

const M5 = 5 * 60_000;
/** Mardi 15 décembre 2026, 00:00 UTC (Londres à l'heure d'hiver, UTC+0). */
const DAY = Date.UTC(2026, 11, 15);

interface Spec {
  open: number;
  close: number;
  high?: number;
  low?: number;
  volume?: number;
}
const candle = (t: number, s: Spec): Candle => ({
  openTime: t,
  closeTime: t + M5 - 1,
  open: s.open,
  close: s.close,
  high: s.high ?? Math.max(s.open, s.close) + 0.3,
  low: s.low ?? Math.min(s.open, s.close) - 0.3,
  volume: s.volume ?? 10,
});
const calm = (k: number, base = 100): Spec =>
  k % 2 === 0 ? { open: base + 0.2, close: base - 0.2 } : { open: base - 0.2, close: base + 0.2 };

/** Matinée de Londres : range d'ouverture 99-101, cassure à 08:30, repli à 08:45. */
function london(day = DAY): Candle[] {
  const at = (h: number, m: number) => day + (h * 60 + m) * 60_000;
  const out: Candle[] = [];
  for (let t = day; t < at(8, 0); t += M5) out.push(candle(t, calm(out.length)));
  for (let k = 0; k < 3; k++)
    out.push(candle(at(8, 5 * k), { open: 100, close: 100, high: 101, low: 99 }));
  for (let k = 0; k < 3; k++) out.push(candle(at(8, 15 + 5 * k), calm(k)));
  out.push(candle(at(8, 30), { open: 100.2, close: 101.5, high: 101.6, low: 100.1, volume: 30 }));
  out.push(candle(at(8, 35), { open: 101.6, close: 101.4, high: 101.7, low: 101.3 }));
  out.push(candle(at(8, 40), { open: 101.5, close: 101.3, high: 101.6, low: 101.2 }));
  out.push(candle(at(8, 45), { open: 101.1, close: 101.6, high: 101.7, low: 100.9, volume: 30 }));
  for (let k = 0; k < 4; k++) out.push(candle(at(8, 50 + 5 * k), calm(k, 101.4)));
  return out;
}
const all = (cs: Candle[], side: Side | null = 'up') => cs.map(() => side);

describe('BTC5m, cassures et replis', () => {
  it('range d’ouverture de Londres, cassure puis repli, qualité dorée', () => {
    const cs = london();
    const r = btc5m(cs, cs.length, all(cs));
    expect(r.ranges).toHaveLength(1);
    expect(r.ranges[0]).toMatchObject({ session: 'london', high: 101, low: 99 });
    const at = (h: number, m: number) =>
      cs.findIndex((c) => c.openTime === DAY + (h * 60 + m) * 60_000);
    expect(r.signals).toEqual([
      { index: at(8, 30), side: 'up', kind: 'breakout', quality: 'gold', range: 'london' },
      { index: at(8, 45), side: 'up', kind: 'retest', quality: 'gold', range: 'london' },
    ]);
    expect(r.last?.session).toEqual({ name: 'london', phase: 'window' });
  });

  it('tendance contraire : repères pâles, masqués sur demande', () => {
    const cs = london();
    const r = btc5m(cs, cs.length, all(cs, 'down'));
    expect(r.signals.map((s) => s.quality)).toEqual(['weak', 'weak']);
    expect(btc5m(cs, cs.length, all(cs, 'down'), { weak: false }).signals).toEqual([]);
  });

  it('respecte le délai entre deux repères et ignore la bougie en cours', () => {
    const cs = london();
    const spaced = btc5m(cs, cs.length, all(cs), { cooldown: 5 }).signals;
    // Le repli de 08:45 est trop proche ; le suivant, dans le délai, est repéré.
    expect(spaced.map((x) => x.kind)).toEqual(['breakout', 'retest']);
    expect((spaced[1]?.index ?? 0) - (spaced[0]?.index ?? 0)).toBeGreaterThanOrEqual(5);
    const breakout = btc5m(cs, cs.length, all(cs)).signals[0]?.index ?? 0;
    expect(btc5m(cs, breakout, all(cs)).signals).toEqual([]);
  });

  it('pas de range d’ouverture le week-end : range de la dernière heure, qualité normale', () => {
    const saturday = DAY + 4 * 86_400_000;
    const cs = london(saturday);
    const r = btc5m(cs, cs.length, all(cs));
    expect(r.ranges).toEqual([]);
    expect(r.signals.every((s) => s.range === 'hour' && s.quality !== 'gold')).toBe(true);
  });
});

describe('unité supérieure fournie', () => {
  it('lit la dernière bougie close avant l’ouverture, après 4 × la période', () => {
    const H = 3_600_000;
    const higher = Array.from({ length: 30 }, (_, k) => ({
      openTime: k * H,
      closeTime: (k + 1) * H - 1,
      open: 100 + k,
      high: 101 + k,
      low: 99 + k,
      close: 100.5 + k,
      volume: 1,
    }));
    const five = Array.from({ length: 12 * 30 }, (_, k) => candle(k * M5, calm(k)));
    const t = higherTrendFrom(five, higher, 5);
    // Période 5 : valeur à partir de la 20e bougie horaire, lue pendant l'heure suivante.
    expect(t[12 * 20]).toBeNull();
    expect(t[12 * 21]).toBe('up');
    expect(t[12 * 21 + 11]).toBe('up');
  });
});
