import { useState } from 'react';
import {
  ALERT_INTERVALS,
  ALERT_INTERVAL_LABEL,
  ALERT_LEVELS,
  ALERT_LEVEL_LABEL,
  ALERT_RATIO_SOURCES,
  EXCHANGE_NAMES,
  NEWS_CATEGORIES,
  VENUES,
  VENUE_IDS,
  alertNewsLabel,
  type AlertCondition,
  type AlertDirection,
  type AlertInterval,
  type AlertSide,
} from '@sentinel/core';
import { Select } from '../../ui/Select.tsx';

const SIDE_LABEL: Record<AlertSide, string> = {
  above: 'passe au-dessus',
  below: 'passe au-dessous',
};
const DIRECTION_LABEL: Record<AlertDirection, string> = {
  any: 'dans les deux sens',
  bullish: 'haussier',
  bearish: 'baissier',
};
const MOVE_LABEL = { any: 'varie de', up: 'monte de', down: 'baisse de' } as const;
const BEFORE = ['0', '5', '10', '15', '30', '60'] as const;

/** Nombre saisi à la française ; vide ou illisible, il vaut `NaN` et la règle est refusée. */
function NumberField({
  label,
  value,
  unit,
  signed = false,
  onChange,
}: {
  label: string;
  value: number;
  unit?: string;
  signed?: boolean;
  onChange: (v: number) => void;
}) {
  const [text, setText] = useState(Number.isNaN(value) ? '' : String(value).replace('.', ','));
  return (
    <span className="flex items-center gap-1.5 text-sm">
      <input
        aria-label={unit ? `${label}, en ${unit}` : label}
        // Le clavier décimal de l'iPhone n'a pas de signe moins.
        inputMode={signed ? 'text' : 'decimal'}
        autoComplete="off"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const clean = e.target.value.replace(/\s/g, '').replace(',', '.');
          onChange(clean === '' ? Number.NaN : Number(clean));
        }}
        className="tabular min-h-9 w-28 rounded-lg bg-bg px-3 text-right text-sm font-medium pointer-coarse:min-h-11"
      />
      {unit && <span className="text-muted">{unit}</span>}
    </span>
  );
}

function IntervalField({
  value,
  onChange,
}: {
  value: AlertInterval;
  onChange: (v: AlertInterval) => void;
}) {
  return (
    <Select
      label="Unité de temps"
      options={ALERT_INTERVALS}
      value={value}
      onChange={onChange}
      format={(i) => `en ${ALERT_INTERVAL_LABEL[i]}`}
    />
  );
}

function SideField({ value, onChange }: { value: AlertSide; onChange: (v: AlertSide) => void }) {
  return (
    <Select
      label="Sens"
      options={['above', 'below'] as const}
      value={value}
      onChange={onChange}
      format={(s) => SIDE_LABEL[s]}
    />
  );
}

function DirectionField({
  value,
  onChange,
}: {
  value: AlertDirection;
  onChange: (v: AlertDirection) => void;
}) {
  return (
    <Select
      label="Sens"
      options={['any', 'bullish', 'bearish'] as const}
      value={value}
      onChange={onChange}
      format={(d) => DIRECTION_LABEL[d]}
    />
  );
}

function BeforeField({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <Select
      label="Avance"
      options={BEFORE}
      value={BEFORE.find((b) => Number(b) === value) ?? '15'}
      onChange={(v) => onChange(Number(v))}
      format={(b) => (b === '0' ? 'à l’heure dite' : `${b} min avant`)}
    />
  );
}

