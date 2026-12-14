import type {
  Candle,
  ExchangeId,
  Instrument,
  Interval,
  MarketKind,
  QuoteCurrency,
} from '@sentinel/core';
import type { StreamState } from './ws.ts';

/** Instantané des dérivés, homogène entre plateformes. Les unités sont explicites. */
export interface DerivativesSnapshot {
  /** Prix de marque, en devise de cotation. */
  markPx: number;
  /** Prix indice / oracle, en devise de cotation. */
  indexPx: number;
  /** Funding estimé pour la période en cours, par période native (fraction). */
  fundingRate: number;
  fundingIntervalHours: number;
  /** Prochain paiement (ms UTC). */
  nextFundingTime: number;
  /** Open Interest en actif de base. */
  openInterest: number | null;
  /** Variation sur 24 h glissantes (fraction) et sa base de calcul. */
  change24h: number | null;
  change24hBasis: string;
  /** Volume 24 h en devise de cotation. */
  volume24hQuote: number | null;
}

export interface RealizedFunding {
  rate: number;
  time: number;
}

export interface StreamHandlers {
  onCandle?: (candle: Candle) => void;
  onSnapshot?: (patch: Partial<DerivativesSnapshot>) => void;
  onState?: (state: StreamState, detail?: string) => void;
  onReconnected?: () => void;
}

export interface MarketStream {
  start(): void;
  close(): void;
}

interface Opts {
  signal?: AbortSignal | undefined;
}

/** Données propres aux perpétuels : absentes en spot. */
export interface DerivativesApi {
  fetchSnapshot(coin: string, opts?: Opts): Promise<DerivativesSnapshot>;
  fetchRealizedFunding(coin: string, opts?: Opts): Promise<RealizedFunding | null>;
  /** Rafraîchissement REST des données absentes du flux (OI, 24 h), ou null. */
  snapshotPollMs: number | null;
}

/** Interface commune des adaptateurs d'exchange. */
export interface MarketSource {
  exchange: ExchangeId;
  kind: MarketKind;
  label: string;
  quote: QuoteCurrency;
  coins: readonly string[];
  /** Remplace `coins` quand la plateforme propose une liste ouverte. */
  accepts?: (coin: string) => boolean;
  intervals: readonly Interval[];
  instrument(coin: string): Instrument;
  fetchCandles(coin: string, interval: Interval, count: number, opts?: Opts): Promise<Candle[]>;
  openStream(coin: string, interval: Interval, handlers: StreamHandlers): MarketStream;
  /** Funding, OI, mark… : null pour un marché spot. */
  derivatives: DerivativesApi | null;
}
