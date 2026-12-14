import { useEffect, useState } from 'react';
import { LIQUIDATION_WINDOWS } from '@sentinel/core';
import {
  LIQUIDATION_COINS,
  fetchLatestMarketLiquidation,
  fetchMarketLiquidations,
  type LiquidationWindowId,
  type VenueLiquidations,
} from '@sentinel/adapters';

const REFRESH_MS = 60_000;
/** Premier relevé plus lent que cela : le secours s'affiche en attendant le total du marché. */
const PATIENCE_MS = 6_000;
/** Sans liquidation nouvelle depuis ce délai sur tout le marché, la collecte est arrêtée. */
const STALE_MS = 10 * 60_000;

export interface MarketLiquidations {
  at: number;
  windows: Record<
    LiquidationWindowId,
    { all: VenueLiquidations[]; coins: Record<string, VenueLiquidations[]> }
  >;
}

async function readWindow(range: LiquidationWindowId, signal: AbortSignal) {
  const [all, ...coins] = await Promise.all([
    fetchMarketLiquidations(range, null, { signal }),
    ...LIQUIDATION_COINS.map((c) => fetchMarketLiquidations(range, c, { signal })),
  ]);
  return {
    all,
    coins: Object.fromEntries(LIQUIDATION_COINS.map((c, i) => [c, coins[i] ?? []])),
  };
}

/** Liquidations de tout le marché, relevées d'un bloc chaque minute. */
export function useMarketLiquidations() {
  const [state, setState] = useState<{ data: MarketLiquidations | null; failed: boolean }>({
    data: null,
    failed: false,
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      if (!document.hidden) {
        try {
          const [latest, entries] = await Promise.all([
            fetchLatestMarketLiquidation({ signal }),
            Promise.all(
              LIQUIDATION_WINDOWS.map(async (w) => [w.id, await readWindow(w.id, signal)] as const),
            ),
          ]);
          if (Date.now() - latest > STALE_MS) throw new Error('collecte arrêtée');
          const windows = Object.fromEntries(entries) as MarketLiquidations['windows'];
          if (!signal.aborted) setState({ data: { at: Date.now(), windows }, failed: false });
        } catch {
          // Le dernier relevé complet reste affiché, puis le secours prend le relais.
          if (!signal.aborted) setState((s) => ({ ...s, failed: true }));
        }
      }
      if (!signal.aborted) timer = setTimeout(() => void run(), REFRESH_MS);
    };
    timer = setTimeout(() => void run(), 0);
    const patience = setTimeout(
      () => setState((s) => (s.data ? s : { ...s, failed: true })),
      PATIENCE_MS,
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(patience);
    };
  }, []);

  return state;
}
