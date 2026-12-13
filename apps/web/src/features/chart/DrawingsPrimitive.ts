import type {
  IChartApi,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  Logical,
  PrimitiveHoveredItem,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import {
  hitDrawing,
  logicalToTime,
  timeToLogical,
  type Anchor,
  type Drawing,
  type DrawingPart,
  type Point,
  type ScreenShape,
  type TimeAxis,
} from '@sentinel/core';
import { formatPrice } from '../market/format.ts';
import { DRAWING_COLOR, DRAWING_DARK, renderDrawing } from './drawingRender.ts';

/** Distance de saisie à la souris et au doigt, en pixels. */
export const HIT_MOUSE = 6;
export const HIT_TOUCH = 14;

/** Trace les dessins sur la série de bougies et convertit entre pixels et heure/prix. */
export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  axis: TimeAxis = { times: [], step: 0 };
  private chart: IChartApi | null = null;
  private series: ISeriesApi<'Candlestick'> | null = null;
  private requestUpdate: (() => void) | null = null;
  private drawings: readonly Drawing[] = [];
  private selected: string | null = null;
  private placing = false;
  private quote = '';
  /** Dessin en cours de création ou de déplacement : remplace la version enregistrée. */
  private draft: Drawing | null = null;
  private readonly views: readonly IPrimitivePaneView[] = [
    {
      zOrder: () => 'top',
      renderer: () => ({
        draw: (target) =>
          target.useMediaCoordinateSpace(({ context, mediaSize }) =>
            this.draw(context, mediaSize.width, mediaSize.height),
          ),
      }),
    },
  ];

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series as ISeriesApi<'Candlestick'>;
    this.requestUpdate = p.requestUpdate;
  }

  detached() {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  setState(drawings: readonly Drawing[], selected: string | null, placing: boolean, quote: string) {
    this.quote = quote;
    this.drawings = drawings;
    this.selected = selected;
    this.placing = placing;
    this.requestUpdate?.();
  }

  setAxis(axis: TimeAxis) {
    this.axis = axis;
    this.requestUpdate?.();
  }

  setDraft(d: Drawing | null) {
    this.draft = d;
    this.requestUpdate?.();
  }

  paneViews() {
    return this.views;
  }

  /** Étiquette de prix des lignes horizontales. */
  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.visible().flatMap((d) => {
      if (d.kind !== 'hline') return [];
      const y = this.series?.priceToCoordinate(d.price);
      if (y == null) return [];
      return [
        {
          coordinate: () => y,
          text: () => formatPrice(d.price),
          textColor: () => DRAWING_DARK,
          backColor: () => DRAWING_COLOR,
        },
      ];
    });
  }

  /** Appelé par le graphique au survol : sert seulement à choisir le curseur. */
  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    if (this.placing) {
      return { cursorStyle: 'crosshair', externalId: 'sentinel-tool', zOrder: 'top' };
    }
    const hit = this.hit({ x, y }, HIT_MOUSE);
    if (!hit) return null;
    const body = hit.drawing.kind === 'hline' ? 'ns-resize' : 'move';
    return {
      cursorStyle: hit.part === 'body' ? body : 'grab',
      externalId: hit.drawing.id,
      zOrder: 'top',
    };
  }

  /** Dessin sous le pointeur ; le dessin sélectionné puis les plus récents priment. */
  hit(p: Point, tolerance: number): { drawing: Drawing; part: DrawingPart } | null {
    const order = this.visible().reverse();
    order.sort((m, n) => Number(n.id === this.selected) - Number(m.id === this.selected));
    for (const drawing of order) {
      const shape = this.project(drawing);
      const part = shape && hitDrawing(shape, p, tolerance);
      if (part) return { drawing, part };
    }
    return null;
  }

  /** Heure (calée sur la bougie la plus proche) et prix sous le pointeur. */
  anchorAt(p: Point): Anchor | null {
    const bar = this.barAt(p.x);
    const time = bar === null ? null : logicalToTime(this.axis, bar);
    const price = this.priceAt(p.y);
    return time === null || price === null ? null : { time, price };
  }

  barAt(x: number): number | null {
    const g = this.geometry();
    return g && Math.round((x - g.origin) / g.spacing);
  }

  priceAt(y: number): number | null {
    return this.series?.coordinateToPrice(y) ?? null;
  }

  /** Zone de tracé du panneau principal, en pixels. */
  paneSize(): { width: number; height: number } {
    return this.chart?.paneSize(0) ?? { width: 0, height: 0 };
  }

  private visible(): Drawing[] {
    const { draft } = this;
    if (!draft) return this.drawings.slice();
    return [...this.drawings.filter((d) => d.id !== draft.id), draft];
  }

  /**
   * Abscisse de la bougie 0 et largeur d'une bougie. `logicalToCoordinate` n'accepte que des
   * entiers : les positions fractionnaires (ancre 5 min vue en 1 h) sont donc calculées ici.
   */
  private geometry(): { origin: number; spacing: number } | null {
    const scale = this.chart?.timeScale();
    const origin = scale?.logicalToCoordinate(0 as Logical);
    const next = scale?.logicalToCoordinate(1 as Logical);
    if (origin == null || next == null || next <= origin) return null;
    return { origin, spacing: next - origin };
  }

  private toPoint(a: Anchor): Point | null {
    const g = this.geometry();
    const logical = timeToLogical(this.axis, a.time);
    const y = this.series?.priceToCoordinate(a.price);
    if (!g || logical === null || y == null) return null;
    return { x: g.origin + logical * g.spacing, y };
  }

  private project(d: Drawing): ScreenShape | null {
    if (d.kind === 'hline') {
      const y = this.series?.priceToCoordinate(d.price);
      return y == null ? null : { kind: 'hline', y };
    }
    const a = this.toPoint(d.a);
    const b = this.toPoint(d.b);
    if (!a || !b) return null;
    if (d.kind !== 'risk') return { kind: d.kind, a, b };
    const targetY = this.series?.priceToCoordinate(d.target);
    return targetY == null ? null : { kind: d.kind, a, b, targetY };
  }

  private draw(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const context = { ctx, width, height, axis: this.axis, quote: this.quote };
    ctx.save();
    for (const d of this.visible()) {
      const shape = this.project(d);
      if (shape) renderDrawing(context, d, shape, d.id === this.selected || d === this.draft);
    }
    ctx.restore();
  }
}
