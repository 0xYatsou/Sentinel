import { useMemo } from 'react';
import { LIQUIDATION_WINDOWS, sumLiquidations, type LiquidationSum } from '@sentinel/core';
import {
  LIQUIDATION_COINS,
  LIQUIDATION_SOURCES,
  LIQUIDATION_SOURCE_LABEL,
  type LiquidationSource,
  type VenueLiquidations,
} from '@sentinel/adapters';
import { Card } from '../../ui/Card.tsx';
import { Columns } from '../../ui/Columns.tsx';
import { formatAmount, formatCompact, formatTime } from '../market/format.ts';
import { useLiquidations, type LiquidationKey, type LiquidationState } from './useLiquidations.ts';
import { useMarketLiquidations, type MarketLiquidations } from './useMarketLiquidations.ts';

const MINUTE = 60_000;
/** Écart toléré au début de la période : une tranche de Gate et un rafraîchissement. */
const SLACK = 7 * MINUTE;
/** Âge au-delà duquel un relevé de CoinBoss en panne cède la place au secours. */
const MAX_AGE = 5 * MINUTE;
const ZERO: LiquidationSum = { long: 0, short: 0, total: 0 };
const add = (a: LiquidationSum, b: LiquidationSum): LiquidationSum => ({
  long: a.long + b.long,
  short: a.short + b.short,
  total: a.total + b.total,
});

const money = (v: number) => formatCompact(v >= 1000 ? v : Math.round(v));
const keysOf = (coin: (typeof LIQUIDATION_COINS)[number]): LiquidationKey[] =>
  LIQUIDATION_SOURCES.map((s) => `${coin}:${s}` as const);

/** Somme d'une période : `undefined` pendant le relevé, `null` si aucune plateforme n'a répondu. */
type Sum = LiquidationSum | null | undefined;
const show = (sum: Sum, pick: keyof LiquidationSum) =>
  sum ? money(sum[pick]) : sum === null ? '–' : '…';

/** Une période prête à afficher, quelle que soit la source. */
interface PeriodView {
  rows: { name: string; sum: Sum }[];
  total: Sum;
  venues: { name: string; total: number }[];
}

const sumVenues = (rows: readonly VenueLiquidations[]): LiquidationSum =>
  rows.map((v) => ({ long: v.long, short: v.short, total: v.long + v.short })).reduce(add, ZERO);

/** Tout le marché : les quatre actifs suivis, puis le reste. */
function marketView({ all, coins }: MarketLiquidations['windows']['1h']): PeriodView {
  const total = sumVenues(all);
  const rows = LIQUIDATION_COINS.map((c) => ({ name: c, sum: sumVenues(coins[c] ?? []) }));
  const known = rows.map((r) => r.sum).reduce(add, ZERO);
  // Les lectures sont décalées d'un instant : un reste négatif vaut zéro.
  const long = Math.max(0, total.long - known.long);
  const short = Math.max(0, total.short - known.short);
  return {
    rows: [...rows, { name: 'Autres', sum: { long, short, total: long + short } }],
    total,
    venues: all.map((v) => ({ name: v.venue, total: v.long + v.short })),
  };
}

/** Secours : OKX et Gate, pour les quatre actifs suivis seulement. */
function fallbackView(
  { books, failed }: LiquidationState,
  now: number,
  ms: number,
): PeriodView & { short: string[] } {
  const settled = (k: LiquidationKey) => books[k] !== undefined || failed.includes(k);
  const sum = (keys: readonly LiquidationKey[]): Sum => {
    if (!keys.every(settled)) return undefined;
    const known = keys.flatMap((k) => books[k] ?? []);
    if (known.length === 0) return null;
    return known.map((b) => sumLiquidations(b.samples, now, ms)).reduce(add, ZERO);
  };
  return {
    rows: LIQUIDATION_COINS.map((c) => ({ name: c, sum: sum(keysOf(c)) })),
    total: sum(LIQUIDATION_COINS.flatMap(keysOf)),
    venues: LIQUIDATION_SOURCES.flatMap((s) => {
      const known = sum(LIQUIDATION_COINS.map((c) => `${c}:${s}` as const));
      return known ? [{ name: LIQUIDATION_SOURCE_LABEL[s], total: known.total }] : [];
    }),
    short: LIQUIDATION_COINS.filter((c) =>
      keysOf(c).some((k) => (books[k]?.since ?? 0) > now - ms + SLACK),
    ),
  };
}

const sourcesOf = (keys: readonly LiquidationKey[]) =>
  [...new Set(keys.map((k) => k.split(':')[1] as LiquidationSource))]
    .map((s) => LIQUIDATION_SOURCE_LABEL[s])
    .join(', ');

const LOADING: PeriodView = {
  rows: [...LIQUIDATION_COINS, 'Autres'].map((name) => ({ name, sum: undefined })),
  total: undefined,
  venues: [],
};

