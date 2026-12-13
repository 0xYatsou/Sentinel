import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KILLZONES,
  killzoneSpans,
  sanitizeKillzones,
  type Killzones,
} from './killzones.ts';

const utc = (s: string) => Date.parse(s);
const only = (id: keyof Killzones, patch = {}): Killzones => ({
  asia: { ...DEFAULT_KILLZONES.asia, on: false },
  london: { ...DEFAULT_KILLZONES.london, on: false },
  newYork: { ...DEFAULT_KILLZONES.newYork, on: false },
  londonClose: { ...DEFAULT_KILLZONES.londonClose, on: false },
  [id]: { ...DEFAULT_KILLZONES[id], on: true, ...patch },
});
const iso = (zones: Killzones, start: string, end: string) =>
  killzoneSpans(zones, { start: utc(start), end: utc(end) }).map(
    (s) => `${new Date(s.start).toISOString()} ${new Date(s.end).toISOString()}`,
  );

describe('Killzones', () => {
  it('suit l’heure de New York, été comme hiver', () => {
    expect(iso(only('newYork'), '2026-12-14T00:00:00Z', '2026-12-15T00:00:00Z')).toEqual([
      '2026-12-14T12:00:00.000Z 2026-12-14T15:00:00.000Z',
    ]);
    expect(iso(only('newYork'), '2027-07-14T00:00:00Z', '2027-07-15T00:00:00Z')).toEqual([
      '2027-07-14T11:00:00.000Z 2027-07-14T14:00:00.000Z',
    ]);
  });

  it('passe minuit et respecte la semaine des changes (dimanche 17 h à vendredi 17 h)', () => {
    const asia = iso(only('asia'), '2026-12-11T12:00:00Z', '2026-12-15T12:00:00Z');
    // Ni vendredi 11 ni samedi 12 au soir ; dimanche 13 et lundi 14 au soir.
    expect(asia).toEqual([
      '2026-12-14T01:00:00.000Z 2026-12-14T05:00:00.000Z',
      '2026-12-15T01:00:00.000Z 2026-12-15T05:00:00.000Z',
    ]);
    // Fenêtre commençant au milieu d'une zone ouverte la veille.
    const late = only('asia', { start: '22:00', end: '02:00' });
    expect(iso(late, '2026-12-15T06:00:00Z', '2026-12-15T12:00:00Z')).toHaveLength(1);
  });

  it('ignore une zone désactivée ou de durée nulle', () => {
    const off = only('newYork', { on: false });
    const empty = only('newYork', { start: '07:00', end: '07:00' });
    for (const z of [off, empty])
      expect(iso(z, '2026-12-14T00:00:00Z', '2026-12-15T00:00:00Z')).toEqual([]);
  });

  it('ramène les réglages invalides aux valeurs par défaut', () => {
    expect(sanitizeKillzones(null)).toEqual(DEFAULT_KILLZONES);
    const z = sanitizeKillzones({
      asia: { on: false, start: '19:00', end: '23:30' },
      london: { on: 'oui', start: '25:00', end: '05:00' },
      pirate: {},
    });
    expect(z.asia).toEqual({ on: false, start: '19:00', end: '23:30' });
    expect(z.london).toEqual(DEFAULT_KILLZONES.london);
    expect(Object.keys(z)).toHaveLength(4);
  });
});
