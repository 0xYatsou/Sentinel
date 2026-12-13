import { describe, expect, it } from 'vitest';
import {
  hitDrawing,
  isDegenerate,
  logicalToTime,
  moveDrawing,
  sanitizeDrawings,
  timeToLogical,
  type Drawing,
  type TimeAxis,
} from './drawings.ts';

const H = 3_600_000;
const axis: TimeAxis = { times: [10 * H, 11 * H, 12 * H, 13 * H], step: H };
const a = { time: 10 * H, price: 100 };
const b = { time: 12 * H, price: 110 };
const trend: Drawing = { id: 't', kind: 'trend', a, b };
const rect: Drawing = { id: 'r', kind: 'rect', a, b };

describe('conversion heure ↔ position', () => {
  it('place les heures exactes, intermédiaires et hors données', () => {
    expect(timeToLogical(axis, 11 * H)).toBe(1);
    expect(timeToLogical(axis, 11.5 * H)).toBe(1.5);
    expect(timeToLogical(axis, 8 * H)).toBe(-2);
    expect(timeToLogical(axis, 15 * H)).toBe(5);
  });

  it('est réversible, y compris avec une bougie manquante', () => {
    const gap: TimeAxis = { times: [0, H, 4 * H, 5 * H], step: H };
    for (const t of [-2 * H, 0, 0.25 * H, H, 2.5 * H, 4 * H, 5 * H, 9 * H]) {
      expect(logicalToTime(gap, timeToLogical(gap, t) ?? NaN)).toBe(t);
    }
  });

  it('renvoie null sans bougie', () => {
    expect(timeToLogical({ times: [], step: H }, 0)).toBeNull();
    expect(logicalToTime({ times: [], step: H }, 0)).toBeNull();
  });
});

describe('déplacement', () => {
  it('déplace le dessin entier, au-delà de la dernière bougie si besoin', () => {
    expect(moveDrawing(trend, 'body', { bars: 2, price: -5 }, axis)).toEqual({
      ...trend,
      a: { time: 12 * H, price: 95 },
      b: { time: 14 * H, price: 105 },
    });
  });

  it('ne déplace que la poignée saisie', () => {
    expect(moveDrawing(trend, 'b', { bars: 1, price: 1 }, axis)).toEqual({
      ...trend,
      b: { time: 13 * H, price: 111 },
    });
    // Coin « ab » : heure de a, prix de b.
    expect(moveDrawing(rect, 'ab', { bars: 1, price: 1 }, axis)).toEqual({
      ...rect,
      a: { time: 11 * H, price: 100 },
      b: { time: 12 * H, price: 111 },
    });
  });

  it('une ligne horizontale ne bouge qu’en prix', () => {
    const h: Drawing = { id: 'h', kind: 'hline', price: 50 };
    expect(moveDrawing(h, 'body', { bars: 3, price: 2 }, axis)).toEqual({ ...h, price: 52 });
  });

  it('repère les dessins sans étendue', () => {
    const flat = { time: 12 * H, price: 100 };
    expect(isDegenerate({ id: 't', kind: 'trend', a, b: flat })).toBe(false);
    expect(isDegenerate({ id: 'r', kind: 'rect', a, b: flat })).toBe(true);
    expect(isDegenerate({ id: 't', kind: 'trend', a, b: a })).toBe(true);
  });
});

describe('détection du pointeur', () => {
  const p = { x: 0, y: 0 };
  const q = { x: 100, y: 50 };

  it('ligne : poignées, tracé, et rien au-delà du segment', () => {
    const s = { kind: 'trend', a: p, b: q } as const;
    expect(hitDrawing(s, { x: 2, y: 1 }, 6)).toBe('a');
    expect(hitDrawing(s, { x: 50, y: 27 }, 6)).toBe('body');
    expect(hitDrawing(s, { x: 50, y: 45 }, 6)).toBeNull();
    expect(hitDrawing(s, { x: 140, y: 70 }, 6)).toBeNull();
  });

  it('rectangle : coins et bords, mais pas l’intérieur', () => {
    const s = { kind: 'rect', a: p, b: q } as const;
    expect(hitDrawing(s, { x: 1, y: 49 }, 6)).toBe('ab');
    expect(hitDrawing(s, { x: 99, y: 1 }, 6)).toBe('ba');
    expect(hitDrawing(s, { x: 50, y: 3 }, 6)).toBe('body');
    expect(hitDrawing(s, { x: 50, y: 25 }, 6)).toBeNull();
  });

  it('ligne horizontale : toute la largeur', () => {
    expect(hitDrawing({ kind: 'hline', y: 20 }, { x: 900, y: 24 }, 6)).toBe('body');
    expect(hitDrawing({ kind: 'hline', y: 20 }, { x: 900, y: 30 }, 6)).toBeNull();
  });
});

describe('sauvegarde', () => {
  it('relit à l’identique ce qui a été enregistré', () => {
    const store = { 'okx:perp:BTC': [trend, rect, { id: 'h', kind: 'hline', price: 5 }] };
    expect(sanitizeDrawings(JSON.parse(JSON.stringify(store)))).toEqual(store);
  });

  it('écarte seulement les dessins illisibles ou en double', () => {
    expect(
      sanitizeDrawings({
        m: [
          trend,
          trend,
          null,
          { id: 'x', kind: 'cercle' },
          { id: 'y', kind: 'hline', price: null },
          { id: 'z', kind: 'rect', a },
        ],
        n: 'invalide',
      }),
    ).toEqual({ m: [trend] });
    expect(sanitizeDrawings(null)).toEqual({});
    expect(sanitizeDrawings([1])).toEqual({});
  });
});
