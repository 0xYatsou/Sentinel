import {
  EMA_WARMUP_BARS,
  closedCandles,
  type ExchangeId,
  type Interval,
  type MarketKind,
} from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Select } from '../../ui/Select.tsx';
import { formatCountdown, formatDateTime, formatPrice } from '../market/format.ts';
import { FEED_LABEL } from '../market/feedLabel.ts';
import { EXCHANGE_LABEL, EXCHANGE_ORDER, KIND_LABEL, KIND_ORDER } from '../market/sources.ts';
import type { MarketState } from '../market/useMarket.ts';
import { PriceChart } from './PriceChart.tsx';
import {
  INDICATORS,
  INDICATOR_COLOR,
  INDICATOR_LABEL,
  useIndicators,
  type IndicatorSet,
} from './useIndicators.ts';
import { LEVEL_GROUPS, LEVEL_GROUP_LABEL, useLevelGroups, useLevels } from './useLevels.ts';

const HEIGHTS: Record<number, string> = {
  1: 'h-[300px] md:h-[340px]',
  2: 'h-[360px] md:h-[460px]',
  3: 'h-[420px] md:h-[640px]',
};

/** Plus de hauteur quand RSI ou Stoch RSI ajoutent des panneaux. */
const HEIGHTS_WITH_PANES: Record<number, string> = {
  1: 'h-[420px] md:h-[460px]',
  2: 'h-[520px] md:h-[600px]',
  3: 'h-[580px] md:h-[760px]',
};

export function ChartCard({
  market,
  now,
  size,
  exchange,
  onExchange,
  onKind,
  onCoin,
  onInterval,
}: {
  market: MarketState;
  now: number;
  size: number;
  exchange: ExchangeId;
  onExchange: (e: ExchangeId) => void;
  onKind: (k: MarketKind) => void;
  onCoin: (c: string) => void;
  onInterval: (i: Interval) => void;
}) {
  const { candles, interval, coin, source } = market;
  const indicators = useIndicators();
  const groups = useLevelGroups();
  const levels = useLevels(
    source,
    coin,
    LEVEL_GROUPS.some((g) => groups.set[g]),
  );
  // Le VWAP est ancré sur la journée UTC : sans objet en bougies journalières.
  const vwapAvailable = interval !== '1d';
  const shown: IndicatorSet = { ...indicators.set, vwap: indicators.set.vwap && vwapAvailable };
  const lastClosed = closedCandles(candles, now).at(-1);
  const current = candles.at(-1);
  const closesIn = current && current.closeTime >= now ? current.closeTime + 1 - now : null;
  const instrument = source.instrument(coin);

  return (
    <Card
      title={`${coin} · ${KIND_LABEL[source.kind]} · ${EXCHANGE_LABEL[source.exchange]}`}
      aside={
        <div className="flex flex-wrap justify-end gap-2">
          <Select
            label="Exchange"
            options={EXCHANGE_ORDER}
            value={exchange}
            onChange={onExchange}
            format={(e) => EXCHANGE_LABEL[e]}
          />
          <Segmented
            label="Type de marché"
            options={KIND_ORDER}
            value={source.kind}
            onChange={onKind}
            format={(k) => KIND_LABEL[k]}
          />
          <Segmented label="Actif" options={source.coins} value={coin} onChange={onCoin} />
          <Segmented
            label="Intervalle"
            options={source.intervals}
            value={interval}
            onChange={onInterval}
          />
        </div>
      }
    >
      <div className="mb-2 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-xs text-muted">
        {current && (
          <span>
            Dernier échange{' '}
            <span className="tabular text-base font-medium text-text">
              {formatPrice(current.close)}
            </span>{' '}
            {instrument.quote}
          </span>
        )}
        {lastClosed && (
          <span>
            Dernière clôture {interval}{' '}
            <span className="tabular text-text">{formatPrice(lastClosed.close)}</span> ·{' '}
            {formatDateTime(lastClosed.closeTime + 1)}
          </span>
        )}
        {closesIn != null && (
          <span>
            Clôture dans <span className="tabular text-text">{formatCountdown(closesIn)}</span>
          </span>
        )}
        <span className="flex items-center gap-3">
          <span className="text-mint">EMA 9</span>
          <span className="text-warn">EMA 26</span>
        </span>
      </div>
      <div role="group" aria-label="Indicateurs" className="mb-2 flex flex-wrap gap-1.5">
        {INDICATORS.map((id) => {
          const disabled = id === 'vwap' && !vwapAvailable;
          const active = shown[id];
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              title={disabled ? 'VWAP de séance (00:00 UTC) : sans objet en 1d' : undefined}
              onClick={() => indicators.toggle(id)}
              className={`flex min-h-8 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors disabled:opacity-40 ${
                active
                  ? 'border-line bg-line/60 text-text'
                  : 'border-line text-muted hover:text-text'
              }`}
            >
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-3 rounded"
                style={{ backgroundColor: INDICATOR_COLOR[id] }}
              />
              {INDICATOR_LABEL[id]}
            </button>
          );
        })}
        <span aria-hidden="true" className="mx-1 w-px self-stretch bg-line" />
        {LEVEL_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={groups.set[g]}
            onClick={() => groups.toggle(g)}
            className={`min-h-8 rounded-md border px-2 text-[11px] font-medium transition-colors ${
              groups.set[g]
                ? 'border-line bg-line/60 text-text'
                : 'border-line text-muted hover:text-text'
            }`}
          >
            {LEVEL_GROUP_LABEL[g]}
          </button>
        ))}
      </div>
      <div
        className={(shown.rsi || shown.stochRsi ? HEIGHTS_WITH_PANES : HEIGHTS)[size] ?? HEIGHTS[2]}
      >
        {market.feed === 'error' && candles.length === 0 ? (
          <Pending>
            Source {source.label} indisponible : {market.error} Les autres cartes restent actives.
          </Pending>
        ) : (
          <PriceChart
            candles={candles}
            indicators={shown}
            levels={levels}
            levelGroups={groups.set}
            seriesKey={`${source.exchange}:${coin}:${interval}`}
            warmup={EMA_WARMUP_BARS}
          />
        )}
      </div>
      <p className="mt-2 text-[11px] text-muted">
        Source : {source.label} · {instrument.symbol}{' '}
        {source.kind === 'spot' ? 'spot' : 'perpétuel'} · prix du dernier échange en{' '}
        {instrument.quote} · flux {FEED_LABEL[market.feed]} · EMA sur clôtures, préchauffage de{' '}
        {EMA_WARMUP_BARS} bougies (EMA 50/200 affichées après 4 × leur période) · VWAP ancré à 00:00
        UTC, volume de cette plateforme · RSI de Wilder · niveaux : jour, semaine (lundi) et mois en
        UTC, bougies 1d de cette plateforme · graphique TradingView Lightweight Charts™
      </p>
    </Card>
  );
}
