import {
  EMA_WARMUP_BARS,
  INTERVAL_MS,
  PRIORITY_INTERVALS,
  closedCandles,
  type Interval,
} from '@sentinel/core';
import { hyperliquid } from '@sentinel/adapters';
import { Card, Pending } from '../../ui/Card.tsx';
import { PriceChart } from '../chart/PriceChart.tsx';
import { DerivativesCard } from '../market/DerivativesCard.tsx';
import { formatCountdown, formatDateTime, formatPrice } from '../market/format.ts';
import { FEED_LABEL } from '../market/feedLabel.ts';
import type { MarketState } from '../market/useHyperliquidMarket.ts';
import { NyseCard } from '../sessions/NyseCard.tsx';

interface TerminalProps {
  now: number;
  market: MarketState;
  onCoin: (c: string) => void;
  onInterval: (i: Interval) => void;
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex overflow-hidden rounded-lg border border-line"
    >
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          onClick={() => onChange(o)}
          className={`min-h-9 min-w-11 px-2.5 text-xs font-medium transition-colors ${
            o === value ? 'bg-mint/15 text-mint' : 'text-muted hover:text-text'
          }`}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/**
 * Disposition du cahier des charges : sessions et prochain événement empilés à gauche,
 * graphique large à droite, dérivés en dessous.
 */
export function Terminal({ now, market, onCoin, onInterval }: TerminalProps) {
  const { candles, interval, coin } = market;
  const closed = closedCandles(candles, now);
  const lastClosed = closed.at(-1);
  const current = candles.at(-1);
  const intervalMs = interval === '1M' ? null : INTERVAL_MS[interval];
  const closesIn = current && current.closeTime >= now ? current.closeTime + 1 - now : null;

  return (
    <main className="mx-auto grid max-w-[1920px] gap-3 p-3 md:p-4 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <div className="grid content-start gap-3">
        <NyseCard now={now} />
        <Card title="Prochain événement">
          <Pending>
            Calendrier macro officiel (CPI, NFP, FOMC…) : branchement prévu à l'étape 5.
          </Pending>
        </Card>
      </div>

      <div className="grid min-w-0 content-start gap-3">
        <Card
          title={`${coin} · Perpétuel · Hyperliquid`}
          aside={
            <div className="flex flex-wrap justify-end gap-2">
              <Segmented
                label="Actif"
                options={hyperliquid.HL_PERPS}
                value={coin as hyperliquid.HlPerp}
                onChange={onCoin}
              />
              <Segmented
                label="Intervalle"
                options={PRIORITY_INTERVALS}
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
                USDC
              </span>
            )}
            {lastClosed && (
              <span>
                Dernière clôture {interval}{' '}
                <span className="tabular text-text">{formatPrice(lastClosed.close)}</span> ·{' '}
                {formatDateTime(lastClosed.closeTime + 1)}
              </span>
            )}
            {closesIn != null && intervalMs && (
              <span>
                Clôture dans <span className="tabular text-text">{formatCountdown(closesIn)}</span>
              </span>
            )}
            <span className="flex items-center gap-3">
              <span className="text-mint">EMA 9</span>
              <span className="text-warn">EMA 26</span>
            </span>
          </div>
          <div className="h-[360px] md:h-[460px]">
            {market.feed === 'error' && candles.length === 0 ? (
              <Pending>
                Source Hyperliquid indisponible : {market.error}. Les autres cartes restent actives
                ; nouvelle tentative au prochain changement d'actif ou d'intervalle.
              </Pending>
            ) : (
              <PriceChart
                candles={candles}
                seriesKey={`${coin}:${interval}`}
                warmup={EMA_WARMUP_BARS}
              />
            )}
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Source : Hyperliquid · {coin}-USDC perpétuel · prix du dernier échange · flux{' '}
            {FEED_LABEL[market.feed]} · EMA sur clôtures, préchauffage de {EMA_WARMUP_BARS} bougies
            · graphique TradingView Lightweight Charts™
          </p>
        </Card>
        <DerivativesCard market={market} now={now} />
      </div>
    </main>
  );
}
