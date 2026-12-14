import { z } from 'zod';
import type { Interval } from '@sentinel/core';
import { SourceError } from './errors.ts';
import { getJson, msStr, numStr, parseWith, type HttpOpts } from './http.ts';
import { fetchRatios as fetchBinanceRatios, ratioPeriodFor } from './binance/index.ts';
import { okxInstId } from './okx/index.ts';
import { bgSymbol } from './bitget/index.ts';
import { bySymbol } from './bybit/index.ts';

/** Ratio long/short publié par une plateforme, à un instant donné. */
export interface LongShortRatio {
  /** Ratio longs / shorts. */
  ratio: number;
  longShare: number;
  shortShare: number;
  time: number;
}

export interface RatioRow {
  id: 'accounts' | 'topAccounts' | 'topPositions';
  label: string;
  /** Définition exacte, telle que publiée par la plateforme. */
  hint: string;
  value: LongShortRatio | null;
}

/**
 * Les statistiques OKX n'ont pas d'en-têtes CORS : le navigateur passe par le relais
 * du service SENTINEL (`/api/okx/ratios`). Les tests et le serveur appellent OKX directement.
 */
export interface LongShortOpts extends HttpOpts {
  okxBase?: string | undefined;
}
export const OKX_RATIO_DIRECT = 'https://www.okx.com/api/v5/rubik/stat/contracts';
export const OKX_RATIO_RELAY = '/api/okx/ratios';

export interface RatioSet {
  exchange: RatioExchange;
  coin: string;
  /** Période de la statistique, dans la notation de la plateforme. */
  period: string;
  /** Contrat concerné (ex. « BTCUSDT », « BTC-USDT-SWAP »). */
  instrument: string;
  rows: RatioRow[];
}

/** Plateformes qui publient gratuitement des ratios long/short (Hyperliquid n'en publie pas). */
export const RATIO_EXCHANGES = ['binance', 'bybit', 'okx', 'bitget'] as const;
export type RatioExchange = (typeof RATIO_EXCHANGES)[number];

export const isRatioExchange = (e: string): e is RatioExchange =>
  (RATIO_EXCHANGES as readonly string[]).includes(e);

/** Ratio seul (OKX) : on en déduit les parts, longs / (longs + shorts). */
export function fromRatio(ratio: number, time: number): LongShortRatio {
  const longShare = ratio / (1 + ratio);
  return { ratio, longShare, shortShare: 1 - longShare, time };
}

/** Parts seules (Bybit) : on en déduit le ratio. */
export function fromShares(longShare: number, shortShare: number, time: number): LongShortRatio {
  return { ratio: shortShare > 0 ? longShare / shortShare : Infinity, longShare, shortShare, time };
}

const latest = <T extends { time: number }>(rows: T[]): T | null =>
  rows.reduce<T | null>((best, r) => (!best || r.time > best.time ? r : best), null);

const TOP_ACCOUNTS_HINT_BINANCE =
  '20 % des comptes avec la marge la plus élevée, comptés par compte';

async function binanceSet(coin: string, interval: Interval, opts: HttpOpts): Promise<RatioSet> {
  const period = ratioPeriodFor(interval);
  const r = await fetchBinanceRatios(coin, period, opts);
  return {
    exchange: 'binance',
    coin,
    period,
    instrument: `${coin}USDT`,
    rows: [
      {
        id: 'accounts',
        label: 'Tous les comptes (comptes)',
        hint: 'Part des comptes Binance nets acheteurs / vendeurs, tous utilisateurs',
        value: r.globalAccounts,
      },
      {
        id: 'topAccounts',
        label: 'Meilleurs traders (comptes)',
        hint: TOP_ACCOUNTS_HINT_BINANCE,
        value: r.topAccounts,
      },
      {
        id: 'topPositions',
        label: 'Meilleurs traders (positions)',
        hint: 'Mêmes comptes, pondérés par la taille des positions',
        value: r.topPositions,
      },
    ],
  };
}

const OKX_PERIOD: Partial<Record<Interval, string>> = {
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
};

const okxRatioSchema = z.object({
  code: z.string(),
  data: z.array(z.tuple([msStr, numStr]).rest(z.unknown())),
});

