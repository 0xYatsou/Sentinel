import { useCallback, useEffect, useRef, useState } from 'react';
import {
  OKX_OI_RELAY,
  fetchFundingPayments,
  fetchOpenInterestHistory,
  type OiHistoryExchange,
} from '@sentinel/adapters';
import {
  syncPriceOi,
  type ExchangeId,
  type FundingPayment,
  type PriceOiPoint,
} from '@sentinel/core';
import { sourceFor } from './sources.ts';

export const PERIODS = ['7d', '30d'] as const;
export type Period = (typeof PERIODS)[number];

export type Loaded<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

/** Une barre de funding par heure au plus, un relevé d'Open Interest par heure. */
const REFRESH_MS = 5 * 60_000;

interface Entry<T> {
  id: string;
  state: Loaded<T>;
  at: number;
  /** Dernière actualisation en échec : `state` garde les relevés précédents. */
  failed: boolean;
}

export interface History<T> {
  state: Loaded<T>;
  failed: boolean;
  retry: () => void;
}

/**
 * Charge la clé affichée, puis l'actualise. Rien n'est demandé tant que `enabled` est faux ;
 * une réponse tardive de l'ancienne clé est ignorée.
 */
function useLoaded<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
  enabled: boolean,
): History<T> {
  const [attempt, setAttempt] = useState(0);
  const id = `${key}#${attempt}`;
  const [entry, setEntry] = useState<Entry<T> | null>(null);
  const last = useRef<{ id: string; at: number } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      if (!document.hidden) {
        let next: Entry<T>;
        try {
          const data = await load(signal);
          next = { id, state: { status: 'ready', data }, at: Date.now(), failed: false };
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Erreur inconnue';
          next = { id, state: { status: 'error', message }, at: Date.now(), failed: true };
        }
        if (signal.aborted) return;
        last.current = { id, at: next.at };
        setEntry((old) =>
          next.failed && old?.id === id && old.state.status === 'ready'
            ? { ...old, failed: true }
            : next,
        );
      }
      timer = setTimeout(() => void run(), REFRESH_MS);
    };
    // Retour sur l'onglet : un relevé récent n'est pas redemandé.
    const age = last.current?.id === id ? Date.now() - last.current.at : REFRESH_MS;
    timer = setTimeout(() => void run(), Math.max(0, REFRESH_MS - age));
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, load, enabled]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const current = entry?.id === id ? entry : null;
  return {
    state: current?.state ?? { status: 'loading' },
    failed: current?.failed ?? false,
    retry,
  };
}

export function useFundingHistory(
  exchange: ExchangeId,
  coin: string,
  period: Period,
  enabled: boolean,
) {
  const load = useCallback(
    (signal: AbortSignal): Promise<FundingPayment[]> =>
      fetchFundingPayments(exchange, coin, period === '7d' ? 7 : 30, { signal }),
    [exchange, coin, period],
  );
  return useLoaded(`${exchange}:${coin}:${period}`, load, enabled);
}

/** Relevés demandés : un par heure sur 7 jours, un toutes les 4 h sur 30 jours. */
export const OI_SAMPLES: Record<Period, { interval: '1h' | '4h'; count: number }> = {
  '7d': { interval: '1h', count: 168 },
  '30d': { interval: '4h', count: 180 },
};

export function usePriceOi(
  exchange: OiHistoryExchange,
  coin: string,
  period: Period,
  enabled: boolean,
) {
  const load = useCallback(
    async (signal: AbortSignal): Promise<PriceOiPoint[]> => {
      const { interval, count } = OI_SAMPLES[period];
      const [samples, candles] = await Promise.all([
        fetchOpenInterestHistory(exchange, coin, interval, count, {
          signal,
          okxBase: OKX_OI_RELAY,
        }),
        // Quelques bougies de plus : celle en cours et le décalage de publication.
        sourceFor(exchange, 'perp').fetchCandles(coin, interval, count + 5, { signal }),
      ]);
      return syncPriceOi(samples, candles);
    },
    [exchange, coin, period],
  );
  return useLoaded(`${exchange}:${coin}:${period}`, load, enabled);
}
