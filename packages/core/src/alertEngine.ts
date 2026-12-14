import {
  ALERT_INTERVAL_LABEL,
  ALERT_LEVEL_LABEL,
  SENSE_LABEL,
  alertMarketId,
  alertNewsLabel,
  describeCondition,
  perpOnly,
  type AlertCondition,
  type AlertData,
  type AlertDraft,
  type AlertInterval,
  type AlertLine,
  type AlertMarket,
  type AlertRule,
  type AlertSide,
  type Feed,
  type OiWindow,
} from './alerts.ts';
import { closedCandles } from './candles.ts';
import { formatPrice } from './format.ts';
import { fundingView } from './funding.ts';
import { computeLevels } from './levels.ts';
import { MACRO_LABEL, type MacroEvent } from './macro.ts';
import { EXCHANGE_NAMES, INTERVAL_MS, type Candle } from './market.ts';
import { filterNews } from './news.ts';
import type { OpenInterestSample } from './openInterest.ts';
import { scanTrend } from './scanner.ts';
import { VENUES, exchangeSpans } from './sessions.ts';
import { addDays, dateKey } from './tz.ts';

/**
 * Moteur d'alertes : conditions, transitions et dédoublonnage. Sans réseau ni horloge propre, pour
 * servir à l'identique dans le navigateur et sur le serveur.
 *
 * Une condition vaut « remplie », « non remplie » ou « bloquée ». Une donnée absente ou périmée
 * bloque : elle ne déclenche rien et ne modifie pas l'état mémorisé.
 */

export type ConditionState = 'met' | 'unmet' | 'blocked';

/** Occurrence unique : un croisement, une publication, une ouverture. */
interface Occurrence {
  key: string;
  /** Événement à venir : une règle neuve le signale, alors qu'elle ignore le passé. */
  upcoming?: boolean;
}

export interface ConditionResult {
  state: ConditionState;
  /** Intitulé court, pour la première ligne d'une alerte. */
  title: string;
  /** Valeurs constatées, ou raison du blocage. */
  lines: AlertLine[];
  /** Présent pour une condition liée à un événement : chaque clé n'alerte qu'une fois. */
  occurrences?: Occurrence[];
  /** Référence qui change avec le temps : quand elle change, le seuil a bougé, pas le marché. */
  basis?: string;
}

const MINUTE = 60_000;
const DAY = 86_400_000;
/** Au-delà, un relevé ne décrit plus le marché actuel. */
const FRESH_MS = 3 * MINUTE;
const CLOSE_GRACE_MS = 3 * MINUTE;
/** Statistiques horaires : dernière période publiée, plus un retard raisonnable. */
const HOURLY_FRESH_MS = 150 * MINUTE;
const NEWS_FRESH_MS = 30 * MINUTE;
const VOLUME_BARS = 20;
const MAX_LINES = 5;

const number = (v: number, digits: number, signed = false) =>
  new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: digits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(v);
const dayHour = (t: number, timeZone: string) =>
  new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(t);
const beyond = (value: number, side: AlertSide, limit: number) =>
  side === 'above' ? value > limit : value < limit;
const state = (met: boolean): ConditionState => (met ? 'met' : 'unmet');

interface Context {
  market: AlertMarket | null;
  data: AlertData;
  now: number;
  /** Dernier contrôle réussi, pour rattraper un croisement manqué. */
  since: number | null;
  timeZone: string;
}
type Of<T extends AlertCondition['type']> = Extract<AlertCondition, { type: T }>;

/** Donnée absente ou périmée : la condition est bloquée, avec cette raison. */
class Blocked extends Error {}

function read<T>(feed: Feed<T>, now: number, maxAge: number, what: string): T {
  if ('missing' in feed) throw new Blocked(`${what} : ${feed.missing}`);
  if (now - feed.at > maxAge) throw new Blocked(`${what} : donnée périmée`);
  return feed.value;
}

