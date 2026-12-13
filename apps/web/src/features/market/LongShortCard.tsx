import type { Interval } from '@sentinel/core';
import type { binance } from '@sentinel/adapters';
import { Card, Pending } from '../../ui/Card.tsx';
import { formatAmount, formatDateTime } from './format.ts';
import { useBinanceRatios } from './useBinanceRatios.ts';

function Ratio({
  label,
  hint,
  r,
}: {
  label: string;
  hint: string;
  r: binance.LongShortRatio | null;
}) {
  if (!r) {
    return <div className="text-sm text-muted">{label} : non publié pour cette période.</div>;
  }
  const longPct = Math.round(r.longShare * 1000) / 10;
  return (
    <div title={hint}>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="tabular">{formatAmount(r.ratio, 2)}</span>
      </div>
      <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-down/60" aria-hidden="true">
        <div className="bg-mint" style={{ width: `${longPct}%` }} />
      </div>
      <div className="tabular mt-0.5 flex justify-between text-[11px] text-muted">
        <span>Longs {formatAmount(r.longShare * 100, 1)} %</span>
        <span>Shorts {formatAmount(r.shortShare * 100, 1)} %</span>
      </div>
    </div>
  );
}

/**
 * Ratios long/short publiés par Binance USDⓈ-M, toujours étiquetés comme tels :
 * jamais extrapolés au marché global.
 */
export function LongShortCard({
  coin,
  interval,
  chartExchange,
}: {
  coin: string;
  interval: Interval;
  chartExchange: string;
}) {
  const { data, error, loading } = useBinanceRatios(coin, interval);
  return (
    <Card
      title={`Ratio long/short · Binance USDⓈ-M`}
      aside={<span className="text-xs text-muted">{coin}USDT</span>}
    >
      {chartExchange !== 'binance' && (
        <p className="mb-3 rounded-md border border-line px-2.5 py-1.5 text-[11px] text-muted">
          Comparaison séparée : le graphique affiche Hyperliquid, ces ratios viennent de Binance
          seulement.
        </p>
      )}
      {error && !data ? (
        <Pending>Ratios indisponibles : {error}</Pending>
      ) : loading && !data ? (
        <Pending>Chargement des ratios…</Pending>
      ) : data ? (
        <div className="grid gap-3">
          <Ratio
            label="Tous les comptes (comptes)"
            hint="Part des comptes Binance nets acheteurs / vendeurs, tous utilisateurs"
            r={data.globalAccounts}
          />
          <Ratio
            label="Meilleurs traders (comptes)"
            hint="20 % des comptes avec la marge la plus élevée, comptés par compte"
            r={data.topAccounts}
          />
          <Ratio
            label="Meilleurs traders (positions)"
            hint="Mêmes comptes, pondérés par la taille des positions"
            r={data.topPositions}
          />
          <p className="text-[11px] text-muted">
            Source : statistiques publiques Binance, période {data.period}
            {data.globalAccounts ? `, publiée ${formatDateTime(data.globalAccounts.time)}` : ''}. Ne
            représente pas l’ensemble du marché.
          </p>
        </div>
      ) : null}
    </Card>
  );
}
