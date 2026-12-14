import { describe, expect, it } from 'vitest';
import {
  archiveBriefing,
  buildBriefing,
  dueBriefing,
  lastClosedSession,
  pickNews,
  type BriefingInput,
} from './briefing.ts';
import type { NewsGroup } from './news.ts';
import { sessionFor } from './nyse.ts';

const utc = (s: string) => Date.parse(s);
const none = new Set<string>();
/** Espaces insécables d'Intl ramenées à des espaces simples. */
const flat = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/\u2212/g, '-');

describe('déclenchement', () => {
  it('suit 9 h 30 à New York, heure d’hiver comme d’été', () => {
    expect(dueBriefing(utc('2026-12-14T14:29:59Z'), none)).toBeNull();
    expect(dueBriefing(utc('2026-12-14T14:30:00Z'), none)?.kind).toBe('opening');
    expect(dueBriefing(utc('2027-07-14T13:29:59Z'), none)).toBeNull();
    expect(dueBriefing(utc('2027-07-14T13:30:00Z'), none)?.session.date).toBe('2027-07-14');
  });

  it('distingue ouverture et rattrapage, et s’arrête à la clôture', () => {
    expect(dueBriefing(utc('2026-12-14T14:35:00Z'), none)?.kind).toBe('opening');
    expect(dueBriefing(utc('2026-12-14T14:35:01Z'), none)?.kind).toBe('catchup');
    expect(dueBriefing(utc('2026-12-14T21:00:00Z'), none)).toBeNull();
    // Clôture anticipée du 24 décembre, à 13 h.
    expect(dueBriefing(utc('2026-12-24T17:59:00Z'), none)?.kind).toBe('catchup');
    expect(dueBriefing(utc('2026-12-24T18:00:00Z'), none)).toBeNull();
  });

  it('ignore week-ends, jours fériés et séances déjà traitées', () => {
    expect(dueBriefing(utc('2026-12-13T15:00:00Z'), none)).toBeNull();
    expect(dueBriefing(utc('2026-12-25T15:00:00Z'), none)).toBeNull();
    expect(dueBriefing(utc('2026-12-14T14:30:00Z'), new Set(['2026-12-14']))).toBeNull();
  });

  it('compare à la dernière séance terminée, week-end et férié compris', () => {
    expect(lastClosedSession(utc('2026-12-14T14:30:00Z'))?.date).toBe('2026-12-11');
    expect(lastClosedSession(utc('2026-12-28T14:30:00Z'))?.date).toBe('2026-12-24');
    expect(lastClosedSession(utc('2026-12-14T21:00:00Z'))?.date).toBe('2026-12-14');
  });
});

const NOW = utc('2026-12-15T14:30:05Z');
const base = (patch: Partial<BriefingInput> = {}): BriefingInput => ({
  kind: 'opening',
  now: NOW,
  timeZone: 'Europe/Paris',
  session: sessionFor('2026-12-15'),
  previous: sessionFor('2026-12-14'),
  prices: [
    { coin: 'BTC', price: 50_500, previousClose: 50_000 },
    { coin: 'ETH', price: 1980, previousClose: 2000 },
  ],
  btcAtOpen: 50_400,
  btcDailyOpen: 51_000,
  btcTrend: [
    {
      interval: '1h',
      cell: {
        state: 'bullish',
        asOf: NOW,
        lastCross: { direction: 'bullish', barsAgo: 3, time: 0 },
      },
    },
  ],
  btcFunding: { rate: 0.0000125, intervalHours: 1 },
  btcOpenInterest: 33_000,
  ratio: { exchange: 'Binance', instrument: 'BTCUSDT', ratio: 2, longShare: 2 / 3 },
  gold: { price: 3030, time: NOW - 1000 },
  daily: [
    { id: 'wti', date: '2026-12-14', value: 84.2, change: 0.0075, previousDate: null, trend: [] },
  ],
  events: [
    {
      id: 'a',
      kind: 'ppi',
      time: utc('2026-12-15T13:30:00Z'),
      detail: null,
      impact: 'medium',
      source: 'BLS',
      url: 'https://www.bls.gov/ppi/',
      tentative: false,
    },
    {
      id: 'b',
      kind: 'pce',
      time: utc('2026-12-23T13:30:00Z'),
      detail: null,
      impact: 'high',
      source: 'BEA',
      url: 'https://www.bea.gov/',
      tentative: false,
    },
  ],
  news: [],
  failed: [],
  last: { generatedAt: utc('2026-12-14T14:30:00Z'), marks: { openInterest: 30_000, gold: 3000 } },
  ...patch,
});
const text = (patch?: Partial<BriefingInput>) =>
  flat(
    buildBriefing(base(patch))
      .sections.flatMap((s) => s.lines.map((l) => l.text))
      .join('\n'),
  );

