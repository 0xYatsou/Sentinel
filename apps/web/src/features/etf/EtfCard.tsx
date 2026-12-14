import { useState } from 'react';
import {
  ETF_ASSETS,
  missingSessions,
  sessionsSince,
  sumFlows,
  type EtfAsset,
  type EtfDay,
} from '@sentinel/core';
import type { EtfFlows } from '@sentinel/adapters';
import { Card, Pending } from '../../ui/Card.tsx';
import { Columns } from '../../ui/Columns.tsx';
import { formatDateTime, formatDay } from '../market/format.ts';
import { useEtfFlows } from './useEtfFlows.ts';

const BARS = 30;
const FUNDS_SHOWN = 4;
/** Farside publie le lendemain matin : au-delà de deux séances, la collecte a pris du retard. */
const LATE_SESSIONS = 2;

const fmt = new Intl.NumberFormat('fr-FR', {
  notation: 'compact',
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});
const money = (v: number) => fmt.format(v);
const tone = (v: number) => (v > 0 ? 'text-mint' : v < 0 ? 'text-down' : 'text-muted');

/** Entrées et sorties nettes des ETF au comptant américains : BTC, ETH et HYPE. */
export function EtfCard({ now }: { now: number }) {
  const { books, failed } = useEtfFlows();
  const reads = ETF_ASSETS.flatMap((a) => books[a]?.at ?? []);
  const kept = failed.filter((a) => books[a]);
  return (
    <Card
      title="Flux des ETF"
      aside={
        <span className="text-xs text-muted">
          En USD.{' '}
          {reads.length > 0 ? `Relevé ${formatDateTime(Math.min(...reads))}` : 'Lecture en cours…'}
        </span>
      }
      note={
        <p>
          ETF au comptant cotés aux États-Unis. Flux net : argent entré dans les fonds moins argent
          sorti, par séance de New York. Source : CoinBoss, d’après les tableaux de Farside
          Investors, publiés après la séance, souvent le lendemain matin. Le dernier jour peut
          encore changer si un fonds publie en retard. Cumul de HYPE non affiché : l’historique de
          la source commence après le lancement des fonds et il y manque des séances.
        </p>
      }
    >
      <Columns
        label="ETF affiché"
        columns={ETF_ASSETS.map((a) => {
          const last = books[a]?.days.at(-1);
          return {
            id: a,
            label: a,
            value: last ? money(last.flow) : '…',
            tone: last && tone(last.flow),
            content: <Asset asset={a} book={books[a]} failed={failed.includes(a)} now={now} />,
          };
        })}
      />
      {kept.length > 0 && (
        <p role="status" className="mt-5 text-xs text-warn">
          CoinBoss ne répond pas pour {kept.join(', ')} : derniers chiffres relevés affichés. Nouvel
          essai automatique.
        </p>
      )}
    </Card>
  );
}

function Asset({
  asset,
  book,
  failed,
  now,
}: {
  asset: EtfAsset;
  book: EtfFlows | undefined;
  failed: boolean;
  now: number;
}) {
  const last = book?.days.at(-1);
  if (!book || !last) {
    return (
      <section aria-label={`ETF ${asset}`}>
        <h3 className="mb-2 text-sm text-muted">ETF {asset}</h3>
        <Pending>
          {failed ? 'CoinBoss ne répond pas. Nouvel essai automatique.' : 'Lecture des flux…'}
        </Pending>
      </section>
    );
  }
  const missing = missingSessions(book.days.slice(-20));
  const late = sessionsSince(last.date, now) >= LATE_SESSIONS;
  return (
    <section aria-label={`ETF ${asset}`}>
      <h3 className="text-sm text-muted">
        ETF {asset}, séance du {formatDay(last.date)}
      </h3>
      <p className={`figure mt-0.5 text-2xl leading-8 ${tone(last.flow)}`}>
        {money(last.flow)} <span className="text-sm font-normal text-muted">USD</span>
      </p>
      <Bars key={last.date} asset={asset} days={book.days.slice(-BARS)} />
      <dl className="mt-3 text-sm">
        <Sum label="5 dernières séances" value={sumFlows(book.days.slice(-5))} />
        <Sum label="20 dernières séances" value={sumFlows(book.days.slice(-20))} />
        {book.total && (
          <Sum
            label={`Cumul depuis le lancement (${book.total.since.slice(0, 4)})`}
            value={book.total.flow}
          />
        )}
      </dl>
      <Funds book={book} date={last.date} />
      {(late || missing > 0) && (
        <p role="status" className="mt-2 text-xs text-warn">
          {late && 'La source a pris du retard : des séances plus récentes ne sont pas publiées. '}
          {missing > 0 && `Séances manquantes sur les 20 dernières : ${missing}.`}
        </p>
      )}
    </section>
  );
}

