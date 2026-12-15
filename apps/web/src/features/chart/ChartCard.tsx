import { useMemo, useState } from 'react';
import {
  EMA_WARMUP_BARS,
  BTC5M_COLORS,
  INTERVAL_LABEL,
  labSignals,
  labTrades,
  closedCandles,
  isCalendarInterval,
  btc5m as readBtc5m,
  fiveMin as readFiveMin,
  higherTrendFrom,
  signalPro,
  type ExchangeId,
  type Interval,
  type MarketKind,
} from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { Menu, MenuToggle } from '../../ui/Menu.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Select } from '../../ui/Select.tsx';
import { formatCountdown, formatDateTime, formatPct, formatPrice } from '../market/format.ts';
import { FEED_LABEL } from '../market/feedLabel.ts';
import { EXCHANGE_LABEL, EXCHANGE_ORDER, KIND_LABEL, KIND_ORDER } from '../market/sources.ts';
import { MarketPicker } from '../picker/MarketPicker.tsx';
import type { MarketRef } from '../picker/marketRef.ts';
import type { FavoritesApi } from '../picker/useFavorites.ts';
import type { MarketState } from '../market/useMarket.ts';
import { DrawingBar } from './DrawingBar.tsx';
import { PriceChart } from './PriceChart.tsx';
import { TradingViewChart } from './TradingViewChart.tsx';
import { tradingViewSymbol } from './tradingView.ts';
import { CHART_VIEWS, CHART_VIEW_LABEL, useChartView, type ChartView } from './useChartView.ts';
import { DRAWING_HINT, DRAWING_LABEL, useDrawings } from './useDrawings.ts';
import {
  INDICATORS,
  INDICATOR_COLOR,
  INDICATOR_LABEL,
  useIndicators,
  type IndicatorSet,
} from './useIndicators.ts';
import { Btc5mBacktest } from './Btc5mBacktest.tsx';
import { Btc5mDashboard } from './Btc5mDashboard.tsx';
import { LabDashboard, LabPanel } from './LabPanel.tsx';
import { labDrawing, mergeDrawings, useLabTracking } from './labDrawing.ts';
import { btc5mDrawing } from './Btc5mPrimitive.ts';
import { FiveMinPanel } from './FiveMinPanel.tsx';
import { useHigherCandles } from './useHigherCandles.ts';
import { SignalProPanel } from './SignalProPanel.tsx';
import { IndicatorPanel } from './IndicatorPanel.tsx';
import { indicatorLabel, overlayEmas } from './indicatorSettings.ts';
import type { ChartIndicators } from './PriceChart.tsx';
import { ZonePanel } from './ZonePanel.tsx';
import { useKillzoneBands, useSessionLines, useZoneSettings } from './useZones.ts';
import { LEVEL_GROUPS, LEVEL_GROUP_LABEL, useLevelGroups, useLevels } from './useLevels.ts';

/** Libellés courts : « 1m » et « 1M » se confondraient. */
const SHORT_INTERVAL: Record<Interval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1h',
  '4h': '4h',
  '1d': '1j',
  '1w': '1sem',
  '1M': '1mois',
};

const HEIGHTS: Record<number, string> = {
  1: 'h-[300px] md:h-[340px]',
  2: 'h-[360px] md:h-[510px]',
  3: 'h-[420px] md:h-[640px]',
};

/** Plus de hauteur quand RSI ou Stoch RSI ajoutent des panneaux. */
const HEIGHTS_WITH_PANES: Record<number, string> = {
  1: 'h-[420px] md:h-[460px]',
  2: 'h-[520px] md:h-[600px]',
  3: 'h-[580px] md:h-[760px]',
};

function Key({ color, children }: { color: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className="h-0.5 w-3 rounded" style={{ backgroundColor: color }} />
      {children}
    </span>
  );
}

