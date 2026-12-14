import { z } from 'zod';
import type { ExchangeId, MarketCategory, MarketKind, MarketListing } from '@sentinel/core';
import { BN_DEFAULT_FUNDING_HOURS, BN_REST_URL, BN_SPOT_REST_URL } from './binance/index.ts';
import { BG_PRODUCT, BG_REST_URL, BG_SPOT_REST_URL } from './bitget/index.ts';
import { BY_REST_URL, oneSidedOi } from './bybit/index.ts';
import { isPlainCoin } from './coin.ts';
import { SourceError } from './errors.ts';
import { getJson, numStr, type HttpOpts } from './http.ts';
import { fetchMarketList as fetchHlPerps, HL_SPOT, splitHlCoin } from './hyperliquid/index.ts';
import { fetchAssetContexts, fetchSpotContexts, type HlOpts } from './hyperliquid/rest.ts';
import { OKX_REST_URL } from './okx/index.ts';

/** Tous les marchés de chaque plateforme, en quelques requêtes publiques. */

export interface MarketList {
  markets: MarketListing[];
  /** Parties de la liste sans réponse. */
  failed: string[];
}

/** Prix d'un favori : mark sur Hyperliquid, dernier échange ailleurs. */
export interface MarketQuote {
  price: number;
  change24h: number | null;
}

/** Nature du prix donné par la liste et les cotations d'une plateforme. */
export const listPriceKind = (e: ExchangeId): 'mark' | 'last' =>
  e === 'hyperliquid' ? 'mark' : 'last';

/** Ce que les contrats changent rarement : catégorie, levier, période de funding. */
interface Contract {
  category: MarketCategory;
  maxLeverage: number | null;
  fundingHours: number | null;
}

const NAMES = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX', bitget: 'Bitget' } as const;
type Listed = keyof typeof NAMES;

/**
 * Lit un tableau ligne par ligne : un contrat incomplet (à terme, en préouverture) est écarté sans
 * masquer les autres. Une réponse sans aucune ligne lisible est une erreur.
 */
function rows<T>(schema: z.ZodType<T>, raw: unknown, source: Listed, what: string): T[] {
  const list = z.array(z.unknown()).safeParse(raw);
  const out = list.success
    ? list.data.flatMap((r) => {
        const p = schema.safeParse(r);
        return p.success ? [p.data] : [];
      })
    : [];
  if (out.length === 0)
    throw new SourceError(`Réponse ${NAMES[source]} invalide (${what})`, source);
  return out;
}

const bybitBody = z.object({ retCode: z.literal(0), result: z.object({ list: z.unknown() }) });
const dataBody = z.object({ code: z.enum(['0', '00000']), data: z.unknown() });

async function load(url: string, source: Listed, what: string, opts: HttpOpts): Promise<unknown> {
  const raw = await getJson(url, source, NAMES[source], opts);
  if (source === 'binance') return raw;
  const body = source === 'bybit' ? bybitBody.safeParse(raw) : dataBody.safeParse(raw);
  if (!body.success)
    throw new SourceError(`${NAMES[source]} a refusé la requête (${what})`, source);
  return 'result' in body.data ? body.data.result.list : body.data.data;
}

/** Garde les contrats en mémoire une heure : réponse lourde, presque jamais modifiée. */
const CONTRACTS_TTL = 3_600_000;
const contracts = new Map<Listed | 'bitget-spot', { at: number; value: Map<string, Contract> }>();
export const resetContracts = () => contracts.clear();

async function contractsOf(
  source: Listed | 'bitget-spot',
  read: () => Promise<Map<string, Contract>>,
): Promise<Map<string, Contract>> {
  const known = contracts.get(source);
  if (known && Date.now() - known.at < CONTRACTS_TTL) return known.value;
  const value = await read();
  contracts.set(source, { at: Date.now(), value });
  return value;
}

/** Actif de base d'une paire USDT, ou nul. */
function baseOf(symbol: string, suffix: string): string | null {
  const base = symbol.endsWith(suffix) ? symbol.slice(0, -suffix.length) : '';
  return isPlainCoin(base) ? base : null;
}

interface Ticker {
  price: number;
  /** Variation sur 24 h (fraction). */
  change: number | null;
  volume: number;
  /** Funding d'une période native (fraction), avec sa durée si le ticker la donne. */
  funding?: number | undefined;
  fundingHours?: number | undefined;
  /** Open Interest en USDT. */
  openInterest?: number | undefined;
}

