import { describe, expect, it } from 'vitest';
import {
  formatCountdown,
  formatDuration,
  formatPrice,
  formatPriceDelta,
  formatRate,
} from './format.ts';

describe('formats', () => {
  it('affiche un petit taux non nul avec assez de précision', () => {
    expect(formatRate(-0.00000037)).toMatch(/-0,0000(37|4)\s%/);
    expect(formatRate(0.0000125)).toMatch(/\+0,0013\s%/);
    expect(formatRate(0)).toMatch(/^0,0000\s%/);
  });

  it('garde pour un écart la précision du prix de référence', () => {
    expect(formatPriceDelta(-711.288, 46_000)).toBe('-711,3');
    expect(formatPriceDelta(0.5, 150)).toBe('+0,500');
  });

  it('garde des chiffres significatifs pour un très petit prix', () => {
    expect(formatPrice(0.000097)).toBe('0,00009700');
    expect(formatPrice(0.004321)).toBe('0,004321');
    expect(formatPrice(0)).toBe('0,00000');
  });

  it('formate un compte à rebours', () => {
    expect(formatCountdown(3_723_000)).toBe('01:02:03');
    expect(formatCountdown(90_000_000)).toBe('1 j 01:00:00');
  });
});

describe('durées', () => {
  it('affiche deux unités au plus', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(45 * 60_000)).toBe('45 min');
    expect(formatDuration(195 * 60_000)).toBe('3 h 15 min');
    expect(formatDuration(48 * 3_600_000)).toBe('2 j');
    expect(formatDuration(52 * 3_600_000 + 60_000)).toBe('2 j 4 h');
  });
});
