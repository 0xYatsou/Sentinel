import { describe, expect, it } from 'vitest';
import { computeLevels, monthStart, weekStart } from './levels.ts';
import type { Candle } from './market.ts';

const DAY = 86_400_000;
const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

/** Une bougie par jour entre deux dates : ouverture = jour du mois, haut = +5, bas = -5 (valeurs de test). */
function series(from: number, to: number): Candle[] {
  const out: Candle[] = [];
  for (let t = from; t < to; t += DAY) {
    const n = new Date(t).getUTCDate() * 100;
    out.push({
      openTime: t,
      closeTime: t + DAY - 1,
      open: n,
      high: n + 5,
      low: n - 5,
      close: n,
      volume: 1,
    });
  }
  return out;
}

describe('Débuts de semaine et de mois (UTC)', () => {
  it('place le début de semaine au lundi', () => {
    // 13/12/2026 est un dimanche : la semaine a commencé lundi 07/12.
    expect(weekStart(Date.UTC(2026, 11, 13, 15))).toBe(day(2026, 12, 7));
    expect(weekStart(day(2026, 12, 14))).toBe(day(2026, 12, 14));
  });

  it('gère le changement d’année', () => {
    expect(monthStart(Date.UTC(2026, 0, 15), -1)).toBe(day(2025, 12, 1));
  });
});

describe('Niveaux Daily, Weekly et Monthly', () => {
  const now = Date.UTC(2026, 11, 13, 15, 30); // dimanche 13/12/2026
  const candles = series(day(2026, 10, 1), day(2026, 12, 14));

  it('calcule ouvertures et extrêmes précédents', () => {
    const l = computeLevels(candles, now);
    expect(l.dailyOpen).toBe(1300);
    expect(l.prevDayHigh).toBe(1205);
    expect(l.prevDayLow).toBe(1195);
    expect(l.weeklyOpen).toBe(700); // lundi 07/12
    // Semaine précédente : 30/11 → 06/12, avec le 30/11 puis 1 à 6 décembre.
    expect(l.prevWeekHigh).toBe(3005);
    expect(l.prevWeekLow).toBe(95);
    expect(l.monthlyOpen).toBe(100); // 1er décembre
    // Novembre entier : le 1er (bas 95) au 30 (haut 3005).
    expect(l.prevMonthHigh).toBe(3005);
    expect(l.prevMonthLow).toBe(95);
  });

  it('renvoie null quand l’historique ne couvre pas la période', () => {
    const short = series(day(2026, 12, 10), day(2026, 12, 14));
    const l = computeLevels(short, now);
    expect(l.dailyOpen).toBe(1300);
    expect(l.prevDayHigh).toBe(1205);
    expect(l.prevWeekHigh).toBeNull();
    expect(l.prevMonthHigh).toBeNull();
    expect(l.weeklyOpen).toBeNull();
    expect(l.monthlyOpen).toBeNull();
  });

  it('refuse une période incomplète (jour manquant)', () => {
    const holes = candles.filter((c) => c.openTime !== day(2026, 12, 12));
    expect(computeLevels(holes, now).prevDayHigh).toBeNull();
  });
});