/** Bougies clôturées, seulement si la dernière attendue est là. */
function closed({ data, now }: Context, m: AlertMarket, interval: AlertInterval) {
  const what = `Bougies ${ALERT_INTERVAL_LABEL[interval]}`;
  const bars = closedCandles(read(data.candles(m, interval), now, Infinity, what), now);
  const last = bars.at(-1);
  if (!last || now - last.closeTime > INTERVAL_MS[interval] + CLOSE_GRACE_MS)
    throw new Blocked(`${what} : donnée périmée`);
  return bars;
}

function checkCross(c: Of<'cross'>, ctx: Context, m: AlertMarket): ConditionResult {
  const bars = closed(ctx, m, c.interval);
  const name = ALERT_INTERVAL_LABEL[c.interval];
  const { lastCross: cross, state: trend } = scanTrend(bars);
  if (trend === null) throw new Blocked(`EMA 9/26 en ${name} : historique insuffisant`);
  const when = cross ? dayHour(cross.time + 1, ctx.timeZone) : '';
  const recent = cross && (cross.barsAgo === 0 || (ctx.since !== null && cross.time > ctx.since));
  if (!cross || !recent || (c.direction !== 'any' && c.direction !== cross.direction)) {
    return {
      state: 'unmet',
      title: describeCondition(c, m.quote),
      lines: [
        {
          text: cross
            ? `Dernier : ${SENSE_LABEL[cross.direction]}, ${when}`
            : `Aucun croisement en ${name} sur l’historique chargé`,
        },
      ],
      occurrences: [],
    };
  }
  const bar = bars.find((b) => b.closeTime === cross.time) as Candle;
  return {
    state: 'met',
    title: `EMA 9/26 ${SENSE_LABEL[cross.direction]} en ${name}`,
    lines: [
      {
        text: `Croisement ${SENSE_LABEL[cross.direction]} des EMA 9/26 en ${name}, clôture du ${when} à ${formatPrice(bar.close)} ${m.quote}`,
      },
    ],
    occurrences: [
      { key: `cross:${alertMarketId(m)}:${c.interval}:${cross.direction}:${cross.time}` },
    ],
  };
}

function checkAlignment(c: Of<'alignment'>, ctx: Context, m: AlertMarket): ConditionResult {
  const trends = c.intervals.map((i) => ({ i, trend: scanTrend(closed(ctx, m, i)).state }));
  const gap = trends.find((t) => t.trend === null);
  if (gap) throw new Blocked(`EMA 9/26 en ${ALERT_INTERVAL_LABEL[gap.i]} : historique insuffisant`);
  const first = trends[0]?.trend;
  const sense = first === 'bullish' || first === 'bearish' ? first : null;
  const aligned =
    sense !== null &&
    trends.every((t) => t.trend === sense) &&
    (c.direction === 'any' || c.direction === sense);
  return {
    state: state(aligned),
    title:
      aligned && sense
        ? `EMA 9/26 alignées, sens ${SENSE_LABEL[sense]}`
        : describeCondition(c, m.quote),
    lines: [
      {
        text: `EMA 9/26 : ${trends
          .map(
            ({ i, trend }) =>
              `${ALERT_INTERVAL_LABEL[i]} ${trend === 'bullish' || trend === 'bearish' ? SENSE_LABEL[trend] : 'à égalité'}`,
          )
          .join(', ')}`,
      },
    ],
  };
}

function checkVolume(c: Of<'volume'>, ctx: Context, m: AlertMarket): ConditionResult {
  const bars = closed(ctx, m, c.interval);
  const name = ALERT_INTERVAL_LABEL[c.interval];
  const last = bars.at(-1);
  const before = bars.slice(-VOLUME_BARS - 1, -1);
  const mean = before.reduce((sum, b) => sum + b.volume, 0) / VOLUME_BARS;
  if (!last || before.length < VOLUME_BARS || mean <= 0)
    throw new Blocked(`Volume ${name} : historique insuffisant`);
  const times = last.volume / mean;
  const met = times >= c.multiple;
  return {
    state: state(met),
    title: `Volume ${name} à ${number(times, 1)} fois la moyenne`,
    lines: [
      {
        text: `Bougie ${name} clôturée le ${dayHour(last.closeTime + 1, ctx.timeZone)} : ${number(last.volume, 2)} ${m.base}, soit ${number(times, 2)} fois la moyenne des ${VOLUME_BARS} précédentes`,
      },
    ],
    occurrences: met ? [{ key: `volume:${alertMarketId(m)}:${c.interval}:${last.openTime}` }] : [],
  };
}

