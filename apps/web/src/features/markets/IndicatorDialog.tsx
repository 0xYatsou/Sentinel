import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  HISTORY_RANGES,
  changeBetween,
  hasRange,
  historyStats,
  rangeStart,
  type HistoryPoint,
  type HistoryRange,
} from '@sentinel/core';
import { Segmented } from '../../ui/Segmented.tsx';
import { formatDateTime } from '../market/format.ts';
import { HistoryChart } from './HistoryChart.tsx';
import { formatChange, indicator, type IndicatorId } from './indicators.ts';
import { useHistory } from './useHistory.ts';

export interface Selection {
  id: IndicatorId;
  /** Centre de la tuile à l'écran : point de départ de l'ouverture. */
  x: number;
  y: number;
}

/** Durée d'ouverture de la fenêtre (`.sheet` dans index.css). */
const OPENING_MS = 280;

const RANGE_LABEL: Record<HistoryRange, string> = {
  '1m': '1 mois',
  '3m': '3 mois',
  '1y': '1 an',
  all: 'Tout',
};

const dayFmt = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export const IndicatorDialog = memo(function IndicatorDialog({
  selection,
  onClose,
}: {
  selection: Selection | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Le contenu reste en place pendant l'animation de fermeture.
  const [shown, setShown] = useState<Selection | null>(selection);
  if (selection && selection !== shown) setShown(selection);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (selection && !el.open) {
      // Origine de l'agrandissement, relative à la fenêtre centrée.
      el.style.setProperty('--from-x', `calc(50% + ${selection.x - innerWidth / 2}px)`);
      el.style.setProperty('--from-y', `calc(50% + ${selection.y - innerHeight / 2}px)`);
      el.showModal();
    } else if (!selection && el.open) el.close();
  }, [selection]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="indicator-title"
      onClose={onClose}
      onClick={(e) => {
        // Le contenu couvre toute la fenêtre : un clic sur l'élément même vise l'arrière-plan.
        if (e.target === e.currentTarget) onClose();
      }}
      className="sheet mx-auto mt-auto mb-0 w-full max-w-none overscroll-contain rounded-t-2xl border border-line bg-panel p-0 text-text sm:my-auto sm:w-[min(880px,calc(100vw-48px))] sm:rounded-2xl"
    >
      {shown && <Detail key={shown.id} id={shown.id} onClose={onClose} />}
    </dialog>
  );
});

function Detail({ id, onClose }: { id: IndicatorId; onClose: () => void }) {
  const meta = useMemo(() => indicator(id), [id]);
  const { status, points, stale, retry } = useHistory(id);
  const [range, setRange] = useState<HistoryRange>('1y');
  const [hover, setHover] = useState<HistoryPoint | null>(null);
  // Créer le graphique occupe le navigateur : on attend la fin de l'ouverture, qui reste fluide.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), OPENING_MS);
    return () => clearTimeout(timer);
  }, []);

  const ranges = HISTORY_RANGES.filter((r) => hasRange(points, r));
  const active = ranges.includes(range) ? range : 'all';
  const from = rangeStart(points, active);
  const stats = useMemo(() => historyStats(points.slice(from)), [points, from]);
  const when = (p: HistoryPoint) =>
    meta.intraday ? formatDateTime(p.time) : dayFmt.format(p.time);

  const point = hover ?? stats?.last;
  const change = point && stats ? changeBetween(stats.first.value, point.value, meta.change) : null;
  const drawable = status === 'ready' && points.length > 1;

  return (
    <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="indicator-title" className="text-sm font-medium text-muted">
            {meta.title}
          </h2>
          <p className="tabular mt-1 min-h-9 text-3xl leading-9 font-medium">
            {point && meta.format(point.value)}{' '}
            {point && <span className="text-sm font-normal text-muted">{meta.unit}</span>}
          </p>
          <p className="tabular mt-1 min-h-5 text-sm text-muted">
            {point && when(point)}
            {point && stats && change !== null && point !== stats.first && (
              <>
                {', '}
                <span
                  className={change > 0 ? 'text-mint' : change < 0 ? 'text-down' : 'text-muted'}
                >
                  {formatChange(change, meta.change)}
                </span>{' '}
                depuis le {when(stats.first)}
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le graphique"
          className="-mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-line/60 hover:text-text"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-4 fill-none stroke-current"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path d="m3 3 10 10M13 3 3 13" />
          </svg>
        </button>
      </header>

      <div className="mt-4 h-[min(46dvh,380px)] min-h-52">
        {drawable && settled && (
          <HistoryChart
            points={points}
            from={from}
            intraday={meta.intraday}
            label={`Courbe : ${meta.title}. Les valeurs clés suivent le graphique.`}
            format={meta.format}
            onHover={setHover}
          />
        )}
        {!drawable && (
          <div
            role="status"
            className="grid h-full place-items-center text-center text-sm text-muted"
          >
            {status === 'loading' && 'Chargement de l’historique…'}
            {status === 'error' && (
              <div>
                <p>L’historique n’a pas pu être chargé : la source n’a pas répondu.</p>
                <button
                  type="button"
                  onClick={retry}
                  className="mt-3 min-h-11 rounded-lg border border-line px-4 text-text transition-colors hover:border-mint"
                >
                  Réessayer
                </button>
              </div>
            )}
            {status === 'ready' && (
              <p className="max-w-sm">
                Pas encore assez de relevés pour tracer une courbe. Laissez SENTINEL ouvert : un
                relevé est ajouté toutes les 15 minutes environ.
              </p>
            )}
          </div>
        )}
      </div>

      {drawable && stats && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <dl className="tabular flex flex-wrap gap-x-6 gap-y-1 text-xs">
            <Extreme name="Plus bas" value={meta.format(stats.min.value)} when={when(stats.min)} />
            <Extreme name="Plus haut" value={meta.format(stats.max.value)} when={when(stats.max)} />
          </dl>
          {ranges.length > 1 && (
            <Segmented
              label="Période affichée"
              options={ranges}
              value={active}
              onChange={setRange}
              format={(r) => RANGE_LABEL[r]}
            />
          )}
        </div>
      )}

      {stale && status === 'ready' && (
        <p role="status" className="mt-3 text-xs text-warn">
          La source ne répond pas : dernière version connue.
        </p>
      )}
      <p className="mt-4 text-xs leading-relaxed text-muted">
        {meta.note}{' '}
        <a
          href={meta.source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-text"
        >
          Source : {meta.source.name}
        </a>
      </p>
    </div>
  );
}

function Extreme({ name, value, when }: { name: string; value: string; when: string }) {
  return (
    <div>
      <dt className="text-muted">{name}</dt>
      <dd className="mt-0.5">
        <span className="text-sm font-medium">{value}</span>{' '}
        <span className="text-muted">le {when}</span>
      </dd>
    </div>
  );
}
