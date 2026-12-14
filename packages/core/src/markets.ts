import type { MacroKind } from './macro.ts';

/** Séries officielles FRED : valeurs de clôture ou journalières, jamais en temps réel. */

export interface Observation {
  /** « AAAA-MM-JJ » : jour, ou premier jour du mois ou du trimestre. */
  date: string;
  value: number;
}

export const DAILY_SERIES = {
  wti: { fred: 'DCOILWTICO', label: 'Pétrole WTI', unit: 'USD/baril', change: 'percent' },
  brent: { fred: 'DCOILBRENTEU', label: 'Pétrole Brent', unit: 'USD/baril', change: 'percent' },
  nasdaq100: { fred: 'NASDAQ100', label: 'Nasdaq 100', unit: 'points', change: 'percent' },
  sp500: { fred: 'SP500', label: 'S&P 500', unit: 'points', change: 'percent' },
  vix: { fred: 'VIXCLS', label: 'VIX', unit: 'points', change: 'points' },
  us2y: { fred: 'DGS2', label: 'Taux US 2 ans', unit: '%', change: 'basisPoints' },
  us10y: { fred: 'DGS10', label: 'Taux US 10 ans', unit: '%', change: 'basisPoints' },
  // Le DXY (ICE) n'est pas publié par FRED : indice de la Fed, jamais présenté comme le DXY.
  dollar: {
    fred: 'DTWEXBGS',
    label: 'Dollar, indice large de la Fed',
    unit: 'points',
    change: 'percent',
  },
  eurusd: { fred: 'DEXUSEU', label: 'EUR/USD', unit: 'USD', change: 'percent' },
  usdjpy: { fred: 'DEXJPUS', label: 'USD/JPY', unit: 'JPY', change: 'percent' },
} as const;
export type DailySeriesId = keyof typeof DAILY_SERIES;
export const DAILY_SERIES_IDS = Object.keys(DAILY_SERIES) as DailySeriesId[];

export interface DailyQuote {
  id: DailySeriesId;
  date: string;
  value: number;
  /** Variation face à la valeur publiée précédente, dans l'unité `change` de la série. */
  change: number | null;
  previousDate: string | null;
  /** Dernières valeurs publiées, de la plus ancienne à la plus récente. */
  trend: number[];
}

/** Longueur des petites courbes : environ six semaines de séances. */
export const TREND_POINTS = 30;
/** FRED renvoie aussi les jours fériés, sans valeur : marge pour garder assez de séances. */
export const DAILY_OBSERVATIONS = 40;

const newestFirst = (obs: readonly Observation[]) =>
  [...obs].sort((a, b) => b.date.localeCompare(a.date));

/** Dernière valeur publiée et variation face à la précédente. */
export function dailyQuote(id: DailySeriesId, obs: readonly Observation[]): DailyQuote | null {
  const sorted = newestFirst(obs);
  const [last, previous] = sorted;
  if (!last) return null;
  const delta = previous ? last.value - previous.value : null;
  const mode = DAILY_SERIES[id].change;
  let change = delta;
  if (delta !== null && mode === 'basisPoints') change = delta * 100;
  if (delta !== null && mode === 'percent') {
    // Un prix nul ou négatif (WTI en avril 2020) rend le pourcentage sans signification.
    change = previous && previous.value > 0 ? delta / previous.value : null;
  }
  return {
    id,
    date: last.date,
    value: last.value,
    change,
    previousDate: previous?.date ?? null,
    trend: sorted
      .slice(0, TREND_POINTS)
      .map((o) => o.value)
      .reverse(),
  };
}

/** Au-delà de ce délai, une série journalière est signalée comme ancienne. */
export const DAILY_STALE_DAYS = 10;

export const isDailyStale = (date: string, now: number) =>
  now - Date.parse(`${date}T00:00:00Z`) > (DAILY_STALE_DAYS + 1) * 86_400_000;

