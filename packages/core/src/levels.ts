import type { Candle } from './market.ts';

/**
 * Niveaux de référence calculés sur bougies journalières.
 * Convention SENTINEL : jour = 00:00 → 24:00 UTC, semaine = lundi 00:00 UTC, mois = 1er 00:00 UTC.
 * Les bougies « 1d » des cinq plateformes sont alignées sur 00:00 UTC.
 */
export type LevelId =
  | 'dailyOpen'
  | 'prevDayHigh'
  | 'prevDayLow'
  | 'weeklyOpen'
  | 'prevWeekHigh'
  | 'prevWeekLow'
  | 'monthlyOpen'
  | 'prevMonthHigh'
  | 'prevMonthLow';

export type Levels = Record<LevelId, number | null>;

/** Bougies « 1d » à charger pour couvrir le mois précédent en entier (jusqu'à 62 jours) avec marge. */
export const LEVELS_DAILY_BARS = 100;

const DAY = 86_400_000;

/** Début de semaine (lundi 00:00 UTC) contenant `t`. */
export function weekStart(t: number): number {
  const day = Math.floor(t / DAY);
  // 1er janvier 1970 = jeudi : (jour + 3) mod 7 = 0 pour un lundi.
  return (day - ((day + 3) % 7)) * DAY;
}

export function monthStart(t: number, offset = 0): number {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1);
}

/** Ouverture du premier jour et extrêmes sur [from, to[ ; null si la période n'est pas couverte en entier. */
function range(
  days: readonly Candle[],
  from: number,
  to: number,
): { open: number; high: number; low: number } | null {
  const inside = days.filter((c) => c.openTime >= from && c.openTime < to);
  const first = inside[0];
  if (!first || first.openTime !== from) return null;
  const expected = Math.round((to - from) / DAY);
  if (inside.length !== expected) return null;
  return {
    open: first.open,
    high: Math.max(...inside.map((c) => c.high)),
    low: Math.min(...inside.map((c) => c.low)),
  };
}

/**
 * Niveaux à l'instant `now`. Un niveau dont la période n'est pas couverte en entier
 * par les bougies fournies vaut `null` : il n'est jamais estimé.
 */
export function computeLevels(daily: readonly Candle[], now: number): Levels {
  const days = [...daily].sort((a, b) => a.openTime - b.openTime);
  const today = Math.floor(now / DAY) * DAY;
  const week = weekStart(now);
  const month = monthStart(now);
  const open = (from: number) => days.find((c) => c.openTime === from)?.open ?? null;

  // Le jour, la semaine ou le mois en cours peuvent démarrer avant la première bougie : null alors.
  const prevDay = range(days, today - DAY, today);
  const prevWeek = range(days, week - 7 * DAY, week);
  const prevMonth = range(days, monthStart(now, -1), month);
  const weekOpenDay = open(week);
  const monthOpenDay = open(month);

  return {
    dailyOpen: open(today),
    prevDayHigh: prevDay?.high ?? null,
    prevDayLow: prevDay?.low ?? null,
    weeklyOpen: weekOpenDay,
    prevWeekHigh: prevWeek?.high ?? null,
    prevWeekLow: prevWeek?.low ?? null,
    monthlyOpen: monthOpenDay,
    prevMonthHigh: prevMonth?.high ?? null,
    prevMonthLow: prevMonth?.low ?? null,
  };
}
