import { useCallback, useState } from 'react';
import { fundingView } from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { originOf } from '../../ui/sheetTools.ts';
import { DerivativesDialog, type DerivativesSelection } from './DerivativesDialog.tsx';
import type { MarketState } from './useMarket.ts';
import {
  formatAmount,
  formatCompact,
  formatCountdown,
  formatDateTime,
  formatHour,
  formatPrice,
  formatRate,
  formatTime,
} from './format.ts';

function Row({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  tone?: 'up' | 'down' | undefined;
}) {
  const color = tone === 'up' ? 'text-mint' : tone === 'down' ? 'text-down' : 'text-text';
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="text-muted" title={hint}>
        {label}
      </dt>
      <dd className={`tabular text-right whitespace-nowrap ${color}`}>{value}</dd>
    </div>
  );
}

/** Chiffre qu'on vient chercher en premier, avec sa précision en dessous. */
function Figure({
  label,
  value,
  unit,
  foot,
  hint,
  tone,
  className,
}: {
  className?: string;
  label: string;
  value: string;
  unit?: string;
  foot?: string;
  hint?: string;
  tone?: 'up' | 'down' | undefined;
}) {
  const color = tone === 'up' ? 'text-mint' : tone === 'down' ? 'text-down' : 'text-text';
  return (
    <div title={hint} className={className}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd>
        <span className={`figure block text-xl leading-7 whitespace-nowrap ${color}`}>
          {value}
          {unit && <span className="text-xs font-normal text-muted"> {unit}</span>}
        </span>
        {foot && <span className="tabular block text-xs text-muted">{foot}</span>}
      </dd>
    </div>
  );
}

const sign = (v: number): 'up' | 'down' | undefined => (v > 0 ? 'up' : v < 0 ? 'down' : undefined);
const hours = (h: number) => `${h} h`;

export function DerivativesCard({ market, now }: { market: MarketState; now: number }) {
  const { snapshot: s, coin, realizedFunding, source } = market;
  const [selection, setSelection] = useState<DerivativesSelection | null>(null);
  const close = useCallback(() => setSelection(null), []);
  const open = (view: DerivativesSelection['view'], el: HTMLElement) =>
    setSelection({ view, source, coin, ...originOf(el) });
  const title = `Dérivés ${source.label}`;
  const q = source.quote;
  const { base, symbol } = source.instrument(coin);
  if (!source.derivatives) {
    return (
      <Card title={title}>
        <Pending>
          Marché spot : pas de funding, d’Open Interest ni de prix mark. Repasse en perpétuel pour
          les voir.
        </Pending>
      </Card>
    );
  }
  if (!s) {
    return (
      <Card title={title}>
        <Pending>{market.error ?? 'Chargement du funding et de l’Open Interest…'}</Pending>
      </Card>
    );
  }
  const f = fundingView(s.fundingRate, s.fundingIntervalHours);

  return (
    <Card title={title} aside={<span className="text-xs text-muted">{q}</span>}>
      <div className="@container">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 @md:grid-cols-3">
          <Figure
            className="@max-md:col-span-2"
            label={`Funding estimé (${hours(s.fundingIntervalHours)})`}
            value={formatRate(f.rate)}
            tone={sign(f.rate)}
            hint={`Taux natif ${source.label}, payé toutes les ${hours(s.fundingIntervalHours)} ; estimation de la période en cours`}
            foot={`${formatRate(f.annualized, 2)} annualisé simple`}
          />
          {s.openInterest != null && (
            <Figure
              label="Open Interest"
              value={formatCompact(s.openInterest * s.markPx)}
              unit={q}
              hint="Positions ouvertes × prix mark"
              foot={`${formatAmount(s.openInterest, 0)} ${base}`}
            />
          )}
          {s.volume24hQuote != null && (
            <Figure label="Volume 24 h" value={formatCompact(s.volume24hQuote)} unit={q} />
          )}
        </dl>
        <dl className="mt-4 grid gap-x-8 border-t border-line pt-2 text-sm @md:grid-cols-2">
          <Row
            label="Prix mark"
            value={formatPrice(s.markPx)}
            hint="Prix de marque utilisé pour la marge"
          />
          <Row
            label="Prix indice"
            value={formatPrice(s.indexPx)}
            hint="Indice agrégé de plusieurs places"
          />
          <Row label="Prochain paiement" value={formatCountdown(s.nextFundingTime - now)} />
          {realizedFunding && (
            <Row
              label={`Réalisé à ${formatHour(realizedFunding.time)}`}
              value={formatRate(realizedFunding.rate)}
              tone={sign(realizedFunding.rate)}
              hint={`Dernier funding payé, ${formatDateTime(realizedFunding.time)}`}
            />
          )}
          {s.fundingIntervalHours !== 8 && (
            <Row
              label="Équivalent simple 8 h"
              value={formatRate(f.equivalent8h)}
              hint="Taux natif ramené à 8 h, sans capitalisation, pour comparer les plateformes"
            />
          )}
        </dl>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <HistoryButton onClick={(el) => open('funding', el)}>Historique du funding</HistoryButton>
        <HistoryButton onClick={(el) => open('openInterest', el)}>
          Prix et Open Interest
        </HistoryButton>
      </div>
      <p className="mt-3 text-xs text-muted">
        Source : API publique {source.label}, {symbol} perpétuel ({q})
        {market.lastUpdate ? `, mis à jour à ${formatTime(market.lastUpdate)}` : ''}
      </p>
      <DerivativesDialog selection={selection} onClose={close} />
    </Card>
  );
}

function HistoryButton({
  onClick,
  children,
}: {
  onClick: (el: HTMLElement) => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(e) => onClick(e.currentTarget)}
      className="min-h-9 rounded-lg border border-line px-2.5 text-xs font-medium text-muted transition-colors hover:border-mint hover:text-text"
    >
      {children}
    </button>
  );
}
