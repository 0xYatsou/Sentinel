import type { ReactNode } from 'react';
import {
  INTERVAL_LABEL,
  priceDigits,
  type Btc5m,
  type Btc5mOptions,
  type Candle,
  type Interval,
  type Quality,
  type RangeKind,
} from '@sentinel/core';
import { formatDateTime } from '../market/format.ts';

const RANGE: Record<RangeKind, string> = {
  london: 'range d’ouverture de Londres',
  newYork: 'range d’ouverture de New York',
  hour: 'range des dernières bougies',
};
const QUALITY: Record<Quality, string> = {
  gold: 'dorée ★',
  normal: 'filtres alignés',
  weak: 'un filtre manque',
};
const SESSION = { london: 'Londres', newYork: 'New York' } as const;

function Item({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="tabular text-sm text-text">{children}</dd>
    </div>
  );
}

/** Tableau de BTC5m : lecture de la dernière bougie de 5 min clôturée, sans recommandation. */
export function Btc5mPanel({
  btc5m,
  options,
  higherInterval,
  higherFailed,
  candles,
  quote,
  interval,
}: {
  /** `null` hors bougies de 5 min. */
  btc5m: Btc5m | null;
  options: Btc5mOptions;
  higherInterval: Interval;
  higherFailed: boolean;
  candles: readonly Candle[];
  quote: string;
  interval: Interval;
}) {
  const closeOf = (i: number) => {
    const c = candles[i];
    return c ? formatDateTime(c.closeTime + 1) : '';
  };
  const last = btc5m?.last;
  const signal = btc5m?.signals.at(-1);
  const price = candles.at(-1)?.close ?? 1;
  const size = (v: number) =>
    v.toLocaleString('fr-FR', {
      minimumFractionDigits: priceDigits(price),
      maximumFractionDigits: priceDigits(price),
    });
  return (
    <section
      aria-label="BTC5m (cassures et replis)"
      className="@container mt-3 border-t border-line/60 pt-3"
    >
      <h3 className="text-sm font-semibold">BTC5m (cassures et replis)</h3>
      {!btc5m ? (
        <p className="mt-1 text-xs text-warn">
          Prévu pour des bougies de 5 min : passe en 5m pour l’afficher (intervalle actuel :{' '}
          {INTERVAL_LABEL[interval]}).
        </p>
      ) : last ? (
        <>
          <p className="text-xs text-muted">Bougie 5 min close à {closeOf(last.index)}</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 @xl:grid-cols-3 @4xl:grid-cols-5">
            <Item term="Session">
              {last.session ? (
                <span className={last.session.phase === 'window' ? 'text-warn' : undefined}>
                  {SESSION[last.session.name]}
                  {last.session.phase === 'window' ? ' ★ fenêtre dorée' : ', range en formation'}
                </span>
              ) : (
                'Hors session'
              )}
            </Item>
            <Item term={`Tendance ${INTERVAL_LABEL[higherInterval]}`}>
              {higherFailed ? (
                <span className="text-warn">Indisponible</span>
              ) : last.higher ? (
                <span className={last.higher === 'up' ? 'text-mint' : 'text-down'}>
                  {last.higher === 'up' ? 'Haussière' : 'Baissière'}
                </span>
              ) : (
                'En attente'
              )}
            </Item>
            <Item term="Prix et VWAP">
              {last.aboveVwap === null ? '—' : last.aboveVwap ? 'Au-dessus' : 'En dessous'}
            </Item>
            <Item term="Volume">{last.volumeOk ? 'Au-dessus de sa moyenne' : 'Faible'}</Item>
            <Item term="Range">
              {size(last.rangeSize)} {quote},{' '}
              {last.rangeState === 'ok'
                ? 'taille correcte'
                : last.rangeState === 'small'
                  ? 'trop étroit'
                  : last.rangeState === 'large'
                    ? 'trop large'
                    : 'ATR en attente'}
              <span className="block text-xs text-muted">{RANGE[last.range]}</span>
            </Item>
          </dl>
          <p className="mt-2 text-xs text-muted">
            {signal
              ? `Dernier repère : ${signal.kind === 'breakout' ? `cassure ${signal.side === 'up' ? 'haussière' : 'baissière'}` : `repli ${signal.side === 'up' ? 'haussier' : 'baissier'}`} du ${RANGE[signal.range]}, ${QUALITY[signal.quality]}, bougie close à ${closeOf(signal.index)}.`
              : 'Aucune cassure ni repli dans l’historique affiché.'}
            {!options.weak && ' Repères pâles masqués.'}
          </p>
        </>
      ) : (
        <p className="mt-1 text-xs text-muted">Historique insuffisant.</p>
      )}
    </section>
  );
}
