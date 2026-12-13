import { useEffect, useState } from 'react';
import {
  sanitizeDrawings,
  type Drawing,
  type DrawingKind,
  type DrawingStore,
} from '@sentinel/core';

export const DRAWING_TOOLS: readonly DrawingKind[] = [
  'trend',
  'hline',
  'rect',
  'fib',
  'measure',
  'risk',
];

export const DRAWING_LABEL: Record<DrawingKind, string> = {
  trend: 'Ligne',
  hline: 'Horizontale',
  rect: 'Rectangle',
  fib: 'Fibonacci',
  measure: 'Mesure',
  risk: 'Risque/rendement',
};

export const DRAWING_HINT: Record<DrawingKind, string> = {
  trend: 'Placez les deux extrémités de la ligne',
  hline: 'Placez la ligne au prix voulu',
  rect: 'Placez deux coins opposés du rectangle',
  fib: 'Placez le début (1) puis la fin (0) du mouvement',
  measure: 'Placez le départ puis l’arrivée',
  risk: 'Placez l’entrée puis le stop, l’objectif est réglable ensuite',
};

export const isDrawingKind = (v: unknown): v is DrawingKind =>
  (DRAWING_TOOLS as readonly unknown[]).includes(v);

const KEY = 'sentinel.drawings.v1';
const NONE: readonly Drawing[] = [];

/** null si le stockage est indisponible ou illisible. */
function read(): DrawingStore | null {
  try {
    return sanitizeDrawings(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return null;
  }
}

/** Dessins du marché affiché, mémorisés dans le navigateur et communs à tous les intervalles. */
export function useDrawings(marketKey: string) {
  const [store, setStore] = useState<DrawingStore>(() => read() ?? {});
  const [tool, setTool] = useState<DrawingKind | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const list = store[marketKey] ?? NONE;

  // Un autre onglet a modifié les dessins.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY || e.key === null) setStore(read() ?? {});
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const change = (fn: (l: readonly Drawing[]) => readonly Drawing[]) => {
    // Repart du stockage pour ne pas écraser les dessins ajoutés dans un autre onglet.
    const base = read() ?? store;
    const next = { ...base, [marketKey]: fn(base[marketKey] ?? NONE) };
    setStore(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Stockage indisponible : les dessins restent en mémoire.
    }
  };

  return {
    list,
    tool,
    setTool,
    selected: list.some((d) => d.id === selected) ? selected : null,
    select: setSelected,
    /** Sélectionne le dessin suivant, dans l'ordre de création. */
    selectNext: () =>
      setSelected((id) => list[(list.findIndex((d) => d.id === id) + 1) % list.length]?.id ?? null),
    /** Ajoute le dessin, ou remplace celui qui porte le même identifiant. */
    save: (d: Drawing) =>
      change((l) =>
        l.some((o) => o.id === d.id) ? l.map((o) => (o.id === d.id ? d : o)) : [...l, d],
      ),
    remove: (id: string) => change((l) => l.filter((d) => d.id !== id)),
    clear: () => change(() => NONE),
  };
}

export type DrawingsApi = ReturnType<typeof useDrawings>;
