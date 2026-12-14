import { z } from 'zod';
import type { Candle, Instrument, Interval } from '@sentinel/core';
import { isPlainCoin } from '../coin.ts';
import { SourceError } from '../errors.ts';
import {
  closeTimeOf,
  getJson,
  msStr,
  numStr,
  parseWith,
  throttlePatches,
  type HttpOpts,
} from '../http.ts';
import type { DerivativesSnapshot, MarketSource, StreamHandlers } from '../source.ts';
import { ReconnectingSocket, parseJson } from '../ws.ts';

export const BY_REST_URL = 'https://api.bybit.com/v5';
export const BY_WS_URL = 'wss://stream.bybit.com/v5/public/linear';
export const BY_SPOT_WS_URL = 'wss://stream.bybit.com/v5/public/spot';
export const BY_MAX_KLINES = 1000;

/** Perpétuels USDT suivis (catégorie « linear »). */
export const BY_PERPS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const;

export const bySymbol = (coin: string) => `${coin}USDT`;

/** Intervalles Bybit, en minutes ou « D » (journée UTC). */
const INTERVAL: Partial<Record<Interval, string>> = {
  '5m': '5',
  '15m': '15',
  '1h': '60',
  '4h': '240',
  '1d': 'D',
};
export function byInterval(i: Interval): string {
  const v = INTERVAL[i];
  if (!v) throw new SourceError(`Intervalle ${i} non proposé pour Bybit`, 'bybit');
  return v;
}

export function byPerpInstrument(coin: string): Instrument {
  return { exchange: 'bybit', symbol: bySymbol(coin), base: coin, quote: 'USDT', kind: 'perp' };
}

const envelope = <T extends z.ZodType>(item: T) =>
  z.object({
    retCode: z.number(),
    retMsg: z.string().optional(),
    result: z.object({ list: z.array(item) }),
  });

/** [start, o, h, l, c, volume (base), turnover (quote)] */
const klineRow = z.tuple([msStr, numStr, numStr, numStr, numStr, numStr]).rest(z.unknown());

const schemas = {
  klines: envelope(klineRow),
  instruments: envelope(
    z.object({
      symbol: z.string(),
      contractType: z.string(),
      status: z.string(),
      quoteCoin: z.string(),
    }),
  ),
  tickers: envelope(
    z.object({
      symbol: z.string(),
      markPrice: numStr,
      indexPrice: numStr,
      fundingRate: numStr,
      nextFundingTime: msStr,
      fundingIntervalHour: numStr.optional(),
      openInterest: numStr,
      singleOpenInterest: numStr.optional(),
      /** Variation sur 24 h (fraction). */
      price24hPcnt: numStr,
      /** Volume 24 h en devise de cotation. */
      turnover24h: numStr,
    }),
  ),
  fundingHistory: envelope(
    z.object({ symbol: z.string(), fundingRate: numStr, fundingRateTimestamp: msStr }),
  ),
};

/**
 * Bybit publie `openInterest` en comptant les deux côtés de chaque contrat. Les autres plateformes
 * n'en comptent qu'un : on retient `singleOpenInterest`, ou la moitié s'il est absent.
 */
export function oneSidedOi(t: {
  openInterest?: number | undefined;
  singleOpenInterest?: number | undefined;
}): number | undefined {
  return t.singleOpenInterest ?? (t.openInterest === undefined ? undefined : t.openInterest / 2);
}

async function call<T>(
  path: string,
  schema: z.ZodType<{ retCode: number; result: { list: T[] } }>,
  what: string,
  opts: HttpOpts,
): Promise<T[]> {
  const raw = await getJson(`${BY_REST_URL}${path}`, 'bybit', 'Bybit', opts);
  const body = parseWith(schema, raw, 'bybit', 'Bybit', what);
  if (body.retCode !== 0) throw new SourceError(`Bybit a refusé la requête (${what})`, 'bybit');
  return body.result.list;
}

function toCandle(row: z.infer<typeof klineRow>, interval: Interval): Candle {
  return {
    openTime: row[0],
    open: row[1],
    high: row[2],
    low: row[3],
    close: row[4],
    volume: row[5],
    closeTime: closeTimeOf(row[0], interval),
  };
}

