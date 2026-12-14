import { useSyncExternalStore } from 'react';

interface Schema<T> {
  safeParse: (raw: unknown) => { success: true; data: T } | { success: false };
}

export interface Persisted<T> {
  get: () => T;
  update: (change: (value: T) => T) => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Valeur gardée sur l'appareil et partagée entre les onglets. Chaque modification relit d'abord le
 * stockage : celle d'un autre onglet n'est pas écrasée.
 */
export function persisted<T>(key: string, schema: Schema<T>, fallback: () => T): Persisted<T> {
  const listeners = new Set<() => void>();
  let raw: string | null | undefined;
  let value = fallback();

  const refresh = () => {
    let stored: string | null;
    try {
      stored = localStorage.getItem(key);
    } catch {
      return; // Stockage indisponible : la valeur vit le temps de la session.
    }
    if (stored === raw) return;
    raw = stored;
    try {
      const r = schema.safeParse(JSON.parse(stored ?? 'null'));
      value = r.success ? r.data : fallback();
    } catch {
      value = fallback();
    }
  };
  const notify = () => {
    for (const listener of listeners) listener();
  };

  refresh();
  // Écouté en permanence : la surveillance lit les réglages changés dans un autre onglet.
  addEventListener('storage', (e) => {
    if (e.key !== key && e.key !== null) return;
    refresh();
    notify();
  });

  return {
    get: () => value,
    update(change) {
      refresh();
      const next = change(value);
      if (next === value) return;
      value = next;
      const text = JSON.stringify(next);
      try {
        localStorage.setItem(key, text);
        raw = text;
      } catch {
        // Stockage plein ou indisponible : la valeur vaut pour la session.
      }
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const usePersisted = <T>(store: Persisted<T>): T =>
  useSyncExternalStore(store.subscribe, store.get);
