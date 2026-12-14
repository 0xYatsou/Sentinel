import { useCallback, useState } from 'react';
import { hyperliquid } from '@sentinel/adapters';

const KEY = 'sentinel.favorites.v1';
/** Le bandeau relève ces marchés toutes les dix secondes : liste bornée. */
export const MAX_FAVORITES = 20;

function load(): readonly string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!Array.isArray(raw)) return hyperliquid.HL_PERPS;
    const coins = raw.filter((c): c is string => typeof c === 'string' && hyperliquid.isHlCoin(c));
    return [...new Set(coins)].slice(0, MAX_FAVORITES);
  } catch {
    return hyperliquid.HL_PERPS;
  }
}

/** Marchés favoris : ceux du bandeau de cotations, conservés dans le navigateur. */
export function useFavorites() {
  const [favorites, setFavorites] = useState(load);
  const toggle = useCallback((coin: string) => {
    setFavorites((list) => {
      const next = list.includes(coin)
        ? list.filter((c) => c !== coin)
        : [...list, coin].slice(0, MAX_FAVORITES);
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
