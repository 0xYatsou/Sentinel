import { usePersisted } from './persisted.ts';
import { historyStore } from './store.ts';

/** Accès au centre d'alertes depuis l'en-tête, avec le nombre d'alertes non lues. */
export function AlertBell({ onOpen }: { onOpen: () => void }) {
  const unread = usePersisted(historyStore).filter((a) => !a.read).length;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={unread > 0 ? `Alertes, non lues : ${unread}` : 'Alertes'}
      className="relative grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-text"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="size-5 fill-none stroke-current"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 8.5a5 5 0 0 1 10 0c0 3.5 1.5 4.5 1.5 5.5h-13c0-1 1.5-2 1.5-5.5ZM8.2 16.5a2 2 0 0 0 3.6 0" />
      </svg>
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="tabular absolute top-1 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-mint px-1 text-[11px] leading-none font-bold text-bg"
        >
          {Math.min(unread, 99)}
        </span>
      )}
    </button>
  );
}