/** Fenêtre d'une annonce : de l'avance choisie à l'heure dite, cinq minutes au moins. */
const inWindow = (time: number, before: number, now: number) => {
  const start = time - before * MINUTE;
  return now >= start && now < Math.max(time, start + 5 * MINUTE);
};
const countdown = (time: number, now: number) => {
  const left = Math.ceil((time - now) / MINUTE);
  return left > 0 ? `dans ${left} min` : 'maintenant';
};

function checkSession(c: Of<'session'>, { now, timeZone }: Context): ConditionResult {
  const venue = VENUES[c.venue];
  const today = dateKey(now, venue.timeZone);
  const name = `${c.event === 'open' ? 'Ouverture' : 'Clôture'} de ${venue.city}`;
  for (let i = 0; i < 15; i++) {
    const spans = exchangeSpans(venue, addDays(today, i));
    if (spans === null) throw new Blocked(`Calendrier ${venue.exchange} : date non couverte`);
    const time = c.event === 'open' ? spans[0]?.start : spans.at(-1)?.end;
    if (time === undefined) continue;
    const met = inWindow(time, c.before, now);
    if (!met && time <= now) continue;
    return {
      state: state(met),
      title: met ? `${name} ${countdown(time, now)}` : name,
      lines: [{ text: `${name} (${venue.exchange}) : ${dayHour(time, timeZone)}` }],
      occurrences: met ? [{ key: `session:${c.venue}:${c.event}:${time}`, upcoming: true }] : [],
    };
  }
  throw new Blocked(`Calendrier ${venue.exchange} : aucune séance trouvée`);
}

function checkMacro(c: Of<'macro'>, { data, now, timeZone }: Context): ConditionResult {
  const { events, failed } = data.macro();
  const wanted = events.filter((e) => c.impact === 'all' || e.impact === 'high');
  const due = wanted.filter((e) => inWindow(e.time, c.before, now));
  const line = (e: MacroEvent): AlertLine => ({
    text: `${MACRO_LABEL[e.kind]}${e.detail ? ` (${e.detail})` : ''} : ${dayHour(e.time, timeZone)}, source ${e.source}${e.tentative ? ', date provisoire' : ''}`,
    url: e.url,
  });
  const [first] = due;
  if (first) {
    const more = due.length - 1;
    return {
      state: 'met',
      title: `${MACRO_LABEL[first.kind]}${more > 0 ? ` et ${more} autre${more > 1 ? 's' : ''}` : ''}, ${countdown(first.time, now)}`,
      lines: due.map(line),
      occurrences: due.map((e) => ({ key: `macro:${e.id}`, upcoming: true })),
    };
  }
  // Une annonce propre à la source en panne pourrait manquer : le calme n'est pas affirmé.
  if (failed.length > 0) throw new Blocked(`Calendrier macro incomplet : ${failed.join(', ')}`);
  const next = wanted.filter((e) => e.time > now).sort((a, b) => a.time - b.time)[0];
  return {
    state: 'unmet',
    title: describeCondition(c, ''),
    lines: [next ? line(next) : { text: 'Aucune annonce prévue' }],
    occurrences: [],
  };
}

