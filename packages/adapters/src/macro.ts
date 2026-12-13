import { z } from 'zod';
import {
  MACRO_KINDS,
  MACRO_SOURCES,
  zonedToInstant,
  type MacroEvent,
  type MacroKind,
} from '@sentinel/core';
import { SourceError } from './errors.ts';

/**
 * Calendriers officiels lus en direct par le service : BEA (iCalendar) et Réserve fédérale
 * (JSON du calendrier public). Contenu externe : texte seulement, jamais interprété en HTML.
 */
export const BEA_CALENDAR_URL =
  'https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics';
export const FED_CALENDAR_URL = 'https://www.federalreserve.gov/json/calendar.json';

const BEA_PAGE = 'https://www.bea.gov/news/schedule';
const FED_PAGE = 'https://www.federalreserve.gov/newsevents/calendar.htm';
const FED_ZONE = 'America/New_York';
const DETAIL_MAX = 240;

/** Retire balises et entités HTML d'un texte externe, et borne sa longueur. */
export function plainText(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d{1,6});/g, (_, n: string) => {
      const code = Number(n);
      return code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([\da-f]{1,6});/gi, (_, n: string) => {
      const code = Number.parseInt(n, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, DETAIL_MAX);
}

function classifyBea(summary: string): Pick<MacroEvent, 'kind' | 'impact'> | null {
  if (/^Personal Income and Outlays\b/i.test(summary)) return { kind: 'pce', impact: 'high' };
  // Les déclinaisons du PIB par comté ou par État ne sont pas des estimations nationales.
  if (/^(GDP|Gross Domestic Product)\b.*\bEstimate\)/i.test(summary)) {
    return { kind: 'gdp', impact: /advance/i.test(summary) ? 'high' : 'medium' };
  }
  return null;
}

/** Publications du BEA (PIB et PCE) à partir de `since`. */
export function parseBeaCalendar(ics: string, since: number): MacroEvent[] {
  if (!ics.includes('BEGIN:VCALENDAR')) throw new SourceError('Calendrier BEA invalide', 'bea');
  // Lignes repliées (RFC 5545) : une ligne qui commence par une espace prolonge la précédente.
  const blocks = ics
    .replace(/\r?\n[ \t]/g, '')
    .split('BEGIN:VEVENT')
    .slice(1);
  const out: MacroEvent[] = [];
  for (const block of blocks) {
    if (/^STATUS:CANCELLED/m.test(block)) continue;
    const summary = /^SUMMARY[^:\r\n]*:(.*)$/m.exec(block)?.[1]?.replace(/\\([,;\\])/g, '$1');
    const start = /^DTSTART[^:\r\n]*:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})\d{2}Z\s*$/m.exec(block);
    if (!summary || !start) continue;
    const type = classifyBea(summary.trim());
    if (!type) continue;
    const [y, m, d, h, min] = start.slice(1).map(Number) as [
      number,
      number,
      number,
      number,
      number,
    ];
    const time = Date.UTC(y, m - 1, d, h, min);
    if (time < since) continue;
    out.push({
      id: `BEA:${type.kind}:${time}`,
      ...type,
      time,
      detail: plainText(summary),
      source: 'BEA',
      url: BEA_PAGE,
      tentative: false,
    });
  }
  return out;
}

const fedCalendar = z.object({ events: z.array(z.unknown()) });
const fedEvent = z.object({
  type: z.enum(['FOMC', 'Speeches', 'Testimony']),
  title: z.string(),
  description: z.string().optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  days: z.string().regex(/^\d{1,2}$/),
  time: z.string(),
});

function fedTime(e: z.infer<typeof fedEvent>): number | null {
  const t = /^(\d{1,2}):(\d{2}) ?([ap])\.?m\.?$/i.exec(e.time.trim());
  if (!t) return null;
  const hour = (Number(t[1]) % 12) + (t[3]?.toLowerCase() === 'p' ? 12 : 0);
  const [y, m] = e.month.split('-').map(Number) as [number, number];
  return zonedToInstant(y, m, Number(e.days), hour, Number(t[2]), FED_ZONE);
}

function classifyFed(
  type: string,
  title: string,
): (Pick<MacroEvent, 'kind' | 'impact'> & { speaker: string | null }) | null {
  if (type === 'FOMC') {
    const of = (kind: MacroKind, impact: MacroEvent['impact']) => ({ kind, impact, speaker: null });
    if (/press conference/i.test(title)) return of('pressConference', 'high');
    if (/minutes/i.test(title)) return of('minutes', 'medium');
    return /^FOMC meeting/i.test(title) ? of('fomc', 'high') : null;
  }
  // « Speech - Governor X », parfois avec deux tirets ou sans espace.
  const speaker = title.replace(/^[A-Za-z ]+?\s*-{1,2}\s*/, '');
  return {
    kind: type === 'Testimony' ? 'testimony' : 'speech',
    impact: /^Chair(man|woman)?\b/i.test(speaker) ? 'high' : 'medium',
    speaker,
  };
}

/** Réunions, minutes, discours et auditions de la Fed à partir de `since`. */
export function parseFedCalendar(json: string, since: number): MacroEvent[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json.charCodeAt(0) === 0xfeff ? json.slice(1) : json);
  } catch {
    throw new SourceError('Calendrier de la Fed illisible', 'fed');
  }
  const calendar = fedCalendar.safeParse(raw);
  if (!calendar.success) throw new SourceError('Calendrier de la Fed invalide', 'fed');
  // Le fichier remonte à plusieurs années : tri rapide par mois avant toute validation.
  const firstMonth = new Date(since).toISOString().slice(0, 7);
  const out: MacroEvent[] = [];
  for (const item of calendar.data.events) {
    const month = (item as { month?: unknown } | null)?.month;
    if (typeof month !== 'string' || month < firstMonth) continue;
    const parsed = fedEvent.safeParse(item);
    if (!parsed.success) continue;
    const e = parsed.data;
    const title = plainText(e.title);
    const type = classifyFed(e.type, title);
    const time = fedTime(e);
    // Heure absente ou inattendue : l'événement est écarté plutôt que placé au hasard.
    if (!type || time === null || time < since) continue;
    const { speaker, kind, impact } = type;
    const topic = e.description ? plainText(e.description) : '';
    const detail = [speaker, topic].filter(Boolean).join(' : ') || null;
    out.push({
      id: `Fed:${kind}:${time}${speaker ? `:${speaker}` : ''}`,
      kind,
      impact,
      time,
      detail,
      source: 'Fed',
      url: FED_PAGE,
      tentative: false,
    });
  }
  return out;
}

/** Réponse de `/api/macro/calendar`, validée par l'interface. */
export const macroCalendarSchema = z.object({
  events: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(MACRO_KINDS),
      time: z.number(),
      detail: z.string().nullable(),
      impact: z.enum(['high', 'medium']),
      source: z.enum(MACRO_SOURCES),
      url: z.string().startsWith('https://'),
      tentative: z.boolean(),
    }),
  ),
  /** Sources qui n'ont pas répondu ou dont la réponse est invalide. */
  failed: z.array(z.enum(MACRO_SOURCES)),
});
export type MacroCalendar = z.infer<typeof macroCalendarSchema>;
