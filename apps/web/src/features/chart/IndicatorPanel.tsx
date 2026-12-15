import { useId, useState } from 'react';
import { CHART_HISTORY_BARS } from '@sentinel/core';
import {
  DEFAULT_SETTINGS,
  FIELDS,
  indicatorLabel,
  settingsWarning,
  validNumber,
  type Field,
  type SectionId,
} from './indicatorSettings.ts';
import type { IndicatorSet, IndicatorsApi } from './useIndicators.ts';

const SECTIONS: readonly SectionId[] = [
  'ema50',
  'ema200',
  'rsi',
  'stochRsi',
  'signalPro',
  'fiveMin',
  'btc5m',
];
const INPUT =
  'min-h-9 w-20 rounded-md border border-line bg-bg px-2 text-sm text-text tabular [color-scheme:dark] aria-invalid:border-down';

type NumberField = Extract<Field, { kind: 'number' }>;

/** Saisie d'un nombre : n'enregistre qu'une valeur dans les bornes, l'affiche sinon en erreur. */
function NumberInput({
  name,
  field,
  value,
  onCommit,
}: {
  name: string;
  field: NumberField;
  value: number;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();
  const text = draft ?? String(value).replace('.', ',');
  const parsed = Number(text.replace(',', '.'));
  const valid = text.trim() !== '' && validNumber(field, parsed);
  const range = `de ${String(field.min).replace('.', ',')} à ${String(field.max).replace('.', ',')}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-muted">
        {field.label}
      </label>
      <input
        id={id}
        name={name}
        type="text"
        inputMode={field.step === 1 ? 'numeric' : 'decimal'}
        value={text}
        aria-invalid={!valid}
        aria-describedby={valid ? undefined : `${id}-err`}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value.replace(',', '.'));
          if (e.target.value.trim() !== '' && validNumber(field, v)) onCommit(v);
        }}
        // Une saisie invalide abandonnée reprend la dernière valeur enregistrée.
        onBlur={() => setDraft(null)}
        className={INPUT}
      />
      {!valid && (
        <span id={`${id}-err`} className="text-down">
          {field.step === 1 ? 'Nombre entier' : 'Nombre'} {range}
        </span>
      )}
    </div>
  );
}

/** Réglage des indicateurs affichés, mémorisé dans ce navigateur. */
export function IndicatorPanel({ api, shown }: { api: IndicatorsApi; shown: IndicatorSet }) {
  const { settings, change, reset } = api;
  const sections = SECTIONS.filter((id) => shown[id]);
  return (
    <div id="indicator-settings" className="mb-2 rounded-lg border border-line p-3 text-xs">
      {sections.length === 0 ? (
        <p className="text-muted">
          Coche un indicateur dans le menu « Indicateurs » pour régler ses paramètres.
        </p>
      ) : (
        <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
          {sections.map((id) => {
            const values = settings[id] as unknown as Record<string, number | boolean>;
            const set = (key: string, v: number | boolean) =>
              change(id, { [key]: v } as Partial<(typeof settings)[typeof id]>);
            const warning = settingsWarning(id, settings);
            const changed = JSON.stringify(settings[id]) !== JSON.stringify(DEFAULT_SETTINGS[id]);
            return (
              <fieldset key={id} className="min-w-0">
                <legend className="text-sm font-semibold text-text">
                  {indicatorLabel(id, settings)}
                </legend>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-3">
                  {FIELDS[id].map((f) => {
                    const v = values[f.key];
                    if (f.kind === 'bool')
                      return (
                        <label key={f.key} className="flex min-h-9 items-center gap-2 self-end">
                          <input
                            type="checkbox"
                            checked={v === true}
                            onChange={(e) => set(f.key, e.target.checked)}
                            className="size-4 accent-mint"
                          />
                          {f.label}
                        </label>
                      );
                    if (f.kind === 'choice')
                      return (
                        <label key={f.key} className="flex flex-col gap-1">
                          <span className="text-muted">{f.label}</span>
                          <select
                            value={String(v)}
                            onChange={(e) => set(f.key, Number(e.target.value))}
                            className={`${INPUT} w-auto`}
                          >
                            {f.options.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    return (
                      <NumberInput
                        key={f.key}
                        name={`${id}.${f.key}`}
                        field={f}
                        value={typeof v === 'number' ? v : 0}
                        onCommit={(n) => set(f.key, n)}
                      />
                    );
                  })}
                </div>
                {warning && (
                  <p role="status" className="mt-2 text-warn">
                    {warning}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => reset(id)}
                  disabled={!changed}
                  className="btn mt-3 disabled:opacity-40"
                >
                  Valeurs d’origine
                </button>
              </fieldset>
            );
          })}
        </div>
      )}
      <p className="mt-3 max-w-prose leading-relaxed text-muted">
        L’EMA 9/26 reste fixe : le scanner et les alertes la suivent avec le même moteur. Une EMA
        n’apparaît qu’après 4 fois sa période, sur les {CHART_HISTORY_BARS.toLocaleString('fr-FR')}{' '}
        dernières bougies chargées. Réglages gardés dans ce navigateur.
      </p>
    </div>
  );
}
