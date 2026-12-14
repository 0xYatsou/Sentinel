import { z } from 'zod';
import { MAX_CONDITIONS, MAX_RULES, type SharedAlertSettings } from '@sentinel/core';
import {
  alertRecordSchema,
  alertRulesSchema,
  alertSettingsSchema,
  alertStatusSchema,
} from './alerts.ts';

/**
 * Échange entre un appareil et le service, en une seule requête : ce qui a changé ici part, ce qui
 * a changé ailleurs revient. Contenu vérifié des deux côtés.
 */

const revision = z.number().int().min(0);
const instant = z.number().int().min(0).nullable();

const timeZone = z
  .string()
  .max(60)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat('fr-FR', { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }, 'fuseau inconnu');

export const sharedSettingsSchema: z.ZodType<SharedAlertSettings> = z
  .object({ timeZone, channels: z.unknown(), pausedUntil: z.unknown(), quiet: z.unknown() })
  .transform((v, ctx) => {
    const r = alertSettingsSchema.safeParse({ ...v, soundOn: false, systemOn: false, volume: 0 });
    if (!r.success) {
      ctx.addIssue({ code: 'custom', message: 'réglages invalides' });
      return z.NEVER;
    }
    const { channels, pausedUntil, quiet } = r.data;
    return { channels, pausedUntil, quiet, timeZone: v.timeZone };
  });

const boundedRules = alertRulesSchema.refine(
  (rules) =>
    rules.length <= MAX_RULES &&
    new Set(rules.map((r) => r.id)).size === rules.length &&
    rules.every(
      (r) =>
        r.id.length <= 80 &&
        r.name.length <= 200 &&
        r.conditions.length <= MAX_CONDITIONS &&
        (r.market?.coin.length ?? 0) <= 40,
    ),
  'règles hors limites',
);

export const SYNC_MAX_ALERTS = 50;

export const syncRequestSchema = z.object({
  /** Dernières versions reçues par cet appareil. */
  known: z.object({ rules: revision, settings: revision, alerts: revision }),
  /** Modifications faites à partir de la version connue. */
  rules: boundedRules.optional(),
  settings: sharedSettingsSchema.optional(),
  /** Alertes constatées par ce navigateur. */
  alerts: z.array(alertRecordSchema).max(SYNC_MAX_ALERTS),
  /** Alertes lues ou effacées jusqu'à cet instant. */
  readUntil: instant,
  clearUntil: instant,
});
export type SyncRequest = z.infer<typeof syncRequestSchema>;

export const syncResponseSchema = z.object({
  revisions: z.object({ rules: revision, settings: revision, alerts: revision }),
  /** Présents seulement si la version de l'appareil n'est pas la dernière. */
  rules: alertRulesSchema.optional(),
  settings: sharedSettingsSchema.optional(),
  alerts: z.array(alertRecordSchema).optional(),
  /** Surveillance par le serveur. */
  watch: alertStatusSchema,
});
export type SyncResponse = z.infer<typeof syncResponseSchema>;

/** Ce qu'un appareil retient du dernier échange, et ce qu'il doit encore transmettre. */
export const serverStateSchema = z.object({
  revisions: syncResponseSchema.shape.revisions,
  /** Dernières versions communes, base des fusions. */
  rules: alertRulesSchema,
  settings: sharedSettingsSchema.nullable(),
  /** Alertes d'ici pas encore transmises. */
  outbox: z.array(z.string()),
  readUntil: instant,
  clearUntil: instant,
  contactAt: instant,
  watch: alertStatusSchema,
});
export type ServerState = z.infer<typeof serverStateSchema>;

export const arrivalSchema = z.object({ id: z.string(), at: z.number() }).nullable();
export type Arrival = NonNullable<z.infer<typeof arrivalSchema>>;

/** Consommation du jour (UTC), à comparer aux quotas gratuits. */
export const watchUsageSchema = z.object({
  day: z.string(),
  passes: z.number(),
  requests: z.number(),
  rowsRead: z.number(),
  rowsWritten: z.number(),
});
