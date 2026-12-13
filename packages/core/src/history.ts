import { DAILY_SERIES_IDS } from './markets.ts';

/** Historique d'un indicateur de marché : points réels uniquement, aucun trou comblé. */
export interface HistoryPoint {
  /** ms UTC ; minuit UTC du jour pour une série journalière. */
  time: number;
  value: number;
}

/** Historiques servis par le Worker : séries FRED, or tokenisé, capitalisation BTC, sentiment. */
export const HISTORY_IDS = [...DAILY_SERIES_IDS, 'gold', 'btcCap', 'sentiment'] as const;
export type HistoryId = (typeof HISTORY_IDS)[number];
export const HISTORY_YEARS = 5;

export const HISTORY_RANGES = ['1m', '3m', '1y', 'all'] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];
const RANGE_DAYS: Record<HistoryRange, number> = {
  '1m': 30,
  '3m': 91,
  '1y': 365,
  all: Number.POSITIVE_INFINITY,
};

/** Trie par date et garde la dernière valeur reçue pour un même instant. */
export function cleanHistory(points: readonly HistoryPoint[]): HistoryPoint[] {
  const byTime = new Map(points.map((p) => [p.time, p]));
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/** Indice du premier point de la période, comptée depuis le dernier point publié. */
export function rangeStart(points: readonly HistoryPoint[], range: HistoryRange): number {
  const last = points.at(-1);
  if (!last) return 0;
  const from = last.time - RANGE_DAYS[range] * 86_400_000;
  return points.findIndex((p) => p.time >= from);
}

/** Vrai si l'historique remonte assez loin pour que la période diffère de « tout ». */
export const hasRange = (points: readonly HistoryPoint[], range: HistoryRange) =>
  range === 'all' || rangeStart(points, range) > 0;

export interface HistoryStats {
  first: HistoryPoint;
  last: HistoryPoint;
  min: HistoryPoint;
  max: HistoryPoint;
}

export function historyStats(points: readonly HistoryPoint[]): HistoryStats | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  let min = first;
  let max = first;
  for (const p of points) {
    if (p.value < min.value) min = p;
    if (p.value > max.value) max = p;
  }
  return { first, last, min, max };
}

export type ChangeMode = 'percent' | 'points' | 'basisPoints';

/** Variation entre deux valeurs : proportion, points ou points de base. */
export function changeBetween(from: number, to: number, mode: ChangeMode): number | null {
  if (mode === 'points') return to - from;
  if (mode === 'basisPoints') return (to - from) * 100;
  // Base nulle ou négative (WTI en avril 2020) : un pourcentage n'aurait pas de sens.
  return from > 0 ? to / from - 1 : null;
}

/** Écart minimal entre deux relevés conservés localement, et durée de conservation. */
export const SAMPLE_EVERY_MS = 15 * 60_000;
const SAMPLE_KEEP_MS = 90 * 86_400_000;

/** Ajoute un relevé réel s'il est assez éloigné du précédent ; sinon rend la même liste. */
export function addSample(samples: readonly HistoryPoint[], next: HistoryPoint) {
  const last = samples.at(-1);
  if (last && next.time - last.time < SAMPLE_EVERY_MS) return samples;
  return [...samples.filter((p) => next.time - p.time <= SAMPLE_KEEP_MS), next];
}
