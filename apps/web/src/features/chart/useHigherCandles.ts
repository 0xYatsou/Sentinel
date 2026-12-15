import { useEffect, useState } from 'react';
import { CHART_HISTORY_BARS, type Candle, type Interval } from '@sentinel/core';
import type { MarketSource } from '@sentinel/adapters';

const REFRESH_MS = 60_000;

/**
 * Bougies d'une unité supérieure, relues chaque minute, pour les filtres de tendance des
 * indicateurs (même plateforme, même marché). `null` tant qu'elles manquent.
 */
export function useHigherCandles(
  source: MarketSource,
  coin: string,
  interval: Interval,
  enabled: boolean,
): { candles: readonly Candle[] | null; failed: boolean } {
  const key = `${source.exchange}:${source.kind}:${coin}:${interval}`;
  const [state, setState] = useState<{ key: string; candles: Candle[] | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const run = () =>
      source
        .fetchCandles(coin, interval, CHART_HISTORY_BARS, { signal: controller.signal })
        .then((candles) => setState({ key, candles }))
        .catch(() => {
          if (!controller.signal.aborted) setState({ key, candles: null });
        });
    void run();
    const id = setInterval(() => void run(), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [source, coin, interval, enabled, key]);

  if (!enabled || state?.key !== key) return { candles: null, failed: false };
  return { candles: state.candles, failed: state.candles === null };
}
