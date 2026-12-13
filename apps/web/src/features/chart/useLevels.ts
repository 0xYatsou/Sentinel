import { useEffect, useState } from 'react';
import { LEVELS_DAILY_BARS, computeLevels, type LevelId, type Levels } from '@sentinel/core';
import type { MarketSource } from '@sentinel/adapters';

/** Groupes de niveaux affichables (superpositions facultatives). */
export const LEVEL_GROUPS = ['opens', 'prevDay', 'prevWeek', 'prevMonth'] as const;
export type LevelGroup = (typeof LEVEL_GROUPS)[number];
export type LevelGroupSet = Record<LevelGroup, boolean>;

export const LEVEL_GROUP_LABEL: Record<LevelGroup, string> = {
  opens: 'Ouvertures jour, semaine, mois',
  prevDay: 'Haut et bas de la veille',
  prevWeek: 'Haut et bas de la semaine passée',
  prevMonth: 'Haut et bas du mois passé',
};

export const GROUP_LEVELS: Record<LevelGroup, readonly LevelId[]> = {
  opens: ['dailyOpen', 'weeklyOpen', 'monthlyOpen'],
  prevDay: ['prevDayHigh', 'prevDayLow'],
  prevWeek: ['prevWeekHigh', 'prevWeekLow'],
  prevMonth: ['prevMonthHigh', 'prevMonthLow'],
};

export const LEVEL_LABEL: Record<LevelId, string> = {
  dailyOpen: 'Daily Open',
  weeklyOpen: 'Weekly Open',
  monthlyOpen: 'Monthly Open',
  prevDayHigh: 'Haut veille',
  prevDayLow: 'Bas veille',
  prevWeekHigh: 'Haut sem. préc.',
  prevWeekLow: 'Bas sem. préc.',
  prevMonthHigh: 'Haut mois préc.',
  prevMonthLow: 'Bas mois préc.',
};

export const LEVEL_COLOR: Record<LevelId, string> = {
  dailyOpen: '#F1F5F5',
  weeklyOpen: '#F5A524',
  monthlyOpen: '#A78BFA',
  prevDayHigh: '#94A3A6',
  prevDayLow: '#94A3A6',
  prevWeekHigh: '#60A5FA',
  prevWeekLow: '#60A5FA',
  prevMonthHigh: '#F06B78',
  prevMonthLow: '#F06B78',
};

/** Ligne de prix à tracer sur les bougies. */
export interface LevelLine {
  price: number;
  color: string;
  title: string;
}

const KEY = 'sentinel.levels.v1';
const NONE: LevelGroupSet = { opens: false, prevDay: false, prevWeek: false, prevMonth: false };

function load(): LevelGroupSet {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<LevelGroupSet> | null;
    if (!raw || typeof raw !== 'object') return NONE;
    return Object.fromEntries(LEVEL_GROUPS.map((g) => [g, raw[g] === true])) as LevelGroupSet;
  } catch {
    return NONE;
  }
}

/** Choix des groupes de niveaux, mémorisé dans le navigateur. */
export function useLevelGroups() {
  const [set, setSet] = useState<LevelGroupSet>(load);
  const toggle = (g: LevelGroup) =>
    setSet((s) => {
      const next = { ...s, [g]: !s[g] };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Stockage indisponible : le choix vaut pour la session.
      }
      return next;
    });
  return { set, toggle };
}

const REFRESH_MS = 5 * 60_000;

/**
 * Niveaux calculés sur les bougies journalières de la source affichée. Les données ne sont
 * chargées que si au moins un groupe est actif ; sinon aucune requête supplémentaire.
 */
export function useLevels(source: MarketSource, coin: string, enabled: boolean): Levels | null {
  const key = `${source.exchange}:${source.kind}:${coin}`;
  const [state, setState] = useState<{ key: string; levels: Levels | null }>({
    key,
    levels: null,
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const load = () =>
      source
        .fetchCandles(coin, '1d', LEVELS_DAILY_BARS, { signal: controller.signal })
        .then((daily) => setState({ key, levels: computeLevels(daily, Date.now()) }))
        .catch(() => undefined);
    void load();
    const id = setInterval(() => void load(), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [source, coin, enabled, key]);

  return state.key === key ? state.levels : null;
}
