import {
  createDrawing,
  isDegenerate,
  moveDrawing,
  type Anchor,
  type Drawing,
  type DrawingKind,
  type DrawingPart,
  type Point,
} from '@sentinel/core';
import { HIT_MOUSE, HIT_TOUCH, type DrawingsPrimitive } from './DrawingsPrimitive.ts';
import { isDrawingKind, type DrawingsApi } from './useDrawings.ts';

/** Création : `armed` quand le premier point est posé et qu'un second clic est attendu. */
interface Placing {
  type: 'place';
  id: string;
  kind: Exclude<DrawingKind, 'hline'>;
  a: Anchor;
  from: Point;
  armed: boolean;
}

type Gesture =
  | Placing
  | { type: 'hline'; id: string }
  | { type: 'move'; origin: Drawing; part: DrawingPart; bar: number; price: number; last: Drawing }
  /** Appui qui sélectionnera (ou désélectionnera) s'il se termine sans glisser. */
  | { type: 'tap'; id: string | null; from: Point };

/** En deçà, un appui est un clic et non un glisser (pixels). */
const SLOP = 6;

/** Pas vertical d'un déplacement au clavier (pixels). */
const KEY_STEP = 4;
const ARROWS: Partial<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export interface DrawingPointer {
  /** Abandonne le geste en cours (outil ou marché changé). */
  cancel: () => void;
  detach: () => void;
}

/**
 * Souris, tactile et clavier pour les dessins. Les événements sont interceptés avant le
 * graphique seulement quand un dessin est concerné ; sinon défilement et zoom sont intacts.
 * Au doigt, un dessin se sélectionne d'abord, puis se déplace : faire défiler le graphique
 * ne le déplace donc jamais par accident.
 */
