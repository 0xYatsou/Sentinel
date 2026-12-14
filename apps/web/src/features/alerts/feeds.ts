import {
  OKX_OI_RELAY,
  OKX_RATIO_RELAY,
  SourceError,
  fetchLongShort,
  fetchOpenInterestHistory,
  hasOiHistory,
  type DerivativesSnapshot,
} from '@sentinel/adapters';
import { macroCalendarSchema, type MacroCalendar } from '@sentinel/adapters/macro';
import { newsSchema } from '@sentinel/adapters/news';
import {
  EMA_WARMUP_BARS,
  INTERVAL_MS,
  alertMarketId,
  compareOpenInterest,
  mergeMacroEvents,
  needId,
  scheduledMacroEvents,
  type AlertData,
  type AlertInterval,
  type AlertMarket,
  type AlertNeed,
  type Candle,
  type Feed,
  type NewsGroup,
  type OpenInterestSample,
} from '@sentinel/core';
import { loadBriefings } from '../briefing/useBriefing.ts';
import { sourceFor } from '../market/sources.ts';
import { oiStore } from './store.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TIMEOUT_MS = 10_000;
const REFRESH_MS = 20_000;
/** Requêtes simultanées vers une même source. */
const PARALLEL = 3;
/** Le temps que la plateforme publie la bougie qui vient de se clôturer. */
const CLOSE_DELAY_MS = 3_000;
const RETRY_MS = 45_000;
const OWN_OI_EVERY_MS = 5 * MINUTE;
const OWN_OI_KEEP_MS = 25 * HOUR;
const SCHEDULED = scheduledMacroEvents();

interface Loaded<T> {
  value: T;
  at: number;
  /** Prochain relevé utile. */
  next: number;
}

/** Raison affichée à côté d'une condition bloquée. */
function reason(err: unknown): string {
  if (err instanceof SourceError) return err.message;
  const name = err instanceof Error ? err.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return 'la source ne répond pas';
  if (name === 'TypeError') return 'source injoignable';
  if (name === 'ZodError') return 'réponse inattendue de la source';
  return err instanceof Error ? err.message : 'source injoignable';
}

/** Derniers relevés d'un même type. Un échec garde la valeur précédente, qui finit par périmer. */
class Cache<T> {
  private readonly entries = new Map<
    string,
    Partial<Loaded<T>> & { next: number; error?: string }
  >();

  due = (id: string, now: number) => (this.entries.get(id)?.next ?? 0) <= now;

  get(id: string): Feed<T> {
    const e = this.entries.get(id);
    if (e?.value !== undefined && e.at !== undefined) return { value: e.value, at: e.at };
    return { missing: e?.error ?? 'premier relevé en attente' };
  }

  async load(id: string, run: () => Promise<Loaded<T>>): Promise<void> {
    try {
      this.entries.set(id, await run());
    } catch (err) {
      this.entries.set(id, {
        ...this.entries.get(id),
        next: Date.now() + RETRY_MS,
        error: reason(err),
      });
      throw err;
    }
  }
}

async function api(path: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(path, { signal });
  if (!res.ok) throw new Error(`service SENTINEL : réponse ${res.status}`);
  return res.json();
}

/** Relevés nécessaires aux règles actives, groupés et demandés à leur échéance seulement. */
export class AlertFeeds implements AlertData {
  private readonly prices = new Cache<number>();
  private readonly bars = new Cache<readonly Candle[]>();
  private readonly snapshots = new Cache<DerivativesSnapshot>();
  private readonly oi = new Cache<readonly OpenInterestSample[]>();
  private readonly ratios = new Cache<number>();
  private readonly calendar = new Cache<MacroCalendar>();
  private readonly publications = new Cache<readonly NewsGroup[]>();

  price = (m: AlertMarket) => this.prices.get(alertMarketId(m));
  candles = (m: AlertMarket, interval: AlertInterval) =>
    this.bars.get(needId({ kind: 'candles', market: m, interval }));
  ratio: AlertData['ratio'] = (source, coin) =>
    this.ratios.get(needId({ kind: 'ratio', source, coin }));
  news = () => this.publications.get('news');
  briefing = () => loadBriefings().find((b) => b.kind !== 'manual') ?? null;

  funding: AlertData['funding'] = (m) => {
    const s = this.snapshots.get(alertMarketId(m));
    if ('missing' in s) return s;
    return {
      at: s.at,
      value: { rate: s.value.fundingRate, intervalHours: s.value.fundingIntervalHours },
    };
  };

  macro = () => {
    const live = this.calendar.get('macro');
    return 'missing' in live
      ? { events: SCHEDULED, failed: ['BEA', 'Fed'] }
      : { events: mergeMacroEvents(live.value.events, SCHEDULED), failed: live.value.failed };
  };

  openInterest: AlertData['openInterest'] = (m, hours) => {
    const own = !hasOiHistory(m.exchange);
    const feed = this.oi.get(alertMarketId(m));
    if ('missing' in feed) return feed;
    return compareOpenInterest(feed.value, hours, own);
  };

