import { useState } from 'react';
import {
  BLS_SCHEDULE,
  MACRO_LABEL,
  type MacroEvent,
  type MacroFigures,
  type MacroKind,
} from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import {
  formatAmount,
  formatCountdown,
  formatDateTime,
  formatDay,
  formatHour,
  formatMonth,
  formatShortDay,
  formatSigned,
} from '../market/format.ts';
import type { MacroState } from './useMacro.ts';

const FILTERS = ['high', 'all'] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = { high: 'Fort impact', all: 'Tout' };

const KEY = 'sentinel.macro.v1';
/** Événements rappelés sous le prochain, puis listés dans le calendrier. */
const AFTER = 6;
const LIST_SIZE = 12;

function loadFilter(): Filter {
  try {
    return localStorage.getItem(KEY) === 'all' ? 'all' : 'high';
  } catch {
    return 'high';
  }
}

type Figures = Partial<Record<MacroKind, MacroFigures | undefined>>;

interface MacroCardProps {
  now: number;
  macro: MacroState;
  figures: Figures | undefined;
}

/** Le prochain rendez-vous à fort impact, et les suivants. */
export function EventCard({ now, macro, figures }: MacroCardProps) {
  const upcoming = macro.events.filter((e) => e.time > now && e.impact === 'high');
  const next = upcoming[0];
  return (
    <Card title="Prochain événement">
      {next ? (
        <>
          <p className="figure text-2xl leading-8">{formatCountdown(next.time - now)}</p>
          <p className="mt-1 text-sm font-semibold">
            <EventLink event={next} />
          </p>
          <EventMeta event={next} />
          <LastFigures kind={next.kind} figures={figures} />
          <ul className="mt-3 space-y-1.5 border-t border-line/60 pt-3 text-sm">
            {upcoming.slice(1, 1 + AFTER).map((e) => (
              <li key={e.id} className="grid grid-cols-[3.75rem_1fr_auto] gap-x-2">
                <span className="tabular text-muted">{formatShortDay(e.time)}</span>
                <span>{MACRO_LABEL[e.kind]}</span>
                <span className="tabular text-muted">{formatHour(e.time)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Pending>
          {macro.loading ? 'Chargement du calendrier…' : 'Aucun événement à venir connu.'}
        </Pending>
      )}
      <CalendarWarnings now={now} macro={macro} />
    </Card>
  );
}

/** Le calendrier complet, avec la dernière valeur publiée de chaque statistique. */
export function CalendarCard({ now, macro, figures }: MacroCardProps) {
  const [filter, setFilter] = useState<Filter>(loadFilter);
  const choose = (f: Filter) => {
    setFilter(f);
    try {
      localStorage.setItem(KEY, f);
    } catch {
      // Stockage indisponible : le choix vaut pour la session.
    }
  };
  const upcoming = macro.events.filter(
    (e) => e.time > now && (filter === 'all' || e.impact === 'high'),
  );
  return (
    <Card
      title="Calendrier"
      aside={
        <Segmented
          label="Événements affichés"
          options={FILTERS}
          value={filter}
          onChange={choose}
          format={(f) => FILTER_LABEL[f]}
        />
      }
      note={
        <p>
          Calendriers officiels américains (BLS, BEA, Réserve fédérale), à votre heure. Niveau
          d’impact : classement SENTINEL. Dernières valeurs : FRED. Consensus non affiché : aucune
          source officielle gratuite.
        </p>
      }
    >
      {upcoming.length > 0 ? (
        <ul className="divide-y divide-line/60">
          {upcoming.slice(0, LIST_SIZE).map((e) => (
            <li
              key={e.id}
              className="grid gap-x-6 py-2.5 text-sm first:pt-0 md:grid-cols-[1fr_1fr_8rem]"
            >
              <div>
                <EventLink event={e} />
                <EventMeta event={e} />
              </div>
              <LastFigures kind={e.kind} figures={figures} />
              <p className="tabular text-xs text-muted md:col-start-3 md:text-right md:text-sm">
                <span className="md:hidden">dans </span>
                {formatCountdown(e.time - now)}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <Pending>
          {macro.loading ? 'Chargement du calendrier…' : 'Aucun événement à venir connu.'}
        </Pending>
      )}
      <CalendarWarnings now={now} macro={macro} />
    </Card>
  );
}

function CalendarWarnings({ now, macro }: { now: number; macro: MacroState }) {
  return (
    <>
      {macro.failed.length > 0 && (
        <p role="status" className="mt-2 text-xs text-warn">
          Calendrier en direct indisponible ({macro.failed.join(', ')}) : des événements peuvent
          manquer ou dater de la dernière mise à jour.
        </p>
      )}
      {now > Date.parse(BLS_SCHEDULE.validUntil) && (
        <p className="mt-2 text-xs text-warn">
          Calendrier BLS (CPI, PPI, emploi) à mettre à jour : valable jusqu’au{' '}
          {BLS_SCHEDULE.validUntil}.
        </p>
      )}
    </>
  );
}

function EventLink({ event }: { event: MacroEvent }) {
  return (
    <a
      href={event.url}
      target="_blank"
      rel="noopener noreferrer"
      className="underline decoration-line underline-offset-4 hover:decoration-mint"
    >
      {MACRO_LABEL[event.kind]}
    </a>
  );
}

function EventMeta({ event }: { event: MacroEvent }) {
  return (
    <div className="mt-0.5 text-xs text-muted">
      <p>
        <span className="tabular">{formatDateTime(event.time)}</span>, {event.source}
        {event.impact === 'high' && <span className="text-warn"> (fort impact)</span>}
        {event.tentative && ', date provisoire'}
      </p>
      {event.detail && (
        // Intitulé original de la source, en anglais sauf pour le calendrier intégré du BLS.
        <p lang={event.source === 'BLS' ? undefined : 'en'} className="break-words">
          {event.detail}
        </p>
      )}
    </div>
  );
}

/** Dernière valeur publiée avant l'événement : jamais une prévision. */
function LastFigures({ kind, figures }: { kind: MacroKind; figures: Figures | undefined }) {
  const last = figures?.[kind];
  if (!last) return null;
  const period =
    kind === 'fomc'
      ? formatDay(last.period)
      : kind === 'gdp'
        ? `T${Math.floor((Number(last.period.slice(5, 7)) - 1) / 3) + 1} ${last.period.slice(0, 4)}`
        : formatMonth(last.period);
  const text = last.stats
    .map((s) => {
      if (s.unit === 'jobs') return `${formatSigned(s.value, 0)} ${s.label}`;
      const value = s.signed ? formatSigned(s.value, 1) : formatAmount(s.value);
      return `${value} % ${s.label}`;
    })
    .join(', ');
  return (
    <p className="tabular mt-0.5 text-xs">
      <span className="text-muted">
        {kind === 'fomc' ? 'Taux directeur' : 'Précédent'} ({period}) :
      </span>{' '}
      {text}
    </p>
  );
}
