import { describe, expect, it } from 'vitest';
import {
  FIB_LEVELS,
  createDrawing,
  fibPrice,
  hitDrawing,
  isDegenerate,
  logicalToTime,
  measure,
  moveDrawing,
  riskReward,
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

describe('Fibonacci et mesure', () => {
  it('place 1 au premier point, 0 au second et 0,618 entre les deux', () => {
    const from = { time: 0, price: 100 };
    const to = { time: H, price: 200 };
    expect(FIB_LEVELS.map((l) => fibPrice(from, to, l))[0]).toBe(200);
    expect(fibPrice(from, to, 1)).toBe(100);
    expect(fibPrice(from, to, 0.618)).toBeCloseTo(138.2, 10);
  });

  it('mesure l’écart en prix, en proportion, en bougies et en durée', () => {
    expect(measure(a, b, axis)).toEqual({ delta: 10, ratio: 0.1, bars: 2, ms: 2 * H });
    expect(measure(b, a, axis)).toMatchObject({ delta: -10, bars: -2, ms: -2 * H });
    expect(measure({ time: 0, price: 0 }, b, axis).ratio).toBeNull();
  });

  it('Fibonacci se saisit par chacun de ses niveaux', () => {
    const s = { kind: 'fib', a: { x: 0, y: 100 }, b: { x: 200, y: 0 } } as const;
    expect(hitDrawing(s, { x: 180, y: 62 }, 4)).toBe('body');
    expect(hitDrawing(s, { x: 180, y: 70 }, 4)).toBeNull();
    expect(hitDrawing(s, { x: 260, y: 62 }, 4)).toBeNull();
  });
});

describe('risque/rendement', () => {
  const at = (price: number) => ({ time: 12 * H, price });
  const risk = (stop: number) => {
    const d = createDrawing('k', 'risk', a, at(stop));
    if (d.kind !== 'risk') throw new Error('type inattendu');
    return d;
  };

  it('propose un objectif à deux fois le risque, long ou short selon le stop', () => {
    expect(risk(95).target).toBe(110);
    expect(riskReward(risk(95))).toEqual({
      side: 'long',
      stopRatio: -0.05,
      targetRatio: 0.1,
      ratio: 2,
    });
    expect(risk(105).target).toBe(90);
    expect(riskReward(risk(105))).toMatchObject({ side: 'short', ratio: 2 });
  });

  it('déplace l’objectif seul, ou l’ensemble', () => {
    const d = risk(95);
    expect(moveDrawing(d, 'target', { bars: 5, price: 5 }, axis)).toEqual({ ...d, target: 115 });
    expect(moveDrawing(d, 'body', { bars: 0, price: 1 }, axis)).toEqual({
      ...d,
      a: { ...a, price: 101 },
      b: at(96),
      target: 111,
    });
  });

  it('refuse un stop et un objectif du même côté, ou un prix négatif', () => {
    expect(isDegenerate(risk(95))).toBe(false);
    expect(isDegenerate({ ...risk(95), target: 99 })).toBe(true);
    expect(isDegenerate(risk(100))).toBe(true);
    expect(isDegenerate(risk(160))).toBe(true);
    expect(isDegenerate({ ...risk(95), b: { ...a, price: 95 } })).toBe(true);
  });

  it('se saisit par l’entrée, le stop et l’objectif', () => {
    const s = { kind: 'risk', a: { x: 0, y: 50 }, b: { x: 100, y: 80 }, targetY: 0 } as const;
    expect(hitDrawing(s, { x: 100, y: 1 }, 6)).toBe('target');
    expect(hitDrawing(s, { x: 50, y: 78 }, 6)).toBe('body');
    expect(hitDrawing(s, { x: 50, y: 25 }, 6)).toBeNull();
  });

  it('écarte une sauvegarde incohérente', () => {
    const d = risk(95);
    expect(
      sanitizeDrawings({ m: [d, { ...d, id: 'x', target: 90 }, { id: 'y', kind: 'risk', a, b }] }),
    ).toEqual({ m: [d] });
  });
});

describe('sauvegarde', () => {
  it('relit à l’identique ce qui a été enregistré', () => {
    const store = {
      'okx:perp:BTC': [
        trend,
        rect,
        { id: 'h', kind: 'hline', price: 5 },
        { ...trend, id: 'f', kind: 'fib' },
        { ...trend, id: 'm', kind: 'measure' },
      ],
    };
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
