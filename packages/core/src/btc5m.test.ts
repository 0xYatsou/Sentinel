import { describe, expect, it } from 'vitest';
import { btc5m, higherTrendFrom } from './btc5m.ts';
import { backtestStats, btc5mBacktest, btc5mVariants } from './btc5mBacktest.ts';
import { BTC5M_DEFAULTS } from './btc5m.ts';
import type { Side } from './fiveMin.ts';
import type { Candle } from './market.ts';

const M5 = 5 * 60_000;
/** Mardi 15 décembre 2026, 00:00 UTC (Londres à l'heure d'hiver, UTC+0). */
const DAY = Date.UTC(2026, 11, 15);
const at = (h: number, m: number, day = DAY) => day + (h * 60 + m) * 60_000;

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

/**
 * Matinée de Londres : range d'ouverture 99-101, cassure à 08:30, bougie de 08:35 au choix,
 * puis un retour sur 101 à 08:45.
 */
function london(day = DAY, at835?: Spec): Candle[] {
  const out: Candle[] = [];
  for (let t = day; t < at(8, 0, day); t += M5) out.push(candle(t, calm(out.length)));
  for (let k = 0; k < 3; k++)
    out.push(candle(at(8, 5 * k, day), { open: 100, close: 100, high: 101, low: 99 }));
  for (let k = 0; k < 3; k++) out.push(candle(at(8, 15 + 5 * k, day), calm(k)));
  out.push(
    candle(at(8, 30, day), { open: 100.2, close: 101.5, high: 101.6, low: 100.1, volume: 30 }),
  );
  out.push(candle(at(8, 35, day), at835 ?? { open: 101.6, close: 101.4, high: 101.7, low: 101.3 }));
  out.push(candle(at(8, 40, day), { open: 101.5, close: 101.3, high: 101.6, low: 101.2 }));
  out.push(
    candle(at(8, 45, day), { open: 101.1, close: 101.6, high: 101.7, low: 100.9, volume: 30 }),
  );
  for (let k = 0; k < 4; k++) out.push(candle(at(8, 50 + 5 * k, day), calm(k, 101.4)));
  return out;
}
const all = (cs: Candle[], side: Side | null = 'up') => cs.map(() => side);
const idx = (cs: Candle[], h: number, m: number) => cs.findIndex((c) => c.openTime === at(h, m));

describe('BTC5m, traduction du script', () => {
  it('cassure dorée du range de Londres : entrée, stop, objectif et taille', () => {
    const cs = london();
    const r = btc5m(cs, cs.length, all(cs));
    expect(r.signals).toHaveLength(1);
    const s = r.signals[0];
    expect(s).toMatchObject({ index: idx(cs, 8, 30), side: 'up', breakout: true, quality: 2 });
    expect(s?.entry).toBe(101.5);
    const risk = (s?.entry ?? 0) - (s?.sl ?? 0);
    expect(risk).toBeGreaterThan(0);
    expect(s?.tp).toBeCloseTo((s?.entry ?? 0) + 2 * risk, 9);
    // Taille arrondie au pas de 0,00001 BTC, pour 50 $ de risque.
    expect((s?.qty ?? 0) * risk).toBeLessThanOrEqual(50);
    expect(((s?.qty ?? 0) + 0.00001) * risk).toBeGreaterThan(50);
  });

  it('trade suivi : pas de repli dans le même sens, alerte de temps après 3 bougies', () => {
    const cs = london();
    const r = btc5m(cs, cs.length, all(cs));
    expect(r.exits).toEqual([{ index: idx(cs, 8, 45), kind: 'TEMPS', price: 101.6, side: 'up' }]);
    expect(r.dashboard?.trade).toEqual({ side: 'up', qty: r.signals[0]?.qty });
    // Lignes prolongées jusqu'à la dernière bougie tant que le trade est suivi.
    expect(r.signals[0]?.end).toBe(cs.length - 1);
  });

  it('stop touché, puis repli doré sur le niveau cassé', () => {
    const cs = london(DAY, { open: 101.6, close: 101.0, high: 101.7, low: 100.0 });
    const r = btc5m(cs, cs.length, all(cs));
    expect(r.exits[0]).toMatchObject({ index: idx(cs, 8, 35), kind: 'SL', side: 'up' });
    expect(r.exits[0]?.price).toBe(r.signals[0]?.sl);
    expect(r.signals[0]?.end).toBe(idx(cs, 8, 35));
    expect(r.signals[1]).toMatchObject({ index: idx(cs, 8, 45), breakout: false, quality: 2 });
  });

  it('tendance contraire : signaux pâles, masqués sur demande', () => {
    const cs = london();
    expect(btc5m(cs, cs.length, all(cs, 'down')).signals.map((s) => s.quality)).toEqual([0]);
    expect(btc5m(cs, cs.length, all(cs, 'down'), { weak: false }).signals).toEqual([]);
  });

  it('rectangle de Londres, tableau de bord, bougie en cours sans signal', () => {
    const cs = london();
    const r = btc5m(cs, cs.length, all(cs));
    expect(r.boxes).toEqual([
      { session: 'london', start: at(8, 0), end: at(9, 5), high: 101, low: 99 },
    ]);
    expect(r.dashboard).toMatchObject({
      session: 'Londres ★',
      goldWindow: true,
      higher: 'up',
      rangeName: 'range Londres',
    });
    const breakout = idx(cs, 8, 30);
    expect(btc5m(cs, breakout, all(cs)).signals).toEqual([]);
  });

  it('week-end : ni range d’ouverture ni signal doré', () => {
    const saturday = DAY + 4 * 86_400_000;
    const cs = london(saturday);
    const r = btc5m(cs, cs.length, all(cs));
    expect(r.boxes).toEqual([]);
    expect(r.signals.every((s) => s.quality !== 2)).toBe(true);
    expect(r.dashboard?.session).toBe('Hors session');
  });
});

