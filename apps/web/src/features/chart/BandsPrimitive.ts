import type {
  IChartApi,
  IPrimitivePaneView,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import { timeToLogical, type TimeAxis } from '@sentinel/core';
import { barGeometry } from './barGeometry.ts';
import { CANVAS_FONT } from '../../ui/font.ts';

export interface Band {
  start: number;
  end: number;
  label: string;
  /** Couleur « r, g, b ». */
  rgb: string;
  /** Bornes de prix : un rectangle au lieu d'une bande sur toute la hauteur. */
  top?: number;
  bottom?: number;
}

/** Bandes verticales derrière les bougies, repérées dans le temps. */
export class BandsPrimitive implements ISeriesPrimitive<Time> {
  private axis: TimeAxis = { times: [], step: 0 };
  private bands: readonly Band[] = [];
  private chart: IChartApi | null = null;
  private series: SeriesAttachedParameter<Time>['series'] | null = null;
  private requestUpdate: (() => void) | null = null;
  /** Fond sous la grille, nom au-dessus : la grille ne doit pas le barrer. */
  private readonly views = [this.view('bottom'), this.view('normal')];

  private view(layer: 'bottom' | 'normal'): IPrimitivePaneView {
    return {
      zOrder: () => layer,
      renderer: () => ({
        draw: (target) =>
          target.useMediaCoordinateSpace(({ context, mediaSize }) =>
            this.draw(context, mediaSize.width, mediaSize.height, layer),
          ),
      }),
    };
  }

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series;
    this.requestUpdate = p.requestUpdate;
  }

  detached() {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  setAxis(axis: TimeAxis) {
    this.axis = axis;
    this.requestUpdate?.();
  }

  setBands(bands: readonly Band[]) {
    this.bands = bands;
    this.requestUpdate?.();
  }

  paneViews() {
    return this.views;
  }

  private draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    layer: 'bottom' | 'normal',
  ) {
    const g = this.chart && barGeometry(this.chart);
    if (!g) return;
    // Une bande commence au bord gauche de la bougie qui s'ouvre à cette heure.
    const x = (t: number) => {
      const logical = timeToLogical(this.axis, t);
      return logical === null ? null : g.origin + (logical - 0.5) * g.spacing;
    };
    ctx.save();
    ctx.font = `11px ${CANVAS_FONT}`;
    ctx.textBaseline = 'top';
    for (const b of this.bands) {
      const from = x(b.start);
      const to = x(b.end);
      if (from === null || to === null || to < 0 || from > width) continue;
      if (b.top !== undefined && b.bottom !== undefined) {
        const y1 = this.series?.priceToCoordinate(b.top);
        const y2 = this.series?.priceToCoordinate(b.bottom);
        if (y1 == null || y2 == null) continue;
        if (layer === 'bottom') {
          ctx.fillStyle = `rgba(${b.rgb}, 0.12)`;
          ctx.fillRect(from, y1, to - from, y2 - y1);
        } else {
          ctx.strokeStyle = `rgb(${b.rgb})`;
          ctx.lineWidth = 1;
          ctx.strokeRect(from + 0.5, y1 + 0.5, to - from - 1, y2 - y1 - 1);
          if (ctx.measureText(b.label).width + 8 < to - from) {
            ctx.fillStyle = `rgb(${b.rgb})`;
            ctx.fillText(b.label, from + 4, y1 + 3);
          }
        }
        continue;
      }
      if (layer === 'bottom') {
        ctx.fillStyle = `rgba(${b.rgb}, 0.1)`;
        ctx.fillRect(from, 0, to - from, height);
      } else if (ctx.measureText(b.label).width + 8 < to - from) {
        ctx.fillStyle = `rgb(${b.rgb})`;
        ctx.fillText(b.label, from + 4, 4);
      }
    }
    ctx.restore();
  }
}
