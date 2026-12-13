import {
  FIB_LEVELS,
  fibPrice,
  handlesOf,
  measure,
  riskReward,
  type Drawing,
  type Point,
  type ScreenShape,
  type TimeAxis,
} from '@sentinel/core';
import { formatAmount, formatDuration, formatPct, formatPrice } from '../market/format.ts';

/** Couleur réservée aux dessins : distincte des EMA, des indicateurs et des niveaux. */
export const DRAWING_COLOR = '#F9E04B';
export const DRAWING_DARK = '#0B1618';
const FILL = 'rgba(249,224,75,0.10)';
const GAIN = '#50D2C1';
const GAIN_FILL = 'rgba(80,210,193,0.14)';
const LOSS = '#F06B78';
const LOSS_FILL = 'rgba(240,107,120,0.14)';
const FONT = '11px Inter, ui-sans-serif, system-ui, sans-serif';
const LABEL_FILL = 'rgba(11,22,24,0.88)';
const LINE_HEIGHT = 15;

export interface RenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  axis: TimeAxis;
  /** Devise de cotation du marché affiché (USDC, USDT). */
  quote: string;
}

const signed = (v: number, scale: number) =>
  `${v > 0 ? '+' : v < 0 ? '-' : ''}${formatPrice(Math.abs(v), scale)}`;

function segment(ctx: CanvasRenderingContext2D, a: Point, b: Point) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/** Encadré de texte, maintenu dans le panneau ; `above` le place au-dessus du point. */
function label(
  { ctx, width, height }: RenderContext,
  lines: readonly string[],
  at: Point,
  color: string,
  above: boolean,
) {
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 12;
  const h = lines.length * LINE_HEIGHT + 4;
  const x = Math.max(2, Math.min(width - w - 2, at.x));
  const y = Math.max(2, Math.min(height - h - 2, above ? at.y - h - 4 : at.y + 4));
  ctx.fillStyle = LABEL_FILL;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  lines.forEach((l, i) => ctx.fillText(l, x + 6, y + 2 + (i + 0.5) * LINE_HEIGHT));
}

/** Trace un dessin projeté à l'écran, avec ses valeurs et ses poignées s'il est actif. */
export function renderDrawing(r: RenderContext, d: Drawing, s: ScreenShape, active: boolean) {
  const { ctx, width } = r;
  ctx.font = FONT;
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = DRAWING_COLOR;
  ctx.lineWidth = active ? 2 : 1.25;

  if (s.kind === 'hline') {
    segment(ctx, { x: 0, y: s.y }, { x: width, y: s.y });
    return;
  }
  const { a, b } = s;
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  // Dessin entièrement hors de la zone visible : pas d'étiquette ramenée au bord.
  if (right < 0 || left > width) return;

  if (s.kind === 'trend') {
    segment(ctx, a, b);
  } else if (s.kind === 'rect' || s.kind === 'measure') {
    ctx.fillStyle = FILL;
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    if (d.kind === 'measure') {
      const m = measure(d.a, d.b, r.axis);
      const n = Math.abs(m.bars);
      label(
        r,
        [
          `${signed(m.delta, d.a.price)} ${r.quote}${m.ratio === null ? '' : ` (${formatPct(m.ratio)})`}`,
          `${formatAmount(n, 0)} bougie${n > 1 ? 's' : ''} · ${formatDuration(Math.abs(m.ms))}`,
        ],
        { x: left, y: b.y },
        m.delta > 0 ? GAIN : m.delta < 0 ? LOSS : DRAWING_COLOR,
        b.y <= a.y,
      );
    }
  } else if (s.kind === 'fib' && d.kind === 'fib') {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    segment(ctx, a, b);
    ctx.restore();
    let lastLabel = -Infinity;
    for (const level of FIB_LEVELS) {
      const y = b.y + (a.y - b.y) * level;
      segment(ctx, { x: left, y }, { x: right, y });
      // Niveaux trop serrés : l'étiquette est omise, la ligne reste.
      if (Math.abs(y - lastLabel) < 12) continue;
      lastLabel = y;
      const text = `${formatAmount(level, 3)} · ${formatPrice(fibPrice(d.a, d.b, level))}`;
      const x = Math.max(0, left) + 8;
      ctx.fillStyle = LABEL_FILL;
      ctx.fillRect(x - 3, y - 14, ctx.measureText(text).width + 6, 13);
      ctx.fillStyle = DRAWING_COLOR;
      ctx.fillText(text, x, y - 7);
    }
  } else if (s.kind === 'risk' && d.kind === 'risk') {
    const rr = riskReward(d);
    const w = right - left;
    ctx.fillStyle = GAIN_FILL;
    ctx.fillRect(left, a.y, w, s.targetY - a.y);
    ctx.fillStyle = LOSS_FILL;
    ctx.fillRect(left, a.y, w, b.y - a.y);
    const row = (y: number, color: string) => {
      ctx.strokeStyle = color;
      segment(ctx, { x: left, y }, { x: right, y });
    };
    row(s.targetY, GAIN);
    row(b.y, LOSS);
    row(a.y, DRAWING_COLOR);
    const long = rr.side === 'long';
    label(
      r,
      [`Objectif ${formatPrice(d.target)} (${formatPct(rr.targetRatio)})`],
      { x: left, y: s.targetY },
      GAIN,
      long,
    );
    label(
      r,
      [`Stop ${formatPrice(d.b.price)} (${formatPct(rr.stopRatio)})`],
      { x: left, y: b.y },
      LOSS,
      !long,
    );
    label(
      r,
      [
        `${long ? 'Long' : 'Short'} ${formatPrice(d.a.price)} ${r.quote} · R/R ${formatAmount(rr.ratio)}`,
      ],
      { x: left, y: a.y },
      DRAWING_COLOR,
      long,
    );
  }

  if (!active) return;
  ctx.strokeStyle = DRAWING_COLOR;
  ctx.fillStyle = DRAWING_DARK;
  for (const { at } of handlesOf(s)) {
    ctx.beginPath();
    ctx.arc(at.x, at.y, 4.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
}
