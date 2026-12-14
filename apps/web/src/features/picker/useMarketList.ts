import { useEffect, useState } from 'react';
import { fetchMarkets, type MarketList } from '@sentinel/adapters';
import type { ExchangeId, MarketKind } from '@sentinel/core';

/** Jusqu'à cinq lectures par relevé : assez rare pour rester loin des limites publiques. */
const REFRESH_MS = 20_000;

interface ListState extends MarketList {
  at: number;
}

/** Conservées entre deux ouvertures : la fenêtre s'affiche aussitôt, puis se met à jour. */
const lists = new Map<string, ListState>();

/** Marchés d'une plateforme, relevés tant que la fenêtre est ouverte. */
export function useMarketList(exchange: ExchangeId, kind: MarketKind, active: boolean) {
  const key = `${exchange}:${kind}`;
  const [state, setState] = useState<{ key: string; list: ListState | null; error: string | null }>(
    { key, list: lists.get(key) ?? null, error: null },
  );
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      if (document.hidden) return;
      try {
        const list = { ...(await fetchMarkets(exchange, kind, { signal })), at: Date.now() };
        if (signal.aborted) return;
        lists.set(key, list);
        setState({ key, list, error: null });
      } catch (err) {
        if (signal.aborted) return;
        const error = err instanceof Error ? err.message : 'Erreur inconnue';
        setState({ key, list: lists.get(key) ?? null, error });
      }
    };
    void load();
    const id = setInterval(() => void load(), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [exchange, kind, key, active]);
  // Au changement de plateforme, jamais les prix de la précédente.
  return state.key === key ? state : { key, list: lists.get(key) ?? null, error: null };
}
