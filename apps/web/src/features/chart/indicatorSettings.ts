import {
  BTC5M_DEFAULTS,
  CHART_HISTORY_BARS,
  FIVE_MIN_DEFAULTS,
  SIGNAL_PRO_DEFAULTS,
  emaDisplayFrom,
  type Btc5mOptions,
  type FiveMinOptions,
  type SignalProOptions,
} from '@sentinel/core';

/**
 * Réglages des indicateurs facultatifs du graphique. L'EMA 9/26 reste fixe : c'est elle que
 * suivent le scanner et les alertes, avec le même moteur.
 */
export interface IndicatorSettings {
  ema50: { period: number };
  ema200: { period: number };
  rsi: { period: number; high: number; low: number };
  stochRsi: { rsi: number; stoch: number; k: number; d: number; high: number; low: number };
  signalPro: SignalProOptions;
  fiveMin: FiveMinOptions;
  btc5m: Btc5mOptions;
}

export const DEFAULT_SETTINGS: IndicatorSettings = {
  ema50: { period: 50 },
  ema200: { period: 200 },
  rsi: { period: 14, high: 70, low: 30 },
  stochRsi: { rsi: 14, stoch: 14, k: 3, d: 3, high: 80, low: 20 },
  signalPro: SIGNAL_PRO_DEFAULTS,
  fiveMin: FIVE_MIN_DEFAULTS,
  btc5m: BTC5M_DEFAULTS,
};

export type SectionId = keyof IndicatorSettings;

interface NumberField {
  kind: 'number';
  key: string;
  label: string;
  min: number;
  max: number;
  /** 1 : entier ; sinon pas de saisie. */
  step: number;
}
interface BoolField {
  kind: 'bool';
  key: string;
  label: string;
}
interface ChoiceField {
  kind: 'choice';
  key: string;
  label: string;
  options: readonly { value: number; label: string }[];
}
export type Field = NumberField | BoolField | ChoiceField;

const num = (key: string, label: string, min: number, max: number, step = 1): NumberField => ({
  kind: 'number',
  key,
  label,
  min,
  max,
  step,
});
const bool = (key: string, label: string): BoolField => ({ kind: 'bool', key, label });

/** Plus longue EMA affichable : elle n'apparaît qu'après 4 × sa période, sur l'historique chargé. */
export const MAX_EMA = 200;
const period = (label: string) => num('period', label, 2, MAX_EMA);

