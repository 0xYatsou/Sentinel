import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { ema, type Candle } from '@sentinel/core';
import { formatPrice } from '../market/format.ts';

const COLORS = {
  bg: '#131F21',
  grid: '#1B2A2C',
  line: '#253436',
  text: '#94A3A6',
  up: '#50D2C1',
  down: '#F06B78',
  ema9: '#50D2C1',
  ema26: '#F5A524',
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

interface Series {
  candles: ISeriesApi<'Candlestick'>;
  volume: ISeriesApi<'Histogram'>;
  ema9: ISeriesApi<'Line'>;
  ema26: ISeriesApi<'Line'>;
}

interface PriceChartProps {
  candles: readonly Candle[];
  /** Change à chaque instrument/intervalle : force un rechargement complet. */
  seriesKey: string;
  /** Nombre de bougies de préchauffage à ne pas afficher. */
  warmup: number;
}

/**
 * Graphique TradingView Lightweight Charts™ : bougies, volume, EMA 9 et 26 sur clôtures.
 * Le logo d'attribution TradingView reste affiché (licence Apache 2.0).
 * Heures affichées dans le fuseau local du navigateur.
 */
export function PriceChart({ candles, seriesKey, warmup }: PriceChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<Series | null>(null);
  const loadedKey = useRef<string | null>(null);
  const loadedLen = useRef(0);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const c = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: COLORS.bg },
        textColor: COLORS.text,
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
        attributionLogo: true,
      },
      grid: { vertLines: { color: COLORS.grid }, horzLines: { color: COLORS.grid } },
      rightPriceScale: { borderColor: COLORS.line },
      timeScale: {
        borderColor: COLORS.line,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (t: UTCTimestamp, type: number) =>
          (type <= 2 ? dm : hm).format(Number(t) * 1000),
      },
      localization: {
        locale: 'fr-FR',
        timeFormatter: (t: UTCTimestamp) => full.format(Number(t) * 1000),
        priceFormatter: formatPrice,
      },
      crosshair: { mode: CrosshairMode.Normal },
    });
    const s: Series = {
      candles: c.addSeries(CandlestickSeries, {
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
        priceLineVisible: false,
        crosshairMarkerVisible: false,
      }),
      ema26: c.addSeries(LineSeries, {
        color: COLORS.ema26,
        lineWidth: 1,
        title: 'EMA 26',
        priceLineVisible: false,
        crosshairMarkerVisible: false,
      }),
    };
    c.priceScale('volume').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    chart.current = c;
    series.current = s;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
      loadedKey.current = null;
    };
  }, []);

  useEffect(() => {
    const s = series.current;
    if (!s) return;
    if (candles.length === 0) {
      s.candles.setData([]);
      s.volume.setData([]);
      s.ema9.setData([]);
      s.ema26.setData([]);
      loadedKey.current = null;
      loadedLen.current = 0;
      return;
    }
    const closes = candles.map((c) => c.close);
    const e9 = ema(closes, 9);
    const e26 = ema(closes, 26);
    const start = Math.min(warmup, Math.max(0, candles.length - 50));

    const bar = (i: number) => {
      const c = candles[i] as Candle;
      return {
        candle: {
          time: toTime(c.openTime),
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        },
        volume: {
          time: toTime(c.openTime),
          value: c.volume,
          color: c.close >= c.open ? 'rgba(80,210,193,0.35)' : 'rgba(240,107,120,0.35)',
        },
        e9: e9[i],
        e26: e26[i],
      };
    };

    const incremental =
      loadedKey.current === seriesKey &&
      (candles.length === loadedLen.current || candles.length === loadedLen.current + 1);

    if (incremental) {
      for (let i = Math.max(start, loadedLen.current - 1); i < candles.length; i++) {
        const b = bar(i);
        s.candles.update(b.candle);
        s.volume.update(b.volume);
        if (b.e9 != null) s.ema9.update({ time: b.candle.time, value: b.e9 });
        if (b.e26 != null) s.ema26.update({ time: b.candle.time, value: b.e26 });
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
      if (loadedKey.current !== seriesKey) {
        const visible = (container.current?.clientWidth ?? 1000) < 600 ? 60 : 120;
        chart.current?.timeScale().setVisibleLogicalRange({
          from: Math.max(0, bars.length - visible),
          to: bars.length + 5,
        });
      }
    }
    loadedKey.current = seriesKey;
    loadedLen.current = candles.length;
  }, [candles, seriesKey, warmup]);

  return <div ref={container} className="h-full min-h-[320px] w-full" />;
}
