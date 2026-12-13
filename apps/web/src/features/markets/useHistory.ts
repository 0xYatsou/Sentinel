import { useCallback, useEffect, useState } from 'react';
import { historySchema } from '@sentinel/adapters/markets';
import type { HistoryPoint } from '@sentinel/core';
import { loadDominance } from './dominance.ts';
import type { IndicatorId } from './indicators.ts';

export interface HistoryState {
  status: 'loading' | 'ready' | 'error';
  points: readonly HistoryPoint[];
  /** La source n'a pas répondu : dernière version connue. */
  stale: boolean;
}

const LOADING: HistoryState = { status: 'loading', points: [], stale: false };
const KEEP_MS = 15 * 60_000;
/** Historiques déjà reçus : rouvrir un graphique est immédiat. */
const seen = new Map<IndicatorId, { at: number; state: HistoryState }>();

function known(id: IndicatorId): HistoryState | null {
  if (id === 'dominance') return { status: 'ready', points: loadDominance(), stale: false };
  const entry = seen.get(id);
  return entry && Date.now() - entry.at < KEEP_MS ? entry.state : null;
}

/** À monter avec `key={id}` : un indicateur par instance. */
export function useHistory(id: IndicatorId): HistoryState & { retry: () => void } {
  const [state, setState] = useState<HistoryState>(() => known(id) ?? LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (known(id)) return;
    const controller = new AbortController();
    const load = async () => {
      let next: HistoryState = { status: 'error', points: [], stale: true };
      try {
        const res = await fetch(`/api/markets/history/${id}`, { signal: controller.signal });
        if (res.ok) {
          const { points, stale } = historySchema.parse(await res.json());
          if (points.length > 0) next = { status: 'ready', points, stale };
        }
      } catch {
        // Service injoignable ou réponse invalide : état « error ».
      }
      if (controller.signal.aborted) return;
      if (next.status === 'ready' && !next.stale) seen.set(id, { at: Date.now(), state: next });
      setState(next);
    };
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, attempt]);

  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, retry };
}
