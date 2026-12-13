import { addDays, dateKey, weekdayOfKey, zonedToInstant } from './tz.ts';

export const NYSE_TIMEZONE = 'America/New_York';

/**
 * Calendrier officiel du NYSE (séance principale 9 h 30 – 16 h 00, heure de New York).
 * Source : https://www.nyse.com/markets/hours-calendars, consultée le 13/12/2026.
 * Les séances écourtées de 2027 et 2028 sont à revérifier sur la page officielle
 * (notes de bas de page fusionnées dans le texte publié).
 */
export const NYSE_CALENDAR = {
  source: 'https://www.nyse.com/markets/hours-calendars',
  checkedOn: '2026-12-13',
  validFrom: '2026-01-01',
  validUntil: '2028-12-31',
  holidays: {
    '2026-01-01': "Jour de l'An",
    '2026-01-19': 'Martin Luther King Jr. Day',
    '2026-02-16': "Washington's Birthday",
    '2026-04-03': 'Vendredi saint',
    '2026-05-25': 'Memorial Day',
    '2026-06-19': 'Juneteenth',
    '2026-07-03': 'Independence Day (observé)',
    '2026-09-07': 'Labor Day',
    '2026-11-26': 'Thanksgiving',
    '2026-12-25': 'Noël',
    '2027-01-01': "Jour de l'An",
    '2027-01-18': 'Martin Luther King Jr. Day',
    '2027-02-15': "Washington's Birthday",
    '2027-03-26': 'Vendredi saint',
    '2027-05-31': 'Memorial Day',
    '2027-06-18': 'Juneteenth (observé)',
    '2027-07-05': 'Independence Day (observé)',
    '2027-09-06': 'Labor Day',
    '2027-11-25': 'Thanksgiving',
    '2027-12-24': 'Noël (observé)',
    '2028-01-17': 'Martin Luther King Jr. Day',
    '2028-02-21': "Washington's Birthday",
    '2028-04-14': 'Vendredi saint',
    '2028-05-29': 'Memorial Day',
    '2028-06-19': 'Juneteenth',
    '2028-07-04': 'Independence Day',
    '2028-09-04': 'Labor Day',
    '2028-11-23': 'Thanksgiving',
    '2028-12-25': 'Noël',
  } as Record<string, string>,
  /** Clôture anticipée à 13 h 00 (heure de New York). */
  earlyCloses: {
    '2026-11-27': 'Lendemain de Thanksgiving',
    '2026-12-24': 'Veille de Noël',
    '2027-11-26': 'Lendemain de Thanksgiving',
    '2028-07-03': "Veille de l'Independence Day",
    '2028-11-24': 'Lendemain de Thanksgiving',
  } as Record<string, string>,
} as const;

const OPEN = { h: 9, m: 30 };
const CLOSE = { h: 16, m: 0 };
const EARLY_CLOSE = { h: 13, m: 0 };

export interface NyseSession {
  /** Date de séance (AAAA-MM-JJ, New York) : clé unique du briefing. */
  date: string;
  open: number;
  close: number;
  earlyClose: boolean;
}

export type NyseState = 'open' | 'closed';

export interface NyseStatus {
  state: NyseState;
  /** Séance en cours, ou prochaine séance si fermé. */
  session: NyseSession | null;
  /** Instant du prochain changement d'état (ouverture ou clôture). */
  nextChange: number | null;
  nextChangeKind: 'open' | 'close' | null;
  /** Raison de la fermeture du jour, si jour férié. */
  holidayToday: string | null;
  /** Faux si `now` sort de la période couverte par le calendrier officiel. */
  calendarValid: boolean;
}

export function isCalendarCovered(key: string): boolean {
  return key >= NYSE_CALENDAR.validFrom && key <= NYSE_CALENDAR.validUntil;
}

export function isTradingDay(key: string): boolean {
  const wd = weekdayOfKey(key);
  if (wd === 0 || wd === 6) return false;
  return !(key in NYSE_CALENDAR.holidays);
}

export function sessionFor(key: string): NyseSession | null {
  if (!isTradingDay(key)) return null;
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const early = key in NYSE_CALENDAR.earlyCloses;
  const close = early ? EARLY_CLOSE : CLOSE;
  return {
    date: key,
    open: zonedToInstant(y, m, d, OPEN.h, OPEN.m, NYSE_TIMEZONE),
    close: zonedToInstant(y, m, d, close.h, close.m, NYSE_TIMEZONE),
    earlyClose: early,
  };
}

/** Prochaine séance dont la clôture est après `now` (cherche sur 15 jours). */
export function nextSession(now: number): NyseSession | null {
  let key = dateKey(now, NYSE_TIMEZONE);
  for (let i = 0; i < 15; i++) {
    if (!isCalendarCovered(key)) return null;
    const s = sessionFor(key);
    if (s && s.close > now) return s;
    key = addDays(key, 1);
  }
  return null;
}

export function nyseStatus(now: number): NyseStatus {
  const today = dateKey(now, NYSE_TIMEZONE);
  const calendarValid = isCalendarCovered(today);
  const holidayToday = NYSE_CALENDAR.holidays[today] ?? null;
  const session = calendarValid ? nextSession(now) : null;
  if (!session) {
    return {
      state: 'closed',
      session: null,
      nextChange: null,
      nextChangeKind: null,
      holidayToday,
      calendarValid,
    };
  }
  const open = now >= session.open && now < session.close;
  return {
    state: open ? 'open' : 'closed',
    session,
    nextChange: open ? session.close : session.open,
    nextChangeKind: open ? 'close' : 'open',
    holidayToday,
    calendarValid,
  };
}
