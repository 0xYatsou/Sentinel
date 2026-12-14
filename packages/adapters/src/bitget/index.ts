import { z } from 'zod';
import {
  INTERVALS,
  candleCloseTime,
  isCalendarInterval,
  periodStart,
  type CalendarInterval,
  type Candle,
  type Instrument,
  type Interval,
} from '@sentinel/core';
import { isPlainCoin } from '../coin.ts';
import { SourceError } from '../errors.ts';
import { getJson, msStr, numStr, parseWith, throttlePatches, type HttpOpts } from '../http.ts';
import type { DerivativesSnapshot, MarketSource, StreamHandlers } from '../source.ts';
import { ReconnectingSocket, parseJson } from '../ws.ts';

export const BG_REST_URL = 'https://api.bitget.com/api/v2/mix/market';
export const BG_WS_URL = 'wss://ws.bitget.com/v2/ws/public';
export const BG_PRODUCT = 'USDT-FUTURES';
export const BG_SPOT_REST_URL = 'https://api.bitget.com/api/v2/spot/market';

/** Granularités spot (REST) : notation différente des contrats. */
const SPOT_GRAN: Record<Interval, string> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1h': '1h',
  '4h': '4h',
  '1d': '1Dutc',
  '1w': '1Wutc',
  '1M': '1Mutc',
};
export const BG_MAX_CANDLES = 1000;

/** Perpétuels USDT suivis, vérifiés dans /contracts le 13/12/2026. */
export const BG_PERPS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const;

export const bgSymbol = (coin: string) => `${coin}USDT`;

/** Granularités Bitget. « 1Dutc » : le « 1D » de Bitget démarre à 0 h UTC+8. */
const GRAN: Record<Interval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1Dutc',
  '1w': '1Wutc',
  '1M': '1Mutc',
};
export const bgGranularity = (i: Interval): string => GRAN[i];

export function bgPerpInstrument(coin: string): Instrument {
  return { exchange: 'bitget', symbol: bgSymbol(coin), base: coin, quote: 'USDT', kind: 'perp' };
}

const envelope = <T extends z.ZodType>(data: T) =>
  z.object({ code: z.string(), msg: z.string().optional(), data });

/** [ts, o, h, l, c, volume base, volume quote, …] */
const candleRow = z
  .tuple([msStr, numStr, numStr, numStr, numStr, numStr, numStr])
  .rest(z.unknown());

type CandleRow = z.infer<typeof candleRow>;

const tickerItem = z.object({
  symbol: z.string(),
  markPrice: numStr,
  indexPrice: numStr,
  fundingRate: numStr,
  /** Open Interest en actif de base. */
  holdingAmount: numStr,
  /** Variation sur 24 h (fraction). */
  change24h: numStr,
  quoteVolume: numStr,
});

const schemas = {
  candles: envelope(z.array(candleRow)),
  contracts: envelope(
    z.array(
      z.object({
        symbol: z.string(),
        quoteCoin: z.string(),
        symbolType: z.string(),
        symbolStatus: z.string(),
      }),
    ),
  ),
  ticker: envelope(z.array(tickerItem)),
  currentFundRate: envelope(
    z.array(z.object({ symbol: z.string(), fundingRateInterval: numStr, nextUpdate: msStr })),
  ),
  historyFundRate: envelope(
    z.array(z.object({ symbol: z.string(), fundingRate: numStr, fundingTime: msStr })),
  ),
};

async function call<T>(
  path: string,
  schema: z.ZodType<{ code: string; data: T }>,
  what: string,
  opts: HttpOpts,
): Promise<T> {
  const raw = await getJson(`${BG_REST_URL}${path}`, 'bitget', 'Bitget', opts);
  const body = parseWith(schema, raw, 'bitget', 'Bitget', what);
  if (body.code !== '00000')
    throw new SourceError(`Bitget a refusé la requête (${what})`, 'bitget');
  return body.data;
}

const q = (coin: string) => `symbol=${bgSymbol(coin)}&productType=${BG_PRODUCT}`;

function toCandle(row: CandleRow, interval: Interval): Candle {
  return {
    openTime: row[0],
    open: row[1],
    high: row[2],
    low: row[3],
    close: row[4],
    volume: row[5],
    closeTime: candleCloseTime(row[0], interval),
  };
}

const toSeries = (rows: readonly CandleRow[], interval: Interval): Candle[] =>
  [...new Map(rows.map((r) => [r[0], toCandle(r, interval)])).values()].sort(
    (a, b) => a.openTime - b.openTime,
  );

interface History {
  /** Bougies rendues par requête, relevées le 14/12/2026. */
  size: number;
  pages: number;
}
/**
 * La route courante ne remonte qu'à 13 semaines ou 4 mois pour les contrats : sans ce
 * complément, le graphique serait presque vide. Trois ans de semaines au plus.
 */
