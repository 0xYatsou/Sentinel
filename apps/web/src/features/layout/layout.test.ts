import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, move, sanitize, update } from './layout.ts';

describe('disposition des cartes', () => {
  it('revient à la disposition par défaut si la sauvegarde est invalide', () => {
    expect(sanitize(null)).toEqual(DEFAULT_LAYOUT);
    expect(sanitize({ version: 9 })).toEqual(DEFAULT_LAYOUT);
  });

  it('ignore les cartes inconnues et ajoute les cartes manquantes', () => {
    const l = sanitize({
      version: 1,
      cards: [{ id: 'chart', zone: 'main', size: 9 }, { id: 'pirate' }],
    });
    expect(l.cards[0]).toEqual({ id: 'chart', zone: 'main', hidden: false, size: 3 });
    expect(l.cards.map((c) => c.id).sort()).toEqual([
      'briefing',
      'chart',
      'derivatives',
      'event',
      'longshort',
      'markets',
      'news',
      'nyse',
      'scanner',
    ]);
  });

  it('déplace une carte dans sa colonne en sautant les cartes masquées', () => {
    const hidden = update(DEFAULT_LAYOUT, 'derivatives', { hidden: true });
    const l = move(hidden, 'longshort', -1);
    const main = l.cards.filter((c) => c.zone === 'main').map((c) => c.id);
    expect(main).toEqual([
      'chart',
      'briefing',
      'scanner',
      'markets',
      'longshort',
      'derivatives',
      'news',
    ]);
  });

  it('ne déplace pas au-delà des bords', () => {
    expect(move(DEFAULT_LAYOUT, 'nyse', -1)).toBe(DEFAULT_LAYOUT);
  });

  it('borne la taille', () => {
    expect(update(DEFAULT_LAYOUT, 'nyse', { size: 3 }).cards[0]?.size).toBe(1);
  });
});
