import { z } from 'zod';

/** Nombre transmis en chaîne par l'API, converti et vérifié. */
const num = z
  .string()
  .regex(/^-?\d+(\.\d+)?(e-?\d+)?$/i, 'nombre attendu')
  .transform(Number)
  .pipe(z.number().refine(Number.isFinite, 'nombre fini attendu'));

export const hlCandleSchema = z.object({
  t: z.number().int(),
  T: z.number().int(),
  s: z.string(),
  i: z.string(),
  o: num,
  c: num,
  h: num,
  l: num,
  v: num,
  n: z.number().int().optional(),
});
export type HlCandle = z.infer<typeof hlCandleSchema>;

export const hlCandlesSchema = z.array(hlCandleSchema);

export const hlAssetCtxSchema = z.object({
  funding: num,
  openInterest: num,
  prevDayPx: num,
  dayNtlVlm: num,
  premium: num.nullable(),
  oraclePx: num,
  markPx: num,
  midPx: num.nullable(),
});
export type HlAssetCtx = z.infer<typeof hlAssetCtxSchema>;

export const hlMetaAndAssetCtxsSchema = z.tuple([
  z.object({
    universe: z.array(
      z.object({
        name: z.string(),
        szDecimals: z.number().int(),
        maxLeverage: z.number(),
        isDelisted: z.boolean().optional(),
      }),
    ),
  }),
  z.array(hlAssetCtxSchema),
]);

export const hlSpotMetaAndAssetCtxsSchema = z.tuple([
  z.unknown(),
  z.array(z.object({ coin: z.string(), markPx: num, prevDayPx: num, dayNtlVlm: num })),
]);

export const hlPerpCategoriesSchema = z.array(z.tuple([z.string(), z.string()]));

export const hlFundingHistorySchema = z.array(
  z.object({
    coin: z.string(),
    fundingRate: num,
    premium: num,
    time: z.number().int(),
  }),
);

export const hlWsMessageSchema = z.discriminatedUnion('channel', [
  z.object({ channel: z.literal('candle'), data: hlCandleSchema }),
  z.object({
    channel: z.literal('activeAssetCtx'),
    data: z.object({ coin: z.string(), ctx: hlAssetCtxSchema }),
  }),
  z.object({ channel: z.literal('subscriptionResponse'), data: z.unknown() }),
  z.object({ channel: z.literal('pong') }),
  z.object({ channel: z.literal('error'), data: z.unknown() }),
]);
export type HlWsMessage = z.infer<typeof hlWsMessageSchema>;
