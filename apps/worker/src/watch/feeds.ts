import {
  SourceError,
  hyperliquid,
  hyperliquidSource,
  hyperliquidSpotSource,
} from '@sentinel/adapters';
import { macroCalendarSchema, type MacroCalendar } from '@sentinel/adapters/macro';
import {
  EMA_WARMUP_BARS,
  INTERVAL_MS,
  alertMarketId,
  candleCloseTime,
  compareOpenInterest,
  mergeCandles,
  mergeMacroEvents,
  needId,
  nextCandleLoad,
  scheduledMacroEvents,
  type AlertData,
  type AlertInterval,
  type AlertMarket,
  type AlertNeed,
  type Candle,
  type Feed,
  type MacroEvent,
  type OpenInterestSample,
} from '@sentinel/core';
import { macroCalendar } from '../macro.ts';

const MINUTE = 60_000;
const TIMEOUT_MS = 10_000;
const PARALLEL = 3;
/** Même profondeur que dans le navigateur : les EMA sont identiques. */
const BARS = EMA_WARMUP_BARS + 140;
const OI_EVERY_MS = 5 * MINUTE;
const OI_KEEP_MS = 25 * 60 * MINUTE;

/**
 * Offre gratuite : 10 ms de calcul et 50 requêtes par passage. Les relevés lourds (historique
 * complet, calendrier, contexte de tous les contrats) sont étalés sur plusieurs passages.
 */
const MAX_HEAVY = 2;
const MAX_REQUESTS = 30;

/** Bougie compacte : ouverture, prix, volume. L'heure de clôture se recalcule. */
type Row = [number, number, number, number, number, number];

export interface StoredFeed {
  id: string;
  value: string | null;
  at: number;
  next_at: number;
  error: string | null;
}

interface Job {
  id: string;
  heavy: boolean;
  requests: number;
  run: () => Promise<void>;
}

const sourceOf = (m: AlertMarket) =>
  m.kind === 'spot' ? hyperliquidSpotSource : hyperliquidSource;

function reason(err: unknown): string {
  if (err instanceof SourceError) return err.message;
  const name = err instanceof Error ? err.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return 'la source ne répond pas';
  return 'source injoignable';
}

/**
 * Valeur écrite par ce même fichier, relue sans nouvelle vérification par économie de calcul.
 * `null` si elle est illisible : elle est alors redemandée.
 */
function parsed<T>(text: string | null, read: (raw: unknown) => T): T | null {
  try {
    return text === null ? null : read(JSON.parse(text));
  } catch {
    return null;
  }
}

type Contexts = Feed<Awaited<ReturnType<typeof hyperliquid.fetchAssetContexts>>>;

let scheduled: MacroEvent[] | null = null;

/** Relevés d'un passage : ceux gardés en base, complétés par ce qui est échu. */
export class ServerFeeds implements AlertData {
  private readonly stored: Map<string, StoredFeed>;
  private readonly changed = new Map<string, StoredFeed>();
  private readonly bars = new Map<string, readonly Candle[]>();
  private readonly prices = new Map<string, Feed<number>>();
  /** Contexte de tous les contrats, par marché d'opérateur (vide pour Hyperliquid même). */
  private readonly contexts = new Map<string, Contexts>();
  private calendar: MacroCalendar | null | undefined;
  asked = 0;
  failed = 0;
  requests = 0;

  constructor(
    rows: readonly StoredFeed[],
    private readonly now: number,
  ) {
    this.stored = new Map(rows.map((r) => [r.id, r]));
  }

  /** Relevés modifiés par ce passage, à garder en base. */
  changes = (): StoredFeed[] => [...this.changed.values()];
  nextAt = (id: string): number => this.row(id)?.next_at ?? 0;
  private row = (id: string) => this.changed.get(id) ?? this.stored.get(id);

  price = (m: AlertMarket): Feed<number> =>
    this.prices.get(alertMarketId(m)) ?? { missing: 'relevé en attente' };

  candles = (m: AlertMarket, interval: AlertInterval): Feed<readonly Candle[]> => {
    const id = needId({ kind: 'candles', market: m, interval });
    const row = this.row(id);
    const value = this.barsOf(id, interval);
    return row && value.length > 0
      ? { value, at: row.at }
      : { missing: row?.error ?? 'relevé en attente' };
  };

