import { useMemo } from 'react';
import {
  VENUES,
  VENUE_IDS,
  venueStatus,
  venueTimeline,
  type Span,
  type VenueId,
  type VenueStatus,
} from '@sentinel/core';
import { Card } from '../../ui/Card.tsx';
import { formatCountdown, formatDateTime } from '../market/format.ts';

const HOUR = 3_600_000;
/** Fenêtre de la frise : 3 h passées et 21 h à venir. */
const PAST = 3 * HOUR;
const FUTURE = 21 * HOUR;

const STATE_LABEL: Record<VenueStatus['state'], string> = {
  open: 'Ouvert',
  break: 'Pause',
  closed: 'Fermé',
  unknown: 'Non couvert',
};
const STATE_COLOR: Record<VenueStatus['state'], string> = {
  open: 'text-mint',
  break: 'text-warn',
  closed: 'text-muted',
  unknown: 'text-warn',
};
const CHANGE_LABEL: Record<NonNullable<VenueStatus['nextChangeKind']>, string> = {
  open: 'Ouverture',
  break: 'Pause',
  resume: 'Reprise',
  close: 'Clôture',
};

const clock = (timeZone?: string) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' });
const localClock = clock();
const venueClock: Record<VenueId, Intl.DateTimeFormat> = {
  sydney: clock(VENUES.sydney.timeZone),
  tokyo: clock(VENUES.tokyo.timeZone),
  london: clock(VENUES.london.timeZone),
  newYork: clock(VENUES.newYork.timeZone),
};

/** Sessions mondiales : le compte à rebours du NYSE, puis l'état de chaque place et la frise. */
export function SessionsCard({ now }: { now: number }) {
  const ny = venueStatus(VENUES.newYork, now);
  return (
    <Card
      title="Sessions"
      aside={
        <span className={`text-xs font-medium ${STATE_COLOR[ny.state]}`}>
          NYSE {STATE_LABEL[ny.state].toLowerCase()}
        </span>
      }
    >
      {ny.nextChange !== null && (
        <p className="mb-3 flex items-baseline justify-between text-sm">
          <span className="text-muted">
            {ny.nextChangeKind === 'close' ? 'Clôture du NYSE dans' : 'Ouverture du NYSE dans'}
          </span>
          <span className="tabular text-lg font-medium">
            {formatCountdown(ny.nextChange - now)}
          </span>
        </p>
      )}
      <ul className="divide-y divide-line border-y border-line">
        {VENUE_IDS.map((id) => (
          <VenueRow key={id} id={id} now={now} />
        ))}
      </ul>
      <Timeline now={now} />
      <p className="mt-3 text-[11px] text-muted">
        Bourses : séance principale, calendriers officiels ASX, JPX, LSE et NYSE. Plages
        conventionnelles : usage du marché des changes, non officiel (Tokyo 9 h – 18 h, autres 8 h –
        17 h, heure de la place). Crypto : marché continu. Prochains changements et frise dans votre
        fuseau.
      </p>
    </Card>
  );
}

function VenueRow({ id, now }: { id: VenueId; now: number }) {
  const venue = VENUES[id];
  const st = venueStatus(venue, now);
  return (
    <li className="py-2 text-xs">
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-medium">{venue.city}</span>
        <span className="text-muted">{venue.exchange}</span>
        <span className="tabular ml-auto" title={`Heure de ${venue.city}`}>
          <span className="sr-only">heure de la place </span>
          {venueClock[id].format(now)}
        </span>
        <span className={`w-20 text-right font-medium ${STATE_COLOR[st.state]}`}>
          {STATE_LABEL[st.state]}
        </span>
      </div>
      <div className="mt-0.5 flex justify-between gap-2 text-muted">
        {st.nextChange !== null && st.nextChangeKind ? (
          <>
            <span>
              {CHANGE_LABEL[st.nextChangeKind]} {formatDateTime(st.nextChange)}
            </span>
            <span className="tabular">{formatCountdown(st.nextChange - now)}</span>
          </>
        ) : (
          <span>
            Calendrier officiel valable du {venue.calendar.validFrom} au {venue.calendar.validUntil}
          </span>
        )}
      </div>
      {st.holidayToday && <p className="mt-0.5 text-warn">Férié : {st.holidayToday}</p>}
      {st.earlyCloseToday && (
        <p className="mt-0.5 text-warn">
          Séance écourtée ({st.earlyCloseToday}) : clôture à {venue.earlyClose}, heure de la place
        </p>
      )}
    </li>
  );
}

