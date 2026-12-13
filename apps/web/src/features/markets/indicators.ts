import { DAILY_SERIES, type ChangeMode, type DailySeriesId, type HistoryId } from '@sentinel/core';
import { formatAmount, formatCompact, formatPct, formatSigned } from '../market/format.ts';

/** Indicateurs ouvrables ; la dominance vient des relevés gardés sur l'appareil. */
export type IndicatorId = HistoryId | 'dominance';

export interface Indicator {
  title: string;
  unit: string;
  change: ChangeMode;
  format: (value: number) => string;
  /** Origine exacte de la courbe, surtout si elle diffère de la valeur de la tuile. */
  note: string;
  source: { name: string; url: string };
  /** Relevés horodatés dans la journée, et non une valeur par jour. */
  intraday: boolean;
}

const two = (v: number) => formatAmount(v);
const four = (v: number) => formatAmount(v, 4);
const whole = (v: number) => formatAmount(v, 0);

const SPECIAL: Record<Exclude<IndicatorId, DailySeriesId>, Indicator> = {
  gold: {
    title: 'Or tokenisé PAXG',
    unit: 'USDC',
    change: 'percent',
    format: two,
    note: 'Clôtures du perpétuel PAXG, un jeton adossé à une once d’or. Son prix peut s’écarter de l’or XAU/USD de la tuile, dont l’historique n’est pas en accès libre.',
    source: { name: 'Hyperliquid', url: 'https://app.hyperliquid.xyz/trade/PAXG' },
    intraday: false,
  },
  btcCap: {
    title: 'Capitalisation du Bitcoin',
    unit: 'USD',
    change: 'percent',
    format: formatCompact,
    note: 'Bitcoin seul : l’historique de la capitalisation crypto totale est payant.',
    source: { name: 'CoinGecko', url: 'https://www.coingecko.com/en/coins/bitcoin' },
    intraday: false,
  },
  dominance: {
    title: 'Dominance BTC',
    unit: '%',
    change: 'points',
    format: two,
    note: 'Relevés gardés sur cet appareil pendant que SENTINEL est ouvert, au plus un toutes les 15 min, pendant 90 jours. L’historique complet est payant.',
    source: { name: 'CoinGecko', url: 'https://www.coingecko.com/en/charts' },
    intraday: true,
  },
  sentiment: {
    title: 'Sentiment crypto',
    unit: '/ 100',
    change: 'points',
    format: whole,
    note: 'Fear & Greed Index quotidien : 0 pour la peur extrême, 100 pour l’avidité extrême.',
    source: {
      name: 'Alternative.me',
      url: 'https://alternative.me/crypto/fear-and-greed-index/',
    },
    intraday: false,
  },
};

const isSpecial = (id: IndicatorId): id is keyof typeof SPECIAL => id in SPECIAL;

export function indicator(id: IndicatorId): Indicator {
  if (isSpecial(id)) return SPECIAL[id];
  const s = DAILY_SERIES[id];
  return {
    title: s.label,
    unit: s.unit,
    change: s.change,
    format: id === 'eurusd' ? four : two,
    note: 'Valeurs journalières officielles, publiées avec un à plusieurs jours de retard.',
    source: { name: 'FRED', url: `https://fred.stlouisfed.org/series/${s.fred}` },
    intraday: false,
  };
}

export function formatChange(change: number, mode: ChangeMode): string {
  if (mode === 'percent') return formatPct(change);
  return mode === 'basisPoints'
    ? `${formatSigned(change, 0)} pb`
    : `${formatSigned(change, 2)} pts`;
}
