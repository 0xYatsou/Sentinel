import { useState } from 'react';
import {
  BTC5M_COLORS,
  labMethod,
  priceDigits,
  type Candle,
  type LabConfig,
  type LabTrade,
} from '@sentinel/core';
import type { Btc5mDrawing } from './Btc5mPrimitive.ts';

/** Risque par trade utilisé pour la taille affichée, comme BTC5m. */
export const LAB_RISK_USD = 50;

/** Suivi papier : réglage choisi dans le labo, unité, marché et date de départ. */
export interface LabTracking extends LabConfig {
  tf: '1h' | '4h';
  coin: string;
  feeRate: number;
  /** Seuls les trades entrés après cet instant comptent dans le suivi. */
  start: number;
}

const KEY = 'sentinel.lab.paper.v1';
const METHODS = new Set(['emaCross', 'donchian', 'rsiPullback', 'supertrend', 'macd']);

function load(): LabTracking | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<LabTracking> | null;
    if (
      !raw ||
      typeof raw.method !== 'string' ||
      !METHODS.has(raw.method) ||
      typeof raw.p !== 'number' ||
      typeof raw.stopAtr !== 'number' ||
      (raw.tf !== '1h' && raw.tf !== '4h') ||
      typeof raw.coin !== 'string' ||
      typeof raw.feeRate !== 'number' ||
      typeof raw.start !== 'number'
    )
      return null;
    return raw as LabTracking;
  } catch {
    return null;
  }
}

/** Suivi papier gardé dans ce navigateur. */
export function useLabTracking() {
  const [tracking, setTracking] = useState<LabTracking | null>(load);
  const set = (next: LabTracking | null) => {
    setTracking(next);
    try {
      if (next) localStorage.setItem(KEY, JSON.stringify(next));
      else localStorage.removeItem(KEY);
    } catch {
      // Stockage indisponible : le suivi vaut pour cette session.
    }
  };
  return { tracking, set };
}

const fmt = (v: number) => v.toFixed(priceDigits(v));
const qtyText = (q: number) => String(Number(q.toFixed(5)));

/** Trades du labo dessinés comme BTC5m : flèches, lignes Entrée / SL / TP, sorties. */
export function labDrawing(
  trades: readonly LabTrade[],
  candles: readonly Candle[],
  config: LabConfig,
): Btc5mDrawing {
  const method = labMethod(config.method);
  const time = (i: number) => (candles[i] as Candle).openTime;
  const last = candles.length - 1;
  const arrows = trades.map((t) => {
    const c = candles[t.entryIndex] as Candle;
    const up = t.side === 'up';
    return {
      time: c.openTime,
      up,
      anchor: up ? c.low : c.high,
      color: up ? BTC5M_COLORS.buy : BTC5M_COLORS.sell,
      lines: [up ? 'ACHAT' : 'VENTE', method.short],
    };
  });
  const levels = trades.flatMap((t) => {
    const from = time(t.entryIndex);
    const to = time(t.exitIndex >= 0 ? t.exitIndex : last);
    const qty = LAB_RISK_USD / Math.abs(t.entry - t.sl);
    return [
      {
        from,
        to,
        price: t.entry,
        color: BTC5M_COLORS.entry,
        text: `Entrée ${fmt(t.entry)} | ${qtyText(qty)} BTC`,
      },
      {
        from,
        to,
        price: t.sl,
        color: BTC5M_COLORS.sell,
        text: `SL ${fmt(t.sl)} (-${LAB_RISK_USD}$)`,
      },
      {
        from,
        to,
        price: t.tp,
        color: BTC5M_COLORS.buy,
        text: `TP ${fmt(t.tp)} (+${LAB_RISK_USD * 2}$)`,
      },
    ];
  });
  const exits = trades
    .filter((t) => t.reason !== null && t.exitIndex >= 0 && t.exit !== null)
    .map((t) => {
      const sl = t.reason === 'SL';
      const up = t.side === 'up';
      return {
        time: time(t.exitIndex),
        price: t.exit as number,
        text: sl ? 'SL ✗' : 'TP ✓',
        color: sl ? BTC5M_COLORS.sell : BTC5M_COLORS.buy,
        place: (sl === up ? 'below' : 'above') as 'below' | 'above',
      };
    });
  return { arrows, levels, exits, range: [] };
}

/** Deux dessins superposés (BTC5m et labo). */
export function mergeDrawings(a: Btc5mDrawing | null, b: Btc5mDrawing | null): Btc5mDrawing | null {
  if (!a) return b;
  if (!b) return a;
  return {
    arrows: [...a.arrows, ...b.arrows],
    levels: [...a.levels, ...b.levels],
    exits: [...a.exits, ...b.exits],
    range: a.range,
  };
}
