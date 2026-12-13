import { z } from 'zod';
import type { ExchangeId, FundingPayment, OpenInterestSample } from '@sentinel/core';
import { BN_REST_URL, bnSymbol } from './binance/index.ts';
import { bgSymbol, BG_PRODUCT, BG_REST_URL } from './bitget/index.ts';
import { bySymbol, BY_REST_URL, oneSidedOi } from './bybit/index.ts';
import { SourceError } from './errors.ts';
import { getJson, msStr, numStr, parseWith, type HttpOpts } from './http.ts';
import { fetchFundingHistory as fetchHlFunding } from './hyperliquid/rest.ts';
import { okxInstId, OKX_REST_URL } from './okx/index.ts';

/** Historiques publics des perpétuels : funding réalisé et Open Interest, par plateforme. */

interface HistoryOpts extends HttpOpts {
  now?: number | undefined;
}

const DAY = 86_400_000;
const what = 'historique de funding';

const bnFunding = z.array(z.object({ fundingTime: z.number().int(), fundingRate: numStr }));
const byFunding = z.object({
  retCode: z.literal(0),
  result: z.object({
    list: z.array(z.object({ fundingRate: numStr, fundingRateTimestamp: msStr })),
  }),
});
const okxFunding = z.object({
  code: z.literal('0'),
  data: z.array(z.object({ realizedRate: numStr, fundingTime: msStr })),
});
const bgFunding = z.object({
  code: z.literal('00000'),
  data: z.array(z.object({ fundingRate: numStr, fundingTime: msStr })),
});

/** Hyperliquid : 500 paiements horaires par réponse, du plus ancien au plus récent. */
async function hyperliquidFunding(coin: string, since: number, opts: HistoryOpts) {
  const out: FundingPayment[] = [];
  let start = since;
  for (let page = 0; page < 3; page++) {
    const rows = await fetchHlFunding(coin, start, {
      signal: opts.signal,
      ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
    });
    out.push(...rows.map((r) => ({ time: r.time, rate: r.fundingRate })));
    const last = rows.at(-1);
    if (!last || rows.length < 500) break;
    start = last.time + 1;
  }
  return out;
}

const BG_PAGE = 100;

/** Bitget : 100 paiements par page, du plus récent au plus ancien. */
async function bitgetFunding(coin: string, since: number, opts: HistoryOpts) {
  const out: FundingPayment[] = [];
  for (let page = 1; page <= 3; page++) {
    const raw = await getJson(
      `${BG_REST_URL}/history-fund-rate?symbol=${bgSymbol(coin)}&productType=${BG_PRODUCT}&pageSize=${BG_PAGE}&pageNo=${page}`,
      'bitget',
      'Bitget',
      opts,
    );
    const rows = parseWith(bgFunding, raw, 'bitget', 'Bitget', what).data;
    out.push(...rows.map((r) => ({ time: r.fundingTime, rate: r.fundingRate })));
    const oldest = rows.at(-1);
    if (!oldest || rows.length < BG_PAGE || oldest.fundingTime < since) break;
  }
  return out;
}

async function fundingRows(exchange: ExchangeId, coin: string, since: number, opts: HistoryOpts) {
  switch (exchange) {
    case 'hyperliquid':
      return hyperliquidFunding(coin, since, opts);
    case 'bitget':
      return bitgetFunding(coin, since, opts);
    case 'binance': {
      const url = `${BN_REST_URL}/fapi/v1/fundingRate?symbol=${bnSymbol(coin)}&startTime=${since}&limit=1000`;
      const raw = await getJson(url, 'binance', 'Binance', opts);
      const rows = parseWith(bnFunding, raw, 'binance', 'Binance', what);
      return rows.map((r) => ({ time: r.fundingTime, rate: r.fundingRate }));
    }
    case 'bybit': {
      const url = `${BY_REST_URL}/market/funding/history?category=linear&symbol=${bySymbol(coin)}&limit=200`;
      const raw = await getJson(url, 'bybit', 'Bybit', opts);
      const rows = parseWith(byFunding, raw, 'bybit', 'Bybit', what).result.list;
      return rows.map((r) => ({ time: r.fundingRateTimestamp, rate: r.fundingRate }));
    }
    case 'okx': {
      const url = `${OKX_REST_URL}/public/funding-rate-history?instId=${okxInstId(coin)}&limit=400`;
      const raw = await getJson(url, 'okx', 'OKX', opts);
      const rows = parseWith(okxFunding, raw, 'okx', 'OKX', what).data;
      return rows.map((r) => ({ time: r.fundingTime, rate: r.realizedRate }));
    }
  }
}

