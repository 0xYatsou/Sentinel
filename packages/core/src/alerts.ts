import type { CrossDirection } from './crossover.ts';
import { formatPrice } from './format.ts';
import type { LevelId } from './levels.ts';
import {
  EXCHANGE_NAMES,
  type Candle,
  type ExchangeId,
  type MarketKind,
  type QuoteCurrency,
} from './market.ts';
import type { MacroEvent } from './macro.ts';
import { NEWS_CATEGORY_LABEL, type NewsCategory, type NewsGroup } from './news.ts';
import { VENUES, type VenueId } from './sessions.ts';
import { wallTime } from './tz.ts';

/** Règles d'alerte, données qu'elles demandent, réglages et historique. Moteur : `alertEngine.ts`. */

export const ALERT_PRIORITIES = ['info', 'watch', 'important', 'critical'] as const;
export type AlertPriority = (typeof ALERT_PRIORITIES)[number];
export const PRIORITY_LABEL: Record<AlertPriority, string> = {
  info: 'Information',
  watch: 'Surveillance',
  important: 'Importante',
  critical: 'Critique',
};

export const ALERT_INTERVALS = ['5m', '15m', '1h', '4h', '1d'] as const;
export type AlertInterval = (typeof ALERT_INTERVALS)[number];
export const ALERT_INTERVAL_LABEL: Record<AlertInterval, string> = {
  '5m': '5 min',
  '15m': '15 min',
  '1h': '1 h',
  '4h': '4 h',
  '1d': '1 jour',
};

export const ALERT_LEVELS = [
  'prevDayHigh',
  'prevDayLow',
  'dailyOpen',
  'prevWeekHigh',
  'prevWeekLow',
] as const satisfies readonly LevelId[];
export type AlertLevel = (typeof ALERT_LEVELS)[number];
export const ALERT_LEVEL_LABEL: Record<AlertLevel, string> = {
  prevDayHigh: 'plus haut de la veille',
  prevDayLow: 'plus bas de la veille',
  dailyOpen: 'Daily Open',
  prevWeekHigh: 'plus haut de la semaine passée',
  prevWeekLow: 'plus bas de la semaine passée',
};

export type AlertSide = 'above' | 'below';
export type AlertDirection = CrossDirection | 'any';
export const OI_WINDOWS = [1, 4, 24] as const;
export type OiWindow = (typeof OI_WINDOWS)[number];
export const ALERT_RATIO_SOURCES = ['binance', 'bybit', 'okx', 'bitget'] as const;
export type AlertRatioSource = (typeof ALERT_RATIO_SOURCES)[number];

/** Marché surveillé, indépendant du graphique affiché. */
export interface AlertMarket {
  exchange: ExchangeId;
  kind: MarketKind;
  coin: string;
  /** Nom affiché et devise de cotation, relevés à la création de la règle. */
  base: string;
  quote: QuoteCurrency;
}

export type AlertCondition =
  | { type: 'price'; side: AlertSide; value: number }
  | { type: 'level'; level: AlertLevel; side: AlertSide }
  | { type: 'cross'; interval: AlertInterval; direction: AlertDirection }
  | { type: 'alignment'; intervals: AlertInterval[]; direction: AlertDirection }
  /** Dernière bougie clôturée, en multiple de la moyenne des vingt précédentes. */
  | { type: 'volume'; interval: AlertInterval; multiple: number }
  /** Équivalent simple sur 8 h, en pourcentage : comparable entre plateformes. */
  | { type: 'funding'; side: AlertSide; percent: number }
  | { type: 'openInterest'; move: 'up' | 'down' | 'any'; percent: number; hours: OiWindow }
  | { type: 'ratio'; source: AlertRatioSource; side: AlertSide; value: number }
  | { type: 'session'; venue: VenueId; event: 'open' | 'close'; before: number }
  | { type: 'macro'; impact: 'high' | 'all'; before: number }
  | { type: 'news'; category: NewsCategory | 'institutions' }
  | { type: 'briefing' };
export type AlertConditionType = AlertCondition['type'];

