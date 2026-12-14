import { describe, expect, it } from 'vitest';
import {
  TREND_POINTS,
  dailyQuote,
  isDailyStale,
  macroFigures,
  type Observation,
} from './markets.ts';

// Valeurs de test inventées : certaines séries réelles sont protégées et ne sont pas versionnées.
const obs = (...rows: [string, number][]): Observation[] =>
  rows.map(([date, value]) => ({ date, value }));

/** Série mensuelle : indice 100 puis +1 par mois. */
const monthly = (months: number, from = 100) =>
  Array.from({ length: months }, (_, i) => ({
    date: new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10),
    value: from + i,
  }));

describe('séries journalières', () => {
  it('compare à la valeur publiée précédente, quel que soit l’ordre reçu', () => {
    expect(dailyQuote('sp500', obs(['2026-01-02', 100], ['2026-01-05', 110]))).toEqual({
      id: 'sp500',
      date: '2026-01-05',
      value: 110,
      change: expect.closeTo(0.1, 10) as number,
      previousDate: '2026-01-02',
      trend: [100, 110],
    });
  });

  it('garde les 30 dernières valeurs, de la plus ancienne à la plus récente', () => {
    const trend = dailyQuote('vix', monthly(40))?.trend;
    expect(trend).toHaveLength(TREND_POINTS);
    expect(trend?.[0]).toBe(110);
    expect(trend?.at(-1)).toBe(139);
  });

  it('exprime les taux en points de base et le VIX en points', () => {
    const rows = obs(['2026-01-05', 4.25], ['2026-01-02', 4.2]);
    expect(dailyQuote('us10y', rows)?.change).toBeCloseTo(5, 10);
    expect(dailyQuote('vix', rows)?.change).toBeCloseTo(0.05, 10);
  });

  it('n’invente pas de variation', () => {
    expect(dailyQuote('wti', [])).toBeNull();
    expect(dailyQuote('wti', obs(['2026-01-05', 80]))?.change).toBeNull();
    expect(dailyQuote('wti', obs(['2020-04-21', 9], ['2020-04-20', -37]))?.change).toBeNull();
  });

  it('signale une série ancienne', () => {
    const now = Date.parse('2026-12-13T12:00:00Z');
    expect(isDailyStale('2026-12-04', now)).toBe(false);
    expect(isDailyStale('2026-12-01', now)).toBe(true);
  });
});

describe('dernières valeurs macro', () => {
  it('calcule l’inflation annuelle brute et mensuelle corrigée', () => {
    const f = macroFigures({ cpi: monthly(14), cpiUnadjusted: monthly(14, 200) }).cpi;
    expect(f?.period).toBe('2026-02-01');
    expect(f?.stats.map((s) => [s.label, Number(s.value.toFixed(4))])).toEqual([
      ['sur un an', Number(((213 / 201 - 1) * 100).toFixed(4))],
      ['sur un mois', Number(((113 / 112 - 1) * 100).toFixed(4))],
    ]);
  });

  it('omet une variation quand le mois de comparaison manque', () => {
    const holes = monthly(14).filter((o) => o.date !== '2026-01-01');
    const f = macroFigures({ cpi: holes, cpiUnadjusted: monthly(14) }).cpi;
    expect(f?.stats.map((s) => s.label)).toEqual(['sur un an']);
  });

  it('donne les créations d’emplois en nombre et le chômage du même mois', () => {
    const f = macroFigures({
      payrolls: obs(['2026-11-01', 159_209], ['2026-10-01', 159_215]),
      unemployment: obs(['2026-11-01', 4], ['2026-10-01', 4.1]),
    }).jobs;
    expect(f?.stats).toEqual([
      { label: 'emplois', value: -6000, unit: 'jobs', signed: true },
      { label: 'chômage', value: 4, unit: 'percent', signed: false },
    ]);
  });

  it('ne mélange pas deux dates pour la fourchette de la Fed', () => {
    const f = macroFigures({
      fedHigh: obs(['2026-12-10', 4.25]),
      fedLow: obs(['2026-12-09', 3.75]),
    }).fomc;
    expect(f?.stats.map((s) => s.label)).toEqual(['borne haute']);
  });

  it('est vide sans série', () => {
    expect(macroFigures({})).toEqual({});
  });
});