/** Taux réalisés des `days` derniers jours, du plus ancien au plus récent, sans doublon. */
export async function fetchFundingPayments(
  exchange: ExchangeId,
  coin: string,
  days: number,
  opts: HistoryOpts = {},
): Promise<FundingPayment[]> {
  const since = (opts.now ?? Date.now()) - days * DAY;
  const rows = await fundingRows(exchange, coin, since, opts);
  return [...new Map(rows.map((r) => [r.time, r])).values()]
    .filter((r) => r.time >= since)
    .sort((a, b) => a.time - b.time);
}

/** Plateformes qui publient gratuitement un historique d'Open Interest (ni Hyperliquid ni Bitget). */
export const OI_HISTORY_EXCHANGES = ['binance', 'bybit', 'okx'] as const;
export type OiHistoryExchange = (typeof OI_HISTORY_EXCHANGES)[number];
export const hasOiHistory = (e: ExchangeId): e is OiHistoryExchange =>
  (OI_HISTORY_EXCHANGES as readonly ExchangeId[]).includes(e);

/** OKX n'autorise pas la lecture de cette statistique depuis un navigateur : relais du service. */
export const OKX_OI_DIRECT = `${OKX_REST_URL}/rubik/stat/contracts/open-interest-history`;
export const OKX_OI_RELAY = '/api/okx/open-interest';

const bnOi = z.array(z.object({ sumOpenInterest: numStr, timestamp: z.number().int() }));
const byOi = z.object({
  retCode: z.literal(0),
  result: z.object({
    list: z.array(
      z.object({
        openInterest: numStr,
        singleOpenInterest: numStr.optional(),
        timestamp: msStr,
      }),
    ),
  }),
});
/** [horodatage, contrats, actif de base, USD] */
const okxOi = z.object({
  code: z.literal('0'),
  data: z.array(z.tuple([msStr, numStr, numStr]).rest(z.unknown())),
});
const OKX_OI_PAGE = 100;

/** Open Interest en actif de base, `count` relevés espacés d'une ou quatre heures. */
export async function fetchOpenInterestHistory(
  exchange: OiHistoryExchange,
  coin: string,
  interval: '1h' | '4h',
  count: number,
  opts: HttpOpts & { okxBase?: string | undefined } = {},
): Promise<OpenInterestSample[]> {
  const label = 'historique d’Open Interest';
  if (exchange === 'binance') {
    const url = `${BN_REST_URL}/futures/data/openInterestHist?symbol=${bnSymbol(coin)}&period=${interval}&limit=${Math.min(count, 500)}`;
    const rows = parseWith(
      bnOi,
      await getJson(url, 'binance', 'Binance', opts),
      'binance',
      'Binance',
      label,
    );
    return rows.map((r) => ({ time: r.timestamp, openInterest: r.sumOpenInterest }));
  }
  if (exchange === 'bybit') {
    const url = `${BY_REST_URL}/market/open-interest?category=linear&symbol=${bySymbol(coin)}&intervalTime=${interval}&limit=${Math.min(count, 200)}`;
    const raw = await getJson(url, 'bybit', 'Bybit', opts);
    const { list } = parseWith(byOi, raw, 'bybit', 'Bybit', label).result;
    return list
      .map((r) => ({ time: r.timestamp, openInterest: oneSidedOi(r) ?? r.openInterest / 2 }))
      .sort((a, b) => a.time - b.time);
  }
  const out: OpenInterestSample[] = [];
  let end = '';
  while (out.length < count) {
    const url = `${opts.okxBase ?? OKX_OI_DIRECT}?instId=${okxInstId(coin)}&period=${interval.toUpperCase()}&limit=${OKX_OI_PAGE}${end}`;
    const rows = parseWith(okxOi, await getJson(url, 'okx', 'OKX', opts), 'okx', 'OKX', label).data;
    const oldest = rows.at(-1);
    out.push(...rows.map((r) => ({ time: r[0], openInterest: r[2] })));
    if (!oldest || rows.length < OKX_OI_PAGE) break;
    end = `&end=${oldest[0]}`;
  }
  if (out.length === 0) throw new SourceError('Réponse OKX vide (Open Interest)', 'okx');
  return out.sort((a, b) => a.time - b.time).slice(-count);
}
