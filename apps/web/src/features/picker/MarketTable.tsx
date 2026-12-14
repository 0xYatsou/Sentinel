import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  selectMarkets,
  type MarketFilter,
  type MarketListing,
  type MarketSort,
  type MarketSortKey,
} from '@sentinel/core';
import { Pending } from '../../ui/Card.tsx';
import { CloseButton } from '../../ui/Sheet.tsx';
import {
  formatCompact,
  formatPct,
  formatPrice,
  formatPriceDelta,
  formatRate,
  formatTime,
} from '../market/format.ts';
import { MAX_FAVORITES, type FavoritesApi } from './useFavorites.ts';
import { useMarketList } from './useMarketList.ts';

const FILTERS: readonly { id: MarketFilter; label: string }[] = [
  { id: 'favorites', label: 'Favoris' },
  { id: 'all', label: 'Tous' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'stocks', label: 'Actions' },
  { id: 'indices', label: 'Indices' },
  { id: 'commodities', label: 'Matières premières' },
  { id: 'other', label: 'Autres' },
];

const COLUMNS: readonly { key: MarketSortKey; label: string; hint?: string; className: string }[] =
  [
    { key: 'label', label: 'Marché', className: 'text-left' },
    { key: 'markPx', label: 'Prix mark', className: 'text-right' },
    {
      key: 'change24h',
      label: '24 h',
      hint: 'Variation sur 24 h glissantes',
      className: 'text-right',
    },
    {
      key: 'funding8h',
      label: 'Funding 8 h',
      hint: 'Taux horaire estimé × 8, sans capitalisation',
      className: 'text-right max-sm:hidden',
    },
    { key: 'volume24h', label: 'Volume 24 h', className: 'text-right max-sm:hidden' },
    { key: 'openInterest', label: 'Open Interest', className: 'text-right max-md:hidden' },
  ];

const tone = (v: number | null) =>
  v === null || v === 0 ? 'text-muted' : v > 0 ? 'text-mint' : 'text-down';

