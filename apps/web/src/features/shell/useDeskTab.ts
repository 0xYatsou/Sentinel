import { useCallback, useState } from 'react';

export const DESK_TABS = [
  'liquidations',
  'etf',
  'funding',
  'openInterest',
  'longshort',
  'news',
  'calendar',
  'briefing',
  'alerts',
] as const;
export type DeskTab = (typeof DESK_TABS)[number];
const KEY = 'sentinel.desk.v1';

function load(): DeskTab {
  try {
    const raw = localStorage.getItem(KEY);
    return DESK_TABS.find((t) => t === raw) ?? 'liquidations';
  } catch {
    return 'liquidations';
  }
}

export const tabId = (t: DeskTab) => `desk-tab-${t}`;

/** Amène le panneau à l'écran, sur l'onglet demandé. */
export function revealTab(t: DeskTab) {
  const el = document.getElementById(tabId(t));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el?.focus({ preventScroll: true });
  el?.parentElement?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}

/** Onglet affiché. Un onglet déjà ouvert reste monté : recherche, filtre et traduction sont conservés. */
export function useDeskTab() {
  const [{ tab, opened }, setState] = useState(() => {
    const first = load();
    return { tab: first, opened: [first] as readonly DeskTab[] };
  });
  const choose = useCallback((t: DeskTab) => {
    setState((s) => ({ tab: t, opened: s.opened.includes(t) ? s.opened : [...s.opened, t] }));
    try {
      localStorage.setItem(KEY, t);
    } catch {
      // Stockage indisponible : le choix vaut pour la session.
    }
  }, []);
  return { tab, opened, choose };
}
export type DeskState = ReturnType<typeof useDeskTab>;
