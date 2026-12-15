import { INTERVALS, type Candle, type Instrument, type Interval } from '@sentinel/core';
import { isPlainCoin } from '../coin.ts';
import { SourceError } from '../errors.ts';
import type { DerivativesSnapshot, MarketSource, StreamHandlers } from '../source.ts';
import { ReconnectingSocket, parseJson } from '../ws.ts';
import {
  bnExchangeInfoSchema,
  bnFundingInfoSchema,
  bnFundingRateSchema,
  bnKlinesSchema,
  bnOpenInterestSchema,
  bnPremiumIndexSchema,
  bnRatioSchema,
  bnTicker24hSchema,
  bnWsMessageSchema,
} from './schemas.ts';

export * from './schemas.ts';

export const BN_REST_URL = 'https://fapi.binance.com';
/** Nouvelle route « market » (l'ancienne URL est retirée depuis le 23/04/2026). */
export const BN_WS_URL = 'wss://fstream.binance.com/market/stream';
/** Funding Binance par défaut : 8 h, sauf exceptions publiées dans `fundingInfo`. */
/** Spot : API publique de marché et flux combinés. */
export const BN_SPOT_REST_URL = 'https://api.binance.com';
export const BN_SPOT_WS_URL = 'wss://stream.binance.com:9443/stream';
/** Paires spot USDT vérifiées ; les autres le sont dans la liste de la plateforme. */
export const BN_SPOT = ['BTC', 'ETH', 'SOL'] as const;
export const BN_DEFAULT_FUNDING_HOURS = 8;
export const BN_MAX_KLINES = 1500;

/** Perpétuels USDⓈ-M suivis, vérifiés dans `exchangeInfo` le 13/12/2026 (tous en USDT). */
export const BN_PERPS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const;

export const bnSymbol = (coin: string) => `${coin}USDT`;

export function bnPerpInstrument(coin: string): Instrument {
  return { exchange: 'binance', symbol: bnSymbol(coin), base: coin, quote: 'USDT', kind: 'perp' };
}

type Fetch = typeof fetch;
interface Opts {
  signal?: AbortSignal | undefined;
  fetchImpl?: Fetch | undefined;
  /** Hôte REST : USDⓈ-M par défaut, spot sinon. */
  base?: string | undefined;
  /** Dernière bougie ouverte au plus tard à cet instant (ms). */
  endTime?: number | undefined;
}

async function get(path: string, opts: Opts = {}): Promise<unknown> {
  const init: RequestInit = {};
  if (opts.signal) init.signal = opts.signal;
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(`${opts.base ?? BN_REST_URL}${path}`, init);
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    // Le navigateur masque la cause : réseau coupé, blocage ou restriction géographique (451 sans CORS).
    throw new SourceError(
      'Binance injoignable (réseau, bloqueur ou restriction géographique).',
      'binance',
    );
  }
  if (res.status === 451 || res.status === 403) {
    throw new SourceError(
      'Binance refuse l’accès depuis cette localisation (restriction géographique).',
      'binance',
      res.status,
    );
  }
  if (!res.ok) throw new SourceError(`Binance a répondu ${res.status}`, 'binance', res.status);
  return res.json();
}

function parse<T>(
  schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } },
  raw: unknown,
  what: string,
): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new SourceError(`Réponse Binance invalide (${what})`, 'binance');
  return r.data;
}

export async function fetchKlines(
  coin: string,
  interval: Interval,
  count: number,
  opts: Opts = {},
): Promise<Candle[]> {
  const limit = Math.min(count, BN_MAX_KLINES);
  const prefix = opts.base === BN_SPOT_REST_URL ? '/api/v3' : '/fapi/v1';
  const raw = await get(
    `${prefix}/klines?symbol=${bnSymbol(coin)}&interval=${interval}&limit=${limit}` +
      (opts.endTime === undefined ? '' : `&endTime=${opts.endTime}`),
    opts,
  );
  return parse(bnKlinesSchema, raw, 'bougies').map((k) => ({
    openTime: k[0],
    open: k[1],
    high: k[2],
    low: k[3],
    close: k[4],
    volume: k[5],
    closeTime: k[6],
  }));
}

/**
 * Long historique : pages de 1 500 bougies en remontant le temps, jusqu'à `count` bougies ou au
 * début de la cotation. Bougies dans l'ordre chronologique, sans doublon.
 */
