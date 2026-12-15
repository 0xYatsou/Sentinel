import { describe, expect, it } from 'vitest';
import { labSignals, labStats, labStudy, labTrades, LAB_METHODS, type LabTrade } from './lab.ts';
import type { Candle } from './market.ts';

const H = 3_600_000;
const bar = (i: number, o: number, h: number, l: number, c: number): Candle => ({
  openTime: i * H,
  closeTime: (i + 1) * H - 1,
  open: o,
  high: h,
  low: l,
  close: c,
  volume: 1,
});
/** Bougies calmes : haut et bas à ±1 autour de 100, ATR 14 proche de 2. */
const flat = (n: number) => Array.from({ length: n }, (_, i) => bar(i, 100, 101, 99, 100));

describe('trades du labo', () => {
  it('objectif à 2 R, frais en R, une position à la fois', () => {
    const cs = flat(40);
    cs.push(bar(40, 100, 101, 99.5, 100)); // signal, entrée 100
    cs.push(bar(41, 100, 110, 99.9, 109)); // objectif touché
    const sig = new Int8Array(cs.length);
    sig[40] = 1;
    sig[41] = 1; // ignoré : position ouverte au moment du signal… puis close dans la même bougie
    const [t, next] = labTrades(cs, cs.length, sig, 1, 0.0005);
    const risk = 100 - (t?.sl ?? 0);
    expect(t?.reason).toBe('TP');
    expect(t?.tp).toBeCloseTo(100 + 2 * risk, 9);
    expect(t?.grossR).toBe(2);
    expect(t?.feeR).toBeCloseTo((0.0005 * (100 + (t?.tp ?? 0))) / risk, 9);
    // Le signal de la bougie de sortie ouvre un nouveau trade à sa clôture.
    expect(next?.entryIndex).toBe(41);
    expect(next?.reason).toBeNull();
  });

  it('stop d’abord quand les deux sont touchés dans la même bougie', () => {
    const cs = flat(40);
    cs.push(bar(40, 100, 101, 99.5, 100));
    cs.push(bar(41, 100, 120, 80, 100));
    const sig = new Int8Array(cs.length);
    sig[40] = -1;
    const [t] = labTrades(cs, cs.length, sig, 1, 0);
    expect(t).toMatchObject({ side: 'down', reason: 'SL', grossR: -1, netR: -1 });
  });

  it('la bougie en cours ne clôt rien', () => {
    const cs = flat(40);
    cs.push(bar(40, 100, 101, 99.5, 100));
    cs.push(bar(41, 100, 120, 99.9, 110));
    const sig = new Int8Array(cs.length);
    sig[40] = 1;
    expect(labTrades(cs, 41, sig, 1, 0)[0]?.reason).toBeNull();
  });

  it('statistiques en R', () => {
    const t = (netR: number) => ({ netR, grossR: netR, feeR: 0, reason: 'TP' }) as LabTrade;
    const s = labStats([t(2), t(-1), t(-1), t(2), { ...t(0), reason: null }]);
    expect(s).toMatchObject({ trades: 4, winRate: 0.5, netR: 2, profitFactor: 2, maxDrawdownR: 2 });
  });
});

describe('signaux', () => {
  it('cassure de Donchian à la hausse puis à la baisse', () => {
    const cs = flat(30);
    cs.push(bar(30, 100, 103, 100, 102.5));
    cs.push(bar(31, 100, 100.5, 96, 97));
    const s = labSignals(cs, 'donchian', 20);
    expect(s[30]).toBe(1);
    expect(s[31]).toBe(-1);
    expect([...s.slice(0, 30)].every((v) => v === 0)).toBe(true);
  });

  it('chaque méthode tourne sur une tendance puis un retournement', () => {
    const cs: Candle[] = [];
    for (let i = 0; i < 600; i++) {
      const p =
        (i < 300 ? 100 + i * 0.5 : 250 - (i - 300) * 0.5) +
        Math.sin(i / 10) * 15 +
        Math.sin(i / 3) * 3;
      cs.push(bar(i, p, p + 2, p - 2, p + Math.cos(i / 3)));
    }
    for (const m of LAB_METHODS) {
      const s = labSignals(cs, m.id, m.param.values[0] ?? 0);
      expect({ method: m.id, fired: s.some((v) => v !== 0) }).toEqual({
        method: m.id,
        fired: true,
      });
    }
  });
});

describe('étude', () => {
  it('apprentissage et test séparés par l’heure d’entrée, réglage pris dans la grille', () => {
    const cs: Candle[] = [];
    for (let i = 0; i < 1200; i++) {
      const p = 200 + Math.sin(i / 20) * 30 + Math.sin(i / 3) * 4;
      cs.push(bar(i, p, p + 3, p - 3, p + Math.cos(i / 2)));
    }
    const split = 700 * H;
    const rows = labStudy(cs, cs.length, split, 0.00045);
    expect(rows).toHaveLength(LAB_METHODS.length);
    for (const r of rows) {
      expect(r.method.param.values).toContain(r.config.p);
      const g = r.grid.find((x) => x.p === r.config.p && x.stopAtr === r.config.stopAtr);
      expect(g?.train).toEqual(r.train);
      expect(r.testHalves[0] + r.testHalves[1]).toBeCloseTo(r.test.netR, 9);
    }
  });
});
