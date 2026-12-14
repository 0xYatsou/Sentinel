import { use, useEffect, useRef, useState } from 'react';
import { PRIORITY_LABEL, type AlertRecord } from '@sentinel/core';
import { Pending } from '../../ui/Card.tsx';
import { PanelShown } from '../../ui/inPanel.ts';
import { formatDateTime } from '../market/format.ts';
import { PRIORITY_TONE } from './conditions.ts';
import { usePersisted } from './persisted.ts';
import { historyStore, markAllRead } from './store.ts';

const PAGE = 8;
const DELIVERY = {
  played: 'son joué',
  blocked: 'son bloqué par le navigateur',
  sent: 'notification envoyée',
  failed: 'notification en échec',
} as const;
const MUTED = { pause: 'aucun, alertes en pause', quiet: 'aucun, plage silencieuse' } as const;

function HistoryItem({ a }: { a: AlertRecord }) {
  const delivery = [
    a.muted && MUTED[a.muted],
    a.sound && DELIVERY[a.sound],
    a.system && DELIVERY[a.system],
  ].filter(Boolean);
  const trouble = a.sound === 'blocked' || a.system === 'failed';
  return (
    <li className="border-t border-line/60 py-3 first:border-t-0 first:pt-0">
      <p className="tabular text-xs text-muted">
        <time dateTime={new Date(a.at).toISOString()}>{formatDateTime(a.at)}</time>
        {' · '}
        <span className={PRIORITY_TONE[a.priority]}>{PRIORITY_LABEL[a.priority]}</span>
        {a.market && ` · ${a.market}`}
      </p>
      <p className="mt-0.5 text-sm font-semibold break-words">{a.title}</p>
      <ul className="tabular mt-1 space-y-0.5 text-sm leading-relaxed text-muted">
        {a.lines.map((l) => (
          <li key={`${l.url ?? ''}${l.text}`} className="break-words" lang={l.lang}>
            {l.url ? (
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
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
      {a.late && (
        <p className="mt-1 text-xs text-warn">
          Constatée après une interruption : l’événement peut être plus ancien.
        </p>
      )}
      {delivery.length > 0 && (
        <p className={`mt-1 text-xs ${trouble ? 'text-warn' : 'text-muted'}`}>
          Envoi : {delivery.join(', ')}
        </p>
      )}
    </li>
  );
}

export function AlertHistory() {
  const history = usePersisted(historyStore);
  const shown = use(PanelShown);
  const [count, setCount] = useState(PAGE);
  const [confirming, setConfirming] = useState(false);
  const root = useRef<HTMLElement>(null);
  const unread = history.some((a) => !a.read);

  // Marquées lues seulement une fois l'historique réellement à l'écran.
  useEffect(() => {
    const el = root.current;
    if (!el || !shown || !unread) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry?.isIntersecting) timer = setTimeout(markAllRead, 1500);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [shown, unread]);

  return (
    <section ref={root} aria-label="Historique des alertes" className="min-w-0 max-lg:order-first">
      <div className="mb-3 flex min-h-9 items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Historique</h3>
        {history.length > 0 && (
          <button
            type="button"
            onBlur={() => setConfirming(false)}
            onClick={() => {
              if (confirming) historyStore.update(() => []);
              setConfirming(!confirming);
            }}
            className={`btn ${confirming ? 'text-down' : ''}`}
          >
            {confirming ? 'Confirmer l’effacement' : 'Effacer'}
          </button>
        )}
      </div>
      {history.length === 0 ? (
        <Pending>
          Aucune alerte pour l’instant. Une règle alerte quand sa condition devient vraie, pas si
          elle l’est déjà au premier contrôle.
        </Pending>
      ) : (
        <ul>
          {history.slice(0, count).map((a) => (
            <HistoryItem key={a.id} a={a} />
          ))}
        </ul>
      )}
      {history.length > count && (
        <button type="button" onClick={() => setCount((n) => n + PAGE)} className="btn mt-2">
          Afficher plus
        </button>
      )}
    </section>
  );
}
