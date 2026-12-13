import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { DAILY_SERIES, isDailyStale, type DailyQuote } from '@sentinel/core';
import type { DailyMarkets } from '@sentinel/adapters/markets';
import { Card, Pending } from '../../ui/Card.tsx';
import {
  formatAmount,
  formatCompact,
  formatDateTime,
  formatDay,
  formatPct,
} from '../market/format.ts';
import { recordDominance } from './dominance.ts';
import { IndicatorDialog, type Selection } from './IndicatorDialog.tsx';
import { formatChange, type IndicatorId } from './indicators.ts';
import type { Polled } from '../../ui/usePolled.ts';
import { useLiveMarkets } from './useMarkets.ts';

const SENTIMENT_LABEL: Partial<Record<string, string>> = {
  'Extreme Fear': 'Peur extrême',
  Fear: 'Peur',
  Neutral: 'Neutre',
  Greed: 'Avidité',
  'Extreme Greed': 'Avidité extrême',
};
/** Au-delà, une cotation en direct est signalée comme ancienne. */
const LIVE_STALE_MS = 15 * 60_000;

const tone = (v: number) => (v > 0 ? 'text-mint' : v < 0 ? 'text-down' : 'text-muted');

export function MarketsCard({ now, daily }: { now: number; daily: Polled<DailyMarkets> }) {
  const live = useLiveMarkets();
  const { gold, crypto, sentiment } = live.data ?? {};
  const [selection, setSelection] = useState<Selection | null>(null);
  const open = useCallback((id: IndicatorId, tile: HTMLElement) => {
    const r = tile.getBoundingClientRect();
    setSelection({ id, x: r.x + r.width / 2, y: r.y + r.height / 2 });
  }, []);
  const close = useCallback(() => setSelection(null), []);
  useEffect(() => {
    if (crypto) recordDominance(crypto);
  }, [crypto]);
  const missing = live.data
    ? [!gold && 'or', !crypto && 'marché crypto', !sentiment && 'sentiment'].filter(Boolean)
    : [];
  const age = (time: number, limit = LIVE_STALE_MS) => (
    <span className={now - time > limit ? 'text-warn' : ''}>{formatDateTime(time)}</span>
  );

  return (
    <Card title="Marchés">
      <Section title="Cotations récentes">
        {gold && (
          <Tile
            id="gold"
            onOpen={open}
            label="Or XAU/USD"
            value={formatAmount(gold.price)}
            unit="USD/once"
          >
            <span>Prix indicatif, sans variation publiée</span>
            {age(gold.time)}
          </Tile>
        )}
        {crypto && (
          <>
            <Tile
              id="btcCap"
              onOpen={open}
              label="Capitalisation crypto"
              value={formatCompact(crypto.marketCap)}
              unit="USD"
            >
              <span>
                <span className={tone(crypto.change24h)}>{formatPct(crypto.change24h)}</span> sur 24
                h glissantes
              </span>
              {age(crypto.time)}
            </Tile>
            <Tile
              id="dominance"
              onOpen={open}
              label="Dominance BTC"
              value={formatAmount(crypto.btcDominance * 100)}
              unit="%"
            >
              <span>Dominance USDT {formatAmount(crypto.usdtDominance * 100)} %</span>
              {age(crypto.time)}
            </Tile>
          </>
        )}
        {sentiment && (
          <Tile
            id="sentiment"
            onOpen={open}
            label="Sentiment crypto"
            value={String(sentiment.value)}
            unit="/ 100"
          >
            <span>
              {SENTIMENT_LABEL[sentiment.classification] ?? sentiment.classification}
              {sentiment.previous !== null && ` · veille ${sentiment.previous}`}
            </span>
            {/* Indice quotidien : ancien au-delà de deux jours. */}
            {age(sentiment.time, 2 * 86_400_000)}
          </Tile>
        )}
      </Section>
      {!live.data && !live.error && <Pending>Chargement des cotations…</Pending>}
      {(live.error || missing.length > 0) && (
        <Warning>
          {live.error
            ? 'Service injoignable : cotations absentes ou anciennes.'
            : `Source indisponible : ${missing.join(', ')}.`}
        </Warning>
      )}

      <Section title="Séries journalières officielles (pas du temps réel)">
        {daily.data?.quotes.map((q) => (
          <DailyTile key={q.id} quote={q} now={now} onOpen={open} />
        ))}
      </Section>
      {!daily.data && !daily.error && <Pending>Chargement des séries…</Pending>}
      {daily.error && <Warning>Service injoignable : séries absentes ou anciennes.</Warning>}
      {daily.data?.configured === false && (
        <Pending>
          Clé FRED absente : ajoutez FRED_API_KEY dans apps/worker/.dev.vars, puis relancez npm run
          dev.
        </Pending>
      )}
      {daily.data && daily.data.failed.length > 0 && (
        <Warning>
          {daily.data.failed.length > 4
            ? `${daily.data.failed.length} séries FRED sans réponse`
            : `Séries FRED sans réponse : ${daily.data.failed.join(', ')}`}
          . Valeurs absentes ou anciennes, nouvel essai automatique.
        </Warning>
      )}

      <p className="mt-3 text-[11px] text-muted">
        Or : <Source href="https://gold-api.com/">gold-api.com</Source>, place d’origine non
        précisée. Crypto : données <Source href="https://www.coingecko.com/">CoinGecko</Source>.
        Sentiment :{' '}
        <Source href="https://alternative.me/crypto/fear-and-greed-index/">
          Fear &amp; Greed Index, Alternative.me
        </Source>
        . Séries : <Source href="https://fred.stlouisfed.org/">FRED</Source>, variation face à la
        valeur publiée précédente ; l’indice large du dollar n’est pas le DXY.{' '}
        <span lang="en">
          This product uses the FRED® API but is not endorsed or certified by the Federal Reserve
          Bank of St. Louis.
        </span>
      </p>
      <IndicatorDialog selection={selection} onClose={close} />
    </Card>
  );
}

