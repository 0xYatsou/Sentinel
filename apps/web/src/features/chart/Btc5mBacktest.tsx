import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BaselineSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  BTC5M_COLORS,
  btc5m,
  btc5mBacktest,
  btc5mVariants,
  higherTrendFrom,
  priceDigits,
  type BacktestStats,
  type BacktestTrade,
  type Btc5mVariantResult,
  type Btc5mOptions,
  type Candle,
  type Interval,
} from '@sentinel/core';
import { binance, type MarketSource } from '@sentinel/adapters';
import { formatAmount, formatDateTime, formatDuration, formatSigned } from '../market/format.ts';
import { CANVAS_FONT } from '../../ui/font.ts';

/** Bougies de 5 min rejouées : le maximum que renvoient les plateformes suivies (Hyperliquid : 5 000). */
const BARS = 5000;
const HIGHER_BARS = 1000;
const QUALITY = { 2: 'Doré ★', 1: 'Normal', 0: 'Faible' } as const;

/** Historique rejoué : la plateforme affichée, ou plusieurs mois du contrat Binance en USDT. */
type History = 'platform' | 1 | 3 | 6;
const MONTH_BARS = (30 * 24 * 60) / 5;

type Loaded = {
  candles: Candle[];
  higher: Candle[];
  at: number;
  /** Origine des prix, affichée avec la période. */
  origin: string;
  quote: string;
};

const money = (v: number | null, quote: string) =>
  v === null ? '–' : `${formatSigned(v, 2)} ${quote}`;
const pct = (v: number | null) => (v === null ? '–' : `${formatAmount(v * 100, 1)} %`);
const num = (v: number | null, digits = 2) => (v === null ? '–' : formatAmount(v, digits));
const tone = (v: number | null) =>
  v === null || v === 0 ? 'text-text' : v > 0 ? 'text-mint' : 'text-down';
const price = (v: number) =>
  new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: priceDigits(v),
    maximumFractionDigits: priceDigits(v),
  }).format(v);

function Tile({
  label,
  children,
  className = 'text-text',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="rounded-md border border-line px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`tabular text-base font-semibold ${className}`}>{children}</dd>
    </div>
  );
}

/** Courbe du résultat net cumulé, verte au-dessus de zéro, rouge en dessous. */
export function EquityChart({ points }: { points: { time: number; value: number }[] }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<'Baseline'> | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const c = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#131F21' },
        textColor: '#94A3A6',
        fontFamily: CANVAS_FONT,
        attributionLogo: true,
      },
      grid: { vertLines: { color: '#1B2A2C' }, horzLines: { color: '#1B2A2C' } },
      rightPriceScale: { borderColor: '#253436' },
      timeScale: { borderColor: '#253436', timeVisible: true, secondsVisible: false },
      localization: { locale: 'fr-FR', timeFormatter: (t: number) => formatDateTime(t * 1000) },
      handleScroll: false,
      handleScale: false,
    });
    series.current = c.addSeries(BaselineSeries, {
      baseValue: { type: 'price', price: 0 },
      topLineColor: '#50D2C1',
      topFillColor1: 'rgba(80, 210, 193, 0.25)',
      topFillColor2: 'rgba(80, 210, 193, 0.02)',
      bottomLineColor: '#F06B78',
      bottomFillColor1: 'rgba(240, 107, 120, 0.02)',
      bottomFillColor2: 'rgba(240, 107, 120, 0.25)',
      lineWidth: 2,
      priceLineVisible: false,
    });
    chart.current = c;
    return () => {
      chart.current = null;
      series.current = null;
      c.remove();
    };
  }, []);
  useEffect(() => {
    const s = series.current;
    if (!s) return;
    // Deux sorties dans la même seconde : seule la dernière valeur compte.
    const data = new Map<number, number>();
    for (const p of points) data.set(Math.floor(p.time / 1000), p.value);
    s.setData([...data].map(([time, value]) => ({ time: time as UTCTimestamp, value })));
    chart.current?.timeScale().fitContent();
  }, [points]);
  return (
    <div
      ref={box}
      role="img"
      aria-label="Courbe du résultat net cumulé des trades"
      className="h-56 w-full"
    />
  );
}

