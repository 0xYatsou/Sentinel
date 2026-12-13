import { NYSE_TIMEZONE } from './nyse.ts';
import type { Span } from './sessions.ts';
import { addDays, dateKey, wallTime, zonedToInstant } from './tz.ts';

/**
 * Killzones : plages horaires d'usage chez les traders, sans définition officielle. Heures de
 * New York, réglables. Elles suivent la semaine du marché des changes, de dimanche 17 h à
 * vendredi 17 h (New York) : aucune zone le week-end.
 */
export const KILLZONE_IDS = ['asia', 'london', 'newYork', 'londonClose'] as const;
export type KillzoneId = (typeof KILLZONE_IDS)[number];

export interface Killzone {
  on: boolean;
  /** « HH:MM », heure de New York. Une fin avant le début tombe le lendemain. */
  start: string;
  end: string;
}
export type Killzones = Record<KillzoneId, Killzone>;

export const DEFAULT_KILLZONES: Killzones = {
  asia: { on: true, start: '20:00', end: '00:00' },
  london: { on: true, start: '02:00', end: '05:00' },
  newYork: { on: true, start: '07:00', end: '10:00' },
  londonClose: { on: true, start: '10:00', end: '12:00' },
};

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isClock = (v: unknown): v is string => typeof v === 'string' && CLOCK.test(v);

/** Réglages relus du stockage : toute valeur invalide revient au réglage par défaut. */
export function sanitizeKillzones(raw: unknown): Killzones {
  const all = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const one = (id: KillzoneId): Killzone => {
    const fallback = DEFAULT_KILLZONES[id];
    const v = all[id];
    if (!v || typeof v !== 'object') return fallback;
    const { on, start, end } = v as Record<string, unknown>;
    const hours = isClock(start) && isClock(end) ? { start, end } : fallback;
    return {
      on: typeof on === 'boolean' ? on : fallback.on,
      start: hours.start,
      end: hours.end,
    };
  };
  return {
    asia: one('asia'),
    london: one('london'),
    newYork: one('newYork'),
    londonClose: one('londonClose'),
  };
}

const WEEK_EDGE = 17 * 60;

/** Le marché des changes est-il ouvert à cet instant, selon sa semaine habituelle ? */
function inTradingWeek(instant: number): boolean {
  const { hour, minute, weekday } = wallTime(instant, NYSE_TIMEZONE);
  const minutes = hour * 60 + minute;
  if (weekday === 0) return minutes >= WEEK_EDGE;
  if (weekday === 5) return minutes < WEEK_EDGE;
  return weekday !== 6;
}

export interface KillzoneSpan extends Span {
  id: KillzoneId;
}

/** Zones actives qui touchent la fenêtre, triées par début. */
export function killzoneSpans(zones: Killzones, window: Span): KillzoneSpan[] {
  const out: KillzoneSpan[] = [];
  const at = (key: string, hm: string) => {
    const [y, m, d] = key.split('-').map(Number) as [number, number, number];
    const [h, min] = hm.split(':').map(Number) as [number, number];
    return zonedToInstant(y, m, d, h, min, NYSE_TIMEZONE);
  };
  const last = dateKey(window.end, NYSE_TIMEZONE);
  // La veille compte : une zone peut passer minuit.
  let key = addDays(dateKey(window.start, NYSE_TIMEZONE), -1);
  for (; key <= last; key = addDays(key, 1)) {
    for (const id of KILLZONE_IDS) {
      const { on, start, end } = zones[id];
      if (!on || start === end) continue;
      const span = { id, start: at(key, start), end: at(end < start ? addDays(key, 1) : key, end) };
      if (span.end > window.start && span.start < window.end && inTradingWeek(span.start)) {
        out.push(span);
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
