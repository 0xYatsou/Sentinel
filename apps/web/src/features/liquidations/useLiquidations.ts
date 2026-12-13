import { useEffect, useState } from 'react';
import {
  LIQUIDATION_COINS,
  LIQUIDATION_SOURCES,
  fetchLiquidations,
  type LiquidationBook,
  type LiquidationSource,
} from '@sentinel/adapters';

const REFRESH_MS = 60_000;

type Coin = (typeof LIQUIDATION_COINS)[number];
export type LiquidationKey = `${Coin}:${LiquidationSource}`;

export interface LiquidationState {
  books: Partial<Record<LiquidationKey, LiquidationBook>>;
  /** Dernier relevé en échec : les montants peuvent être absents ou anciens. */
  failed: readonly LiquidationKey[];
  lastRun: number | null;
}

/** Secours : OKX et Gate lus directement, complétés chaque minute tant que `enabled`. */
export function useLiquidations(enabled: boolean): LiquidationState {
  const [state, setState] = useState<LiquidationState>({ books: {}, failed: [], lastRun: null });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    const books: LiquidationState['books'] = {};
    let timer: ReturnType<typeof setTimeout> | undefined;

    const read = async (coin: Coin, source: LiquidationSource) => {
      const key: LiquidationKey = `${coin}:${source}`;
      let ok = false;
      try {
        books[key] = await fetchLiquidations(source, coin, books[key] ?? null, { signal });
        ok = true;
      } catch {
        // Signalé par `failed` ; le dernier relevé valide est conservé.
      }
      if (signal.aborted) return;
      setState((s) => {
        const others = s.failed.filter((k) => k !== key);
        return { ...s, books: { ...books }, failed: ok ? others : [...others, key] };
      });
    };
    const run = async () => {
      if (!document.hidden) {
        // Quatre lectures OKX en parallèle, espacées par page : sous sa limite de 40 par 2 s.
        await Promise.all(
          LIQUIDATION_COINS.flatMap((c) => LIQUIDATION_SOURCES.map((s) => read(c, s))),
        );
        if (signal.aborted) return;
        setState((s) => ({ ...s, lastRun: Date.now() }));
      }
      timer = setTimeout(() => void run(), REFRESH_MS);
    };
    // Différé d'un tour : un montage aussitôt annulé (mode strict de React) n'envoie rien.
    timer = setTimeout(() => void run(), 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [enabled]);

  return state;
}
