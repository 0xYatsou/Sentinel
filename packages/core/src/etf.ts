import { isCalendarCovered, isTradingDay, NYSE_TIMEZONE } from './nyse.ts';
import { addDays, dateKey } from './tz.ts';

/** Flux nets quotidiens des ETF au comptant américains, en USD. */

export const ETF_ASSETS = ['BTC', 'ETH', 'HYPE'] as const;
export type EtfAsset = (typeof ETF_ASSETS)[number];

export interface EtfDay {
  /** Séance de New York, « 2026-12-11 ». */
  date: string;
  /** Entrées moins sorties, en USD. */
  flow: number;
}

export interface EtfFund {
  ticker: string;
  issuer: string;
  /** Dernière séance publiée par ce fonds et son flux. */
  date: string;
  flow: number;
}

/**
 * Retire les dernières séances à zéro qu'aucun fonds ne confirme : la source les annonce ainsi
 * avant d'avoir reçu les chiffres. Un vrai zéro, confirmé par au moins un fonds, est gardé.
 */
export function publishedDays(days: readonly EtfDay[], funds: readonly EtfFund[]): EtfDay[] {
  const confirmed = funds.reduce((last, f) => (f.date > last ? f.date : last), '');
  const end = days.findLastIndex((d) => d.flow !== 0 || d.date <= confirmed);
  return days.slice(0, end + 1);
}

export const sumFlows = (days: readonly EtfDay[]): number =>
  days.reduce((sum, d) => sum + d.flow, 0);

/** Séances de New York strictement comprises entre deux dates. */
function sessionsBetween(from: string, to: string): number {
  let count = 0;
  for (let k = addDays(from, 1); k < to; k = addDays(k, 1)) {
    if (isCalendarCovered(k) && isTradingDay(k)) count += 1;
  }
  return count;
}

/** Séances absentes de la série : une somme qui les traverse est incomplète. */
export function missingSessions(days: readonly EtfDay[]): number {
  return days.reduce((sum, d, i) => {
    const before = days[i - 1];
    return before ? sum + sessionsBetween(before.date, d.date) : sum;
  }, 0);
}

/** Séances terminées depuis la dernière publication : révèle une collecte arrêtée. */
export const sessionsSince = (date: string, now: number): number =>
  sessionsBetween(date, dateKey(now, NYSE_TIMEZONE));