  funding: AlertData['funding'] = (m) => {
    const ctx = this.context(m);
    return 'missing' in ctx
      ? ctx
      : {
          at: ctx.at,
          value: {
            rate: ctx.value.funding,
            intervalHours: hyperliquid.HL_FUNDING_INTERVAL_HOURS,
          },
        };
  };

  private context(m: AlertMarket): Feed<hyperliquid.HlMarketContext> {
    const all = this.contexts.get(hyperliquid.splitHlCoin(m.coin).dex);
    if (!all) return { missing: 'relevé en attente' };
    if ('missing' in all) return all;
    const value = all.value.get(m.coin);
    return value ? { value, at: all.at } : { missing: 'contrat introuvable' };
  }

  openInterest: AlertData['openInterest'] = (m, hours) => {
    const id = needId({ kind: 'openInterest', market: m });
    const samples = this.samples(id);
    const row = this.row(id);
    if (samples.length === 0) return { missing: row?.error ?? 'premier relevé en attente' };
    return compareOpenInterest(samples, hours, true);
  };

  macro = () => {
    scheduled ??= scheduledMacroEvents();
    this.calendar ??= parsed(this.row('macro')?.value ?? null, (v) => macroCalendarSchema.parse(v));
    return this.calendar
      ? { events: mergeMacroEvents(this.calendar.events, scheduled), failed: this.calendar.failed }
      : { events: scheduled, failed: ['BEA', 'Fed'] };
  };

  // Jamais demandés : les règles qui en ont besoin restent dans le navigateur.
  ratio = () => ({ missing: 'non relevé par le serveur' });
  news = () => ({ missing: 'non relevé par le serveur' });
  briefing = () => null;

  private barsOf(id: string, interval: AlertInterval): readonly Candle[] {
    let bars = this.bars.get(id);
    if (!bars) {
      const rows = parsed(this.row(id)?.value ?? null, (v) => v as Row[]) ?? [];
      bars = rows.map(([openTime, open, high, low, close, volume]) => ({
        openTime,
        closeTime: candleCloseTime(openTime, interval),
        open,
        high,
        low,
        close,
        volume,
      }));
      this.bars.set(id, bars);
    }
    return bars;
  }

  private samples = (id: string): OpenInterestSample[] =>
    parsed(this.row(id)?.value ?? null, (v) => v as OpenInterestSample[]) ?? [];

  /**
   * Relève ce qui est échu pour les règles dues, de la plus ancienne à la plus récente. Rend
   * celles dont toutes les données ont pu être demandées ; les autres attendent le passage suivant.
   */
  async refresh<T extends { needs: readonly AlertNeed[] }>(due: readonly T[]): Promise<T[]> {
    const jobs = new Map<string, Job>();
    let heavy = 0;
    const ready = due.filter(({ needs }) => {
      const wanted = new Map(needs.flatMap((n) => this.job(n) ?? []).map((j) => [j.id, j]));
      const added = [...wanted.values()].filter((j) => !jobs.has(j.id));
      const weight = added.filter((j) => j.heavy).length;
      const requests = added.reduce((sum, j) => sum + j.requests, 0);
      // Une règle trop gourmande passe seule plutôt que jamais.
      const full = heavy + weight > MAX_HEAVY || this.requests + requests > MAX_REQUESTS;
      if (full && jobs.size > 0) return false;
      heavy += weight;
      this.requests += requests;
      for (const j of added) jobs.set(j.id, j);
      return true;
    });
    await this.run([...jobs.values()]);
    const oi = ready.flatMap((r) => r.needs).filter((n) => n.kind === 'openInterest');
    for (const n of oi) this.recordOpenInterest(needId(n), n.market);
    return ready;
  }

  /** Hyperliquid ne publie pas d'historique : un relevé toutes les cinq minutes, gardé 25 h. */
  private recordOpenInterest(id: string, m: AlertMarket) {
    if (this.nextAt(id) > this.now) return;
    const ctx = this.context(m);
    if ('missing' in ctx) {
      this.fail(id, new SourceError(ctx.missing, m.exchange));
      return;
    }
    const recent = this.samples(id).filter((s) => s.time >= this.now - OI_KEEP_MS);
    const sample = { time: this.now, openInterest: ctx.value.openInterest };
    this.keep(id, [...recent, sample], this.now + OI_EVERY_MS);
  }

