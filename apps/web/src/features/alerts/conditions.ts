import {
  ALERT_RATIO_SOURCES,
  type AlertCondition,
  type AlertConditionType,
  type AlertMarket,
  type AlertPriority,
} from '@sentinel/core';

export const CONDITION_TYPES: readonly AlertConditionType[] = [
  'cross',
  'alignment',
  'price',
  'level',
  'volume',
  'funding',
  'openInterest',
  'ratio',
  'session',
  'macro',
  'news',
  'briefing',
];
export const CONDITION_LABEL: Record<AlertConditionType, string> = {
  cross: 'Croisement EMA 9/26',
  alignment: 'Alignement des EMA',
  price: 'Prix',
  level: 'Niveau de prix',
  volume: 'Volume',
  funding: 'Funding',
  openInterest: 'Open Interest',
  ratio: 'Ratio long/short',
  session: 'Ouverture, clôture de Bourse',
  macro: 'Annonce macro',
  news: 'Actualité officielle',
  briefing: 'Briefing de New York',
};

/** Couleur d'appoint : le nom de la priorité est toujours écrit. */
export const PRIORITY_TONE: Record<AlertPriority, string> = {
  info: 'text-muted',
  watch: 'text-text',
  important: 'text-warn',
  critical: 'text-down',
};

/** Condition de départ d'un type ; un seuil de prix est laissé vide, à saisir. */
export function blankCondition(
  type: AlertConditionType,
  market: AlertMarket | null,
): AlertCondition {
  switch (type) {
    case 'cross':
      return { type, interval: '1h', direction: 'any' };
    case 'alignment':
      return { type, intervals: ['1h', '4h'], direction: 'any' };
    case 'price':
      return { type, side: 'above', value: Number.NaN };
    case 'level':
      return { type, level: 'prevDayHigh', side: 'above' };
    case 'volume':
      return { type, interval: '1h', multiple: 3 };
    case 'funding':
      return { type, side: 'above', percent: 0.05 };
    case 'openInterest':
      return { type, move: 'any', percent: 5, hours: 4 };
    case 'ratio': {
      const own = ALERT_RATIO_SOURCES.find((s) => s === market?.exchange);
      return { type, source: own ?? 'binance', side: 'above', value: 2 };
    }
    case 'session':
      return { type, venue: 'newYork', event: 'open', before: 10 };
    case 'macro':
      return { type, impact: 'high', before: 15 };
    case 'news':
      return { type, category: 'centralBanks' };
    case 'briefing':
      return { type };
  }
}
