import { useEffect, useState, type ReactNode } from 'react';
import { fetchQuotes, hyperliquid, listPriceKind, type MarketQuote } from '@sentinel/adapters';
import type { DailyMarkets, LiveMarkets } from '@sentinel/adapters/markets';
import { DAILY_SERIES, type DailySeriesId } from '@sentinel/core';
import {
  formatAmount,
  formatDateTime,
  formatDay,
  formatPct,
  formatPrice,
} from '../market/format.ts';
import { EXCHANGE_LABEL, sourceFor } from '../market/sources.ts';
import { formatChange } from '../markets/indicators.ts';
import { marketKey, parseMarketKey, type MarketRef } from '../picker/marketRef.ts';

const REFRESH_MS = 10_000;
/** Au-delà, un prix non rafraîchi est signalé. */
const STALE_MS = 60_000;

interface Quote extends MarketQuote {
  at: number;
}

const NO_QUOTES: ReadonlyMap<string, Quote> = new Map();

/** Prix des favoris, relevés plateforme par plateforme : une panne n'arrête pas les autres. */
function useFavoriteQuotes(favorites: readonly string[]) {
  const keys = JSON.stringify([...favorites].sort());
  const [quotes, setQuotes] = useState(NO_QUOTES);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const groups = new Map<string, MarketRef[]>();
    for (const key of JSON.parse(keys) as string[]) {
      const ref = parseMarketKey(key);
      if (!ref) continue;
      const id = `${ref.exchange}/${ref.kind}`;
      groups.set(id, [...(groups.get(id) ?? []), ref]);
    }
    const read = async (refs: readonly MarketRef[]) => {
      const [first] = refs;
      if (!first) return;
      try {
        const coins = refs.map((r) => r.coin);
        const all = await fetchQuotes(first.exchange, first.kind, coins, { signal });
        if (signal.aborted) return;
        const at = Date.now();
        setQuotes((old) => {
          const next = new Map(old);
          for (const [coin, quote] of all)
            next.set(marketKey({ ...first, coin }), { ...quote, at });
          return next;
        });
      } catch {
        // Source muette : les derniers prix restent affichés, puis sont signalés comme anciens.
      }
    };
    const load = () => {
      if (!document.hidden) groups.forEach((refs) => void read(refs));
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      clearInterval(id);
      document.removeEventListener('visibilitychange', load);
    };
  }, [keys]);
  return quotes;
}

const DAILY: readonly DailySeriesId[] = ['sp500', 'nasdaq100', 'vix', 'us10y', 'wti'];
const tone = (v: number) => (v > 0 ? 'text-mint' : v < 0 ? 'text-down' : 'text-muted');

/**
 * Bandeau de cotations. Les favoris sont des boutons : ils choisissent le marché du graphique.
 * Chaque valeur garde sa devise, son origine et, hors direct, sa date.
 */
export function QuoteBand({
  current,
  favorites,
  onMarket,
  now,
  live,
  daily,
}: {
  current: MarketRef;
  favorites: readonly string[];
  onMarket: (m: MarketRef) => void;
  now: number;
  live: LiveMarkets | null;
  daily: DailyMarkets | null;
}) {
  const quotes = useFavoriteQuotes(favorites);
  const shown = marketKey(current);

  return (
    <div
      role="region"
      aria-label="Cotations. Favoris : prix mark sur Hyperliquid, dernier échange ailleurs, variation sur 24 heures glissantes."
      className="band border-b border-line"
    >
      <div className="mx-auto flex max-w-[1920px] snap-x items-stretch overflow-x-auto px-1">
        {favorites.map((c) => {
          const ref = parseMarketKey(c);
          if (!ref) return null;
          const q = quotes.get(c);
          const { label } = hyperliquid.splitHlCoin(ref.coin);
          const { quote } = sourceFor(ref.exchange, ref.kind);
          const place = `${EXCHANGE_LABEL[ref.exchange]}${ref.kind === 'spot' ? ' spot' : ''}`;
          const nature = listPriceKind(ref.exchange) === 'mark' ? 'Prix mark' : 'Dernier échange';
          const active = c === shown;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={active}
              title={`Afficher ${label}. ${nature}, ${place}, ${quote}`}
              onClick={() => onMarket(ref)}
              className={`relative shrink-0 snap-start px-3 py-2.5 text-left transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full min-[1600px]:px-4 min-[1600px]:after:inset-x-4 ${
                active ? 'after:bg-mint' : 'hover:bg-panel'
              }`}
            >
              <Item
                name={label}
                // Sans mention, Hyperliquid : la plateforme par défaut.
                place={place === EXCHANGE_LABEL.hyperliquid ? undefined : place}
                strong={active}
                value={q ? formatPrice(q.price) : '…'}
                unit={quote}
                foot={
                  q && now - q.at > STALE_MS ? (
                    <span className="text-warn">figé {formatDateTime(q.at)}</span>
                  ) : q && q.change24h !== null ? (
                    <span className={tone(q.change24h)}>{formatPct(q.change24h)}</span>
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
  place,
  value,
  unit,
  foot,
  strong = false,
}: {
  name: string;
  place?: string | undefined;
  value: string;
  unit: string;
  foot: ReactNode;
  strong?: boolean;
}) {
  return (
    <>
      <span className={`block text-xs ${strong ? 'font-semibold text-text' : 'text-muted'}`}>
        {name}
        {place && <span className="font-normal text-muted"> {place}</span>}
      </span>
      <span className="figure mt-0.5 block text-[15px] leading-5 whitespace-nowrap">
        {value} <span className="text-xs font-normal text-muted">{unit}</span>
      </span>
      <span className="tabular block min-h-4 text-xs whitespace-nowrap text-muted">{foot}</span>
    </>
  );
}
