import { describe, expect, it } from 'vitest';
import {
  BLS_SCHEDULE,
  FOMC_SCHEDULE,
  mergeMacroEvents,
  scheduledMacroEvents,
  type MacroEvent,
} from './macro.ts';
import { weekdayOfKey } from './tz.ts';

const utc = (s: string) => Date.parse(s);
const find = (kind: string, day: string) =>
  scheduledMacroEvents().find(
    (e) => e.kind === kind && new Date(e.time).toISOString().startsWith(day),
  );

describe('calendrier macro intégré', () => {
  it('publie à 8 h 30 de New York, heure d’hiver comme heure d’été', () => {
    expect(find('cpi', '2027-01-13')?.time).toBe(utc('2027-01-13T13:30:00Z'));
    expect(find('cpi', '2027-07-14')?.time).toBe(utc('2027-07-14T12:30:00Z'));
    expect(find('fomc', '2027-03-17')?.time).toBe(utc('2027-03-17T18:00:00Z'));
  });

  it('associe chaque publication à sa période de référence', () => {
    expect(find('ppi', '2026-12-15')?.detail).toBe('Données de novembre 2026');
    expect(find('jobs', '2027-01-08')?.detail).toBe('Données de décembre 2026');
    expect(find('cpi', '2027-12-10')?.detail).toBe('Données de novembre 2027');
  });

  it('contient treize mois croissants, un par mois, uniquement des jours ouvrés', () => {
    for (const days of [BLS_SCHEDULE.cpi, BLS_SCHEDULE.ppi, BLS_SCHEDULE.jobs]) {
      expect(days).toHaveLength(13);
      expect(new Set(days.map((d) => d.slice(0, 7))).size).toBe(13);
      expect([...days].sort()).toEqual([...days]);
    }
    const all = [
      ...BLS_SCHEDULE.cpi,
      ...BLS_SCHEDULE.ppi,
      ...BLS_SCHEDULE.jobs,
      ...FOMC_SCHEDULE.decisions,
    ];
    expect(all.filter((d) => weekdayOfKey(d) % 6 === 0)).toEqual([]);
  });

  it('signale les réunions futures du FOMC comme provisoires', () => {
    const fomc = scheduledMacroEvents().filter((e) => e.kind === 'fomc');
    expect(fomc).toHaveLength(8);
    expect(fomc.every((e) => e.tentative)).toBe(true);
  });
});

describe('fusion avec les données en direct', () => {
  const event = (patch: Partial<MacroEvent>): MacroEvent => ({
    id: 'x',
    kind: 'fomc',
    time: utc('2027-01-27T19:00:00Z'),
    detail: null,
    impact: 'high',
    source: 'Fed',
    url: 'https://www.federalreserve.gov/',
    tentative: false,
    ...patch,
  });

  it('préfère la version en direct le même jour, même si l’heure change', () => {
    const live = event({ id: 'direct', time: utc('2027-01-27T19:30:00Z') });
    const merged = mergeMacroEvents([live], scheduledMacroEvents());
    const day = merged.filter(
      (e) => e.kind === 'fomc' && new Date(e.time).toISOString().startsWith('2027-01-27'),
    );
    expect(day).toEqual([live]);
  });

  it('garde plusieurs discours le même jour et trie par heure puis impact', () => {
    const t = utc('2026-12-15T15:00:00Z');
    const a = event({ id: 'a', kind: 'speech', time: t, impact: 'medium' });
    const b = event({ id: 'b', kind: 'speech', time: t });
    const c = event({ id: 'c', kind: 'speech', time: t - 1 });
    expect(mergeMacroEvents([a, b, c], []).map((e) => e.id)).toEqual(['c', 'b', 'a']);
  });
});
