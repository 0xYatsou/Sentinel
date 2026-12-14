import { useState } from 'react';
import type { AlertStatus } from '@sentinel/adapters/alerts';
import {
  MAX_RULES,
  PRIORITY_LABEL,
  alertMarketLabel,
  describeCondition,
  serverWatchProblem,
  type AlertMarket,
  type AlertRule,
} from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { formatDateTime, formatDuration, formatHour, formatTime } from '../market/format.ts';
import type { ServerState } from '@sentinel/adapters/sync';
import { sourceFor } from '../market/sources.ts';
import { marketKey, parseMarketKey, type MarketRef } from '../picker/marketRef.ts';
import { AlertHistory } from './AlertHistory.tsx';
import { AlertSettings, Channels } from './AlertSettings.tsx';
import { PRIORITY_TONE } from './conditions.ts';
import { usePersisted } from './persisted.ts';
import { RuleEditor } from './RuleEditor.tsx';
import { serverWatches } from './serverSync.ts';
import { rulesStore, serverStore, settingsStore, statusStore } from './store.ts';

const HOUR = 3_600_000;
const PAUSES = [1, 4, 24] as const;
/** Deux contrôles manqués en arrière-plan : la surveillance n'est plus assurée. */
const SILENT_MS = 150_000;

const toAlertMarket = (ref: MarketRef): AlertMarket => {
  const { base, quote } = sourceFor(ref.exchange, ref.kind).instrument(ref.coin);
  return { ...ref, base, quote };
};

/** Instant court : l'heure seule s'il est récent, avec la date sinon. */
const when = (t: number, now: number) =>
  Math.abs(now - t) < 12 * HOUR ? formatTime(t) : formatDateTime(t);

const count = (n: number) => `${n} ${n > 1 ? 'règles' : 'règle'}`;

function Watch({
  now,
  status,
  server,
  rules,
}: {
  now: number;
  status: AlertStatus;
  server: ServerState;
  rules: AlertRule[];
}) {
  const enabled = rules.filter((r) => r.enabled);
  const active = enabled.length;
  const remote = enabled.filter((r) => serverWatches(r, server, now)).length;
  const here = active - remote;
  const { checkedAt } = status;
  const failing = here > 0 && status.failing;
  const silent = here > 0 && (checkedAt === null || now - checkedAt > SILENT_MS);
  const text =
    active === 0
      ? 'Aucune règle active'
      : failing
        ? 'Sources injoignables, surveillance interrompue'
        : silent
          ? 'Contrôle en attente'
          : `Surveillance active, ${count(active)}`;
  const tone = failing ? 'bg-warn' : active === 0 || silent ? 'bg-muted' : 'bg-mint';
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-medium">
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${tone}`} />
        <span className={failing ? 'text-warn' : ''}>{text}</span>
      </p>
      {remote > 0 && server.watch.checkedAt !== null && (
        <p className="tabular mt-1 text-xs text-muted">
          Par le service, même fenêtre fermée : {count(remote)}, dernier contrôle à{' '}
          {when(server.watch.checkedAt, now)}.
        </p>
      )}
      {here > 0 && (
        <p className="tabular mt-1 text-xs text-muted">
          Dans ce navigateur, qui doit rester ouvert : {count(here)}
          {checkedAt !== null && `, dernier contrôle à ${when(checkedAt, now)}`}.
        </p>
      )}
    </div>
  );
}

function Pause({ now }: { now: number }) {
  const { pausedUntil } = usePersisted(settingsStore);
  const set = (until: number | null) => settingsStore.update((s) => ({ ...s, pausedUntil: until }));
  if (pausedUntil !== null && now < pausedUntil) {
    return (
      <button type="button" onClick={() => set(null)} className="btn text-warn">
        En pause jusqu’à {formatHour(pausedUntil)}, reprendre
      </button>
    );
  }
  return (
    <span role="group" aria-label="Mettre les alertes en pause" className="flex items-center gap-1">
      <span className="px-1 text-xs text-muted">Pause</span>
      {PAUSES.map((h) => (
        <button key={h} type="button" onClick={() => set(Date.now() + h * HOUR)} className="btn">
          {h} h
        </button>
      ))}
    </span>
  );
}

function Gaps({ label, gaps }: { label: string; gaps: AlertStatus['gaps'] }) {
  if (gaps.length === 0) return null;
  const list = gaps
    .slice(0, 3)
    .map((g) => `${formatDateTime(g.from)} pendant ${formatDuration(g.to - g.from)}`);
  return (
    <p className="tabular mt-5 text-xs text-muted">
      {label} : {list.join(' ; ')}.
    </p>
  );
}

const STATE_LABEL = { met: 'Remplie', blocked: 'Bloquée' } as const;
const STATE_TONE = { met: 'text-mint', blocked: 'text-warn' } as const;

function RuleItem({
  rule,
  check,
  remote,
  onEdit,
}: {
  rule: AlertRule;
  /** Surveillée par le service. */
  remote: boolean;
  check: AlertStatus['rules'][string] | undefined;
  onEdit: () => void;
}) {
  // Un état relevé avant la dernière modification ne décrit plus la règle.
  const current = rule.enabled && check?.revision === rule.revision ? check : undefined;
  const problem = serverWatchProblem(rule);
  const toggle = () =>
    rulesStore.update((all) =>
      all.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled, revision: Date.now() } : r)),
    );
  return (
    <li className="flex items-start gap-2.5 border-t border-line/60 py-3 first:border-t-0 first:pt-0">
      <label className="-m-2 grid size-9 shrink-0 cursor-pointer place-items-center pointer-coarse:size-11">
        <input
          type="checkbox"
          checked={rule.enabled}
          onChange={toggle}
          aria-label={`Règle active : ${rule.name}`}
          className="size-4 accent-mint"
        />
      </label>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium break-words ${rule.enabled ? '' : 'text-muted'}`}>
          {rule.name}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          <span className={PRIORITY_TONE[rule.priority]}>{PRIORITY_LABEL[rule.priority]}</span>
          {rule.market && ` · ${alertMarketLabel(rule.market)}`}
          {!rule.enabled && ' · Désactivée'}
          {rule.enabled && ` · ${remote ? 'Par le service' : 'Dans ce navigateur'}`}
          {rule.enabled && problem && ` seulement (${problem})`}
          {rule.enabled && !current && ' · Contrôle en attente'}
          {current && current.state !== 'unmet' && (
            <>
              {' · '}
              <span className={STATE_TONE[current.state]}>{STATE_LABEL[current.state]}</span>
            </>
          )}
        </p>
        <ul className="tabular mt-1.5 space-y-1 text-xs leading-relaxed">
          {rule.conditions.map((c, i) => (
            <li key={i} className="break-words">
              {i > 0 && (
                <span className="text-muted">{rule.combine === 'all' ? 'ET ' : 'OU '}</span>
              )}
              {describeCondition(c, rule.market?.quote ?? '')}
              {current?.lines[i] && (
                <span className={current.lines[i].blocked ? 'text-warn' : 'text-muted'}>
                  {' · '}
                  {current.lines[i].text}
                </span>
              )}
            </li>
          ))}
        </ul>
        {current && current.held > 0 && (
          <p className="mt-1 text-xs text-muted">
            Répétitions retenues depuis la dernière alerte : {current.held}
          </p>
        )}
      </div>
      <button type="button" onClick={onEdit} className="btn shrink-0">
        Modifier<span className="sr-only"> la règle {rule.name}</span>
      </button>
    </li>
  );
}