const HISTORY: Record<CalendarInterval, History> = {
  '1w': { size: 13, pages: 12 },
  '1M': { size: 200, pages: 1 },
};
const SPOT_HISTORY: Record<CalendarInterval, History> = {
  '1w': { size: 200, pages: 3 },
  '1M': { size: 200, pages: 1 },
};

/**
 * Pages d'historique l'une après l'autre : Bitget refuse les rafales (429). De la plus récente à
 * la plus ancienne, pour qu'un refus raccourcisse l'historique sans jamais y laisser de trou.
 */
async function olderBars(
  interval: Interval,
  missing: number,
  history: Record<CalendarInterval, History>,
  page: (endTime: number) => Promise<CandleRow[]>,
  signal: AbortSignal | undefined,
): Promise<CandleRow[]> {
  if (!isCalendarInterval(interval) || missing <= 0) return [];
  const { size, pages } = history[interval];
  const now = Date.now();
  const out: CandleRow[] = [];
  for (let i = 0; i < pages && out.length < missing; i++) {
    try {
      const rows = await page(i === 0 ? now : periodStart(now, interval, -i * size));
      if (rows.length === 0) break;
      out.push(...rows);
    } catch (err) {
      if (signal?.aborted) throw err;
      break;
    }
  }
  return out;
}

export async function fetchCandles(
  coin: string,
  interval: Interval,
  count: number,
  opts: HttpOpts = {},
): Promise<Candle[]> {
  const limit = Math.min(count, BG_MAX_CANDLES);
  const rows = await call(
    `/candles?${q(coin)}&granularity=${bgGranularity(interval)}&limit=${limit}`,
    schemas.candles,
    'bougies',
    opts,
  );
  const older = await olderBars(
    interval,
    limit - rows.length,
    HISTORY,
    (end) =>
      call(
        `/history-candles?${q(coin)}&granularity=${bgGranularity(interval)}&limit=200&endTime=${end}`,
        schemas.candles,
        'historique',
        opts,
      ),
    opts.signal,
  );
  return toSeries([...older, ...rows], interval).slice(-limit);
}

/** Vérifie au démarrage que les contrats suivis existent, sont perpétuels, actifs et en USDT. */
export async function verifyInstruments(opts: HttpOpts = {}): Promise<Map<string, boolean>> {
  const rows = await call(
    `/contracts?productType=${BG_PRODUCT}`,
    schemas.contracts,
    'instruments',
    opts,
  );
  const out = new Map<string, boolean>();
  for (const coin of BG_PERPS) {
    const r = rows.find((x) => x.symbol === bgSymbol(coin));
    out.set(
      coin,
      !!r && r.symbolStatus === 'normal' && r.symbolType === 'perpetual' && r.quoteCoin === 'USDT',
    );
  }
  return out;
}

export async function fetchSnapshot(
  coin: string,
  opts: HttpOpts = {},
): Promise<DerivativesSnapshot> {
  const [tickers, funding] = await Promise.all([
    call(`/ticker?${q(coin)}`, schemas.ticker, 'ticker', opts),
    call(`/current-fund-rate?${q(coin)}`, schemas.currentFundRate, 'funding', opts),
  ]);
  const t = tickers[0];
  const f = funding[0];
  if (!t || !f) throw new SourceError('Réponse Bitget vide (ticker)', 'bitget');
  return {
    markPx: t.markPrice,
    indexPx: t.indexPrice,
    fundingRate: t.fundingRate,
    fundingIntervalHours: f.fundingRateInterval,
    nextFundingTime: f.nextUpdate,
    openInterest: t.holdingAmount,
    change24h: t.change24h,
    change24hBasis: 'dernier prix comparé à celui d’il y a 24 h',
    volume24hQuote: t.quoteVolume,
  };
}

export async function fetchRealizedFunding(coin: string, opts: HttpOpts = {}) {
  const rows = await call(
    `/history-fund-rate?${q(coin)}&pageSize=1`,
    schemas.historyFundRate,
    'funding réalisé',
    opts,
  );
  const r = rows[0];
  return r ? { rate: r.fundingRate, time: r.fundingTime } : null;
}

const wsMessage = z.object({
  action: z.string(),
  arg: z.object({ instType: z.string(), channel: z.string(), instId: z.string() }),
  data: z.array(z.unknown()),
});

const wsTicker = z.object({
  markPrice: numStr,
  indexPrice: numStr,
  fundingRate: numStr,
  nextFundingTime: msStr,
  holdingAmount: numStr,
  change24h: numStr,
  quoteVolume: numStr,
});

export interface BitgetStreamOptions {
  createSocket?: ((url: string) => WebSocket) | undefined;
  backoffMs?: readonly number[] | undefined;
  /** Spot : bougies seules, instType « SPOT ». */
  spot?: boolean | undefined;
}