export function MarketTable({
  active,
  current,
  favorites: { favorites, toggle },
  onClose,
  onPick,
}: {
  /** Fenêtre ouverte : les prix ne sont relevés que pendant ce temps. */
  active: boolean;
  current: string | null;
  favorites: FavoritesApi;
  onClose: () => void;
  onPick: (coin: string) => void;
}) {
  const { list, error } = useMarketList(active);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<MarketFilter>('all');
  const [sort, setSort] = useState<MarketSort>({ key: 'volume24h', descending: true });
  const [cursor, setCursor] = useState<string | null>(current);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);

  const starred = useMemo(() => new Set(favorites), [favorites]);
  const rows = useMemo(
    () => selectMarkets(list?.markets ?? [], { query, filter, favorites: starred, sort }),
    [list, query, filter, starred, sort],
  );
  // Après un filtre, la ligne visée n'existe peut-être plus : la première la remplace.
  const target = rows.some((r) => r.coin === cursor) ? cursor : (rows[0]?.coin ?? null);
  const searching = query.trim() !== '';

  // La fenêtre vise la recherche à l'ouverture, sauf au doigt : le clavier masquerait la liste.
  useLayoutEffect(() => {
    const touch = matchMedia('(pointer: coarse)').matches;
    (touch ? root : input).current?.setAttribute('autofocus', '');
  }, []);

  const move = (step: number) => {
    const i = rows.findIndex((r) => r.coin === target);
    const next = rows[Math.max(0, Math.min(rows.length - 1, i + step))];
    if (!next) return;
    setCursor(next.coin);
    body.current
      ?.querySelector(`[data-coin="${CSS.escape(next.coin)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'Enter' && target) onPick(target);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={root} tabIndex={-1} className="flex h-[min(640px,85dvh)] flex-col outline-none">
      <header className="flex items-center gap-2 px-4 pt-4">
        <h2 id="picker-title" className="sr-only">
          Choisir un marché
        </h2>
        <div className="relative flex-1">
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 fill-none stroke-muted"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </svg>
          {/* 16 px au moins : en dessous, l'iPhone agrandit la page. */}
          <input
            ref={input}
            type="text"
            aria-label="Rechercher un marché"
            aria-describedby="picker-keys"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Rechercher : BTC, NVDA, GOLD…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(null);
            }}
            onKeyDown={onKeyDown}
            className="min-h-11 w-full rounded-lg border border-line bg-bg pr-3 pl-9 text-base text-text placeholder:text-muted"
          />
          <p id="picker-keys" className="sr-only">
            Flèches haut et bas pour parcourir la liste, Entrée pour ouvrir le marché.
          </p>
          <p role="status" className="sr-only">
            {list && target ? `Marché visé : ${target}. ${rows.length} résultats.` : ''}
          </p>
        </div>
        <CloseButton onClose={onClose} label="Fermer la liste" />
      </header>
      <div
        role="group"
        aria-label="Catégorie"
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-3 pt-2 [scrollbar-width:none]"
      >
        {FILTERS.map((f) => {
          // Une recherche porte sur tous les marchés.
          const on = searching ? f.id === 'all' : f.id === filter;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setFilter(f.id);
                setQuery('');
              }}
              className={`relative min-h-10 shrink-0 px-2.5 text-sm whitespace-nowrap transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full pointer-coarse:min-h-11 ${
                on ? 'font-medium text-text after:bg-mint' : 'text-muted hover:text-text'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {rows.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-panel text-xs text-muted">
              <tr>
                <th scope="col" className="w-11">
                  <span className="sr-only">Favori</span>
                </th>
                {COLUMNS.map((c) => {
                  const on = sort.key === c.key;
                  return (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={on ? (sort.descending ? 'descending' : 'ascending') : undefined}
                      className={`font-normal last:pr-2 ${c.className}`}
                    >
                      <button
                        type="button"
                        title={c.hint}
                        onClick={() =>
                          setSort({
                            key: c.key,
                            descending: on ? !sort.descending : c.key !== 'label',
                          })
                        }
                        className={`min-h-9 rounded px-2 whitespace-nowrap hover:text-text ${on ? 'text-text' : ''}`}
                      >
                        {c.label}
                        {on && <span aria-hidden="true">{sort.descending ? ' ↓' : ' ↑'}</span>}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody ref={body}>
              {rows.map((m) => (
                <Row
                  key={m.coin}
                  market={m}
                  active={m.coin === target}
                  current={m.coin === current}
                  favorite={starred.has(m.coin)}
                  full={favorites.length >= MAX_FAVORITES}
                  onPick={onPick}
                  onStar={toggle}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-6">
            <Pending>
              {!list
                ? error
                  ? `Liste indisponible : ${error}. Nouvel essai automatique.`
                  : 'Chargement des marchés…'
                : searching
                  ? `Aucun marché ne correspond à « ${query.trim()} ». Essaie le symbole, par exemple NVDA.`
                  : filter === 'favorites'
                    ? 'Aucun favori. Touche l’étoile d’un marché pour l’ajouter ici et au bandeau du haut.'
                    : 'Aucun marché dans cette catégorie.'}
            </Pending>
          </div>
        )}
      </div>
      <footer className="border-t border-line px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] text-xs leading-relaxed text-muted">
        {list && (
          <>
            {rows.length} {rows.length > 1 ? 'marchés' : 'marché'}. Perpétuels Hyperliquid en USDC,
            à {formatTime(list.at)}.{' '}
          </>
        )}
        Actions, indices et matières premières : contrats synthétiques d’opérateurs tiers, pas le
        titre coté en Bourse.
        {list && (error || list.failed.length > 0) && (
          <span role="status" className="block text-warn">
            {error
              ? 'Dernier relevé en échec, prix précédents affichés.'
              : `Sans réponse, marchés absents : ${list.failed.join(', ')}.`}
          </span>
        )}
      </footer>
    </div>
  );
}

function Row({
  market: m,
  active,
  current,
  favorite,
  full,
  onPick,
  onStar,
}: {
  market: MarketListing;
  active: boolean;
  current: boolean;
  favorite: boolean;
  full: boolean;
  onPick: (coin: string) => void;
  onStar: (coin: string) => void;
}) {
  const blocked = full && !favorite;
  return (
    <tr
      data-coin={m.coin}
      aria-current={current || undefined}
      onClick={() => onPick(m.coin)}
      className={`tabular cursor-pointer scroll-mt-9 ${active ? 'bg-raised' : 'hover:bg-raised/60'}`}
    >
      <td className="pl-1">
        <button
          type="button"
          aria-pressed={favorite}
          aria-label={`Favori : ${m.label}${m.dex ? ` (${m.dex})` : ''}`}
          disabled={blocked}
          title={blocked ? `${MAX_FAVORITES} favoris au plus` : undefined}
          onClick={(e) => {
            e.stopPropagation();
            onStar(m.coin);
          }}
          className="grid size-10 place-items-center rounded-lg disabled:opacity-30 pointer-coarse:size-11"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className={`size-4 ${favorite ? 'fill-warn stroke-warn' : 'fill-none stroke-muted'}`}
            strokeLinejoin="round"
          >
            <path d="m8 1.8 1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" />
          </svg>
        </button>
      </td>
      <th scope="row" className="px-2 text-left font-medium">
        {/* Le clic remonte à la ligne : le bouton la rend accessible au clavier. */}
        <button type="button" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left">
          {m.label}
          <span className="rounded bg-mint/10 px-1.5 text-xs font-medium text-mint">
            {m.maxLeverage}x
          </span>
          {m.dex && (
            <span
              title="Opérateur du marché"
              className="rounded bg-line/70 px-1.5 text-xs font-normal text-muted"
            >
              {m.dex}
            </span>
          )}
        </button>
      </th>
      <td className="px-2 text-right">
        {formatPrice(m.markPx)}
        <span className="block text-xs text-muted sm:hidden">
          Vol. {formatCompact(m.volume24h)}
        </span>
      </td>
      <td className={`px-2 text-right whitespace-nowrap ${tone(m.change24h)}`}>
        {m.delta24h === null || m.change24h === null ? (
          '–'
        ) : (
          <>
            <span className="max-sm:hidden">{formatPriceDelta(m.delta24h, m.markPx)} / </span>
            {formatPct(m.change24h)}
          </>
        )}
      </td>
      <td className="px-2 text-right max-sm:hidden">{formatRate(m.funding8h)}</td>
      <td className="px-2 text-right max-sm:hidden">{formatCompact(m.volume24h)}</td>
      <td className="px-2 pr-4 text-right max-md:hidden">{formatCompact(m.openInterest)}</td>
    </tr>
  );
}
