import { use, type ReactNode } from 'react';
import { InPanel } from './inPanel.ts';

interface CardProps {
  title: string;
  /** Titre affiché quand il est interactif ; `title` reste le nom de la carte. */
  heading?: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
  /** Sources, conventions et limites : repliées, toujours à un clic. */
  note?: ReactNode;
}

export function Card({ title, heading, children, aside, note }: CardProps) {
  const inPanel = use(InPanel);
  const body = (
    <>
      {children}
      {note && <Note>{note}</Note>}
    </>
  );
  if (inPanel) {
    return (
      <section aria-label={title}>
        {aside && <div className="mb-4 flex justify-end">{aside}</div>}
        {body}
      </section>
    );
  }
  return (
    <section aria-label={title} className="h-full rounded-card border border-line bg-panel p-4">
      <header className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-base font-semibold">{heading ?? title}</h2>
        {aside}
      </header>
      {body}
    </section>
  );
}

/** Notes de bas de carte, repliées pour laisser la place aux chiffres. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <details className="group mt-2 -mb-2 text-xs leading-relaxed text-muted">
      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-md transition-colors hover:text-text [&::-webkit-details-marker]:hidden">
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className="size-3 fill-none stroke-current transition-transform group-open:rotate-90"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m4 2.5 3.5 3.5L4 9.5" />
        </svg>
        Sources et méthode
      </summary>
      <div className="max-w-[80ch] pb-1">{children}</div>
    </details>
  );
}

/** État vide explicite : jamais de donnée fictive à la place. */
export function Pending({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-relaxed text-muted">{children}</p>;
}