/** Positions liquidées sur 1 h, 12 h et 24 h : longs, shorts et total, sur tout le marché. */
export function LiquidationsCard({ now }: { now: number }) {
  const market = useMarketLiquidations();
  const { data } = market;
  const fallback = market.failed && (!data || now - data.at > MAX_AGE);
  const direct = useLiquidations(fallback);
  // À la minute : le total ne change pas chaque seconde.
  const minute = Math.ceil(now / MINUTE) * MINUTE;
  const periods = useMemo(
    () =>
      LIQUIDATION_WINDOWS.map((w) => ({
        ...w,
        short: [] as string[],
        ...(fallback
          ? fallbackView(direct, minute, w.ms)
          : data
            ? marketView(data.windows[w.id])
            : LOADING),
      })),
    [fallback, direct, data, minute],
  );
  const partial = periods.flatMap((p) =>
    p.short.length > 0 ? [`${p.short.join(', ')} sur ${p.label}`] : [],
  );
  const unit = fallback ? 'USDT' : 'USD';
  const updated = fallback ? direct.lastRun : (data?.at ?? null);

  return (
    <Card
      title="Liquidations"
      aside={
        <span className="text-xs text-muted">
          En {unit}. {updated ? `Mis à jour à ${formatTime(updated)}` : 'Lecture en cours…'}
        </span>
      }
      note={
        <p>
          Source : CoinBoss, qui additionne les flux publics des plateformes citées, toutes cryptos
          confondues, en périodes glissantes. Un long liquidé est une position acheteuse fermée de
          force par la plateforme. HTX est exclu : CoinBoss y compte chaque liquidation deux fois.
          Si CoinBoss ne répond plus, SENTINEL lit directement OKX et Gate. Relevé chaque minute.
        </p>
      }
    >
      <Columns
        label="Période affichée"
        columns={periods.map((p) => ({
          id: p.id,
          label: `Sur ${p.label}`,
          value: show(p.total, 'total'),
          content: <Period {...p} unit={unit} />,
        }))}
      />
      {fallback ? (
        <p role="status" className="mt-5 text-xs leading-relaxed text-warn">
          Total du marché indisponible : CoinBoss ne répond pas ou n’est plus à jour. Montants d’OKX
          et de Gate seulement, pour {LIQUIDATION_COINS.join(', ')}. Nouvel essai automatique.
        </p>
      ) : (
        <p className="mt-5 text-xs leading-relaxed text-muted">
          Total des plateformes suivies par CoinBoss. C’est un minimum : certaines plateformes, dont
          Binance, ne publient pas toutes leurs liquidations.
        </p>
      )}
      {!fallback && market.failed && (
        <p role="status" className="mt-2 text-xs text-warn">
          Dernier relevé en échec, montants précédents affichés. Nouvel essai automatique.
        </p>
      )}
      {partial.length > 0 && (
        <p role="status" className="mt-2 text-xs text-warn">
          Historique trop long pour être lu en entier : {partial.join(' ; ')}.
        </p>
      )}
      {fallback && direct.failed.length > 0 && (
        <p role="status" className="mt-2 text-xs text-warn">
          Plateforme sans réponse : {sourcesOf(direct.failed)}. Montants incomplets ou anciens.
        </p>
      )}
    </Card>
  );
}

function Period({
  label,
  rows,
  total,
  venues,
  unit,
}: PeriodView & { label: string; unit: string }) {
  const longShare = total && total.total > 0 ? total.long / total.total : null;
  return (
    <section aria-label={`Liquidations sur ${label}`}>
      <h3 className="text-sm text-muted">Sur {label}</h3>
      <p className="figure mt-0.5 text-2xl leading-8">
        {show(total, 'total')} <span className="text-sm font-normal text-muted">{unit}</span>
      </p>
      <div
        className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-line"
        aria-hidden="true"
      >
        {longShare !== null && (
          <>
            <div className="bg-mint" style={{ width: `${longShare * 100}%` }} />
            <div className="flex-1 bg-down" />
          </>
        )}
      </div>
      <p className="tabular mt-1 flex min-h-4 justify-between text-xs text-muted">
        {longShare !== null && (
          <>
            <span>Longs {formatAmount(longShare * 100, 1)} %</span>
            <span>Shorts {formatAmount((1 - longShare) * 100, 1)} %</span>
          </>
        )}
      </p>
      <table className="mt-3 w-full table-fixed text-sm">
        <caption className="sr-only">
          Liquidations sur {label}, en {unit}
        </caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="w-1/5 py-1.5 text-left font-normal">
              Actif
            </th>
            {['Long', 'Short', 'Total'].map((h) => (
              <th key={h} scope="col" className="py-1.5 text-right font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, sum }) => (
            <Row key={name} name={name} sum={sum} />
          ))}
        </tbody>
        <tfoot>
          <Row name="Total" sum={total} strong />
        </tfoot>
      </table>
      <p className="tabular mt-2 min-h-4 text-xs text-muted">
        {venues.map((v) => `${v.name} ${money(v.total)}`).join(', ')}
      </p>
    </section>
  );
}

function Row({ name, sum, strong = false }: { name: string; sum: Sum; strong?: boolean }) {
  return (
    <tr className={`border-t border-line/60 ${strong ? 'font-semibold' : ''}`}>
      <th scope="row" className="py-2 text-left font-semibold">
        {name}
      </th>
      <td className="tabular py-2 text-right text-mint">{show(sum, 'long')}</td>
      <td className="tabular py-2 text-right text-down">{show(sum, 'short')}</td>
      <td className="tabular py-2 text-right">{show(sum, 'total')}</td>
    </tr>
  );
}
