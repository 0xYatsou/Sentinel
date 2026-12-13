import { z } from 'zod';

const num = z
  .string()
  .regex(/^-?\d+(\.\d+)?(e-?\d+)?$/i, 'nombre attendu')
  .transform(Number)
  .pipe(z.number().refine(Number.isFinite, 'nombre fini attendu'));

/** [openTime, open, high, low, close, volume, closeTime, quoteVolume, trades, …] */
export const bnKlineSchema = z
  .tuple([z.number().int(), num, num, num, num, num, z.number().int()])
  .rest(z.unknown());
export const bnKlinesSchema = z.array(bnKlineSchema);

export const bnExchangeInfoSchema = z.object({
  symbols: z.array(
    z.object({
      symbol: z.string(),
      contractType: z.string(),
      status: z.string(),
      quoteAsset: z.string(),
      marginAsset: z.string(),
      baseAsset: z.string(),
    }),
  ),
});

export const bnPremiumIndexSchema = z.object({
  symbol: z.string(),
  markPrice: num,
  indexPrice: num,
  /** Malgré son nom, taux estimé pour le prochain paiement. */
  lastFundingRate: num,
  nextFundingTime: z.number().int(),
  time: z.number().int(),
});

export const bnOpenInterestSchema = z.object({
  symbol: z.string(),
  openInterest: num,
  time: z.number().int(),
});

export const bnTicker24hSchema = z.object({
  symbol: z.string(),
  lastPrice: num,
  openPrice: num,
  priceChangePercent: num,
  quoteVolume: num,
  openTime: z.number().int(),
  closeTime: z.number().int(),
});

export const bnFundingRateSchema = z.array(
  z.object({ symbol: z.string(), fundingTime: z.number().int(), fundingRate: num }),
);

export const bnFundingInfoSchema = z.array(
  z.object({ symbol: z.string(), fundingIntervalHours: z.number().int().positive() }),
);

export const bnRatioSchema = z.array(
  z.object({
    symbol: z.string(),
    longShortRatio: num,
    longAccount: num,
    shortAccount: num,
    timestamp: z.number().int(),
  }),
);

export const bnWsMessageSchema = z.object({
  stream: z.string(),
  data: z.discriminatedUnion('e', [
    z.object({
      e: z.literal('kline'),
      s: z.string(),
      k: z.object({
        t: z.number().int(),
        T: z.number().int(),
        s: z.string(),
        i: z.string(),
        o: num,
        c: num,
        h: num,
        l: num,
        v: num,
        x: z.boolean(),
      }),
    }),
    z.object({
      e: z.literal('markPriceUpdate'),
      s: z.string(),
      p: num,
      i: num,
      r: num,
      T: z.number().int(),
    }),
  ]),
});
