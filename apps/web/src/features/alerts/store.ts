import {
  alertHistorySchema,
  alertRulesSchema,
  alertRuntimeSchema,
  alertSettingsSchema,
  alertStatusSchema,
  oiSamplesSchema,
  type AlertStatus,
} from '@sentinel/adapters/alerts';
import {
  DEFAULT_ALERT_SETTINGS,
  defaultAlertRules,
  type AlertRecord,
  type AlertRule,
  type AlertSettings,
  type OpenInterestSample,
  type RuleRuntime,
} from '@sentinel/core';
import { persisted } from './persisted.ts';

/** Règles, réglages et historique des alertes : gardés dans ce navigateur seulement. */
export const rulesStore = persisted<AlertRule[]>(
  'sentinel.alerts.rules.v1',
  alertRulesSchema,
  defaultAlertRules,
);
export const settingsStore = persisted<AlertSettings>(
  'sentinel.alerts.settings.v1',
  alertSettingsSchema,
  () => DEFAULT_ALERT_SETTINGS,
);
export const historyStore = persisted<readonly AlertRecord[]>(
  'sentinel.alerts.history.v1',
  alertHistorySchema,
  () => [],
);
export const runtimeStore = persisted<Record<string, RuleRuntime>>(
  'sentinel.alerts.runtime.v1',
  alertRuntimeSchema,
  () => ({}),
);
export const statusStore = persisted<AlertStatus>(
  'sentinel.alerts.status.v1',
  alertStatusSchema,
  () => ({ checkedAt: null, failing: false, gaps: [], rules: {} }),
);
export const oiStore = persisted<Record<string, OpenInterestSample[]>>(
  'sentinel.alerts.oi.v1',
  oiSamplesSchema,
  () => ({}),
);

export const markAllRead = () =>
  historyStore.update((h) =>
    h.some((a) => !a.read) ? h.map((a) => (a.read ? a : { ...a, read: true })) : h,
  );
