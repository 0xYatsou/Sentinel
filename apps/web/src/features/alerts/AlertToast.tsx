import { useState } from 'react';
import { PRIORITY_LABEL } from '@sentinel/core';
import { CloseButton } from '../../ui/Sheet.tsx';
import { formatTime } from '../market/format.ts';
import { PRIORITY_TONE } from './conditions.ts';
import { usePersisted } from './persisted.ts';
import { arrivalStore, historyStore } from './store.ts';

const SHOWN_MS = 20_000;

/** Dernière alerte, quelques secondes en bas de page. Les « Information » vont dans l'historique. */
export function AlertToast({ now, onOpen }: { now: number; onOpen: () => void }) {
  const history = usePersisted(historyStore);
  const [closed, setClosed] = useState<string | null>(null);
  const arrival = usePersisted(arrivalStore);
  const last = history.find((a) => a.id === arrival?.id);
  const shown =
    last && arrival && !last.read && last.id !== closed && now - arrival.at < SHOWN_MS
      ? last
      : null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-40 flex justify-end pb-[env(safe-area-inset-bottom)]"
    >
      {shown && (
        <div className="chart-in pointer-events-auto flex w-full max-w-md items-start gap-2 rounded-card border border-line bg-raised p-3 pl-4 shadow-2xl shadow-black/50">
          <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
            <span className="tabular block text-xs text-muted">
              <span className={PRIORITY_TONE[shown.priority]}>
                {PRIORITY_LABEL[shown.priority]}
              </span>
              {` · ${formatTime(shown.at)}${shown.market ? ` · ${shown.market}` : ''}`}
            </span>
            <span className="mt-0.5 block text-sm font-semibold">{shown.title}</span>
          </button>
          <CloseButton onClose={() => setClosed(shown.id)} label="Fermer l’alerte" />
        </div>
      )}
    </div>
  );
}