export async function fetchKlines(
  coin: string,
  interval: Interval,
  count: number,
  opts: HttpOpts & { spot?: boolean } = {},
): Promise<Candle[]> {
  const limit = Math.min(count, BY_MAX_KLINES);
  const category = opts.spot ? 'spot' : 'linear';
  const rows = await call(
    `/market/kline?category=${category}&symbol=${bySymbol(coin)}&interval=${byInterval(interval)}&limit=${limit}`,
    schemas.klines,
    'bougies',
    opts,
  );
  // Bybit renvoie les bougies de la plus récente à la plus ancienne.
  return rows.map((r) => toCandle(r, interval)).sort((a, b) => a.openTime - b.openTime);
}

/** Vérifie au démarrage que les contrats suivis existent, sont perpétuels, actifs et en USDT. */
export async function verifyInstruments(opts: HttpOpts = {}): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  await Promise.all(
    BY_PERPS.map(async (coin) => {
      const rows = await call(
        `/market/instruments-info?category=linear&symbol=${bySymbol(coin)}`,
        schemas.instruments,
        'instruments',
        opts,
      );
      const r = rows[0];
      out.set(
        coin,
        !!r &&
          r.status === 'Trading' &&
          r.contractType === 'LinearPerpetual' &&
          r.quoteCoin === 'USDT',
      );
    }),
  );
  return out;
}

export async function fetchSnapshot(
  coin: string,
  opts: HttpOpts = {},
): Promise<DerivativesSnapshot> {
  const rows = await call(
    `/market/tickers?category=linear&symbol=${bySymbol(coin)}`,
    schemas.tickers,
    'ticker',
    opts,
  );
  const t = rows[0];
  if (!t) throw new SourceError('Réponse Bybit vide (ticker)', 'bybit');
  return {
    markPx: t.markPrice,
    indexPx: t.indexPrice,
    fundingRate: t.fundingRate,
    fundingIntervalHours: t.fundingIntervalHour ?? 8,
    nextFundingTime: t.nextFundingTime,
    openInterest: oneSidedOi(t) ?? null,
    change24h: t.price24hPcnt,
    change24hBasis: 'dernier prix comparé à celui d’il y a 24 h',
    volume24hQuote: t.turnover24h,
  };
}

export async function fetchRealizedFunding(coin: string, opts: HttpOpts = {}) {
  const rows = await call(
    `/market/funding/history?category=linear&symbol=${bySymbol(coin)}&limit=1`,
    schemas.fundingHistory,
    'funding réalisé',
    opts,
  );
  const r = rows[0];
  return r ? { rate: r.fundingRate, time: r.fundingRateTimestamp } : null;
}

const wsKline = z.object({
  topic: z.string(),
  data: z.array(
    z.object({
      start: z.number(),
      open: numStr,
      high: numStr,
      low: numStr,
      close: numStr,
      volume: numStr,
    }),
  ),
});

/** Les messages « delta » ne contiennent que les champs modifiés. */
const wsTicker = z.object({
  topic: z.string(),
  type: z.enum(['snapshot', 'delta']),
  data: z.object({
    symbol: z.string(),
    markPrice: numStr.optional(),
    indexPrice: numStr.optional(),
    fundingRate: numStr.optional(),
    nextFundingTime: msStr.optional(),
    fundingIntervalHour: numStr.optional(),
    openInterest: numStr.optional(),
    singleOpenInterest: numStr.optional(),
    price24hPcnt: numStr.optional(),
    turnover24h: numStr.optional(),
  }),
});

export interface BybitStreamOptions {
  createSocket?: ((url: string) => WebSocket) | undefined;
  backoffMs?: readonly number[] | undefined;
  /** Spot : bougies seules, sur le flux spot. */
  spot?: boolean | undefined;
}

/** Bougies de l'intervalle et ticker. Ping applicatif toutes les 20 s (recommandation Bybit). */
export class BybitStream {
  private readonly socket: ReconnectingSocket;
  private readonly klineTopic: string;
  private readonly tickerTopic: string;
  private readonly snapshot: (patch: Partial<DerivativesSnapshot>) => void;

