import type { ReactNode } from 'react';
import {
  INTERVAL_LABEL,
  type Candle,
  type FiveMin,
  type FiveMinOptions,
  type Interval,
  type Side,
} from '@sentinel/core';
import { formatDateTime } from '../market/format.ts';

const TREND: Record<Side | 'none', string> = {
  up: 'Haussière',
  down: 'Baissière',
  none: 'Neutre',
};
const TREND_CLASS: Record<Side | 'none', string> = {
  up: 'text-mint',
  down: 'text-down',
  none: 'text-muted',
};

const durationLabel = (ms: number) =>
  ms >= 3_600_000 ? `${ms / 3_600_000} h` : `${ms / 60_000} min`;

function Item({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="tabular text-sm text-text">{children}</dd>
    </div>
  );
}

/** Tableau de 5Min : lecture de la dernière bougie de 5 min clôturée, sans recommandation. */
export function FiveMinPanel({
  fiveMin,
  options,
  candles,
  interval,
}: {
  /** `null` hors bougies de 5 min. */
  fiveMin: FiveMin | null;
  options: FiveMinOptions;
  candles: readonly Candle[];
  interval: Interval;
}) {
  const closeOf = (i: number) => {
    const c = candles[i];
    return c ? formatDateTime(c.closeTime + 1) : '';
  };
  const last = fiveMin?.last;
  const resumed = fiveMin?.signals.at(-1);
  return (
    <section
      aria-label="5Min (reprise après repli)"
      className="@container mt-3 border-t border-line/60 pt-3"
    >
      <h3 className="text-sm font-semibold">5Min (reprise après repli)</h3>
      {!fiveMin ? (
        <p className="mt-1 text-xs text-warn">
          Prévu pour des bougies de 5 min : passe en 5m pour l’afficher (intervalle actuel :{' '}
          {INTERVAL_LABEL[interval]}).
        </p>
      ) : last ? (
        <>
          <p className="text-xs text-muted">Bougie 5 min close à {closeOf(last.index)}</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 @xl:grid-cols-4">
            <Item term="Tendance 5 min">
              <span className={`font-semibold ${TREND_CLASS[last.trend]}`}>
                {TREND[last.trend]}
              </span>
            </Item>
            <Item term={`Tendance ${durationLabel(options.higherMs)}`}>
              {!options.higher ? (
                'Filtre désactivé'
              ) : last.higher ? (
                <span className={TREND_CLASS[last.higher]}>{TREND[last.higher]}</span>
              ) : (
                'Historique insuffisant'
              )}
            </Item>
            <Item term="Prix et VWAP">
              {last.aboveVwap === null ? '—' : last.aboveVwap ? 'Au-dessus' : 'En dessous'}
            </Item>
            <Item term={`RSI ${options.rsi}`}>
              {last.rsi.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}
            </Item>
          </dl>
          <p className="mt-2 text-xs text-muted">
            {resumed
              ? `Dernière reprise ${resumed.side === 'up' ? 'haussière' : 'baissière'} après repli : bougie close à ${closeOf(resumed.index)}.`
              : 'Aucune reprise après repli dans l’historique affiché.'}
          </p>
        </>
      ) : (
        <p className="mt-1 text-xs text-muted">
          Historique insuffisant : il faut au moins {4 * options.trend} bougies de 5 min clôturées.
        </p>
      )}
    </section>
  );
}
