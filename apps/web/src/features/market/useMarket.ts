import { useEffect, useRef, useState } from 'react';
import {
  CHART_HISTORY_BARS,
  candleCloseTime,
  mergeCandle,
  mergeCandles,
  type Candle,
  type Interval,
} from '@sentinel/core';
import type { DerivativesSnapshot, MarketSource, RealizedFunding } from '@sentinel/adapters';

export type FeedState = 'idle' | 'loading' | 'live' | 'reconnecting' | 'stale' | 'error';

export interface MarketState {
  source: MarketSource;
  coin: string;
  interval: Interval;
  candles: readonly Candle[];
  snapshot: DerivativesSnapshot | null;
  realizedFunding: RealizedFunding | null;
  feed: FeedState;
  error: string | null;
  /** Horodatage local du dernier message reçu. */
  lastUpdate: number | null;
}

/** Bougies affichées après le préchauffage des EMA. */
/** Au-delà de ce silence, le flux est déclaré périmé. */
const STALE_AFTER_MS = 90_000;

const empty = (source: MarketSource, coin: string, interval: Interval): MarketState => ({
  source,
  coin,
  interval,
  candles: [],
  snapshot: null,
  realizedFunding: null,
  feed: 'loading',
  error: null,
  lastUpdate: null,
});

const same = (s: MarketState, src: MarketSource, coin: string, interval: Interval) =>
  s.source === src && s.coin === coin && s.interval === interval;

/**
 * Historique REST puis WebSocket pour la bougie en cours, quel que soit l'exchange.
 * Chaque changement d'exchange, d'actif ou d'intervalle ouvre une « génération » :
 * toute réponse ou message d'une génération précédente est ignoré, et l'ancien
 * abonnement est fermé.
 */
export function useMarket(source: MarketSource, coin: string, interval: Interval): MarketState {
  const [state, setState] = useState<MarketState>(() => empty(source, coin, interval));
  const generation = useRef(0);

  useEffect(() => {
    const gen = ++generation.current;
    const current = () => gen === generation.current;
    const controller = new AbortController();
    const { signal } = controller;

    const patch = (fn: (s: MarketState) => Partial<MarketState>) => {
      if (!current()) return;
      setState((prev) => {
        const s = same(prev, source, coin, interval) ? prev : empty(source, coin, interval);
        return { ...s, ...fn(s) };
      });
    };
    const fail = (err: unknown) => {
      if (signal.aborted || !current()) return;
      patch(() => ({
        feed: 'error',
        error: err instanceof Error ? err.message : 'Erreur inconnue',
      }));
    };
    const mergeSnapshot = (p: Partial<DerivativesSnapshot>) =>
      patch((s) => ({
        snapshot: s.snapshot ? { ...s.snapshot, ...p } : isFull(p) ? p : null,
        lastUpdate: Date.now(),
      }));

    /** Dernière bougie connue : mesure ce qui manque après une coupure. */
    let lastOpen = 0;
    const stream = source.openStream(coin, interval, {
      onCandle: (c) => {
        lastOpen = Math.max(lastOpen, c.openTime);
        patch((s) => ({ candles: mergeCandle(s.candles, c), lastUpdate: Date.now() }));
      },
      onSnapshot: mergeSnapshot,
      onState: (st) => {
        if (st === 'live')
          patch((s) => ({ feed: 'live', error: s.feed === 'error' ? null : s.error }));
        else if (st === 'reconnecting') patch(() => ({ feed: 'reconnecting' }));
      },
      onReconnected: () => {
        // Rattrapage des bougies manquées pendant la coupure. Une nuit de veille dépasse
        // l'historique en 1 min : la série est alors remplacée, sinon elle garderait un trou.
        const step = candleCloseTime(lastOpen, interval) + 1 - lastOpen;
        const missed = Math.ceil((Date.now() - lastOpen) / step) + 1;
        const replace = missed > CHART_HISTORY_BARS;
        source
          .fetchCandles(coin, interval, Math.min(CHART_HISTORY_BARS, Math.max(50, missed)), {
            signal,
          })
          .then((cs) => patch((s) => ({ candles: replace ? cs : mergeCandles(s.candles, cs) })))
          .catch(fail);
      },
    });

    (async () => {
      try {
        const [candles, snapshot, realized] = await Promise.all([
          source.fetchCandles(coin, interval, CHART_HISTORY_BARS, { signal }),
          source.derivatives?.fetchSnapshot(coin, { signal }) ?? null,
          source.derivatives?.fetchRealizedFunding(coin, { signal }).catch(() => null) ?? null,
        ]);
        if (!current()) return;
        lastOpen = Math.max(lastOpen, candles.at(-1)?.openTime ?? 0);
        patch((s) => ({
          candles: mergeCandles(candles, s.candles),
          snapshot: snapshot && s.snapshot ? { ...snapshot, ...pickLive(s.snapshot) } : snapshot,
          realizedFunding: realized,
          lastUpdate: Date.now(),
          error: null,
        }));
        stream.start();
      } catch (err) {
        fail(err);
      }
    })();

    // Données absentes du flux (OI, 24 h) : rafraîchies par REST.
    const derivatives = source.derivatives;
    const poll =
      derivatives?.snapshotPollMs &&
      setInterval(() => {
        derivatives
          .fetchSnapshot(coin, { signal })
          .then((snap) =>
            patch((s) => ({
              snapshot: s.snapshot ? { ...snap, ...pickLive(s.snapshot) } : snap,
            })),
          )
          .catch(() => undefined);
      }, derivatives.snapshotPollMs);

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
      if (poll) clearInterval(poll);
      stream.close();
    };
  }, [source, coin, interval]);

  // Pendant le changement de marché, n'expose jamais les données de l'ancien.
  return same(state, source, coin, interval) ? state : empty(source, coin, interval);
}

/** Valeurs du flux temps réel, plus fraîches que le REST. */
function pickLive(s: DerivativesSnapshot): Partial<DerivativesSnapshot> {
  return {
    markPx: s.markPx,
    indexPx: s.indexPx,
    fundingRate: s.fundingRate,
    nextFundingTime: s.nextFundingTime,
  };
}

function isFull(p: Partial<DerivativesSnapshot>): p is DerivativesSnapshot {
  return p.fundingIntervalHours !== undefined && p.markPx !== undefined;
}
