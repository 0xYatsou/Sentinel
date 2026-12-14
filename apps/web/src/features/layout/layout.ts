/** Disposition des cartes : ordre, colonne, visibilité, taille. Pure et testable. */

export const CARD_IDS = ['nyse', 'event', 'chart', 'derivatives', 'desk', 'markets'] as const;
export type CardId = (typeof CARD_IDS)[number];
/** `wide` : toute la largeur, sous les deux colonnes. */
export const ZONES = ['side', 'main', 'wide'] as const;
export type Zone = (typeof ZONES)[number];

export interface CardLayout {
  id: CardId;
  zone: Zone;
  hidden: boolean;
  /** 1 à 3 : hauteur du graphique, largeur (demi / pleine) des autres cartes principales. */
  size: number;
}

export interface Layout {
  version: 3;
  cards: CardLayout[];
}

export const CARD_TITLES: Record<CardId, string> = {
  nyse: 'Sessions',
  event: 'Prochain événement',
  chart: 'Graphique',
  derivatives: 'Dérivés',
  desk: 'Panneau à onglets',
  markets: 'Marchés',
};

export const MAX_SIZE: Record<CardId, number> = {
  nyse: 1,
  event: 1,
  chart: 3,
  derivatives: 2,
  desk: 2,
  markets: 2,
};

export const DEFAULT_LAYOUT: Layout = {
  version: 3,
  cards: [
    { id: 'nyse', zone: 'side', hidden: false, size: 1 },
    { id: 'event', zone: 'side', hidden: false, size: 1 },
    { id: 'chart', zone: 'main', hidden: false, size: 2 },
    { id: 'derivatives', zone: 'main', hidden: false, size: 2 },
    { id: 'desk', zone: 'wide', hidden: false, size: 2 },
    { id: 'markets', zone: 'wide', hidden: false, size: 2 },
  ],
};

/** Valide une disposition sauvegardée ; complète les cartes ajoutées depuis. */
export function sanitize(raw: unknown): Layout {
  if (!raw || typeof raw !== 'object') return DEFAULT_LAYOUT;
  const { version } = raw as { version?: unknown };
  if (version !== 1 && version !== 2 && version !== 3) return DEFAULT_LAYOUT;
  const cards = Array.isArray((raw as Layout).cards) ? (raw as Layout).cards : [];
  if (version === 1) return migrate(cards);
  const seen = new Set<CardId>();
  const out: CardLayout[] = [];
  for (const c of cards) {
    if (!c || !CARD_IDS.includes(c.id) || seen.has(c.id)) continue;
    seen.add(c.id);
    // Le ratio long/short a rejoint les onglets : les dérivés, seuls sur leur rangée, l'occupent.
    const alone = version === 2 && c.id === 'derivatives';
    out.push({
      id: c.id,
      zone: ZONES.includes(c.zone) ? c.zone : 'main',
      hidden: c.hidden === true,
      size: alone ? MAX_SIZE.derivatives : clamp(Number(c.size) || 1, 1, MAX_SIZE[c.id]),
    });
  }
  for (const d of DEFAULT_LAYOUT.cards) if (!seen.has(d.id)) out.push({ ...d });
  return { version: 3, cards: out };
}

/** Ancienne disposition en deux colonnes : les cartes masquées et les tailles sont reprises. */
function migrate(old: readonly CardLayout[]): Layout {
  return {
    version: 3,
    cards: DEFAULT_LAYOUT.cards.map((d) => {
      const was = old.find((c) => c?.id === d.id);
      if (!was) return d;
      return {
        ...d,
        hidden: was.hidden === true,
        size:
          d.id === 'derivatives' ? d.size : clamp(Number(was.size) || d.size, 1, MAX_SIZE[d.id]),
      };
    }),
  };
}

export function move(layout: Layout, id: CardId, delta: -1 | 1): Layout {
  const cards = layout.cards.slice();
  const i = cards.findIndex((c) => c.id === id);
  const me = cards[i];
  if (!me) return layout;
  // Cherche la carte visible voisine dans la même colonne.
  let j = i + delta;
  while (j >= 0 && j < cards.length && (cards[j]?.zone !== me.zone || cards[j]?.hidden)) j += delta;
  const other = cards[j];
  if (!other) return layout;
  cards[i] = other;
  cards[j] = me;
  return { ...layout, cards };
}

export function update(layout: Layout, id: CardId, patch: Partial<Omit<CardLayout, 'id'>>): Layout {
  return {
    ...layout,
    cards: layout.cards.map((c) =>
      c.id === id ? { ...c, ...patch, size: clamp(patch.size ?? c.size, 1, MAX_SIZE[id]) } : c,
    ),
  };
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, Math.round(n)));
}
