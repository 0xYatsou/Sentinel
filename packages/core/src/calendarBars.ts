import { monthStart, weekStart } from './levels.ts';
import { INTERVAL_MS, type Candle, type Interval } from './market.ts';

/** Intervalles de calendrier : semaine du lundi 00:00 UTC, mois du 1er 00:00 UTC. */
export type CalendarInterval = '1w' | '1M';

export const isCalendarInterval = (i: Interval): i is CalendarInterval => i === '1w' || i === '1M';

/** Début de la période contenant `t`, décalé de `offset` périodes. */
export function periodStart(t: number, interval: CalendarInterval, offset = 0): number {
  return interval === '1M' ? monthStart(t, offset) : weekStart(t) + offset * INTERVAL_MS['1w'];
}

/** Fin d'une bougie (ms inclus) à partir de son ouverture ; un mois garde sa vraie durée. */
export function candleCloseTime(openTime: number, interval: Interval): number {
  return (interval === '1M' ? monthStart(openTime, 1) : openTime + INTERVAL_MS[interval]) - 1;
}

/**
 * Semaines ou mois construits à partir de bougies journalières triées. La première période est
 * écartée si son début manque : son ouverture et ses extrêmes seraient faux. Elle n'est gardée
 * que si elle est la seule (actif tout juste listé).
 */
export function groupDailyCandles(days: readonly Candle[], interval: CalendarInterval): Candle[] {
  const out: Candle[] = [];
  for (const d of days) {
    const openTime = periodStart(d.openTime, interval);
    const last = out.at(-1);
    if (last?.openTime === openTime) {
      last.high = Math.max(last.high, d.high);
      last.low = Math.min(last.low, d.low);
      last.close = d.close;
      last.volume += d.volume;
    } else {
      out.push({ ...d, openTime, closeTime: candleCloseTime(openTime, interval) });
    }
  }
  const first = days[0];
  const partial = first !== undefined && first.openTime !== out[0]?.openTime;
  return partial && out.length > 1 ? out.slice(1) : out;
}
