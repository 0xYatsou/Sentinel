/**
 * Dessins du graphique : modèle, conversions temps ↔ position et détection du pointeur.
 * Un point est ancré à une heure (ms UTC) et à un prix : le dessin garde donc sa place
 * quand l'intervalle change ou quand de nouvelles bougies arrivent.
 */
export interface Anchor {
  /** ms UTC. */
  time: number;
  price: number;
}

export type Drawing =
  | { id: string; kind: 'trend' | 'rect'; a: Anchor; b: Anchor }
  | { id: string; kind: 'hline'; price: number };

export type DrawingKind = Drawing['kind'];

/**
 * Partie saisie d'un dessin : le dessin entier ou une poignée.
 * Pour un rectangle, « ab » est le coin à l'heure de a et au prix de b, « ba » l'inverse.
 */
export type DrawingPart = 'body' | 'a' | 'b' | 'ab' | 'ba';

/** Heures d'ouverture des bougies affichées (croissantes) et durée d'une bougie. */
export interface TimeAxis {
  times: readonly number[];
  step: number;
}

/** Position (éventuellement fractionnaire) d'une heure parmi les bougies ; extrapolée hors des données. */
export function timeToLogical({ times, step }: TimeAxis, time: number): number | null {
  const first = times[0];
  const last = times.at(-1);
  if (first === undefined || last === undefined || step <= 0) return null;
  if (time <= first) return (time - first) / step;
  if (time >= last) return times.length - 1 + (time - last) / step;
  // Dernière bougie ouverte au plus tard à `time`.
  let lo = 0;
  let hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] ?? Infinity) <= time) lo = mid;
    else hi = mid;
  }
  const from = times[lo] ?? first;
  const to = times[hi] ?? last;
  return lo + (time - from) / (to - from);
}

/** Réciproque de `timeToLogical`. */
export function logicalToTime({ times, step }: TimeAxis, logical: number): number | null {
  const first = times[0];
  const last = times.at(-1);
  if (first === undefined || last === undefined || step <= 0) return null;
  if (logical <= 0) return Math.round(first + logical * step);
  const end = times.length - 1;
  if (logical >= end) return Math.round(last + (logical - end) * step);
  const i = Math.floor(logical);
  const from = times[i] ?? first;
  const to = times[i + 1] ?? last;
  return Math.round(from + (logical - i) * (to - from));
}

/** Déplace le dessin entier ou une poignée, de `bars` bougies et de `price` en prix. */
export function moveDrawing(
  d: Drawing,
  part: DrawingPart,
  delta: { bars: number; price: number },
  axis: TimeAxis,
): Drawing {
  if (d.kind === 'hline') return { ...d, price: d.price + delta.price };
  const shiftTime = (t: number) => {
    if (delta.bars === 0) return t;
    const l = timeToLogical(axis, t);
    return l === null ? t : (logicalToTime(axis, l + delta.bars) ?? t);
  };
  const all = part === 'body';
  return {
    ...d,
    a: {
      time: all || part === 'a' || part === 'ab' ? shiftTime(d.a.time) : d.a.time,
      price: all || part === 'a' || part === 'ba' ? d.a.price + delta.price : d.a.price,
    },
    b: {
      time: all || part === 'b' || part === 'ba' ? shiftTime(d.b.time) : d.b.time,
      price: all || part === 'b' || part === 'ab' ? d.b.price + delta.price : d.b.price,
    },
  };
}

/** Dessin sans étendue (deux points confondus, rectangle plat) : à ne pas enregistrer. */
export function isDegenerate(d: Drawing): boolean {
  if (d.kind === 'hline') return false;
  const sameTime = d.a.time === d.b.time;
  const samePrice = d.a.price === d.b.price;
  return d.kind === 'rect' ? sameTime || samePrice : sameTime && samePrice;
}

export interface Point {
  x: number;
  y: number;
}

/** Dessin projeté à l'écran, en pixels. */
export type ScreenShape =
  { kind: 'trend' | 'rect'; a: Point; b: Point } | { kind: 'hline'; y: number };

export function handlesOf(s: ScreenShape): { part: DrawingPart; at: Point }[] {
  if (s.kind === 'hline') return [];
  const ends: { part: DrawingPart; at: Point }[] = [
    { part: 'a', at: s.a },
    { part: 'b', at: s.b },
  ];
  if (s.kind === 'trend') return ends;
  return [
    ...ends,
    { part: 'ab', at: { x: s.a.x, y: s.b.y } },
    { part: 'ba', at: { x: s.b.x, y: s.a.y } },
  ];
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/**
 * Partie du dessin sous le pointeur, ou null. Les poignées priment sur le tracé.
 * L'intérieur d'un rectangle ne compte pas : le graphique y reste déplaçable.
 */
export function hitDrawing(s: ScreenShape, p: Point, tolerance: number): DrawingPart | null {
  if (s.kind === 'hline') return Math.abs(p.y - s.y) <= tolerance ? 'body' : null;
  const handle = handlesOf(s)
    .map((h) => ({ part: h.part, d: Math.hypot(p.x - h.at.x, p.y - h.at.y) }))
    .sort((m, n) => m.d - n.d)[0];
  if (handle && handle.d <= tolerance + 2) return handle.part;
  const { a, b } = s;
  if (s.kind === 'trend') return distanceToSegment(p, a, b) <= tolerance ? 'body' : null;
  const ab = { x: a.x, y: b.y };
  const ba = { x: b.x, y: a.y };
  const edges: [Point, Point][] = [
    [a, ab],
    [ab, b],
    [b, ba],
    [ba, a],
  ];
  return edges.some(([m, n]) => distanceToSegment(p, m, n) <= tolerance) ? 'body' : null;
}

/** Dessins par marché (`exchange:kind:actif`) : les prix USDC et USDT ne sont jamais mélangés. */
export type DrawingStore = Record<string, readonly Drawing[]>;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function readAnchor(v: unknown): Anchor | null {
  if (!isRecord(v)) return null;
  const { time, price } = v;
  if (typeof time !== 'number' || typeof price !== 'number') return null;
  return Number.isFinite(time) && Number.isFinite(price) ? { time, price } : null;
}

function readDrawing(v: unknown): Drawing | null {
  if (!isRecord(v)) return null;
  const { id, kind, price } = v;
  if (typeof id !== 'string' || id === '') return null;
  if (kind === 'hline') {
    return typeof price === 'number' && Number.isFinite(price) ? { id, kind, price } : null;
  }
  if (kind !== 'trend' && kind !== 'rect') return null;
  const a = readAnchor(v.a);
  const b = readAnchor(v.b);
  return a && b ? { id, kind, a, b } : null;
}

/** Valide une sauvegarde : écarte chaque dessin illisible sans perdre les autres. */
export function sanitizeDrawings(raw: unknown): DrawingStore {
  if (!isRecord(raw)) return {};
  const out: DrawingStore = {};
  for (const [key, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    const seen = new Set<string>();
    const valid = list.flatMap((v: unknown) => {
      const d = readDrawing(v);
      if (!d || seen.has(d.id)) return [];
      seen.add(d.id);
      return [d];
    });
    if (valid.length > 0) out[key] = valid;
  }
  return out;
}
