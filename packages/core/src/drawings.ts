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

/** Dessins définis par deux points seulement. */
export type SpanKind = 'trend' | 'rect' | 'fib' | 'measure';

export type Drawing =
  | { id: string; kind: SpanKind; a: Anchor; b: Anchor }
  /** Risque/rendement : a = entrée, b = stop (et bord droit), target = prix de l'objectif. */
  | { id: string; kind: 'risk'; a: Anchor; b: Anchor; target: number }
  | { id: string; kind: 'hline'; price: number };

export type DrawingKind = Drawing['kind'];

/** Objectif proposé à la création d'un risque/rendement : deux fois le risque. */
const DEFAULT_REWARD = 2;

/** Dessin créé par deux points (le second est ignoré pour une ligne horizontale). */
export function createDrawing(id: string, kind: DrawingKind, a: Anchor, b: Anchor): Drawing {
  if (kind === 'hline') return { id, kind, price: b.price };
  if (kind === 'risk') {
    return { id, kind, a, b, target: a.price + DEFAULT_REWARD * (a.price - b.price) };
  }
  return { id, kind, a, b };
}

/** Retracements de Fibonacci usuels : 1 au premier point, 0 au second. */
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

export function fibPrice(a: Anchor, b: Anchor, level: number): number {
  return b.price + (a.price - b.price) * level;
}

/** Écart entre deux points : prix, proportion du prix de départ, bougies et durée (signés). */
export function measure(a: Anchor, b: Anchor, axis: TimeAxis) {
  const from = timeToLogical(axis, a.time);
  const to = timeToLogical(axis, b.time);
  const delta = b.price - a.price;
  return {
    delta,
    ratio: a.price > 0 ? delta / a.price : null,
    bars: from === null || to === null ? 0 : Math.round(to - from),
    ms: b.time - a.time,
  };
}

/** Sens, écarts relatifs à l'entrée et rapport rendement/risque, hors frais et funding. */
export function riskReward(d: Extract<Drawing, { kind: 'risk' }>) {
  const entry = d.a.price;
  const stop = d.b.price;
  return {
    side: stop < entry ? ('long' as const) : ('short' as const),
    stopRatio: (stop - entry) / entry,
    targetRatio: (d.target - entry) / entry,
    ratio: Math.abs(d.target - entry) / Math.abs(entry - stop),
  };
}

/**
 * Partie saisie d'un dessin : le dessin entier ou une poignée.
 * Pour un rectangle, « ab » est le coin à l'heure de a et au prix de b, « ba » l'inverse.
 */
export type DrawingPart = 'body' | 'a' | 'b' | 'ab' | 'ba' | 'target';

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
  const moved = {
    a: {
      time: all || part === 'a' || part === 'ab' ? shiftTime(d.a.time) : d.a.time,
      price: all || part === 'a' || part === 'ba' ? d.a.price + delta.price : d.a.price,
    },
    b: {
      time: all || part === 'b' || part === 'ba' ? shiftTime(d.b.time) : d.b.time,
      price: all || part === 'b' || part === 'ab' ? d.b.price + delta.price : d.b.price,
    },
  };
  if (d.kind !== 'risk') return { ...d, ...moved };
  return { ...d, ...moved, target: all || part === 'target' ? d.target + delta.price : d.target };
}

/** Dessin sans étendue, ou stop et objectif du même côté de l’entrée : à ne pas enregistrer. */
export function isDegenerate(d: Drawing): boolean {
  if (d.kind === 'hline') return false;
  const sameTime = d.a.time === d.b.time;
  const samePrice = d.a.price === d.b.price;
  if (d.kind === 'risk') {
    const opposite = (d.b.price - d.a.price) * (d.target - d.a.price) < 0;
    return sameTime || !opposite || Math.min(d.a.price, d.b.price, d.target) <= 0;
  }
  if (d.kind === 'rect' || d.kind === 'fib') return sameTime || samePrice;
  return sameTime && samePrice;
}

export interface Point {
  x: number;
  y: number;
}

/** Dessin projeté à l'écran, en pixels. */
export type ScreenShape =
  | { kind: SpanKind; a: Point; b: Point }
  | { kind: 'risk'; a: Point; b: Point; targetY: number }
  | { kind: 'hline'; y: number };

export function handlesOf(s: ScreenShape): { part: DrawingPart; at: Point }[] {
  if (s.kind === 'hline') return [];
  const ends: { part: DrawingPart; at: Point }[] = [
    { part: 'a', at: s.a },
    { part: 'b', at: s.b },
  ];
  if (s.kind === 'trend' || s.kind === 'fib') return ends;
  if (s.kind === 'risk') return [...ends, { part: 'target', at: { x: s.b.x, y: s.targetY } }];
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
  if (s.kind === 'risk' || s.kind === 'fib') {
    // Lignes horizontales : niveaux, ou entrée, stop et objectif.
    const rows =
      s.kind === 'risk' ? [a.y, b.y, s.targetY] : FIB_LEVELS.map((l) => b.y + (a.y - b.y) * l);
    const near = rows.some((y) => distanceToSegment(p, { x: a.x, y }, { x: b.x, y }) <= tolerance);
    return near || (s.kind === 'fib' && distanceToSegment(p, a, b) <= tolerance) ? 'body' : null;
  }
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

const SPAN_KINDS: readonly SpanKind[] = ['trend', 'rect', 'fib', 'measure'];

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
  if (!SPAN_KINDS.includes(kind as SpanKind) && kind !== 'risk') return null;
  const a = readAnchor(v.a);
  const b = readAnchor(v.b);
  if (!a || !b) return null;
  if (kind !== 'risk') return { id, kind: kind as SpanKind, a, b };
  const { target } = v;
  if (typeof target !== 'number' || !Number.isFinite(target)) return null;
  const risk: Drawing = { id, kind, a, b, target };
  return isDegenerate(risk) ? null : risk;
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
