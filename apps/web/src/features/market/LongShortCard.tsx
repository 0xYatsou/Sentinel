import { useState } from 'react';
import { EXCHANGE_NAMES, type ExchangeId, type Interval } from '@sentinel/core';
import {
  RATIO_EXCHANGES,
  isRatioExchange,
  type LongShortRatio,
  type RatioExchange,
} from '@sentinel/adapters';
import { Card, Pending } from '../../ui/Card.tsx';
import { Select } from '../../ui/Select.tsx';
import { formatAmount, formatDateTime } from './format.ts';
import { useLongShort } from './useLongShort.ts';

const KEY = 'sentinel.ratios.v1';

function storedSource(): RatioExchange {
  try {
    const v = localStorage.getItem(KEY);
    return v && isRatioExchange(v) ? v : 'binance';
  } catch {
    return 'binance';
  }
}

function Ratio({ label, hint, r }: { label: string; hint: string; r: LongShortRatio | null }) {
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
 * Ratios long/short publiés par la plateforme choisie, toujours étiquetés comme tels :
 * jamais extrapolés au marché global. Hyperliquid n'en publie pas.
 */
export function LongShortCard({
  coin,
  interval,
  chartExchange,
}: {
  coin: string;
  interval: Interval;
  chartExchange: ExchangeId;
}) {
  const [source, setSource] = useState<RatioExchange>(storedSource);
  const choose = (s: RatioExchange) => {
    setSource(s);
    try {
      localStorage.setItem(KEY, s);
    } catch {
      // Stockage indisponible : le choix vaut pour la session.
    }
  };
  const { data, error, loading } = useLongShort(source, coin, interval);
  const name = EXCHANGE_NAMES[source];
  const first = data?.rows.find((r) => r.value)?.value;
  return (
    <Card
      title={`Ratio long/short · ${name}`}
      aside={
        <Select
          label="Source des ratios"
          options={RATIO_EXCHANGES}
          value={source}
          onChange={choose}
          format={(e) => EXCHANGE_NAMES[e]}
        />
      }
    >
      {chartExchange !== source && (
        <p className="mb-3 rounded-md border border-line px-2.5 py-1.5 text-[11px] text-muted">
          Comparaison séparée : le graphique affiche {EXCHANGE_NAMES[chartExchange]}, ces ratios
          viennent de {name} seulement.
          {chartExchange === 'hyperliquid' ? ' Hyperliquid ne publie pas de ratio long/short.' : ''}
        </p>
      )}
      {error && !data ? (
        <Pending>Ratios indisponibles : {error}</Pending>
      ) : loading && !data ? (
        <Pending>Chargement des ratios…</Pending>
      ) : data ? (
        <div className="grid gap-3">
          {data.rows.map((row) => (
            <Ratio key={row.id} label={row.label} hint={row.hint} r={row.value} />
          ))}
          <p className="text-[11px] text-muted">
            Source : statistiques publiques {name}, {data.instrument}, période {data.period}
            {first ? `, publiée ${formatDateTime(first.time)}` : ''}. Ne représente pas l’ensemble
            du marché.
          </p>
        </div>
      ) : null}
    </Card>
  );
}
