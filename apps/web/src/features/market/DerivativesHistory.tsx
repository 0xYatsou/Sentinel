import { memo, use, useMemo, useState, type ReactNode } from 'react';
import {
  OI_HISTORY_EXCHANGES,
  hasOiHistory,
  type MarketSource,
  type OiHistoryExchange,
} from '@sentinel/adapters';
import { fundingSummary, type FundingPayment, type PriceOiPoint } from '@sentinel/core';
import { Segmented } from '../../ui/Segmented.tsx';
import { Card, Pending } from '../../ui/Card.tsx';
import { PanelShown } from '../../ui/inPanel.ts';
import { MINI_COLORS } from '../../ui/miniChart.ts';
import { DerivativesChart, type PlotSeries } from './DerivativesChart.tsx';
import {
  formatAmount,
  formatDateTime,
  formatPct,
  formatPrice,
  formatRate,
  formatSigned,
} from './format.ts';
import { EXCHANGE_LABEL } from './sources.ts';
import {
  OI_SAMPLES,
  PERIODS,
  useFundingHistory,
  usePriceOi,
  type History,
  type Period,
} from './useDerivativesHistory.ts';

const PERIOD_LABEL: Record<Period, string> = { '7d': '7 jours', '30d': '30 jours' };

interface ViewProps {
  source: MarketSource;
  coin: string;
}

const NO_PAYMENTS: readonly FundingPayment[] = [];
const NO_POINTS: readonly PriceOiPoint[] = [];

const tone = (v: number) => (v > 0 ? 'text-mint' : v < 0 ? 'text-down' : 'text-muted');
const axisRate = (v: number) => `${formatSigned(v * 100, 4)} %`;
const axisPct = (v: number) => `${formatSigned(v * 100, 1)} %`;

function whoPaid(total: number): string {
  if (total > 0) return 'les longs ont payé les shorts';
  return total < 0 ? 'les shorts ont payé les longs' : 'équilibre';
}

/** Taux réalisés du marché affiché par le graphique. */
export const FundingHistoryCard = memo(function FundingHistoryCard(props: ViewProps) {
  return props.source.derivatives ? (
    <FundingView {...props} />
  ) : (
    <Spot title="Historique du funding" what="de funding" />
  );
});

/** Prix et Open Interest, en variation depuis le début de la période. */
export const OpenInterestCard = memo(function OpenInterestCard(props: ViewProps) {
  return props.source.derivatives ? (
    <OpenInterestView {...props} />
  ) : (
    <Spot title="Prix et Open Interest" what="d’Open Interest" />
  );
});

function Spot({ title, what }: { title: string; what: string }) {
  return (
    <Card title={title}>
      <Pending>Marché spot : pas {what}. Repasse le graphique en perpétuel pour le voir.</Pending>
    </Card>
  );
}

function FundingView({ source, coin }: ViewProps) {
  const shown = use(PanelShown);
  const [period, setPeriod] = useState<Period>('7d');
  const [hover, setHover] = useState<number | null>(null);
  const history = useFundingHistory(source.exchange, coin, period, shown);
  const { state } = history;
  const rows = state.status === 'ready' ? state.data : NO_PAYMENTS;
  const summary = useMemo(() => fundingSummary(rows), [rows]);
  const times = useMemo(() => rows.map((r) => r.time), [rows]);
  const series = useMemo<PlotSeries[]>(
    () => [{ kind: 'bars', color: MINI_COLORS.mint, values: rows.map((r) => r.rate) }],
    [rows],
  );
  const first = rows[0];
  const point = hover === null ? null : rows[hover];

  let headline: ReactNode = null;
  if (point) {
    headline = (
      <Headline value={formatRate(point.rate)} tone={tone(point.rate)}>
        payé {formatDateTime(point.time)}
      </Headline>
    );
  } else if (summary && first) {
    headline = (
      <Headline value={formatRate(summary.total)} tone={tone(summary.total)}>
        cumulé depuis {formatDateTime(first.time)} : {whoPaid(summary.total)}
      </Headline>
    );
  }

  return (
    <Layout
      title={`Funding payé, ${source.instrument(coin).base} perpétuel sur ${source.label}`}
      headline={headline}
      history={history}
      empty={rows.length < 2}
      chart={
        <DerivativesChart
          times={times}
          series={series}
          label={`Taux de funding réalisés de ${source.instrument(coin).base} sur ${source.label}. Le résumé suit le graphique.`}
          format={axisRate}
          onHover={setHover}
        />
      }
      controls={
        <PeriodPicker
          value={period}
          onChange={(p) => {
            setHover(null);
            setPeriod(p);
          }}
        />
      }
      stats={
        summary && (
          <>
            <Stat name="Moyenne ramenée à 8 h">{formatRate(summary.average8h)}</Stat>
            <Stat name="Plus bas" at={summary.min.time}>
              {formatRate(summary.min.rate)}
            </Stat>
            <Stat name="Plus haut" at={summary.max.time}>
              {formatRate(summary.max.rate)}
            </Stat>
            <Stat name="Payés par les longs">
              {formatAmount(summary.positiveShare * 100, 0)} % des {rows.length} paiements
            </Stat>
          </>
        )
      }
      note={`Taux réalisés publiés par ${source.label}, à leur période native : une barre par paiement. Le cumul est une somme simple, pour une position de taille constante. Le taux estimé de la période en cours n’y figure pas.`}
    />
  );
}

