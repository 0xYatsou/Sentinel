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
  price: number;
  change: number | null;
  at: number;
}

const NO_QUOTES: ReadonlyMap<string, Quote> = new Map();
const { splitHlCoin } = hyperliquid;

/** Prix mark des favoris, en une requête par opérateur de marché. */
function useFavoriteQuotes(coins: readonly string[]) {
  const dexes = JSON.stringify([...new Set(coins.map((c) => splitHlCoin(c).dex))].sort());
  const [quotes, setQuotes] = useState(NO_QUOTES);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const read = async (dex: string) => {
      try {
        const all = await hyperliquid.fetchAssetContexts({ signal, dex });
        if (signal.aborted) return;
        const at = Date.now();
        setQuotes((old) => {
          const next = new Map(old);
          for (const [coin, c] of all) {
            const change = c.prevDayPx > 0 ? c.markPx / c.prevDayPx - 1 : null;
            next.set(coin, { price: c.markPx, change, at });
          }
          return next;
        });
      } catch {
        // Source muette : les derniers prix restent affichés, puis sont signalés comme anciens.
      }
    };
    const load = () => {
      if (!document.hidden) (JSON.parse(dexes) as string[]).forEach((dex) => void read(dex));
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      clearInterval(id);
      document.removeEventListener('visibilitychange', load);
    };
  }, [dexes]);
  return quotes;
}

const DAILY: readonly DailySeriesId[] = ['sp500', 'nasdaq100', 'vix', 'us10y', 'wti'];
const tone = (v: number) => (v > 0 ? 'text-mint' : v < 0 ? 'text-down' : 'text-muted');

/**
 * Bandeau de cotations. Les favoris sont des boutons : ils choisissent le marché du graphique.
 * Chaque valeur garde sa devise, son origine et, hors direct, sa date.
 */
export function QuoteBand({
  coin,
  favorites,
  onCoin,
  now,
  live,
  daily,
}: {
  coin: string;
  favorites: readonly string[];
  onCoin: (c: string) => void;
  now: number;
  live: LiveMarkets | null;
  daily: DailyMarkets | null;
}) {
  const quotes = useFavoriteQuotes(favorites);

  return (
    <div
      role="region"
      aria-label="Cotations. Favoris : prix mark Hyperliquid en USDC, variation sur 24 heures glissantes."
      className="band border-b border-line"
    >
      <div className="mx-auto flex max-w-[1920px] snap-x items-stretch overflow-x-auto px-1">
        {favorites.map((c) => {
          const q = quotes.get(c);
          const { label } = splitHlCoin(c);
          const active = c === coin;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={active}
              title={`Afficher ${label}. Prix mark Hyperliquid, USDC`}
              onClick={() => onCoin(c)}
              className={`relative shrink-0 snap-start px-3 py-2.5 text-left transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full min-[1600px]:px-4 min-[1600px]:after:inset-x-4 ${
                active ? 'after:bg-mint' : 'hover:bg-panel'
              }`}
            >
              <Item
                name={label}
                strong={active}
                value={q ? formatPrice(q.price) : '…'}
                unit="USDC"
                foot={
                  q && now - q.at > STALE_MS ? (
                    <span className="text-warn">figé {formatDateTime(q.at)}</span>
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
