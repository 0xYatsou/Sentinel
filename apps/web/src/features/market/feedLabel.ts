import type { FeedState } from './useHyperliquidMarket.ts';

export const FEED_LABEL: Record<FeedState, string> = {
  idle: 'non connecté',
  loading: 'chargement',
  live: 'en direct',
  reconnecting: 'reconnexion',
  stale: 'flux périmé',
  error: 'indisponible',
};

export const FEED_TONE: Record<FeedState, 'ok' | 'warn' | 'down' | 'idle'> = {
  idle: 'idle',
  loading: 'idle',
  live: 'ok',
  reconnecting: 'warn',
  stale: 'warn',
  error: 'down',
};
