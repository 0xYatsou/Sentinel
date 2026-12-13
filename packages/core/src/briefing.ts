import { fundingView } from './funding.ts';
import { MACRO_LABEL, type MacroEvent } from './macro.ts';
import { DAILY_SERIES, type DailyQuote } from './markets.ts';
import type { NewsCategory, NewsGroup } from './news.ts';
import { NYSE_TIMEZONE, isCalendarCovered, sessionFor, type NyseSession } from './nyse.ts';
import type { TrendCell } from './scanner.ts';
import { addDays, dateKey } from './tz.ts';

/**
 * Briefing d'ouverture de New York : phrases fixes remplies par des données réelles. Aucune IA,
 * aucune prévision, aucun conseil. Une donnée absente est nommée, jamais remplacée.
 */

/** opening : à l'ouverture ; catchup : rattrapage pendant la séance ; manual : à la demande. */
export type BriefingKind = 'opening' | 'catchup' | 'manual';

/** Au-delà de ce délai après 9 h 30, le briefing automatique est un rattrapage. */
export const OPENING_GRACE_MS = 5 * 60_000;

/** Briefing automatique à produire maintenant : une seule fois par date de séance. */
export function dueBriefing(
  now: number,
  done: ReadonlySet<string>,
): { session: NyseSession; kind: 'opening' | 'catchup' } | null {
  const key = dateKey(now, NYSE_TIMEZONE);
  if (!isCalendarCovered(key) || done.has(key)) return null;
  const session = sessionFor(key);
  if (!session || now < session.open || now >= session.close) return null;
  return { session, kind: now - session.open <= OPENING_GRACE_MS ? 'opening' : 'catchup' };
}

/** Dernière séance terminée à l'instant `now` : point de comparaison du briefing. */
export function lastClosedSession(now: number): NyseSession | null {
  let key = dateKey(now, NYSE_TIMEZONE);
  for (let i = 0; i < 15 && isCalendarCovered(key); i++) {
    const s = sessionFor(key);
    if (s && s.close <= now) return s;
    key = addDays(key, -1);
  }
  return null;
}

/** Grandeurs gardées pour être comparées au briefing suivant. */
export interface BriefingMarks {
  openInterest: number | null;
  gold: number | null;
}

export interface BriefingInput {
  kind: BriefingKind;
  now: number;
  timeZone: string;
  /** Séance concernée : en cours, ou prochaine pour un briefing manuel hors séance. */
  session: NyseSession | null;
  previous: NyseSession | null;
  /** Derniers échanges des perpétuels Hyperliquid, en USDC. BTC en premier. */
  prices: { coin: string; price: number | null; previousClose: number | null }[];
  /** BTC à 9 h 30, utile à un rattrapage. */
  btcAtOpen: number | null;
  btcDailyOpen: number | null;
  btcTrend: { interval: '1h' | '4h' | '1d'; cell: TrendCell | null }[];
  btcFunding: { rate: number; intervalHours: number } | null;
  btcOpenInterest: number | null;
  ratio: { exchange: string; instrument: string; ratio: number; longShare: number } | null;
  gold: { price: number; time: number } | null;
  daily: readonly DailyQuote[];
  events: readonly MacroEvent[];
  /** `null` : fil injoignable. */
  news: readonly NewsGroup[] | null;
  /** Sources en direct sans réponse : calendrier, actualités, séries. */
  failed: readonly string[];
  last: { generatedAt: number; marks: BriefingMarks } | null;
}

export interface BriefingLine {
  text: string;
  /** Publication originale, pour une actualité ou un événement. */
  url?: string | undefined;
  lang?: 'en' | 'fr' | undefined;
}
export interface BriefingSection {
  title: string;
  lines: BriefingLine[];
}
export interface Briefing {
  /** Date de séance pour un briefing automatique, « manual:<instant> » sinon. */
  id: string;
  kind: BriefingKind;
  /** Date de séance, ou `null` hors calendrier. */
  session: string | null;
  openedAt: number | null;
  generatedAt: number;
  headline: string;
  sections: BriefingSection[];
  /** Données manquantes ou anciennes. */
  gaps: string[];
  sources: string[];
  marks: BriefingMarks;
}

