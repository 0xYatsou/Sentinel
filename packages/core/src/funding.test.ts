import { describe, expect, it } from 'vitest';
import { fundingView, nextFundingTime } from './funding.ts';

describe('funding', () => {
  it('convertit un taux horaire en équivalent 8 h et annualisé', () => {
    const f = fundingView(0.0000125, 1);
    expect(f.equivalent8h).toBeCloseTo(0.0001, 12);
    expect(f.annualized).toBeCloseTo(0.1095, 10);
  });

  it('un taux 8 h reste identique en équivalent 8 h', () => {
    expect(fundingView(0.0001, 8).equivalent8h).toBeCloseTo(0.0001, 12);
  });

  it('prochain paiement horaire à la prochaine heure pleine UTC', () => {
    expect(nextFundingTime(Date.parse('2026-12-13T14:10:00Z'), 1)).toBe(
      Date.parse('2026-12-13T15:00:00Z'),
    );
    expect(nextFundingTime(Date.parse('2026-12-13T14:10:00Z'), 8)).toBe(
      Date.parse('2026-12-13T16:00:00Z'),
    );
  });
});
