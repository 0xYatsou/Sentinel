import { describe, expect, it } from 'vitest';
import beaFixture from '../fixtures/bea-calendar.json' with { type: 'json' };
import fedFixture from '../fixtures/fed-calendar.json' with { type: 'json' };
import { macroCalendarSchema, parseBeaCalendar, parseFedCalendar, plainText } from './macro.ts';

const utc = (s: string) => Date.parse(s);
const bea = beaFixture.ics.join('\n');
const fed = JSON.stringify(fedFixture);
const fedWith = (event: object) => JSON.stringify({ events: [event] });
const speech = {
  type: 'Speeches',
  title: 'Speech - Chairman Kevin Warsh',
  month: '2026-12',
  days: '16',
  time: '12:15 p.m.',
};

describe('calendrier du BEA', () => {
  it('retient les estimations du PIB et le PCE, lignes repliées comprises', () => {
    const events = parseBeaCalendar(bea, utc('2026-12-01T00:00:00Z'));
    expect(events.map((e) => [e.kind, e.impact, new Date(e.time).toISOString()])).toEqual([
      ['gdp', 'medium', '2026-12-23T13:30:00.000Z'],
      ['pce', 'high', '2026-12-23T13:30:00.000Z'],
      ['gdp', 'high', '2027-01-28T13:30:00.000Z'],
      ['pce', 'high', '2027-01-28T13:30:00.000Z'],
    ]);
    expect(events[0]?.detail).toBe(
      'GDP (Third Estimate), Industries, Corporate Profits, State GDP, and State Personal Income, 3rd Quarter 2026',
    );
  });

  it('écarte le passé et les publications annulées', () => {
    expect(parseBeaCalendar(bea, utc('2027-01-28T13:30:01Z'))).toEqual([]);
    const cancelled = bea.replaceAll('END:VEVENT', 'STATUS:CANCELLED\nEND:VEVENT');
    expect(parseBeaCalendar(cancelled, 0)).toEqual([]);
  });

  it('refuse une page d’erreur', () => {
    expect(() => parseBeaCalendar('<html>Access Denied</html>', 0)).toThrow('BEA invalide');
  });
});

describe('calendrier de la Fed', () => {
  it('lit réunion, conférence de presse et minutes à l’heure de New York', () => {
    const events = parseFedCalendar(fed, utc('2026-12-01T00:00:00Z'));
    const of = (kind: string) => events.filter((e) => e.kind === kind);
    expect(of('fomc').map((e) => e.time)).toEqual([utc('2026-12-09T19:00:00Z')]);
    expect(of('pressConference').map((e) => e.time)).toEqual([utc('2026-12-09T19:30:00Z')]);
    expect(of('minutes')[0]).toMatchObject({
      time: utc('2026-12-30T19:00:00Z'),
      detail: 'Meeting of December 8-9',
    });
    expect(of('testimony')).toHaveLength(2);
  });

  it('distingue le président des autres orateurs', () => {
    expect(parseFedCalendar(fedWith(speech), 0)[0]).toMatchObject({
      impact: 'high',
      detail: 'Chairman Kevin Warsh',
      time: utc('2026-12-16T17:15:00Z'),
    });
    for (const title of [
      'Speech - Vice Chair for Supervision Michelle W. Bowman',
      'Discussion--Governor Christopher J. Waller',
    ]) {
      expect(parseFedCalendar(fedWith({ ...speech, title }), 0)[0]?.impact).toBe('medium');
    }
  });

  it('convertit midi, minuit et demi-journées', () => {
    const at = (time: string) => parseFedCalendar(fedWith({ ...speech, time }), 0)[0]?.time;
    expect(at('12:00 p.m.')).toBe(utc('2026-12-16T17:00:00Z'));
    expect(at('12:05 a.m.')).toBe(utc('2026-12-16T05:05:00Z'));
    expect(at('8:30 a.m.')).toBe(utc('2026-12-16T13:30:00Z'));
  });

  it('écarte un événement sans heure ou sans jour précis plutôt que de le deviner', () => {
    for (const patch of [{ time: '' }, { time: 'TBD' }, { days: '8-9' }, { title: undefined }]) {
      expect(parseFedCalendar(fedWith({ ...speech, ...patch }), 0)).toEqual([]);
    }
  });

  it('refuse un contenu qui n’est pas le calendrier', () => {
    expect(() => parseFedCalendar('<html>', 0)).toThrow('illisible');
    expect(() => parseFedCalendar('{"a":1}', 0)).toThrow('invalide');
  });

  it('accepte la marque d’ordre des octets en tête du fichier', () => {
    const bom = String.fromCharCode(0xfeff);
    expect(parseFedCalendar(bom + fedWith(speech), 0)).toHaveLength(1);
  });
});

describe('texte externe', () => {
  it('retire balises et entités', () => {
    expect(plainText('&lt;p&gt;Meeting of December 8-9&lt;/p&gt;&#10;')).toBe(
      'Meeting of December 8-9',
    );
    expect(plainText('Council&#39;s &amp; <img src=x onerror=alert(1)> Forum')).toBe(
      "Council's & Forum",
    );
    expect(plainText('a'.repeat(1000))).toHaveLength(240);
  });

  it('valide la réponse du service, liens HTTPS seulement', () => {
    const events = parseFedCalendar(fedWith(speech), 0);
    expect(macroCalendarSchema.parse({ events, failed: ['BEA'] }).events).toEqual(events);
    const bad = events.map((e) => ({ ...e, url: 'javascript:alert(1)' }));
    expect(macroCalendarSchema.safeParse({ events: bad, failed: [] }).success).toBe(false);
  });
});
