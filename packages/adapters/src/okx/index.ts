import { z } from 'zod';
import type { Candle, Instrument, Interval } from '@sentinel/core';
import { isPlainCoin } from '../coin.ts';
import { SourceError } from '../errors.ts';
import { closeTimeOf, getJson, msStr, numStr, parseWith, type HttpOpts } from '../http.ts';
import type { DerivativesSnapshot, MarketSource, StreamHandlers } from '../source.ts';
import { ReconnectingSocket, parseJson, type StreamState } from '../ws.ts';

export const OKX_REST_URL = 'https://www.okx.com/api/v5';
/** Les bougies passent par la route « business », le prix de marque par la route « public ». */
export const OKX_WS_BUSINESS = 'wss://ws.okx.com/ws/v5/business';
export const OKX_WS_PUBLIC = 'wss://ws.okx.com/ws/v5/public';
/** Bougies par requête sur /market/candles. */
export const OKX_PAGE = 300;

/** Perpétuels USDT suivis, vérifiés dans /public/instruments le 13/12/2026. */
export const OKX_PERPS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const;

export const okxInstId = (coin: string) => `${coin}-USDT-SWAP`;
export const okxIndexId = (coin: string) => `${coin}-USDT`;

/** Barres OKX. « 1Dutc » : le « 1D » d'OKX démarre à 0 h heure de Hong Kong. */
const BAR: Partial<Record<Interval, string>> = {
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1Dutc',
};
export function okxBar(i: Interval): string {
  const b = BAR[i];
  if (!b) throw new SourceError(`Intervalle ${i} non proposé pour OKX`, 'okx');
  return b;
}

export function okxPerpInstrument(coin: string): Instrument {
  return { exchange: 'okx', symbol: okxInstId(coin), base: coin, quote: 'USDT', kind: 'perp' };
}

const envelope = <T extends z.ZodType>(item: T) =>
  z.object({ code: z.string(), msg: z.string().optional(), data: z.array(item) });

/** [ts, o, h, l, c, vol (contrats), volCcy (base), volCcyQuote, confirm] */
const candleRow = z
  .tuple([msStr, numStr, numStr, numStr, numStr, numStr, numStr])
  .rest(z.unknown());

const schemas = {
  candles: envelope(candleRow),
  instruments: envelope(
    z.object({
      instId: z.string(),
      state: z.string(),
      settleCcy: z.string(),
      ctType: z.string(),
    }),
  ),
  markPrice: envelope(z.object({ instId: z.string(), markPx: numStr })),
  indexTickers: envelope(z.object({ instId: z.string(), idxPx: numStr })),
  fundingRate: envelope(
    z.object({
      instId: z.string(),
      fundingRate: numStr,
      /** Fin de la période en cours, quand ce taux sera payé. */
      fundingTime: msStr,
      prevFundingTime: msStr,
    }),
  ),
  openInterest: envelope(z.object({ instId: z.string(), oiCcy: numStr })),
  ticker: envelope(z.object({ instId: z.string(), last: numStr, open24h: numStr })),
  fundingHistory: envelope(
    z.object({ instId: z.string(), realizedRate: numStr, fundingTime: msStr }),
  ),
};

async function call<T>(
  path: string,
  schema: z.ZodType<{ code: string; data: T[] }>,
  what: string,
  opts: HttpOpts,
): Promise<T[]> {
  const raw = await getJson(`${OKX_REST_URL}${path}`, 'okx', 'OKX', opts);
  const body = parseWith(schema, raw, 'okx', 'OKX', what);
  if (body.code !== '0') throw new SourceError(`OKX a refusé la requête (${what})`, 'okx');
  return body.data;
}

const first = <T>(rows: T[], what: string): T => {
  const r = rows[0];
  if (!r) throw new SourceError(`Réponse OKX vide (${what})`, 'okx');
  return r;
};

/** Volume en actif de base : colonne 6 (volCcy) pour un swap, colonne 5 (vol) en spot. */
function toCandle(row: z.infer<typeof candleRow>, interval: Interval, spot = false): Candle {
  return {
    openTime: row[0],
    open: row[1],
    high: row[2],
    low: row[3],
    close: row[4],
    volume: spot ? row[5] : row[6],
    closeTime: closeTimeOf(row[0], interval),
  };
}

