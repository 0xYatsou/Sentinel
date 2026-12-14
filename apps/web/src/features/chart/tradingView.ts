import type { ExchangeId, Interval, MarketKind } from '@sentinel/core';

/** Cadre public et gratuit de TradingView. Ni clé ni compte ; leur logo reste affiché. */
const FRAME_URL = 'https://www.tradingview-widget.com/embed-widget/advanced-chart/';

const PREFIX: Record<ExchangeId, string> = {
  hyperliquid: 'HYPERLIQUID',
  binance: 'BINANCE',
  bybit: 'BYBIT',
  okx: 'OKX',
  bitget: 'BITGET',
};

const RESOLUTION: Record<Interval, string> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '1h': '60',
  '4h': '240',
  '1d': 'D',
  '1w': 'W',
  '1M': 'M',
};

/**
 * Même marché chez TradingView : « BINANCE:BTCUSDT.P ». Nul pour les marchés d'opérateurs tiers
 * d'Hyperliquid (« xyz:NVDA »), que TradingView ne propose pas : jamais remplacés par un voisin.
 */
export function tradingViewSymbol(
  exchange: ExchangeId,
  kind: MarketKind,
  coin: string,
): string | null {
  if (!/^[A-Za-z0-9]+$/.test(coin)) return null;
  const quote = exchange === 'hyperliquid' ? 'USDC' : 'USDT';
  return `${PREFIX[exchange]}:${coin.toUpperCase()}${quote}${kind === 'perp' ? '.P' : ''}`;
}

/** Adresse du cadre : mêmes couleurs que le site, EMA 9 et 26 déjà posées. */
export function tradingViewFrame(symbol: string, interval: Interval, timezone: string): string {
  const ema = (length: number) => ({ id: 'MAExp@tv-basicstudies', inputs: { length } });
  const settings = {
    autosize: true,
    symbol,
    interval: RESOLUTION[interval],
    timezone,
    theme: 'dark',
    style: '1',
    locale: 'fr',
    // Le marché se choisit dans SENTINEL : le titre et le graphique restent d'accord.
    allow_symbol_change: false,
    hide_side_toolbar: false,
    withdateranges: true,
    save_image: true,
    backgroundColor: '#131f21',
    gridColor: 'rgba(148, 163, 166, 0.08)',
    studies: [ema(9), ema(26)],
  };
  return `${FRAME_URL}?locale=fr#${encodeURIComponent(JSON.stringify(settings))}`;
}

/** Le même marché sur le site de TradingView, où un compte gratuit enregistre les dessins. */
export const tradingViewPage = (symbol: string): string =>
  `https://fr.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`;