function OpenInterestView({ source, coin }: ViewProps) {
  const shown = use(PanelShown);
  const own = hasOiHistory(source.exchange) ? source.exchange : null;
  // Le choix vaut pour la plateforme du graphique : en changer revient à son propre historique.
  const [picked, setPicked] = useState<{ chart: string; exchange: OiHistoryExchange } | null>(null);
  const exchange =
    picked?.chart === source.exchange ? picked.exchange : (own ?? ('binance' as const));
  const [period, setPeriod] = useState<Period>('7d');
  const [hover, setHover] = useState<number | null>(null);
  const history = usePriceOi(exchange, coin, period, shown);
  const { state } = history;
  const points = state.status === 'ready' ? state.data : NO_POINTS;
  const times = useMemo(() => points.map((p) => p.time), [points]);
  const series = useMemo<PlotSeries[]>(
    () => [
      { kind: 'line', color: MINI_COLORS.mint, values: points.map((p) => p.priceChange) },
      { kind: 'line', color: MINI_COLORS.warn, values: points.map((p) => p.oiChange) },
    ],
    [points],
  );
  const first = points[0];
  const point = (hover === null ? null : points[hover]) ?? points.at(-1);
  const { count, interval } = OI_SAMPLES[period];
  const platform = EXCHANGE_LABEL[exchange];
  const coverage = first
    ? ` ${points.length} relevés communs sur ${count} demandés, un ${interval === '1h' ? 'par heure' : 'toutes les 4 h'}.`
    : '';

  return (
    <Layout
      title={`Prix et Open Interest, ${coin} perpétuel sur ${platform}`}
      headline={
        point &&
        first && (
          <>
            <dl className="tabular mt-2 grid grid-cols-2 gap-x-6 sm:flex sm:gap-x-10">
              <Reading
                name="Prix"
                color={MINI_COLORS.mint}
                change={point.priceChange}
                value={`${formatPrice(point.price)} USDT`}
              />
              <Reading
                name="Open Interest"
                color={MINI_COLORS.warn}
                change={point.oiChange}
                value={`${formatAmount(point.openInterest, 0)} ${coin}`}
              />
            </dl>
            <p className="tabular mt-1 min-h-5 text-sm text-muted">
              {formatDateTime(point.time)}, variation depuis {formatDateTime(first.time)}
            </p>
          </>
        )
      }
      history={history}
      empty={points.length < 2}
      chart={
        <DerivativesChart
          times={times}
          series={series}
          label={`Variations du prix et de l’Open Interest de ${coin} sur ${platform}, en pourcentage depuis le début de la période.`}
          format={axisPct}
          onHover={setHover}
        />
      }
      controls={
        <>
          <Segmented
            label="Plateforme"
            options={OI_HISTORY_EXCHANGES}
            value={exchange}
            onChange={(e) => {
              setHover(null);
              setPicked({ chart: source.exchange, exchange: e });
            }}
            format={(e) => EXCHANGE_LABEL[e]}
          />
          <PeriodPicker
            value={period}
            onChange={(p) => {
              setHover(null);
              setPeriod(p);
            }}
          />
        </>
      }
      warning={
        own
          ? null
          : `${EXCHANGE_LABEL[source.exchange]} ne publie pas d’historique d’Open Interest. Ces chiffres viennent d’une autre plateforme, en USDT, et ne décrivent pas ${EXCHANGE_LABEL[source.exchange]}.`
      }
      note={`Deux variations en pourcentage, seule unité commune. Open Interest en ${coin}, donc sans l’effet du prix. Chaque relevé est associé au dernier échange de la même plateforme à la même heure.${coverage} Une seule plateforme, pas le marché entier.`}
    />
  );
}