export function ChartCard({
  market,
  now,
  size,
  exchange,
  onExchange,
  onKind,
  onInterval,
  favorites,
  onMarket,
}: {
  market: MarketState;
  now: number;
  size: number;
  exchange: ExchangeId;
  onExchange: (e: ExchangeId) => void;
  onKind: (k: MarketKind) => void;
  onInterval: (i: Interval) => void;
  favorites: FavoritesApi;
  onMarket: (m: MarketRef) => void;
}) {
  const { candles, interval, coin, source } = market;
  const [view, chooseView] = useChartView();
  // Une fois ouvert, TradingView reste en place : ses dessins survivent à un aller-retour.
  const [opened, setOpened] = useState(view === 'tradingview');
  const external = view === 'tradingview';
  const onView = (next: ChartView) => {
    chooseView(next);
    if (next === 'tradingview') setOpened(true);
  };
  const indicators = useIndicators();
  const groups = useLevelGroups();
  const marketKey = `${source.exchange}:${source.kind}:${coin}`;
  const drawings = useDrawings(marketKey);
  const { tool, selected } = drawings;
  const selectedKind = drawings.list.find((d) => d.id === selected)?.kind;
  const levels = useLevels(
    source,
    coin,
    LEVEL_GROUPS.some((g) => groups.set[g]),
  );
  const zoneApi = useZoneSettings();
  const zones = zoneApi.settings;
  const [tuning, setTuning] = useState(false);
  const [tuningIndicators, setTuningIndicators] = useState(false);
  // Une bande de deux heures n'a pas de sens sur des bougies de 4 h ou d'un jour.
  const daily = interval === '1d' || isCalendarInterval(interval);
  const bandsAvailable = interval !== '4h' && !daily;
  const bands = useKillzoneBands(
    zones.zones,
    candles[0]?.openTime,
    candles.at(-1)?.openTime,
    zones.killzones && bandsAvailable,
  );
  const sessions = useSessionLines(source, coin, zones.venues, zones.sessions);
  // Le VWAP est ancré sur la journée UTC : sans objet à partir des bougies d'un jour.
  const vwapAvailable = !daily;
  const shown: IndicatorSet = { ...indicators.set, vwap: indicators.set.vwap && vwapAvailable };
  const { settings } = indicators;
  const closedCount = closedCandles(candles, now).length;
  const lastClosed = candles[closedCount - 1];
  const signal = useMemo(
    () => (shown.signalPro ? signalPro(candles, closedCount, settings.signalPro) : null),
    [shown.signalPro, candles, closedCount, settings.signalPro],
  );
  // 5Min est prévu pour des bougies de 5 minutes : rien n'est tracé sur les autres intervalles.
  const fiveMinOn = shown.fiveMin && interval === '5m';
  const fiveMin = useMemo(
    () => (fiveMinOn ? readFiveMin(candles, closedCount, settings.fiveMin) : null),
    [fiveMinOn, candles, closedCount, settings.fiveMin],
  );
  // BTC5m tourne sur toutes les unités, comme le script : son tableau signale l'unité attendue.
  const btc5mOn = shown.btc5m;
  const { higherMs, higherLength } = settings.btc5m;
  const higherInterval: Interval =
    higherMs === 15 * 60_000 ? '15m' : higherMs === 4 * 3_600_000 ? '4h' : '1h';
  const higherFeed = useHigherCandles(source, coin, higherInterval, btc5mOn);
  const btc5m = useMemo(() => {
    if (!btc5mOn) return null;
    const higher = higherFeed.candles;
    const trend = higher ? higherTrendFrom(candles, higher, higherLength) : candles.map(() => null);
    return readBtc5m(candles, closedCount, trend, settings.btc5m);
  }, [btc5mOn, higherFeed.candles, candles, closedCount, higherLength, settings.btc5m]);
  const btc5mBoxes = btc5m && settings.btc5m.boxes ? btc5m.boxes : null;
  const chartBands = useMemo(
    () =>
      btc5mBoxes
        ? [
            ...bands,
            ...btc5mBoxes.map((r) => ({
              start: r.start,
              end: r.end,
              label: r.session === 'london' ? 'Londres' : 'New York',
              rgb: '255, 193, 7',
              top: r.high,
              bottom: r.low,
            })),
          ]
        : bands,
    [bands, btc5mBoxes],
  );
  // Suivi papier du labo : trades rejoués sur les bougies du graphique (Hyperliquid, en direct).
  const lab = useLabTracking();
  const labLive = useMemo(() => {
    const t = lab.tracking;
    if (!shown.lab || !t || t.tf !== interval || t.coin !== coin) return null;
    const trades = labTrades(
      candles,
      closedCount,
      labSignals(candles, t.method, t.p),
      t.stopAtr,
      t.feeRate,
    );
    return { tracking: t, trades, drawing: labDrawing(trades, candles, t) };
  }, [shown.lab, lab.tracking, interval, coin, candles, closedCount]);
  const btc5mDraw = useMemo(
    () => (btc5m ? btc5mDrawing(btc5m, candles, settings.btc5m) : null),
    [btc5m, candles, settings.btc5m],
  );
  const chartDrawing = useMemo(
    () => mergeDrawings(btc5mDraw, labLive?.drawing ?? null),
    [btc5mDraw, labLive],
  );
  const emas = overlayEmas({ ...shown, fiveMin: fiveMinOn }, settings);
  const chartIndicators: ChartIndicators = {
    emas,
    vwap: shown.vwap || fiveMinOn,
    btc5mVwap: btc5mOn && settings.btc5m.vwapLine,
    hideBaseEmas: btc5mOn,
    rsi: shown.rsi ? settings.rsi : null,
    stochRsi: shown.stochRsi ? settings.stochRsi : null,
  };
  const current = candles.at(-1);
  const closesIn = current && current.closeTime >= now ? current.closeTime + 1 - now : null;
  const instrument = source.instrument(coin);
  const tvSymbol = tradingViewSymbol(source.exchange, source.kind, coin);

  const change = source.derivatives ? market.snapshot?.change24h : null;
  const levelCount =
    LEVEL_GROUPS.filter((g) => groups.set[g]).length +
    Number(zones.sessions) +
    Number(zones.killzones && bandsAvailable);

  // « xyz:NVDA » : marché ouvert sur Hyperliquid par un tiers.
  const operator = instrument.symbol.includes(':') ? instrument.symbol.split(':')[0] : null;
  const title = `${instrument.base} ${KIND_LABEL[source.kind].toLowerCase()}`;

  return (
    <Card
      title={title}
      heading={
        <MarketPicker
          title={title}
          current={{ exchange: source.exchange, kind: source.kind, coin }}
          favorites={favorites}
          onPick={onMarket}
        />
      }
      aside={
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <Select
            label="Exchange"
            options={EXCHANGE_ORDER}
            value={exchange}
            onChange={onExchange}
            format={(e) => EXCHANGE_LABEL[e]}
          />
          <Segmented
            label="Type de marché"
            options={KIND_ORDER}
            value={source.kind}
            onChange={onKind}
            format={(k) => KIND_LABEL[k]}
          />
        </div>
      }
      note={
        <p>
          Source : {source.label}, {instrument.symbol}{' '}
          {source.kind === 'spot' ? 'spot' : 'perpétuel'}, prix du dernier échange en{' '}
          {instrument.quote}. EMA sur clôtures, préchauffage de {EMA_WARMUP_BARS} bougies (EMA
          50/200 affichées après 4 × leur période). Bougies d’une semaine du lundi 00:00 UTC, d’un
          mois du 1er 00:00 UTC ; tout l’historique reçu est affiché et les EMA commencent plus
          loin.
          {source.exchange === 'hyperliquid' &&
            ' Sur Hyperliquid, elles sont construites avec ses bougies d’un jour.'}{' '}
          VWAP ancré à 00:00 UTC, volume de cette plateforme. RSI de Wilder. Niveaux : jour, semaine
          (lundi) et mois en UTC, bougies 1d de cette plateforme. Graphique TradingView Lightweight
          Charts™. Vue TradingView : graphique et données fournis par TradingView, chargés seulement
          si tu l’ouvres ; niveaux, Killzones et dessins de SENTINEL n’y figurent pas. Ses
          indicateurs et dessins s’effacent au rechargement de la page ou au changement de marché.
          SignalPro (confluence) : reprise de ton script Pine en lecture de tendance seulement, sur
          bougies clôturées. Confluence haussière si la clôture est au-dessus de l’EMA 200, l’EMA 9
          au-dessus de l’EMA 21, le RSI 14 entre 50 et 70, le MACD (12, 26, 9) au-dessus de son
          signal et l’ADX 14 au-dessus de 20 avec +DI au-dessus de −DI ; baissière, l’inverse avec
          RSI entre 30 et 50. Flèche au début de chaque confluence, bougies clôturées colorées selon
          l’état (gris : aucune). Ce n’est pas un conseil : ni achat, ni vente, ni entrée, ni stop,
          ni objectif. Les valeurs citées ici sont celles d’origine, modifiables avec « Régler les
          indicateurs ». 5Min (reprise après repli) : reprise de ton script Pine, en bougies de 5
          min seulement. Tendance haussière si la clôture est au-dessus de l’EMA 50 et du VWAP,
          l’EMA 9 au-dessus de l’EMA 21, et la dernière bougie de 15 min clôturée au-dessus de son
          EMA 50 (15 min reconstituées avec les bougies de 5 min, alignées sur l’heure UTC). Flèche
          jaune « R » quand le prix a touché l’EMA 9 dans les 3 dernières bougies puis clôture
          au-delà, bougie de même sens et au-delà de l’extrême précédent, RSI 7 entre 50 et 75 (25
          et 50 à la baisse), volume au-dessus de sa moyenne sur 20 bougies, au moins 3 bougies
          après la flèche précédente. Là encore, aucun conseil. BTC5m (cassures et replis) : reprise
          de ton script Pine, en bougies de 5 min seulement. Range d’ouverture de Londres
          (08:00-08:15, heure de Londres, fenêtre dorée jusqu’à 10:00) et de New York (09:30-09:45,
          heure de New York, fenêtre jusqu’à 11:30), du lundi au vendredi, en rectangles dorés ;
          hors de ces fenêtres, range des 12 dernières bougies. Taille du range contrôlée en ATR 14.
          Cassure : clôture au-delà du range, bougie de même sens. Repli : retour sur le niveau
          cassé dans les 12 bougies, à 0,2 ATR près, puis clôture du bon côté. Filtres : bougie
          d’une heure close face à son EMA 50 (relevée sur cette plateforme), VWAP et volume. Flèche
          dorée « ★ » : filtres alignés sur un range d’ouverture pendant sa fenêtre ; turquoise ou
          rouge : filtres alignés ; grise : un filtre manque. Aucun conseil, ni entrée, ni stop, ni
          objectif.
        </p>
      }
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        {current && (
          <p>
            <span className="figure text-4xl leading-11 tracking-tight">
              <span className="sr-only">Dernier échange </span>
              {formatPrice(current.close)}
            </span>{' '}
            <span className="ml-1 text-sm text-muted">{instrument.quote}</span>
            {change != null && (
              <span
                className={`tabular ml-3 text-base font-semibold ${change > 0 ? 'text-mint' : change < 0 ? 'text-down' : 'text-muted'}`}
              >
                {formatPct(change)} <span className="text-sm font-normal text-muted">sur 24 h</span>
              </span>
            )}
            <span className="block text-xs text-muted">
              Dernier échange {EXCHANGE_LABEL[source.exchange]}, flux {FEED_LABEL[market.feed]}
              {operator &&
                `. Contrat synthétique de l’opérateur ${operator}, pas le titre coté en Bourse`}
            </span>
          </p>
        )}
        {!external && (
          <dl className="flex gap-x-6 text-xs text-muted">
            {lastClosed && (
              <div>
                <dt>Clôture précédente ({INTERVAL_LABEL[interval]})</dt>
                <dd
                  className="tabular text-sm text-text"
                  title={formatDateTime(lastClosed.closeTime + 1)}
                >
                  {formatPrice(lastClosed.close)}
                </dd>
              </div>
            )}
            {closesIn != null && (
              <div>
                <dt>Bougie close dans</dt>
                <dd className="tabular text-sm text-text">{formatCountdown(closesIn)}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
      <div className="relative mb-2 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-3">
        <Segmented
          label="Graphique"
          options={CHART_VIEWS}
          value={view}
          onChange={onView}
          format={(v) => CHART_VIEW_LABEL[v]}
        />
        {/* TradingView a ses propres intervalles. */}
        {!external && (
          <>
            <Segmented
              label="Intervalle"
              options={source.intervals}
              value={interval}
              onChange={onInterval}
              format={(i) => SHORT_INTERVAL[i]}
              describe={(i) => INTERVAL_LABEL[i]}
              dense
            />
            <Menu label="Indicateurs" count={INDICATORS.filter((id) => shown[id]).length}>
              {(close) => (
                <>
                  {INDICATORS.map((id) => {
                    const disabled = id === 'vwap' && !vwapAvailable;
                    return (
                      <MenuToggle
                        key={id}
                        checked={shown[id]}
                        disabled={disabled}
                        color={INDICATOR_COLOR[id]}
                        hint={disabled ? 'Sans objet à partir des bougies d’un jour' : undefined}
                        onChange={() => indicators.toggle(id)}
                      >
                        {id === 'lab' ? INDICATOR_LABEL.lab : indicatorLabel(id, settings)}
                      </MenuToggle>
                    );
                  })}
                  <button
                    type="button"
                    aria-expanded={tuningIndicators}
                    aria-controls="indicator-settings"
                    onClick={() => {
                      setTuningIndicators((v) => !v);
                      close();
                    }}
                    className="mt-1 min-h-10 w-full rounded-lg border-t border-line/60 px-2.5 text-left text-sm text-muted hover:bg-line/60 hover:text-text"
                  >
                    {tuningIndicators
                      ? 'Fermer le réglage des indicateurs'
                      : 'Régler les indicateurs'}
                  </button>
                </>
              )}
            </Menu>
            <Menu label="Niveaux" count={levelCount}>
              {(close) => (
                <>
                  {LEVEL_GROUPS.map((g) => (
                    <MenuToggle key={g} checked={groups.set[g]} onChange={() => groups.toggle(g)}>
                      {LEVEL_GROUP_LABEL[g]}
                    </MenuToggle>
                  ))}
                  <MenuToggle
                    checked={zones.sessions}
                    onChange={() => zoneApi.update({ sessions: !zones.sessions })}
                  >
                    Hauts et bas par session
                  </MenuToggle>
                  <MenuToggle
                    checked={zones.killzones && bandsAvailable}
                    disabled={!bandsAvailable}
                    hint={bandsAvailable ? undefined : 'Visibles jusqu’aux bougies de 1 h'}
                    onChange={() => zoneApi.update({ killzones: !zones.killzones })}
                  >
                    Killzones
                  </MenuToggle>
                  <button
                    type="button"
                    aria-expanded={tuning}
                    onClick={() => {
                      setTuning((v) => !v);
                      close();
                    }}
                    className="mt-1 min-h-10 w-full rounded-lg border-t border-line/60 px-2.5 text-left text-sm text-muted hover:bg-line/60 hover:text-text"
                  >
                    {tuning ? 'Fermer le réglage des sessions' : 'Régler sessions et Killzones'}
                  </button>
                </>
              )}
            </Menu>
            <p className="flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-muted sm:ml-auto">
              {!btc5mOn && (
                <>
                  <Key color="var(--color-mint)">EMA 9</Key>
                  <Key color="var(--color-warn)">EMA 26</Key>
                </>
              )}
              {emas.map((e) => (
                <Key key={e.period} color={e.color}>{`EMA ${e.period}`}</Key>
              ))}
              {chartIndicators.vwap && <Key color={INDICATOR_COLOR.vwap}>VWAP</Key>}
              {chartIndicators.btc5mVwap && <Key color={BTC5M_COLORS.vwap}>VWAP BTC5m</Key>}
              {shown.rsi && (
                <Key color={INDICATOR_COLOR.rsi}>{indicatorLabel('rsi', settings)}</Key>
              )}
              {shown.stochRsi && <Key color={INDICATOR_COLOR.stochRsi}>Stoch RSI</Key>}
            </p>
          </>
        )}
      </div>
      {opened && (
        <div hidden={!external}>
          {tvSymbol ? (
            <TradingViewChart key={tvSymbol} symbol={tvSymbol} interval={interval} size={size} />
          ) : (
            <Pending>
              TradingView ne propose pas ce marché, créé sur Hyperliquid par l’opérateur {operator}.
              Il reste visible dans la vue Sentinel.
            </Pending>
          )}
        </div>
      )}
      {!external && (
        <>
          {tuningIndicators && <IndicatorPanel api={indicators} shown={shown} />}
          {tuning && <ZonePanel api={zoneApi} />}
          {(sessions.failed || sessions.missing.length > 0) && (
            <p role="status" className="mb-2 text-xs text-warn">
              {sessions.failed
                ? `${source.label} n’a pas renvoyé les bougies de 15 min : hauts et bas par session non affichés.`
                : `Bougies incomplètes, haut et bas non affichés : ${sessions.missing.join(', ')}.`}
            </p>
          )}
          <div className="flex flex-col gap-2 md:flex-row">
            <DrawingBar
              drawings={drawings}
              marketLabel={`${instrument.base} ${KIND_LABEL[source.kind]} ${EXCHANGE_LABEL[source.exchange]}`}
            />
            <div
              className={`relative min-w-0 md:flex-1 ${(shown.rsi || shown.stochRsi ? HEIGHTS_WITH_PANES : HEIGHTS)[size] ?? HEIGHTS[2]}`}
            >
              <p
                role="status"
                className={
                  tool
                    ? 'pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-line bg-bg/90 px-2 py-1 text-xs text-text'
                    : 'sr-only'
                }
              >
                {tool
                  ? DRAWING_HINT[tool]
                  : selectedKind && `Dessin sélectionné : ${DRAWING_LABEL[selectedKind]}`}
              </p>
              {market.feed === 'error' && candles.length === 0 ? (
                <Pending>
                  Source {source.label} indisponible : {market.error} Les autres cartes restent
                  actives.
                </Pending>
              ) : (
                <PriceChart
                  candles={candles}
                  indicators={chartIndicators}
                  signal={signal}
                  fiveMin={fiveMin}
                  btc5m={chartDrawing}
                  levels={levels}
                  levelGroups={groups.set}
                  sessionLines={sessions.lines}
                  bands={chartBands}
                  drawings={drawings}
                  quote={instrument.quote}
                  seriesKey={`${marketKey}:${interval}`}
                  interval={interval}
                  warmup={EMA_WARMUP_BARS}
                />
              )}
              <div className="pointer-events-none absolute top-1 right-16 z-10 flex flex-col items-end gap-1">
                {btc5m?.dashboard && settings.btc5m.dashboard && (
                  <Btc5mDashboard
                    dashboard={btc5m.dashboard}
                    options={settings.btc5m}
                    fiveMinutes={interval === '5m'}
                  />
                )}
                {labLive && <LabDashboard tracking={labLive.tracking} trades={labLive.trades} />}
              </div>
            </div>
          </div>
          {shown.btc5m && (
            <p className="text-xs text-muted">
              BTC5m : traduction de ton script Pine, affichage seulement (aucun ordre).{' '}
              {higherFeed.failed
                ? `${source.label} n’a pas renvoyé les bougies ${INTERVAL_LABEL[higherInterval]} : tendance non lue.`
                : `Tendance lue en ${INTERVAL_LABEL[higherInterval]} sur ${source.label}.`}
            </p>
          )}
          {shown.lab && (
            <LabPanel coin={coin} tracking={lab.tracking} onTrack={lab.set} interval={interval} />
          )}
          {shown.btc5m && (
            <Btc5mBacktest
              source={source}
              coin={coin}
              options={settings.btc5m}
              higherInterval={higherInterval}
              quote={instrument.quote}
            />
          )}
          {shown.fiveMin && (
            <FiveMinPanel
              fiveMin={fiveMin}
              options={settings.fiveMin}
              candles={candles}
              interval={interval}
            />
          )}
          {signal && (
            <SignalProPanel
              signal={signal}
              options={settings.signalPro}
              candles={candles}
              quote={instrument.quote}
              interval={interval}
            />
          )}
        </>
      )}
    </Card>
  );
}
