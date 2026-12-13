import { EMA_WARMUP_BARS, closedCandles, type ExchangeId, type Interval } from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Select } from '../../ui/Select.tsx';
import { formatCountdown, formatDateTime, formatPrice } from '../market/format.ts';
import { FEED_LABEL } from '../market/feedLabel.ts';
import { EXCHANGE_LABEL, EXCHANGE_ORDER } from '../market/sources.ts';
import type { MarketState } from '../market/useMarket.ts';
import { PriceChart } from './PriceChart.tsx';

const HEIGHTS: Record<number, string> = {
  1: 'h-[300px] md:h-[340px]',
  2: 'h-[360px] md:h-[460px]',
  3: 'h-[420px] md:h-[640px]',
};

export function ChartCard({
  market,
  now,
  size,
  exchange,
  onExchange,
  onCoin,
  onInterval,
}: {
  market: MarketState;
  now: number;
  size: number;
  exchange: ExchangeId;
  onExchange: (e: ExchangeId) => void;
  onCoin: (c: string) => void;
  onInterval: (i: Interval) => void;
}) {
  const { candles, interval, coin, source } = market;
  const lastClosed = closedCandles(candles, now).at(-1);
  const current = candles.at(-1);
  const closesIn = current && current.closeTime >= now ? current.closeTime + 1 - now : null;
  const instrument = source.instrument(coin);

  return (
    <Card
      title={`${coin} · Perpétuel · ${source.label}`}
      aside={
        <div className="flex flex-wrap justify-end gap-2">
          <Select
            label="Exchange"
            options={EXCHANGE_ORDER}
            value={exchange}
            onChange={onExchange}
            format={(e) => EXCHANGE_LABEL[e]}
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
      <div className={HEIGHTS[size] ?? HEIGHTS[2]}>
        {market.feed === 'error' && candles.length === 0 ? (
          <Pending>
            Source {source.label} indisponible : {market.error} Les autres cartes restent actives.
          </Pending>
        ) : (
          <PriceChart
            candles={candles}
            seriesKey={`${source.exchange}:${coin}:${interval}`}
            warmup={EMA_WARMUP_BARS}
          />
        )}
      </div>
      <p className="mt-2 text-[11px] text-muted">
        Source : {source.label} · {instrument.symbol} perpétuel · prix du dernier échange en{' '}
        {instrument.quote} · flux {FEED_LABEL[market.feed]} · EMA sur clôtures, préchauffage de{' '}
        {EMA_WARMUP_BARS} bougies · graphique TradingView Lightweight Charts™
      </p>
    </Card>
  );
}
