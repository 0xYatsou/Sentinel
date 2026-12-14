import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Origin } from './sheetTools.ts';

/** Fenêtre intégrée : panneau bas sur mobile, centrée ailleurs. Ouverte tant que `selection` existe. */
export function Sheet<T extends Origin>({
  selection,
  labelledBy,
  onClose,
  children,
}: {
  selection: T | null;
  labelledBy: string;
  onClose: () => void;
  children: (selection: T) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Le contenu reste en place pendant l'animation de fermeture.
  const [shown, setShown] = useState<T | null>(selection);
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
      aria-labelledby={labelledBy}
      onClose={onClose}
      onClick={(e) => {
        // Le contenu couvre toute la fenêtre : un clic sur l'élément même vise l'arrière-plan.
        if (e.target === e.currentTarget) onClose();
      }}
      className="sheet mx-auto mt-auto mb-0 w-full max-w-none overscroll-contain rounded-t-2xl border border-line bg-panel p-0 text-text sm:my-auto sm:w-[min(880px,calc(100vw-48px))] sm:rounded-2xl"
    >
      {shown && children(shown)}
    </dialog>
  );
}

export function CloseButton({
  onClose,
  label = 'Fermer le graphique',
}: {
  onClose: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={label}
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
  );
}