/** Historique paginé (300 bougies par page, des plus récentes aux plus anciennes). */
export async function fetchCandles(
  coin: string,
  interval: Interval,
  count: number,
  opts: HttpOpts & { spot?: boolean } = {},
): Promise<Candle[]> {
  const instId = opts.spot ? okxIndexId(coin) : okxInstId(coin);
  const bar = okxBar(interval);
  const out: Candle[] = [];
  let after: number | null = null;
  while (out.length < count) {
    const limit = Math.min(OKX_PAGE, count - out.length);
    const cursor: string = after == null ? '' : `&after=${after}`;
    const rows = await call(
      `/market/candles?instId=${instId}&bar=${bar}&limit=${limit}${cursor}`,
      schemas.candles,
      'bougies',
      opts,
    );
    if (rows.length === 0) break;
    for (const r of rows) out.push(toCandle(r, interval, opts.spot));
    after = rows.at(-1)?.[0] ?? null;
    if (rows.length < limit || after == null) break;
  }
  return out.sort((a, b) => a.openTime - b.openTime);
}

/** Vérifie au démarrage que les contrats suivis existent, sont actifs et réglés en USDT. */
export async function verifyInstruments(opts: HttpOpts = {}): Promise<Map<string, boolean>> {
  const rows = await call(
    '/public/instruments?instType=SWAP',
    schemas.instruments,
    'instruments',
    opts,
  );
  const out = new Map<string, boolean>();
  for (const coin of OKX_PERPS) {
    const r = rows.find((x) => x.instId === okxInstId(coin));
    out.set(coin, !!r && r.state === 'live' && r.settleCcy === 'USDT' && r.ctType === 'linear');
  }
  return out;
}

export async function fetchSnapshot(
  coin: string,
  opts: HttpOpts = {},
): Promise<DerivativesSnapshot> {
  const id = okxInstId(coin);
  const [mark, index, funding, oi, ticker] = await Promise.all([
    call(`/public/mark-price?instType=SWAP&instId=${id}`, schemas.markPrice, 'mark', opts),
    call(`/market/index-tickers?instId=${okxIndexId(coin)}`, schemas.indexTickers, 'indice', opts),
    call(`/public/funding-rate?instId=${id}`, schemas.fundingRate, 'funding', opts),
    call(`/public/open-interest?instType=SWAP&instId=${id}`, schemas.openInterest, 'OI', opts),
    call(`/market/ticker?instId=${id}`, schemas.ticker, '24 h', opts),
  ]);
  const f = first(funding, 'funding');
  const t = first(ticker, '24 h');
  return {
    markPx: first(mark, 'mark').markPx,
    indexPx: first(index, 'indice').idxPx,
    fundingRate: f.fundingRate,
    fundingIntervalHours: Math.round((f.fundingTime - f.prevFundingTime) / 3_600_000),
    nextFundingTime: f.fundingTime,
    openInterest: first(oi, 'OI').oiCcy,
    change24h: t.open24h > 0 ? t.last / t.open24h - 1 : null,
    change24hBasis: 'dernier prix comparé à celui d’il y a 24 h',
    // OKX ne publie pas le volume 24 h en USDT pour les perpétuels : pas d'estimation.
    volume24hQuote: null,
  };
}

export async function fetchRealizedFunding(coin: string, opts: HttpOpts = {}) {
  const rows = await call(
    `/public/funding-rate-history?instId=${okxInstId(coin)}&limit=1`,
    schemas.fundingHistory,
    'funding réalisé',
    opts,
  );
  const r = rows[0];
  return r ? { rate: r.realizedRate, time: r.fundingTime } : null;
}

const wsMessage = z.object({
  arg: z.object({ channel: z.string(), instId: z.string() }),
  data: z.array(z.unknown()),
});

export interface OkxStreamOptions {
  createSocket?: ((url: string) => WebSocket) | undefined;
  backoffMs?: readonly number[] | undefined;
  /** Spot (paire BTC-USDT) : bougies seules, sans connexion « public ». */
  spot?: boolean | undefined;
}

/**
 * Deux connexions : bougies (« business ») et prix de marque + indice (« public »).
 * OKX coupe une connexion muette après 30 s : ping texte toutes les 25 s.
 */
export class OkxStream {
  private readonly candles: ReconnectingSocket;
  private readonly prices: ReconnectingSocket | null;
  private readonly spot: boolean;
  private readonly states: [StreamState, StreamState] = ['connecting', 'connecting'];
  private readonly instId: string;
  private readonly indexId: string;
  private readonly channel: string;