function listing(coin: string, t: Ticker, c?: Contract): MarketListing {
  const hours = t.fundingHours ?? c?.fundingHours;
  return {
    coin,
    label: coin,
    dex: null,
    category: c?.category ?? 'other',
    maxLeverage: c?.maxLeverage ?? null,
    price: t.price,
    delta24h: t.change === null ? null : t.price - t.price / (1 + t.change),
    change24h: t.change,
    funding8h: t.funding === undefined || !hours ? null : t.funding * (8 / hours),
    volume24h: t.volume,
    openInterest: t.openInterest ?? null,
  };
}

const quoteOf = (t: Ticker): MarketQuote => ({ price: t.price, change24h: t.change });
const since = (last: number, open: number) => (open > 0 ? last / open - 1 : null);

// Binance

const bnContract = z.object({
  symbol: z.string(),
  status: z.literal('TRADING'),
  contractType: z.enum(['PERPETUAL', 'TRADIFI_PERPETUAL']),
  quoteAsset: z.literal('USDT'),
  underlyingType: z.string(),
});
const bnTicker = z
  .object({ symbol: z.string(), lastPrice: numStr, openPrice: numStr, quoteVolume: numStr })
  .transform((t) => ({
    symbol: t.symbol,
    price: t.lastPrice,
    change: since(t.lastPrice, t.openPrice),
    volume: t.quoteVolume,
  }));
const bnPremium = z.object({ symbol: z.string(), lastFundingRate: numStr });
const bnFunding = z.object({ symbol: z.string(), fundingIntervalHours: z.number().positive() });

function bnCategory(type: string): MarketCategory {
  if (type === 'COIN') return 'crypto';
  if (type.endsWith('EQUITY') || type === 'PREMARKET') return 'stocks';
  if (type === 'INDEX') return 'indices';
  return type === 'COMMODITY' ? 'commodities' : 'other';
}

async function binancePerps(opts: HttpOpts): Promise<MarketListing[]> {
  const get = <T>(path: string, schema: z.ZodType<T>, what: string) =>
    load(`${BN_REST_URL}/fapi/v1/${path}`, 'binance', what, opts).then((r) =>
      rows(schema, r, 'binance', what),
    );
  const [known, tickers, premium] = await Promise.all([
    contractsOf('binance', async () => {
      const [info, funding] = await Promise.all([
        load(`${BN_REST_URL}/fapi/v1/exchangeInfo`, 'binance', 'contrats', opts),
        get('fundingInfo', bnFunding, 'funding'),
      ]);
      const hours = new Map(funding.map((f) => [f.symbol, f.fundingIntervalHours]));
      const symbols = z.object({ symbols: z.unknown() }).safeParse(info).data?.symbols;
      return new Map(
        rows(bnContract, symbols, 'binance', 'contrats').map((c) => [
          c.symbol,
          {
            category: bnCategory(c.underlyingType),
            // Binance ne publie pas le levier sans compte.
            maxLeverage: null,
            fundingHours: hours.get(c.symbol) ?? BN_DEFAULT_FUNDING_HOURS,
          },
        ]),
      );
    }),
    get('ticker/24hr', bnTicker, 'cotations'),
    get('premiumIndex', bnPremium, 'funding'),
  ]);
  const funding = new Map(premium.map((p) => [p.symbol, p.lastFundingRate]));
  return tickers.flatMap((t) => {
    const c = known.get(t.symbol);
    const coin = baseOf(t.symbol, 'USDT');
    return c && coin ? [listing(coin, { ...t, funding: funding.get(t.symbol) }, c)] : [];
  });
}

async function binanceSpot(opts: HttpOpts): Promise<MarketListing[]> {
  const url = `${BN_SPOT_REST_URL}/api/v3/ticker/24hr?type=MINI&symbolStatus=TRADING`;
  return spot(
    rows(bnTicker, await load(url, 'binance', 'cotations', opts), 'binance', 'cotations'),
  );
}

// Bybit