/** Réglages d'une condition, selon son type. */
export function ConditionFields({
  c,
  quote,
  onChange,
}: {
  c: AlertCondition;
  quote: string;
  onChange: (c: AlertCondition) => void;
}) {
  switch (c.type) {
    case 'cross':
      return (
        <>
          <IntervalField value={c.interval} onChange={(interval) => onChange({ ...c, interval })} />
          <DirectionField
            value={c.direction}
            onChange={(direction) => onChange({ ...c, direction })}
          />
        </>
      );
    case 'alignment': {
      const toggle = (i: AlertInterval) =>
        ALERT_INTERVALS.filter((x) => c.intervals.includes(x) !== (x === i));
      return (
        <>
          <span
            role="group"
            aria-label="Unités de temps à aligner"
            className="flex flex-wrap gap-1"
          >
            {ALERT_INTERVALS.map((i) => {
              const on = c.intervals.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ ...c, intervals: toggle(i) })}
                  className={`btn ${on ? 'bg-raised text-mint' : ''}`}
                >
                  {ALERT_INTERVAL_LABEL[i]}
                </button>
              );
            })}
          </span>
          <DirectionField
            value={c.direction}
            onChange={(direction) => onChange({ ...c, direction })}
          />
        </>
      );
    }
    case 'price':
      return (
        <>
          <SideField value={c.side} onChange={(side) => onChange({ ...c, side })} />
          <NumberField
            label="Prix"
            unit={quote}
            value={c.value}
            onChange={(value) => onChange({ ...c, value })}
          />
        </>
      );
    case 'level':
      return (
        <>
          <SideField value={c.side} onChange={(side) => onChange({ ...c, side })} />
          <Select
            label="Niveau"
            options={ALERT_LEVELS}
            value={c.level}
            onChange={(level) => onChange({ ...c, level })}
            format={(l) => `du ${ALERT_LEVEL_LABEL[l]}`}
          />
        </>
      );
    case 'volume':
      return (
        <>
          <IntervalField value={c.interval} onChange={(interval) => onChange({ ...c, interval })} />
          <NumberField
            label="Multiple"
            unit="fois la moyenne"
            value={c.multiple}
            onChange={(multiple) => onChange({ ...c, multiple })}
          />
        </>
      );
    case 'funding':
      return (
        <>
          <SideField value={c.side} onChange={(side) => onChange({ ...c, side })} />
          <NumberField
            label="Funding"
            unit="% sur 8 h"
            signed
            value={c.percent}
            onChange={(percent) => onChange({ ...c, percent })}
          />
        </>
      );
    case 'openInterest':
      return (
        <>
          <Select
            label="Mouvement"
            options={['any', 'up', 'down'] as const}
            value={c.move}
            onChange={(move) => onChange({ ...c, move })}
            format={(m) => MOVE_LABEL[m]}
          />
          <NumberField
            label="Variation"
            unit="%"
            value={c.percent}
            onChange={(percent) => onChange({ ...c, percent })}
          />
          <Select
            label="Durée"
            options={['1', '4', '24'] as const}
            value={c.hours === 1 ? '1' : c.hours === 4 ? '4' : '24'}
            onChange={(v) => onChange({ ...c, hours: v === '1' ? 1 : v === '4' ? 4 : 24 })}
            format={(h) => `en ${h} h`}
          />
        </>
      );
    case 'ratio':
      return (
        <>
          <Select
            label="Plateforme du ratio"
            options={ALERT_RATIO_SOURCES}
            value={c.source}
            onChange={(source) => onChange({ ...c, source })}
            format={(s) => EXCHANGE_NAMES[s]}
          />
          <SideField value={c.side} onChange={(side) => onChange({ ...c, side })} />
          <NumberField
            label="Ratio"
            value={c.value}
            onChange={(value) => onChange({ ...c, value })}
          />
        </>
      );
    case 'session':
      return (
        <>
          <Select
            label="Moment"
            options={['open', 'close'] as const}
            value={c.event}
            onChange={(event) => onChange({ ...c, event })}
            format={(e) => (e === 'open' ? 'Ouverture' : 'Clôture')}
          />
          <Select
            label="Place"
            options={VENUE_IDS}
            value={c.venue}
            onChange={(venue) => onChange({ ...c, venue })}
            format={(v) => `${VENUES[v].city} (${VENUES[v].exchange})`}
          />
          <BeforeField value={c.before} onChange={(before) => onChange({ ...c, before })} />
        </>
      );
    case 'macro':
      return (
        <>
          <Select
            label="Annonces"
            options={['high', 'all'] as const}
            value={c.impact}
            onChange={(impact) => onChange({ ...c, impact })}
            format={(i) => (i === 'high' ? 'À fort impact' : 'Toutes')}
          />
          <BeforeField value={c.before} onChange={(before) => onChange({ ...c, before })} />
        </>
      );
    case 'news':
      return (
        <Select
          label="Thème"
          options={['institutions', ...NEWS_CATEGORIES] as const}
          value={c.category}
          onChange={(category) => onChange({ ...c, category })}
          format={alertNewsLabel}
        />
      );
    case 'briefing':
      return null;
  }
}
