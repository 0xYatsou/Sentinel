import { useCallback, useEffect, useState } from 'react';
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

/** Charge une fois par clé ; une réponse tardive de l'ancienne clé est ignorée. */
function useLoaded<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
): { state: Loaded<T>; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const id = `${key}#${attempt}`;
  const [entry, setEntry] = useState<{ id: string; state: Loaded<T> } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setEntry({ id, state: { status: 'ready', data } });
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : 'Erreur inconnue';
        setEntry({ id, state: { status: 'error', message } });
      },
    );
    return () => controller.abort();
  }, [id, load]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state: entry?.id === id ? entry.state : { status: 'loading' }, retry };
}

export function useFundingHistory(exchange: ExchangeId, coin: string, period: Period) {
  const load = useCallback(
    (signal: AbortSignal): Promise<FundingPayment[]> =>
      fetchFundingPayments(exchange, coin, period === '7d' ? 7 : 30, { signal }),
    [exchange, coin, period],
  );
  return useLoaded(`${exchange}:${coin}:${period}`, load);
}

/** Relevés demandés : un par heure sur 7 jours, un toutes les 4 h sur 30 jours. */
export const OI_SAMPLES: Record<Period, { interval: '1h' | '4h'; count: number }> = {
  '7d': { interval: '1h', count: 168 },
  '30d': { interval: '4h', count: 180 },
};

export function usePriceOi(exchange: OiHistoryExchange, coin: string, period: Period) {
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
  return useLoaded(`${exchange}:${coin}:${period}`, load);
}