const byContract = z.object({
  symbol: z.string(),
  status: z.literal('Trading'),
  contractType: z.literal('LinearPerpetual'),
  quoteCoin: z.literal('USDT'),
  symbolType: z.string(),
  leverageFilter: z.object({ maxLeverage: numStr }),
});
const BY_CATEGORY: Partial<Record<string, MarketCategory>> = {
  '': 'crypto',
  innovation: 'crypto',
  stock: 'stocks',
  ETF: 'stocks',
  commodity: 'commodities',
};
const byTicker = z
  .object({
    symbol: z.string(),
    lastPrice: numStr,
    price24hPcnt: numStr,
    turnover24h: numStr,
    fundingRate: numStr.optional().catch(undefined),
    fundingIntervalHour: numStr.optional().catch(undefined),
    openInterestValue: numStr.optional().catch(undefined),
    singleOpenInterestValue: numStr.optional().catch(undefined),
  })
  .transform((t) => ({
    symbol: t.symbol,
    price: t.lastPrice,
    change: t.price24hPcnt,
    volume: t.turnover24h,
    funding: t.fundingRate,
    fundingHours: t.fundingIntervalHour,
    openInterest: oneSidedOi({
      openInterest: t.openInterestValue,
      singleOpenInterest: t.singleOpenInterestValue,
    }),
  }));
const byTickers = async (query: string, opts: HttpOpts) =>
  rows(
    byTicker,
    await load(`${BY_REST_URL}/market/tickers?category=${query}`, 'bybit', 'cotations', opts),
    'bybit',
    'cotations',
  );

async function bybitPerps(opts: HttpOpts): Promise<MarketListing[]> {
  const [known, tickers] = await Promise.all([
    contractsOf('bybit', async () => {
      const url = `${BY_REST_URL}/market/instruments-info?category=linear&limit=1000`;
      const raw = await load(url, 'bybit', 'contrats', opts);
      return new Map(
        rows(byContract, raw, 'bybit', 'contrats').map((c) => [
          c.symbol,
          {
            category: BY_CATEGORY[c.symbolType] ?? 'other',
            maxLeverage: c.leverageFilter.maxLeverage,
            fundingHours: null,
          },
        ]),
      );
    }),
    byTickers('linear', opts),
  ]);
  return tickers.flatMap((t) => {
    const c = known.get(t.symbol);
    const coin = baseOf(t.symbol, 'USDT');
    return c && coin ? [listing(coin, t, c)] : [];
  });
}

// OKX

const okxContract = z.object({
  instId: z.string(),
  state: z.literal('live'),
  settleCcy: z.literal('USDT'),
  ctType: z.literal('linear'),
  instCategory: z.string(),
  lever: numStr,
});
const OKX_CATEGORY: Partial<Record<string, MarketCategory>> = {
  1: 'crypto',
  3: 'stocks',
  4: 'commodities',
};
const okxTicker = z
  .object({ instId: z.string(), last: numStr, open24h: numStr, volCcy24h: numStr })
  .transform((t) => ({
    symbol: t.instId,
    price: t.last,
    change: since(t.last, t.open24h),
    /** Actif de base pour un perpétuel, USDT en spot. */
    traded: t.volCcy24h,
  }));
const okxOi = z.object({ instId: z.string(), oiCcy: numStr });
const okxFunding = z.object({
  instId: z.string(),
  fundingRate: numStr,
  fundingTime: numStr,
  prevFundingTime: numStr,
});

async function okxPerps(opts: HttpOpts): Promise<MarketListing[]> {
  const get = async <T>(path: string, schema: z.ZodType<T>, what: string) =>
    rows(schema, await load(`${OKX_REST_URL}/${path}`, 'okx', what, opts), 'okx', what);
  const [known, tickers, interest, rates] = await Promise.all([
    contractsOf('okx', async () => {
      const list = await get('public/instruments?instType=SWAP', okxContract, 'contrats');
      return new Map(
        list.map((c) => [
          c.instId,
          {
            category: OKX_CATEGORY[c.instCategory] ?? 'other',
            maxLeverage: c.lever,
            fundingHours: null,
          },
        ]),
      );
    }),
    get('market/tickers?instType=SWAP', okxTicker, 'cotations'),
    get('public/open-interest?instType=SWAP', okxOi, 'Open Interest'),
    get('public/funding-rate?instId=ANY', okxFunding, 'funding'),
  ]);
  const oi = new Map(interest.map((r) => [r.instId, r.oiCcy]));
  const funding = new Map(rates.map((r) => [r.instId, r]));
  return tickers.flatMap((t) => {
    const c = known.get(t.symbol);
    const coin = baseOf(t.symbol, '-USDT-SWAP');
    if (!c || !coin) return [];
    const f = funding.get(t.symbol);
    const held = oi.get(t.symbol);
    return [
      listing(
        coin,
        {
          ...t,
          // OKX ne publie que la quantité échangée : valeur estimée au dernier prix.
          volume: t.traded * t.price,
          funding: f?.fundingRate,
          fundingHours: f ? (f.fundingTime - f.prevFundingTime) / 3_600_000 : undefined,
          openInterest: held === undefined ? undefined : held * t.price,
        },
        c,
      ),
    ];
  });
}