/** Bougies de l'intervalle et ticker (mark, indice, funding, OI). Ping texte toutes les 30 s. */
export class BitgetStream {
  private readonly socket: ReconnectingSocket;
  private readonly sym: string;
  private readonly channel: string;
  private readonly instType: string;
  private readonly snapshot: (patch: Partial<DerivativesSnapshot>) => void;

  constructor(
    coin: string,
    private readonly interval: Interval,
    private readonly handlers: StreamHandlers,
    opts: BitgetStreamOptions = {},
  ) {
    this.snapshot = throttlePatches<DerivativesSnapshot>((p) => handlers.onSnapshot?.(p));
    this.sym = bgSymbol(coin);
    this.channel = `candle${bgGranularity(interval)}`;
    this.instType = opts.spot ? 'SPOT' : BG_PRODUCT;
    const args = [{ instType: this.instType, channel: this.channel, instId: this.sym }];
    if (!opts.spot) args.push({ instType: BG_PRODUCT, channel: 'ticker', instId: this.sym });
    this.socket = new ReconnectingSocket({
      url: BG_WS_URL,
      createSocket: opts.createSocket,
      backoffMs: opts.backoffMs,
      ping: { payload: 'ping', everyMs: 30_000 },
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
    const r = wsMessage.safeParse(parseJson(data));
    if (!r.success || r.data.arg.instId !== this.sym || r.data.arg.instType !== this.instType)
      return;
    const { arg, data: rows } = r.data;
    if (arg.channel === this.channel) {
      // L'instantané initial contient plusieurs bougies : chacune est fusionnée.
      for (const row of rows) {
        const c = candleRow.safeParse(row);
        if (c.success) this.handlers.onCandle?.(toCandle(c.data, this.interval));
      }
    } else if (arg.channel === 'ticker') {
      const t = wsTicker.safeParse(rows[0]);
      if (!t.success) return;
      this.snapshot({
        markPx: t.data.markPrice,
        indexPx: t.data.indexPrice,
        fundingRate: t.data.fundingRate,
        nextFundingTime: t.data.nextFundingTime,
        openInterest: t.data.holdingAmount,
        change24h: t.data.change24h,
        volume24hQuote: t.data.quoteVolume,
      });
    }
  }
}

export const bitgetSource: MarketSource = {
  kind: 'perp',
  exchange: 'bitget',
  label: 'Bitget (USDT)',
  quote: 'USDT',
  coins: BG_PERPS,
  accepts: isPlainCoin,
  intervals: INTERVALS,
  instrument: bgPerpInstrument,
  fetchCandles: (coin, interval, count, opts) =>
    fetchCandles(coin, interval, count, { signal: opts?.signal }),
  openStream: (coin, interval, h) => new BitgetStream(coin, interval, h),
  derivatives: {
    fetchSnapshot: (coin, opts) => fetchSnapshot(coin, { signal: opts?.signal }),
    fetchRealizedFunding: (coin, opts) => fetchRealizedFunding(coin, { signal: opts?.signal }),
    snapshotPollMs: 60_000,
  },
};

/** Bougies spot (paire BTCUSDT) : [ts, o, h, l, c, volume base, volume USDT, volume quote]. */
export async function fetchSpotCandles(
  coin: string,
  interval: Interval,
  count: number,
  opts: HttpOpts = {},
): Promise<Candle[]> {
  const limit = Math.min(count, BG_MAX_CANDLES);
  const market = `symbol=${bgSymbol(coin)}&granularity=${SPOT_GRAN[interval]}`;
  const get = async (path: string) => {
    const raw = await getJson(`${BG_SPOT_REST_URL}${path}`, 'bitget', 'Bitget', opts);
    const body = parseWith(schemas.candles, raw, 'bitget', 'Bitget', 'bougies spot');
    if (body.code !== '00000')
      throw new SourceError('Bitget a refusé la requête (bougies spot)', 'bitget');
    return body.data;
  };
  const rows = await get(`/candles?${market}&limit=${limit}`);
  const older = await olderBars(
    interval,
    limit - rows.length,
    SPOT_HISTORY,
    (end) => get(`/history-candles?${market}&limit=200&endTime=${end}`),
    opts.signal,
  );
  return toSeries([...older, ...rows], interval).slice(-limit);
}

export const bitgetSpotSource: MarketSource = {
  kind: 'spot',
  exchange: 'bitget',
  label: 'Bitget spot',
  quote: 'USDT',
  coins: BG_PERPS,
  accepts: isPlainCoin,
  intervals: INTERVALS,
  instrument: (coin) => ({
    exchange: 'bitget',
    symbol: bgSymbol(coin),
    base: coin,
    quote: 'USDT',
    kind: 'spot',
  }),
  fetchCandles: (coin, interval, count, opts) =>
    fetchSpotCandles(coin, interval, count, { signal: opts?.signal }),
  openStream: (coin, interval, h) => new BitgetStream(coin, interval, h, { spot: true }),
  derivatives: null,
};