export function attachDrawingPointer(
  el: HTMLElement,
  layer: DrawingsPrimitive,
  current: () => DrawingsApi,
): DrawingPointer {
  let gesture: Gesture | null = null;
  let pointerId: number | null = null;
  /** Vrai tant que l'appui en cours ne doit pas atteindre le graphique. */
  let captured = false;

  const point = (e: PointerEvent): Point => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const clamp = (p: Point): Point => {
    const { width, height } = layer.paneSize();
    return {
      x: Math.min(width, Math.max(0, p.x)),
      y: Math.min(height - 1, Math.max(0, p.y)),
    };
  };
  const inPane = (p: Point) => {
    const { width, height } = layer.paneSize();
    return p.x >= 0 && p.x <= width && p.y >= 0 && p.y < height;
  };
  const far = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) > SLOP;

  const cancel = () => {
    gesture = null;
    layer.setDraft(null);
  };
  const finish = (d: Drawing) => {
    const h = current();
    cancel();
    h.save(d);
    h.select(d.id);
    h.setTool(null);
  };
  /** Dessin en création si le second point était posé ici. */
  const placed = (g: Placing, p: Point): Drawing | null => {
    const b = layer.anchorAt(clamp(p));
    return b && createDrawing(g.id, g.kind, g.a, b);
  };

  const onDown = (e: PointerEvent) => {
    if (!e.isPrimary) return;
    captured = false;
    if (e.button !== 0) return;
    const p = point(e);
    if (!inPane(p)) return;
    const h = current();
    pointerId = e.pointerId;

    if (h.tool) {
      captured = true;
      // Second clic d'une création : le point est validé au relâchement.
      if (gesture?.type === 'place' && gesture.armed) {
        layer.setDraft(placed(gesture, p));
        return;
      }
      const a = layer.anchorAt(p);
      if (!a) return;
      const id = crypto.randomUUID();
      if (h.tool === 'hline') {
        gesture = { type: 'hline', id };
        layer.setDraft({ id, kind: 'hline', price: a.price });
      } else {
        gesture = { type: 'place', id, kind: h.tool, a, from: p, armed: false };
        layer.setDraft(createDrawing(id, h.tool, a, a));
      }
      return;
    }

    const touch = e.pointerType !== 'mouse';
    const hit = layer.hit(p, touch ? HIT_TOUCH : HIT_MOUSE);
    if (!hit || (touch && hit.drawing.id !== h.selected)) {
      gesture = { type: 'tap', id: hit?.drawing.id ?? null, from: p };
      return;
    }
    const bar = layer.barAt(p.x);
    const price = layer.priceAt(p.y);
    if (bar === null || price === null) return;
    captured = true;
    gesture = { type: 'move', origin: hit.drawing, part: hit.part, bar, price, last: hit.drawing };
    h.select(hit.drawing.id);
  };

  const onMove = (e: PointerEvent) => {
    if (!gesture || !e.isPrimary) return;
    const p = point(e);
    if (gesture.type === 'place') {
      // Aperçu pendant le glisser, ou entre les deux clics à la souris.
      layer.setDraft(placed(gesture, p));
      return;
    }
    if (e.pointerId !== pointerId) return;
    if (gesture.type === 'tap') {
      if (far(p, gesture.from)) gesture = null;
      return;
    }
    const q = clamp(p);
    const price = layer.priceAt(q.y);
    if (price === null) return;
    if (gesture.type === 'hline') {
      layer.setDraft({ id: gesture.id, kind: 'hline', price });
      return;
    }
    const bar = layer.barAt(q.x);
    if (bar === null) return;
    const delta = { bars: bar - gesture.bar, price: price - gesture.price };
    const next = moveDrawing(gesture.origin, gesture.part, delta, layer.axis);
    // Position impossible (rectangle plat, stop passé du côté de l'objectif) : on garde la dernière.
    if (isDegenerate(next)) return;
    gesture.last = next;
    layer.setDraft(gesture.last);
  };

  const onUp = (e: PointerEvent) => {
    if (!gesture || e.pointerId !== pointerId) return;
    pointerId = null;
    const p = point(e);
    if (gesture.type === 'tap') {
      const { id } = gesture;
      gesture = null;
      current().select(id);
    } else if (gesture.type === 'move') {
      const { last, origin } = gesture;
      cancel();
      if (last !== origin) current().save(last);
    } else if (gesture.type === 'hline') {
      const price = layer.priceAt(clamp(p).y);
      if (price === null) cancel();
      else finish({ id: gesture.id, kind: 'hline', price });
    } else if (!gesture.armed && !far(p, gesture.from)) {
      gesture.armed = true;
    } else {
      const d = placed(gesture, p);
      if (d && !isDegenerate(d)) finish(d);
      // Dessin sans étendue : on attend un autre second point.
      else gesture.armed = true;
    }
  };

  const onCancel = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    cancel();
  };

  const block = (e: Event) => {
    if (!captured) return;
    e.stopPropagation();
    // Empêche la page de défiler (doigt) ou de sélectionner du texte (souris) pendant le tracé.
    if (e.cancelable) e.preventDefault();
  };

  /** Clavier : dessin posé au centre du graphique, à ajuster ensuite avec les flèches. */
  const placeDefault = (kind: DrawingKind) => {
    const { width, height } = layer.paneSize();
    const a = layer.anchorAt({ x: width * 0.4, y: height * 0.5 });
    const b = layer.anchorAt({ x: width * 0.6, y: height * 0.6 });
    if (a && b) finish(createDrawing(crypto.randomUUID(), kind, a, b));
  };
  const nudge = (d: Drawing, part: DrawingPart, dir: Point) => {
    const from = layer.priceAt(0);
    const to = layer.priceAt(dir.y * KEY_STEP);
    if (from === null || to === null) return;
    const next = moveDrawing(d, part, { bars: dir.x, price: to - from }, layer.axis);
    if (!isDegenerate(next)) current().save(next);
  };
  /** Touches propres à la barre de dessin : jamais interceptées ailleurs dans la page. */
  const onToolbarKey = (e: KeyboardEvent, target: Element): boolean => {
    const h = current();
    const kind = target.closest('[data-tool]')?.getAttribute('data-tool');
    if ((e.key === 'Enter' || e.key === ' ') && isDrawingKind(kind)) {
      if (!e.repeat) placeDefault(kind);
      return true;
    }
    const dir = ARROWS[e.key];
    const d = h.list.find((o) => o.id === h.selected);
    if (!dir || !d || gesture) return false;
    nudge(d, e.ctrlKey && d.kind === 'risk' ? 'target' : e.shiftKey ? 'b' : 'body', dir);
    return true;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    if (e.target instanceof Element && e.target.closest('[data-drawing-toolbar]')) {
      if (onToolbarKey(e, e.target)) {
        e.preventDefault();
        return;
      }
    }
    const h = current();
    if (e.key === 'Escape') {
      cancel();
      h.setTool(null);
      h.select(null);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && h.selected) {
      e.preventDefault();
      cancel();
      h.remove(h.selected);
    }
  };

  const listeners = new AbortController();
  const { signal } = listeners;
  el.addEventListener('pointerdown', onDown, { capture: true, signal });
  for (const type of ['mousedown', 'touchstart', 'touchmove', 'touchend']) {
    el.addEventListener(type, block, { capture: true, passive: false, signal });
  }
  window.addEventListener('pointermove', onMove, { signal });
  window.addEventListener('pointerup', onUp, { signal });
  window.addEventListener('pointercancel', onCancel, { signal });
  window.addEventListener('keydown', onKey, { signal });
  return { cancel, detach: () => listeners.abort() };
}
