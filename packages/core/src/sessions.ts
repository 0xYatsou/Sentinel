import type { Candle } from './market.ts';
import { NYSE_CALENDAR, NYSE_TIMEZONE } from './nyse.ts';
import { addDays, dateKey, weekdayOfKey, zonedToInstant } from './tz.ts';

/**
 * Sessions mondiales. Deux notions à ne jamais confondre :
 * - les horaires officiels d'une Bourse (séance principale, pauses, fériés, séances écourtées) ;
 * - la plage de trading conventionnelle d'une place (usage du marché des changes, non officielle).
 * Le marché crypto, lui, est continu : il n'a pas de session.
 */
export const VENUE_IDS = ['sydney', 'tokyo', 'london', 'newYork'] as const;
export type VenueId = (typeof VENUE_IDS)[number];

/** Heures murales « HH:MM » dans le fuseau de la place. */
type Hours = readonly [start: string, end: string];

export interface VenueCalendar {
  source: string;
  checkedOn: string;
  validFrom: string;
  validUntil: string;
  holidays: Readonly<Record<string, string>>;
  earlyCloses: Readonly<Record<string, string>>;
}

export interface Venue {
  city: string;
  exchange: string;
  timeZone: string;
  /** Séance principale ; plusieurs segments si la Bourse observe une pause. */
  hours: readonly Hours[];
  /** Heure de clôture des séances écourtées. */
  earlyClose: string | null;
  /** Plage conventionnelle, du lundi au vendredi, heure de la place. */
  convention: Hours;
  calendar: VenueCalendar;
}

const CHECKED_ON = '2026-12-13';

