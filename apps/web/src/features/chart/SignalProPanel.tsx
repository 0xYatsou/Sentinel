import type { ReactNode } from 'react';
import {
  INTERVAL_LABEL,
  emaDisplayFrom,
  priceDigits,
  type Candle,
  type Confluence,
  type Interval,
  type SignalPro,
  type SignalProOptions,
} from '@sentinel/core';
import { formatDateTime } from '../market/format.ts';

const STATE_LABEL: Record<Confluence, string> = {
  up: 'Confluence haussière',
  down: 'Confluence baissière',
  none: 'Aucune confluence',
};
const STATE_CLASS: Record<Confluence, string> = {
  up: 'text-mint',
  down: 'text-down',
  none: 'text-muted',
};
const one = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
/** Écart de prix avec la précision du marché. */
const atPrecisionOf = (v: number, reference: number) => {
  const digits = priceDigits(reference);
  return v.toLocaleString('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
};

function Item({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="tabular text-sm text-text">{children}</dd>
    </div>
  );
}

/** Tableau de SignalPro : lecture de la dernière bougie clôturée, sans recommandation. */
export function SignalProPanel({
  signal,
  options,
  candles,
  quote,
  interval,
}: {
  signal: SignalPro;
  options: SignalProOptions;
  candles: readonly Candle[];
  quote: string;
  interval: Interval;
}) {
  const { last, starts } = signal;
  const closeOf = (i: number) => {
    const c = candles[i];
    return c ? formatDateTime(c.closeTime + 1) : '';
  };
  const begun = starts.at(-1);
  return (
    <section
      aria-label="SignalPro (confluence)"
      className="@container mt-3 border-t border-line/60 pt-3"
    >
      <h3 className="text-sm font-semibold">SignalPro (confluence)</h3>
      {last && (
        <p className="text-xs text-muted">
          Bougie {INTERVAL_LABEL[interval]} close à {closeOf(last.index)}
        </p>
      )}
      {last ? (
        <>
          <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 @xl:grid-cols-3 @4xl:grid-cols-6">
            <Item term="État">
              <span className={`font-semibold ${STATE_CLASS[last.state]}`}>
                {STATE_LABEL[last.state]}
              </span>
            </Item>
            <Item term="Tendance de fond">
              {last.trendUp ? 'Au-dessus' : 'En dessous'} de l’EMA {options.trend}
            </Item>
            <Item term={`RSI ${options.rsi}`}>{one(last.rsi)}</Item>
            <Item term="MACD">{last.macdAbove ? 'Au-dessus du signal' : 'Sous le signal'}</Item>
            <Item term={`ADX ${options.adx}`}>
              {one(last.adx)}, {last.diUp ? '+DI au-dessus' : '−DI au-dessus'}
            </Item>
            <Item term={`ATR ${options.atr}`}>
              {atPrecisionOf(last.atr, candles[last.index]?.close ?? last.atr)} {quote}
            </Item>
          </dl>
          {begun && (
            <p className="mt-2 text-xs text-muted">
              Dernier début : {STATE_LABEL[begun.state].toLowerCase()}, bougie close à{' '}
              {closeOf(begun.index)}.
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-xs text-muted">
          Historique insuffisant sur cet intervalle : il faut {emaDisplayFrom(options.trend)}{' '}
          bougies clôturées pour stabiliser l’EMA {options.trend}.
        </p>
      )}
    </section>
  );
}
