import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, move, sanitize, update } from './layout.ts';

describe('disposition des cartes', () => {
  it('revient à la disposition par défaut si la sauvegarde est invalide', () => {
    expect(sanitize(null)).toEqual(DEFAULT_LAYOUT);
    expect(sanitize({ version: 9 })).toEqual(DEFAULT_LAYOUT);
  });

  it('ignore les cartes inconnues et ajoute les cartes manquantes', () => {
    const l = sanitize({
      version: 3,
      cards: [{ id: 'chart', zone: 'main', size: 9 }, { id: 'pirate' }],
    });
    expect(l.cards[0]).toEqual({ id: 'chart', zone: 'main', hidden: false, size: 3 });
    expect(l.cards.map((c) => c.id).sort()).toEqual([
      'chart',
      'derivatives',
      'desk',
      'event',
      'markets',
      'nyse',
    ]);
  });

  it('déplace une carte dans sa colonne en sautant les cartes masquées', () => {
    const three = update(DEFAULT_LAYOUT, 'markets', { zone: 'main' });
    const hidden = update(three, 'derivatives', { hidden: true });
    const l = move(hidden, 'markets', -1);
    const main = l.cards.filter((c) => c.zone === 'main').map((c) => c.id);
    expect(main).toEqual(['markets', 'derivatives', 'chart']);
  });

  it('reprend d’une ancienne disposition les cartes masquées et les tailles', () => {
    const l = sanitize({
      version: 1,
      cards: [
        { id: 'news', zone: 'main', hidden: false, size: 2 },
        { id: 'derivatives', zone: 'side', hidden: true, size: 1 },
        { id: 'chart', zone: 'main', hidden: false, size: 3 },
      ],
    });
    expect(l.cards.map((c) => c.id)).toEqual(DEFAULT_LAYOUT.cards.map((c) => c.id));
    expect(l.cards.find((c) => c.id === 'derivatives')).toMatchObject({
      zone: 'main',
      hidden: true,
      size: 2,
    });
    expect(l.cards.find((c) => c.id === 'chart')?.size).toBe(3);
  });

  it('retire le ratio long/short, passé dans les onglets, et garde le reste', () => {
    const l = sanitize({
      version: 2,
      cards: [
        { id: 'chart', zone: 'main', hidden: false, size: 3 },
        { id: 'longshort', zone: 'main', hidden: false, size: 1 },
        { id: 'derivatives', zone: 'main', hidden: false, size: 1 },
        { id: 'event', zone: 'side', hidden: true, size: 1 },
      ],
    });
    expect(l.cards.slice(0, 3)).toEqual([
      { id: 'chart', zone: 'main', hidden: false, size: 3 },
      { id: 'derivatives', zone: 'main', hidden: false, size: 2 },
      { id: 'event', zone: 'side', hidden: true, size: 1 },
    ]);
    // Un choix fait ensuite est respecté.
    expect(sanitize(update(l, 'derivatives', { size: 1 })).cards[1]?.size).toBe(1);
  });

  it('ne déplace pas au-delà des bords', () => {
    expect(move(DEFAULT_LAYOUT, 'nyse', -1)).toBe(DEFAULT_LAYOUT);
  });

  it('borne la taille', () => {
    expect(update(DEFAULT_LAYOUT, 'nyse', { size: 3 }).cards[0]?.size).toBe(1);
  });
});
