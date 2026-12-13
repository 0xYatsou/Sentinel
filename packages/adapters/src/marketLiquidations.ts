import { z } from 'zod';
import type { LIQUIDATION_WINDOWS } from '@sentinel/core';
import { SourceError } from './errors.ts';
import { getJson, numStr, parseWith, type HttpOpts } from './http.ts';

/**
 * Liquidations de tout le marché, additionnées par CoinBoss (API publique sans clé) à partir des
 * flux des plateformes. Valeurs en USD.
 */
export const COINBOSS_URL = 'https://www.coinboss.com/api/liquidations';

/**
 * HTX est écarté : CoinBoss y enregistre chaque liquidation deux fois, une en long et une en short,
 * alors que HTX n'en publie qu'une (recoupé ordre par ordre le 13/12/2026).
 */
const EXCLUDED = new Set(['htx']);

const VENUE_LABEL: Partial<Record<string, string>> = {
  binance: 'Binance',
  okx: 'OKX',
  hyperliquid: 'Hyperliquid',
  bybit: 'Bybit',
  gate: 'Gate',
  bitget: 'Bitget',
  aster: 'Aster',
  lighter: 'Lighter',
  bitfinex: 'Bitfinex',
};

export type LiquidationWindowId = (typeof LIQUIDATION_WINDOWS)[number]['id'];

export interface VenueLiquidations {
  venue: string;
  long: number;
  short: number;
}

const usd = z.union([z.number(), numStr]).pipe(z.number().nonnegative());
const venues = z.object({
  success: z.literal(true),
  data: z.array(z.object({ exchange: z.string(), long_usd: usd, short_usd: usd })),
});
const latest = z.object({
  success: z.literal(true),
  data: z.array(z.object({ timestamp: z.number().int() })).min(1),
});

const read = (path: string, opts: HttpOpts) =>
  getJson(`${COINBOSS_URL}${path}`, 'coinboss', 'CoinBoss', opts);

/** Longs et shorts liquidés par plateforme, pour un actif ou pour tous (`coin` nul). */
export async function fetchMarketLiquidations(
  range: LiquidationWindowId,
  coin: string | null,
  opts: HttpOpts = {},
): Promise<VenueLiquidations[]> {
  const path = coin
    ? `/coin-exchanges?coin=${encodeURIComponent(coin)}&range=${range}`
    : `/exchanges?range=${range}`;
  const { data } = parseWith(venues, await read(path, opts), 'coinboss', 'CoinBoss', 'totaux');
  const rows = data.filter((r) => !EXCLUDED.has(r.exchange));
  // Un actif peut n'avoir aucune liquidation, jamais le marché entier sur 24 heures.
  if (rows.length === 0 && coin === null && range === '24h') {
    throw new SourceError('CoinBoss n’a renvoyé aucune plateforme', 'coinboss');
  }
  return rows.map((r) => ({
    venue: VENUE_LABEL[r.exchange] ?? r.exchange,
    long: r.long_usd,
    short: r.short_usd,
  }));
}

/** Heure de la dernière liquidation reçue par CoinBoss : révèle une collecte arrêtée. */
export async function fetchLatestMarketLiquidation(opts: HttpOpts = {}): Promise<number> {
  const raw = await read('?limit=1', opts);
  const { data } = parseWith(latest, raw, 'coinboss', 'CoinBoss', 'dernière liquidation');
  return Math.max(...data.map((d) => d.timestamp));
}
