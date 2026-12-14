import type { MarketCategory, MarketListing } from '@sentinel/core';
import {
  fetchAssetContexts,
  fetchPerpCategories,
  HL_FUNDING_INTERVAL_HOURS,
  type HlMarketContext,
  type HlOpts,
} from './rest.ts';

/**
 * Marchés perpétuels lus : Hyperliquid, puis les marchés d'opérateurs tiers (HIP-3) réglés en USDC
 * et actifs, vérifiés dans `perpDexs` le 14/12/2026. Ceux réglés dans une autre devise sont écartés.
 */
export const HL_DEXES = ['', 'xyz', 'io', 'para'] as const;

const COIN = /^(?:([a-z0-9]{1,10}):)?([A-Za-z0-9]{1,20})$/;

/** « xyz:NVDA » : opérateur « xyz », nom affiché « NVDA ». */
export function splitHlCoin(coin: string): { dex: string; label: string } {
  const m = COIN.exec(coin);
  return { dex: m?.[1] ?? '', label: m?.[2] ?? coin };
}

/** Identifiant plausible d'un perpétuel lu ; son existence est vérifiée au chargement. */
export function isHlCoin(coin: string): boolean {
  return COIN.test(coin) && (HL_DEXES as readonly string[]).includes(splitHlCoin(coin).dex);
}

const CATEGORY: Partial<Record<string, MarketCategory>> = {
  crypto: 'crypto',
  stock: 'stocks',
  stocks: 'stocks',
  preipo: 'stocks',
  indices: 'indices',
  commodities: 'commodities',
};

/** Un marché tiers que l'API ne classe pas va dans « other » : jamais de catégorie devinée. */
export function toListing(
  ctx: HlMarketContext,
  categories: ReadonlyMap<string, string>,
): MarketListing {
  const { dex, label } = splitHlCoin(ctx.coin);
  const known = ctx.prevDayPx > 0;
  return {
    coin: ctx.coin,
    label,
    dex: dex || null,
    category: CATEGORY[categories.get(ctx.coin) ?? (dex ? '' : 'crypto')] ?? 'other',
    maxLeverage: ctx.maxLeverage,
    markPx: ctx.markPx,
    delta24h: known ? ctx.markPx - ctx.prevDayPx : null,
    change24h: known ? ctx.markPx / ctx.prevDayPx - 1 : null,
    funding8h: ctx.funding * (8 / HL_FUNDING_INTERVAL_HOURS),
    volume24h: ctx.dayNtlVlm,
    openInterest: ctx.openInterest * ctx.markPx,
  };
}

export interface HlMarketList {
  markets: MarketListing[];
  /** Opérateurs sans réponse : leurs marchés manquent à la liste. */
  failed: string[];
}

/** Tous les marchés, une lecture par opérateur. Échoue seulement si Hyperliquid même est muet. */
export async function fetchMarketList(opts: HlOpts = {}): Promise<HlMarketList> {
  const [categories, books] = await Promise.all([
    // Sans catégories, les marchés restent listés et cherchables.
    fetchPerpCategories(opts).catch(() => new Map<string, string>()),
    Promise.all(
      HL_DEXES.map((dex) =>
        fetchAssetContexts({ ...opts, dex }).catch((err: unknown) => {
          if (dex === '') throw err;
          return null;
        }),
      ),
    ),
  ]);
  return {
    markets: books.flatMap((b) => (b ? [...b.values()].map((c) => toListing(c, categories)) : [])),
    failed: HL_DEXES.filter((_, i) => books[i] === null),
  };
}
