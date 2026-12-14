import { useEffect } from 'react';
import type { AlertStatus } from '@sentinel/adapters/alerts';
import {
  addAlert,
  alertNeeds,
  checkRule,
  completeAlert,
  type AlertDraft,
  type AlertRecord,
  type AlertRule,
  type RuleRuntime,
} from '@sentinel/core';
import { notify, playSound, unlockAudio } from './deliver.ts';
import { AlertFeeds } from './feeds.ts';
import { serverWatches, syncAlerts } from './serverSync.ts';
import {
  arrivalStore,
  historyStore,
  rulesStore,
  runtimeStore,
  serverStore,
  settingsStore,
  statusStore,
} from './store.ts';

const LOCK = 'sentinel.alerts.engine';
/** En arrière-plan, le navigateur espace de lui-même les contrôles à une minute environ. */
export const CHECK_EVERY_MS = 30_000;
const GAP_MS = 5 * 60_000;
const MAX_GAPS = 5;
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Son et notification selon la priorité ; le résultat de chaque envoi est gardé. */
async function deliver(a: AlertRecord): Promise<void> {
  const { soundOn, systemOn, channels, volume } = settingsStore.get();
  const channel = channels[a.priority];
  if (a.muted) return;
  if (a.priority !== 'info') arrivalStore.update(() => ({ id: a.id, at: Date.now() }));
  const body = [
    a.market ?? a.rule,
    ...(a.late ? ['Constatée après une interruption de la surveillance'] : []),
    ...a.lines.map((l) => l.text),
  ].join('\n');
  const [sound, system] = await Promise.all([
    soundOn && channel.sound !== 'none' ? playSound(channel.sound, volume) : null,
    systemOn && channel.system ? notify(`SENTINEL · ${a.title}`, body, a.id) : null,
  ]);
  if (sound === null && system === null) return;
  historyStore.update((h) =>
    h.map((x) =>
      x.id === a.id
        ? {
            ...x,
            sound: sound === null ? null : sound ? 'played' : 'blocked',
            system: system === null ? null : system ? 'sent' : 'failed',
          }
        : x,
    ),
  );
}

async function checkAll(feeds: AlertFeeds, signal: AbortSignal): Promise<void> {
  // Alertes constatées par le service ou un autre appareil : annoncées ici aussi.
  for (const a of await syncAlerts(signal)) await deliver(a);
  if (signal.aborted) return;
  // Une règle suivie par le service ne l'est pas ici : une seule alerte par événement.
  const mine = () =>
    rulesStore.get().filter((r) => r.enabled && !serverWatches(r, serverStore.get(), Date.now()));
  const { asked, failed } = await feeds.refresh(alertNeeds(mine()), signal);
  if (signal.aborted) return;
  const now = Date.now();
  const memory = runtimeStore.get();
  const runtime: Record<string, RuleRuntime> = {};
  const states: AlertStatus['rules'] = {};
  const drafts: { rule: AlertRule; draft: AlertDraft }[] = [];
  // Relues après le relevé : une règle modifiée entre-temps est prise telle qu'elle est.
  for (const rule of mine()) {
    const result = checkRule(rule, feeds, memory[rule.id], now, zone());
    runtime[rule.id] = result.runtime;
    states[rule.id] = {
      revision: rule.revision,
      state: result.state,
      lines: result.results.map((r) => ({
        text: r.lines[0]?.text ?? '',
        blocked: r.state === 'blocked',
      })),
      held: result.runtime.held,
    };
    if (result.alert) drafts.push({ rule, draft: result.alert });
  }

  const records: AlertRecord[] = [];
  for (const { rule, draft } of drafts) {
    const { market } = rule;
    // Dernier échange relevé à l'instant, pour accompagner l'alerte.
    if (market) await feeds.refresh([{ kind: 'price', market }], signal);
    const { pausedUntil, quiet } = settingsStore.get();
    const settings = { pausedUntil, quiet, timeZone: zone() };
    records.push(
      completeAlert(rule, draft, market ? feeds.price(market) : null, settings, Date.now()),
    );
  }
  // Arrêt pendant le relevé du prix : rien n'est mémorisé, le contrôle suivant refera ce travail.
  if (signal.aborted) return;
  const known = new Set(historyStore.get().map((a) => a.id));
  const fresh = records.filter((a) => !known.has(a.id));
  // Historique et mémoire d'abord : un arrêt pendant l'envoi ne produit pas de doublon.
  if (fresh.length > 0) {
    historyStore.update((h) => fresh.reduce(addAlert, h));
    serverStore.update((s) => ({ ...s, outbox: [...s.outbox, ...fresh.map((a) => a.id)] }));
  }
  runtimeStore.update(() => runtime);

  const failing = !navigator.onLine || (asked > 0 && failed === asked);
  statusStore.update((s) => {
    const broken = !failing && s.checkedAt !== null && now - s.checkedAt > GAP_MS;
    return {
      checkedAt: failing ? s.checkedAt : now,
      failing,
      gaps: broken ? [{ from: s.checkedAt ?? now, to: now }, ...s.gaps].slice(0, MAX_GAPS) : s.gaps,
      rules: states,
    };
  });
  for (const a of fresh) await deliver(a);
}

/** Contrôle les règles jusqu'à l'arrêt, sans jamais superposer deux contrôles. */
function watch(signal: AbortSignal): Promise<void> {
  // Page quittée pendant l'attente du verrou : il est rendu aussitôt.
  if (signal.aborted) return Promise.resolve();
  const feeds = new AlertFeeds();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;

  const plan = (delay: number) => {
    clearTimeout(timer);
    if (!signal.aborted) timer = setTimeout(() => void run(), delay);
  };
  const run = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      await checkAll(feeds, signal);
    } catch (err) {
      // Un défaut imprévu ne doit pas arrêter la surveillance.
      console.error('Contrôle des alertes interrompu', err);
    } finally {
      running = false;
      plan(again ? 300 : CHECK_EVERY_MS);
      again = false;
    }
  };
  const soon = () => plan(300);
  const onVisible = () => {
    if (!document.hidden) soon();
  };
  const unsubscribe = [rulesStore.subscribe(soon), settingsStore.subscribe(soon)];
  document.addEventListener('visibilitychange', onVisible);
  addEventListener('online', soon);
  plan(500);

  return new Promise((resolve) => {
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      for (const stop of unsubscribe) stop();
      document.removeEventListener('visibilitychange', onVisible);
      removeEventListener('online', soon);
      resolve();
    });
  });
}

/**
 * Surveillance des règles tant que SENTINEL est ouvert, quelle que soit la page affichée. Avec
 * plusieurs onglets, un seul contrôle et alerte ; un autre prend le relais à sa fermeture.
 */
export function useAlertEngine(): void {
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    if ('locks' in navigator) {
      navigator.locks
        .request(LOCK, { signal }, () => watch(signal))
        .catch(() => {
          // Page fermée avant d'avoir obtenu la surveillance.
        });
    } else void watch(signal);

    // Les navigateurs n'autorisent le son qu'après un geste dans la page.
    const unlock = () => {
      if (settingsStore.get().soundOn) void unlockAudio();
    };
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
    return () => {
      controller.abort();
      removeEventListener('pointerdown', unlock);
      removeEventListener('keydown', unlock);
    };
  }, []);
}
