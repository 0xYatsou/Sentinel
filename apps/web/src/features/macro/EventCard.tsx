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
  formatMonth,
  formatSigned,
} from '../market/format.ts';
import { useMacro } from './useMacro.ts';

const FILTERS = ['high', 'all'] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = { high: 'Fort impact', all: 'Tout' };

const KEY = 'sentinel.macro.v1';
/** Événements listés sous le prochain. */
const LIST_SIZE = 5;

function loadFilter(): Filter {
  try {
    return localStorage.getItem(KEY) === 'all' ? 'all' : 'high';
  } catch {
    return 'high';
  }
}

type Figures = Partial<Record<MacroKind, MacroFigures | undefined>>;

export function EventCard({ now, figures }: { now: number; figures: Figures | undefined }) {
  const { events, loading, failed } = useMacro();
  const [filter, setFilter] = useState<Filter>(loadFilter);
  const choose = (f: Filter) => {
    setFilter(f);
    try {
      localStorage.setItem(KEY, f);
    } catch {
      // Stockage indisponible : le choix vaut pour la session.
    }
  };

  const upcoming = events.filter((e) => e.time > now && (filter === 'all' || e.impact === 'high'));
  const next = upcoming[0];
  const blsExpired = now > Date.parse(BLS_SCHEDULE.validUntil);

  return (
    <Card
      title="Prochain événement"
      aside={
        <Segmented
          label="Événements affichés"
          options={FILTERS}
          value={filter}
          onChange={choose}
          format={(f) => FILTER_LABEL[f]}
        />
      }
    >
      {next ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-medium">
              <EventLink event={next} />
            </p>
            <p className="tabular shrink-0 text-lg leading-6 font-medium">
              {formatCountdown(next.time - now)}
            </p>
          </div>
          <EventMeta event={next} />
          <LastFigures kind={next.kind} figures={figures} />
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {upcoming.slice(1, 1 + LIST_SIZE).map((e) => (
              <li key={e.id} className="py-2 text-xs">
                <EventLink event={e} />
                <EventMeta event={e} />
                <LastFigures kind={e.kind} figures={figures} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Pending>
          {loading ? 'Chargement du calendrier…' : 'Aucun événement à venir connu.'}
        </Pending>
      )}
      {failed.length > 0 && (
        <p role="status" className="mt-2 text-xs text-warn">
          Calendrier en direct indisponible ({failed.join(', ')}) : des événements peuvent manquer
          ou dater de la dernière mise à jour.
        </p>
      )}
      {blsExpired && (
        <p className="mt-2 text-xs text-warn">
          Calendrier BLS (CPI, PPI, emploi) à mettre à jour : valable jusqu’au{' '}
          {BLS_SCHEDULE.validUntil}.
        </p>
      )}
      <p className="mt-3 text-[11px] text-muted">
        Calendriers officiels américains (BLS, BEA, Réserve fédérale), dans votre fuseau. Niveau
        d’impact : classement SENTINEL. Dernières valeurs : FRED. Consensus non affiché : aucune
        source officielle gratuite.
      </p>
    </Card>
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
        <span className="tabular">{formatDateTime(event.time)}</span> · {event.source}
        {event.impact === 'high' && <span className="text-warn"> · Fort impact</span>}
        {event.tentative && ' · date provisoire'}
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
