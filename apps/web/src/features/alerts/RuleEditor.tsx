import { useId, useState, type ReactNode } from 'react';
import {
  ALERT_PRIORITIES,
  MAX_CONDITIONS,
  PRIORITY_LABEL,
  alertMarketId,
  alertMarketLabel,
  describeCondition,
  needsMarket,
  ruleProblem,
  type AlertCondition,
  type AlertMarket,
  type AlertRule,
} from '@sentinel/core';
import { Select } from '../../ui/Select.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { ConditionFields } from './ConditionFields.tsx';
import { CONDITION_LABEL, CONDITION_TYPES, blankCondition } from './conditions.ts';

const COOLDOWNS = ['0', '15', '60', '240', '1440'] as const;
const COOLDOWN_LABEL: Record<(typeof COOLDOWNS)[number], string> = {
  '0': 'À chaque fois',
  '15': 'Toutes les 15 min au plus',
  '60': 'Toutes les heures au plus',
  '240': 'Toutes les 4 h au plus',
  '1440': 'Une fois par jour au plus',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <span className="text-sm text-muted">{label}</span>
      {children}
    </div>
  );
}

/** Les croisements en 5 min restent dans l'application, sauf choix contraire. */
const quick = (conditions: readonly AlertCondition[]) =>
  conditions.some((c) => 'interval' in c && c.interval === '5m');

interface Item {
  id: number;
  c: AlertCondition;
}
const nextId = (list: readonly Item[]) => Math.max(-1, ...list.map((x) => x.id)) + 1;