function checkNews(c: Of<'news'>, { data, now }: Context): ConditionResult {
  const all = read(data.news(), now, NEWS_FRESH_MS, 'Actualités');
  // Une maintenance annoncée porte une date future : elle compte le jour venu.
  const items = filterNews(all, c.category, '').filter((n) => n.time <= now && now - n.time <= DAY);
  const name = alertNewsLabel(c.category);
  return {
    state: state(items.length > 0),
    title: `Publication officielle : ${name}`,
    lines: items.length
      ? items.map((n) => ({ text: `${n.source} : ${n.title}`, url: n.url, lang: n.lang }))
      : [{ text: `${name} : aucune publication depuis 24 h` }],
    occurrences: items.map((n) => ({ key: `news:${n.url}` })),
  };
}

function check(c: AlertCondition, ctx: Context): ConditionResult {
  const { market, data, now, timeZone } = ctx;
  if (c.type === 'session') return checkSession(c, ctx);
  if (c.type === 'macro') return checkMacro(c, ctx);
  if (c.type === 'news') return checkNews(c, ctx);
  if (c.type === 'briefing') {
    const last = data.briefing();
    const b = last && now - last.generatedAt <= DAY ? last : null;
    return {
      state: state(b !== null),
      title: describeCondition(c, ''),
      lines: [{ text: b ? b.headline : 'Aucun briefing depuis 24 h' }],
      occurrences: b ? [{ key: `briefing:${b.id}` }] : [],
    };
  }
  if (!market) throw new Blocked('Aucun marché choisi');
  if (perpOnly(c.type) && market.kind === 'spot')
    throw new Blocked('Donnée propre aux perpétuels, absente en spot');
  const title = describeCondition(c, market.quote);
  switch (c.type) {
    case 'cross':
      return checkCross(c, ctx, market);
    case 'alignment':
      return checkAlignment(c, ctx, market);
    case 'volume':
      return checkVolume(c, ctx, market);
    case 'price': {
      const price = read(data.price(market), now, FRESH_MS, 'Prix');
      return {
        state: state(beyond(price, c.side, c.value)),
        title,
        lines: [
          {
            text: `Prix constaté ${formatPrice(price)} ${market.quote}, seuil ${formatPrice(c.value)}`,
          },
        ],
      };
    }
    case 'level': {
      const price = read(data.price(market), now, FRESH_MS, 'Prix');
      const daily = read(data.candles(market, '1d'), now, Infinity, 'Bougies 1 jour');
      const level = computeLevels(daily, now)[c.level];
      if (level === null) throw new Blocked(`Niveau indisponible : ${ALERT_LEVEL_LABEL[c.level]}`);
      return {
        state: state(beyond(price, c.side, level)),
        title,
        lines: [
          {
            text: `Prix constaté ${formatPrice(price)} ${market.quote}, ${ALERT_LEVEL_LABEL[c.level]} ${formatPrice(level)}`,
          },
        ],
        // À minuit UTC, l'ouverture du jour rejoint le prix : ce n'est pas un franchissement.
        ...(c.level === 'dailyOpen' ? { basis: String(Math.floor(now / DAY)) } : {}),
      };
    }
    case 'funding': {
      const f = read(data.funding(market), now, FRESH_MS, 'Funding');
      const rate = fundingView(f.rate, f.intervalHours).equivalent8h * 100;
      return {
        state: state(beyond(rate, c.side, c.percent)),
        title,
        lines: [
          {
            text: `Funding estimé ${number(rate, 4, true)} % en équivalent 8 h, soit ${number(f.rate * 100, 5, true)} % par période de ${number(f.intervalHours, 0)} h`,
          },
        ],
      };
    }
    case 'openInterest': {
      const oi = read(data.openInterest(market, c.hours), now, HOURLY_FRESH_MS, 'Open Interest');
      const change = (oi.to / oi.from - 1) * 100;
      if (!Number.isFinite(change)) throw new Blocked('Open Interest : relevé invalide');
      const size = c.move === 'up' ? change : c.move === 'down' ? -change : Math.abs(change);
      return {
        state: state(size >= c.percent),
        title: `Open Interest ${number(change, 2, true)} % en ${c.hours} h`,
        lines: [
          {
            text: `Open Interest ${number(oi.to, 0)} ${market.base}, ${number(change, 2, true)} % entre ${dayHour(oi.fromTime, timeZone)} et ${dayHour(oi.toTime, timeZone)}`,
          },
        ],
      };
    }
    case 'ratio': {
      const what = `Ratio long/short ${EXCHANGE_NAMES[c.source]}`;
      const ratio = read(data.ratio(c.source, market.coin), now, HOURLY_FRESH_MS, what);
      return {
        state: state(beyond(ratio, c.side, c.value)),
        title,
        lines: [
          {
            text: `${what} : ${number(ratio, 2)} (tous les comptes, période 1 h), seuil ${number(c.value, 2)}`,
          },
        ],
      };
    }
  }
}

