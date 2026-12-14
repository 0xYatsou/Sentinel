import { useState, type ReactNode } from 'react';

export interface Column {
  id: string;
  label: string;
  /** Chiffre principal, lisible sans ouvrir la colonne. */
  value: string;
  tone?: string | undefined;
  content: ReactNode;
}

/**
 * Colonnes côte à côte sur grand écran. Sur téléphone et tablette, les chiffres principaux
 * restent visibles ensemble et un seul détail est ouvert à la fois.
 */
export function Columns({ label, columns }: { label: string; columns: readonly Column[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const current = columns.find((c) => c.id === picked) ?? columns[0];
  return (
    <>
      <div role="group" aria-label={label} className="mb-5 grid grid-cols-3 gap-1.5 lg:hidden">
        {columns.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c === current}
            onClick={() => setPicked(c.id)}
            className={`min-h-14 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
              c === current ? 'border-mint bg-raised' : 'border-transparent bg-bg hover:bg-raised'
            }`}
          >
            <span className="block text-xs text-muted">{c.label}</span>
            <span
              className={`figure block text-[15px] leading-5 whitespace-nowrap ${c.tone ?? ''}`}
            >
              {c.value}
            </span>
          </button>
        ))}
      </div>
      <div className="grid gap-x-10 lg:grid-cols-3">
        {columns.map((c) => (
          <div key={c.id} className={`min-w-0 ${c === current ? '' : 'max-lg:hidden'}`}>
            {c.content}
          </div>
        ))}
      </div>
    </>
  );
}
