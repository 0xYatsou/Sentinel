import { alertRulesSchema } from '@sentinel/adapters/alerts';
import {
  SYNC_MAX_ALERTS,
  sharedSettingsSchema,
  syncResponseSchema,
  type ServerState,
  type SyncRequest,
  type SyncResponse,
} from '@sentinel/adapters/sync';
import {
  MAX_RULES,
  mergeRules,
  serverWatchProblem,
  type AlertRecord,
  type AlertRule,
  type SharedAlertSettings,
} from '@sentinel/core';
import { historyStore, rulesStore, serverStore, settingsStore } from './store.ts';

const TIMEOUT_MS = 8_000;
/** Au-delà, le service est tenu pour arrêté et le navigateur reprend ses règles. */
const CONTACT_MS = 150_000;
const WATCH_MS = 4 * 60_000;
/** Une alerte plus ancienne va dans l'historique sans son ni notification. */
const ANNOUNCE_MS = 10 * 60_000;
const MAX_HISTORY = 200;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Même ordre de champs des deux côtés d'une comparaison. */
const tidyRules = (rules: readonly AlertRule[]) => alertRulesSchema.parse(rules);

function sharedSettings(timeZone: string): SharedAlertSettings {
  const { channels, pausedUntil, quiet } = settingsStore.get();
  return sharedSettingsSchema.parse({ channels, pausedUntil, quiet, timeZone });
}

/** Vrai si le service contrôle en ce moment la dernière version de cette règle. */
export function serverWatches(rule: AlertRule, s: ServerState, now: number): boolean {
  const { contactAt, watch } = s;
  return (
    serverWatchProblem(rule) === null &&
    contactAt !== null &&
    now - contactAt < CONTACT_MS &&
    !watch.failing &&
    watch.checkedAt !== null &&
    now - watch.checkedAt < WATCH_MS &&
    watch.rules[rule.id]?.revision === rule.revision
  );
}

/**
 * Transmet les changements faits ici, applique ceux faits ailleurs et rend les alertes encore
 * inconnues de cet appareil, à annoncer. Sans réponse, tout continue dans le navigateur.
 */
export async function syncAlerts(signal: AbortSignal): Promise<AlertRecord[]> {
  const s = serverStore.get();
  const { revisions: known } = s;
  const rules = tidyRules(rulesStore.get());
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Le fuseau ne change qu'avec un réglage : deux appareils éloignés ne se le disputent pas.
  const unchanged = s.settings && same(sharedSettings(s.settings.timeZone), s.settings);
  const settings = unchanged ? undefined : sharedSettings(here);
  const sent = s.outbox.slice(0, SYNC_MAX_ALERTS);
  const request: SyncRequest = {
    known,
    ...(known.rules === 0 || !same(rules, s.rules) ? { rules } : {}),
    ...(settings ? { settings } : {}),
    alerts: historyStore.get().filter((a) => sent.includes(a.id)),
    readUntil: s.readUntil,
    clearUntil: s.clearUntil,
  };
  let r: SyncResponse;
  try {
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (!res.ok) return [];
    r = syncResponseSchema.parse(await res.json());
  } catch {
    // Service arrêté ou réponse illisible : `contactAt` vieillit et le navigateur prend le relais.
    return [];
  }
  if (signal.aborted) return [];

  const { revisions } = r;
  if (
    revisions.rules < known.rules ||
    revisions.settings < known.settings ||
    revisions.alerts < known.alerts
  ) {
    // Base remise à zéro : cet appareil lui rend ce qu'il a, au prochain échange.
    serverStore.update((v) => ({
      ...v,
      revisions: { rules: 0, settings: 0, alerts: 0 },
      settings: null,
      outbox: historyStore.get().map((a) => a.id),
    }));
    return [];
  }

  if (r.rules) {
    const remote = r.rules;
    const merged = mergeRules(s.rules, tidyRules(rulesStore.get()), remote).slice(0, MAX_RULES);
    if (!same(merged, tidyRules(rulesStore.get()))) rulesStore.update(() => merged);
  }
  if (r.settings && (unchanged || s.settings === null)) {
    const { channels, pausedUntil, quiet } = r.settings;
    settingsStore.update((v) => ({ ...v, channels, pausedUntil, quiet }));
  }
  const fresh = r.alerts ? mergeHistory(r.alerts, sent) : [];
  serverStore.update((v) => ({
    revisions,
    rules: r.rules ?? (request.rules && revisions.rules === known.rules + 1 ? rules : v.rules),
    settings: r.settings ?? settings ?? v.settings,
    outbox: v.outbox.filter((id) => !sent.includes(id)),
    readUntil: v.readUntil === s.readUntil ? null : v.readUntil,
    clearUntil: v.clearUntil === s.clearUntil ? null : v.clearUntil,
    contactAt: Date.now(),
    watch: r.watch,
  }));
  return fresh;
}

/** L'historique du service fait foi ; s'y ajoutent les alertes d'ici pas encore transmises. */
function mergeHistory(remote: readonly AlertRecord[], sent: readonly string[]): AlertRecord[] {
  const { outbox, clearUntil } = serverStore.get();
  const waiting = new Set(outbox.filter((id) => !sent.includes(id)));
  const local = new Map(historyStore.get().map((a) => [a.id, a]));
  const ids = new Set(remote.map((a) => a.id));
  const visible = remote.filter((a) => clearUntil === null || a.at > clearUntil);
  const merged = [
    ...visible.map((a) => {
      const mine = local.get(a.id);
      return mine ? { ...a, read: a.read || mine.read, sound: mine.sound, system: mine.system } : a;
    }),
    ...[...local.values()].filter((a) => waiting.has(a.id) && !ids.has(a.id)),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_HISTORY);
  historyStore.update(() => merged);
  const now = Date.now();
  return visible.filter((a) => !a.read && !local.has(a.id) && now - a.at < ANNOUNCE_MS);
}
