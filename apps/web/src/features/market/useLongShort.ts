import { useEffect, useState } from 'react';
import type { Interval } from '@sentinel/core';
import {
  OKX_RATIO_RELAY,
  fetchLongShort,
  type RatioExchange,
  type RatioSet,
} from '@sentinel/adapters';

export interface RatiosState {
  data: RatioSet | null;
  error: string | null;
  loading: boolean;
}

const REFRESH_MS = 60_000;

/** Ratios long/short publiés par une plateforme, rafraîchis chaque minute. */
export function useLongShort(
  exchange: RatioExchange,
  coin: string,
  interval: Interval,
  /** Faux dans un onglet masqué : rien n'est demandé. */
  enabled: boolean,
): RatiosState {
  const key = `${exchange}:${coin}:${interval}`;
  const [state, setState] = useState<RatiosState & { key: string }>({
    key,
    data: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const load = () =>
      fetchLongShort(exchange, coin, interval, {
        signal: controller.signal,
        okxBase: OKX_RATIO_RELAY,
      })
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
  }, [exchange, coin, interval, key, enabled]);

  return state.key === key ? state : { data: null, error: null, loading: true };
}
