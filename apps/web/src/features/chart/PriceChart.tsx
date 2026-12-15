import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
  LineStyle,
  type IChartApi,
  type ISeriesMarkersPluginApi,
  type Time,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  ema,
  emaDisplayFrom,
  isCalendarInterval,
  rsi,
  stochRsi,
  vwapDaily,
  BTC5M_COLORS,
  type Candle,
  type Interval,
  type Levels,
  type FiveMin,
  type SignalPro,
} from '@sentinel/core';
import { formatPrice } from '../market/format.ts';
import { BandsPrimitive, type Band } from './BandsPrimitive.ts';
import { Btc5mPrimitive, type Btc5mDrawing } from './Btc5mPrimitive.ts';
import { attachDrawingPointer, type DrawingPointer } from './drawingPointer.ts';
import { DrawingsPrimitive } from './DrawingsPrimitive.ts';
import type { DrawingsApi } from './useDrawings.ts';
import type { OverlayEma } from './indicatorSettings.ts';
import { INDICATOR_COLOR } from './useIndicators.ts';
import {
  GROUP_LEVELS,
  LEVEL_COLOR,
  LEVEL_GROUPS,
  LEVEL_LABEL,
  type LevelGroupSet,
  type LevelLine,
} from './useLevels.ts';
import { CANVAS_FONT } from '../../ui/font.ts';

const COLORS = {
  bg: '#131F21',
  grid: '#1B2A2C',
  line: '#253436',
  text: '#94A3A6',
  up: '#50D2C1',
  down: '#F06B78',
  ema9: '#50D2C1',
  ema26: '#F5A524',
  /** Bougie clôturée sans confluence SignalPro. */
  neutral: '#64748B',
};

const toTime = (ms: number) => Math.floor(ms / 1000) as UTCTimestamp;
const hm = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dm = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' });
const full = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const inUtc = (o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: 'UTC' });
const yearOnly = inUtc({ year: 'numeric' });
const utcDay = inUtc({ day: '2-digit', month: 'short' });
const utcMonth = inUtc({ month: 'short' });
const utcDate = inUtc({ day: 'numeric', month: 'short', year: 'numeric' });
const utcMonthYear = inUtc({ month: 'long', year: 'numeric' });

/** Graduations : `type` vaut 0 pour un changement d'année, 1 pour un mois, 2 pour un jour. */
function tickLabel(ms: number, type: number, interval: Interval): string {
  if (!isCalendarInterval(interval)) return (type <= 2 ? dm : hm).format(ms);
  if (type === 0) return yearOnly.format(ms);
  return (interval === '1M' ? utcMonth : utcDay).format(ms);
}

/** Semaines et mois sont des périodes UTC : pas d'heure locale, qui ferait changer de jour. */
function crosshairLabel(ms: number, interval: Interval): string {
  if (interval === '1M') return utcMonthYear.format(ms);
  if (interval === '1w') return `Semaine du ${utcDate.format(ms)}`;
  return full.format(ms);
}

interface Series {
  candles: ISeriesApi<'Candlestick'>;
  volume: ISeriesApi<'Histogram'>;
  ema9: ISeriesApi<'Line'>;
  ema26: ISeriesApi<'Line'>;
}

/** Séries facultatives, recréées quand la sélection d'indicateurs change. */
interface Extra {
  emas: { period: number; series: ISeriesApi<'Line'> }[];
  vwap?: ISeriesApi<'Line'>;
  btc5mVwap?: ISeriesApi<'Line'>;
  rsi?: ISeriesApi<'Line'>;
  stochK?: ISeriesApi<'Line'>;
  stochD?: ISeriesApi<'Line'>;
}

/** Indicateurs facultatifs à tracer, avec leurs réglages. */
export interface ChartIndicators {
  /** EMA en plus de l'EMA 9/26, une courbe par période. */
  emas: OverlayEma[];
  vwap: boolean;
  /** VWAP de BTC5m : points violets (`plot.style_circles`). */
  btc5mVwap: boolean;
  /** Masque l'EMA 9/26, que le script BTC5m ne trace pas. */
  hideBaseEmas: boolean;
  rsi: { period: number; high: number; low: number } | null;
  stochRsi: { rsi: number; stoch: number; k: number; d: number; high: number; low: number } | null;
}

