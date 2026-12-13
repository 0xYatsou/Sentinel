import { fundingView, nextFundingTime } from '@sentinel/core';
import { hyperliquid } from '@sentinel/adapters';
import { Card, Pending } from '../../ui/Card.tsx';
import type { MarketState } from './useHyperliquidMarket.ts';
import {
  formatAmount,
  formatCompact,
  formatCountdown,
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

export function DerivativesCard({ market, now }: { market: MarketState; now: number }) {
  const { ctx, coin, lastRealizedFunding } = market;
  if (!ctx) {
    return (
      <Card title="Dérivés · Hyperliquid">
        <Pending>{market.error ?? 'Chargement du funding et de l’Open Interest…'}</Pending>
      </Card>
    );
  }
  const f = fundingView(ctx.funding, hyperliquid.HL_FUNDING_INTERVAL_HOURS);
  const nextPay = nextFundingTime(now, hyperliquid.HL_FUNDING_INTERVAL_HOURS);
  const change24h = ctx.prevDayPx > 0 ? ctx.markPx / ctx.prevDayPx - 1 : null;

  return (
    <Card title="Dérivés · Hyperliquid" aside={<span className="text-xs text-muted">USDC</span>}>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
        <Row
          label="Prix mark"
          value={formatPrice(ctx.markPx)}
          hint="Prix de marque utilisé pour la marge"
        />
        <Row
          label="Prix oracle (indice)"
          value={formatPrice(ctx.oraclePx)}
          hint="Indice agrégé de plusieurs places"
        />
        {change24h != null && (
          <Row
            label="Variation 24 h glissantes"
            value={formatPct(change24h)}
            tone={sign(change24h)}
            hint="Prix mark comparé au prix d’il y a 24 h (base : 24 h glissantes)"
          />
        )}
        <Row
          label="Funding estimé (1 h)"
          value={formatRate(f.rate)}
          tone={sign(f.rate)}
          hint="Taux natif Hyperliquid, payé chaque heure ; estimation pour l’heure en cours"
        />
        <Row
          label="Équivalent simple 8 h"
          value={formatRate(f.equivalent8h)}
          hint="Taux horaire × 8, sans capitalisation, pour comparer avec les plateformes à 8 h"
        />
        <Row label="Annualisé simple" value={formatRate(f.annualized, 2)} />
        <Row label="Prochain paiement" value={formatCountdown(nextPay - now)} />
        {lastRealizedFunding && (
          <Row
            label={`Dernier réalisé (${formatTime(lastRealizedFunding.time)})`}
            value={formatRate(lastRealizedFunding.rate)}
            tone={sign(lastRealizedFunding.rate)}
          />
        )}
        <Row
          label="Open Interest"
          value={`${formatAmount(ctx.openInterest, 2)} ${coin}`}
          hint="Positions ouvertes, en actif de base"
        />
        <Row
          label="Open Interest (valeur)"
          value={`${formatCompact(ctx.openInterest * ctx.markPx)} USDC`}
          hint="Open Interest × prix mark"
        />
        <Row label="Volume 24 h" value={`${formatCompact(ctx.dayNtlVlm)} USDC`} />
      </dl>
      <p className="mt-3 text-[11px] text-muted">
        Source : API publique Hyperliquid · {coin}-USDC perpétuel
        {market.lastUpdate ? ` · mis à jour à ${formatTime(market.lastUpdate)}` : ''}
      </p>
    </Card>
  );
}
