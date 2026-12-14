import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { DAILY_SERIES, isDailyStale, type DailyQuote } from '@sentinel/core';
import type { DailyMarkets, LiveMarkets } from '@sentinel/adapters/markets';
import { Card, Pending } from '../../ui/Card.tsx';
import { Sparkline } from '../../ui/Sparkline.tsx';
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
import { originOf } from '../../ui/sheetTools.ts';
import type { Polled } from '../../ui/usePolled.ts';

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

export function MarketsCard({
  now,
  live,
  daily,
}: {
  now: number;
  live: Polled<LiveMarkets>;
  daily: Polled<DailyMarkets>;
}) {
  const { gold, crypto, sentiment } = live.data ?? {};
  const [selection, setSelection] = useState<Selection | null>(null);
  const open = useCallback((id: IndicatorId, tile: HTMLElement) => {
    setSelection({ id, ...originOf(tile) });
  }, []);
  const close = useCallback(() => setSelection(null), []);
  useEffect(() => {
    if (crypto) recordDominance(crypto);
  }, [crypto]);
  const missing = live.data
    ? [!gold && 'or', !crypto && 'marché crypto', !sentiment && 'sentiment'].filter(Boolean)
    : [];
  const age = (time: number) => (
    <span className={now - time > LIVE_STALE_MS ? 'text-warn' : ''}>{formatDateTime(time)}</span>
  );

  return (
    <Card
      title="Marchés"
      note={
        <p>
          Or : place d’origine non précisée, variation non publiée. Séries FRED : variation face à
          la valeur publiée précédente ; l’indice large du dollar n’est pas le DXY. Petites courbes
          : 30 dernières valeurs publiées, chacune à sa propre échelle.
        </p>
      }
    >
      <div className="@container">
        <div className="grid gap-x-8 gap-y-5 @6xl:grid-cols-[2fr_5fr]">
          <div>
            <Section title="Cotations récentes" columns="@xl:grid-cols-4 @6xl:grid-cols-2">
              {gold && (
                <Tile
                  id="gold"
                  onOpen={open}
                  label="Or XAU/USD"
                  value={formatAmount(gold.price)}
                  unit="USD/once"
                >
                  <span>Prix indicatif</span>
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
                      <span className={tone(crypto.change24h)}>{formatPct(crypto.change24h)}</span>{' '}
                      sur 24 h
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
                    <span>USDT {formatAmount(crypto.usdtDominance * 100)} %</span>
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
                  trend={sentiment.trend}
                >
                  <span>
                    {SENTIMENT_LABEL[sentiment.classification] ?? sentiment.classification}
                  </span>
                  {/* Indice quotidien : ancien au-delà de deux jours. */}
                  <span className={now - sentiment.time > 2 * 86_400_000 ? 'text-warn' : ''}>
                    {formatDay(new Date(sentiment.time).toISOString().slice(0, 10))}
                  </span>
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
          </div>
          <div>
            <Section
              title="Séries journalières officielles (pas du temps réel)"
              columns="@xl:grid-cols-3 @4xl:grid-cols-5"
            >
              {daily.data?.quotes.map((q) => (
                <DailyTile key={q.id} quote={q} now={now} onOpen={open} />
              ))}
            </Section>
            {!daily.data && !daily.error && <Pending>Chargement des séries…</Pending>}
            {daily.error && <Warning>Service injoignable : séries absentes ou anciennes.</Warning>}
            {daily.data?.configured === false && (
              <Pending>
                Clé FRED absente : ajoutez FRED_API_KEY dans apps/worker/.dev.vars, puis relancez
                npm run dev.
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
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted">
        Sources : <Source href="https://gold-api.com/">gold-api.com</Source> (or),{' '}
        <Source href="https://www.coingecko.com/">CoinGecko</Source> (crypto),{' '}
        <Source href="https://alternative.me/crypto/fear-and-greed-index/">
          Fear &amp; Greed Index, Alternative.me
        </Source>{' '}
        (sentiment), <Source href="https://fred.stlouisfed.org/">FRED</Source> (séries).{' '}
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
      trend={quote.trend}
    >
      <span className={change === null ? '' : tone(change)}>{text}</span>
      <span className={isDailyStale(quote.date, now) ? 'text-warn' : ''}>
        {formatDay(quote.date)}
      </span>
    </Tile>
  );
}

function Section({
  title,
  columns,
  children,
}: {
  title: string;
  columns: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h3 className="border-b border-line/60 pb-2 text-sm text-muted">{title}</h3>
      <ul className={`-mx-2.5 mt-1.5 grid grid-cols-2 gap-y-1 ${columns}`}>{children}</ul>
    </section>
  );
}

function Tile({
  id,
  onOpen,
  label,
  value,
  unit,
  trend = [],
  children,
}: {
  id: IndicatorId;
  onOpen: OnOpen;
  label: string;
  value: string;
  unit: string;
  trend?: readonly number[];
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(e) => onOpen(id, e.currentTarget)}
        className="group flex h-full w-full cursor-pointer flex-col items-start rounded-lg p-2.5 text-left transition-colors hover:bg-raised"
      >
        <span className="text-xs text-muted">{label}</span>
        <span className="figure mt-1 text-lg leading-6">
          {value} <span className="text-xs font-normal text-muted">{unit}</span>
        </span>
        <span className="mt-0.5 flex w-full flex-1 items-end justify-between gap-2">
          <span className="tabular flex flex-col self-start text-xs text-muted">{children}</span>
          {trend.length > 1 ? <Sparkline values={trend} /> : <ChartIcon />}
        </span>
        <span className="sr-only">Afficher le graphique</span>
      </button>
    </li>
  );
}

/** Aucun historique comparable à portée : l'icône rappelle que la case ouvre un graphique. */
function ChartIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="m-1 size-3.5 shrink-0 fill-none stroke-muted transition-colors group-hover:stroke-mint"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M1.5 11.5 5.5 7l3 2.5 6-6" />
    </svg>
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
