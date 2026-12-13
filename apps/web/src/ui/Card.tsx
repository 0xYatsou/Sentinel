import type { ReactNode } from 'react';

interface CardProps {
  title: string;
  children: ReactNode;
  className?: string;
  aside?: ReactNode;
}

export function Card({ title, children, className = '', aside }: CardProps) {
  return (
    <section aria-label={title} className={`rounded-card border border-line bg-panel ${className}`}>
      <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-text">{title}</h2>
        {aside}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** État vide explicite : jamais de donnée fictive à la place. */
export function Pending({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-relaxed text-muted">{children}</p>;
}