function checkSafely(c: AlertCondition, ctx: Context): ConditionResult {
  try {
    return check(c, ctx);
  } catch (err) {
    if (!(err instanceof Blocked)) throw err;
    const title = describeCondition(c, ctx.market?.quote ?? '');
    return { state: 'blocked', title, lines: [{ text: err.message }] };
  }
}

/** Compare le dernier relevé à celui d'il y a `hours` heures, à dix minutes près. */
export function compareOpenInterest(
  samples: readonly OpenInterestSample[],
  hours: OiWindow,
  own: boolean,
): ReturnType<AlertData['openInterest']> {
  const last = samples.at(-1);
  if (!last) return { missing: 'aucun relevé' };
  const target = last.time - hours * 60 * MINUTE;
  const gap = (s: OpenInterestSample) => Math.abs(s.time - target);
  const first = samples.reduce((best, s) => (gap(s) < gap(best) ? s : best), last);
  if (gap(first) > 10 * MINUTE) {
    return {
      missing: own
        ? `aucun historique public, relevé par SENTINEL : ${hours} h de surveillance nécessaires`
        : `aucun relevé il y a ${hours} h`,
    };
  }
  return {
    at: last.time,
    value: {
      from: first.openInterest,
      to: last.openInterest,
      fromTime: first.time,
      toTime: last.time,
    },
  };
}

/* ---------- Transitions ---------- */

interface UnitState {
  met: boolean;
  basis?: string | undefined;
  at: number;
}

/** Mémoire d'une règle, conservée entre deux contrôles et après un rechargement. */
export interface RuleRuntime {
  revision: number;
  /** Une seule entrée pour un ET, une par condition pour un OU. */
  units: Record<string, UnitState>;
  /** Occurrences déjà traitées, de la plus ancienne à la plus récente. */
  seen: string[];
  firedAt: number | null;
  /** Alertes retenues par le délai de répétition depuis la dernière envoyée. */
  held: number;
}

const MAX_SEEN = 400;
/** Au-delà de ce silence, une alerte est dite constatée après une interruption. */
export const ALERT_LATE_MS = 10 * MINUTE;

export interface RuleCheck {
  state: ConditionState;
  results: ConditionResult[];
  runtime: RuleRuntime;
  alert: AlertDraft | null;
}

/** ET : une condition non remplie suffit à conclure, même si une autre est bloquée. */
function every(results: readonly ConditionResult[]): ConditionState {
  if (results.some((r) => r.state === 'unmet')) return 'unmet';
  return results.some((r) => r.state === 'blocked') ? 'blocked' : 'met';
}
function some(results: readonly ConditionResult[]): ConditionState {
  if (results.some((r) => r.state === 'met')) return 'met';
  return results.some((r) => r.state === 'blocked') ? 'blocked' : 'unmet';
}

/**
 * Contrôle d'une règle. Une alerte part quand la règle devient vraie, ou à chaque nouvelle
 * occurrence d'un événement ; jamais au premier contrôle, sauf pour un événement encore à venir.
 */
