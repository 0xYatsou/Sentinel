import { useEffect, useState } from 'react';
import {
  dailyMarketsSchema,
  liveMarketsSchema,
  type DailyMarkets,
  type LiveMarkets,
} from '@sentinel/adapters/markets';

export interface Polled<T> {
  data: T | null;
  /** Dernière tentative en échec : `data` peut alors être ancienne. */
  error: boolean;
}

const LIVE_MS = 60_000;
const DAILY_MS = 60 * 60_000;
const RETRY_MS = 5 * 60_000;

/** Interroge régulièrement une route du service et garde la dernière réponse valide. */
function usePolled<T>(
  url: string,
  parse: (raw: unknown) => T,
  everyMs: number,
  complete: (data: T) => boolean,
): Polled<T> {
  const [state, setState] = useState<Polled<T>>({ data: null, error: false });
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      let data: T | null = null;
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (res.ok) data = parse(await res.json());
      } catch {
        // Service injoignable ou réponse invalide : signalé par `error`.
      }
      if (controller.signal.aborted) return;
      const next = data;
      setState((prev) => (next ? { data: next, error: false } : { data: prev.data, error: true }));
      timer = setTimeout(
        () => void load(),
        next && complete(next) ? everyMs : Math.min(everyMs, RETRY_MS),
      );
    };
    // Différé d'un tour : un montage aussitôt annulé (mode strict de React) n'envoie rien.
    timer = setTimeout(() => void load(), 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, parse, everyMs, complete]);
  return state;
}

const parseLive = (raw: unknown): LiveMarkets => liveMarketsSchema.parse(raw);
const parseDaily = (raw: unknown): DailyMarkets => dailyMarketsSchema.parse(raw);

const always = () => true;
const allSeries = (d: DailyMarkets) => d.failed.length === 0;

export const useLiveMarkets = () => usePolled('/api/markets/live', parseLive, LIVE_MS, always);
export const useDailyMarkets = () =>
  usePolled('/api/markets/daily', parseDaily, DAILY_MS, allSeries);
