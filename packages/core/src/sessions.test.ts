import { describe, expect, it } from 'vitest';
import { nyseStatus } from './nyse.ts';
import { VENUES, VENUE_IDS, exchangeSpans, venueStatus, venueTimeline } from './sessions.ts';
import { weekdayOfKey } from './tz.ts';

const utc = (s: string) => Date.parse(s);
const span = (start: string, end: string) => ({ start: utc(start), end: utc(end) });
const { sydney, tokyo, london, newYork } = VENUES;

describe('séances des Bourses', () => {
  it('suit l’heure d’été de chaque place, y compris dans l’hémisphère sud', () => {
    // Sydney : UTC+11 en janvier, UTC+10 en juillet.
    expect(exchangeSpans(sydney, '2027-01-13')).toEqual([
      span('2027-01-12T23:00:00Z', '2027-01-13T05:00:00Z'),
    ]);
    expect(exchangeSpans(sydney, '2027-07-14')).toEqual([
      span('2027-07-14T00:00:00Z', '2027-07-14T06:00:00Z'),
    ]);
    expect(exchangeSpans(london, '2027-01-13')).toEqual([
      span('2027-01-13T08:00:00Z', '2027-01-13T16:30:00Z'),
    ]);
    expect(exchangeSpans(london, '2027-07-14')).toEqual([
      span('2027-07-14T07:00:00Z', '2027-07-14T15:30:00Z'),
    ]);
  });

  it('Tokyo : séance du matin, pause, reprise, clôture', () => {
    expect(venueStatus(tokyo, utc('2026-12-14T01:00:00Z'))).toMatchObject({
      state: 'open',
      nextChange: utc('2026-12-14T02:30:00Z'),
      nextChangeKind: 'break',
    });
    // La fin d'un segment est exclue : à 11 h 30 pile, c'est la pause.
    expect(venueStatus(tokyo, utc('2026-12-14T02:30:00Z'))).toMatchObject({
      state: 'break',
      nextChange: utc('2026-12-14T03:30:00Z'),
      nextChangeKind: 'resume',
    });
    expect(venueStatus(tokyo, utc('2026-12-14T04:00:00Z'))).toMatchObject({
      state: 'open',
      nextChange: utc('2026-12-14T06:30:00Z'),
      nextChangeKind: 'close',
    });
  });

  it('saute le week-end et les congés de fin d’année à Tokyo', () => {
    // Du mercredi 30 décembre 2026 après clôture au lundi 4 janvier 2027.
    expect(venueStatus(tokyo, utc('2026-12-30T07:00:00Z'))).toMatchObject({
      state: 'closed',
      nextChange: utc('2027-01-04T00:00:00Z'),
      nextChangeKind: 'open',
    });
  });

  it('applique les séances écourtées', () => {
    expect(exchangeSpans(london, '2026-12-24')?.[0]?.end).toBe(utc('2026-12-24T12:30:00Z'));
    expect(exchangeSpans(sydney, '2026-12-24')?.[0]?.end).toBe(utc('2026-12-24T03:10:00Z'));
    expect(exchangeSpans(newYork, '2026-12-24')?.[0]?.end).toBe(utc('2026-12-24T18:00:00Z'));
    expect(venueStatus(london, utc('2026-12-24T13:00:00Z'))).toMatchObject({
      state: 'closed',
      earlyCloseToday: 'Veille de Noël',
      nextChange: utc('2026-12-29T08:00:00Z'),
    });
  });

  it('signale le férié à la date de la place, pas à celle de l’utilisateur', () => {
    // 25 janvier 2027 à 15 h à Paris : déjà le 26 janvier à Sydney.
    expect(venueStatus(sydney, utc('2027-01-25T14:00:00Z')).holidayToday).toBe('Australia Day');
  });

  it('ne devine rien hors du calendrier officiel', () => {
    expect(exchangeSpans(tokyo, '2028-01-05')).toBeNull();
    expect(venueStatus(tokyo, utc('2028-01-05T01:00:00Z')).state).toBe('unknown');
    // Dernier jour couvert : la prochaine ouverture est inconnue.
    expect(venueStatus(tokyo, utc('2027-12-31T01:00:00Z'))).toMatchObject({
      state: 'closed',
      nextChange: null,
    });
  });

  it('donne pour New York le même état que le calendrier NYSE', () => {
    for (let t = utc('2026-12-13T00:00:00Z'); t < utc('2027-04-01T00:00:00Z'); t += 1_800_000) {
      const a = venueStatus(newYork, t);
      const b = nyseStatus(t);
      expect([a.state, a.nextChange]).toEqual([b.state, b.nextChange]);
    }
  });

  it('n’a que des jours de semaine dans ses calendriers', () => {
    for (const id of VENUE_IDS) {
      const { holidays, earlyCloses } = VENUES[id].calendar;
      for (const key of [...Object.keys(holidays), ...Object.keys(earlyCloses)]) {
        expect([id, key, weekdayOfKey(key) % 6 !== 0]).toEqual([id, key, true]);
      }
      expect(Object.keys(holidays).filter((k) => k in earlyCloses)).toEqual([]);
    }
  });
});

describe('frise', () => {
  it('coupe les séances à la fenêtre et garde la pause de Tokyo', () => {
    const t = venueTimeline(tokyo, span('2026-12-14T01:00:00Z', '2026-12-15T01:00:00Z'));
    expect(t.exchange).toEqual([
      span('2026-12-14T01:00:00Z', '2026-12-14T02:30:00Z'),
      span('2026-12-14T03:30:00Z', '2026-12-14T06:30:00Z'),
      span('2026-12-15T00:00:00Z', '2026-12-15T01:00:00Z'),
    ]);
  });

  it('distingue la plage conventionnelle de la Bourse un jour férié', () => {
    const t = venueTimeline(london, span('2026-12-28T00:00:00Z', '2026-12-29T00:00:00Z'));
    expect(t.exchange).toEqual([]);
    expect(t.convention).toEqual([span('2026-12-28T08:00:00Z', '2026-12-28T17:00:00Z')]);
  });

  it('est vide le week-end', () => {
    const t = venueTimeline(newYork, span('2026-12-12T12:00:00Z', '2026-12-13T12:00:00Z'));
    expect(t).toEqual({ exchange: [], convention: [] });
  });
});