describe('unité supérieure', () => {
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
    expect(t[12 * 20]).toBeNull();
    expect(t[12 * 21]).toBe('up');
    expect(t[12 * 21 + 11]).toBe('up');
  });
});

describe('fin des trades et backtest', () => {
  it('SL touché : trade clos au stop, perte d’environ 1 R plus les frais', () => {
    const cs = london(DAY, { open: 101.6, close: 101.0, high: 101.7, low: 100.0 });
    const r = btc5m(cs, cs.length, all(cs));
    const first = r.signals[0];
    expect(first?.exit).toEqual({ index: idx(cs, 8, 35), price: first?.sl, reason: 'SL' });
    const b = btc5mBacktest(r, cs, 0.00045);
    const t = b.trades[0];
    expect(t?.reason).toBe('SL');
    expect(t?.gross).toBeCloseTo(-((first?.entry ?? 0) - (first?.sl ?? 0)) * (first?.qty ?? 0), 9);
    expect(t?.fees).toBeCloseTo(
      (first?.qty ?? 0) * ((first?.entry ?? 0) + (first?.sl ?? 0)) * 0.00045,
      9,
    );
    expect(t?.r).toBeLessThan(-1);
    // Le repli suivant reste suivi : il n'est pas compté.
    expect(b.open?.index).toBe(idx(cs, 8, 45));
    expect(b.stats).toMatchObject({ trades: 1, wins: 0, losses: 1, winRate: 0 });
    expect(b.stats.maxDrawdown).toBeCloseTo(-(t?.net ?? 0), 9);
  });

  it('statistiques : taux de réussite, facteur de profit, série perdante', () => {
    const mk = (net: number) => ({ net, gross: net, fees: 0, r: net / 50, bars: 2 }) as never;
    const s = backtestStats([mk(100), mk(-50), mk(-50), mk(100)]);
    expect(s.winRate).toBe(0.5);
    expect(s.profitFactor).toBe(2);
    expect(s.net).toBe(100);
    expect(s.maxDrawdown).toBe(100);
    expect(s.longestLosingStreak).toBe(2);
    expect(s.expectancy).toBe(25);
  });
});

describe('variantes du backtest', () => {
  it('mêmes trades bruts quel que soit le taux de frais ; filtre de qualité', () => {
    const cs = london(DAY, { open: 101.6, close: 101.0, high: 101.7, low: 100.0 });
    const rows = btc5mVariants(cs, cs.length, all(cs), BTC5M_DEFAULTS, 0.00045, [
      { label: 'base' },
      { label: 'sans frais', feeRate: 0 },
      { label: 'dorés', keep: [2] },
      { label: 'pâles', keep: [0] },
    ]);
    const [base, free, gold, weak] = rows;
    expect(base?.stats.gross).toBeCloseTo(free?.stats.gross ?? 0, 9);
    expect(free?.stats.fees).toBe(0);
    expect(gold?.stats.trades).toBe(1);
    expect(weak?.stats.trades).toBe(0);
    expect((base?.halves[0] ?? 0) + (base?.halves[1] ?? 0)).toBeCloseTo(base?.stats.net ?? 0, 9);
  });
});
