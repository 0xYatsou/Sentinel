import { useCallback, useState } from 'react';
import {
  DEFAULT_LAYOUT,
  move,
  sanitize,
  update,
  type CardId,
  type CardLayout,
  type Layout,
} from './layout.ts';

const KEY = 'sentinel.layout.v1';

function load(): Layout {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitize(JSON.parse(raw)) : DEFAULT_LAYOUT;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

/** Disposition sauvegardée dans le navigateur (synchronisation PC/iPhone prévue à l'étape 7). */
export function useLayout() {
  const [layout, setLayout] = useState<Layout>(load);

  const commit = useCallback((fn: (l: Layout) => Layout) => {
    setLayout((prev) => {
      const next = fn(prev);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Stockage indisponible (navigation privée) : la disposition reste en mémoire.
      }
      return next;
    });
  }, []);

  return {
    layout,
    move: (id: CardId, delta: -1 | 1) => commit((l) => move(l, id, delta)),
    set: (id: CardId, patch: Partial<Omit<CardLayout, 'id'>>) =>
      commit((l) => update(l, id, patch)),
    reset: () => commit(() => DEFAULT_LAYOUT),
  };
}

export type LayoutApi = ReturnType<typeof useLayout>;
