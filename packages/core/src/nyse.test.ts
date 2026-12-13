import { describe, expect, it } from 'vitest';
import { isTradingDay, nyseStatus, sessionFor } from './nyse.ts';
import { dateKey, zonedToInstant } from './tz.ts';

const utc = (s: string) => Date.parse(s);

describe('fuseaux IANA', () => {
  it("convertit l'ouverture de New York en heure d'hiver et d'été", () => {
    expect(zonedToInstant(2026, 12, 14, 9, 30, 'America/New_York')).toBe(
      utc('2026-12-14T14:30:00Z'),
    );
    expect(zonedToInstant(2026, 7, 14, 9, 30, 'America/New_York')).toBe(
      utc('2026-07-14T13:30:00Z'),
    );
  });

  it('gère le décalage saisonnier Paris / New York (mars 2026 : 5 h au lieu de 6 h)', () => {
    // Le 9 mars 2026, New York est passé à l'heure d'été, pas encore Paris.
    const open = zonedToInstant(2026, 3, 9, 9, 30, 'America/New_York');
    expect(open).toBe(utc('2026-03-09T13:30:00Z'));
    const paris = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
    }).format(open);
    expect(paris).toBe('14:30');
  });

  it('calcule la date murale à New York', () => {
    expect(dateKey(utc('2026-12-14T03:00:00Z'), 'America/New_York')).toBe('2026-12-13');
  });
});

describe('calendrier NYSE', () => {
  it('ferme le week-end et les jours fériés', () => {
    expect(isTradingDay('2026-12-13')).toBe(false); // dimanche
    expect(isTradingDay('2026-12-25')).toBe(false); // Noël
    expect(isTradingDay('2026-12-14')).toBe(true);
  });

  it('écourte la séance du 24 décembre 2026 à 13 h', () => {
    const s = sessionFor('2026-12-24');
    expect(s?.earlyClose).toBe(true);
    expect(s?.close).toBe(utc('2026-12-24T18:00:00Z'));
  });

  it('un dimanche, annonce la prochaine ouverture du lundi', () => {
    const st = nyseStatus(utc('2026-12-13T14:00:00Z'));
    expect(st.state).toBe('closed');
    expect(st.nextChangeKind).toBe('open');
    expect(st.nextChange).toBe(utc('2026-12-14T14:30:00Z'));
    expect(st.session?.date).toBe('2026-12-14');
  });

  it('pendant la séance, annonce la clôture', () => {
    const st = nyseStatus(utc('2026-12-14T15:00:00Z'));
    expect(st.state).toBe('open');
    expect(st.nextChange).toBe(utc('2026-12-14T21:00:00Z'));
  });

  it('un jour férié, le signale et saute au jour suivant', () => {
    const st = nyseStatus(utc('2026-12-25T15:00:00Z'));
    expect(st.holidayToday).toBe('Noël');
    expect(st.session?.date).toBe('2026-12-28');
  });

  it('hors de la période couverte, le signale sans inventer', () => {
    const st = nyseStatus(utc('2029-06-01T15:00:00Z'));
    expect(st.calendarValid).toBe(false);
    expect(st.nextChange).toBeNull();
  });
});
