import type { Candle } from './market.ts';

/** Open Interest à un instant, en actif de base. */
export interface OpenInterestSample {
  time: number;
  openInterest: number;
}

export interface PriceOiPoint extends OpenInterestSample {
  price: number;
  /** Variations depuis le premier relevé commun : seule unité comparable entre les deux. */
  priceChange: number;
  oiChange: number;
}

/**
 * Associe chaque relevé d'Open Interest au prix de la même plateforme au même instant : la clôture
 * de la bougie qui se termine exactement à cette heure. Un relevé sans bougie est écarté.
 */
export function syncPriceOi(
  samples: readonly OpenInterestSample[],
  candles: readonly Candle[],
): PriceOiPoint[] {
  const closes = new Map(candles.map((c) => [c.closeTime + 1, c.close]));
  const paired = [...new Map(samples.map((s) => [s.time, s])).values()]
    .sort((a, b) => a.time - b.time)
    .flatMap((s) => {
      const price = closes.get(s.time);
      return price === undefined || price <= 0 || s.openInterest <= 0 ? [] : [{ ...s, price }];
    });
  const base = paired[0];
  if (!base) return [];
  return paired.map((p) => ({
    ...p,
    priceChange: p.price / base.price - 1,
    oiChange: p.openInterest / base.openInterest - 1,
  }));
}
