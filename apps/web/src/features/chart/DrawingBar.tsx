import type { ReactNode } from 'react';
import type { DrawingKind } from '@sentinel/core';
import { DRAWING_LABEL, DRAWING_TOOLS, type useDrawings } from './useDrawings.ts';

const ICON: Record<DrawingKind, ReactNode> = {
  trend: (
    <>
      <path d="M5.5 14.5 14.5 5.5" />
      <circle cx="4.2" cy="15.8" r="1.6" />
      <circle cx="15.8" cy="4.2" r="1.6" />
    </>
  ),
  hline: (
    <>
      <path d="M2 10h6.4M11.6 10H18" />
      <circle cx="10" cy="10" r="1.6" />
    </>
  ),
  rect: <rect x="3" y="5" width="14" height="10" rx="1" />,
  fib: <path d="M3 3.5h14M3 8h14M3 11.5h14M3 16.5h14M5.5 16.5l9-13" />,
  measure: <path d="M3 13.2 13.2 3 17 6.8 6.8 17zM6 10.2l1.6 1.6M8.6 7.6l1.6 1.6M11.2 5l1.6 1.6" />,
  risk: (
    <>
      <rect x="3" y="3" width="14" height="8" rx="1" />
      <path d="M3 11v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5M10 9V5.5M8.3 7.2 10 5.5l1.7 1.7" />
    </>
  ),
};

function Tool({
  label,
  hint = label,
  active,
  disabled = false,
  tool,
  onClick,
  children,
}: {
  label: string;
  hint?: string;
  active?: boolean;
  disabled?: boolean;
  tool?: DrawingKind;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-tool={tool}
      aria-label={label}
      aria-pressed={active}
      aria-describedby="drawing-keys"
      title={hint}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-8 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-40 pointer-coarse:size-11 ${
        active
          ? 'bg-mint/15 text-mint'
          : 'text-muted enabled:hover:bg-raised enabled:hover:text-text'
      }`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="size-5 fill-none stroke-current"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </button>
  );
}

/** Outils de dessin : colonne à gauche du graphique, rangée au-dessus sur petit écran. */
export function DrawingBar({
  drawings,
  marketLabel,
}: {
  drawings: ReturnType<typeof useDrawings>;
  marketLabel: string;
}) {
  const { tool, selected, list } = drawings;
  return (
    <div
      role="group"
      aria-label="Dessins"
      data-drawing-toolbar
      className="flex flex-wrap gap-0.5 md:flex-col md:flex-nowrap md:overflow-y-auto md:border-r md:border-line md:pr-2"
    >
      {DRAWING_TOOLS.map((t) => (
        <Tool
          key={t}
          tool={t}
          label={DRAWING_LABEL[t]}
          active={tool === t}
          onClick={() => drawings.setTool(tool === t ? null : t)}
        >
          {ICON[t]}
        </Tool>
      ))}
      {list.length > 0 && (
        <>
          <span
            aria-hidden="true"
            className="mx-1 w-px self-stretch bg-line md:mx-0 md:my-1 md:h-px md:w-auto md:shrink-0"
          />
          <Tool
            label="Sélectionner"
            hint="Sélectionner le dessin suivant"
            onClick={drawings.selectNext}
          >
            <path d="m4 3 12 5.2-5 1.9-2 5z" />
          </Tool>
          <Tool
            label="Supprimer"
            hint="Supprimer le dessin sélectionné (touche Suppr)"
            disabled={!selected}
            onClick={() => selected && drawings.remove(selected)}
          >
            <path d="m5 5 10 10M15 5 5 15" />
          </Tool>
          <Tool
            label="Tout effacer"
            hint="Effacer tous les dessins de ce marché"
            onClick={() => {
              const what = list.length > 1 ? `les ${list.length} dessins` : 'le dessin';
              if (window.confirm(`Effacer ${what} de ${marketLabel} ?`)) drawings.clear();
            }}
          >
            <path d="M3.5 5.5h13M8 5.5v-2h4v2M5 5.5l.8 11h8.4l.8-11M8.5 8.5v5M11.5 8.5v5" />
          </Tool>
        </>
      )}
      <p id="drawing-keys" className="sr-only">
        Au clavier : Entrée sur un outil pose le dessin au centre du graphique. Flèches pour le
        déplacer, Maj et flèches pour déplacer son second point, Contrôle et flèches pour l’objectif
        d’un risque/rendement, Suppr pour l’effacer.
      </p>
    </div>
  );
}
