import { useCallback, useState } from 'react';
import { hyperliquid } from '@sentinel/adapters';
import { parseMarketKey } from './marketRef.ts';

const KEY = 'sentinel.favorites.v1';
/** Le bandeau relève ces marchés toutes les dix secondes : liste bornée. */
export const MAX_FAVORITES = 20;

function load(): readonly string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!Array.isArray(raw)) return hyperliquid.HL_PERPS;
    const keys = raw.filter((k): k is string => typeof k === 'string' && !!parseMarketKey(k));
    return [...new Set(keys)].slice(0, MAX_FAVORITES);
  } catch {
    return hyperliquid.HL_PERPS;
  }
}

/** Marchés favoris (clés `marketKey`) : ceux du bandeau, conservés dans le navigateur. */
export function useFavorites() {
  const [favorites, setFavorites] = useState(load);
  const toggle = useCallback((key: string) => {
    setFavorites((list) => {
      const next = list.includes(key)
        ? list.filter((k) => k !== key)
        : [...list, key].slice(0, MAX_FAVORITES);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Stockage indisponible : le choix vaut pour la session.
      }
      return next;
    });
  }, []);
  return { favorites, toggle };
}
export type FavoritesApi = ReturnType<typeof useFavorites>;
