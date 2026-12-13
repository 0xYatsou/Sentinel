import { useState } from 'react';
import { INTERVALS, type ExchangeId, type Interval } from '@sentinel/core';
import { SOURCES } from '../market/sources.ts';

export interface Prefs {
  exchange: ExchangeId;
  coin: string;
  interval: Interval;
}

const KEY = 'sentinel.prefs.v1';
const DEFAULT: Prefs = { exchange: 'hyperliquid', coin: 'BTC', interval: '1h' };

function load(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Prefs> | null;
    if (!p) return DEFAULT;
    const exchange = p.exchange && p.exchange in SOURCES ? p.exchange : DEFAULT.exchange;
    const src = SOURCES[exchange];
    return {
      exchange,
      coin: p.coin && src.coins.includes(p.coin) ? p.coin : DEFAULT.coin,
      interval:
        p.interval &&
        (INTERVALS as readonly string[]).includes(p.interval) &&
        src.intervals.includes(p.interval)
          ? p.interval
          : DEFAULT.interval,
    };
  } catch {
    return DEFAULT;
  }
}

/** Dernière sélection (exchange, actif, intervalle), conservée dans le navigateur. */
export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(load);
  const set = (patch: Partial<Prefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Stockage indisponible : la sélection reste en mémoire.
      }
      return next;
    });
  return [prefs, set] as const;
}
