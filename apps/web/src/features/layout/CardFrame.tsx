import type { ReactNode } from 'react';
import { CARD_TITLES, MAX_SIZE, type CardLayout } from './layout.ts';
import type { LayoutApi } from './useLayout.ts';

function Btn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="min-h-9 min-w-9 rounded-md border border-line px-2 text-xs text-muted hover:border-mint hover:text-text"
    >
      {children}
    </button>
  );
}

/** Habillage d'une carte en mode « Disposition » : déplacer, changer de colonne, taille, masquer. */
export function CardFrame({
  card,
  editing,
  api,
  className = '',
  children,
}: {
  card: CardLayout;
  editing: boolean;
  api: LayoutApi;
  className?: string;
  children: ReactNode;
}) {
  if (!editing) return <div className={className}>{children}</div>;
  const name = CARD_TITLES[card.id];
  return (
    <div className={`rounded-card outline-1 outline-mint/40 outline-dashed ${className}`}>
      <div className="flex flex-wrap items-center gap-1.5 p-2">
        <span className="mr-auto text-xs text-muted">{name}</span>
        <Btn label={`Monter ${name}`} onClick={() => api.move(card.id, -1)}>
          ↑
        </Btn>
        <Btn label={`Descendre ${name}`} onClick={() => api.move(card.id, 1)}>
          ↓
        </Btn>
        <Btn
          label={`Changer de colonne : ${name}`}
          onClick={() => api.set(card.id, { zone: card.zone === 'side' ? 'main' : 'side' })}
        >
          ⇄
        </Btn>
        {MAX_SIZE[card.id] > 1 && (
          <>
            <Btn
              label={`Réduire ${name}`}
              onClick={() => api.set(card.id, { size: card.size - 1 })}
            >
              −
            </Btn>
            <Btn
              label={`Agrandir ${name}`}
              onClick={() => api.set(card.id, { size: card.size + 1 })}
            >
              +
            </Btn>
          </>
        )}
        <Btn label={`Masquer ${name}`} onClick={() => api.set(card.id, { hidden: true })}>
          Masquer
        </Btn>
      </div>
      {children}
    </div>
  );
}