export function checkRule(
  rule: AlertRule,
  data: AlertData,
  previous: RuleRuntime | undefined,
  now: number,
  timeZone: string,
  /** Interruption connue depuis le dernier contrôle ; sinon déduite de son ancienneté. */
  interrupted?: boolean,
): RuleCheck {
  const memory: RuleRuntime =
    previous?.revision === rule.revision
      ? previous
      : { revision: rule.revision, units: {}, seen: [], firedAt: null, held: 0 };
  const all = rule.combine === 'all';
  const unitOf = (i: number) => (all ? 'all' : String(i));
  const results = rule.conditions.map((c, i) =>
    checkSafely(c, {
      market: rule.market,
      data,
      now,
      since: memory.units[unitOf(i)]?.at ?? null,
      timeZone,
    }),
  );

  const units = { ...memory.units };
  const seen = new Set(memory.seen);
  const fired: ConditionResult[] = [];
  const keys: string[] = [];
  let late = false;
  for (const id of new Set(results.map((_, i) => unitOf(i)))) {
    const group = results.filter((_, i) => unitOf(i) === id);
    const whole = every(group);
    if (whole === 'blocked') continue;
    const before = memory.units[id];
    const basis = group.flatMap((r) => r.basis ?? []).join('|') || undefined;
    units[id] = { met: whole === 'met', basis, at: now };
    if (whole === 'unmet') continue;

    const fresh = group.flatMap((r) => r.occurrences ?? []).filter((o) => !seen.has(o.key));
    for (const o of fresh) seen.add(o.key);
    const signalled = fresh.filter((o) => before || o.upcoming);
    const timed = group.some((r) => r.occurrences);
    const trigger = timed
      ? signalled.length > 0
      : before !== undefined && !before.met && before.basis === basis;
    if (!trigger) continue;
    const wanted = new Set(signalled.map((o) => o.key));
    fired.push(...group.map((r) => onlySignalled(r, wanted)));
    keys.push(...(timed ? wanted : [`state:${id}:${now}`]));
    const gap = interrupted ?? (before !== undefined && now - before.at > ALERT_LATE_MS);
    if (before && gap && !signalled.some((o) => o.upcoming)) late = true;
  }

  const held =
    fired.length > 0 && memory.firedAt !== null && now - memory.firedAt < rule.cooldown * MINUTE;
  const send = fired.length > 0 && !held;
  return {
    state: all ? every(results) : some(results),
    results,
    runtime: {
      revision: rule.revision,
      units,
      seen: [...seen].slice(-MAX_SEEN),
      firedAt: send ? now : memory.firedAt,
      held: send ? 0 : memory.held + (held ? 1 : 0),
    },
    alert: send ? draft(rule, fired, keys, late) : null,
  };
}

/** D'une liste d'actualités ou d'annonces, seulement celles qui n'ont pas encore été signalées. */
function onlySignalled(r: ConditionResult, keys: ReadonlySet<string>): ConditionResult {
  const { occurrences } = r;
  if (occurrences?.length !== r.lines.length) return r;
  const lines = r.lines.filter((_, i) => keys.has(occurrences[i]?.key ?? ''));
  return lines.length > 0 ? { ...r, lines } : r;
}

function draft(
  rule: AlertRule,
  fired: readonly ConditionResult[],
  keys: readonly string[],
  late: boolean,
): AlertDraft {
  const titles = [...new Set(fired.map((r) => r.title))];
  const what =
    titles.length > 2
      ? `${titles[0]}, et ${titles.length - 1} autres conditions`
      : titles.join(' et ');
  const lines = fired.flatMap((r) => r.lines);
  const rest = lines.length - MAX_LINES;
  return {
    id: `${rule.id}:${rule.revision}:${keys.slice(0, 3).join('+')}`,
    title: rule.market ? `${rule.market.base} · ${what}` : what,
    lines: [
      ...lines.slice(0, MAX_LINES),
      ...(rest > 0 ? [{ text: `Et ${rest} autre${rest > 1 ? 's' : ''}` }] : []),
    ],
    late,
  };
}
