import { useEffect, useState } from 'react';
import type { Interval } from '@sentinel/core';
import { binance } from '@sentinel/adapters';

export interface RatiosState {
  data: binance.BinanceRatios | null;
  error: string | null;
  loading: boolean;
}

const REFRESH_MS = 60_000;

/** Ratios long/short Binance : statistiques publiées par période, rafraîchies chaque minute. */
export function useBinanceRatios(coin: string, interval: Interval): RatiosState {
  const period = binance.ratioPeriodFor(interval);
  const key = `${coin}:${period}`;
  const [state, setState] = useState<RatiosState & { key: string }>({
    key,
    data: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      binance
        .fetchRatios(coin, period, { signal: controller.signal })
        .then((data) => setState({ key, data, error: null, loading: false }))
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setState((s) => ({
            key,
            data: s.key === key ? s.data : null,
            error: err instanceof Error ? err.message : 'Erreur inconnue',
            loading: false,
          }));
        });
    void load();
    const id = setInterval(() => void load(), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [coin, period, key]);

  return state.key === key ? state : { data: null, error: null, loading: true };
}