type Point = number | null | undefined;

interface PriceChartProps {
  candles: readonly Candle[];
  /** Indicateurs facultatifs : EMA et VWAP sur le graphique, RSI et Stoch RSI en panneaux. */
  indicators: ChartIndicators;
  /** Confluence SignalPro, calculée quand l'indicateur est affiché. */
  signal: SignalPro | null;
  /** Reprises de 5Min, calculées en bougies de 5 min quand l'indicateur est affiché. */
  fiveMin: FiveMin | null;
  /** Dessins de BTC5m (flèches, lignes Entrée / SL / TP, sorties). */
  btc5m: Btc5mDrawing | null;
  /** Niveaux (Opens, hauts et bas précédents) et groupes affichés. */
  levels: Levels | null;
  levelGroups: LevelGroupSet;
  /** Hauts et bas par session. */
  sessionLines: readonly LevelLine[];
  /** Killzones, en bandes derrière les bougies. */
  bands: readonly Band[];
  /** Dessins du marché affiché, outil actif et sélection. */
  drawings: DrawingsApi;
  /** Devise de cotation, affichée sur les mesures. */
  quote: string;
  /** Change à chaque instrument/intervalle : force un rechargement complet. */
  seriesKey: string;
  interval: Interval;
  /** Nombre de bougies de préchauffage à ne pas afficher. */
  warmup: number;
}

/**
 * Graphique TradingView Lightweight Charts™ : bougies, volume, EMA 9 et 26 sur clôtures.
 * Le logo d'attribution TradingView reste affiché (licence Apache 2.0).
 * Heures affichées dans le fuseau local du navigateur.
 */