/** Séries FRED servant aux dernières valeurs publiées du calendrier macro. */
export const MACRO_SERIES = {
  cpi: 'CPIAUCSL',
  cpiUnadjusted: 'CPIAUCNS',
  ppi: 'PPIFIS',
  ppiUnadjusted: 'PPIFID',
  payrolls: 'PAYEMS',
  unemployment: 'UNRATE',
  pce: 'PCEPI',
  corePce: 'PCEPILFE',
  gdp: 'A191RL1Q225SBEA',
  fedLow: 'DFEDTARL',
  fedHigh: 'DFEDTARU',
} as const;
export type MacroSeriesId = keyof typeof MACRO_SERIES;
export const MACRO_SERIES_IDS = Object.keys(MACRO_SERIES) as MacroSeriesId[];

/** Un an et un mois d'historique mensuel, plus une marge. */
export const FRED_OBSERVATIONS = 14;

export interface MacroStat {
  label: string;
  value: number;
  unit: 'percent' | 'jobs';
  /** Vrai pour une variation (signe affiché), faux pour un niveau. */
  signed: boolean;
}
export interface MacroFigures {
  /** Période de référence commune, « AAAA-MM-JJ ». */
  period: string;
  stats: MacroStat[];
}

function shiftMonths(date: string, months: number): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10);
}

/** Variation en % entre la dernière valeur et celle d'il y a `months` mois, si elle est publiée. */
function growth(obs: readonly Observation[], period: string, months: number): number | null {
  const at = (date: string) => obs.find((o) => o.date === date)?.value;
  const now = at(period);
  const before = at(shiftMonths(period, -months));
  // Un mois manquant (publication annulée) n'est jamais remplacé par son voisin.
  return now === undefined || !before ? null : (now / before - 1) * 100;
}

/** Dernières valeurs publiées, par type d'événement. Aucune estimation. */
export function macroFigures(
  series: Partial<Record<MacroSeriesId, readonly Observation[]>>,
): Partial<Record<MacroKind, MacroFigures>> {
  const get = (id: MacroSeriesId) => newestFirst(series[id] ?? []);
  const out: Partial<Record<MacroKind, MacroFigures>> = {};
  const add = (
    kind: MacroKind,
    period: string | undefined,
    stats: [label: string, value: number | null | undefined, signed: boolean, unit?: 'jobs'][],
  ) => {
    const known = stats.flatMap(([label, value, signed, unit]): MacroStat[] =>
      value === null || value === undefined
        ? []
        : [{ label, value, signed, unit: unit ?? 'percent' }],
    );
    if (period && known.length > 0) out[kind] = { period, stats: known };
  };

  const inflation = (kind: MacroKind, adjusted: MacroSeriesId, unadjusted: MacroSeriesId) => {
    const sa = get(adjusted);
    const nsa = get(unadjusted);
    const period = sa[0]?.date ?? nsa[0]?.date;
    if (!period) return;
    // Usage du BLS : variation annuelle non corrigée, variation mensuelle corrigée des saisons.
    add(kind, period, [
      ['sur un an', growth(nsa, period, 12), true],
      ['sur un mois', growth(sa, period, 1), true],
    ]);
  };
  inflation('cpi', 'cpi', 'cpiUnadjusted');
  inflation('ppi', 'ppi', 'ppiUnadjusted');

  const payrolls = get('payrolls');
  const jobsPeriod = payrolls[0]?.date;
  const before = jobsPeriod && payrolls.find((o) => o.date === shiftMonths(jobsPeriod, -1));
  add('jobs', jobsPeriod, [
    // Série en milliers d'emplois.
    [
      'emplois',
      before && payrolls[0] ? (payrolls[0].value - before.value) * 1000 : null,
      true,
      'jobs',
    ],
    ['chômage', get('unemployment').find((o) => o.date === jobsPeriod)?.value, false],
  ]);

  const pce = get('pce');
  const pcePeriod = pce[0]?.date;
  if (pcePeriod) {
    add('pce', pcePeriod, [
      ['PCE sur un an', growth(pce, pcePeriod, 12), true],
      ['hors énergie et alimentation', growth(get('corePce'), pcePeriod, 12), true],
    ]);
  }
  const gdp = get('gdp')[0];
  add('gdp', gdp?.date, [['rythme annualisé', gdp?.value, true]]);

  const high = get('fedHigh')[0];
  add('fomc', high?.date, [
    ['borne basse', get('fedLow').find((o) => o.date === high?.date)?.value, false],
    ['borne haute', high?.value, false],
  ]);
  return out;
}