async function okxSpot(opts: HttpOpts): Promise<MarketListing[]> {
  const url = `${OKX_REST_URL}/market/tickers?instType=SPOT`;
  const list = rows(okxTicker, await load(url, 'okx', 'cotations', opts), 'okx', 'cotations');
  return spot(
    list.map((t) => ({ ...t, volume: t.traded })),
    '-USDT',
  );
}

// Bitget

const bgContract = z.object({
  symbol: z.string(),
  symbolType: z.literal('perpetual'),
  symbolStatus: z.literal('normal'),
  quoteCoin: z.literal('USDT'),
  isRwa: z.string(),
  maxLever: numStr,
  fundInterval: numStr,
});
const bgTicker = z
  .object({
    symbol: z.string(),
    lastPr: numStr,
    change24h: numStr,
    quoteVolume: numStr,
    fundingRate: numStr.optional().catch(undefined),
    holdingAmount: numStr.optional().catch(undefined),
  })
  .transform((t) => ({
    symbol: t.symbol,
    price: t.lastPr,
    change: t.change24h,
    volume: t.quoteVolume,
    funding: t.fundingRate,
    openInterest: t.holdingAmount === undefined ? undefined : t.holdingAmount * t.lastPr,
  }));

async function bitgetPerps(opts: HttpOpts): Promise<MarketListing[]> {
  const get = (path: string, what: string) =>
    load(`${BG_REST_URL}/${path}?productType=${BG_PRODUCT}`, 'bitget', what, opts);
  const [known, raw] = await Promise.all([
    contractsOf(
      'bitget',
      async () =>
        new Map(
          rows(bgContract, await get('contracts', 'contrats'), 'bitget', 'contrats').map((c) => [
            c.symbol,
            {
              // « RWA » réunit actions, indices et métaux, sans les distinguer.
              category: c.isRwa === 'NO' ? ('crypto' as const) : ('other' as const),
              maxLeverage: c.maxLever,
              fundingHours: c.fundInterval,
            },
          ]),
        ),
    ),
    get('tickers', 'cotations'),
  ]);
  return rows(bgTicker, raw, 'bitget', 'cotations').flatMap((t) => {
    const c = known.get(t.symbol);
    const coin = baseOf(t.symbol, 'USDT');
    return c && coin ? [listing(coin, t, c)] : [];
  });
}

const bgPair = z.object({ symbol: z.string(), baseCoin: z.string() });
const BG_PAIRS_URL = 'https://api.bitget.com/api/v2/spot/public/symbols';

/** Plus de 3 000 actions tokenisées, nommées « rNVDA » par Bitget, côtoient les cryptos. */
async function bitgetSpot(opts: HttpOpts): Promise<MarketListing[]> {
  const [stocks, raw] = await Promise.all([
    contractsOf('bitget-spot', async () => {
      const pairs = rows(
        bgPair,
        await load(BG_PAIRS_URL, 'bitget', 'paires', opts),
        'bitget',
        'paires',
      );
      return new Map(
        pairs.map(({ symbol, baseCoin }) => [
          symbol,
          {
            category: /^r[A-Z0-9]/.test(baseCoin) ? ('stocks' as const) : ('crypto' as const),
            maxLeverage: null,
            fundingHours: null,
          },
        ]),
      );
    }),
    load(`${BG_SPOT_REST_URL}/tickers`, 'bitget', 'cotations', opts),
  ]);
  return spot(rows(bgTicker, raw, 'bitget', 'cotations'), 'USDT', stocks);
}

/** Paires spot contre USDT. Sans échange depuis 24 h, une paire est le plus souvent retirée. */
function spot(
  list: readonly (Ticker & { symbol: string })[],
  suffix = 'USDT',
  known?: ReadonlyMap<string, Contract>,
): MarketListing[] {
  return list.flatMap(({ symbol, price, change, volume }) => {
    const coin = baseOf(symbol, suffix);
    return coin && volume > 0 && price > 0
      ? [listing(coin, { price, change, volume }, known?.get(symbol))]
      : [];
  });
}