  constructor(
    coin: string,
    private readonly interval: Interval,
    private readonly handlers: StreamHandlers,
    opts: BybitStreamOptions = {},
  ) {
    const sym = bySymbol(coin);
    this.klineTopic = `kline.${byInterval(interval)}.${sym}`;
    this.tickerTopic = `tickers.${sym}`;
    this.snapshot = throttlePatches<DerivativesSnapshot>((p) => handlers.onSnapshot?.(p));
    const args = opts.spot ? [this.klineTopic] : [this.klineTopic, this.tickerTopic];
    this.socket = new ReconnectingSocket({
      url: opts.spot ? BY_SPOT_WS_URL : BY_WS_URL,
      createSocket: opts.createSocket,
      backoffMs: opts.backoffMs,
      ping: { payload: JSON.stringify({ op: 'ping' }), everyMs: 20_000 },
      onOpen: (s) => s.send(JSON.stringify({ op: 'subscribe', args })),
      onClosing: (s) => s.send(JSON.stringify({ op: 'unsubscribe', args })),
      onMessage: (d) => this.handleMessage(d),
      onState: (st, detail) => handlers.onState?.(st, detail),
      onReconnected: () => handlers.onReconnected?.(),
    });
  }

  start() {
    this.socket.start();
  }

  close() {
    this.socket.close();
  }

  handleMessage(data: unknown): void {
    const msg = parseJson(data);
    const k = wsKline.safeParse(msg);
    if (k.success && k.data.topic === this.klineTopic) {
      for (const c of k.data.data) {
        this.handlers.onCandle?.({
          openTime: c.start,
          closeTime: closeTimeOf(c.start, this.interval),
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume,
        });
      }
      return;
    }
    const t = wsTicker.safeParse(msg);
    if (!t.success || t.data.topic !== this.tickerTopic) return;
    const d = t.data.data;
    const patch: Partial<DerivativesSnapshot> = {};
    if (d.markPrice != null) patch.markPx = d.markPrice;
    if (d.indexPrice != null) patch.indexPx = d.indexPrice;
    if (d.fundingRate != null) patch.fundingRate = d.fundingRate;
    if (d.nextFundingTime != null) patch.nextFundingTime = d.nextFundingTime;
    if (d.fundingIntervalHour != null) patch.fundingIntervalHours = d.fundingIntervalHour;
    const oi = oneSidedOi(d);
    if (oi !== undefined) patch.openInterest = oi;
    if (d.price24hPcnt != null) patch.change24h = d.price24hPcnt;
    if (d.turnover24h != null) patch.volume24hQuote = d.turnover24h;
    if (Object.keys(patch).length > 0) this.snapshot(patch);
  }
}

export const bybitSource: MarketSource = {
  kind: 'perp',
  exchange: 'bybit',
  label: 'Bybit (USDT)',
  quote: 'USDT',
  coins: BY_PERPS,
  accepts: isPlainCoin,
  intervals: ['5m', '15m', '1h', '4h', '1d'],
  instrument: byPerpInstrument,
  fetchCandles: (coin, interval, count, opts) =>
    fetchKlines(coin, interval, count, { signal: opts?.signal }),
  openStream: (coin, interval, h) => new BybitStream(coin, interval, h),
  derivatives: {
    fetchSnapshot: (coin, opts) => fetchSnapshot(coin, { signal: opts?.signal }),
    fetchRealizedFunding: (coin, opts) => fetchRealizedFunding(coin, { signal: opts?.signal }),
    snapshotPollMs: 60_000,
  },
};

export const bybitSpotSource: MarketSource = {
  kind: 'spot',
  exchange: 'bybit',
  label: 'Bybit spot',
  quote: 'USDT',
  coins: BY_PERPS,
  accepts: isPlainCoin,
  intervals: ['5m', '15m', '1h', '4h', '1d'],
  instrument: (coin) => ({
    exchange: 'bybit',
    symbol: bySymbol(coin),
    base: coin,
    quote: 'USDT',
    kind: 'spot',
  }),
  fetchCandles: (coin, interval, count, opts) =>
    fetchKlines(coin, interval, count, { signal: opts?.signal, spot: true }),
  openStream: (coin, interval, h) => new BybitStream(coin, interval, h, { spot: true }),
  derivatives: null,
};
