import { useMemo, useState } from 'react';
import { newsSchema, type News } from '@sentinel/adapters/news';
import {
  NEWS_CATEGORIES,
  NEWS_CATEGORY_LABEL,
  filterNews,
  type NewsFilter,
  type NewsGroup,
} from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { Select } from '../../ui/Select.tsx';
import { usePolled } from '../../ui/usePolled.ts';
import { formatDateTime } from '../market/format.ts';
import { useFavorites } from './useFavorites.ts';
import { useTranslator } from './useTranslator.ts';

const REFRESH_MS = 10 * 60_000;
const PAGE = 8;
const FILTERS: readonly NewsFilter[] = ['institutions', 'all', ...NEWS_CATEGORIES];
const filterLabel = (f: NewsFilter) =>
  f === 'institutions'
    ? 'Institutions'
    : f === 'all'
      ? 'Toutes les sources'
      : NEWS_CATEGORY_LABEL[f];

const parse = (raw: unknown): News => newsSchema.parse(raw);
const complete = (n: News) => n.failed.length === 0;
const NONE: readonly NewsGroup[] = [];

const BUTTON =
  'min-h-9 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:opacity-60';
const tone = (on: boolean) =>
  on ? 'border-mint/60 bg-mint/15 text-mint' : 'border-line text-muted hover:text-text';

export function NewsCard({ now }: { now: number }) {
  const { data, error } = usePolled('/api/news', parse, REFRESH_MS, complete);
  const { favorites, toggle } = useFavorites();
  const [filter, setFilter] = useState<NewsFilter>('institutions');
  const [query, setQuery] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const items = onlyFavorites ? favorites : (data?.items ?? NONE);
  const english = useMemo(() => items.filter((i) => i.lang === 'en').map((i) => i.title), [items]);
  const translation = useTranslator(english);
  const { translated } = translation;
  const found = useMemo(
    () =>
      filterNews(items, onlyFavorites ? 'all' : filter, query, (i) => translated(i.title) ?? ''),
    [items, onlyFavorites, filter, query, translated],
  );
  const saved = useMemo(() => new Set(favorites.map((f) => f.url)), [favorites]);
  const reset = () => setShown(PAGE);

  return (
    <Card
      title="Actualités officielles"
      aside={
        <span className="text-xs text-muted" role="status">
          {found.length} {found.length > 1 ? 'publications' : 'publication'}
        </span>
      }
    >
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            reset();
          }}
          placeholder="Rechercher"
          aria-label="Rechercher dans les actualités"
          className="min-h-9 w-full min-w-0 rounded-lg border border-line bg-panel px-2.5 text-base placeholder:text-muted sm:w-56 sm:text-xs"
        />
        {!onlyFavorites && (
          <Select
            label="Thème des actualités"
            options={FILTERS}
            value={filter}
            onChange={(f) => {
              setFilter(f);
              reset();
            }}
            format={filterLabel}
          />
        )}
        <button
          type="button"
          aria-pressed={onlyFavorites}
          onClick={() => {
            setOnlyFavorites((v) => !v);
            reset();
          }}
          className={`${BUTTON} ${tone(onlyFavorites)}`}
        >
          Favoris ({favorites.length})
        </button>
        {translation.status !== 'unsupported' && (
          <button
            type="button"
            aria-pressed={translation.status === 'on'}
            disabled={translation.status === 'preparing'}
            onClick={() => void translation.toggle()}
            className={`${BUTTON} ${tone(translation.status === 'on')}`}
          >
            {translation.status === 'preparing'
              ? 'Téléchargement du modèle…'
              : 'Traduire en français'}
          </button>
        )}
      </div>
      {translation.status === 'error' && (
        <p role="status" className="mt-2 text-xs text-warn">
          Le traducteur du navigateur n’a pas pu démarrer. Réessayez dans un instant : Chrome
          télécharge son modèle au premier usage.
        </p>
      )}

      {found.length > 0 ? (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {found.slice(0, shown).map((item) => (
            <Row
              key={item.url}
              item={item}
              now={now}
              title={translated(item.title)}
              favorite={saved.has(item.url)}
              onToggle={toggle}
            />
          ))}
        </ul>
      ) : (
        <div className="mt-3">
          <Pending>
            {onlyFavorites && favorites.length === 0
              ? 'Aucun favori. L’étoile d’une publication la garde ici, sur cet appareil.'
              : !data && !error
                ? 'Chargement des publications…'
                : items.length > 0
                  ? 'Aucune publication ne correspond. Changez de thème ou de recherche.'
                  : 'Aucune publication reçue. Nouvel essai automatique dans 5 minutes.'}
          </Pending>
        </div>
      )}
      {found.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE * 2)}
          className={`${BUTTON} mt-2 min-h-11 w-full ${tone(false)}`}
        >
          Afficher plus
        </button>
      )}

      {(error || (data && data.failed.length > 0)) && (
        <p role="status" className="mt-2 text-xs text-warn">
          {error
            ? 'Service injoignable : publications absentes ou anciennes.'
            : `Sources sans réponse : ${data?.failed.join(', ')}.`}
        </p>
      )}
      <p className="mt-3 text-[11px] text-muted">
        Publications des institutions et des exchanges eux-mêmes, sur 21 jours au plus : ni presse,
        ni rumeur. Thèmes attribués par mots-clés. Heures dans votre fuseau.
        {translation.status === 'on' && ' Traduction automatique par votre navigateur.'}
      </p>
    </Card>
  );
}

function Row({
  item,
  now,
  title,
  favorite,
  onToggle,
}: {
  item: NewsGroup;
  now: number;
  title: string | null;
  favorite: boolean;
  onToggle: (item: NewsGroup) => void;
}) {
  return (
    <li className="flex items-start gap-2 py-2.5">
      <div className="min-w-0 flex-1">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          lang={title ? 'fr' : item.lang}
          className="text-sm break-words underline decoration-line underline-offset-4 hover:decoration-mint"
        >
          {title ?? item.title}
        </a>
        {title && (
          <p lang={item.lang} className="mt-0.5 text-xs break-words text-muted">
            {item.title}
          </p>
        )}
        <p className="mt-1 text-xs text-muted">
          <span className="text-text">{item.source}</span>,{' '}
          {item.time > now && <span className="text-warn">prévu </span>}
          <span className="tabular">{formatDateTime(item.time)}</span>
          {' | '}
          {item.categories.map((c) => NEWS_CATEGORY_LABEL[c]).join(', ')}
          {item.also.map((o) => (
            <span key={o.url}>
              {' | '}
              <a href={o.url} target="_blank" rel="noopener noreferrer" className="underline">
                aussi : {o.source}
              </a>
            </span>
          ))}
        </p>
      </div>
      <button
        type="button"
        aria-pressed={favorite}
        aria-label={`Favori : ${item.title}`}
        onClick={() => onToggle(item)}
        className={`-my-1 grid size-11 shrink-0 place-items-center rounded-lg transition-colors hover:bg-line/60 ${
          favorite ? 'text-mint' : 'text-muted hover:text-text'
        }`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className={`size-4 stroke-current ${favorite ? 'fill-current' : 'fill-none'}`}
          strokeWidth="1.25"
          strokeLinejoin="round"
        >
          <path d="m8 1.8 1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" />
        </svg>
      </button>
    </li>
  );
}