// Hyperliquid spot : les quatre paires suivies.

async function hyperliquidSpot(opts: HlOpts): Promise<MarketListing[]> {
  const ctxs = await fetchSpotContexts(opts);
  return Object.entries(HL_SPOT).flatMap(([coin, { pair }]) => {
    const c = ctxs.get(pair);
    if (!c) return [];
    const change = since(c.markPx, c.prevDayPx);
    return [listing(coin, { price: c.markPx, change, volume: c.dayNtlVlm })];
  });
}

const whole = async (list: Promise<MarketListing[]>): Promise<MarketList> => ({
  markets: await list,
  failed: [],
});

/** Marchés d'une plateforme, perpétuels ou spot, tous cotés dans la devise de la plateforme. */
export function fetchMarkets(
  exchange: ExchangeId,
  kind: MarketKind,
  opts: HlOpts = {},
): Promise<MarketList> {
  const perp = kind === 'perp';
  switch (exchange) {
    case 'hyperliquid':
      return perp ? fetchHlPerps(opts) : whole(hyperliquidSpot(opts));
    case 'binance':
      return whole(perp ? binancePerps(opts) : binanceSpot(opts));
    case 'bybit':
      return whole(perp ? bybitPerps(opts) : byTickers('spot', opts).then((r) => spot(r)));
    case 'okx':
      return whole(perp ? okxPerps(opts) : okxSpot(opts));
    case 'bitget':
      return whole(perp ? bitgetPerps(opts) : bitgetSpot(opts));
  }
}

/** Cotations de plusieurs marchés d'une même plateforme ; un marché sans réponse est absent. */
export async function fetchQuotes(
  exchange: ExchangeId,
  kind: MarketKind,
  coins: readonly string[],
  opts: HlOpts = {},
): Promise<Map<string, MarketQuote>> {
  if (exchange === 'hyperliquid') {
    if (kind === 'spot') {
      const all = await hyperliquidSpot(opts);
      return new Map(all.map((m) => [m.coin, { price: m.price, change24h: m.change24h }]));
    }
    // Une requête par opérateur de marché couvre tous ses actifs.
    const dexes = [...new Set(coins.map((c) => splitHlCoin(c).dex))];
    const books = await Promise.allSettled(
      dexes.map((dex) => fetchAssetContexts({ ...opts, dex })),
    );
    return new Map(
      books.flatMap((b) =>
        b.status === 'fulfilled'
          ? [...b.value.values()].map(
              (c) =>
                [c.coin, { price: c.markPx, change24h: since(c.markPx, c.prevDayPx) }] as const,
            )
          : [],
      ),
    );
  }
  const read = await Promise.allSettled(
    coins.map(async (coin) => [coin, await oneQuote(exchange, kind, coin, opts)] as const),
  );
  return new Map(read.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])));
}

async function oneQuote(
  source: Listed,
  kind: MarketKind,
  coin: string,
  opts: HttpOpts,
): Promise<MarketQuote> {
  const perp = kind === 'perp';
  const what = `cotation ${coin}`;
  const get = (url: string) => load(url, source, what, opts);
  const one = <T extends Ticker>(list: T[]): MarketQuote => {
    const [t] = list;
    if (!t) throw new SourceError(`Réponse ${NAMES[source]} vide (${what})`, source);
    return quoteOf(t);
  };
  switch (source) {
    case 'binance': {
      const base = perp ? `${BN_REST_URL}/fapi/v1` : `${BN_SPOT_REST_URL}/api/v3`;
      return one(
        rows(bnTicker, [await get(`${base}/ticker/24hr?symbol=${coin}USDT`)], source, what),
      );
    }
    case 'bybit':
      return one(await byTickers(`${perp ? 'linear' : 'spot'}&symbol=${coin}USDT`, opts));
    case 'okx': {
      const id = `${coin}-USDT${perp ? '-SWAP' : ''}`;
      const raw = await get(`${OKX_REST_URL}/market/ticker?instId=${id}`);
      return one(rows(okxTicker, raw, source, what).map((t) => ({ ...t, volume: t.traded })));
    }
    case 'bitget': {
      const url = perp
        ? `${BG_REST_URL}/ticker?productType=${BG_PRODUCT}&symbol=${coin}USDT`
        : `${BG_SPOT_REST_URL}/tickers?symbol=${coin}USDT`;
      return one(rows(bgTicker, await get(url), source, what));
    }
  }
}
