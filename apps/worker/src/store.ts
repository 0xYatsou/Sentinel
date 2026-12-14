import {
  alertRecordSchema,
  alertRulesSchema,
  ruleStatusSchema,
  type AlertStatus,
} from '@sentinel/adapters/alerts';
import { sharedSettingsSchema, type SyncRequest, type SyncResponse } from '@sentinel/adapters/sync';
import type { AlertRecord } from '@sentinel/core';

const MAX_HISTORY = 200;

const bumpAlerts = (db: D1Database) =>
  db.prepare(
    `INSERT INTO documents (key, value, revision) VALUES ('alerts', '', 1)
     ON CONFLICT (key) DO UPDATE SET revision = revision + 1`,
  );

/** Écritures d'alertes : la même clé n'est jamais enregistrée deux fois, deux cents sont gardées. */
export function insertAlerts(
  db: D1Database,
  alerts: readonly AlertRecord[],
): D1PreparedStatement[] {
  if (alerts.length === 0) return [];
  const insert = db.prepare(
    'INSERT INTO alerts (id, at, record, read) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
  );
  return [
    ...alerts.map((a) =>
      // Son et notification dépendent de l'appareil : ils ne sont pas partagés.
      insert.bind(
        a.id,
        a.at,
        JSON.stringify({ ...a, read: false, sound: null, system: null }),
        a.read ? 1 : 0,
      ),
    ),
    db
      .prepare(
        'DELETE FROM alerts WHERE id NOT IN (SELECT id FROM alerts ORDER BY at DESC, id LIMIT ?)',
      )
      .bind(MAX_HISTORY),
    bumpAlerts(db),
  ];
}

/** Enregistre un document si l'appareil partait bien de la dernière version ; sinon rien. */
function saveDocument(db: D1Database, key: 'rules' | 'settings', value: unknown, base: number) {
  const text = JSON.stringify(value);
  return base === 0
    ? db
        .prepare(
          'INSERT INTO documents (key, value, revision) VALUES (?, ?, 1) ON CONFLICT (key) DO NOTHING',
        )
        .bind(key, text)
    : db
        .prepare(
          'UPDATE documents SET value = ?, revision = revision + 1 WHERE key = ? AND revision = ?',
        )
        .bind(text, key, base);
}

const parse = (text: unknown): unknown => {
  try {
    return JSON.parse(String(text));
  } catch {
    return null;
  }
};

/** Applique ce qui a changé sur l'appareil, puis rend ce qu'il ne connaît pas encore. */
export async function synchronise(db: D1Database, request: SyncRequest): Promise<SyncResponse> {
  const { known, rules, settings, alerts, readUntil, clearUntil } = request;
  const writes: D1PreparedStatement[] = [];
  if (rules) writes.push(saveDocument(db, 'rules', rules, known.rules));
  if (settings) writes.push(saveDocument(db, 'settings', settings, known.settings));
  writes.push(...insertAlerts(db, alerts));
  if (readUntil !== null || clearUntil !== null) {
    writes.push(
      db.prepare('UPDATE alerts SET read = 1 WHERE read = 0 AND at <= ?').bind(readUntil ?? 0),
      db.prepare('DELETE FROM alerts WHERE at <= ?').bind(clearUntil ?? 0),
      bumpAlerts(db),
    );
  }
  const done = writes.length > 0 ? await db.batch(writes) : [];
  const accepted = {
    rules: rules !== undefined && done[0]?.meta.changes === 1,
    settings: settings !== undefined && done[rules ? 1 : 0]?.meta.changes === 1,
  };

  const [versions, checks, watches] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT key, revision FROM documents'),
    db.prepare('SELECT rule_id, status FROM rule_checks'),
    db.prepare('SELECT checked_at, failing, gaps FROM watch WHERE id = 1'),
  ]);
  const revision = (key: string) =>
    Number(versions?.results.find((d) => d['key'] === key)?.['revision'] ?? 0);
  const response: SyncResponse = {
    revisions: {
      rules: revision('rules'),
      settings: revision('settings'),
      alerts: revision('alerts'),
    },
    watch: watchStatus(checks?.results ?? [], watches?.results[0]),
  };

  // Une version acceptée à l'instant est celle de l'appareil : inutile de la lui renvoyer.
  const { revisions } = response;
  const wanted = (key: 'rules' | 'settings') =>
    revisions[key] > 0 && revisions[key] !== known[key] + (accepted[key] ? 1 : 0);
  const needRules = wanted('rules');
  const needSettings = wanted('settings');
  if (needRules || needSettings) {
    const { results } = await db
      .prepare("SELECT key, value FROM documents WHERE key IN ('rules', 'settings')")
      .all<{ key: string; value: string }>();
    const value = (key: string) => parse(results.find((d) => d.key === key)?.value);
    if (needRules) response.rules = alertRulesSchema.parse(value('rules'));
    if (needSettings) response.settings = sharedSettingsSchema.parse(value('settings'));
  }
  if (revisions.alerts !== known.alerts) {
    const { results } = await db
      .prepare('SELECT record, read FROM alerts ORDER BY at DESC, id LIMIT ?')
      .bind(MAX_HISTORY)
      .all<{ record: string; read: number }>();
    response.alerts = results.flatMap((r) => {
      const record = alertRecordSchema.safeParse(parse(r.record));
      return record.success ? [{ ...record.data, read: r.read === 1 }] : [];
    });
  }
  return response;
}

function watchStatus(
  checks: readonly Record<string, unknown>[],
  row: Record<string, unknown> | undefined,
): AlertStatus {
  const rules: AlertStatus['rules'] = {};
  for (const c of checks) {
    const status = ruleStatusSchema.safeParse(parse(c['status']));
    if (status.success) rules[String(c['rule_id'])] = status.data;
  }
  return {
    checkedAt: typeof row?.['checked_at'] === 'number' ? row['checked_at'] : null,
    failing: row?.['failing'] === 1,
    gaps: (parse(row?.['gaps']) ?? []) as AlertStatus['gaps'],
    rules,
  };
}