function Timeline({ now }: { now: number }) {
  // Recalcul à la minute : inutile de refaire les conversions de fuseau chaque seconde.
  const minute = Math.floor(now / 60_000) * 60_000;
  const { window, rows, ticks } = useMemo(() => {
    const window: Span = { start: minute - PAST, end: minute + FUTURE };
    const rows = VENUE_IDS.map((id) => ({ id, ...venueTimeline(VENUES[id], window) }));
    const ticks: number[] = [];
    // Heures pleines locales multiples de 6 (fuseaux à la demi-heure compris).
    const first = new Date(window.start);
    first.setMinutes(0, 0, 0);
    for (let t = first.getTime(); t <= window.end; t += HOUR) {
      if (t >= window.start && new Date(t).getHours() % 6 === 0) ticks.push(t);
    }
    return { window, rows, ticks };
  }, [minute]);

  const pct = (t: number) => ((t - window.start) / (window.end - window.start)) * 100;
  const bar = (s: Span) => ({ left: `${pct(s.start)}%`, width: `${pct(s.end) - pct(s.start)}%` });
  const describe = (spans: Span[]) =>
    spans.map((s) => `${localClock.format(s.start)}–${localClock.format(s.end)}`).join(', ') ||
    'aucune';

  return (
    <div className="mt-3">
      <div className="grid grid-cols-[4.5rem_1fr] items-center gap-x-2 gap-y-1.5 text-[11px]">
        {rows.map(({ id, exchange, convention }) => {
          const { city } = VENUES[id];
          return (
            <div key={id} className="contents">
              <span className="text-muted">{city}</span>
              <div
                role="img"
                aria-label={`${city}, heure locale. Bourse : ${describe(exchange)}. Plage conventionnelle : ${describe(convention)}.`}
                className="relative h-4 rounded-sm bg-bg"
              >
                {convention.map((s) => (
                  <span
                    key={s.start}
                    className="absolute inset-y-0 rounded-sm border border-muted/70 bg-muted/25"
                    style={bar(s)}
                  />
                ))}
                {exchange.map((s) => (
                  <span
                    key={s.start}
                    className="absolute inset-y-1 rounded-sm bg-mint"
                    style={bar(s)}
                  />
                ))}
                <NowLine left={pct(minute)} />
              </div>
            </div>
          );
        })}
        <span className="text-muted">Crypto</span>
        <div
          role="img"
          aria-label="Crypto : marché continu, 24 h sur 24"
          className="relative h-4 rounded-sm bg-bg"
        >
          <span className="absolute inset-x-0 inset-y-1.5 rounded-sm bg-warn/70" />
          <NowLine left={pct(minute)} />
        </div>
        <span />
        <div aria-hidden="true" className="tabular relative h-4 text-muted">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2 whitespace-nowrap"
              style={{ left: `${Math.min(96, Math.max(4, pct(t)))}%` }}
            >
              {new Date(t).getHours()} h
            </span>
          ))}
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
        <Legend className="bg-mint">Bourse</Legend>
        <Legend className="border border-muted/70 bg-muted/25">Plage conventionnelle</Legend>
        <Legend className="bg-warn/70">Continu</Legend>
      </div>
    </div>
  );
}

function NowLine({ left }: { left: number }) {
  return <span className="absolute -inset-y-0.5 w-px bg-text" style={{ left: `${left}%` }} />;
}

function Legend({ className, children }: { className: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`inline-block h-2 w-3 rounded-sm ${className}`} />
      {children}
    </span>
  );
}