  constructor(
    coin: string,
    private readonly interval: Interval,
    private readonly handlers: StreamHandlers,
    opts: OkxStreamOptions = {},
  ) {
    this.spot = opts.spot === true;
    this.instId = this.spot ? okxIndexId(coin) : okxInstId(coin);
    if (this.spot) this.states[1] = 'live';
    this.indexId = okxIndexId(coin);
    this.channel = `candle${okxBar(interval)}`;
    const common = {
      createSocket: opts.createSocket,
      backoffMs: opts.backoffMs,
      ping: { payload: 'ping', everyMs: 25_000 },
      onMessage: (d: unknown) => this.handleMessage(d),
    };
    this.candles = new ReconnectingSocket({
      ...common,
      url: OKX_WS_BUSINESS,
      onOpen: (s) =>
        s.send(
          JSON.stringify({
            op: 'subscribe',
            args: [{ channel: this.channel, instId: this.instId }],
          }),
        ),
      onState: (st, detail) => this.report(0, st, detail),
      onReconnected: () => handlers.onReconnected?.(),
    });
    this.prices = this.spot
      ? null
      : new ReconnectingSocket({
          ...common,
          url: OKX_WS_PUBLIC,
          onOpen: (s) =>
            s.send(
              JSON.stringify({
                op: 'subscribe',
                args: [
                  { channel: 'mark-price', instId: this.instId },
                  { channel: 'index-tickers', instId: this.indexId },
                  { channel: 'funding-rate', instId: this.instId },
                ],
              }),
            ),
          onState: (st, detail) => this.report(1, st, detail),
        });
  }

  private report(i: 0 | 1, state: StreamState, detail?: string) {
    this.states[i] = state;
    const order: StreamState[] = ['closed', 'reconnecting', 'connecting', 'live'];
    const worst = order.find((s) => this.states.includes(s)) ?? 'live';
    this.handlers.onState?.(worst, detail);
  }

  start() {
    this.candles.start();
    this.prices?.start();
  }

  close() {
    this.candles.close();
    this.prices?.close();
  }

  handleMessage(data: unknown): void {
    const r = wsMessage.safeParse(parseJson(data));
    if (!r.success) return;
    const { arg, data: rows } = r.data;
    if (arg.channel === this.channel && arg.instId === this.instId) {
      for (const row of rows) {
        const c = candleRow.safeParse(row);
        if (c.success) this.handlers.onCandle?.(toCandle(c.data, this.interval, this.spot));
      }
    } else if (this.spot) {
      return;
    } else if (arg.channel === 'mark-price' && arg.instId === this.instId) {
      const m = z.object({ markPx: numStr }).safeParse(rows[0]);
      if (m.success) this.handlers.onSnapshot?.({ markPx: m.data.markPx });
    } else if (arg.channel === 'index-tickers' && arg.instId === this.indexId) {
      const m = z.object({ idxPx: numStr }).safeParse(rows[0]);
      if (m.success) this.handlers.onSnapshot?.({ indexPx: m.data.idxPx });
    } else if (arg.channel === 'funding-rate' && arg.instId === this.instId) {
      const m = z.object({ fundingRate: numStr, fundingTime: msStr }).safeParse(rows[0]);
      if (m.success)
        this.handlers.onSnapshot?.({
          fundingRate: m.data.fundingRate,
          nextFundingTime: m.data.fundingTime,
        });
    }
  }
}

export const okxSource: MarketSource = {
  kind: 'perp',
  exchange: 'okx',
  label: 'OKX (USDT)',
  quote: 'USDT',
  coins: OKX_PERPS,
  accepts: isPlainCoin,
  intervals: ['5m', '15m', '1h', '4h', '1d'],
  instrument: okxPerpInstrument,
  fetchCandles: (coin, interval, count, opts) =>
    fetchCandles(coin, interval, count, { signal: opts?.signal }),
  openStream: (coin, interval, h) => new OkxStream(coin, interval, h),
  derivatives: {
    fetchSnapshot: (coin, opts) => fetchSnapshot(coin, { signal: opts?.signal }),
    fetchRealizedFunding: (coin, opts) => fetchRealizedFunding(coin, { signal: opts?.signal }),
    snapshotPollMs: 30_000,
  },
};

export const okxSpotSource: MarketSource = {
  kind: 'spot',
  exchange: 'okx',
  label: 'OKX spot',
  quote: 'USDT',
  coins: OKX_PERPS,
  accepts: isPlainCoin,
  intervals: ['5m', '15m', '1h', '4h', '1d'],
  instrument: (coin) => ({
    exchange: 'okx',
    symbol: okxIndexId(coin),
    base: coin,
    quote: 'USDT',
    kind: 'spot',
  }),
  fetchCandles: (coin, interval, count, opts) =>
    fetchCandles(coin, interval, count, { signal: opts?.signal, spot: true }),
  openStream: (coin, interval, h) => new OkxStream(coin, interval, h, { spot: true }),
  derivatives: null,
};