export interface AlertRule {
  id: string;
  name: string;
  enabled: boolean;
  priority: AlertPriority;
  /** Nul pour une règle sans marché : session, macro, actualités, briefing. */
  market: AlertMarket | null;
  combine: 'all' | 'any';
  conditions: AlertCondition[];
  /** Délai minimal entre deux alertes de cette règle, en minutes. */
  cooldown: number;
  /** Instant de la dernière modification : la surveillance repart alors de zéro. */
  revision: number;
}

export const MAX_RULES = 30;
export const MAX_CONDITIONS = 4;

const PERP_ONLY: readonly AlertConditionType[] = ['funding', 'openInterest', 'ratio'];
const NO_MARKET: readonly AlertConditionType[] = ['session', 'macro', 'news', 'briefing'];
export const needsMarket = (type: AlertConditionType) => !NO_MARKET.includes(type);
export const perpOnly = (type: AlertConditionType) => PERP_ONLY.includes(type);

function threshold(c: AlertCondition): number {
  if (c.type === 'price' || c.type === 'ratio') return c.value;
  if (c.type === 'volume') return c.multiple;
  return c.type === 'openInterest' ? c.percent : 1;
}

/** Raison pour laquelle une règle ne peut pas être enregistrée, ou `null`. */
export function ruleProblem(rule: AlertRule): string | null {
  if (!rule.name.trim()) return 'Donnez un nom à la règle.';
  if (rule.conditions.length === 0) return 'Ajoutez au moins une condition.';
  if (rule.conditions.length > MAX_CONDITIONS) return `${MAX_CONDITIONS} conditions au plus.`;
  for (const c of rule.conditions) {
    if (needsMarket(c.type) && !rule.market) return 'Choisissez un marché.';
    if (perpOnly(c.type) && rule.market?.kind === 'spot')
      return 'Funding, Open Interest et ratio long/short n’existent que sur un perpétuel.';
    if (c.type === 'alignment' && c.intervals.length < 2)
      return 'Choisissez au moins deux unités de temps à aligner.';
    const value = threshold(c);
    if (!(Number.isFinite(value) && value > 0)) return 'Indiquez un seuil supérieur à zéro.';
    if (c.type === 'funding' && !Number.isFinite(c.percent)) return 'Indiquez un seuil de funding.';
  }
  return null;
}

const number = (v: number, digits: number, signed = false) =>
  new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: digits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(v);
export const SENSE_LABEL: Record<CrossDirection, string> = {
  bullish: 'haussier',
  bearish: 'baissier',
};
const sideText = (s: AlertSide) => (s === 'above' ? 'au-dessus' : 'au-dessous');
export const alertNewsLabel = (c: NewsCategory | 'institutions') =>
  c === 'institutions' ? 'Institutions' : NEWS_CATEGORY_LABEL[c];
const ahead = (minutes: number, what: string) =>
  minutes > 0 ? `${what}, ${minutes} min avant` : what;

/** Description d'une condition, pour la liste des règles et le titre des alertes. */
export function describeCondition(c: AlertCondition, quote: string): string {
  switch (c.type) {
    case 'price':
      return `Prix ${sideText(c.side)} de ${formatPrice(c.value)} ${quote}`;
    case 'level':
      return `Prix ${sideText(c.side)} du ${ALERT_LEVEL_LABEL[c.level]}`;
    case 'cross':
      return `Croisement EMA 9/26${c.direction === 'any' ? '' : ` ${SENSE_LABEL[c.direction]}`} en ${ALERT_INTERVAL_LABEL[c.interval]}`;
    case 'alignment':
      return `EMA 9/26 alignées${c.direction === 'any' ? '' : `, sens ${SENSE_LABEL[c.direction]}`} : ${c.intervals.map((i) => ALERT_INTERVAL_LABEL[i]).join(', ')}`;
    case 'volume':
      return `Volume ${ALERT_INTERVAL_LABEL[c.interval]} d’au moins ${number(c.multiple, 2)} fois la moyenne`;
    case 'funding':
      return `Funding ${sideText(c.side)} de ${number(c.percent, 4, true)} % sur 8 h`;
    case 'openInterest':
      return `Open Interest : ${c.move === 'up' ? 'hausse' : c.move === 'down' ? 'baisse' : 'variation'} d’au moins ${number(c.percent, 2)} % en ${c.hours} h`;
    case 'ratio':
      return `Ratio long/short ${EXCHANGE_NAMES[c.source]} ${sideText(c.side)} de ${number(c.value, 2)}`;
    case 'session':
      return ahead(
        c.before,
        `${c.event === 'open' ? 'Ouverture' : 'Clôture'} de ${VENUES[c.venue].city}`,
      );
    case 'macro':
      return ahead(
        c.before,
        c.impact === 'high' ? 'Annonce macro à fort impact' : 'Toute annonce macro',
      );
    case 'news':
      return `Nouvelle publication officielle : ${alertNewsLabel(c.category)}`;
    case 'briefing':
      return 'Briefing d’ouverture de New York';
  }
}

