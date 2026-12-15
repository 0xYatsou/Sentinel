import type {
  IChartApi,
  IPrimitivePaneView,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import {
  BTC5M_COLORS,
  priceDigits,
  type Btc5m,
  type Btc5mOptions,
  type Candle,
  type TimeAxis,
  timeToLogical,
} from '@sentinel/core';
import { barGeometry } from './barGeometry.ts';
import { CANVAS_FONT } from '../../ui/font.ts';

/** Dessins de BTC5m, repérés dans le temps et en prix, comme les objets du script Pine. */
export interface Btc5mDrawing {
  /** `label.style_arrowup` / `arrowdown`, sous ou au-dessus de la bougie. */
  arrows: { time: number; up: boolean; anchor: number; color: string; lines: string[] }[];
  /** Lignes pointillées Entrée / SL / TP, avec leur étiquette à gauche du départ. */
  levels: { from: number; to: number; price: number; color: string; text: string }[];
  /** Étiquettes de sortie : sous, au-dessus ou à droite du point. */
  exits: {
    time: number;
    price: number;
    text: string;
    color: string;
    place: 'below' | 'above' | 'right';
  }[];
  /** Range 1h hors session, interrompu pendant les ranges d'ouverture (`plot.style_linebr`). */
  range: { time: number; high: number | null; low: number | null }[];
}

/** `str.tostring(x, format.mintick)` : décimales du pas de cotation, sans séparateur. */
const fmt = (v: number) => v.toFixed(priceDigits(v));
/** `str.tostring(x, "#.#####")` : cinq décimales au plus, sans zéros inutiles. */
const qtyText = (q: number) => String(Number(q.toFixed(5)));
const qualityColor = (quality: number, up: boolean) =>
  quality === 2
    ? BTC5M_COLORS.gold
    : quality === 1
      ? up
        ? BTC5M_COLORS.buy
        : BTC5M_COLORS.sell
      : BTC5M_COLORS.weak;

/** Traduit le résultat du script en objets à dessiner (lignes 224 à 248 et 128 à 136). */
export function btc5mDrawing(r: Btc5m, candles: readonly Candle[], o: Btc5mOptions): Btc5mDrawing {
  const time = (i: number) => (candles[i] as Candle).openTime;
  const arrows = r.signals.map((s) => {
    const c = candles[s.index] as Candle;
    const up = s.side === 'up';
    return {
      time: c.openTime,
      up,
      anchor: up ? c.low : c.high,
      color: qualityColor(s.quality, up),
      lines: [
        `${up ? 'ACHAT' : 'VENTE'}${s.quality === 2 ? ' ★' : ''}`,
        s.breakout ? 'Cassure' : 'Repli',
      ],
    };
  });
  const levels = o.levels
    ? r.signals.flatMap((s) => {
        const from = time(s.index);
        const to = candles[s.end] ? time(s.end) : from;
        return [
          {
            from,
            to,
            price: s.entry,
            color: BTC5M_COLORS.entry,
            text: `Entrée ${fmt(s.entry)} | ${qtyText(s.qty)} BTC`,
          },
          {
            from,
            to,
            price: s.sl,
            color: BTC5M_COLORS.sell,
            text: `SL ${fmt(s.sl)} (-${o.riskUsd}$)`,
          },
          {
            from,
            to,
            price: s.tp,
            color: BTC5M_COLORS.buy,
            text: `TP ${fmt(s.tp)} (+${o.riskUsd * o.tpR}$)`,
          },
        ];
      })
    : [];
  const exits = r.exits.map((e) => {
    const up = e.side === 'up';
    if (e.kind === 'TEMPS')
      return {
        time: time(e.index),
        price: e.price,
        text: `⏱ ${o.exitBars * 5} min`,
        color: BTC5M_COLORS.time,
        place: 'right' as const,
      };
    const sl = e.kind === 'SL';
    return {
      time: time(e.index),
      price: e.price,
      text: sl ? 'SL ✗' : 'TP ✓',
      color: sl ? BTC5M_COLORS.sell : BTC5M_COLORS.buy,
      // SL d'un achat sous le stop, TP d'un achat au-dessus de l'objectif ; l'inverse en vente.
      place: (sl === up ? 'below' : 'above') as 'below' | 'above',
    };
  });
  const range = o.range
    ? candles.map((c, i) => ({
        time: c.openTime,
        high: r.rangeHigh[i] ?? null,
        low: r.rangeLow[i] ?? null,
      }))
    : [];
  return { arrows, levels, exits, range };
}

/** Dessine les flèches, lignes et étiquettes de BTC5m au-dessus des bougies. */
export class Btc5mPrimitive implements ISeriesPrimitive<Time> {
  private axis: TimeAxis = { times: [], step: 0 };
  private drawing: Btc5mDrawing | null = null;
  private chart: IChartApi | null = null;
  private series: SeriesAttachedParameter<Time>['series'] | null = null;
  private requestUpdate: (() => void) | null = null;
  private readonly views: IPrimitivePaneView[] = [
    {
      zOrder: () => 'top',
      renderer: () => ({
        draw: (target) =>
          target.useMediaCoordinateSpace(({ context, mediaSize }) =>
            this.draw(context, mediaSize.width),
          ),
      }),
    },
  ];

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

  setDrawing(drawing: Btc5mDrawing | null) {
    this.drawing = drawing;
    this.requestUpdate?.();
  }

  paneViews() {
    return this.views;
  }

  private draw(ctx: CanvasRenderingContext2D, width: number) {
    const d = this.drawing;
    const g = this.chart && barGeometry(this.chart);
    const series = this.series;
    if (!d || !g || !series) return;
    const x = (t: number) => {
      const logical = timeToLogical(this.axis, t);
      return logical === null ? null : g.origin + logical * g.spacing;
    };
    const y = (p: number) => series.priceToCoordinate(p);
    ctx.save();
    ctx.font = `11px ${CANVAS_FONT}`;
    ctx.textBaseline = 'middle';

    // `color.new(color.gray, 50)`, largeur 1, coupé là où la valeur manque.
    ctx.strokeStyle = 'rgba(120, 123, 134, 0.5)';
    ctx.lineWidth = 1;
    for (const key of ['high', 'low'] as const) {
      ctx.beginPath();
      let open = false;
      for (const p of d.range) {
        const v = p[key];
        const px = x(p.time);
        const py = v === null ? null : y(v);
        if (px === null || py === null) {
          open = false;
          continue;
        }
        if (open) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
        open = true;
      }
      ctx.stroke();
    }

    for (const l of d.levels) {
      const x1 = x(l.from);
      const x2 = x(l.to);
      const py = y(l.price);
      if (x1 === null || x2 === null || py === null || x2 < -200 || x1 > width + 200) continue;
      ctx.strokeStyle = l.color;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x1, py);
      ctx.lineTo(Math.max(x2, x1 + g.spacing), py);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = l.color;
      ctx.textAlign = 'right';
      ctx.fillText(l.text, x1 - 4, py);
    }

    for (const e of d.exits) {
      const px = x(e.time);
      const py = y(e.price);
      if (px === null || py === null || px < -100 || px > width + 100) continue;
      const w = ctx.measureText(e.text).width + 10;
      const h = 16;
      const bx = e.place === 'right' ? px + 6 : px - w / 2;
      const by = e.place === 'below' ? py + 6 : e.place === 'above' ? py - 6 - h : py - h / 2;
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.roundRect(bx, by, w, h, 3);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(e.text, bx + w / 2, by + h / 2);
    }

    ctx.font = `600 13px ${CANVAS_FONT}`;
    for (const a of d.arrows) {
      const px = x(a.time);
      const py = y(a.anchor);
      if (px === null || py === null || px < -100 || px > width + 100) continue;
      const dir = a.up ? 1 : -1;
      const tip = py + dir * 6;
      const base = tip + dir * 12;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.moveTo(px, tip);
      ctx.lineTo(px - 6, base);
      ctx.lineTo(px - 2, base);
      ctx.lineTo(px - 2, base + dir * 8);
      ctx.lineTo(px + 2, base + dir * 8);
      ctx.lineTo(px + 2, base);
      ctx.lineTo(px + 6, base);
      ctx.closePath();
      ctx.fill();
      ctx.textAlign = 'center';
      const first = base + dir * 18;
      // Texte lu de haut en bas dans les deux cas : sous la flèche d'achat, au-dessus de celle de vente.
      const n = a.lines.length;
      a.lines.forEach((line, k) =>
        ctx.fillText(line, px, first + dir * (a.up ? k : n - 1 - k) * 15),
      );
    }
    ctx.restore();
  }
}