  /**
   * Relève ce qui est échu, une file par source : une plateforme en panne ou lente n'attarde pas
   * les autres. Passé le délai total, le contrôle se fait avec ce qui est arrivé.
   */
  async refresh(needs: readonly AlertNeed[], outer: AbortSignal) {
    const now = Date.now();
    const signal = AbortSignal.any([outer, AbortSignal.timeout(REFRESH_MS)]);
    const lanes = new Map<string, (() => Promise<void>)[]>();
    for (const n of needs) {
      const job = this.job(n, now, signal);
      if (!job) continue;
      const lane = 'market' in n ? n.market.exchange : 'source' in n ? n.source : 'service';
      lanes.set(lane, [...(lanes.get(lane) ?? []), job]);
    }
    const counts = { asked: 0, failed: 0 };
    const worker = async (jobs: (() => Promise<void>)[]) => {
      for (let job = jobs.shift(); job && !signal.aborted; job = jobs.shift()) {
        counts.asked += 1;
        await job().catch(() => {
          counts.failed += 1;
        });
      }
    };
    await Promise.all(
      [...lanes.values()].flatMap((jobs) => Array.from({ length: PARALLEL }, () => worker(jobs))),
    );
    return counts;
  }

  private job(n: AlertNeed, now: number, outer: AbortSignal): (() => Promise<void>) | null {
    const id = needId(n);
    const limit = () => ({ signal: AbortSignal.any([outer, AbortSignal.timeout(TIMEOUT_MS)]) });
    switch (n.kind) {
      case 'price': {
        const key = alertMarketId(n.market);
        if (!this.prices.due(key, now)) return null;
        return () =>
          this.prices.load(key, async () => {
            const { exchange, kind, coin } = n.market;
            const list = await sourceFor(exchange, kind).fetchCandles(coin, '5m', 3, limit());
            const last = list.at(-1);
            if (!last) throw new Error('aucun échange récent');
            // Sans échange depuis la dernière bougie, le prix date de la fin de celle-ci.
            return { value: last.close, at: Math.min(Date.now(), last.closeTime), next: 0 };
          });
      }
      case 'candles': {
        if (!this.bars.due(id, now)) return null;
        return () =>
          this.bars.load(id, async () => {
            const { exchange, kind, coin } = n.market;
            const value = await sourceFor(exchange, kind).fetchCandles(
              coin,
              n.interval,
              EMA_WARMUP_BARS + 140,
              limit(),
            );
            const at = Date.now();
            const ms = INTERVAL_MS[n.interval];
            const opened = Math.floor(at / ms) * ms;
            const complete = value.some((c) => c.openTime === opened - ms);
            return {
              value,
              at,
              next: complete ? opened + ms + CLOSE_DELAY_MS : at + RETRY_MS,
            };
          });
      }
      case 'funding': {
        const key = alertMarketId(n.market);
        return this.snapshots.due(key, now)
          ? () => this.snapshot(n.market, limit()).then(() => undefined)
          : null;
      }
      case 'openInterest': {
        const { exchange, coin } = n.market;
        const key = alertMarketId(n.market);
        if (!this.oi.due(key, now)) return null;
        return () =>
          this.oi.load(key, async () => {
            if (hasOiHistory(exchange)) {
              const value = await fetchOpenInterestHistory(exchange, coin, '1h', 30, {
                ...limit(),
                okxBase: OKX_OI_RELAY,
              });
              return { value, at: Date.now(), next: Date.now() + 5 * MINUTE };
            }
            const { openInterest } = await this.snapshot(n.market, limit());
            if (openInterest === null) throw new Error('donnée non publiée');
            const value = recordOi(key, { time: Date.now(), openInterest });
            return { value, at: Date.now(), next: Date.now() + OWN_OI_EVERY_MS };
          });
      }
      case 'ratio':
        if (!this.ratios.due(id, now)) return null;
        return () =>
          this.ratios.load(id, async () => {
            const set = await fetchLongShort(n.source, n.coin, '1h', {
              ...limit(),
              okxBase: OKX_RATIO_RELAY,
            });
            const row = set.rows.find((r) => r.id === 'accounts')?.value;
            if (!row) throw new Error('donnée non publiée');
            return { value: row.ratio, at: row.time, next: Date.now() + 5 * MINUTE };
          });
      case 'macro':
        if (!this.calendar.due(id, now)) return null;
        return () =>
          this.calendar.load(id, async () => {
            const value = macroCalendarSchema.parse(
              await api('/api/macro/calendar', limit().signal),
            );
            const wait = value.failed.length > 0 ? 2 * MINUTE : 30 * MINUTE;
            return { value, at: Date.now(), next: Date.now() + wait };
          });
      case 'news':
        if (!this.publications.due(id, now)) return null;
        return () =>
          this.publications.load(id, async () => {
            const { items } = newsSchema.parse(await api('/api/news', limit().signal));
            return { value: items, at: Date.now(), next: Date.now() + 5 * MINUTE };
          });
    }
  }

  private async snapshot(m: AlertMarket, opts: { signal: AbortSignal }) {
    const key = alertMarketId(m);
    await this.snapshots.load(key, async () => {
      const { derivatives } = sourceFor(m.exchange, m.kind);
      if (!derivatives) throw new Error('donnée absente en spot');
      const value = await derivatives.fetchSnapshot(m.coin, opts);
      return { value, at: Date.now(), next: Date.now() + MINUTE };
    });
    const feed = this.snapshots.get(key);
    if ('missing' in feed) throw new Error(feed.missing);
    return feed.value;
  }
}

/** Ajoute un relevé d'Open Interest fait par l'application et rend ceux des 25 dernières heures. */
function recordOi(key: string, sample: OpenInterestSample): readonly OpenInterestSample[] {
  oiStore.update((all) => {
    const since = sample.time - OWN_OI_KEEP_MS;
    const kept = Object.entries(all)
      .map(([k, list]) => [k, list.filter((s) => s.time >= since)] as const)
      .filter(([k, list]) => k !== key && list.length > 0);
    const mine = (all[key] ?? []).filter((s) => s.time >= since);
    return { ...Object.fromEntries(kept), [key]: [...mine, sample] };
  });
  return oiStore.get()[key] ?? [sample];
}
