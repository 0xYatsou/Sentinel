import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  overlayEmas,
  sanitizeSettings,
  settingsWarning,
} from './indicatorSettings.ts';

describe('réglages des indicateurs', () => {
  it('reprend les valeurs d’origine pour tout réglage absent, faux ou hors bornes', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    const s = sanitizeSettings({
      rsi: { period: 21, high: 120, low: 'x' },
      ema200: { period: 2.5 },
      fiveMin: { higherMs: 7, volume: false, volumeFactor: 1.5 },
      inconnu: { a: 1 },
    });
    expect(s.rsi).toEqual({ period: 21, high: 70, low: 30 });
    expect(s.ema200.period).toBe(200);
    expect(s.fiveMin).toMatchObject({ higherMs: 15 * 60_000, volume: false, volumeFactor: 1.5 });
    expect(s).not.toHaveProperty('inconnu');
  });

  it('une courbe par période, sans l’EMA 9/26 déjà tracée', () => {
    const on = { ema50: true, ema200: true, signalPro: true, fiveMin: true };
    const emas = overlayEmas(on, DEFAULT_SETTINGS);
    expect(emas.map((e) => e.period)).toEqual([21, 50, 200]);
    expect(new Set(emas.map((e) => e.color)).size).toBe(3);
    const custom = sanitizeSettings({ signalPro: { fast: 12, trend: 150 } });
    const both = overlayEmas({ ...on, fiveMin: false }, custom);
    expect(both.map((e) => e.period)).toEqual([12, 21, 50, 150, 200]);
    expect(new Set(both.map((e) => e.color)).size).toBe(5);
  });

  it('prévient quand l’unité supérieure demande plus que l’historique chargé', () => {
    expect(settingsWarning('fiveMin', DEFAULT_SETTINGS)).toBeNull();
    const long = sanitizeSettings({ fiveMin: { higherMs: 3_600_000, higherLength: 50 } });
    expect(settingsWarning('fiveMin', long)).toMatch(/2412 bougies/);
  });
});
