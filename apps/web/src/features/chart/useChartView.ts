import { useState } from 'react';

export const CHART_VIEWS = ['sentinel', 'tradingview'] as const;
export type ChartView = (typeof CHART_VIEWS)[number];
export const CHART_VIEW_LABEL: Record<ChartView, string> = {
  sentinel: 'Sentinel',
  tradingview: 'TradingView',
};

const KEY = 'sentinel.chartView.v1';

function load(): ChartView {
  try {
    return localStorage.getItem(KEY) === 'tradingview' ? 'tradingview' : 'sentinel';
  } catch {
    return 'sentinel';
  }
}

/** Graphique affiché, mémorisé dans le navigateur. */
export function useChartView() {
  const [view, setView] = useState(load);
  const choose = (next: ChartView) => {
    setView(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Stockage indisponible : le choix vaut pour la session.
    }
  };
  return [view, choose] as const;
}