type OnOpen = (id: IndicatorId, tile: HTMLElement) => void;

function DailyTile({ quote, now, onOpen }: { quote: DailyQuote; now: number; onOpen: OnOpen }) {
  const { label, unit, change: mode } = DAILY_SERIES[quote.id];
  const { change } = quote;
  const text = change === null ? 'variation inconnue' : formatChange(change, mode);
  return (
    <Tile
      id={quote.id}
      onOpen={onOpen}
      label={label}
      value={formatAmount(quote.value, quote.id === 'eurusd' ? 4 : 2)}
      unit={unit}
    >
      <span className={change === null ? '' : tone(change)}>{text}</span>
      <span className={isDailyStale(quote.date, now) ? 'text-warn' : ''}>
        {formatDay(quote.date)}
      </span>
    </Tile>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4 first:mt-0">
      <h3 className="mb-2 text-xs font-medium text-muted">{title}</h3>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(170px,1fr))]">
        {children}
      </ul>
    </section>
  );
}

function Tile({
  id,
  onOpen,
  label,
  value,
  unit,
  children,
}: {
  id: IndicatorId;
  onOpen: OnOpen;
  label: string;
  value: string;
  unit: string;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(e) => onOpen(id, e.currentTarget)}
        className="group flex h-full w-full cursor-pointer flex-col items-start rounded-lg border border-line p-2.5 text-left transition-colors hover:border-mint/60 hover:bg-mint/5"
      >
        <span className="flex w-full items-center justify-between gap-2 text-xs text-muted">
          {label}
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-3.5 shrink-0 fill-none stroke-current transition-colors group-hover:text-mint"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M1.5 11.5 5.5 7l3 2.5 6-6" />
          </svg>
        </span>
        <span className="tabular mt-0.5 text-base font-medium">
          {value} <span className="text-xs font-normal text-muted">{unit}</span>
        </span>
        <span className="tabular mt-0.5 flex flex-col text-[11px] text-muted">{children}</span>
        <span className="sr-only">Afficher le graphique</span>
      </button>
    </li>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mt-2 text-xs text-warn">
      {children}
    </p>
  );
}

function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
      {children}
    </a>
  );
}