const number = (v: number, digits: number) =>
  new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v);
const signed = (v: number, digits: number) =>
  new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  }).format(v);
const pct = (ratio: number, digits = 2) => `${signed(ratio * 100, digits)}\u00a0%`;
const price = (v: number) => number(v, v >= 1000 ? 0 : v >= 1 ? 2 : 4);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const INTERVAL_NAME = { '1h': '1 h', '4h': '4 h', '1d': '1 jour' } as const;
const DAILY_IN_BRIEFING = [
  'wti',
  'brent',
  'sp500',
  'nasdaq100',
  'vix',
  'us2y',
  'us10y',
  'dollar',
] as const;

/** Une série journalière plus vieille que cela est signalée. */
const OLD_DAILY_MS = 4 * 86_400_000;
const OLD_GOLD_MS = 3_600_000;

const MAX_NEWS = 5;
/** Ordre d'intérêt pour un briefing de marché ; à rang égal, la plus récente d'abord. */
const NEWS_RANK: readonly NewsCategory[] = [
  'centralBanks',
  'macro',
  'etf',
  'crypto',
  'energy',
  'geopolitics',
  'regulation',
  'government',
];

/** Publications d'institutions parues depuis `since`, deux au plus par source. */
export function pickNews(news: readonly NewsGroup[], since: number, now: number): NewsGroup[] {
  const rank = (n: NewsGroup) =>
    Math.min(...n.categories.map((c) => NEWS_RANK.indexOf(c)).map((i) => (i < 0 ? 99 : i)));
  const perSource = new Map<string, number>();
  return news
    .filter((n) => n.time > since && n.time <= now && !n.categories.includes('exchanges'))
    .sort((a, b) => rank(a) - rank(b) || b.time - a.time)
    .filter((n) => {
      const count = (perSource.get(n.source) ?? 0) + 1;
      perSource.set(n.source, count);
      return count <= 2;
    })
    .slice(0, MAX_NEWS);
}