/** Champs de chaque indicateur, avec leurs bornes. */
export const FIELDS: Record<SectionId, readonly Field[]> = {
  ema50: [period('Période')],
  ema200: [period('Période')],
  rsi: [
    num('period', 'Période', 2, 50),
    num('high', 'Seuil haut', 50, 95),
    num('low', 'Seuil bas', 5, 50),
  ],
  stochRsi: [
    num('rsi', 'Période du RSI', 2, 50),
    num('stoch', 'Période stochastique', 2, 50),
    num('k', 'Lissage %K', 1, 10),
    num('d', 'Lissage %D', 1, 10),
    num('high', 'Seuil haut', 50, 95),
    num('low', 'Seuil bas', 5, 50),
  ],
  signalPro: [
    num('fast', 'EMA rapide', 2, 50),
    num('slow', 'EMA lente', 2, 100),
    num('trend', 'EMA de fond', 10, MAX_EMA),
    num('rsi', 'Période du RSI', 2, 50),
    num('rsiHigh', 'RSI maximum à la hausse', 50, 95),
    num('rsiLow', 'RSI minimum à la baisse', 5, 50),
    num('adx', 'Période ADX', 2, 50),
    num('adxMin', 'ADX minimum', 0, 60),
    num('atr', 'Période ATR', 2, 50),
    bool('volume', 'Filtre de volume'),
    num('volumeLength', 'Moyenne du volume', 2, 100),
  ],
  fiveMin: [
    num('fast', 'EMA rapide', 2, 50),
    num('slow', 'EMA lente', 2, 100),
    num('trend', 'EMA de tendance', 10, MAX_EMA),
    bool('vwap', 'Filtre VWAP'),
    bool('higher', 'Filtre d’unité supérieure'),
    {
      kind: 'choice',
      key: 'higherMs',
      label: 'Unité supérieure',
      options: [
        { value: 15 * 60_000, label: '15 min' },
        { value: 30 * 60_000, label: '30 min' },
        { value: 60 * 60_000, label: '1 h' },
      ],
    },
    num('higherLength', 'EMA de l’unité supérieure', 2, 100),
    num('pullBars', 'Bougies du repli', 1, 10),
    num('rsi', 'Période du RSI', 2, 50),
    num('rsiHigh', 'RSI maximum à la hausse', 50, 95),
    num('rsiLow', 'RSI minimum à la baisse', 5, 50),
    bool('volume', 'Filtre de volume'),
    num('volumeLength', 'Moyenne du volume', 2, 100),
    num('volumeFactor', 'Volume > moyenne ×', 0.5, 5, 0.1),
    num('cooldown', 'Bougies entre deux repères', 0, 50),
  ],
  btc5m: [
    num('boxLength', 'Range hors session (bougies)', 2, 48),
    num('openingMinAtr', 'Range d’ouverture : taille min (× ATR)', 0, 10, 0.1),
    num('openingMaxAtr', 'Range d’ouverture : taille max (× ATR)', 0.1, 20, 0.1),
    num('boxMinAtr', 'Range hors session : taille min (× ATR)', 0, 10, 0.1),
    num('boxMaxAtr', 'Range hors session : taille max (× ATR)', 0.1, 20, 0.1),
    num('retestBars', 'Repli : délai max (bougies)', 2, 48),
    num('retestTolerance', 'Repli : tolérance (× ATR)', 0, 2, 0.05),
    num('cooldown', 'Bougies minimum entre deux signaux', 0, 50),
    {
      kind: 'choice',
      key: 'higherMs',
      label: 'Unité supérieure',
      options: [
        { value: 15 * 60_000, label: '15 min' },
        { value: 60 * 60_000, label: '1 h' },
        { value: 4 * 60 * 60_000, label: '4 h' },
      ],
    },
    num('higherLength', 'EMA de l’unité supérieure', 2, 200),
    bool('vwap', 'Filtre VWAP'),
    num('volumeLength', 'Moyenne du volume', 2, 100),
    num('volumeFactor', 'Volume > moyenne ×', 0.5, 5, 0.1),
    num('riskUsd', 'Risque par trade ($)', 1, 100000),
    num('qtyStep', 'Pas de quantité BTC', 0.00000001, 1, 0.00000001),
    num('tpR', 'Objectif (en R)', 0.1, 20, 0.1),
    num('slAtr', 'Stop : distance max (× ATR)', 0.1, 10, 0.1),
    num('slMinAtr', 'Stop : distance min (× ATR)', 0, 10, 0.1),
    num('exitBars', 'Alerte « sortir » après N bougies', 1, 100),
    num('maxBars', 'Arrêter le suivi après N bougies', 2, 500),
    bool('weak', 'Signaux pâles (un filtre manque)'),
    bool('levels', 'Entrée / SL / TP'),
    bool('boxes', 'Ranges d’ouverture'),
    bool('range', 'Range 1h hors session'),
    bool('vwapLine', 'VWAP'),
    bool('dashboard', 'Tableau de bord'),
  ],
};

export function validNumber(f: NumberField, v: number): boolean {
  return Number.isFinite(v) && v >= f.min && v <= f.max && (f.step !== 1 || Number.isInteger(v));
}

function validField(f: Field, v: unknown): boolean {
  if (f.kind === 'bool') return typeof v === 'boolean';
  if (typeof v !== 'number') return false;
  if (f.kind === 'choice') return f.options.some((o) => o.value === v);
  return validNumber(f, v);
}

function section<T extends object>(defaults: T, given: unknown, fields: readonly Field[]): T {
  const src = given && typeof given === 'object' ? (given as Record<string, unknown>) : {};
  const patch: Record<string, unknown> = {};
  for (const f of fields) if (validField(f, src[f.key])) patch[f.key] = src[f.key];
  return { ...defaults, ...(patch as Partial<T>) };
}

