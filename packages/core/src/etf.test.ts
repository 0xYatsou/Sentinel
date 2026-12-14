import { describe, expect, it } from 'vitest';
import { missingSessions, publishedDays, sessionsSince, sumFlows, type EtfFund } from './etf.ts';

const fund = (date: string): EtfFund => ({ ticker: 'IBIT', issuer: 'BlackRock', date, flow: 0 });
const days = [
  { date: '2026-12-10', flow: -40 },
  { date: '2026-12-11', flow: -197 },
  { date: '2026-12-14', flow: 0 },
];
/** Lundi 14/12/2026, 9 h à New York. */
const now = Date.parse('2026-12-14T14:00:00Z');

describe('flux des ETF', () => {
  it('écarte une séance annoncée à zéro avant sa publication', () => {
    expect(publishedDays(days, [fund('2026-12-11')]).at(-1)?.date).toBe('2026-12-11');
    expect(publishedDays(days, []).at(-1)?.date).toBe('2026-12-11');
  });

  it('garde un vrai zéro et un flux réel du jour', () => {
    expect(publishedDays(days, [fund('2026-12-14')])).toHaveLength(3);
    const real = [...days.slice(0, 2), { date: '2026-12-14', flow: 12 }];
    expect(publishedDays(real, [fund('2026-12-11')])).toHaveLength(3);
    expect(publishedDays([{ date: '2026-12-11', flow: 0 }], [])).toEqual([]);
  });

  it('additionne et compte les séances manquantes, hors week-ends et jours fériés', () => {
    expect(sumFlows(days)).toBe(-237);
    expect(missingSessions(days)).toBe(0);
    // Thanksgiving, le 26/11/2026, n'est pas une séance.
    expect(
      missingSessions([
        { date: '2026-11-25', flow: 1 },
        { date: '2026-11-27', flow: 1 },
      ]),
    ).toBe(0);
    expect(
      missingSessions([
        { date: '2026-12-07', flow: 1 },
        { date: '2026-12-10', flow: 1 },
      ]),
    ).toBe(2);
  });

  it('compte les séances terminées depuis la dernière publication', () => {
    expect(sessionsSince('2026-12-11', now)).toBe(0);
    expect(sessionsSince('2026-12-08', now)).toBe(3);
  });
});
