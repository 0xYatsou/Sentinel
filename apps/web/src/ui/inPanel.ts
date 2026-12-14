import { createContext } from 'react';

/** Vrai dans un panneau à onglets : l'onglet porte déjà le titre et le cadre de la carte. */
export const InPanel = createContext(false);

/** Vrai si l'onglet est affiché : un onglet masqué ne charge rien et ne dessine pas. */
export const PanelShown = createContext(true);