export const alertMarketLabel = (m: AlertMarket) =>
  `${m.base} · ${m.kind === 'perp' ? 'Perpétuel' : 'Spot'} · ${EXCHANGE_NAMES[m.exchange]}`;

/* ---------- Données ---------- */

/** Donnée relevée à l'instant `at`, ou raison de son absence. */
export type Feed<T> = { value: T; at: number } | { missing: string };

export interface AlertData {
  /** Dernier échange, jamais le prix mark ni l'indice. */
  price: (m: AlertMarket) => Feed<number>;
  candles: (m: AlertMarket, interval: AlertInterval) => Feed<readonly Candle[]>;
  funding: (m: AlertMarket) => Feed<{ rate: number; intervalHours: number }>;
  openInterest: (
    m: AlertMarket,
    hours: OiWindow,
  ) => Feed<{ from: number; to: number; fromTime: number; toTime: number }>;
  /** `at` est l'heure de publication par la plateforme. */
  ratio: (source: AlertRatioSource, coin: string) => Feed<number>;
  macro: () => { events: readonly MacroEvent[]; failed: readonly string[] };
  news: () => Feed<readonly NewsGroup[]>;
  briefing: () => { id: string; generatedAt: number; headline: string } | null;
}

export type AlertNeed =
  | { kind: 'price'; market: AlertMarket }
  | { kind: 'candles'; market: AlertMarket; interval: AlertInterval }
  | { kind: 'funding'; market: AlertMarket }
  | { kind: 'openInterest'; market: AlertMarket }
  | { kind: 'ratio'; source: AlertRatioSource; coin: string }
  | { kind: 'macro' }
  | { kind: 'news' };

export const alertMarketId = (m: AlertMarket) => `${m.exchange}/${m.kind}/${m.coin}`;

export function needId(n: AlertNeed): string {
  if (n.kind === 'ratio') return `ratio:${n.source}:${n.coin}`;
  if (n.kind === 'macro' || n.kind === 'news') return n.kind;
  const interval = n.kind === 'candles' ? `:${n.interval}` : '';
  return `${n.kind}:${alertMarketId(n.market)}${interval}`;
}

/** Données à relever pour les règles actives, chacune demandée une seule fois. */
export function alertNeeds(rules: readonly AlertRule[]): AlertNeed[] {
  const needs = new Map<string, AlertNeed>();
  const add = (n: AlertNeed) => needs.set(needId(n), n);
  for (const { market, conditions } of rules.filter((r) => r.enabled)) {
    for (const c of conditions) {
      if (c.type === 'macro' || c.type === 'news') add({ kind: c.type });
      if (!market || (perpOnly(c.type) && market.kind === 'spot')) continue;
      if (c.type === 'price' || c.type === 'level') add({ kind: 'price', market });
      if (c.type === 'level') add({ kind: 'candles', market, interval: '1d' });
      if (c.type === 'cross' || c.type === 'volume')
        add({ kind: 'candles', market, interval: c.interval });
      if (c.type === 'alignment')
        for (const interval of c.intervals) add({ kind: 'candles', market, interval });
      if (c.type === 'funding' || c.type === 'openInterest') add({ kind: c.type, market });
      if (c.type === 'ratio') add({ kind: 'ratio', source: c.source, coin: market.coin });
    }
  }
  return [...needs.values()];
}

/* ---------- Réglages, pause et plage silencieuse ---------- */

export const ALERT_SOUNDS = ['none', 'soft', 'double', 'alarm'] as const;
export type AlertSound = (typeof ALERT_SOUNDS)[number];