export const VENUES: Record<VenueId, Venue> = {
  sydney: {
    city: 'Sydney',
    exchange: 'ASX',
    timeZone: 'Australia/Sydney',
    hours: [['10:00', '16:00']],
    earlyClose: '14:10',
    convention: ['08:00', '17:00'],
    calendar: {
      source:
        'https://www.asx.com.au/markets/market-resources/trading-hours-calendar/cash-market-trading-hours/trading-calendar',
      checkedOn: CHECKED_ON,
      validFrom: '2026-01-01',
      validUntil: '2027-12-31',
      holidays: {
        '2026-01-01': "Jour de l'An",
        '2026-01-26': 'Australia Day',
        '2026-04-03': 'Vendredi saint',
        '2026-04-06': 'Lundi de Pâques',
        '2026-06-08': "King's Birthday",
        '2026-12-25': 'Noël',
        '2026-12-28': 'Boxing Day (reporté)',
        '2027-01-01': "Jour de l'An",
        '2027-01-26': 'Australia Day',
        '2027-03-26': 'Vendredi saint',
        '2027-03-29': 'Lundi de Pâques',
        '2027-06-14': "King's Birthday",
        '2027-12-27': 'Noël (reporté)',
        '2027-12-28': 'Boxing Day (reporté)',
      },
      earlyCloses: {
        '2026-12-24': 'Veille de Noël',
        '2026-12-31': "Veille du jour de l'An",
        '2027-12-24': 'Veille de Noël',
        '2027-12-31': "Veille du jour de l'An",
      },
    },
  },
  tokyo: {
    city: 'Tokyo',
    exchange: 'TSE',
    timeZone: 'Asia/Tokyo',
    hours: [
      ['09:00', '11:30'],
      ['12:30', '15:30'],
    ],
    earlyClose: null,
    convention: ['09:00', '18:00'],
    /**
     * Règle JPX : fermé les jours fériés nationaux et du 31 décembre au 3 janvier.
     * Jours fériés : liste du Cabinet Office (https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html).
     */
    calendar: {
      source: 'https://www.jpx.co.jp/english/corporate/about-jpx/calendar/index.html',
      checkedOn: CHECKED_ON,
      validFrom: '2026-01-01',
      validUntil: '2027-12-31',
      holidays: {
        '2026-01-01': "Jour de l'An",
        '2026-01-02': 'Congé du Nouvel An',
        '2026-01-12': 'Fête de la majorité',
        '2026-02-11': 'Fondation de la nation',
        '2026-02-23': "Anniversaire de l'empereur",
        '2026-03-20': 'Équinoxe de printemps',
        '2026-04-29': 'Jour de Shōwa',
        '2026-05-04': 'Fête de la nature',
        '2026-05-05': 'Fête des enfants',
        '2026-05-06': 'Constitution (reporté)',
        '2026-07-20': 'Fête de la mer',
        '2026-08-11': 'Fête de la montagne',
        '2026-09-21': 'Respect aux personnes âgées',
        '2026-09-22': 'Jour férié intercalaire',
        '2026-09-23': "Équinoxe d'automne",
        '2026-10-12': 'Fête du sport',
        '2026-11-03': 'Fête de la culture',
        '2026-11-23': 'Fête du travail',
        '2026-12-31': 'Congé du Nouvel An',
        '2027-01-01': "Jour de l'An",
        '2027-01-11': 'Fête de la majorité',
        '2027-02-11': 'Fondation de la nation',
        '2027-02-23': "Anniversaire de l'empereur",
        '2027-03-22': 'Équinoxe de printemps (reporté)',
        '2027-04-29': 'Jour de Shōwa',
        '2027-05-03': 'Fête de la Constitution',
        '2027-05-04': 'Fête de la nature',
        '2027-05-05': 'Fête des enfants',
        '2027-07-19': 'Fête de la mer',
        '2027-08-11': 'Fête de la montagne',
        '2027-09-20': 'Respect aux personnes âgées',
        '2027-09-23': "Équinoxe d'automne",
        '2027-10-11': 'Fête du sport',
        '2027-11-03': 'Fête de la culture',
        '2027-11-23': 'Fête du travail',
        '2027-12-31': 'Congé du Nouvel An',
      },
      earlyCloses: {},
    },
  },
  london: {
    city: 'Londres',
    exchange: 'LSE',
    timeZone: 'Europe/London',
    hours: [['08:00', '16:30']],
    earlyClose: '12:30',
    convention: ['08:00', '17:00'],
    calendar: {
      source: 'https://www.londonstockexchange.com/equities-trading/business-days',
      checkedOn: CHECKED_ON,
      // La page officielle ne publie plus les jours passés.
      validFrom: '2026-12-13',
      validUntil: '2028-12-31',
      holidays: {
        '2026-12-25': 'Noël',
        '2026-12-28': 'Boxing Day (reporté)',
        '2027-01-01': "Jour de l'An",
        '2027-03-26': 'Vendredi saint',
        '2027-03-29': 'Lundi de Pâques',
        '2027-05-03': 'Early May Bank Holiday',
        '2027-05-31': 'Spring Bank Holiday',
        '2027-08-30': 'Summer Bank Holiday',
        '2027-12-27': 'Noël (reporté)',
        '2027-12-28': 'Boxing Day (reporté)',
        '2028-01-03': "Jour de l'An (reporté)",
        '2028-04-14': 'Vendredi saint',
        '2028-04-17': 'Lundi de Pâques',
        '2028-05-01': 'Early May Bank Holiday',
        '2028-05-29': 'Spring Bank Holiday',
        '2028-08-28': 'Summer Bank Holiday',
        '2028-12-25': 'Noël',
        '2028-12-26': 'Boxing Day',
      },
      earlyCloses: {
        '2026-12-24': 'Veille de Noël',
        '2026-12-31': "Veille du jour de l'An",
        '2027-12-24': 'Veille de Noël',
        '2027-12-31': "Veille du jour de l'An",
        '2028-12-22': 'Avant Noël',
        '2028-12-29': "Avant le jour de l'An",
      },
    },
  },
  newYork: {
    city: 'New York',
    exchange: 'NYSE',
    timeZone: NYSE_TIMEZONE,
    hours: [['09:30', '16:00']],
    earlyClose: '13:00',
    convention: ['08:00', '17:00'],
    calendar: NYSE_CALENDAR,
  },
};

/** Intervalle [start, end[ en ms UTC. */
export interface Span {
  start: number;
  end: number;
}

const isWeekday = (key: string) => weekdayOfKey(key) % 6 !== 0;

const isCovered = ({ calendar }: Venue, key: string) =>
  key >= calendar.validFrom && key <= calendar.validUntil;

function toSpan(key: string, [start, end]: Hours, timeZone: string): Span {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const at = (hm: string) => {
    const [h, min] = hm.split(':').map(Number) as [number, number];
    return zonedToInstant(y, m, d, h, min, timeZone);
  };
  return { start: at(start), end: at(end) };
}

/** Séance officielle d'un jour : vide si fermé, null si le calendrier ne couvre pas cette date. */
export function exchangeSpans(venue: Venue, key: string): Span[] | null {
  if (!isCovered(venue, key)) return null;
  if (!isWeekday(key) || key in venue.calendar.holidays) return [];
  const early = key in venue.calendar.earlyCloses ? venue.earlyClose : null;
  return venue.hours
    .filter(([start]) => early === null || start < early)
    .map(([start, end]) =>
      toSpan(key, [start, early !== null && early < end ? early : end], venue.timeZone),
    );
}

