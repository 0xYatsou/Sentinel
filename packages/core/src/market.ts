/** Types de marché communs à tous les adaptateurs. */

export type ExchangeId = 'hyperliquid' | 'binance' | 'bybit' | 'okx' | 'bitget';

/** Noms affichés des plateformes. */
export const EXCHANGE_NAMES: Record<ExchangeId, string> = {
  hyperliquid: 'Hyperliquid',
  binance: 'Binance',
  bybit: 'Bybit',
  okx: 'OKX',
  bitget: 'Bitget',
};
export type MarketKind = 'perp' | 'spot';

/** Devise de cotation : ne jamais confondre USD, USDC et USDT. */
export type QuoteCurrency = 'USD' | 'USDC' | 'USDT';

/**
 * Nature d'un prix affiché :
 * - last : dernier échange (bougies) ;
 * - mark : prix de marque utilisé pour la marge ;
 * - index : prix indice / oracle agrégé de plusieurs places.
 */
export type PriceKind = 'last' | 'mark' | 'index';

export const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M'] as const;
export type Interval = (typeof INTERVALS)[number];

/** Noms affichés des intervalles : « 1m » et « 1M » se confondraient. */
export const INTERVAL_LABEL: Record<Interval, string> = {
  '1m': '1 min',
  '5m': '5 min',
  '15m': '15 min',
  '1h': '1 h',
  '4h': '4 h',
  '1d': '1 jour',
  '1w': '1 semaine',
  '1M': '1 mois',
};

/** Intervalles prioritaires du cahier des charges. */
export const PRIORITY_INTERVALS: readonly Interval[] = ['5m', '15m', '1h', '4h', '1d'];

const MINUTE = 60_000;
export const INTERVAL_MS: Record<Exclude<Interval, '1M'>, number> = {
  '1m': MINUTE,
  '5m': 5 * MINUTE,
  '15m': 15 * MINUTE,
  '1h': 60 * MINUTE,
  '4h': 240 * MINUTE,
  '1d': 1440 * MINUTE,
  '1w': 7 * 1440 * MINUTE,
};

export interface Instrument {
  exchange: ExchangeId;
  /** Symbole natif de la plateforme (ex. « BTC » sur Hyperliquid). */
  symbol: string;
  /** Actif de base affiché (ex. « BTC »). */
  base: string;
  quote: QuoteCurrency;
  kind: MarketKind;
}

export interface Candle {
  /** Heure d'ouverture, ms UTC : clé de dédoublonnage. */
  openTime: number;
  /** Heure de clôture, ms UTC (incluse). */
  closeTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Volume en actif de base. */
  volume: number;
}

export function instrumentKey(i: Instrument): string {
  return `${i.exchange}:${i.kind}:${i.symbol}`;
}

export function instrumentLabel(i: Instrument): string {
  return `${i.base} · ${i.kind === 'perp' ? 'Perpétuel' : 'Spot'} · ${EXCHANGE_NAMES[i.exchange]}`;
}
