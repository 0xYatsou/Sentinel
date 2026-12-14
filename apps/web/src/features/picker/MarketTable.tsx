import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  selectMarkets,
  type ExchangeId,
  type MarketFilter,
  type MarketKind,
  type MarketListing,
  type MarketSort,
  type MarketSortKey,
} from '@sentinel/core';
import { Pending } from '../../ui/Card.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Select } from '../../ui/Select.tsx';
import { CloseButton } from '../../ui/Sheet.tsx';
import {
  formatCompact,
  formatPct,
  formatPrice,
  formatPriceDelta,
  formatRate,
  formatTime,
} from '../market/format.ts';
import {
  EXCHANGE_LABEL,
  EXCHANGE_ORDER,
  KIND_LABEL,
  KIND_ORDER,
  sourceFor,
} from '../market/sources.ts';
import { marketKey, type MarketRef } from './marketRef.ts';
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
    { key: 'price', label: 'Dernier prix', className: 'text-right' },
    {
      key: 'change24h',
      label: '24 h',
      hint: 'Variation sur 24 h glissantes',
      className: 'text-right',
    },
    {
      key: 'funding8h',
      label: 'Funding 8 h',
      hint: 'Taux estimé de la période, ramené à 8 h sans capitalisation',
      className: 'text-right max-sm:hidden',
    },
    { key: 'volume24h', label: 'Volume 24 h', className: 'text-right max-sm:hidden' },
    { key: 'openInterest', label: 'Open Interest', className: 'text-right max-md:hidden' },
  ];

/** Ce que les chiffres d'une plateforme ont de particulier. */
const PERP_NOTE: Record<ExchangeId, string> = {
  hyperliquid:
    'Actions, indices et matières premières : contrats synthétiques d’opérateurs tiers, pas le titre coté en Bourse.',
  binance:
    'Open Interest et levier non publiés dans la liste. Actions : contrats synthétiques, pas le titre coté en Bourse.',
  bybit: 'Actions : contrats synthétiques, pas le titre coté en Bourse.',
  okx: 'Volume et Open Interest estimés au dernier prix. Actions : contrats synthétiques, pas le titre coté en Bourse.',
  bitget:
    'Open Interest estimé au dernier prix. « Autres » réunit actions, indices et métaux, que Bitget ne distingue pas : contrats synthétiques, pas le titre coté en Bourse.',
};

/** Bitget spot dépasse 3 500 paires : au-delà, la recherche prend le relais. */
const MAX_ROWS = 1000;

