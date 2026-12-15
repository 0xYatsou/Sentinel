import { useState } from 'react';
import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  type IndicatorSettings,
  type SectionId,
} from './indicatorSettings.ts';

/** Indicateurs facultatifs du graphique (l'EMA 9/26 est toujours affichée). */
export const INDICATORS = [
  'ema50',
  'ema200',
  'vwap',
  'rsi',
  'stochRsi',
  'signalPro',
  'fiveMin',
  'btc5m',
  'lab',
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
  btc5m: 'BTC5m (cassures et replis)',
  lab: 'Labo 2 pour 1 (1 h / 4 h)',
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
  /** Ranges d'ouverture et repères dorés de BTC5m. */
  btc5m: '#FFC107',
  /** Labo 2 pour 1. */
  lab: '#38BDF8',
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
  btc5m: false,
  lab: false,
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

const SETTINGS_KEY = 'sentinel.indicators.settings.v1';

function loadSettings(): IndicatorSettings {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null'));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Stockage indisponible : le choix vaut pour la session.
  }
}

/** Choix et réglages des indicateurs, mémorisés dans le navigateur. */
export function useIndicators() {
  const [set, setSet] = useState<IndicatorSet>(load);
  const [settings, setSettings] = useState<IndicatorSettings>(loadSettings);
  const toggle = (id: IndicatorId) =>
    setSet((s) => {
      const next = { ...s, [id]: !s[id] };
      save(KEY, next);
      return next;
    });
  const change = <K extends SectionId>(id: K, patch: Partial<IndicatorSettings[K]>) =>
    setSettings((s) => {
      const next = sanitizeSettings({ ...s, [id]: { ...s[id], ...patch } });
      save(SETTINGS_KEY, next);
      return next;
    });
  const reset = (id: SectionId) =>
    setSettings((s) => {
      const next = { ...s, [id]: DEFAULT_SETTINGS[id] };
      save(SETTINGS_KEY, next);
      return next;
    });
  return { set, toggle, settings, change, reset };
}
export type IndicatorsApi = ReturnType<typeof useIndicators>;
