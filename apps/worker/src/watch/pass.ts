import { alertRulesSchema, alertStatusSchema, type RuleStatus } from '@sentinel/adapters/alerts';
import { sharedSettingsSchema, watchUsageSchema } from '@sentinel/adapters/sync';
import {
  ALERT_LATE_MS,
  alertNeeds,
  checkRule,
  completeAlert,
  needId,
  serverWatchProblem,
  type AlertRecord,
  type AlertRule,
  type RuleRuntime,
} from '@sentinel/core';
import { insertAlerts } from '../store.ts';
import { ServerFeeds, type StoredFeed } from './feeds.ts';

const MINUTE = 60_000;
/** Deux passages ne se chevauchent pas, même si la tâche est déclenchée deux fois. */
const LEASE_MS = 45_000;
const GAP_MS = 5 * MINUTE;
const MAX_GAPS = 5;
const FALLBACK = {
  pausedUntil: null,
  quiet: { on: false, from: '22:00', to: '07:00', allowCritical: true },
  timeZone: 'UTC',
};

interface CheckRow {
  rule_id: string;
  runtime: string;
  checked_at: number;
  next_at: number;
}
interface WatchRow {
  checked_at: number | null;
  gaps: string;
  usage: string;
}
const gapsSchema = alertStatusSchema.shape.gaps.catch([]);
const usageSchema = watchUsageSchema.nullable().catch(null);

const json = (text: string | null | undefined): unknown => {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
};

/** Une règle fondée sur des bougies clôturées n'a rien de neuf à dire entre deux clôtures. */
const onCloseOnly = (rule: AlertRule) =>
  rule.conditions.every((c) => ['cross', 'alignment', 'volume'].includes(c.type));

export interface PassReport {
  checked: number;
  waiting: number;
  alerts: number;
  requests: number;
  failed: number;
  rowsRead: number;
  rowsWritten: number;
}

/**
 * Un passage de surveillance : relève les données échues, contrôle les règles dues et enregistre
 * les alertes. Tout est écrit en une fois : un arrêt en cours de route ne laisse rien à moitié.
 */