  /** Dernier échange d'un marché, pour compléter une alerte. */
  async lastPrice(m: AlertMarket): Promise<Feed<number>> {
    if (!this.prices.has(alertMarketId(m))) {
      this.requests += 1;
      await this.loadPrice(m);
    }
    return this.price(m);
  }

  private async run(jobs: Job[]): Promise<void> {
    this.asked += jobs.length;
    const worker = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) await job.run();
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
  }

  private limit = () => ({ signal: AbortSignal.timeout(TIMEOUT_MS) });

  private keep(id: string, value: unknown, next: number) {
    const text = JSON.stringify(value);
    this.changed.set(id, { id, value: text, at: this.now, next_at: next, error: null });
  }

  /** Un échec garde la valeur précédente, que le moteur refuse une fois périmée. */
  private fail(id: string, err: unknown) {
    this.failed += 1;
    const old = this.row(id);
    this.changed.set(id, {
      id,
      value: old?.value ?? null,
      at: old?.at ?? this.now,
      next_at: this.now + MINUTE / 2,
      error: reason(err),
    });
  }

  private job(n: AlertNeed): Job | null {
    const id = needId(n);
    const due = this.nextAt(id) <= this.now;
    switch (n.kind) {
      case 'price':
        return { id, heavy: false, requests: 1, run: () => this.loadPrice(n.market) };
      case 'candles': {
        if (!due) return null;
        const known = this.barsOf(id, n.interval).at(-2);
        const missing = known
          ? Math.ceil((this.now - known.openTime) / INTERVAL_MS[n.interval]) + 1
          : BARS;
        return {
          id,
          heavy: missing > 50,
          requests: 1,
          run: () => this.loadCandles(id, n.market, n.interval, Math.min(BARS, missing)),
        };
      }
      case 'funding':
        return this.contextJob(n.market);
      case 'openInterest':
        return due ? this.contextJob(n.market) : null;
      case 'macro':
        return due ? { id, heavy: true, requests: 2, run: () => this.loadMacro(id) } : null;
      default:
        return null;
    }
  }

  private contextJob(m: AlertMarket): Job {
    const { dex } = hyperliquid.splitHlCoin(m.coin);
    return { id: `contexts:${dex}`, heavy: true, requests: 1, run: () => this.loadContexts(dex) };
  }

  private async loadPrice(m: AlertMarket) {
    const key = alertMarketId(m);
    try {
      const last = (await sourceOf(m).fetchCandles(m.coin, '5m', 3, this.limit())).at(-1);
      if (!last) throw new SourceError('aucun échange récent', m.exchange);
      // Sans échange depuis la dernière bougie, le prix date de la fin de celle-ci.
      this.prices.set(key, { value: last.close, at: Math.min(this.now, last.closeTime) });
    } catch (err) {
      this.failed += 1;
      this.prices.set(key, { missing: reason(err) });
    }
  }

  private async loadCandles(id: string, m: AlertMarket, interval: AlertInterval, count: number) {
    try {
      const fresh = await sourceOf(m).fetchCandles(m.coin, interval, count, this.limit());
      const old = count < BARS ? this.barsOf(id, interval) : [];
      const bars = mergeCandles(old, fresh).slice(-BARS);
      this.bars.set(id, bars);
      const rows = bars.map((c): Row => [c.openTime, c.open, c.high, c.low, c.close, c.volume]);
      this.keep(id, rows, nextCandleLoad(bars, interval, this.now));
    } catch (err) {
      this.fail(id, err);
    }
  }

  private async loadContexts(dex: string) {
    try {
      const value = await hyperliquid.fetchAssetContexts({ ...this.limit(), dex });
      this.contexts.set(dex, { value, at: this.now });
    } catch (err) {
      this.failed += 1;
      this.contexts.set(dex, { missing: reason(err) });
    }
  }

  private async loadMacro(id: string) {
    const calendar = await macroCalendar(this.now);
    this.calendar = calendar;
    if (calendar.failed.length > 1) this.failed += 1;
    this.keep(id, calendar, this.now + (calendar.failed.length > 0 ? 2 : 30) * MINUTE);
  }
}
