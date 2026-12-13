import { useEffect, useRef } from 'react';
import { AreaSeries, type IChartApi } from 'lightweight-charts';
import type { HistoryPoint } from '@sentinel/core';
import { MINI_COLORS, chartTime, createMiniChart } from '../../ui/miniChart.ts';

const SLIDE_MS = 420;

const ease = (t: number) => 1 - (1 - t) ** 3;

/** Courbe seule, sans défilement ni zoom : la période se choisit à côté. */
export function HistoryChart({
  points,
  from,
  intraday,
  label,
  format,
  onHover,
}: {
  points: readonly HistoryPoint[];
  /** Indice du premier point visible. */
  from: number;
  intraday: boolean;
  label: string;
  format: (value: number) => string;
  onHover: (point: HistoryPoint | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  /** Premier indice actuellement affiché, y compris au milieu d'une animation. */
  const shown = useRef<number | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const c = createMiniChart(el, intraday);
    const series = c.addSeries(AreaSeries, {
      lineColor: MINI_COLORS.mint,
      lineWidth: 2,
      topColor: 'rgba(80, 210, 193, 0.18)',
      bottomColor: 'rgba(80, 210, 193, 0)',
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerRadius: 5,
      crosshairMarkerBorderColor: MINI_COLORS.panel,
      crosshairMarkerBorderWidth: 2,
      priceFormat: { type: 'custom', minMove: 1e-4, formatter: format },
    });
    series.setData(points.map((p) => ({ time: chartTime(p.time), value: p.value })));
    c.subscribeCrosshairMove((e) => {
      const i = e.point && e.logical !== undefined ? Math.round(e.logical) : -1;
      onHover(points[i] ?? null);
    });
    chart.current = c;
    shown.current = null;
    return () => {
      chart.current = null;
      c.remove();
    };
  }, [points, intraday, format, onHover]);

  // La période change en glissant de l'ancienne vue à la nouvelle.
  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    const to = points.length - 1;
    const show = (first: number) => {
      shown.current = first;
      c.timeScale().setVisibleLogicalRange({ from: first, to });
    };
    const start = shown.current;
    if (start === null || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      show(from);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - began) / SLIDE_MS);
      show(start + (from - start) * ease(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [points, from, intraday, format, onHover]);

  return <div ref={host} role="img" aria-label={label} className="chart-in h-full w-full" />;
}