export interface VenueStatus {
  /** `unknown` : date hors du calendrier officiel, l'état n'est jamais deviné. */
  state: 'open' | 'break' | 'closed' | 'unknown';
  nextChange: number | null;
  nextChangeKind: 'open' | 'break' | 'resume' | 'close' | null;
  /** Férié ou séance écourtée aujourd'hui (date de la place). */
  holidayToday: string | null;
  earlyCloseToday: string | null;
}

/** Recherche de la prochaine séance : couvre les plus longues fermetures officielles. */
const LOOKAHEAD_DAYS = 15;

export function venueStatus(venue: Venue, now: number): VenueStatus {
  const today = dateKey(now, venue.timeZone);
  const info = {
    holidayToday: venue.calendar.holidays[today] ?? null,
    earlyCloseToday: venue.calendar.earlyCloses[today] ?? null,
  };
  if (!isCovered(venue, today)) {
    return { state: 'unknown', nextChange: null, nextChangeKind: null, ...info };
  }
  for (let i = 0; i < LOOKAHEAD_DAYS; i++) {
    const spans = exchangeSpans(venue, addDays(today, i));
    if (spans === null) break;
    const index = spans.findIndex((s) => s.end > now);
    const span = spans[index];
    if (!span) continue;
    if (span.start <= now) {
      const kind = index < spans.length - 1 ? 'break' : 'close';
      return { state: 'open', nextChange: span.end, nextChangeKind: kind, ...info };
    }
    return index > 0
      ? { state: 'break', nextChange: span.start, nextChangeKind: 'resume', ...info }
      : { state: 'closed', nextChange: span.start, nextChangeKind: 'open', ...info };
  }
  return { state: 'closed', nextChange: null, nextChangeKind: null, ...info };
}

/** Séances officielles et plages conventionnelles d'une place, coupées à la fenêtre demandée. */
export function venueTimeline(
  venue: Venue,
  window: Span,
): { exchange: Span[]; convention: Span[] } {
  const exchange: Span[] = [];
  const convention: Span[] = [];
  const last = dateKey(window.end, venue.timeZone);
  for (let key = dateKey(window.start, venue.timeZone); key <= last; key = addDays(key, 1)) {
    exchange.push(...(exchangeSpans(venue, key) ?? []));
    if (isWeekday(key)) convention.push(toSpan(key, venue.convention, venue.timeZone));
  }
  const clip = (spans: Span[]) =>
    spans
      .map((s) => ({
        start: Math.max(s.start, window.start),
        end: Math.min(s.end, window.end),
      }))
      .filter((s) => s.start < s.end);
  return { exchange: clip(exchange), convention: clip(convention) };
}

export interface SessionRange extends Span {
  venue: VenueId;
  high: number;
  low: number;
  /** Plage encore en cours : haut et bas provisoires. */
  active: boolean;
}

const QUARTER = 15 * 60_000;
/** Bougies de 15 min à charger : couvre un week-end complet et la dernière plage du vendredi. */
export const SESSION_RANGE_BARS = 480;

/**
 * Haut et bas de la dernière plage conventionnelle de chaque place (en cours ou terminée), sur des
 * bougies de 15 min. Une plage mal couverte par les bougies est omise, jamais estimée.
 */
export function sessionRanges(candles: readonly Candle[], now: number): SessionRange[] {
  return VENUE_IDS.flatMap((id) => {
    const venue = VENUES[id];
    const today = dateKey(now, venue.timeZone);
    for (let i = 0; i < 5; i++) {
      const key = addDays(today, -i);
      if (!isWeekday(key)) continue;
      const span = toSpan(key, venue.convention, venue.timeZone);
      if (span.start > now) continue;
      const active = now < span.end;
      const inside = candles.filter((c) => c.openTime >= span.start && c.openTime < span.end);
      const expected = Math.ceil((Math.min(now, span.end) - span.start) / QUARTER);
      // En cours de plage, la bougie qui vient de s'ouvrir peut ne pas être encore reçue.
      const required = Math.max(1, active ? expected - 1 : expected);
      if (inside.length < required) return [];
      return [
        {
          venue: id,
          ...span,
          active,
          high: Math.max(...inside.map((c) => c.high)),
          low: Math.min(...inside.map((c) => c.low)),
        },
      ];
    }
    return [];
  });
}