async function okxSet(coin: string, interval: Interval, opts: LongShortOpts): Promise<RatioSet> {
  const period = OKX_PERIOD[ratioPeriodFor(interval)] ?? '1H';
  const instId = okxInstId(coin);
  const one = async (path: string) => {
    const raw = await getJson(
      `${opts.okxBase ?? OKX_RATIO_DIRECT}/${path}?instId=${instId}&period=${period}&limit=1`,
      'okx',
      'OKX',
      opts,
    );
    const body = parseWith(okxRatioSchema, raw, 'okx', 'OKX', 'ratio');
    if (body.code !== '0') throw new SourceError('OKX a refusé la requête (ratio)', 'okx');
    return latest(body.data.map((d) => fromRatio(d[1], d[0])));
  };
  const [accounts, topAccounts, topPositions] = await Promise.all([
    one('long-short-account-ratio-contract'),
    one('long-short-account-ratio-contract-top-trader'),
    one('long-short-position-ratio-contract-top-trader'),
  ]);
  return {
    exchange: 'okx',
    coin,
    period,
    instrument: instId,
    rows: [
      {
        id: 'accounts',
        label: 'Tous les comptes (comptes)',
        hint: 'Comptes OKX en position longue / en position courte sur ce contrat',
        value: accounts,
      },
      {
        id: 'topAccounts',
        label: 'Traders d’élite (comptes)',
        hint: 'Traders d’élite selon la sélection d’OKX, comptés par compte',
        value: topAccounts,
      },
      {
        id: 'topPositions',
        label: 'Traders d’élite (positions)',
        hint: 'Mêmes traders, pondérés par la taille des positions',
        value: topPositions,
      },
    ],
  };
}

const BYBIT_PERIOD: Partial<Record<Interval, string>> = {
  '5m': '5min',
  '15m': '15min',
  '1h': '1h',
  '4h': '4h',
  '1d': '1d',
};

const bybitRatioSchema = z.object({
  retCode: z.number(),
  result: z.object({
    list: z.array(z.object({ buyRatio: numStr, sellRatio: numStr, timestamp: msStr })),
  }),
});

async function bybitSet(coin: string, interval: Interval, opts: HttpOpts): Promise<RatioSet> {
  const period = BYBIT_PERIOD[ratioPeriodFor(interval)] ?? '1h';
  const symbol = bySymbol(coin);
  const raw = await getJson(
    `https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=${symbol}&period=${period}&limit=1`,
    'bybit',
    'Bybit',
    opts,
  );
  const body = parseWith(bybitRatioSchema, raw, 'bybit', 'Bybit', 'ratio');
  if (body.retCode !== 0) throw new SourceError('Bybit a refusé la requête (ratio)', 'bybit');
  return {
    exchange: 'bybit',
    coin,
    period,
    instrument: symbol,
    rows: [
      {
        id: 'accounts',
        label: 'Tous les comptes (comptes)',
        hint: 'Part des détenteurs de positions longues / courtes, comptés par compte',
        value: latest(
          body.result.list.map((r) => fromShares(r.buyRatio, r.sellRatio, r.timestamp)),
        ),
      },
    ],
  };
}

const BITGET_PERIOD: Partial<Record<Interval, string>> = {
  '5m': '5m',
  '15m': '15m',
  '1h': '1h',
  '4h': '4h',
  '1d': '1Dutc',
};

const bitgetRatioSchema = z.object({
  code: z.string(),
  data: z.array(
    z.object({
      longAccountRatio: numStr,
      shortAccountRatio: numStr,
      longShortAccountRatio: numStr,
      ts: msStr,
    }),
  ),
});

async function bitgetSet(coin: string, interval: Interval, opts: HttpOpts): Promise<RatioSet> {
  const period = BITGET_PERIOD[ratioPeriodFor(interval)] ?? '1h';
  const symbol = bgSymbol(coin);
  const raw = await getJson(
    `https://api.bitget.com/api/v2/mix/market/account-long-short?symbol=${symbol}&period=${period}`,
    'bitget',
    'Bitget',
    opts,
  );
  const body = parseWith(bitgetRatioSchema, raw, 'bitget', 'Bitget', 'ratio');
  if (body.code !== '00000') throw new SourceError('Bitget a refusé la requête (ratio)', 'bitget');
  return {
    exchange: 'bitget',
    coin,
    period,
    instrument: symbol,
    rows: [
      {
        id: 'accounts',
        label: 'Comptes',
        hint: 'Ratio long/short par comptes publié par Bitget (périmètre exact non précisé par sa documentation)',
        value: latest(
          body.data.map((r) => ({
            ratio: r.longShortAccountRatio,
            longShare: r.longAccountRatio,
            shortShare: r.shortAccountRatio,
            time: r.ts,
          })),
        ),
      },
    ],
  };
}

/** Ratios long/short d'une plateforme, pour l'actif et la période la plus proche de l'intervalle. */
export function fetchLongShort(
  exchange: RatioExchange,
  coin: string,
  interval: Interval,
  opts: LongShortOpts = {},
): Promise<RatioSet> {
  switch (exchange) {
    case 'binance':
      return binanceSet(coin, interval, opts);
    case 'okx':
      return okxSet(coin, interval, opts);
    case 'bybit':
      return bybitSet(coin, interval, opts);
    case 'bitget':
      return bitgetSet(coin, interval, opts);
  }
}
