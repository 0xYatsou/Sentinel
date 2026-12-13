import { useEffect, useRef, useState } from 'react';
import {
  EMA_WARMUP_BARS,
  mergeCandles,
  mergeCandle,
  type Candle,
  type Interval,
} from '@sentinel/core';
import { hyperliquid } from '@sentinel/adapters';

export type FeedState = 'idle' | 'loading' | 'live' | 'reconnecting' | 'stale' | 'error';

export interface MarketState {
  coin: string;
  interval: Interval;
  candles: readonly Candle[];
  ctx: hyperliquid.HlAssetCtx | null;
  /** Dernier funding réalisé (historique). */
  lastRealizedFunding: { rate: number; time: number } | null;
  feed: FeedState;
  error: string | null;
  /** Horodatage local du dernier message reçu. */
  lastUpdate: number | null;
}

/** Bougies affichées après le préchauffage des EMA. */
const DISPLAY_BARS = 500;
/** Au-delà de ce silence, le flux est déclaré périmé. */
const STALE_AFTER_MS = 90_000;

const empty = (coin: string, interval: Interval): MarketState => ({
  coin,
  interval,
  candles: [],
  ctx: null,
  lastRealizedFunding: null,
  feed: 'loading',
  error: null,
  lastUpdate: null,
});

/**
 * Historique REST puis WebSocket pour la bougie en cours.
 * Chaque changement d'actif ou d'intervalle ouvre une « génération » : toute réponse
 * ou message d'une génération précédente est ignoré, et l'ancien abonnement est fermé.
 */
export function useHyperliquidMarket(coin: string, interval: Interval): MarketState {
  const [state, setState] = useState<MarketState>(() => empty(coin, interval));
  const generation = useRef(0);

  useEffect(() => {
    const gen = ++generation.current;
    const current = () => gen === generation.current;
    const controller = new AbortController();
    const { signal } = controller;
    const patch = (fn: (s: MarketState) => Partial<MarketState>) => {
      if (!current()) return;
      setState((prev) => {
        // Repart d'un état vide si l'état stocké concerne un autre marché.
        const s = prev.coin === coin && prev.interval === interval ? prev : empty(coin, interval);
        return { ...s, ...fn(s) };
      });
    };

    const fail = (err: unknown) => {
      if (signal.aborted || !current()) return;
      const message = err instanceof Error ? err.message : 'Erreur inconnue';
      patch(() => ({ feed: 'error', error: message }));
    };

    const stream = new hyperliquid.HyperliquidStream(
      { coin, interval },
      {
        onCandle: (c) =>
          patch((s) => ({ candles: mergeCandle(s.candles, c), lastUpdate: Date.now() })),
        onContext: (ctx) => patch(() => ({ ctx, lastUpdate: Date.now() })),
        onState: (st) => {
          if (st === 'live') patch(() => ({ feed: 'live', error: null }));
          else if (st === 'reconnecting') patch(() => ({ feed: 'reconnecting' }));
        },
        onReconnected: () => {
          // Rattrapage des bougies manquées pendant la coupure.
          hyperliquid
            .fetchCandles(coin, interval, 50, { signal })
            .then((cs) => patch((s) => ({ candles: mergeCandles(s.candles, cs) })))
            .catch(fail);
        },
      },
    );

    (async () => {
      try {
        const [candles, ctxs, funding] = await Promise.all([
          hyperliquid.fetchCandles(coin, interval, EMA_WARMUP_BARS + DISPLAY_BARS, { signal }),
          hyperliquid.fetchAssetContexts({ signal }),
          hyperliquid.fetchFundingHistory(coin, Date.now() - 6 * 3_600_000, { signal }),
        ]);
        if (!current()) return;
        const lastFunding = funding.at(-1);
        patch((s) => ({
          candles: mergeCandles(candles, s.candles),
          ctx: ctxs.get(coin) ?? null,
          lastRealizedFunding: lastFunding
            ? { rate: lastFunding.fundingRate, time: lastFunding.time }
            : null,
          lastUpdate: Date.now(),
          error: ctxs.has(coin) ? null : `Instrument ${coin} introuvable sur Hyperliquid`,
        }));
        stream.start();
      } catch (err) {
        fail(err);
      }
    })();

    const staleTimer = setInterval(() => {
      patch((s) =>
        s.feed === 'live' && s.lastUpdate && Date.now() - s.lastUpdate > STALE_AFTER_MS
          ? { feed: 'stale' }
          : {},
      );
    }, 10_000);

    return () => {
      controller.abort();
      clearInterval(staleTimer);
      stream.close();
    };
  }, [coin, interval]);

  // Pendant le changement de marché, n'expose jamais les données de l'ancien.
  return state.coin === coin && state.interval === interval ? state : empty(coin, interval);
}
