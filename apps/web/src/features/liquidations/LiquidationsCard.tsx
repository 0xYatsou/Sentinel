import { useMemo } from 'react';
import { LIQUIDATION_WINDOWS, sumLiquidations, type LiquidationSum } from '@sentinel/core';
import {
  LIQUIDATION_COINS,
  LIQUIDATION_SOURCES,
  LIQUIDATION_SOURCE_LABEL,
  type LiquidationSource,
} from '@sentinel/adapters';
import { Card } from '../../ui/Card.tsx';
import { formatAmount, formatCompact, formatTime } from '../market/format.ts';
import { useLiquidations, type LiquidationKey, type LiquidationState } from './useLiquidations.ts';

const MINUTE = 60_000;
/** Écart toléré au début de la période : une tranche de Gate et un rafraîchissement. */
const SLACK = 7 * MINUTE;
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

function summarize({ books, failed }: LiquidationState, now: number, ms: number) {
  const settled = (k: LiquidationKey) => books[k] !== undefined || failed.includes(k);
  const sum = (keys: readonly LiquidationKey[]): Sum => {
    if (!keys.every(settled)) return undefined;
    const known = keys.flatMap((k) => books[k] ?? []);
    if (known.length === 0) return null;
    return known.map((b) => sumLiquidations(b.samples, now, ms)).reduce(add, ZERO);
  };
  const coins = LIQUIDATION_COINS.map((coin) => ({ coin, sum: sum(keysOf(coin)) }));
  return {
    coins,
    total: sum(LIQUIDATION_COINS.flatMap(keysOf)),
    bySource: LIQUIDATION_SOURCES.map((s) => ({
      source: s,
      sum: sum(LIQUIDATION_COINS.map((c) => `${c}:${s}` as const)),
    })),
    short: LIQUIDATION_COINS.filter((c) =>
      keysOf(c).some((k) => (books[k]?.since ?? 0) > now - ms + SLACK),
    ),
  };
}

const sourcesOf = (keys: readonly LiquidationKey[]) =>
  [...new Set(keys.map((k) => k.split(':')[1] as LiquidationSource))]
    .map((s) => LIQUIDATION_SOURCE_LABEL[s])
    .join(', ');

/** Positions liquidées sur 1 h, 12 h et 24 h : longs, shorts et total, par actif. */
export function LiquidationsCard({ now }: { now: number }) {
  const state = useLiquidations();
  // À la minute : le total ne change pas chaque seconde.
  const minute = Math.ceil(now / MINUTE) * MINUTE;
  const periods = useMemo(
    () => LIQUIDATION_WINDOWS.map((w) => ({ ...w, ...summarize(state, minute, w.ms) })),
    [state, minute],
  );
  const partial = periods.flatMap((p) =>
    p.short.length > 0 ? [`${p.short.join(', ')} sur ${p.label}`] : [],
  );

  return (
    <Card
      title="Liquidations"
      aside={
        <span className="text-xs text-muted">
          En USDT.{' '}
          {state.lastRun ? `Mis à jour à ${formatTime(state.lastRun)}` : 'Lecture des 24 heures…'}
        </span>
      }
      note={
        <p>
          Perpétuels USDT de BTC, ETH, SOL et HYPE, en périodes glissantes. Un long liquidé est une
          position acheteuse fermée de force par la plateforme. OKX : chaque liquidation, au prix de
          faillite publié. Gate : totaux par tranches de 5 minutes, publiés avec quelques minutes de
          retard. Relevé chaque minute.
        </p>
      }
    >
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-3">
        {periods.map((p) => (
          <Period key={p.id} {...p} />
        ))}
      </div>
      <p className="mt-5 text-xs leading-relaxed text-muted">
        Montants minimums : OKX et Gate seulement, et OKX omet parfois des ordres pendant les
        rafales. Binance, Bybit, Bitget et Hyperliquid ne sont pas compris.
      </p>
      {partial.length > 0 && (
        <p role="status" className="mt-2 text-xs text-warn">
          Historique trop long pour être lu en entier, montants minimums : {partial.join(' ; ')}.
        </p>
      )}
      {state.failed.length > 0 && (
        <p role="status" className="mt-2 text-xs text-warn">
          Plateforme sans réponse : {sourcesOf(state.failed)}. Montants incomplets ou anciens,
          nouvel essai automatique.
        </p>
      )}
    </Card>
  );
}

function Period({
  label,
  coins,
  total,
  bySource,
}: ReturnType<typeof summarize> & { label: string }) {
  const longShare = total && total.total > 0 ? total.long / total.total : null;
  return (
    <section aria-label={`Liquidations sur ${label}`}>
      <h3 className="text-sm text-muted">Sur {label}</h3>
      <p className="figure mt-0.5 text-2xl leading-8">
        {show(total, 'total')} <span className="text-sm font-normal text-muted">USDT</span>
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
        <caption className="sr-only">Liquidations sur {label}, en USDT</caption>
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
          {coins.map(({ coin, sum }) => (
            <Row key={coin} name={coin} sum={sum} />
          ))}
        </tbody>
        <tfoot>
          <Row name="Total" sum={total} strong />
        </tfoot>
      </table>
      <p className="tabular mt-2 min-h-4 text-xs text-muted">
        {bySource
          .flatMap((s) =>
            s.sum ? [`${LIQUIDATION_SOURCE_LABEL[s.source]} ${money(s.sum.total)}`] : [],
          )
          .join(', ')}
      </p>
    </section>
  );
}

function Row({ name, sum, strong = false }: { name: string; sum: Sum; strong?: boolean }) {
  return (
    <tr className={`border-t border-line ${strong ? 'font-semibold' : ''}`}>
      <th scope="row" className="py-2 text-left font-semibold">
        {name}
      </th>
      <td className="tabular py-2 text-right text-mint">{show(sum, 'long')}</td>
      <td className="tabular py-2 text-right text-down">{show(sum, 'short')}</td>
      <td className="tabular py-2 text-right">{show(sum, 'total')}</td>
    </tr>
  );
}