export async function fetchKlineHistory(
  coin: string,
  interval: Interval,
  count: number,
  opts: Omit<Opts, 'endTime'> = {},
): Promise<Candle[]> {
  const pages: Candle[][] = [];
  let total = 0;
  let endTime: number | undefined;
  while (total < count) {
    const page = await fetchKlines(coin, interval, Math.min(BN_MAX_KLINES, count - total), {
      ...opts,
      endTime,
    });
    const first = page[0];
    if (!first) break;
    pages.unshift(page);
    total += page.length;
    if (page.length < Math.min(BN_MAX_KLINES, count - total + page.length)) break;
    endTime = first.openTime - 1;
  }
  return pages.flat();
}

/** Vérifie au démarrage que les contrats suivis existent et sont actifs. */
export async function verifyInstruments(opts: Opts = {}): Promise<Map<string, boolean>> {
  const info = parse(bnExchangeInfoSchema, await get('/fapi/v1/exchangeInfo', opts), 'instruments');
  const out = new Map<string, boolean>();
  for (const coin of BN_PERPS) {
    const s = info.symbols.find((x) => x.symbol === bnSymbol(coin));
    out.set(
      coin,
      !!s && s.status === 'TRADING' && s.contractType === 'PERPETUAL' && s.quoteAsset === 'USDT',
    );
  }
  return out;
}

let fundingHoursCache: Map<string, number> | null = null;
export async function fundingIntervalHours(coin: string, opts: Opts = {}): Promise<number> {
  if (!fundingHoursCache) {
    const rows = parse(bnFundingInfoSchema, await get('/fapi/v1/fundingInfo', opts), 'funding');
    fundingHoursCache = new Map(rows.map((r) => [r.symbol, r.fundingIntervalHours]));
  }
  return fundingHoursCache.get(bnSymbol(coin)) ?? BN_DEFAULT_FUNDING_HOURS;
}
/** Pour les tests. */
export function resetFundingCache() {
  fundingHoursCache = null;
}

export async function fetchSnapshot(coin: string, opts: Opts = {}): Promise<DerivativesSnapshot> {
  const sym = bnSymbol(coin);
  const [premium, oi, ticker, hours] = await Promise.all([
    get(`/fapi/v1/premiumIndex?symbol=${sym}`, opts).then((r) =>
      parse(bnPremiumIndexSchema, r, 'mark'),
    ),
    get(`/fapi/v1/openInterest?symbol=${sym}`, opts).then((r) =>
      parse(bnOpenInterestSchema, r, 'OI'),
    ),
    get(`/fapi/v1/ticker/24hr?symbol=${sym}`, opts).then((r) =>
      parse(bnTicker24hSchema, r, '24 h'),
    ),
    fundingIntervalHours(coin, opts),
  ]);
  return {
    markPx: premium.markPrice,
    indexPx: premium.indexPrice,
    fundingRate: premium.lastFundingRate,
    fundingIntervalHours: hours,
    nextFundingTime: premium.nextFundingTime,
    openInterest: oi.openInterest,
    change24h: ticker.priceChangePercent / 100,
    change24hBasis: 'dernier prix comparé à celui d’il y a 24 h',
    volume24hQuote: ticker.quoteVolume,
  };
}

export async function fetchRealizedFunding(coin: string, opts: Opts = {}) {
  const rows = parse(
    bnFundingRateSchema,
    await get(`/fapi/v1/fundingRate?symbol=${bnSymbol(coin)}&limit=1`, opts),
    'funding réalisé',
  );
  const last = rows.at(-1);
  return last ? { rate: last.fundingRate, time: last.fundingTime } : null;
}

/** Périodes acceptées par les statistiques de ratios Binance. */
export type RatioPeriod = '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '6h' | '12h' | '1d';
/** Période publiée la plus proche : les ratios n'existent ni en 1 min, ni en semaine, ni en mois. */
export const ratioPeriodFor = (i: Interval): Extract<RatioPeriod, Interval> =>
  i === '1m' ? '5m' : i === '1w' || i === '1M' ? '1d' : i;

export interface LongShortRatio {
  /** Ratio longs / shorts. */
  ratio: number;
  longShare: number;
  shortShare: number;
  time: number;
}

export interface BinanceRatios {
  coin: string;
  period: RatioPeriod;
  /** Tous les comptes : part de comptes nets acheteurs / vendeurs. */
  globalAccounts: LongShortRatio | null;
  /** Meilleurs traders (20 % de marge) : par comptes. */
  topAccounts: LongShortRatio | null;
  /** Meilleurs traders : par taille de positions. */
  topPositions: LongShortRatio | null;
}

