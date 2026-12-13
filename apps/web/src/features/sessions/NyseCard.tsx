import { NYSE_CALENDAR, nyseStatus } from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { formatCountdown, formatDateTime } from '../market/format.ts';

const nyClock = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
});

export function NyseCard({ now }: { now: number }) {
  const st = nyseStatus(now);
  const open = st.state === 'open';
  return (
    <Card
      title="NYSE · New York"
      aside={
        <span className={`text-xs font-medium ${open ? 'text-mint' : 'text-muted'}`}>
          {open ? 'Ouvert' : 'Fermé'}
        </span>
      }
    >
      {!st.calendarValid ? (
        <Pending>
          Calendrier officiel non couvert pour cette date (valable du {NYSE_CALENDAR.validFrom} au{' '}
          {NYSE_CALENDAR.validUntil}). Mise à jour nécessaire.
        </Pending>
      ) : (
        <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
          <dt className="text-muted">
            {st.nextChangeKind === 'close' ? 'Clôture dans' : 'Ouverture dans'}
          </dt>
          <dd className="tabular text-right text-lg font-medium">
            {st.nextChange != null ? formatCountdown(st.nextChange - now) : '—'}
          </dd>
          <dt className="text-muted">Heure de New York</dt>
          <dd className="tabular text-right">{nyClock.format(now)}</dd>
          {st.session && (
            <>
              <dt className="text-muted">{open ? 'Séance du jour' : 'Prochaine séance'}</dt>
              <dd className="tabular text-right">
                {formatDateTime(st.session.open)} → {nyLocalClose(st.session.close)}
              </dd>
            </>
          )}
          {st.holidayToday && (
            <>
              <dt className="text-muted">Aujourd'hui</dt>
              <dd className="text-right text-warn">Férié : {st.holidayToday}</dd>
            </>
          )}
          {st.session?.earlyClose && (
            <>
              <dt className="text-muted">Séance écourtée</dt>
              <dd className="text-right text-warn">Clôture à 13 h (New York)</dd>
            </>
          )}
        </dl>
      )}
      <p className="mt-3 text-[11px] text-muted">
        Séance principale 9 h 30 – 16 h 00, heure de New York. Heures affichées dans votre fuseau.
        Source : calendrier officiel NYSE.
      </p>
    </Card>
  );
}

const localHm = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
function nyLocalClose(t: number) {
  return localHm.format(t);
}