export function RuleEditor({
  rule,
  markets,
  onSave,
  onCancel,
  onDelete,
}: {
  /** Nul pour une nouvelle règle. */
  rule: AlertRule | null;
  markets: readonly AlertMarket[];
  onSave: (r: AlertRule) => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const nameId = useId();
  const [name, setName] = useState(rule?.name ?? '');
  const [market, setMarket] = useState<AlertMarket | null>(rule?.market ?? markets[0] ?? null);
  const [combine, setCombine] = useState(rule?.combine ?? 'all');
  const [list, setList] = useState<Item[]>(() =>
    (rule?.conditions ?? [blankCondition('cross', null)]).map((c, id) => ({ id, c })),
  );
  const [picked, setPicked] = useState(rule?.priority ?? null);
  const [cooldown, setCooldown] = useState(rule?.cooldown ?? 0);
  /** Le manque n'est signalé qu'après un premier essai, puis disparaît dès qu'il est corrigé. */
  const [tried, setTried] = useState(false);

  const conditions = list.map((x) => x.c);
  const priority = picked ?? (quick(conditions) ? 'info' : 'important');
  const withMarket = conditions.some((c) => needsMarket(c.type));
  const [first] = conditions;
  // Un seuil de prix encore vide ne s'affiche pas « NaN ».
  const unset = first?.type === 'price' && Number.isNaN(first.value);
  const what = !first ? '' : unset ? 'prix' : describeCondition(first, market?.quote ?? '');
  const suggested = withMarket && market ? `${market.base} : ${what}` : what;
  const choices =
    market && !markets.some((m) => alertMarketId(m) === alertMarketId(market))
      ? [market, ...markets]
      : markets;

  const draft = {
    id: rule?.id ?? '',
    name: (name.trim() || suggested).slice(0, 80),
    enabled: rule?.enabled ?? true,
    priority,
    market: withMarket ? market : null,
    combine,
    conditions,
    cooldown,
    revision: 0,
  } satisfies AlertRule;
  const problem = ruleProblem(draft);
  const save = () => {
    setTried(true);
    if (!problem) onSave({ ...draft, id: rule?.id ?? crypto.randomUUID(), revision: Date.now() });
  };

  return (
    <form
      aria-label={rule ? `Modifier la règle ${rule.name}` : 'Nouvelle règle'}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-4"
    >
      <h3 className="flex min-h-9 items-center text-base font-semibold">
        {rule ? 'Modifier la règle' : 'Nouvelle règle'}
      </h3>

      {withMarket && market && (
        <div>
          <Row label="Marché">
            <Select
              label="Marché surveillé"
              options={choices.map(alertMarketId)}
              value={alertMarketId(market)}
              onChange={(id) => setMarket(choices.find((m) => alertMarketId(m) === id) ?? market)}
              format={(id) => {
                const m = choices.find((x) => alertMarketId(x) === id);
                return m ? `${alertMarketLabel(m)} (${m.quote})` : id;
              }}
            />
          </Row>
          <p className="mt-1 text-xs text-muted">
            Marché du graphique et favoris. Pour un autre marché, ouvrez-le d’abord dans le
            graphique.
          </p>
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm text-muted">Conditions</legend>
        {list.map(({ id, c }, i) => (
          <div key={id} className="rounded-lg border border-line p-2.5">
            <div className="flex items-center justify-between gap-2">
              <Select
                label={`Condition ${i + 1}`}
                options={CONDITION_TYPES}
                value={c.type}
                onChange={(type) =>
                  // Nouvel identifiant : les champs de l'ancienne condition sont oubliés.
                  setList((l) =>
                    l.map((x) =>
                      x.id === id ? { id: nextId(l), c: blankCondition(type, market) } : x,
                    ),
                  )
                }
                format={(t) => CONDITION_LABEL[t]}
              />
              {list.length > 1 && (
                <button
                  type="button"
                  onClick={() => setList((l) => l.filter((x) => x.id !== id))}
                  className="btn"
                >
                  Retirer<span className="sr-only"> la condition {i + 1}</span>
                </button>
              )}
            </div>
            {c.type !== 'briefing' && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ConditionFields
                  c={c}
                  quote={market?.quote ?? ''}
                  onChange={(next) =>
                    setList((l) => l.map((x) => (x.id === id ? { ...x, c: next } : x)))
                  }
                />
              </div>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {list.length < MAX_CONDITIONS && (
            <button
              type="button"
              onClick={() =>
                setList((l) => [...l, { id: nextId(l), c: blankCondition('price', market) }])
              }
              className="btn"
            >
              Ajouter une condition
            </button>
          )}
          {list.length > 1 && (
            <Segmented
              label="Combinaison des conditions"
              options={['all', 'any'] as const}
              value={combine}
              onChange={setCombine}
              format={(v) => (v === 'all' ? 'Toutes (ET)' : 'Au moins une (OU)')}
            />
          )}
        </div>
      </fieldset>

      <Row label="Priorité">
        <Select
          label="Priorité"
          options={ALERT_PRIORITIES}
          value={priority}
          onChange={setPicked}
          format={(p) => PRIORITY_LABEL[p]}
        />
      </Row>
      <Row label="Répétition">
        <Select
          label="Répétition"
          options={COOLDOWNS}
          value={COOLDOWNS.find((v) => Number(v) === cooldown) ?? '0'}
          onChange={(v) => setCooldown(Number(v))}
          format={(v) => COOLDOWN_LABEL[v]}
        />
      </Row>
      <div>
        <label htmlFor={nameId} className="text-sm text-muted">
          Nom
        </label>
        <input
          id={nameId}
          value={name}
          maxLength={80}
          placeholder={suggested}
          onChange={(e) => setName(e.target.value)}
          className="mt-1 min-h-9 w-full rounded-lg bg-bg px-3 text-sm placeholder:text-muted pointer-coarse:min-h-11"
        />
      </div>

      {tried && problem && (
        <p role="alert" className="text-sm text-warn">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn bg-mint/15 text-mint hover:bg-mint/25 hover:text-mint">
          Enregistrer
        </button>
        <button type="button" onClick={onCancel} className="btn">
          Annuler
        </button>
        {rule && (
          <button type="button" onClick={onDelete} className="btn ml-auto hover:text-down">
            Supprimer
          </button>
        )}
      </div>
    </form>
  );
}