export interface AlertSettings {
  /** Interrupteurs généraux : coupés tant que l'utilisateur ne les a pas activés. */
  soundOn: boolean;
  systemOn: boolean;
  /** De 0 à 1. */
  volume: number;
  channels: Record<AlertPriority, { sound: AlertSound; system: boolean }>;
  pausedUntil: number | null;
  quiet: { on: boolean; from: string; to: string; allowCritical: boolean };
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  soundOn: false,
  systemOn: false,
  volume: 0.5,
  channels: {
    info: { sound: 'none', system: false },
    watch: { sound: 'soft', system: false },
    important: { sound: 'double', system: true },
    critical: { sound: 'alarm', system: true },
  },
  pausedUntil: null,
  quiet: { on: false, from: '22:00', to: '07:00', allowCritical: true },
};

const minutesOf = (hm: string) => {
  const [h = 0, m = 0] = hm.split(':').map(Number);
  return h * 60 + m;
};

/** Pourquoi une alerte reste muette : elle va alors dans l'historique, sans son ni notification. */
export function mutedBy(
  s: AlertSettings,
  priority: AlertPriority,
  now: number,
  timeZone: string,
): 'pause' | 'quiet' | null {
  if (s.pausedUntil !== null && now < s.pausedUntil) return 'pause';
  if (!s.quiet.on || (s.quiet.allowCritical && priority === 'critical')) return null;
  const wall = wallTime(now, timeZone);
  const at = wall.hour * 60 + wall.minute;
  const from = minutesOf(s.quiet.from);
  const to = minutesOf(s.quiet.to);
  const inside = from <= to ? at >= from && at < to : at >= from || at < to;
  return inside ? 'quiet' : null;
}

/* ---------- Historique ---------- */

export interface AlertLine {
  text: string;
  /** Publication originale, pour une actualité ou une annonce. */
  url?: string | undefined;
  lang?: 'en' | 'fr' | undefined;
}

export interface AlertDraft {
  /** Clé de dédoublonnage. */
  id: string;
  title: string;
  lines: AlertLine[];
  /** Constatée après une interruption de la surveillance. */
  late: boolean;
}

export interface AlertRecord extends AlertDraft {
  ruleId: string;
  rule: string;
  priority: AlertPriority;
  at: number;
  /** Marché et plateforme, ou `null` pour une règle sans marché. */
  market: string | null;
  muted: 'pause' | 'quiet' | null;
  read: boolean;
  /** Résultat de chaque envoi tenté. */
  sound: 'played' | 'blocked' | null;
  system: 'sent' | 'failed' | null;
}

const MAX_HISTORY = 200;

/** Ajoute une alerte en tête ; la même clé n'est jamais enregistrée deux fois. */
export function addAlert(history: readonly AlertRecord[], a: AlertRecord): readonly AlertRecord[] {
  return history.some((h) => h.id === a.id) ? history : [a, ...history].slice(0, MAX_HISTORY);
}

/** Règles de départ du cahier des charges : croisements 1 h et 4 h, briefing, annonces majeures. */
export function defaultAlertRules(): AlertRule[] {
  const crosses = ['BTC', 'ETH', 'SOL', 'HYPE'].map((coin): AlertRule => ({
    id: `default:cross:${coin}`,
    name: `${coin} : croisements 1 h et 4 h`,
    enabled: true,
    priority: 'important',
    market: { exchange: 'hyperliquid', kind: 'perp', coin, base: coin, quote: 'USDC' },
    combine: 'any',
    conditions: [
      { type: 'cross', interval: '1h', direction: 'any' },
      { type: 'cross', interval: '4h', direction: 'any' },
    ],
    cooldown: 0,
    revision: 0,
  }));
  const common = {
    enabled: true,
    priority: 'important',
    market: null,
    combine: 'all',
    cooldown: 0,
    revision: 0,
  } as const;
  return [
    ...crosses,
    {
      ...common,
      id: 'default:macro',
      name: 'Annonces macro à fort impact',
      conditions: [{ type: 'macro', impact: 'high', before: 15 }],
    },
    {
      ...common,
      id: 'default:briefing',
      name: 'Briefing de New York',
      conditions: [{ type: 'briefing' }],
    },
  ];
}
