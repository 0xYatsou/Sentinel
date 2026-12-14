import { z } from 'zod';
import {
  ALERT_INTERVALS,
  ALERT_LEVELS,
  ALERT_PRIORITIES,
  ALERT_RATIO_SOURCES,
  ALERT_SOUNDS,
  NEWS_CATEGORIES,
  OI_WINDOWS,
  VENUE_IDS,
  type AlertRecord,
  type AlertRule,
  type AlertSettings,
  type RuleRuntime,
} from '@sentinel/core';

/** Alertes relues depuis le stockage de l'appareil : contenu vérifié avant tout usage. */

const side = z.enum(['above', 'below']);
const interval = z.enum(ALERT_INTERVALS);
const direction = z.enum(['any', 'bullish', 'bearish']);
const before = z.number().min(0).max(120);

const condition = z.discriminatedUnion('type', [
  z.object({ type: z.literal('price'), side, value: z.number() }),
  z.object({ type: z.literal('level'), level: z.enum(ALERT_LEVELS), side }),
  z.object({ type: z.literal('cross'), interval, direction }),
  z.object({ type: z.literal('alignment'), intervals: z.array(interval), direction }),
  z.object({ type: z.literal('volume'), interval, multiple: z.number() }),
  z.object({ type: z.literal('funding'), side, percent: z.number() }),
  z.object({
    type: z.literal('openInterest'),
    move: z.enum(['up', 'down', 'any']),
    percent: z.number(),
    hours: z.literal(OI_WINDOWS),
  }),
  z.object({
    type: z.literal('ratio'),
    source: z.enum(ALERT_RATIO_SOURCES),
    side,
    value: z.number(),
  }),
  z.object({
    type: z.literal('session'),
    venue: z.enum(VENUE_IDS),
    event: z.enum(['open', 'close']),
    before,
  }),
  z.object({ type: z.literal('macro'), impact: z.enum(['high', 'all']), before }),
  z.object({ type: z.literal('news'), category: z.enum(['institutions', ...NEWS_CATEGORIES]) }),
  z.object({ type: z.literal('briefing') }),
]);

export const alertRulesSchema: z.ZodType<AlertRule[]> = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    enabled: z.boolean(),
    priority: z.enum(ALERT_PRIORITIES),
    market: z
      .object({
        exchange: z.enum(['hyperliquid', 'binance', 'bybit', 'okx', 'bitget']),
        kind: z.enum(['perp', 'spot']),
        coin: z.string(),
        base: z.string(),
        quote: z.enum(['USD', 'USDC', 'USDT']),
      })
      .nullable(),
    combine: z.enum(['all', 'any']),
    conditions: z.array(condition),
    cooldown: z.number().min(0),
    revision: z.number(),
  }),
);

const channel = z.object({ sound: z.enum(ALERT_SOUNDS), system: z.boolean() });
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const alertSettingsSchema: z.ZodType<AlertSettings> = z.object({
  soundOn: z.boolean(),
  systemOn: z.boolean(),
  volume: z.number().min(0).max(1),
  channels: z.object({ info: channel, watch: channel, important: channel, critical: channel }),
  pausedUntil: z.number().nullable(),
  quiet: z.object({ on: z.boolean(), from: clock, to: clock, allowCritical: z.boolean() }),
});

const line = z.object({
  text: z.string(),
  url: z.string().startsWith('https://').optional(),
  lang: z.enum(['en', 'fr']).optional(),
});

export const alertRecordSchema: z.ZodType<AlertRecord> = z.object({
  id: z.string(),
  title: z.string(),
  lines: z.array(line),
  late: z.boolean(),
  ruleId: z.string(),
  rule: z.string(),
  priority: z.enum(ALERT_PRIORITIES),
  at: z.number(),
  market: z.string().nullable(),
  muted: z.enum(['pause', 'quiet']).nullable(),
  read: z.boolean(),
  sound: z.enum(['played', 'blocked']).nullable(),
  system: z.enum(['sent', 'failed']).nullable(),
});
export const alertHistorySchema: z.ZodType<AlertRecord[]> = z.array(alertRecordSchema);

export const alertRuntimeSchema: z.ZodType<Record<string, RuleRuntime>> = z.record(
  z.string(),
  z.object({
    revision: z.number(),
    units: z.record(
      z.string(),
      z.object({ met: z.boolean(), basis: z.string().optional(), at: z.number() }),
    ),
    seen: z.array(z.string()),
    firedAt: z.number().nullable(),
    held: z.number(),
  }),
);

export const ruleStatusSchema = z.object({
  revision: z.number(),
  state: z.enum(['met', 'unmet', 'blocked']),
  lines: z.array(z.object({ text: z.string(), blocked: z.boolean() })),
  held: z.number(),
});
export type RuleStatus = z.infer<typeof ruleStatusSchema>;

/** Dernier contrôle et interruptions, lus par tous les onglets ouverts. */
export const alertStatusSchema = z.object({
  /** Dernier contrôle réussi. */
  checkedAt: z.number().nullable(),
  /** Le dernier contrôle n'a reçu aucune réponse des sources. */
  failing: z.boolean(),
  gaps: z.array(z.object({ from: z.number(), to: z.number() })),
  rules: z.record(z.string(), ruleStatusSchema),
});
export type AlertStatus = z.infer<typeof alertStatusSchema>;

/** Relevés d'Open Interest de cette application, pour les plateformes sans historique public. */
export const oiSamplesSchema = z.record(
  z.string(),
  z.array(z.object({ time: z.number(), openInterest: z.number() })),
);
