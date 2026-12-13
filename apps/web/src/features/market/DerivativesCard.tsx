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
  formatPct,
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
    <>
      <dt className="text-muted" title={hint}>
        {label}
      </dt>
      <dd className={`tabular text-right ${color}`}>{value}</dd>
    </>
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
  const title = `Dérivés · ${source.label}`;
  const q = source.quote;
  if (!source.derivatives) {
    return (
      <Card title={`Dérivés · ${source.label}`}>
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
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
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
        {s.change24h != null && (
          <Row
            label="Variation 24 h glissantes"
            value={formatPct(s.change24h)}
            tone={sign(s.change24h)}
            hint={`Base : ${s.change24hBasis}`}
          />
        )}
        <Row
          label={`Funding estimé (${hours(s.fundingIntervalHours)})`}
          value={formatRate(f.rate)}
          tone={sign(f.rate)}
          hint={`Taux natif ${source.label}, payé toutes les ${hours(s.fundingIntervalHours)} ; estimation de la période en cours`}
        />
        {s.fundingIntervalHours !== 8 && (
          <Row
            label="Équivalent simple 8 h"
            value={formatRate(f.equivalent8h)}
            hint="Taux natif ramené à 8 h, sans capitalisation, pour comparer les plateformes"
          />
        )}
        <Row label="Annualisé simple" value={formatRate(f.annualized, 2)} />
        <Row label="Prochain paiement" value={formatCountdown(s.nextFundingTime - now)} />
        {realizedFunding && (
          <Row
            label={`Dernier réalisé (${formatDateTime(realizedFunding.time)})`}
            value={formatRate(realizedFunding.rate)}
            tone={sign(realizedFunding.rate)}
          />
        )}
        {s.openInterest != null && (
          <>
            <Row
              label="Open Interest"
              value={`${formatAmount(s.openInterest, 2)} ${coin}`}
              hint="Positions ouvertes, en actif de base"
            />
            <Row
              label="Open Interest (valeur)"
              value={`${formatCompact(s.openInterest * s.markPx)} ${q}`}
              hint="Open Interest × prix mark"
            />
          </>
        )}
        {s.volume24hQuote != null && (
          <Row label="Volume 24 h" value={`${formatCompact(s.volume24hQuote)} ${q}`} />
        )}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <HistoryButton onClick={(el) => open('funding', el)}>Historique du funding</HistoryButton>
        <HistoryButton onClick={(el) => open('openInterest', el)}>
          Prix et Open Interest
        </HistoryButton>
      </div>
      <p className="mt-3 text-[11px] text-muted">
        Source : API publique {source.label} · {source.instrument(coin).symbol} perpétuel ({q})
        {market.lastUpdate ? ` · mis à jour à ${formatTime(market.lastUpdate)}` : ''}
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
