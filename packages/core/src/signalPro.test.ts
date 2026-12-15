import { describe, expect, it } from 'vitest';
import type { Candle } from './market.ts';
import { atr, dmi, macd, rma, signalPro, trueRange } from './signalPro.ts';

const H = 3_600_000;
const candle = (i: number, close: number, spread = 1): Candle => ({
  openTime: i * H,
  closeTime: (i + 1) * H - 1,
  open: close,
  high: close + spread,
  low: close - spread,
  close,
  volume: 10,
});

/** Montée en dents de scie qui accélère doucement : deux hausses, une baisse. */
function rising(n: number, from = 100, sign = 1): Candle[] {
  let p = from;
  return Array.from({ length: n }, (_, i) => {
    p += sign * (i % 3 === 2 ? -1.5 : 1 + i * 0.005);
    return candle(i, p);
  });
}
const small = { trend: 20 };

describe('moyennes de Wilder et ATR', () => {
  it('amorce par la moyenne simple puis lisse', () => {
    expect(rma([2, 4, 6, 8], 3)).toEqual([null, null, 4, (4 * 2 + 8) / 3]);
    expect(rma([null, 3, 5], 2)).toEqual([null, null, 4]);
  });

  it('variation vraie avec trou de cotation', () => {
    const cs = [candle(0, 10), { ...candle(1, 20), low: 19 }];
    expect(trueRange(cs)).toEqual([2, 11]);
    expect(atr(cs, 2)).toEqual([null, 6.5]);
  });
});

describe('MACD et DMI', () => {
  it('MACD positif et au-dessus de son signal quand la hausse accélère', () => {
    const closes = rising(200).map((c) => c.close);
    const m = macd(closes);
    expect(m.line[24]).toBeNull();
    expect(m.line[25]).not.toBeNull();
    expect(m.signal[32]).toBeNull();
    expect(m.signal[33]).not.toBeNull();
    expect((m.line[199] as number) > (m.signal[199] as number)).toBe(true);
  });

  it('+DI au-dessus de −DI en hausse, ADX défini après deux périodes', () => {
    const d = dmi(rising(100));
    expect(d.adx[26]).toBeNull();
    expect(d.adx[27]).not.toBeNull();
    expect((d.plus[99] as number) > (d.minus[99] as number)).toBe(true);
  });
});

describe('confluence SignalPro', () => {
  it('haussière en hausse, baissière en baisse', () => {
    const up = signalPro(rising(160), 160, small);
    expect(up.last?.state).toBe('up');
    expect(up.last).toMatchObject({ trendUp: true, macdAbove: true, diUp: true });
    const down = signalPro(rising(160, 1000, -1), 160, small);
    expect(down.last?.state).toBe('down');
  });

  it("pas d'état avant la stabilisation de l'EMA de fond ni pour la bougie en cours", () => {
    const s = signalPro(rising(160), 159, small);
    expect(s.state.slice(0, 80).every((v) => v === null)).toBe(true);
    expect(s.state[80]).not.toBeNull();
    expect(s.state[159]).toBeNull();
    expect(s.last?.index).toBe(158);
  });

  it('marque le début de chaque confluence, une fois', () => {
    const top = rising(120);
    const fall = rising(120, (top.at(-1) as Candle).close, -1);
    const cs = [...top, ...fall.map((c, i) => candle(120 + i, c.close))];
    const s = signalPro(cs, cs.length, small);
    expect(s.starts.some((x) => x.state === 'down' && x.index > 120)).toBe(true);
    expect(s.starts.some((x) => x.state === 'down' && x.index <= 120)).toBe(false);
    for (const x of s.starts) expect(s.state[x.index - 1]).not.toBe(x.state);
  });

  it('RSI en surachat : aucune confluence', () => {
    const straight = Array.from({ length: 160 }, (_, i) => candle(i, 100 + i));
    expect(signalPro(straight, 160, small).last?.state).toBe('none');
  });

  it('filtre de volume : volume sous sa moyenne, aucune confluence', () => {
    const cs = rising(160).map((c, i) => ({ ...c, volume: i === 159 ? 1 : 10 }));
    expect(signalPro(cs, 160, { ...small, volume: true }).last?.state).toBe('none');
    expect(signalPro(cs, 160, small).last?.state).toBe('up');
  });
});
