import {
  INTERVAL_MS,
  groupDailyCandles,
  isCalendarInterval,
  mergeCandle,
  mergeCandles,
  periodStart,
  type CalendarInterval,
  type Candle,
  type Interval,
} from '@sentinel/core';
import type { MarketStream } from '../source.ts';
import { fetchCandles } from './rest.ts';
import { HyperliquidStream, type HlStreamHandlers, type HlStreamOptions } from './stream.ts';

type RestOptions = NonNullable<Parameters<typeof fetchCandles>[3]>;

/** Couvre toujours le mois en cours en entier. */
const CURRENT_DAYS = 40;
const RETRY_MS = 30_000;

/**
 * Bougies d'un intervalle quelconque. Hyperliquid découpe ses semaines le jeudi et ses « mois »
 * en blocs de 30 jours : ces deux intervalles sont construits avec ses bougies journalières,
 * alignées sur 00:00 UTC, comme sur les autres plateformes.
 */
export async function fetchChartCandles(
  coin: string,
  interval: Interval,
  count: number,
  options: RestOptions = {},
): Promise<Candle[]> {
  if (!isCalendarInterval(interval)) return fetchCandles(coin, interval, count, options);
  const now = options.now ?? Date.now();
  const start = periodStart(now, interval, 1 - count);
  const days = await fetchCandles(
    coin,
    '1d',
    Math.ceil((now - start) / INTERVAL_MS['1d']),
    options,
  );
  return groupDailyCandles(mergeCandles([], days), interval).slice(-count);
}

/** Semaine ou mois en cours, recalculé à chaque mise à jour de la bougie du jour. */
export class HyperliquidCalendarStream implements MarketStream {
  private readonly stream: HyperliquidStream;
  private readonly controller = new AbortController();
  private days: readonly Candle[] = [];
  /** Vrai quand les jours écoulés de la période sont connus : rien n'est émis avant. */
  private ready = false;
  private lastTry = 0;

  constructor(
    private readonly opts: Omit<HlStreamOptions, 'interval'> & {
      interval: CalendarInterval;
      fetchImpl?: typeof fetch;
    },
    private readonly handlers: HlStreamHandlers,
  ) {
    this.stream = new HyperliquidStream(
      { ...opts, interval: '1d' },
      {
        ...handlers,
        onCandle: (day) => {
          this.days = mergeCandle(this.days, day);
          if (this.ready) this.emit();
          else if (Date.now() - this.lastTry > RETRY_MS) void this.load();
        },
        onReconnected: () => {
          this.ready = false;
          void this.load();
          handlers.onReconnected?.();
        },
      },
    );
  }

  start(): void {
    void this.load();
    this.stream.start();
  }

  close(): void {
    this.controller.abort();
    this.stream.close();
  }

  private async load(): Promise<void> {
    this.lastTry = Date.now();
    const { signal } = this.controller;
    const { fetchImpl } = this.opts;
    try {
      const days = await fetchCandles(this.opts.coin, '1d', CURRENT_DAYS, {
        signal,
        ...(fetchImpl ? { fetchImpl } : {}),
      });
      if (signal.aborted) return;
      // Les jours reçus en direct sont plus frais que la réponse REST.
      this.days = mergeCandles(days, this.days).slice(-CURRENT_DAYS);
      this.ready = true;
      this.emit();
    } catch {
      // Nouvel essai à une prochaine bougie reçue.
    }
  }

  private emit(): void {
    const current = groupDailyCandles(this.days, this.opts.interval).at(-1);
    if (current) this.handlers.onCandle?.(current);
  }
}

export function openHyperliquidStream(
  opts: HlStreamOptions,
  handlers: HlStreamHandlers,
): MarketStream {
  const { interval } = opts;
  return isCalendarInterval(interval)
    ? new HyperliquidCalendarStream({ ...opts, interval }, handlers)
    : new HyperliquidStream(opts, handlers);
}
