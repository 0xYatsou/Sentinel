import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * Bouton qui ouvre un petit panneau de réglages. Échap ou un clic ailleurs le referme.
 * Sur mobile, le panneau prend la largeur du parent positionné (`relative`).
 */
export function Menu({
  label,
  count,
  children,
}: {
  label: string;
  /** Nombre d'options actives, visible sans ouvrir le menu. */
  count: number;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="sm:relative"
      onBlur={(e) => {
        // Au clavier, quitter le panneau le referme.
        if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-9 items-center gap-1.5 rounded-lg px-2 sm:gap-2 sm:px-2.5 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
          open ? 'bg-raised text-text' : 'text-muted hover:bg-raised hover:text-text'
        }`}
      >
        {label}
        {count > 0 && (
          <span className="tabular grid h-5 min-w-5 place-items-center rounded-full bg-mint/15 px-1 text-xs font-semibold text-mint">
            {count}
            <span className="sr-only"> actifs</span>
          </span>
        )}
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className={`size-3 fill-none stroke-current transition-transform ${open ? 'rotate-180' : ''}`}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
        </svg>
      </button>
      {open && (
        <div
          id={id}
          className="menu absolute top-full left-0 z-30 mt-1.5 w-full rounded-card sm:w-72 border border-line bg-raised p-1.5 shadow-2xl shadow-black/50"
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Option à cocher d'un menu, avec la couleur de son tracé quand elle en a une. */
export function MenuToggle({
  checked,
  disabled = false,
  color,
  hint,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  color?: string | undefined;
  hint?: string | undefined;
  onChange: () => void;
  children: string;
}) {
  return (
    <label
      className={`flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 text-sm ${
        disabled ? 'text-muted/70' : 'cursor-pointer hover:bg-line/60'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="size-4 shrink-0 accent-mint"
      />
      <span className="flex-1 py-1 leading-tight">
        {children}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      {color && (
        <span aria-hidden="true" className="h-0.5 w-4 rounded" style={{ backgroundColor: color }} />
      )}
    </label>
  );
}
