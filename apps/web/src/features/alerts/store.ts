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
import {
  arrivalSchema,
  serverStateSchema,
  type Arrival,
  type ServerState,
} from '@sentinel/adapters/sync';
import { persisted } from './persisted.ts';

/** Règles, réglages et historique des alertes : gardés dans ce navigateur et partagés par le service. */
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

/**
 * Dernier échange avec le service : versions communes, et ce qui doit encore lui être transmis.
 * L'historique d'avant la première synchronisation est transmis en entier.
 */
export const serverStore = persisted<ServerState>(
  'sentinel.alerts.server.v1',
  serverStateSchema,
  () => ({
    revisions: { rules: 0, settings: 0, alerts: 0 },
    rules: defaultAlertRules(),
    settings: null,
    outbox: historyStore.get().map((a) => a.id),
    readUntil: null,
    clearUntil: null,
    contactAt: null,
    watch: { checkedAt: null, failing: false, gaps: [], rules: {} },
  }),
);

/** Dernière alerte reçue par cet appareil : une alerte du service arrive après son heure. */
export const arrivalStore = persisted<Arrival | null>(
  'sentinel.alerts.arrival.v1',
  arrivalSchema,
  () => null,
);

export const markAllRead = () => {
  if (!historyStore.get().some((a) => !a.read)) return;
  historyStore.update((h) => h.map((a) => (a.read ? a : { ...a, read: true })));
  serverStore.update((s) => ({ ...s, readUntil: Date.now() }));
};

export const clearHistory = () => {
  historyStore.update(() => []);
  serverStore.update((s) => ({ ...s, outbox: [], clearUntil: Date.now() }));
};