const BY_VOLUME: MarketSort = { key: 'volume24h', descending: true };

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
  current: MarketRef;
  favorites: FavoritesApi;
  onClose: () => void;
  onPick: (market: MarketRef) => void;
}) {
  const [exchange, setExchange] = useState(current.exchange);
  const [kind, setKind] = useState(current.kind);
  const { list, error } = useMarketList(exchange, kind, active);
  const [query, setQuery] = useState('');
  const [wanted, setFilter] = useState<MarketFilter>('all');
  const [order, setSort] = useState(BY_VOLUME);
  const [cursor, setCursor] = useState<string | null>(current.coin);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);

  const { quote } = sourceFor(exchange, kind);
  const name = EXCHANGE_LABEL[exchange];
  const keyOf = (coin: string) => marketKey({ exchange, kind, coin });
  const pick = (coin: string) => onPick({ exchange, kind, coin });
  const here = current.exchange === exchange && current.kind === kind ? current.coin : null;

  // Catégories et colonnes sans contenu sur cette plateforme : retirées plutôt que vides.
  const { filters, columns } = useMemo(() => {
    const all = list?.markets ?? [];
    const present = new Set(all.map((m) => m.category));
    return {
      filters: FILTERS.filter(
        ({ id }) => id === 'favorites' || id === 'all' || (present.size > 1 && present.has(id)),
      ),
      columns: COLUMNS.filter(({ key }) => all.some((m) => m[key] !== null)),
    };
  }, [list]);
  const filter = filters.some((f) => f.id === wanted) ? wanted : 'all';
  const has = (key: MarketSortKey) => columns.some((c) => c.key === key);
  const funding = has('funding8h');
  const interest = has('openInterest');
  const sort = useMemo<MarketSort>(
    () =>
      (order.key === 'openInterest' && !interest) || (order.key === 'funding8h' && !funding)
        ? BY_VOLUME
        : order,
    [order, interest, funding],
  );

  const starred = useMemo(
    () =>
      new Set(
        (list?.markets ?? [])
          .map((m) => m.coin)
          .filter((coin) => favorites.includes(marketKey({ exchange, kind, coin }))),
      ),
    [list, favorites, exchange, kind],
  );
  const found = useMemo(
    () => selectMarkets(list?.markets ?? [], { query, filter, favorites: starred, sort }),
    [list, query, filter, starred, sort],
  );
  const rows = useMemo(() => found.slice(0, MAX_ROWS), [found]);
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
    else if (e.key === 'Enter' && target) pick(target);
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
            {list && target ? `Marché visé : ${target}. ${found.length} résultats.` : ''}
          </p>
        </div>
        <CloseButton onClose={onClose} label="Fermer la liste" />
      </header>
      <div className="flex shrink-0 flex-wrap gap-2 px-4 pt-3">
        <Select
          label="Plateforme"
          options={EXCHANGE_ORDER}
          value={exchange}
          onChange={setExchange}
          format={(e) => EXCHANGE_LABEL[e]}
        />
        <Segmented
          label="Type de marché"
          options={KIND_ORDER}
          value={kind}
          onChange={setKind}
          format={(k: MarketKind) => KIND_LABEL[k]}
        />
      </div>
      <div
        role="group"
        aria-label="Catégorie"
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-3 pt-2 [scrollbar-width:none]"
      >
        {filters.map((f) => {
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
                {columns.map((c) => {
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
                        {c.key === 'price' && exchange === 'hyperliquid' ? 'Prix mark' : c.label}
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
                  current={m.coin === here}
                  favorite={starred.has(m.coin)}
                  full={favorites.length >= MAX_FAVORITES}
                  funding={funding}
                  interest={interest}
                  onPick={pick}
                  onStar={(coin) => toggle(keyOf(coin))}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-6">
            <Pending>
              {!list
                ? error
                  ? `Liste indisponible. ${error} Nouvel essai automatique.`
                  : 'Chargement des marchés…'
                : searching
                  ? `Aucun marché ${name} ne correspond à « ${query.trim()} ». Essaie le symbole, par exemple DOGE, ou une autre plateforme.`
                  : filter === 'favorites'
                    ? `Aucun favori sur ${name} ${KIND_LABEL[kind].toLowerCase()}. Touche l’étoile d’un marché pour l’ajouter ici et au bandeau du haut.`
                    : 'Aucun marché dans cette catégorie.'}
            </Pending>
          </div>
        )}
      </div>
      <footer className="border-t border-line px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] text-xs leading-relaxed text-muted">
        {list && (
          <>
            {found.length} {found.length > 1 ? 'marchés' : 'marché'}
            {found.length > rows.length ? ` dont ${rows.length} affichés` : ''}. {name},{' '}
            {kind === 'perp' ? 'perpétuels' : 'spot'} en {quote}, à {formatTime(list.at)}.{' '}
          </>
        )}
        {kind === 'perp'
          ? PERP_NOTE[exchange]
          : exchange === 'hyperliquid'
            ? 'Seules les quatre paires suivies par SENTINEL sont proposées.'
            : exchange === 'bitget'
              ? '« Actions » : jetons adossés à des titres, pas le titre coté en Bourse.'
              : ''}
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
  funding,
  interest,
  onPick,
  onStar,
}: {
  market: MarketListing;
  active: boolean;
  current: boolean;
  favorite: boolean;
  full: boolean;
  /** Colonnes publiées par la plateforme. */
  funding: boolean;
  interest: boolean;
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
          <span className="wrap-anywhere">{m.label}</span>
          {m.maxLeverage !== null && (
            <span className="rounded bg-mint/10 px-1.5 text-xs font-medium text-mint">
              {m.maxLeverage}x
            </span>
          )}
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
        {formatPrice(m.price)}
        <span className="block text-xs text-muted sm:hidden">
          Vol. {formatCompact(m.volume24h)}
        </span>
      </td>
      <td className={`px-2 text-right whitespace-nowrap ${tone(m.change24h)}`}>
        {m.delta24h === null || m.change24h === null ? (
          '–'
        ) : (
          <>
            <span className="max-sm:hidden">{formatPriceDelta(m.delta24h, m.price)} / </span>
            {formatPct(m.change24h)}
          </>
        )}
      </td>
      {funding && (
        <td className="px-2 text-right max-sm:hidden">
          {m.funding8h === null ? '–' : formatRate(m.funding8h)}
        </td>
      )}
      <td className="px-2 text-right max-sm:hidden">{formatCompact(m.volume24h)}</td>
      {interest && (
        <td className="px-2 pr-4 text-right max-md:hidden">
          {m.openInterest === null ? '–' : formatCompact(m.openInterest)}
        </td>
      )}
    </tr>
  );
}