function Layout({
  title,
  headline,
  history: { state, failed, retry },
  empty,
  chart,
  controls,
  stats,
  warning,
  note,
}: {
  title: string;
  headline: ReactNode;
  history: History<unknown>;
  empty: boolean;
  chart: ReactNode;
  controls: ReactNode;
  stats?: ReactNode;
  warning?: string | null;
  note: string;
}) {
  const shown = use(PanelShown);
  return (
    <Card title={title} note={<p>{note}</p>}>
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        {/* Hauteur réservée : le graphique ne bouge pas pendant un chargement. */}
        <div className="min-h-[5.75rem] min-w-0">
          <h3 className="text-sm text-muted">{title}</h3>
          {headline}
        </div>
        <div className="flex flex-wrap gap-2">{controls}</div>
      </div>
      {warning && <p className="mt-2 text-xs leading-relaxed text-warn">{warning}</p>}
      <div className="mt-3 h-64 lg:h-80">
        {state.status === 'ready' && !empty ? (
          // Un graphique créé dans un onglet masqué n'aurait pas de largeur.
          shown && chart
        ) : (
          <div
            role="status"
            className="grid h-full place-items-center text-center text-sm text-muted"
          >
            {state.status === 'loading' && 'Chargement de l’historique…'}
            {state.status === 'ready' && 'La plateforme n’a pas renvoyé assez de relevés.'}
            {state.status === 'error' && (
              <div>
                <p className="max-w-sm">{state.message}</p>
                <button
                  type="button"
                  onClick={retry}
                  className="mt-3 min-h-11 rounded-lg border border-line px-4 text-text transition-colors hover:border-mint"
                >
                  Réessayer
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {stats && (
        <dl className="tabular mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4 text-xs sm:grid-cols-4">
          {stats}
        </dl>
      )}
      {failed && state.status === 'ready' && (
        <p role="status" className="mt-3 text-xs text-warn">
          Dernière actualisation en échec, relevés précédents affichés. Nouvel essai automatique.
        </p>
      )}
    </Card>
  );
}

function Headline({ value, tone, children }: { value: string; tone: string; children: ReactNode }) {
  return (
    <>
      <p className={`figure mt-0.5 text-2xl leading-8 ${tone}`}>{value}</p>
      <p className="tabular mt-1 min-h-5 text-sm text-muted">{children}</p>
    </>
  );
}

/** Légende et valeur à la fois : le trait porte l'identité, le texte garde sa couleur. */
function Reading({
  name,
  color,
  change,
  value,
}: {
  name: string;
  color: string;
  change: number;
  value: string;
}) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-xs text-muted">
        <span
          aria-hidden="true"
          className="inline-block h-0.5 w-4 rounded"
          style={{ backgroundColor: color }}
        />
        {name}
      </dt>
      <dd className="mt-0.5">
        <span className="figure text-2xl">{formatPct(change)}</span>{' '}
        <span className="text-sm whitespace-nowrap text-muted max-sm:block">{value}</span>
      </dd>
    </div>
  );
}

function Stat({ name, at, children }: { name: string; at?: number; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{name}</dt>
      <dd className="mt-0.5 text-sm">
        {children}
        {at !== undefined && <span className="block text-xs text-muted">{formatDateTime(at)}</span>}
      </dd>
    </div>
  );
}

function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <Segmented
      label="Période affichée"
      options={PERIODS}
      value={value}
      onChange={onChange}
      format={(p) => PERIOD_LABEL[p]}
    />
  );
}
