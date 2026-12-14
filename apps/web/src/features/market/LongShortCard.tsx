import { use, useState } from 'react';
import { EXCHANGE_NAMES, type ExchangeId, type Interval } from '@sentinel/core';
import {
  RATIO_EXCHANGES,
  isRatioExchange,
  type LongShortRatio,
  type RatioExchange,
} from '@sentinel/adapters';
import { Card, Pending } from '../../ui/Card.tsx';
import { PanelShown } from '../../ui/inPanel.ts';
import { Segmented } from '../../ui/Segmented.tsx';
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
        <span className="figure text-2xl">{formatAmount(r.ratio, 2)}</span>
      </div>
      <div className="mt-1 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        <div className="bg-mint" style={{ width: `${longPct}%` }} />
        <div className="flex-1 bg-down" />
      </div>
      <div className="tabular mt-0.5 flex justify-between text-xs text-muted">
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
  const name = EXCHANGE_NAMES[source];
  // Marché propre à Hyperliquid (action, indice, lot de 1 000 jetons) : aucun équivalent ailleurs.
  const comparable = /^[A-Z0-9]+$/.test(coin);
  const title = `Ratio long/short, ${coin} perpétuel sur ${name}`;
  return (
    <Card title={title}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <h3 className="text-sm text-muted">{title}</h3>
        <Segmented
          label="Source des ratios"
          options={RATIO_EXCHANGES}
          value={source}
          onChange={choose}
          format={(e) => EXCHANGE_NAMES[e]}
        />
      </div>
      {comparable ? (
        <Ratios source={source} coin={coin} interval={interval} chartExchange={chartExchange} />
      ) : (
        <Pending>
          Ce marché n’existe que sur Hyperliquid, qui ne publie pas de ratio long/short.
        </Pending>
      )}
    </Card>
  );
}

function Ratios({
  source,
  coin,
  interval,
  chartExchange,
}: {
  source: RatioExchange;
  coin: string;
  interval: Interval;
  chartExchange: ExchangeId;
}) {
  const { data, error, loading } = useLongShort(source, coin, interval, use(PanelShown));
  const name = EXCHANGE_NAMES[source];
  const first = data?.rows.find((r) => r.value)?.value;
  return (
    <>
      {chartExchange !== source && (
        <p className="mb-4 text-xs leading-relaxed text-muted">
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
        <>
          <div className="grid gap-x-10 gap-y-5 lg:grid-cols-3">
            {data.rows.map((row) => (
              <Ratio key={row.id} label={row.label} hint={row.hint} r={row.value} />
            ))}
          </div>
          <p className="mt-5 text-xs text-muted">
            Source : statistiques publiques {name}, {data.instrument}, période {data.period}
            {first ? `, publiée ${formatDateTime(first.time)}` : ''}. Ne représente pas l’ensemble
            du marché.
          </p>
        </>
      ) : null}
    </>
  );
}
