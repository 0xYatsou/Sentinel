import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { CANVAS_FONT } from './font.ts';

export const MINI_COLORS = {
  grid: '#1B2A2C',
  line: '#253436',
  text: '#94A3A6',
  mint: '#50D2C1',
  warn: '#F5A524',
  down: '#F06B78',
  panel: '#131F21',
};

/** Graphique de fenêtre : ni défilement ni zoom, la période se choisit à côté. */
export function createMiniChart(el: HTMLElement, intraday: boolean): IChartApi {
  // Une valeur journalière garde sa date (UTC) ; un relevé s'affiche à l'heure locale.
  const zone = intraday ? {} : { timeZone: 'UTC' };
  const month = new Intl.DateTimeFormat('fr-FR', { month: 'short', ...zone });
  const year = new Intl.DateTimeFormat('fr-FR', { year: 'numeric', ...zone });
  const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', ...zone });
  const hour = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', ...zone });
  const ticks = [year, month, day, hour, hour];
  return createChart(el, {
    autoSize: true,
    handleScroll: false,
    handleScale: false,
    layout: {
      background: { type: ColorType.Solid, color: MINI_COLORS.panel },
      textColor: MINI_COLORS.text,
      fontFamily: CANVAS_FONT,
      attributionLogo: true,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: MINI_COLORS.grid } },
    rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.1 } },
    timeScale: {
      borderVisible: false,
      timeVisible: intraday,
      // Cinq ans de valeurs journalières doivent tenir sur la largeur d'un iPhone.
      minBarSpacing: 0.01,
      tickMarkFormatter: (t: UTCTimestamp, type: number) =>
        (ticks[type] ?? day).format(Number(t) * 1000),
    },
    crosshair: {
      mode: CrosshairMode.Magnet,
      horzLine: { visible: false, labelVisible: false },
      vertLine: { color: MINI_COLORS.text, style: LineStyle.Solid, labelVisible: false },
    },
    localization: { locale: 'fr-FR' },
  });
}

export const chartTime = (ms: number) => Math.floor(ms / 1000) as UTCTimestamp;