function Sum({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line/60 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className={`tabular font-semibold whitespace-nowrap ${tone(value)}`}>{money(value)}</dd>
    </div>
  );
}

/** Détail de la dernière séance, les plus gros mouvements d'abord. */
function Funds({ book, date }: { book: EtfFlows; date: string }) {
  const published = book.funds.filter((f) => f.date === date);
  const moved = published
    .filter((f) => f.flow !== 0)
    .sort((a, b) => Math.abs(b.flow) - Math.abs(a.flow));
  const shown = moved.slice(0, FUNDS_SHOWN);
  const others = moved.slice(FUNDS_SHOWN);
  const still = published.length - moved.length;
  if (published.length === 0) {
    return <p className="mt-2 text-xs text-muted">Détail par fonds indisponible.</p>;
  }
  return (
    <div className="mt-2 text-xs text-muted">
      <ul className="tabular flex flex-wrap gap-x-4 gap-y-1">
        {shown.map((f) => (
          <li key={f.ticker} title={f.issuer}>
            {f.ticker} ({f.issuer}) <span className={tone(f.flow)}>{money(f.flow)}</span>
          </li>
        ))}
        {others.length > 0 && (
          <li>
            {others.length} {others.length > 1 ? 'autres' : 'autre'}{' '}
            <span className={tone(sumFlows(others))}>{money(sumFlows(others))}</span>
          </li>
        )}
        {still > 0 && <li>{still} fonds sans mouvement</li>}
      </ul>
    </div>
  );
}

const HEIGHT = 96;

/** Une barre par séance, au-dessus de zéro pour une entrée, en dessous pour une sortie. */
function Bars({ asset, days }: { asset: EtfAsset; days: readonly EtfDay[] }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(0, ...days.map((d) => d.flow));
  const bottom = Math.min(0, ...days.map((d) => d.flow));
  const span = top - bottom || 1;
  const zero = (top / span) * HEIGHT;
  const picked = at === null ? undefined : days[at];
  const first = days[0];
  const step = (by: number) =>
    setAt((i) => Math.max(0, Math.min(days.length - 1, (i ?? days.length - 1) + by)));

  return (
    <div className="mt-3">
      <p
        aria-live="polite"
        className="tabular flex min-h-5 justify-between gap-3 text-xs text-muted"
      >
        {picked ? (
          <>
            <span>{formatDay(picked.date)}</span>
            <span className={tone(picked.flow)}>{money(picked.flow)} USD</span>
          </>
        ) : (
          first && (
            <span>
              {days.length} dernières séances, depuis le {formatDay(first.date)}
            </span>
          )
        )}
      </p>
      <div
        role="group"
        tabIndex={0}
        aria-label={`Flux quotidiens ${asset}. Flèches gauche et droite pour lire chaque séance.`}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          step(e.key === 'ArrowLeft' ? -1 : 1);
        }}
        className="relative flex touch-pan-y rounded"
        style={{ height: HEIGHT }}
      >
        <span
          aria-hidden="true"
          className="absolute inset-x-0 h-px bg-line"
          style={{ top: zero }}
        />
        {days.map((d, i) => {
          const size = Math.max(1, (Math.abs(d.flow) / span) * HEIGHT);
          return (
            // La colonne entière réagit, pas seulement la barre.
            <span
              key={d.date}
              onPointerEnter={() => setAt(i)}
              onPointerDown={() => setAt(i)}
              className="relative h-full flex-1"
            >
              <span
                className={`absolute inset-x-px ${
                  d.flow > 0
                    ? 'rounded-t-sm bg-mint'
                    : d.flow < 0
                      ? 'rounded-b-sm bg-down'
                      : 'bg-muted'
                } ${at !== null && at !== i ? 'opacity-40' : ''}`}
                style={{ top: d.flow > 0 ? zero - size : zero, height: size }}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}
