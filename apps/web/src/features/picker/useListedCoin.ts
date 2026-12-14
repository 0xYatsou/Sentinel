import { useEffect, useEffectEvent } from 'react';
import { fetchMarkets } from '@sentinel/adapters';
import type { ExchangeId, MarketKind } from '@sentinel/core';
import { sourceFor } from '../market/sources.ts';

/**
 * Vérifie qu'un actif existe sur la plateforme affichée : « 1000PEPE » sur Binance s'appelle
 * « kPEPE » sur Hyperliquid. Sans réponse de la plateforme, rien n'est conclu.
 */
export function useListedCoin(
  exchange: ExchangeId,
  kind: MarketKind,
  coin: string,
  onMissing: (coin: string) => void,
) {
  const missing = useEffectEvent(onMissing);
  useEffect(() => {
    if (sourceFor(exchange, kind).coins.includes(coin)) return;
    const controller = new AbortController();
    fetchMarkets(exchange, kind, { signal: controller.signal }).then(
      ({ markets, failed }) => {
        if (controller.signal.aborted || failed.length > 0) return;
        if (!markets.some((m) => m.coin === coin)) missing(coin);
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [exchange, kind, coin]);
}
