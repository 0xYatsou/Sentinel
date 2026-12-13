import { useState } from 'react';
import { BRIEFING_TITLE, nyseStatus, type Briefing } from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { Select } from '../../ui/Select.tsx';
import { formatDateTime } from '../market/format.ts';
import type { BriefingState } from './useBriefing.ts';

const KIND_LABEL: Record<Briefing['kind'], string> = {
  opening: 'Ouverture',
  catchup: 'Rattrapage',
  manual: 'Manuel',
};

function origin(b: Briefing): string {
  const at = formatDateTime(b.generatedAt);
  if (b.kind === 'opening') return `Produit à l’ouverture, ${at}`;
  if (b.kind === 'manual') return `Généré à la demande, ${at}`;
  return `Rattrapage produit ${at}, après l’ouverture manquée${b.openedAt ? ` du ${formatDateTime(b.openedAt)}` : ''}`;
}

export function BriefingCard({ now, briefing }: { now: number; briefing: BriefingState }) {
  const { archive, running, failed, generate } = briefing;
  // `null` : toujours le plus récent, y compris quand un nouveau arrive.
  const [picked, setPicked] = useState<string | null>(null);
  const shown = archive.find((b) => b.id === picked) ?? archive[0];
  const status = nyseStatus(now);
  const next = status.state === 'closed' ? status.session?.open : null;

  return (
    <Card
      title="Briefing"
      aside={
        <div className="flex items-center gap-2">
          {archive.length > 1 && shown && (
            <Select
              label="Archive des briefings"
              options={archive.map((b) => b.id)}
              value={shown.id}
              onChange={(id) => setPicked(id === archive[0]?.id ? null : id)}
              format={(id) => {
                const b = archive.find((x) => x.id === id);
                return b ? `${formatDateTime(b.generatedAt)}, ${KIND_LABEL[b.kind]}` : id;
              }}
            />
          )}
          <button
            type="button"
            disabled={running}
            onClick={() => {
              setPicked(null);
              generate();
            }}
            className="min-h-9 rounded-lg border border-line px-2.5 text-xs font-medium text-muted transition-colors hover:text-text disabled:opacity-60"
          >
            {running ? 'Préparation…' : 'Générer'}
          </button>
        </div>
      }
      note={
        <p>
          Produit par ce navigateur : SENTINEL doit être ouvert à l’heure du briefing, sinon il est
          rattrapé à l’ouverture de la page, jusqu’à la clôture. Phrases automatiques sans IA.
        </p>
      }
    >
      {shown ? (
        <article aria-label={BRIEFING_TITLE}>
          <h3 className="text-lg font-semibold">{BRIEFING_TITLE}</h3>
          <p className="tabular mt-1 text-sm">{shown.headline}</p>
          <p className={`mt-1 text-xs ${shown.kind === 'catchup' ? 'text-warn' : 'text-muted'}`}>
            {origin(shown)}
          </p>
          <div className="mt-4 grid gap-x-8 gap-y-5 xl:grid-cols-2">
            {shown.sections.map((s) => (
              <section key={s.title}>
                <h4 className="text-sm font-semibold">{s.title}</h4>
                <ul className="tabular mt-1.5 space-y-1.5 text-sm leading-relaxed">
                  {s.lines.map((l) => (
                    <li key={l.url ? `${l.url}${l.text}` : l.text} className="break-words">
                      {l.url ? (
                        <a
                          href={l.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          lang={l.lang}
                          className="underline decoration-line underline-offset-4 hover:decoration-mint"
                        >
                          {l.text}
                        </a>
                      ) : (
                        l.text
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {shown.gaps.length > 0 && (
            <p className="mt-4 text-xs leading-relaxed text-warn">
              Données manquantes ou anciennes : {shown.gaps.join(' ; ')}
            </p>
          )}
          <p className="mt-3 text-xs text-muted">Sources : {shown.sources.join(', ')}.</p>
        </article>
      ) : (
        <Pending>
          {running
            ? 'Préparation du briefing…'
            : 'Aucun briefing pour l’instant. « Générer » en produit un tout de suite.'}
        </Pending>
      )}
      {failed && !running && (
        <p role="status" className="mt-3 text-xs text-warn">
          Aucune source n’a répondu : le briefing n’a pas été produit. Vérifiez la connexion et que
          npm run dev tourne.
        </p>
      )}
      <p className="mt-3 text-xs text-muted">
        {next != null && (
          <>
            Prochain briefing automatique : <span className="tabular">{formatDateTime(next)}</span>{' '}
            (9 h 30 à New York).{' '}
          </>
        )}
        Ceci n’est pas un conseil en investissement.
      </p>
    </Card>
  );
}
