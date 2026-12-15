import { useState } from 'react';

/** Indicateurs facultatifs du graphique (l'EMA 9/26 est toujours affichée). */
export const INDICATORS = [
  'ema50',
  'ema200',
  'vwap',
  'rsi',
  'stochRsi',
  'signalPro',
  'fiveMin',
] as const;
export type IndicatorId = (typeof INDICATORS)[number];
export type IndicatorSet = Record<IndicatorId, boolean>;

export const INDICATOR_LABEL: Record<IndicatorId, string> = {
  ema50: 'EMA 50',
  ema200: 'EMA 200',
  vwap: 'VWAP',
  rsi: 'RSI 14',
  stochRsi: 'Stoch RSI',
  signalPro: 'SignalPro (confluence)',
  fiveMin: '5Min (reprise après repli)',
};

/** Couleurs hors palette principale (turquoise et orange réservés à l'EMA 9/26). */
export const INDICATOR_COLOR: Record<IndicatorId, string> = {
  ema50: '#A78BFA',
  ema200: '#E2E8F0',
  vwap: '#60A5FA',
  rsi: '#A78BFA',
  stochRsi: '#60A5FA',
  /** EMA 21 de SignalPro. */
  signalPro: '#F472B6',
  /** Repères de reprise de 5Min. */
  fiveMin: '#FACC15',
};

const KEY = 'sentinel.indicators.v1';
const NONE: IndicatorSet = {
  ema50: false,
  ema200: false,
  vwap: false,
  rsi: false,
  stochRsi: false,
  signalPro: false,
  fiveMin: false,
};

function load(): IndicatorSet {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<IndicatorSet> | null;
    if (!raw || typeof raw !== 'object') return NONE;
    return Object.fromEntries(INDICATORS.map((id) => [id, raw[id] === true])) as IndicatorSet;
  } catch {
    return NONE;
  }
}

/** Choix des indicateurs, mémorisé dans le navigateur. */
export function useIndicators() {
  const [set, setSet] = useState<IndicatorSet>(load);
  const toggle = (id: IndicatorId) =>
    setSet((s) => {
      const next = { ...s, [id]: !s[id] };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Stockage indisponible : le choix vaut pour la session.
      }
      return next;
    });
  return { set, toggle };
}
