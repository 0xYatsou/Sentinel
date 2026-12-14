import { useEffect, useState } from 'react';
import { hyperliquid } from '@sentinel/adapters';

/** Cinq lectures par relevé : assez rare pour rester loin de la limite d'Hyperliquid. */
const REFRESH_MS = 20_000;

interface ListState extends hyperliquid.HlMarketList {
  at: number;
}

/** Conservée entre deux ouvertures : la fenêtre s'affiche aussitôt, puis se met à jour. */
let last: ListState | null = null;

/** Tous les marchés d'Hyperliquid, relevés tant que la fenêtre est ouverte. */
export function useMarketList(active: boolean) {
  const [state, setState] = useState<{ list: ListState | null; error: string | null }>({
    list: last,
    error: null,
  });
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const load = async () => {
      if (document.hidden) return;
      try {
        const list = await hyperliquid.fetchMarketList({ signal: controller.signal });
        if (controller.signal.aborted) return;
        last = { ...list, at: Date.now() };
        setState({ list: last, error: null });
      } catch (err) {
        if (controller.signal.aborted) return;
        const error = err instanceof Error ? err.message : 'Erreur inconnue';
        setState((s) => ({ ...s, error }));
      }
    };
    void load();
    const id = setInterval(() => void load(), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [active]);
  return state;
}
