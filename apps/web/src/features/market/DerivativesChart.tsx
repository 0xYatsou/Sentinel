import { useEffect, useRef } from 'react';
import { HistogramSeries, LineSeries, LineStyle } from 'lightweight-charts';
import { MINI_COLORS, chartTime, createMiniChart } from '../../ui/miniChart.ts';

export interface PlotSeries {
  /** `bars` : barres autour de zéro, couleur selon le signe. */
  kind: 'bars' | 'line';
  color: string;
  values: readonly number[];
}

/** Séries partageant les mêmes instants et le même axe, avec la ligne de zéro. */
export function DerivativesChart({
  times,
  series,
  label,
  format,
  onHover,
}: {
  times: readonly number[];
  series: readonly PlotSeries[];
  label: string;
  format: (v: number) => string;
  onHover: (index: number | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const chart = createMiniChart(el, true);
    const priceFormat = { type: 'custom' as const, minMove: 1e-7, formatter: format };
    const plain = { priceLineVisible: false, lastValueVisible: false, priceFormat };
    for (const s of series) {
      const data = s.values.map((value, i) => ({ time: chartTime(times[i] ?? 0), value }));
      const target =
        s.kind === 'bars'
          ? chart.addSeries(HistogramSeries, { ...plain, base: 0 })
          : chart.addSeries(LineSeries, {
              ...plain,
              color: s.color,
              lineWidth: 2,
              crosshairMarkerRadius: 4,
              crosshairMarkerBorderColor: MINI_COLORS.panel,
            });
      target.setData(
        s.kind === 'bars'
          ? data.map((d) => ({ ...d, color: d.value < 0 ? MINI_COLORS.down : s.color }))
          : data,
      );
      if (s === series[0]) {
        target.createPriceLine({
          price: 0,
          color: MINI_COLORS.text,
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: false,
          title: '',
        });
      }
    }
    chart.timeScale().setVisibleLogicalRange({ from: -0.5, to: times.length - 0.5 });
    chart.subscribeCrosshairMove((e) => {
      const i = e.point && e.logical !== undefined ? Math.round(e.logical) : -1;
      onHover(i >= 0 && i < times.length ? i : null);
    });
    return () => chart.remove();
  }, [times, series, format, onHover]);

  return <div ref={host} role="img" aria-label={label} className="chart-in h-full w-full" />;
}