function BreakdownRow({ label, s, quote }: { label: string; s: BacktestStats; quote: string }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="py-1 pr-3 text-left font-normal text-text">
        {label}
      </th>
      <td className="py-1 pr-3 text-right">{s.trades}</td>
      <td className="py-1 pr-3 text-right">{pct(s.winRate)}</td>
      <td className={`py-1 pr-3 text-right ${tone(s.net)}`}>
        {money(s.trades ? s.net : null, quote)}
      </td>
      <td className="py-1 pr-3 text-right">{num(s.profitFactor)}</td>
      <td className={`py-1 text-right ${tone(s.avgR)}`}>
        {s.avgR === null ? '–' : `${formatSigned(s.avgR, 2)} R`}
      </td>
    </tr>
  );
}

function TradeRow({ t, quote }: { t: BacktestTrade; quote: string }) {
  const up = t.side === 'up';
  return (
    <tr className="border-t border-line">
      <td className="py-1 pr-3 whitespace-nowrap">{formatDateTime(t.entryTime)}</td>
      <td className="py-1 pr-3" style={{ color: up ? BTC5M_COLORS.buy : BTC5M_COLORS.sell }}>
        {up ? 'LONG' : 'SHORT'}
      </td>
      <td className="py-1 pr-3">{t.breakout ? 'Cassure' : 'Repli'}</td>
      <td className="py-1 pr-3" style={t.quality === 2 ? { color: BTC5M_COLORS.gold } : undefined}>
        {QUALITY[t.quality]}
      </td>
      <td className="py-1 pr-3 text-right">{price(t.entry)}</td>
      <td className="py-1 pr-3 text-right">{price(t.exit)}</td>
      <td className="py-1 pr-3 whitespace-nowrap">{t.reason}</td>
      <td className="py-1 pr-3 text-right">{formatDuration(t.bars * 5 * 60_000)}</td>
      <td className="py-1 pr-3 text-right">{formatAmount(t.qty, 5)}</td>
      <td className={`py-1 pr-3 text-right whitespace-nowrap ${tone(t.net)}`}>
        {money(t.net, quote)}
      </td>
      <td className={`py-1 text-right ${tone(t.r)}`}>{formatSigned(t.r, 2)} R</td>
    </tr>
  );
}

/**
 * Backtest de BTC5m : rejoue le script sur les dernières bougies de 5 min de la plateforme
 * affichée et présente la courbe, les statistiques et la liste des trades.
 */