export function PriceChart({
  candles,
  indicators,
  signal,
  fiveMin,
  btc5m,
  levels,
  levelGroups,
  sessionLines,
  bands,
  drawings,
  quote,
  seriesKey,
  interval,
  warmup,
}: PriceChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<Series | null>(null);
  const markers = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const loadedKey = useRef<string | null>(null);
  const loadedLen = useRef(0);
  const extra = useRef<Extra>({ emas: [] });
  const levelLines = useRef<IPriceLine[]>([]);
  const layer = useRef<DrawingsPrimitive | null>(null);
  const bandLayer = useRef<BandsPrimitive | null>(null);
  const btcLayer = useRef<Btc5mPrimitive | null>(null);
  const pointer = useRef<DrawingPointer | null>(null);
  const latestDrawings = useRef(drawings);
  const groupsKey = LEVEL_GROUPS.filter((g) => levelGroups[g]).join(',');
  const indicatorsKey = JSON.stringify(indicators);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const c = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: COLORS.bg },
        textColor: COLORS.text,
        fontFamily: CANVAS_FONT,
        attributionLogo: true,
        panes: { separatorColor: COLORS.line, separatorHoverColor: COLORS.grid },
      },
      grid: { vertLines: { color: COLORS.grid }, horzLines: { color: COLORS.grid } },
      rightPriceScale: { borderColor: COLORS.line },
      timeScale: {
        borderColor: COLORS.line,
        timeVisible: true,
        secondsVisible: false,
      },
      localization: { locale: 'fr-FR' },
      crosshair: { mode: CrosshairMode.Normal },
    });
    // Format de prix par série : les oscillateurs (0 à 100) ont le leur.
    const price = { type: 'custom' as const, minMove: 1e-8, formatter: formatPrice };
    const s: Series = {
      candles: c.addSeries(CandlestickSeries, {
        priceFormat: price,
        upColor: COLORS.up,
        downColor: COLORS.down,
        borderVisible: false,
        wickUpColor: COLORS.up,
        wickDownColor: COLORS.down,
      }),
      volume: c.addSeries(HistogramSeries, {
        priceScaleId: 'volume',
        priceFormat: { type: 'volume' },
        lastValueVisible: false,
        priceLineVisible: false,
      }),
      ema9: c.addSeries(LineSeries, {
        color: COLORS.ema9,
        lineWidth: 1,
        title: 'EMA 9',
        priceFormat: price,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
      }),
      ema26: c.addSeries(LineSeries, {
        color: COLORS.ema26,
        lineWidth: 1,
        title: 'EMA 26',
        priceFormat: price,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
      }),
    };
    c.priceScale('volume').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    markers.current = createSeriesMarkers(s.candles, []);
    const btc = new Btc5mPrimitive();
    s.candles.attachPrimitive(btc);
    btcLayer.current = btc;
    const zones = new BandsPrimitive();
    s.candles.attachPrimitive(zones);
    bandLayer.current = zones;
    const drawingLayer = new DrawingsPrimitive();
    s.candles.attachPrimitive(drawingLayer);
    const drawingPointer = attachDrawingPointer(el, drawingLayer, () => latestDrawings.current);
    chart.current = c;
    series.current = s;
    layer.current = drawingLayer;
    pointer.current = drawingPointer;
    return () => {
      drawingPointer.detach();
      c.remove();
      layer.current = null;
      bandLayer.current = null;
      btcLayer.current = null;
      pointer.current = null;
      chart.current = null;
      series.current = null;
      markers.current = null;
      loadedKey.current = null;
      extra.current = { emas: [] };
      levelLines.current = [];
    };
  }, []);

  useEffect(() => {
    chart.current?.applyOptions({
      timeScale: {
        tickMarkFormatter: (t: UTCTimestamp, type: number) =>
          tickLabel(Number(t) * 1000, type, interval),
      },
      localization: {
        timeFormatter: (t: UTCTimestamp) => crosshairLabel(Number(t) * 1000, interval),
      },
    });
  }, [interval]);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    const on = JSON.parse(indicatorsKey) as ChartIndicators;
    const { emas, ...others } = extra.current;
    for (const old of [...emas.map((e) => e.series), ...Object.values(others)]) c.removeSeries(old);
    while (c.panes().length > 1) c.removePane(c.panes().length - 1);
    const price = { type: 'custom' as const, minMove: 1e-8, formatter: formatPrice };
    const oscillator = {
      type: 'custom' as const,
      minMove: 0.1,
      formatter: (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }),
    };
    const line = (color: string, title: string, pane = 0) =>
      c.addSeries(
        LineSeries,
        {
          color,
          lineWidth: 1,
          title,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
          priceFormat: pane > 0 ? oscillator : price,
        },
        pane,
      );
    const level = (target: ISeriesApi<'Line'>, price: number) =>
      target.createPriceLine({
        price,
        color: COLORS.line,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '',
      });
    const next: Extra = {
      emas: on.emas.map((e) => ({ period: e.period, series: line(e.color, `EMA ${e.period}`) })),
    };
    if (on.vwap) next.vwap = line(INDICATOR_COLOR.vwap, 'VWAP');
    if (on.btc5mVwap)
      next.btc5mVwap = c.addSeries(LineSeries, {
        color: BTC5M_COLORS.vwap,
        lineWidth: 2,
        lineVisible: false,
        pointMarkersVisible: true,
        pointMarkersRadius: 1.5,
        title: 'VWAP',
        priceLineVisible: false,
        crosshairMarkerVisible: false,
        priceFormat: price,
      });
    const base = series.current;
    base?.ema9.applyOptions({ visible: !on.hideBaseEmas });
    base?.ema26.applyOptions({ visible: !on.hideBaseEmas });
    let pane = 1;
    if (on.rsi) {
      next.rsi = line(INDICATOR_COLOR.rsi, `RSI ${on.rsi.period}`, pane++);
      level(next.rsi, on.rsi.high);
      level(next.rsi, on.rsi.low);
    }
    if (on.stochRsi) {
      next.stochK = line(INDICATOR_COLOR.stochRsi, '%K', pane);
      next.stochD = line(COLORS.ema26, '%D', pane);
      level(next.stochK, on.stochRsi.high);
      level(next.stochK, on.stochRsi.low);
      pane++;
    }
    const panes = c.panes();
    panes[0]?.setStretchFactor(pane > 1 ? 3 : 1);
    for (let i = 1; i < panes.length; i++) panes[i]?.setStretchFactor(1);
    extra.current = next;
    // Rechargement complet des données, sans réinitialiser le zoom de l'utilisateur.
    if (loadedKey.current) loadedKey.current = `${loadedKey.current.split('|')[0] ?? ''}|~`;
  }, [indicatorsKey]);

  // Niveaux : lignes de prix sur la série de bougies, sans toucher aux données.
  useEffect(() => {
    const target = series.current?.candles;
    if (!target) return;
    for (const l of levelLines.current) target.removePriceLine(l);
    levelLines.current = [];
    const lines: LevelLine[] = [...sessionLines];
    for (const g of levels && groupsKey ? groupsKey.split(',') : []) {
      for (const id of GROUP_LEVELS[g as keyof LevelGroupSet] ?? []) {
        const price = levels?.[id];
        if (price != null) lines.push({ price, color: LEVEL_COLOR[id], title: LEVEL_LABEL[id] });
      }
    }
    levelLines.current = lines.map((l) =>
      target.createPriceLine({
        ...l,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
      }),
    );
  }, [levels, groupsKey, sessionLines]);

  useEffect(() => {
    const s = series.current;
    if (!s) return;
    if (candles.length === 0) {
      s.candles.setData([]);
      s.volume.setData([]);
      s.ema9.setData([]);
      s.ema26.setData([]);
      const { emas, ...others } = extra.current;
      for (const x of [...emas.map((e) => e.series), ...Object.values(others)]) x.setData([]);
      markers.current?.setMarkers([]);
      loadedKey.current = null;
      loadedLen.current = 0;
      return;
    }
    const closes = candles.map((c) => c.close);
    const e9 = ema(closes, 9);
    const e26 = ema(closes, 26);
    const x = extra.current;
    const ind = JSON.parse(indicatorsKey) as ChartIndicators;
    const cut = (values: Point[], from: number) => values.map((v, i) => (i < from ? null : v));
    const lines: [ISeriesApi<'Line'> | undefined, Point[]][] = [
      ...x.emas.map((e): [ISeriesApi<'Line'>, Point[]] => [
        e.series,
        cut(ema(closes, e.period), emaDisplayFrom(e.period)),
      ]),
      [x.vwap, x.vwap ? vwapDaily(candles) : []],
      [x.btc5mVwap, x.btc5mVwap ? vwapDaily(candles) : []],
      [x.rsi, x.rsi && ind.rsi ? rsi(closes, ind.rsi.period) : []],
    ];
    if (x.stochK && x.stochD && ind.stochRsi) {
      const o = ind.stochRsi;
      const st = stochRsi(closes, o.rsi, o.stoch, o.k, o.d);
      lines.push([x.stochK, st.k], [x.stochD, st.d]);
    }
    const states = signal?.state ?? [];
    const tint = (i: number) => {
      const st = states[i];
      if (st == null) return {};
      const color = st === 'up' ? COLORS.up : st === 'down' ? COLORS.down : COLORS.neutral;
      return { color, wickColor: color, borderColor: color };
    };
    const fullKey = `${seriesKey}|${indicatorsKey}`;
    const warm = Math.min(warmup, Math.max(0, candles.length - 50));
    // Peu de semaines et de mois existent : toutes les bougies sont montrées, seules les EMA attendent.
    const start = isCalendarInterval(interval) ? 0 : warm;

    const bar = (i: number) => {
      const c = candles[i] as Candle;
      return {
        candle: {
          time: toTime(c.openTime),
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          ...tint(i),
        },
        volume: {
          time: toTime(c.openTime),
          value: c.volume,
          color: c.close >= c.open ? 'rgba(80,210,193,0.35)' : 'rgba(240,107,120,0.35)',
        },
        e9: i < warm ? null : e9[i],
        e26: i < warm ? null : e26[i],
      };
    };

    const incremental =
      loadedKey.current === fullKey &&
      (candles.length === loadedLen.current || candles.length === loadedLen.current + 1);

    if (incremental) {
      for (let i = Math.max(start, loadedLen.current - 1); i < candles.length; i++) {
        const b = bar(i);
        s.candles.update(b.candle);
        s.volume.update(b.volume);
        if (b.e9 != null) s.ema9.update({ time: b.candle.time, value: b.e9 });
        if (b.e26 != null) s.ema26.update({ time: b.candle.time, value: b.e26 });
        for (const [target, values] of lines) {
          const v = values[i];
          if (target && v != null) target.update({ time: b.candle.time, value: v });
        }
      }
    } else {
      const bars = Array.from({ length: candles.length - start }, (_, k) => bar(start + k));
      s.candles.setData(bars.map((b) => b.candle));
      s.volume.setData(bars.map((b) => b.volume));
      s.ema9.setData(
        bars.flatMap((b) => (b.e9 == null ? [] : [{ time: b.candle.time, value: b.e9 }])),
      );
      s.ema26.setData(
        bars.flatMap((b) => (b.e26 == null ? [] : [{ time: b.candle.time, value: b.e26 }])),
      );
      for (const [target, values] of lines) {
        target?.setData(
          bars.flatMap((b, k) => {
            const v = values[start + k];
            return v == null ? [] : [{ time: b.candle.time, value: v }];
          }),
        );
      }
      if (loadedKey.current?.split('|')[0] !== seriesKey) {
        const visible = (container.current?.clientWidth ?? 1000) < 600 ? 60 : 120;
        chart.current?.timeScale().setVisibleLogicalRange({
          from: Math.max(0, bars.length - visible),
          to: bars.length + 5,
        });
      }
    }
    // Repères sur bougies clôturées, sans conseil d'achat ou de vente : flèche turquoise ou
    // rouge au début d'une confluence SignalPro, flèche jaune « R » à une reprise de 5Min.
    const mark = (index: number, side: 'up' | 'down', color: string, text?: string) => ({
      time: toTime((candles[index] as Candle).openTime),
      position: side === 'up' ? ('belowBar' as const) : ('aboveBar' as const),
      shape: side === 'up' ? ('arrowUp' as const) : ('arrowDown' as const),
      color,
      ...(text ? { text } : {}),
    });
    markers.current?.setMarkers(
      [
        ...(signal?.starts ?? []).map((m) =>
          mark(m.index, m.state, m.state === 'up' ? COLORS.up : COLORS.down),
        ),
        ...(fiveMin?.signals ?? []).map((m) => mark(m.index, m.side, INDICATOR_COLOR.fiveMin, 'R')),
      ]
        .filter((m) => Number(m.time) >= Number(toTime((candles[start] as Candle).openTime)))
        .sort((a, b) => Number(a.time) - Number(b.time)),
    );
    loadedKey.current = fullKey;
    loadedLen.current = candles.length;
    // Les dessins se repèrent sur les bougies réellement affichées.
    const last = candles.at(-1);
    const axis = {
      times: s.candles.data().map((b) => Number(b.time) * 1000),
      step: last ? last.closeTime + 1 - last.openTime : 0,
    };
    layer.current?.setAxis(axis);
    bandLayer.current?.setAxis(axis);
    btcLayer.current?.setAxis(axis);
  }, [candles, seriesKey, interval, warmup, indicatorsKey, signal, fiveMin]);

  useEffect(() => btcLayer.current?.setDrawing(btc5m), [btc5m]);

  useEffect(() => {
    latestDrawings.current = drawings;
    layer.current?.setState(drawings.list, drawings.selected, drawings.tool !== null, quote);
  }, [drawings, quote]);

  useEffect(() => bandLayer.current?.setBands(bands), [bands]);

  // Outil, marché ou intervalle changé : le dessin en cours est abandonné.
  useEffect(() => () => pointer.current?.cancel(), [drawings.tool, seriesKey]);

  return <div ref={container} className="h-full min-h-[320px] w-full" />;
}
