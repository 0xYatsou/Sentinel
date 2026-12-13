import { describe, expect, it } from 'vitest';
import { categorize, filterNews, groupNews, type NewsItem } from './news.ts';

const T = Date.parse('2026-12-11T16:00:00Z');
const item = (patch: Partial<NewsItem>): NewsItem => ({
  url: 'https://exemple.test/1',
  title: 'Titre',
  lang: 'en',
  time: T,
  source: 'SEC',
  categories: ['regulation'],
  ...patch,
});

describe('classement des actualités', () => {
  it('ajoute les catégories reconnues à celles de la source', () => {
    expect(categorize('SEC Proposes Requirements for Crypto Assets', ['regulation'])).toEqual([
      'regulation',
      'crypto',
    ]);
    expect(categorize('EIA sees global oil stocks increasing', ['energy'])).toEqual(['energy']);
    expect(
      categorize('Soudan : le Conseil de sécurité reconduit les sanctions', ['government']),
    ).toEqual(['government', 'geopolitics']);
  });

  it('ne reconnaît que des mots entiers', () => {
    expect(categorize('Boiler whether method toiling', [])).toEqual([]);
  });

  it('ne prend pas une sanction financière pour un conflit', () => {
    expect(categorize('SEC sanctions broker', ['regulation'])).toEqual(['regulation']);
  });
});

describe('regroupement', () => {
  const joint = 'Agencies issue final rules to modernize the regulatory capital framework';

  it('réunit un communiqué commun à deux sources et garde les deux liens', () => {
    const groups = groupNews([
      item({ url: 'https://a.test/', source: 'SEC', title: joint, time: T - 1000 }),
      item({ url: 'https://b.test/', source: 'Fed', title: `${joint} today` }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      source: 'Fed',
      also: [{ source: 'SEC', url: 'https://a.test/' }],
    });
  });

  it('sépare deux annonces proches d’une même source', () => {
    const groups = groupNews([
      item({ url: 'https://a.test/', title: 'Bitget suspending CC CANTON Network withdrawals' }),
      item({ url: 'https://b.test/', title: 'Bitget resuming CC CANTON Network withdrawals' }),
    ]);
    expect(groups).toHaveLength(2);
  });

  it('sépare deux titres identiques éloignés dans le temps et ignore une adresse répétée', () => {
    const old = item({ url: 'https://b.test/', source: 'Fed', title: joint, time: T - 5e8 });
    const recent = item({ url: 'https://a.test/', title: joint });
    expect(groupNews([old, recent, recent]).map((g) => g.url)).toEqual([
      'https://a.test/',
      'https://b.test/',
    ]);
  });
});

describe('filtre', () => {
  const items = [
    item({ url: '1', title: 'Détroit d’Ormuz : alerte', source: 'ONU', categories: ['energy'] }),
    item({ url: '2', title: 'Final rule', categories: ['regulation'] }),
  ];
  it('cherche sans accents, tous les mots, titre et source', () => {
    expect(filterNews(items, 'all', 'detroit onu')).toHaveLength(1);
    expect(filterNews(items, 'all', 'detroit sec')).toHaveLength(0);
    expect(filterNews(items, 'regulation', '')).toHaveLength(1);
  });
  it('« institutions » masque les avis des exchanges', () => {
    const notice = item({ url: '3', title: 'Withdrawals', categories: ['exchanges', 'incident'] });
    expect(filterNews([...items, notice], 'institutions', '')).toHaveLength(2);
    expect(filterNews([...items, notice], 'all', '')).toHaveLength(3);
    expect(filterNews([...items, notice], 'incident', '')).toEqual([notice]);
  });
  it('cherche aussi dans le titre traduit', () => {
    const extra = (i: NewsItem) => (i.url === '2' ? 'Règle finale' : '');
    expect(filterNews(items, 'all', 'regle', extra)).toHaveLength(1);
  });
});