export function Btc5mBacktest({
  source,
  coin,
  options,
  higherInterval,
  quote,
}: {
  source: MarketSource;
  coin: string;
  options: Btc5mOptions;
  higherInterval: Interval;
  quote: string;
}) {
  const [fee, setFee] = useState('0,045');
  const [history, setHistory] = useState<History>('platform');
  const [compare, setCompare] = useState(false);
  const binanceOk = (binance.BN_PERPS as readonly string[]).includes(coin);
  const [state, setState] = useState<
    | { status: 'idle' }
    | { status: 'loading'; what: string }
    | { status: 'error'; message: string }
    | ({ status: 'done' } & Loaded)
  >({ status: 'idle' });
  const market = `${source.exchange}:${source.kind}:${coin}`;
  const [loadedFor, setLoadedFor] = useState(market);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  if (loadedFor !== market) {
    setLoadedFor(market);
    setState({ status: 'idle' });
  }

  const run = () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const opts = { signal: controller.signal };
    const months = history === 'platform' || !binanceOk ? null : history;
    let job: Promise<[Candle[], Candle[]]>;
    let origin: string;
    let loadedQuote: string;
    if (months === null) {
      setState({ status: 'loading', what: `${formatAmount(BARS, 0)} bougies de ${source.label}` });
      job = Promise.all([
        source.fetchCandles(coin, '5m', BARS, opts),
        source.fetchCandles(coin, higherInterval, HIGHER_BARS, opts),
      ]);
      origin = `${source.label}, prix du dernier échange en ${quote}`;
      loadedQuote = quote;
    } else {
      const bars = months * MONTH_BARS;
      const higherBars = Math.ceil((bars * 300_000) / options.higherMs) + HIGHER_BARS;
      setState({
        status: 'loading',
        what: `${months} mois de Binance (${formatAmount(bars, 0)} bougies)`,
      });
      job = Promise.all([
        binance.fetchKlineHistory(coin, '5m', bars, opts),
        binance.fetchKlineHistory(coin, higherInterval, higherBars, opts),
      ]);
      origin = `Binance, contrat ${binance.bnSymbol(coin)} réglé en USDT : ce ne sont pas les prix de ${source.label}`;
      loadedQuote = 'USDT';
    }
    job
      .then(([candles, higher]) =>
        setState({ status: 'done', candles, higher, at: Date.now(), origin, quote: loadedQuote }),
      )
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: e instanceof Error ? e.message : 'erreur inconnue',
        });
      });
  };

  const feeValue = Number(fee.replace(',', '.'));
  const feeOk = Number.isFinite(feeValue) && feeValue >= 0 && feeValue <= 1;
  const computed = useMemo(() => {
    if (state.status !== 'done' || !feeOk) return null;
    const { candles, higher, at } = state;
    const closed = candles.filter((c) => c.closeTime < at).length;
    const trend = higherTrendFrom(candles, higher, options.higherLength);
    return {
      closed,
      trend,
      backtest: btc5mBacktest(btc5m(candles, closed, trend, options), candles, feeValue / 100),
    };
  }, [state, options, feeOk, feeValue]);
  const variants = useMemo<Btc5mVariantResult[] | null>(() => {
    if (!compare || !computed || state.status !== 'done') return null;
    return btc5mVariants(state.candles, computed.closed, computed.trend, options, feeValue / 100);
  }, [compare, computed, state, options, feeValue]);
  const result = computed?.backtest;
  const shownQuote = state.status === 'done' ? state.quote : quote;

  const s = result?.stats;
  const recent = result ? [...result.trades].reverse() : [];

  return (
    <section
      aria-labelledby="btc5m-backtest"
      className="@container flex flex-col gap-3 rounded-lg border border-line p-3"
    >
      <div className="flex flex-wrap items-end gap-3">
        <h3 id="btc5m-backtest" className="text-sm font-semibold text-text">
          Backtest BTC5m
        </h3>
        <label className="flex items-center gap-2 text-xs text-muted">
          Frais par côté (%)
          <input
            inputMode="decimal"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
            aria-invalid={!feeOk}
            className="tabular w-20 rounded-md border border-line bg-bg px-2 py-1 text-sm text-text"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted">
          Historique
          <select
            value={String(history)}
            onChange={(e) =>
              setHistory(
                e.target.value === 'platform' ? 'platform' : (Number(e.target.value) as 1 | 3 | 6),
              )
            }
            className="rounded-md border border-line bg-bg px-2 py-1 text-sm text-text"
          >
            <option value="platform">{source.label}, 5 000 bougies</option>
            {binanceOk &&
              [1, 3, 6].map((m) => (
                <option key={m} value={m}>
                  Binance {binance.bnSymbol(coin)} (USDT), {m} mois
                </option>
              ))}
          </select>
        </label>
        <button
          type="button"
          onClick={run}
          disabled={state.status === 'loading'}
          className="rounded-md border border-line px-3 py-1.5 text-sm text-text hover:bg-raised disabled:opacity-60"
        >
          {state.status === 'loading'
            ? `Chargement de ${state.what}…`
            : state.status === 'done'
              ? 'Relancer'
              : 'Lancer le backtest'}
        </button>
      </div>
      <p className="text-xs text-muted">
        Rejoue le script sur l’historique choisi, en bougies de 5 min, avec les réglages de
        l’indicateur. Entrée à la clôture du signal ; sortie au SL ou au TP (le SL d’abord si les
        deux sont touchés dans la même bougie), à la clôture si le suivi s’arrête ({options.maxBars}{' '}
        bougies) ou si un signal inverse arrive. Frais à l’entrée et à la sortie (0,045 % : palier
        de base « taker » d’Hyperliquid), sans glissement de prix. Résultats passés : ils ne disent
        rien des résultats futurs.
      </p>
      {!feeOk && <p className="text-xs text-down">Frais : un nombre entre 0 et 1 %.</p>}
      {state.status === 'error' && (
        <p className="text-xs text-down">
          {source.label} n’a pas renvoyé l’historique : {state.message}
        </p>
      )}
      {result && s && (
        <>
          <p className="text-xs text-muted">
            {state.status === 'done' && `${state.origin}. `}Période : du{' '}
            {result.from === null ? '–' : formatDateTime(result.from)} au{' '}
            {result.to === null ? '–' : formatDateTime(result.to)} (
            {formatAmount(state.status === 'done' ? state.candles.length : 0, 0)} bougies).
            {result.open &&
              ` Un trade ${result.open.side === 'up' ? 'LONG' : 'SHORT'} est encore suivi : il n’est pas compté.`}
          </p>
          {s.trades === 0 ? (
            <p className="text-sm text-muted">Aucun trade clos sur cette période.</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-2 @xl:grid-cols-4 @4xl:grid-cols-6">
                <Tile label={`Résultat net (${shownQuote})`} className={tone(s.net)}>
                  {formatSigned(s.net, 2)}
                </Tile>
                <Tile label={`Avant frais (${shownQuote})`} className={tone(s.gross)}>
                  {formatSigned(s.gross, 2)}
                </Tile>
                <Tile label={`1re / 2e moitié (${shownQuote})`}>
                  <span className={tone(result.halves[0])}>
                    {formatSigned(result.halves[0], 0)}
                  </span>{' '}
                  /{' '}
                  <span className={tone(result.halves[1])}>
                    {formatSigned(result.halves[1], 0)}
                  </span>
                </Tile>
                <Tile label="Trades clos">{s.trades}</Tile>
                <Tile label="Gagnants">
                  {pct(s.winRate)}{' '}
                  <span className="text-xs font-normal text-muted">
                    ({s.wins} / {s.trades})
                  </span>
                </Tile>
                <Tile label="Facteur de profit">{num(s.profitFactor)}</Tile>
                <Tile label="Moyenne par trade" className={tone(s.avgR)}>
                  {s.avgR === null ? '–' : `${formatSigned(s.avgR, 2)} R`}
                </Tile>
                <Tile
                  label={`Baisse max (${shownQuote})`}
                  className={s.maxDrawdown > 0 ? 'text-down' : 'text-text'}
                >
                  {formatAmount(s.maxDrawdown, 2)}
                </Tile>
                <Tile label={`Gain moyen (${shownQuote})`} className="text-mint">
                  {num(s.avgWin)}
                </Tile>
                <Tile label={`Perte moyenne (${shownQuote})`} className="text-down">
                  {num(s.avgLoss)}
                </Tile>
                <Tile label={`Meilleur / pire (${shownQuote})`}>
                  <span className="text-mint">{num(s.best)}</span> /{' '}
                  <span className="text-down">{num(s.worst)}</span>
                </Tile>
                <Tile label={`Frais payés (${shownQuote})`}>{formatAmount(s.fees, 2)}</Tile>
                <Tile label="Pertes d’affilée (max)">{s.longestLosingStreak}</Tile>
                <Tile label="Durée moyenne">
                  {s.avgBars === null ? '–' : formatDuration(s.avgBars * 5 * 60_000)}
                </Tile>
              </dl>
              <EquityChart points={result.equity} />
              <p className="text-xs text-muted">
                Sorties : {result.byReason.TP} TP, {result.byReason.SL} SL,{' '}
                {result.byReason['Fin du suivi']} fins de suivi, {result.byReason['Signal inverse']}{' '}
                signaux inverses.
              </p>
              <div className="overflow-x-auto">
                <table className="tabular w-full min-w-[32rem] text-xs text-muted">
                  <caption className="sr-only">Résultats par catégorie</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="pb-1 text-left font-normal">
                        Catégorie
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Trades
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Gagnants
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Net
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Facteur
                      </th>
                      <th scope="col" className="pb-1 text-right font-normal">
                        Moyenne
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <BreakdownRow label="Doré ★" s={result.byQuality[2]} quote={shownQuote} />
                    <BreakdownRow label="Normal" s={result.byQuality[1]} quote={shownQuote} />
                    <BreakdownRow label="Faible" s={result.byQuality[0]} quote={shownQuote} />
                    <BreakdownRow label="Cassure" s={result.byKind.breakout} quote={shownQuote} />
                    <BreakdownRow label="Repli" s={result.byKind.retest} quote={shownQuote} />
                    <BreakdownRow label="LONG" s={result.bySide.up} quote={shownQuote} />
                    <BreakdownRow label="SHORT" s={result.bySide.down} quote={shownQuote} />
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  aria-expanded={compare}
                  onClick={() => setCompare((v) => !v)}
                  className="self-start rounded-md border border-line px-3 py-1.5 text-sm text-text hover:bg-raised"
                >
                  {compare ? 'Masquer la comparaison' : 'Comparer des variantes'}
                </button>
                {variants && (
                  <>
                    <p className="text-xs text-muted">
                      Chaque ligne change un réglage par rapport aux réglages actuels, sur les mêmes
                      bougies. Une variante n’est solide que si elle tient sur les deux moitiés de
                      la période ; choisir la meilleure ligne après coup surestime ce qu’elle aurait
                      donné.
                    </p>
                    <div className="overflow-x-auto">
                      <table className="tabular w-full min-w-[46rem] text-xs text-muted">
                        <caption className="sr-only">Comparaison des variantes</caption>
                        <thead>
                          <tr>
                            <th scope="col" className="pb-1 pr-3 text-left font-normal">
                              Variante
                            </th>
                            {[
                              'Trades',
                              'Gagnants',
                              'Avant frais',
                              'Frais',
                              'Net',
                              'Facteur',
                              'Baisse max',
                              '1re moitié',
                              '2e moitié',
                            ].map((h) => (
                              <th key={h} scope="col" className="pb-1 pr-3 text-right font-normal">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="text-text">
                          {variants.map(({ variant, stats: v, halves }) => (
                            <tr key={variant.label} className="border-t border-line">
                              <th scope="row" className="py-1 pr-3 text-left font-normal">
                                {variant.label}
                              </th>
                              <td className="py-1 pr-3 text-right">{v.trades}</td>
                              <td className="py-1 pr-3 text-right">{pct(v.winRate)}</td>
                              <td className={`py-1 pr-3 text-right ${tone(v.gross)}`}>
                                {formatSigned(v.gross, 0)}
                              </td>
                              <td className="py-1 pr-3 text-right">{formatAmount(v.fees, 0)}</td>
                              <td className={`py-1 pr-3 text-right font-semibold ${tone(v.net)}`}>
                                {formatSigned(v.net, 0)}
                              </td>
                              <td className="py-1 pr-3 text-right">{num(v.profitFactor)}</td>
                              <td className="py-1 pr-3 text-right">
                                {formatAmount(v.maxDrawdown, 0)}
                              </td>
                              <td className={`py-1 pr-3 text-right ${tone(halves[0])}`}>
                                {formatSigned(halves[0], 0)}
                              </td>
                              <td className={`py-1 pr-3 text-right ${tone(halves[1])}`}>
                                {formatSigned(halves[1], 0)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-xs text-muted">Montants en {shownQuote}.</p>
                  </>
                )}
              </div>
              <div className="max-h-96 overflow-auto">
                <table className="tabular w-full min-w-[52rem] text-xs text-muted">
                  <caption className="sr-only">Trades, du plus récent au plus ancien</caption>
                  <thead className="sticky top-0 bg-panel">
                    <tr>
                      {['Entrée le', 'Sens', 'Type', 'Qualité'].map((h) => (
                        <th key={h} scope="col" className="pb-1 pr-3 text-left font-normal">
                          {h}
                        </th>
                      ))}
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Entrée
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Sortie
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-left font-normal">
                        Motif
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Durée
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Taille (BTC)
                      </th>
                      <th scope="col" className="pb-1 pr-3 text-right font-normal">
                        Net
                      </th>
                      <th scope="col" className="pb-1 text-right font-normal">
                        R
                      </th>
                    </tr>
                  </thead>
                  <tbody className="text-text">
                    {recent.map((t) => (
                      <TradeRow key={t.entryTime} t={t} quote={shownQuote} />
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
