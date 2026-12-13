import { describe, expect, it } from 'vitest';
import { formatCountdown, formatRate } from './format.ts';

describe('formats', () => {
  it('affiche un petit taux non nul avec assez de précision', () => {
    expect(formatRate(-0.00000037)).toMatch(/-0,0000(37|4)\s%/);
    expect(formatRate(0.0000125)).toMatch(/\+0,0013\s%/);
    expect(formatRate(0)).toMatch(/^0,0000\s%/);
  });

  it('formate un compte à rebours', () => {
    expect(formatCountdown(3_723_000)).toBe('01:02:03');
    expect(formatCountdown(90_000_000)).toBe('1 j 01:00:00');
  });
});