export async function fetchRatios(
  coin: string,
  period: RatioPeriod,
  opts: Opts = {},
): Promise<BinanceRatios> {
  const q = `symbol=${bnSymbol(coin)}&period=${period}&limit=1`;
  const one = async (path: string) => {
    const rows = parse(bnRatioSchema, await get(`${path}?${q}`, opts), 'ratio');
    const r = rows.at(-1);
    return r
      ? {
          ratio: r.longShortRatio,
          longShare: r.longAccount,
          shortShare: r.shortAccount,
          time: r.timestamp,
        }
      : null;
  };
  const [globalAccounts, topAccounts, topPositions] = await Promise.all([
    one('/futures/data/globalLongShortAccountRatio'),
    one('/futures/data/topLongShortAccountRatio'),
    one('/futures/data/topLongShortPositionRatio'),
  ]);
  return { coin, period, globalAccounts, topAccounts, topPositions };
}

export interface BinanceStreamOptions {
  createSocket?: ((url: string) => WebSocket) | undefined;
  backoffMs?: readonly number[] | undefined;
  /** Spot : bougies seules, sur le flux spot. */
  spot?: boolean | undefined;
}

/** Flux combiné : bougie de l'intervalle et prix de marque (1 s). */
export class BinanceStream {
  private readonly socket: ReconnectingSocket;
  private readonly sym: string;

  constructor(
    coin: string,
    private readonly interval: Interval,
    private readonly handlers: StreamHandlers,
    opts: BinanceStreamOptions = {},
  ) {
    this.sym = bnSymbol(coin);
    const lower = this.sym.toLowerCase();
    const url = opts.spot
      ? `${BN_SPOT_WS_URL}?streams=${lower}@kline_${interval}`
      : `${BN_WS_URL}?streams=${lower}@kline_${interval}/${lower}@markPrice@1s`;
    this.socket = new ReconnectingSocket({
      url,
      createSocket: opts.createSocket,
      backoffMs: opts.backoffMs,
      onOpen: () => undefined,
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
    const r = bnWsMessageSchema.safeParse(parseJson(data));
    if (!r.success || r.data.data.s !== this.sym) return;
    const d = r.data.data;
    if (d.e === 'kline') {
      if (d.k.i !== this.interval) return;
      this.handlers.onCandle?.({
        openTime: d.k.t,
        closeTime: d.k.T,
        open: d.k.o,
        high: d.k.h,
        low: d.k.l,
        close: d.k.c,
        volume: d.k.v,
      });
    } else {
      this.handlers.onSnapshot?.({
        markPx: d.p,
        indexPx: d.i,
        fundingRate: d.r,
        nextFundingTime: d.T,
      });
    }
  }
}

export const binanceSource: MarketSource = {
  kind: 'perp',
  exchange: 'binance',
  label: 'Binance USDⓈ-M',
  quote: 'USDT',
  coins: BN_PERPS,
  accepts: isPlainCoin,
  intervals: INTERVALS,
  instrument: bnPerpInstrument,
  fetchCandles: (coin, interval, count, opts) =>
    fetchKlines(coin, interval, count, { signal: opts?.signal }),
  openStream: (coin, interval, h) => new BinanceStream(coin, interval, h),
  derivatives: {
    fetchSnapshot: (coin, opts) => fetchSnapshot(coin, { signal: opts?.signal }),
    fetchRealizedFunding: (coin, opts) => fetchRealizedFunding(coin, { signal: opts?.signal }),
    snapshotPollMs: 30_000,
  },
};

export const binanceSpotSource: MarketSource = {
  kind: 'spot',
  exchange: 'binance',
  label: 'Binance spot',
  quote: 'USDT',
  coins: BN_SPOT,
  accepts: isPlainCoin,
  intervals: INTERVALS,
  instrument: (coin) => ({
    exchange: 'binance',
    symbol: bnSymbol(coin),
    base: coin,
    quote: 'USDT',
    kind: 'spot',
  }),
  fetchCandles: (coin, interval, count, opts) =>
    fetchKlines(coin, interval, Math.min(count, 1000), {
      signal: opts?.signal,
      base: BN_SPOT_REST_URL,
    }),
  openStream: (coin, interval, h) => new BinanceStream(coin, interval, h, { spot: true }),
  derivatives: null,
};