describe('phrases', () => {
  it('décrit l’évolution, le Daily Open, les EMA, le funding et l’OI', () => {
    const t = text();
    expect(t).toContain(
      'BTC cote 50 500 USDC, +1,00 % depuis la clôture de New York (lun. 14 déc.',
    );
    expect(t).toContain('Sur la même période : ETH -1,00 % (1 980 USDC).');
    expect(t).toContain(
      'BTC se situe 0,98 % en dessous de son Daily Open (51 000 USDC, 00:00 UTC).',
    );
    expect(t).toContain('1 h au-dessus, croisement il y a 3 bougies');
    expect(t).toContain('+0,0013 % sur 1 h, soit +0,0100 % en équivalent 8 h : les longs paient');
    expect(t).toContain(
      'Open Interest du BTC : 33 000 BTC, +10,00 % depuis le briefing du lun. 14',
    );
    expect(t).toContain('Binance (BTCUSDT, tous les comptes) : 2,00, soit 66,7 % de comptes longs');
    expect(t).toContain('Or XAU/USD : 3 030,00 USD l’once (prix indicatif), +1,00 %');
    expect(t).toContain('Pétrole WTI : 84,20 USD/baril le lun. 14 déc., +0,75 %');
  });

  it('annonce les événements du jour puis le prochain rendez-vous majeur', () => {
    const t = text();
    expect(t).toContain('14:30 : Prix à la production PPI, déjà publié.');
    expect(t).toContain('Prochain rendez-vous majeur, mer. 23 déc.');
    expect(text({ events: [] })).toContain('Aucune publication américaine suivie');
  });

  it('ne cite le cours d’ouverture que dans un rattrapage', () => {
    expect(text()).not.toContain('À l’ouverture');
    expect(text({ kind: 'catchup' })).toContain('À l’ouverture (15:30), BTC cotait 50 400 USDC');
  });

  it('nomme chaque donnée manquante ou ancienne, sans rien inventer', () => {
    const b = buildBriefing(
      base({
        prices: [
          { coin: 'BTC', price: null, previousClose: 50_000 },
          { coin: 'ETH', price: 2000, previousClose: null },
        ],
        btcDailyOpen: null,
        btcTrend: [{ interval: '4h', cell: null }],
        btcFunding: null,
        btcOpenInterest: null,
        ratio: null,
        gold: null,
        daily: [
          { id: 'wti', date: '2026-12-08', value: 84, change: null, previousDate: null, trend: [] },
        ],
        news: null,
        failed: ['BEA'],
        last: null,
      }),
    );
    expect(b.headline).toBe('Cours du BTC indisponible');
    expect(b.sections.find((s) => s.title === 'Crypto')).toBeUndefined();
    const gaps = flat(b.gaps.join('|'));
    for (const g of [
      'Cours du BTC',
      'Évolution de ETH',
      'Daily Open',
      'EMA 9/26 du BTC en 4 h',
      'Funding',
      'Open Interest',
      'Ratio',
      'Or',
      'Pétrole WTI : valeur du mar. 8 déc.',
      'Pétrole Brent',
      'Actualités',
      'BEA',
    ]) {
      expect(gaps).toContain(g);
    }
    expect(JSON.stringify(b)).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('utilise la date de séance comme clé, sauf à la demande', () => {
    expect(buildBriefing(base()).id).toBe('2026-12-15');
    expect(buildBriefing(base({ kind: 'manual' })).id).toBe(`manual:${NOW}`);
  });
});

describe('publications retenues', () => {
  const item = (url: string, patch: Partial<NewsGroup> = {}): NewsGroup => ({
    url,
    title: url,
    lang: 'en',
    time: NOW - 1000,
    source: url,
    categories: ['government'],
    also: [],
    ...patch,
  });
  it('classe par intérêt, borne par source, exclut exchanges, passé et futur', () => {
    const picked = pickNews(
      [
        item('gouv'),
        item('fed', { categories: ['centralBanks'] }),
        item('okx', { categories: ['exchanges', 'crypto'] }),
        item('vieux', { time: NOW - 1e9 }),
        item('futur', { time: NOW + 1000 }),
        item('s1', { source: 'SEC', categories: ['regulation'] }),
        item('s2', { source: 'SEC', categories: ['regulation'] }),
        item('s3', { source: 'SEC', categories: ['regulation'] }),
      ],
      NOW - 86_400_000,
      NOW,
    );
    expect(picked.map((n) => n.url)).toEqual(['fed', 's1', 's2', 'gouv']);
  });
});

it('n’archive jamais deux fois la même séance', () => {
  const first = buildBriefing(base());
  const again = buildBriefing(base({ kind: 'catchup', now: NOW + 1e6 }));
  expect(archiveBriefing([first], again)).toEqual([first]);
  const manual = buildBriefing(base({ kind: 'manual', now: NOW + 1e6 }));
  expect(archiveBriefing([first], manual).map((b) => b.id)).toEqual([manual.id, first.id]);
});
