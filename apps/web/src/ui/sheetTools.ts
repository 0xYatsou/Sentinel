import { useEffect, useState } from 'react';

/** Durée d'ouverture de la fenêtre (`.sheet` dans index.css). */
const OPENING_MS = 280;

/** Point de l'écran d'où part l'agrandissement : centre de l'élément cliqué. */
export interface Origin {
  x: number;
  y: number;
}

export function originOf(el: HTMLElement): Origin {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Créer un graphique occupe le navigateur : vrai après l'ouverture, qui reste ainsi fluide. */
export function useSettled(): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), OPENING_MS);
    return () => clearTimeout(timer);
  }, []);
  return settled;
}