/** Réglages lus du stockage : toute valeur absente ou hors bornes reprend sa valeur d'origine. */
export function sanitizeSettings(raw: unknown): IndicatorSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_SETTINGS;
  return {
    ema50: section(d.ema50, src.ema50, FIELDS.ema50),
    ema200: section(d.ema200, src.ema200, FIELDS.ema200),
    rsi: section(d.rsi, src.rsi, FIELDS.rsi),
    stochRsi: section(d.stochRsi, src.stochRsi, FIELDS.stochRsi),
    signalPro: section(d.signalPro, src.signalPro, FIELDS.signalPro),
    fiveMin: section(d.fiveMin, src.fiveMin, FIELDS.fiveMin),
    btc5m: section(d.btc5m, src.btc5m, FIELDS.btc5m),
  };
}

/** Avertissement quand un réglage dépasse l'historique chargé. */
export function settingsWarning(id: SectionId, s: IndicatorSettings): string | null {
  if (id !== 'fiveMin') return null;
  const { higher, higherMs, higherLength } = s.fiveMin;
  const bars = (emaDisplayFrom(higherLength) + 1) * (higherMs / (5 * 60_000));
  return higher && bars > CHART_HISTORY_BARS
    ? `Il faudrait ${bars} bougies de 5 min pour stabiliser l’EMA de l’unité supérieure ; ${CHART_HISTORY_BARS} sont chargées. Réduis sa période ou l’unité supérieure.`
    : null;
}

/** Libellé d'un indicateur facultatif, avec ses réglages. */
export function indicatorLabel(id: SectionId | 'vwap', s: IndicatorSettings): string {
  switch (id) {
    case 'ema50':
      return `EMA ${s.ema50.period}`;
    case 'ema200':
      return `EMA ${s.ema200.period}`;
    case 'vwap':
      return 'VWAP';
    case 'rsi':
      return `RSI ${s.rsi.period}`;
    case 'stochRsi':
      return 'Stoch RSI';
    case 'signalPro':
      return 'SignalPro (confluence)';
    case 'fiveMin':
      return '5Min (reprise après repli)';
    case 'btc5m':
      return 'BTC5m (cassures et replis)';
  }
}

/** Couleurs des EMA ajoutées, dans l'ordre de préférence. */
const PALETTE = ['#A78BFA', '#E2E8F0', '#F472B6', '#FB923C', '#34D399', '#38BDF8', '#FDE68A'];
/** EMA toujours affichées. */
const BASE_EMAS = new Set([9, 26]);

export interface OverlayEma {
  period: number;
  color: string;
}

/**
 * EMA à tracer en plus de l'EMA 9/26 : une seule courbe par période, quel que soit
 * l'indicateur qui la demande, et une couleur stable par rôle quand c'est possible.
 */
export function overlayEmas(
  on: { ema50: boolean; ema200: boolean; signalPro: boolean; fiveMin: boolean },
  s: IndicatorSettings,
): OverlayEma[] {
  const wanted: [number, string][] = [];
  if (on.ema50) wanted.push([s.ema50.period, '#A78BFA']);
  if (on.ema200) wanted.push([s.ema200.period, '#E2E8F0']);
  if (on.signalPro) {
    wanted.push([s.signalPro.fast, '#FB923C']);
    wanted.push([s.signalPro.slow, '#F472B6']);
    wanted.push([s.signalPro.trend, '#E2E8F0']);
  }
  if (on.fiveMin) {
    wanted.push([s.fiveMin.fast, '#FB923C']);
    wanted.push([s.fiveMin.slow, '#F472B6']);
    wanted.push([s.fiveMin.trend, '#A78BFA']);
  }
  const out: OverlayEma[] = [];
  for (const [p, preferred] of wanted) {
    if (BASE_EMAS.has(p) || out.some((o) => o.period === p)) continue;
    const used = new Set(out.map((o) => o.color));
    const color = used.has(preferred)
      ? (PALETTE.find((c) => !used.has(c)) ?? preferred)
      : preferred;
    out.push({ period: p, color });
  }
  return out.sort((a, b) => a.period - b.period);
}
