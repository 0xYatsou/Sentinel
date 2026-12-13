import { useEffect, useState } from 'react';
import {
  EMA_WARMUP_BARS,
  closedCandles,
  scanTrend,
  type Interval,
  type TrendCell,
} from '@sentinel/core';
import type { MarketSource } from '@sentinel/adapters';

export const SCAN_INTERVALS: readonly Interval[] = ['5m', '15m', '1h', '4h', '1d'];
/** Historique par cellule : préchauffage EMA + fenêtre de recherche du dernier croisement. */
const BARS = EMA_WARMUP_BARS + 140;
const REFRESH_MS = 5 * 60_000;
const CONCURRENCY = 4;

export type ScanKey = `${string}:${Interval}`;
export interface ScanResult {
  cells: Partial<Record<ScanKey, TrendCell>>;
  errors: Partial<Record<ScanKey, string>>;
  lastRun: number | null;
  running: boolean;
}

/**
 * Scanner multi-unités de temps : même moteur EMA que le graphique, sur clôtures confirmées.
 * Rafraîchi toutes les 5 minutes, requêtes limitées à 4 en parallèle.
 */
export function useScanner(source: MarketSource): ScanResult & { source: MarketSource } {
  const [state, setState] = useState<ScanResult & { source: MarketSource }>({
    source,
    cells: {},
    errors: {},
    lastRun: null,
    running: true,
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const run = async () => {
      setState((s) =>
        s.source === source
          ? { ...s, running: true }
          : { source, cells: {}, errors: {}, lastRun: null, running: true },
      );
      const jobs = source.coins.flatMap((coin) =>
        SCAN_INTERVALS.map((interval) => ({ coin, interval })),
      );
      const cells: ScanResult['cells'] = {};
      const errors: ScanResult['errors'] = {};
      let next = 0;
      const worker = async () => {
        while (next < jobs.length && !signal.aborted) {
          const job = jobs[next++];
          if (!job) break;
          const key: ScanKey = `${job.coin}:${job.interval}`;
          try {
            const candles = await source.fetchCandles(job.coin, job.interval, BARS, { signal });
            cells[key] = scanTrend(closedCandles(candles, Date.now()));
          } catch (err) {
            if (signal.aborted) return;
            errors[key] = err instanceof Error ? err.message : 'Erreur';
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      if (signal.aborted) return;
      setState({ source, cells, errors, lastRun: Date.now(), running: false });
    };

    void run();
    const id = setInterval(() => void run(), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [source]);

  return state.source === source
    ? state
    : { source, cells: {}, errors: {}, lastRun: null, running: true };
}