export async function runPass(db: D1Database, now: number): Promise<PassReport | null> {
  const cost = { rowsRead: 0, rowsWritten: 0 };
  const count = <T>(results: D1Result<T>[]) => {
    for (const { meta } of results) {
      cost.rowsRead += meta.rows_read;
      cost.rowsWritten += meta.rows_written;
    }
    return results;
  };

  const [claim] = count([
    await db
      .prepare('UPDATE watch SET started_at = ?1 WHERE id = 1 AND started_at <= ?2')
      .bind(now, now - LEASE_MS)
      .run(),
  ]);
  if (claim?.meta.changes !== 1) return null;

  const [documents, checks, watches] = count(
    await db.batch<Record<string, unknown>>([
      db.prepare("SELECT key, value FROM documents WHERE key IN ('rules', 'settings')"),
      db.prepare('SELECT rule_id, runtime, checked_at, next_at FROM rule_checks'),
      db.prepare('SELECT checked_at, gaps, usage FROM watch WHERE id = 1'),
    ]),
  );
  const text = (key: string) =>
    documents?.results.find((d) => d['key'] === key)?.['value'] as string | undefined;
  const rules = alertRulesSchema
    .catch([])
    .parse(json(text('rules')))
    .filter((r) => r.enabled && serverWatchProblem(r) === null);
  const settings = sharedSettingsSchema.safeParse(json(text('settings'))).data ?? FALLBACK;
  const memory = new Map(
    ((checks?.results ?? []) as unknown as CheckRow[]).map((c) => [c.rule_id, c]),
  );
  const watch = watches?.results[0] as unknown as WatchRow | undefined;

  const last = watch?.checked_at ?? null;
  const gaps = gapsSchema.parse(json(watch?.gaps));
  if (last !== null && now - last > GAP_MS) gaps.unshift({ from: last, to: now });

  const known = rules.map((rule) => {
    const row = memory.get(rule.id);
    const runtime = json(row?.runtime) as RuleRuntime | null;
    // Règle modifiée : sa mémoire et son échéance ne valent plus.
    const valid = runtime?.revision === rule.revision;
    return {
      rule,
      runtime: valid ? runtime : undefined,
      checkedAt: valid && row ? row.checked_at : null,
      next: valid && row ? row.next_at : 0,
      needs: alertNeeds([rule]),
    };
  });
  const due = known.filter((k) => k.next <= now).sort((a, b) => a.next - b.next);

  const ids = [...new Set(due.flatMap((d) => d.needs.map(needId)))];
  const [rows] = count([
    await db
      .prepare(
        'SELECT id, value, at, next_at, error FROM feeds WHERE id IN (SELECT value FROM json_each(?))',
      )
      .bind(JSON.stringify(ids))
      .all<StoredFeed>(),
  ]);
  const feeds = new ServerFeeds(rows?.results ?? [], now);
  const ready = await feeds.refresh(due);

  const alerts: AlertRecord[] = [];
  const writes: D1PreparedStatement[] = [];
  const saveCheck = db.prepare(
    `INSERT INTO rule_checks (rule_id, runtime, status, checked_at, next_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (rule_id) DO UPDATE SET runtime = ?2, status = ?3, checked_at = ?4, next_at = ?5`,
  );
  for (const { rule, runtime, checkedAt, needs } of ready) {
    const interrupted =
      checkedAt !== null && gaps.some((g) => g.to > checkedAt && g.to - g.from > ALERT_LATE_MS);
    const result = checkRule(rule, feeds, runtime, now, settings.timeZone, interrupted);
    if (result.alert) {
      const price = rule.market ? await feeds.lastPrice(rule.market) : null;
      alerts.push(completeAlert(rule, result.alert, price, settings, now));
    }
    const status: RuleStatus = {
      revision: rule.revision,
      state: result.state,
      lines: result.results.map((r) => ({
        text: r.lines[0]?.text ?? '',
        blocked: r.state === 'blocked',
      })),
      held: result.runtime.held,
    };
    const next = onCloseOnly(rule) ? Math.min(...needs.map((n) => feeds.nextAt(needId(n)))) : now;
    writes.push(
      saveCheck.bind(rule.id, JSON.stringify(result.runtime), JSON.stringify(status), now, next),
    );
  }

  const saveFeed = db.prepare(
    `INSERT INTO feeds (id, value, at, next_at, error) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (id) DO UPDATE SET value = ?2, at = ?3, next_at = ?4, error = ?5`,
  );
  for (const f of feeds.changes())
    writes.push(saveFeed.bind(f.id, f.value, f.at, f.next_at, f.error));
  const orphans = [...memory.keys()].filter((id) => !rules.some((r) => r.id === id));
  if (orphans.length > 0) {
    writes.push(
      db
        .prepare('DELETE FROM rule_checks WHERE rule_id IN (SELECT value FROM json_each(?))')
        .bind(JSON.stringify(orphans)),
      // Relevés de marchés que plus aucune règle ne suit.
      db
        .prepare('DELETE FROM feeds WHERE id NOT IN (SELECT value FROM json_each(?))')
        .bind(JSON.stringify(alertNeeds(rules).map(needId))),
    );
  }
  writes.push(...insertAlerts(db, alerts));

  // Aucune source n'a répondu : le passage ne compte pas comme un contrôle réussi.
  const failing = feeds.asked > 0 && feeds.failed >= feeds.asked;
  const report = {
    checked: ready.length,
    waiting: due.length - ready.length,
    alerts: alerts.length,
    requests: feeds.requests,
    failed: feeds.failed,
  };
  if (writes.length > 0) count(await db.batch(writes));
  const day = new Date(now).toISOString().slice(0, 10);
  const before = usageSchema.parse(json(watch?.usage));
  const base =
    before?.day === day ? before : { day, passes: 0, requests: 0, rowsRead: 0, rowsWritten: 0 };
  await db
    .prepare('UPDATE watch SET checked_at = ?1, failing = ?2, gaps = ?3, usage = ?4 WHERE id = 1')
    .bind(
      failing ? last : now,
      failing ? 1 : 0,
      JSON.stringify((failing ? gapsSchema.parse(json(watch?.gaps)) : gaps).slice(0, MAX_GAPS)),
      JSON.stringify({
        day,
        passes: base.passes + 1,
        requests: base.requests + report.requests,
        rowsRead: base.rowsRead + cost.rowsRead + 1,
        rowsWritten: base.rowsWritten + cost.rowsWritten + 1,
      }),
    )
    .run();
  return { ...report, ...cost };
}
