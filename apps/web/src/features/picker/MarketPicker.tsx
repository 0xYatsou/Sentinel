import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sheet } from '../../ui/Sheet.tsx';
import { originOf, type Origin } from '../../ui/sheetTools.ts';
import type { MarketRef } from './marketRef.ts';
import { MarketTable } from './MarketTable.tsx';
import type { FavoritesApi } from './useFavorites.ts';

interface Opening extends Origin {
  id: number;
}

/** Titre du graphique : ouvre la liste de tous les marchés. Raccourci Ctrl + K. */
export function MarketPicker({
  title,
  current,
  favorites,
  onPick,
}: {
  title: string;
  /** Marché affiché : la liste s'ouvre sur sa plateforme. */
  current: MarketRef;
  favorites: FavoritesApi;
  onPick: (market: MarketRef) => void;
}) {
  const [opening, setOpening] = useState<Opening | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const count = useRef(0);
  const close = useCallback(() => setOpening(null), []);
  const open = useCallback((el: HTMLElement) => {
    count.current += 1;
    setOpening({ ...originOf(el), id: count.current });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k')
        return;
      if (!button.current || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      open(button.current);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        title="Changer de marché (Ctrl + K)"
        onClick={(e) => open(e.currentTarget)}
        className="-ml-2 flex min-h-9 items-center gap-2 rounded-lg px-2 text-left transition-colors hover:bg-raised pointer-coarse:min-h-11"
      >
        {title}
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className="size-3.5 shrink-0 fill-none stroke-mint"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
        </svg>
      </button>
      {/* Hors du titre de la carte, dont la fenêtre hériterait le style et le rôle. */}
      {createPortal(
        <Sheet selection={opening} labelledBy="picker-title" onClose={close}>
          {(shown) => (
            <MarketTable
              // Chaque ouverture repart d'une recherche vide.
              key={shown.id}
              active={opening !== null}
              current={current}
              favorites={favorites}
              onClose={close}
              onPick={(market) => {
                onPick(market);
                close();
              }}
            />
          )}
        </Sheet>,
        document.body,
      )}
    </>
  );
}
