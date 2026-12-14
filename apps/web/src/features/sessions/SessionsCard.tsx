import { VENUES, venueStatus, type VenueId, type VenueStatus } from '@sentinel/core';
import { Card } from '../../ui/Card.tsx';
import { cityColor } from '../../ui/cityColors.ts';
import { formatCountdown, formatDateTime } from '../market/format.ts';
import { SessionDial } from './SessionDial.tsx';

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
/** Même ordre que les anneaux du cadran, de l'extérieur vers l'intérieur. */
const ORDER: readonly VenueId[] = ['newYork', 'london', 'tokyo', 'sydney'];

const clock = (timeZone: string) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' });
const venueClock: Record<VenueId, Intl.DateTimeFormat> = {
  sydney: clock(VENUES.sydney.timeZone),
  tokyo: clock(VENUES.tokyo.timeZone),
  london: clock(VENUES.london.timeZone),
  newYork: clock(VENUES.newYork.timeZone),
};

/** Sessions mondiales : cadran des prochaines 24 h autour du NYSE, puis l'état de chaque place. */
export function SessionsCard({ now }: { now: number }) {
  const ny = venueStatus(VENUES.newYork, now);
  return (
    <Card
      title="Sessions"
      aside={
        <span className={`text-sm font-medium ${STATE_COLOR[ny.state]}`}>
          NYSE {STATE_LABEL[ny.state].toLowerCase()}
        </span>
      }
      note={
        <p>
          Cadran de 24 heures à votre heure, minuit en haut ; l’aiguille marque maintenant et la
          suite se lit dans le sens horaire. Trait plein : séance principale des Bourses,
          calendriers officiels ASX, JPX, LSE et NYSE. Trait pâle : plage conventionnelle, un usage
          du marché des changes, non officiel (Tokyo 9 h à 18 h, autres 8 h à 17 h, heure de la
          place). Le marché crypto, lui, est continu.
        </p>
      }
    >
      <SessionDial now={now}>
        {ny.nextChange !== null && (
          <p>
            <span className="block text-xs text-muted">
              {ny.nextChangeKind === 'close' ? 'NYSE ferme dans' : 'NYSE ouvre dans'}
            </span>
            <span className="figure block text-base leading-6">
              {formatCountdown(ny.nextChange - now)}
            </span>
          </p>
        )}
      </SessionDial>
      <ul className="mt-4 divide-y divide-line/60">
        {ORDER.map((id) => (
          <VenueRow key={id} id={id} now={now} />
        ))}
      </ul>
    </Card>
  );
}

function VenueRow({ id, now }: { id: VenueId; now: number }) {
  const venue = VENUES[id];
  const st = venueStatus(venue, now);
  return (
    <li className="py-2 text-sm first:pt-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="h-4 w-1 rounded-full"
          style={{ backgroundColor: cityColor(id) }}
        />
        <span className="font-semibold">{venue.city}</span>
        <span className="text-xs text-muted">{venue.exchange}</span>
        <span className="tabular ml-auto">
          <span className="sr-only">heure de la place </span>
          {venueClock[id].format(now)}
        </span>
      </div>
      <div className="mt-0.5 flex justify-between gap-2 pl-3.5 text-xs text-muted">
        <span className={STATE_COLOR[st.state]}>{STATE_LABEL[st.state]}</span>
        {st.nextChange !== null && st.nextChangeKind ? (
          <span className="tabular">
            {CHANGE_LABEL[st.nextChangeKind]} {formatDateTime(st.nextChange)}
          </span>
        ) : (
          <span>
            Calendrier officiel du {venue.calendar.validFrom} au {venue.calendar.validUntil}
          </span>
        )}
      </div>
      {st.holidayToday && (
        <p className="mt-0.5 pl-3.5 text-xs text-warn">Férié : {st.holidayToday}</p>
      )}
      {st.earlyCloseToday && (
        <p className="mt-0.5 pl-3.5 text-xs text-warn">
          Séance écourtée ({st.earlyCloseToday}) : clôture à {venue.earlyClose}, heure de la place
        </p>
      )}
    </li>
  );
}