export function buildBriefing(input: BriefingInput): Briefing {
  const { now, timeZone, previous, session, last } = input;
  const format = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('fr-FR', { timeZone, ...o });
  const clock = format({ hour: '2-digit', minute: '2-digit' });
  const full = format({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  // Date d'une série : jour calendaire, sans conversion de fuseau.
  const day = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const gaps: string[] = [];
  const sources = new Set<string>();

  // Crypto
  const crypto: BriefingLine[] = [];
  const btc = input.prices.find((p) => p.coin === 'BTC');
  const since = previous ? `depuis la clôture de New York (${full.format(previous.close)})` : '';
  let headline = 'Cours du BTC indisponible';
  const move = (p: { price: number | null; previousClose: number | null }) =>
    p.price !== null && p.previousClose !== null && p.previousClose > 0
      ? p.price / p.previousClose - 1
      : null;
  if (btc?.price != null) {
    const change = move(btc);
    headline = `BTC ${price(btc.price)} USDC`;
    if (change !== null && previous) {
      headline += `, ${pct(change)} depuis la dernière clôture de New York`;
      crypto.push({ text: `BTC cote ${price(btc.price)} USDC, ${pct(change)} ${since}.` });
    } else {
      crypto.push({ text: `BTC cote ${price(btc.price)} USDC.` });
      gaps.push('Cours du BTC à la dernière clôture de New York');
    }
    if (input.kind === 'catchup' && input.btcAtOpen !== null && session) {
      const text = `À l’ouverture (${clock.format(session.open)}), BTC cotait ${price(input.btcAtOpen)} USDC, soit ${pct(btc.price / input.btcAtOpen - 1)} depuis.`;
      crypto.push({ text });
    }
  } else gaps.push('Cours du BTC');

  const others = input.prices.filter((p) => p.coin !== 'BTC');
  const known = others.flatMap((p) => {
    const change = move(p);
    return p.price === null || change === null
      ? []
      : [`${p.coin} ${pct(change)} (${price(p.price)} USDC)`];
  });
  if (known.length > 0) crypto.push({ text: `Sur la même période : ${known.join(', ')}.` });
  const unknown = others.filter((p) => move(p) === null).map((p) => p.coin);
  if (unknown.length > 0) gaps.push(`Évolution de ${unknown.join(', ')}`);
  if (input.prices.some((p) => p.price !== null)) sources.add('Hyperliquid (perpétuels, USDC)');

  if (btc?.price != null && input.btcDailyOpen) {
    const gap = btc.price / input.btcDailyOpen - 1;
    const where = gap > 0 ? 'au-dessus de' : gap < 0 ? 'en dessous de' : 'exactement à';
    const size = gap === 0 ? '' : `${number(Math.abs(gap) * 100, 2)} % `;
    const text = `BTC se situe ${size}${where} son Daily Open (${price(input.btcDailyOpen)} USDC, 00:00 UTC).`;
    crypto.push({ text });
  } else gaps.push('Daily Open du BTC');

  const trends = input.btcTrend.flatMap(({ interval, cell }) => {
    if (cell?.state !== 'bullish' && cell?.state !== 'bearish') {
      gaps.push(`EMA 9/26 du BTC en ${INTERVAL_NAME[interval]}`);
      return [];
    }
    const side = cell.state === 'bullish' ? 'au-dessus' : 'en dessous';
    const cross = cell.lastCross;
    const age = cross
      ? cross.barsAgo === 0
        ? ', croisement à la dernière clôture'
        : `, croisement il y a ${cross.barsAgo} bougie${cross.barsAgo > 1 ? 's' : ''}`
      : '';
    return [`${INTERVAL_NAME[interval]} ${side}${age}`];
  });
  if (trends.length > 0) {
    crypto.push({ text: `EMA 9 du BTC par rapport à l’EMA 26 : ${trends.join(' ; ')}.` });
  }

  if (input.btcFunding) {
    const f = fundingView(input.btcFunding.rate, input.btcFunding.intervalHours);
    const payer =
      f.rate > 0
        ? ' : les longs paient les shorts'
        : f.rate < 0
          ? ' : les shorts paient les longs'
          : '';
    const text = `Funding estimé du BTC : ${pct(f.rate, 4)} sur ${f.intervalHours} h, soit ${pct(f.equivalent8h, 4)} en équivalent 8 h${payer}.`;
    crypto.push({ text });
  } else gaps.push('Funding du BTC');

  if (input.btcOpenInterest !== null) {
    const before = last?.marks.openInterest;
    const change =
      last && before
        ? `, ${pct(input.btcOpenInterest / before - 1)} depuis le briefing du ${full.format(last.generatedAt)}`
        : '';
    const text = `Open Interest du BTC : ${number(input.btcOpenInterest, 0)} BTC${change}.`;
    crypto.push({ text });
  } else gaps.push('Open Interest du BTC');

  if (input.ratio) {
    const { exchange, instrument, ratio, longShare } = input.ratio;
    const text = `Ratio long/short ${exchange} (${instrument}, tous les comptes) : ${number(ratio, 2)}, soit ${number(longShare * 100, 1)} % de comptes longs.`;
    crypto.push({ text });
    sources.add(`${exchange} (ratio long/short)`);
  } else gaps.push('Ratio long/short');

  // Autres marchés
  const markets: BriefingLine[] = [];
  if (input.gold) {
    const before = last?.marks.gold;
    const change =
      last && before
        ? `, ${pct(input.gold.price / before - 1)} depuis le briefing du ${full.format(last.generatedAt)}`
        : '';
    markets.push({
      text: `Or XAU/USD : ${number(input.gold.price, 2)} USD l’once (prix indicatif)${change}.`,
    });
    sources.add('gold-api.com');
    if (now - input.gold.time > OLD_GOLD_MS) {
      gaps.push(`Or : valeur du ${full.format(input.gold.time)}`);
    }
  } else gaps.push('Or');
  for (const id of DAILY_IN_BRIEFING) {
    const meta = DAILY_SERIES[id];
    const q = input.daily.find((d) => d.id === id);
    if (!q) {
      gaps.push(meta.label);
      continue;
    }
    const date = day.format(Date.parse(q.date));
    const change =
      q.change === null
        ? ''
        : meta.change === 'percent'
          ? `, ${pct(q.change)}`
          : meta.change === 'basisPoints'
            ? `, ${signed(q.change, 0)} pb`
            : `, ${signed(q.change, 2)} pts`;
    const versus = change ? ' sur la valeur précédente' : '';
    const unit = meta.unit === 'points' ? '' : ` ${meta.unit}`;
    markets.push({
      text: `${meta.label} : ${number(q.value, 2)}${unit} le ${date}${change}${versus}.`,
    });
    sources.add('FRED (séries journalières)');
    if (now - Date.parse(q.date) > OLD_DAILY_MS) gaps.push(`${meta.label} : valeur du ${date}`);
  }

  // Événements
  const agenda: BriefingLine[] = [];
  const today = session?.date ?? dateKey(now, NYSE_TIMEZONE);
  const eventLine = (e: MacroEvent, at: string): BriefingLine => ({
    text: `${upper(at)} : ${MACRO_LABEL[e.kind]}${e.impact === 'high' ? ' (fort impact)' : ''}${e.tentative ? ', date provisoire' : ''}${e.time <= now ? ', déjà publié' : ''}.`,
    url: e.url,
  });
  const ofDay = input.events.filter((e) => dateKey(e.time, NYSE_TIMEZONE) === today);
  for (const e of ofDay) agenda.push(eventLine(e, clock.format(e.time)));
  if (ofDay.length === 0) {
    agenda.push({ text: 'Aucune publication américaine suivie le jour de cette séance.' });
  }
  const next = input.events.find(
    (e) => e.time > now && e.impact === 'high' && dateKey(e.time, NYSE_TIMEZONE) !== today,
  );
  if (next) agenda.push(eventLine(next, `prochain rendez-vous majeur, ${full.format(next.time)}`));
  for (const e of input.events) sources.add(`${e.source} (calendrier)`);
  if (session?.earlyClose) {
    agenda.push({ text: `Clôture anticipée du NYSE à ${clock.format(session.close)}.` });
  }

  // Publications
  const news: BriefingLine[] = [];
  if (input.news) {
    const picked = pickNews(input.news, previous?.close ?? now - 86_400_000, now);
    for (const n of picked) {
      news.push({ text: `${n.source} : ${n.title}`, url: n.url, lang: n.lang });
      sources.add(n.source);
    }
    if (picked.length === 0) {
      news.push({ text: 'Aucune publication d’institution depuis la dernière clôture.' });
    }
  } else gaps.push('Actualités officielles');
  if (input.failed.length > 0) gaps.push(`Sources sans réponse : ${input.failed.join(', ')}`);

  const sections = [
    { title: 'Crypto', lines: crypto },
    { title: 'Or, pétrole, indices et taux', lines: markets },
    { title: 'Événements', lines: agenda },
    { title: 'Publications officielles', lines: news },
  ].filter((s) => s.lines.length > 0);

  return {
    id: input.kind === 'manual' || !session ? `manual:${now}` : session.date,
    kind: input.kind,
    session: session?.date ?? null,
    openedAt: session?.open ?? null,
    generatedAt: now,
    headline,
    sections,
    gaps,
    sources: [...sources],
    marks: { openInterest: input.btcOpenInterest, gold: input.gold?.price ?? null },
  };
}

const MAX_ARCHIVE = 60;

/** Ajoute un briefing à l'archive, du plus récent au plus ancien ; jamais deux fois la même clé. */
export function archiveBriefing(archive: readonly Briefing[], next: Briefing): Briefing[] {
  if (archive.some((b) => b.id === next.id)) return [...archive];
  return [next, ...archive].sort((a, b) => b.generatedAt - a.generatedAt).slice(0, MAX_ARCHIVE);
}