/** Centre d'alertes : surveillance, règles et historique. */
export function AlertsCard({
  now,
  current,
  favorites,
}: {
  now: number;
  current: MarketRef;
  favorites: readonly string[];
}) {
  const rules = usePersisted(rulesStore);
  const status = usePersisted(statusStore);
  const server = usePersisted(serverStore);
  const [settings, setSettings] = useState(false);
  /** Règle ouverte, « new » pour une création. */
  const [editing, setEditing] = useState<string | null>(null);
  const edited = rules.find((r) => r.id === editing) ?? null;
  const refs = [current, ...favorites.flatMap((k) => parseMarketKey(k) ?? [])];
  const markets = [...new Map(refs.map((r) => [marketKey(r), r])).values()].map(toAlertMarket);

  return (
    <Card
      title="Alertes"
      note={
        <p>
          Les règles Hyperliquid, Bourses et annonces macro sont contrôlées par le service SENTINEL,
          une fois par minute, tant qu’il fonctionne. Les autres le sont par ce navigateur, toutes
          les 30 secondes environ, une minute si la fenêtre est masquée ; il reprend toutes les
          règles si le service ne répond plus. Un franchissement plus bref peut être manqué. Règles,
          réglages et historique sont partagés par le service ; le son et les notifications
          s’activent sur chaque appareil. Croisements et volumes sur bougies clôturées, avec le même
          moteur que le graphique. Prix : dernier échange de la plateforme, jamais le prix mark. Une
          condition dont la donnée manque ou date est bloquée. Open Interest de Binance, Bybit et
          OKX : relevés horaires publiés ; Hyperliquid et Bitget : relevés faits par SENTINEL
          pendant la surveillance. Telegram n’est pas encore branché.
        </p>
      }
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <Watch now={now} status={status} server={server} rules={rules} />
        <div className="flex flex-wrap items-center gap-1.5">
          <Channels />
          <Pause now={now} />
          <button
            type="button"
            aria-expanded={settings}
            onClick={() => setSettings((v) => !v)}
            className={`btn ${settings ? 'bg-raised text-text' : ''}`}
          >
            Réglages
          </button>
        </div>
      </div>
      {settings && <AlertSettings />}

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <section aria-label="Règles d’alerte" className="min-w-0">
          {editing === 'new' || edited ? (
            <RuleEditor
              key={editing}
              rule={edited}
              markets={markets}
              onCancel={() => setEditing(null)}
              onSave={(next) => {
                rulesStore.update((all) =>
                  all.some((r) => r.id === next.id)
                    ? all.map((r) => (r.id === next.id ? next : r))
                    : [next, ...all],
                );
                setEditing(null);
              }}
              onDelete={() => {
                rulesStore.update((all) => all.filter((r) => r.id !== editing));
                setEditing(null);
              }}
            />
          ) : (
            <>
              <div className="mb-3 flex min-h-9 items-center justify-between gap-2">
                <h3 className="text-base font-semibold">Règles</h3>
                {rules.length < MAX_RULES ? (
                  <button type="button" onClick={() => setEditing('new')} className="btn text-mint">
                    Nouvelle règle
                  </button>
                ) : (
                  <span className="text-xs text-muted">{MAX_RULES} règles au plus</span>
                )}
              </div>
              {rules.length === 0 && <Pending>Aucune règle. Créez-en une pour commencer.</Pending>}
              <ul>
                {rules.map((r) => {
                  const remote = serverWatches(r, server, now);
                  return (
                    <RuleItem
                      key={r.id}
                      rule={r}
                      check={(remote ? server.watch : status).rules[r.id]}
                      remote={remote}
                      onEdit={() => setEditing(r.id)}
                    />
                  );
                })}
              </ul>
            </>
          )}
        </section>
        <AlertHistory />
      </div>
      <Gaps label="Dernières interruptions du service" gaps={server.watch.gaps} />
      <Gaps label="Dernières interruptions de ce navigateur" gaps={status.gaps} />
    </Card>
  );
}
