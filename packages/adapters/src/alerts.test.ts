import { describe, expect, it } from 'vitest';
import { DEFAULT_ALERT_SETTINGS, defaultAlertRules } from '@sentinel/core';
import { alertHistorySchema, alertRulesSchema, alertSettingsSchema } from './alerts.ts';

const stored = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe('alertes relues depuis l’appareil', () => {
  it('accepte les règles et réglages de départ sans les modifier', () => {
    expect(alertRulesSchema.parse(stored(defaultAlertRules()))).toEqual(defaultAlertRules());
    expect(alertSettingsSchema.parse(stored(DEFAULT_ALERT_SETTINGS))).toEqual(
      DEFAULT_ALERT_SETTINGS,
    );
  });

  it('refuse une condition inconnue, un seuil absent ou une heure impossible', () => {
    const [rule] = defaultAlertRules();
    const withCondition = (c: unknown) =>
      alertRulesSchema.safeParse([{ ...rule, conditions: [c] }]);
    expect(withCondition({ type: 'ordre', value: 1 }).success).toBe(false);
    expect(withCondition({ type: 'price', side: 'above', value: null }).success).toBe(false);
    const quiet = { ...DEFAULT_ALERT_SETTINGS.quiet, from: '25:00' };
    expect(alertSettingsSchema.safeParse({ ...DEFAULT_ALERT_SETTINGS, quiet }).success).toBe(false);
  });

  it('refuse un lien qui n’est pas en https', () => {
    const record = {
      id: 'a',
      title: 'Titre',
      lines: [{ text: 'x', url: 'javascript:alert(1)' }],
      late: false,
      ruleId: 'r',
      rule: 'Règle',
      priority: 'info',
      at: 0,
      market: null,
      muted: null,
      read: false,
      sound: null,
      system: null,
    };
    expect(alertHistorySchema.safeParse([record]).success).toBe(false);
    const safe = [{ ...record, lines: [{ text: 'x', url: 'https://www.bls.gov/' }] }];
    expect(alertHistorySchema.safeParse(safe).success).toBe(true);
  });
});
