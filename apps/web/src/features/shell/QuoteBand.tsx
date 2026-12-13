import { useEffect, useState, type ReactNode } from 'react';
import { hyperliquid } from '@sentinel/adapters';
import type { DailyMarkets, LiveMarkets } from '@sentinel/adapters/markets';
import { DAILY_SERIES, type DailySeriesId } from '@sentinel/core';
import {
  formatAmount,
  formatDateTime,
  formatDay,
  formatPct,
  formatPrice,
} from '../market/format.ts';
import { formatChange } from '../markets/indicators.ts';

const REFRESH_MS = 10_000;
/** Au-delà, un prix non rafraîchi est signalé. */
const STALE_MS = 60_000;

interface Quote {
  coin: string;
  price: number;
  change: number | null;
}

/** Prix mark des quatre perpétuels Hyperliquid, en une seule requête. */
function useCryptoQuotes() {
  const [state, setState] = useState<{ quotes: Quote[]; at: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      if (document.hidden) return;
      try {
        const all = await hyperliquid.fetchAssetContexts({ signal: controller.signal });
        const quotes = hyperliquid.HL_PERPS.flatMap((coin) => {
          const c = all.get(coin);
          if (!c) return [];
          return [
            { coin, price: c.markPx, change: c.prevDayPx > 0 ? c.markPx / c.prevDayPx - 1 : null },
          ];
        });
        if (!controller.signal.aborted) setState({ quotes, at: Date.now() });
      } catch {
        // Source muette : les derniers prix restent affichés, puis sont signalés comme anciens.
      }
    };
    void load();
    const id = setInterval(() => void load(), REFRESH_MS);
    const onVisible = () => void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return state;
}

const DAILY: readonly DailySeriesId[] = ['sp500', 'nasdaq100', 'vix', 'us10y', 'wti'];
const tone = (v: number) => (v > 0 ? 'text-mint' : v < 0 ? 'text-down' : 'text-muted');

/**
 * Bandeau de cotations. Les cryptos sont des boutons : elles choisissent l'actif du graphique.
 * Chaque valeur garde sa devise, son origine et, hors direct, sa date.
 */
export function QuoteBand({
  coin,
  coins,
  onCoin,
  now,
  live,
  daily,
}: {
  coin: string;
  coins: readonly string[];
  onCoin: (c: string) => void;
  now: number;
  live: LiveMarkets | null;
  daily: DailyMarkets | null;
}) {
  const crypto = useCryptoQuotes();
  const stale = crypto !== null && now - crypto.at > STALE_MS;

  return (
    <div
      role="region"
      aria-label="Cotations. Cryptos : prix mark Hyperliquid en USDC, variation sur 24 heures glissantes."
      className="band border-b border-line"
    >
      <div className="mx-auto flex max-w-[1920px] snap-x items-stretch overflow-x-auto px-1">
        {hyperliquid.HL_PERPS.map((c) => {
          const q = crypto?.quotes.find((x) => x.coin === c);
          const active = c === coin;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={active}
              disabled={!coins.includes(c)}
              title={
                coins.includes(c)
                  ? `Afficher ${c}. Prix mark Hyperliquid, USDC`
                  : `${c} n’est pas disponible sur ce marché`
              }
              onClick={() => onCoin(c)}
              className={`relative shrink-0 snap-start px-3 py-2.5 text-left transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full disabled:cursor-default min-[1600px]:px-4 min-[1600px]:after:inset-x-4 ${
                active ? 'after:bg-mint' : 'hover:bg-panel'
              }`}
            >
              <Item
                name={c}
                strong={active}
                value={q ? formatPrice(q.price) : '…'}
                unit="USDC"
                foot={
                  stale && crypto ? (
                    <span className="text-warn">figé {formatDateTime(crypto.at)}</span>
                  ) : q && q.change !== null ? (
                    <span className={tone(q.change)}>{formatPct(q.change)}</span>
                  ) : null
                }
              />
            </button>
          );
        })}
        <span aria-hidden="true" className="mx-2 my-3 w-px shrink-0 bg-line" />
        {live?.gold && (
          <div className="shrink-0 px-3 py-2.5 min-[1600px]:px-4">
            <Item
              name="Or"
              value={formatAmount(live.gold.price)}
              unit="USD/once"
              foot={formatDateTime(live.gold.time)}
            />
          </div>
        )}
        {DAILY.map((id) => {
          const q = daily?.quotes.find((x) => x.id === id);
          if (!q) return null;
          const meta = DAILY_SERIES[id];
          return (
            <div key={id} className="shrink-0 px-3 py-2.5 min-[1600px]:px-4">
              <Item
                name={meta.label}
                value={formatAmount(q.value)}
                unit={meta.unit}
                foot={
                  <>
                    {q.change !== null && (
                      <span className={tone(q.change)}>{formatChange(q.change, meta.change)}</span>
                    )}{' '}
                    {formatDay(q.date)}
                  </>
                }
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Item({
  name,
  value,
  unit,
  foot,
  strong = false,
}: {
  name: string;
  value: string;
  unit: string;
  foot: ReactNode;
  strong?: boolean;
}) {
  return (
    <>
      <span className={`block text-xs ${strong ? 'font-semibold text-text' : 'text-muted'}`}>
        {name}
      </span>
      <span className="figure mt-0.5 block text-[15px] leading-5 whitespace-nowrap">
        {value} <span className="text-xs font-normal text-muted">{unit}</span>
      </span>
      <span className="tabular block min-h-4 text-xs whitespace-nowrap text-muted">{foot}</span>
    </>
  );
}
