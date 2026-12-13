import { useCallback, useState } from 'react';
import { savedNewsSchema } from '@sentinel/adapters/news';
import type { NewsGroup } from '@sentinel/core';

const KEY = 'sentinel.news.favorites.v1';
const MAX = 200;

function load(): NewsGroup[] {
  try {
    const r = savedNewsSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}

/** Favoris gardés en entier sur l'appareil : ils survivent à leur sortie du fil. */
export function useFavorites() {
  const [favorites, setFavorites] = useState<NewsGroup[]>(load);
  const toggle = useCallback((item: NewsGroup) => {
    setFavorites((prev) => {
      const next = prev.some((f) => f.url === item.url)
        ? prev.filter((f) => f.url !== item.url)
        : [item, ...prev].slice(0, MAX);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Stockage indisponible : le favori vaut pour la session.
      }
      return next;
    });
  }, []);
  return { favorites, toggle };
}
