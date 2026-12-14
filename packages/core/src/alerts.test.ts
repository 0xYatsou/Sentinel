import { describe, expect, it } from 'vitest';
import { ALERT_LATE_MS, checkRule, compareOpenInterest, type RuleRuntime } from './alertEngine.ts';
import {
  DEFAULT_ALERT_SETTINGS,
  addAlert,
  alertNeeds,
  defaultAlertRules,
  mutedBy,
  needId,
  ruleProblem,
  type AlertCondition,
  type AlertData,
  type AlertMarket,
  type AlertRecord,
  type AlertRule,
} from './alerts.ts';
import type { MacroEvent } from './macro.ts';
import { INTERVAL_MS, type Candle } from './market.ts';
import type { NewsGroup } from './news.ts';

const utc = (s: string) => Date.parse(s);
const flat = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/\u2212/g, '-');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = utc('2026-12-14T14:00:30Z');
const ZONE = 'Europe/Paris';

const BTC: AlertMarket = {
  exchange: 'hyperliquid',
  kind: 'perp',
  coin: 'BTC',
  base: 'BTC',
  quote: 'USDC',
};

const rule = (conditions: AlertCondition[], patch: Partial<AlertRule> = {}): AlertRule => ({
  id: 'r',
  name: 'Essai',
  enabled: true,
  priority: 'important',
  market: BTC,
  combine: 'all',
  conditions,
  cooldown: 0,
  revision: 1,
  ...patch,
});

const NONE: AlertData = {
  price: () => ({ missing: 'absent' }),
  candles: () => ({ missing: 'absent' }),
  funding: () => ({ missing: 'absent' }),
  openInterest: () => ({ missing: 'absent' }),
  ratio: () => ({ missing: 'absent' }),
  macro: () => ({ events: [], failed: [] }),
  news: () => ({ missing: 'absent' }),
  briefing: () => null,
};
const priced = (value: number, at = NOW): AlertData => ({
  ...NONE,
  price: () => ({ value, at }),
});

/** Bougies dont la dernière clôture précède juste `now`. */
function bars(closes: readonly number[], now = NOW, ms: number = HOUR, volume = 10): Candle[] {
  const end = Math.floor(now / ms) * ms;
  return closes.map((close, i) => {
    const openTime = end - (closes.length - i) * ms;
    return {
      openTime,
      closeTime: openTime + ms - 1,
      open: close,
      high: close,
      low: close,
      close,
      volume,
    };
  });
}
const withBars = (list: readonly Candle[]): AlertData => ({
  ...NONE,
  candles: () => ({ value: list, at: NOW }),
});

/** Enchaîne des contrôles en gardant la mémoire, comme l'application. */
function runner(r: AlertRule) {
  let runtime: RuleRuntime | undefined;
  return (data: AlertData, now = NOW) => {
    // Passage par JSON : la mémoire survit à un rechargement.
    const out = checkRule(r, data, runtime && JSON.parse(JSON.stringify(runtime)), now, ZONE);
    runtime = out.runtime;
    return out;
  };
}

const above: AlertCondition = { type: 'price', side: 'above', value: 100 };

describe('transitions', () => {
  it('alerte au franchissement, une seule fois, puis de nouveau après un retour', () => {
    const run = runner(rule([above]));
    expect(run(priced(99)).alert).toBeNull();
    const hit = run(priced(101)).alert;
    expect(hit?.title).toBe('BTC · Prix au-dessus de 100,000 USDC');
    expect(hit?.lines[0]?.text).toBe('Prix constaté 101,000 USDC, seuil 100,000');
    expect(run(priced(102)).alert).toBeNull();
    expect(run(priced(100)).alert).toBeNull();
    expect(run(priced(101)).alert).not.toBeNull();
  });

  it('n’alerte pas au premier contrôle si la condition est déjà remplie', () => {
    const run = runner(rule([above]));
    const first = run(priced(101));
    expect(first.state).toBe('met');
    expect(first.alert).toBeNull();
  });

  it('repart de zéro après une modification de la règle', () => {
    const before = runner(rule([above]))(priced(99)).runtime;
    expect(
      checkRule(rule([above], { revision: 2 }), priced(101), before, NOW, ZONE).alert,
    ).toBeNull();
  });

  it('bloque une donnée absente ou périmée sans perdre l’état', () => {
    const run = runner(rule([above]));
    run(priced(99));
    const missing = run(NONE);
    expect(missing.state).toBe('blocked');
    expect(missing.results[0]?.lines[0]?.text).toBe('Prix : absent');
    const stale = run(priced(101, NOW - 4 * MINUTE));
    expect(stale.state).toBe('blocked');
    expect(stale.alert).toBeNull();
    expect(run(priced(101)).alert).not.toBeNull();
  });

  it('signale une alerte constatée après une interruption', () => {
    const run = runner(rule([above]));
    run(priced(99));
    const later = NOW + ALERT_LATE_MS + 1;
    expect(run(priced(101, later), later).alert?.late).toBe(true);
  });

  it('retient les répétitions pendant le délai choisi', () => {
    const run = runner(rule([above], { cooldown: 15 }));
    const at = (price: number, minutes: number) =>
      run(priced(price, NOW + minutes * MINUTE), NOW + minutes * MINUTE);
    at(99, 0);
    expect(at(101, 1).alert).not.toBeNull();
    at(99, 2);
    const held = at(101, 3);
    expect(held.alert).toBeNull();
    expect(held.runtime.held).toBe(1);
    at(99, 4);
    const sent = at(101, 17);
    expect(sent.alert).not.toBeNull();
    expect(sent.runtime.held).toBe(0);
  });
});

describe('combinaisons', () => {
  const funding: AlertCondition = { type: 'funding', side: 'above', percent: 0.01 };
  const both = (price: number, rate: number | null): AlertData => ({
    ...priced(price),
    funding: () =>
      rate === null ? { missing: 'absent' } : { value: { rate, intervalHours: 1 }, at: NOW },
  });

  it('ET attend toutes les conditions et se bloque si l’une manque', () => {
    const run = runner(rule([above, funding]));
    expect(run(both(101, 0)).state).toBe('unmet');
    expect(run(both(101, null)).state).toBe('blocked');
    // Une condition non remplie suffit à conclure.
    expect(run(both(99, null)).state).toBe('unmet');
    const hit = run(both(101, 0.0001)).alert;
    expect(hit?.lines).toHaveLength(2);
    // 0,01 % par heure = 0,08 % en équivalent 8 h.
    expect(flat(hit?.lines[1]?.text ?? '')).toContain('+0,08 % en équivalent 8 h');
  });

  it('OU suit chaque condition séparément, même si une autre est bloquée', () => {
    const run = runner(rule([above, funding], { combine: 'any' }));
    run(both(99, 0));
    expect(run(both(101, null)).alert?.title).toContain('Prix');
    // Le prix reste au-dessus : le funding alerte à son tour.
    expect(run(both(101, 0.0001)).alert?.title).toContain('Funding');
    expect(run(both(101, 0.0001)).alert).toBeNull();
  });
});

describe('croisement EMA', () => {
  const cross: AlertCondition = { type: 'cross', interval: '1h', direction: 'any' };
  const calm = new Array<number>(60).fill(100);

  it('une seule alerte par clôture confirmée', () => {
    const run = runner(rule([cross]));
    expect(run(withBars(bars(calm, NOW - HOUR)), NOW - HOUR).alert).toBeNull();
    const data = withBars(bars([...calm, 105]));
    const hit = run(data).alert;
    expect(hit?.title).toBe('BTC · EMA 9/26 haussier en 1 h');
    expect(flat(hit?.lines[0]?.text ?? '')).toContain('14/12 15:00 à 105,000 USDC');
    expect(run(data, NOW + 30_000).alert).toBeNull();
    expect(run(data, NOW + 50 * MINUTE).alert).toBeNull();
  });

  it('ignore la bougie en cours', () => {
    const run = runner(rule([cross]));
    const closedBars = bars(calm);
    run(withBars(closedBars));
    const open = { ...(closedBars.at(-1) as Candle), close: 120 };
    open.openTime += HOUR;
    open.closeTime += HOUR;
    expect(run(withBars([...closedBars, open])).alert).toBeNull();
  });

  it('respecte le sens demandé', () => {
    const run = runner(rule([{ ...cross, direction: 'bearish' }]));
    run(withBars(bars(calm, NOW - HOUR)), NOW - HOUR);
    expect(run(withBars(bars([...calm, 105]))).alert).toBeNull();
  });

  it('ignore un croisement antérieur à la règle, rattrape celui d’une interruption', () => {
    const old = withBars(bars([...calm, 105, 106, 107]));
    expect(runner(rule([cross]))(old).alert).toBeNull();
    const run = runner(rule([cross]));
    run(withBars(bars(calm, NOW - 3 * HOUR)), NOW - 3 * HOUR);
    const hit = run(old).alert;
    expect(hit?.late).toBe(true);
    expect(flat(hit?.lines[0]?.text ?? '')).toContain('14/12 13:00');
  });

  it('bloque si la dernière clôture manque ou si l’historique est trop court', () => {
    expect(runner(rule([cross]))(withBars(bars(calm, NOW - 2 * HOUR))).state).toBe('blocked');
    expect(runner(rule([cross]))(withBars(bars([1, 2, 3]))).state).toBe('blocked');
  });
});

describe('autres conditions de marché', () => {
  it('alignement des unités de temps', () => {
    const up = [...new Array<number>(60).fill(100), 105];
    const down = [...new Array<number>(60).fill(100), 95];
    const data = (four: number[]): AlertData => ({
      ...NONE,
      candles: (_, i) => ({ value: bars(i === '1h' ? up : four, NOW, INTERVAL_MS[i]), at: NOW }),
    });
    const run = runner(rule([{ type: 'alignment', intervals: ['1h', '4h'], direction: 'any' }]));
    expect(run(data(down)).state).toBe('unmet');
    expect(run(data(up)).alert?.title).toBe('BTC · EMA 9/26 alignées, sens haussier');
  });

  it('volume comparé aux vingt bougies précédentes', () => {
    const run = runner(rule([{ type: 'volume', interval: '1h', multiple: 3 }]));
    const list = bars(new Array<number>(30).fill(100));
    expect(run(withBars(list)).state).toBe('unmet');
    const burst = [...list.slice(0, -1), { ...(list.at(-1) as Candle), volume: 35 }];
    expect(run(withBars(burst)).alert?.title).toBe('BTC · Volume 1 h à 3,5 fois la moyenne');
    expect(run(withBars(burst)).alert).toBeNull();
  });

  it('niveaux de la veille', () => {
    const DAY = 24 * HOUR;
    const daily = bars([90, 100, 95], NOW, DAY);
    const data = (price: number): AlertData => ({
      ...priced(price),
      candles: () => ({ value: daily, at: NOW }),
    });
    const run = runner(rule([{ type: 'level', level: 'prevDayHigh', side: 'above' }]));
    run(data(94));
    expect(run(data(96)).alert?.lines[0]?.text).toBe(
      'Prix constaté 96,000 USDC, plus haut de la veille 95,000',
    );
    expect(
      runner(rule([{ type: 'level', level: 'prevWeekHigh', side: 'above' }]))(data(96)).state,
    ).toBe('blocked');
  });

  it('le changement de jour UTC n’est pas un franchissement du Daily Open', () => {
    const DAY = 24 * HOUR;
    const run = runner(rule([{ type: 'level', level: 'dailyOpen', side: 'above' }]));
    const at = (price: number, now: number, open: number) => {
      const start = Math.floor(now / DAY) * DAY;
      const day = {
        openTime: start,
        closeTime: start + DAY - 1,
        open,
        high: open,
        low: open,
        close: open,
        volume: 1,
      };
      return run({ ...priced(price, now), candles: () => ({ value: [day], at: now }) }, now);
    };
    const midnight = utc('2026-12-15T00:00:00Z');
    expect(at(95, midnight - MINUTE, 100).state).toBe('unmet');
    const rolled = at(95.1, midnight + MINUTE, 95);
    expect(rolled.state).toBe('met');
    expect(rolled.alert).toBeNull();
    at(94, midnight + 2 * MINUTE, 95);
    expect(at(96, midnight + 3 * MINUTE, 95).alert).not.toBeNull();
  });

  it('variation de l’Open Interest et ratio périmé', () => {
    const run = runner(rule([{ type: 'openInterest', move: 'any', percent: 5, hours: 4 }]));
    const data = (to: number): AlertData => ({
      ...NONE,
      openInterest: () => ({
        value: { from: 1000, to, fromTime: NOW - 4 * HOUR, toTime: NOW },
        at: NOW,
      }),
    });
    run(data(1010));
    expect(flat(run(data(940)).alert?.title ?? '')).toBe('BTC · Open Interest -6 % en 4 h');
    const ratio = rule([{ type: 'ratio', source: 'binance', side: 'above', value: 2 }]);
    const old: AlertData = { ...NONE, ratio: () => ({ value: 3, at: NOW - 3 * HOUR }) };
    expect(runner(ratio)(old).state).toBe('blocked');
  });
});

describe('comparaison de l’Open Interest', () => {
  const at = (hours: number, openInterest: number) => ({ time: NOW - hours * HOUR, openInterest });

  it('compare deux relevés séparés de la durée choisie', () => {
    const feed = compareOpenInterest([at(5, 80), at(4, 100), at(1, 120), at(0, 110)], 4, false);
    expect(feed).toEqual({
      at: NOW,
      value: { from: 100, to: 110, fromTime: NOW - 4 * HOUR, toTime: NOW },
    });
  });

  it('ne compare jamais sur une durée plus courte que demandé', () => {
    expect(compareOpenInterest([at(1, 100), at(0, 110)], 4, true)).toHaveProperty('missing');
    expect(compareOpenInterest([], 1, true)).toHaveProperty('missing');
  });
});

describe('sessions, macro, actualités et briefing', () => {
  it('ouverture de New York, heure d’hiver comme d’été, hors jours fériés', () => {
    const open: AlertCondition = { type: 'session', venue: 'newYork', event: 'open', before: 10 };
    const at = (s: string) => runner(rule([open], { market: null }))(NONE, utc(s)).alert;
    expect(at('2026-12-14T14:19:00Z')).toBeNull();
    expect(at('2026-12-14T14:20:00Z')?.title).toBe('Ouverture de New York dans 10 min');
    expect(at('2027-07-14T13:20:00Z')).not.toBeNull();
    expect(at('2026-12-25T14:20:00Z')).toBeNull();
  });

  it('séance écourtée : la clôture suit le calendrier officiel', () => {
    const close: AlertCondition = { type: 'session', venue: 'newYork', event: 'close', before: 0 };
    const run = runner(rule([close], { market: null }));
    expect(run(NONE, utc('2026-12-24T17:59:00Z')).alert).toBeNull();
    expect(run(NONE, utc('2026-12-24T18:00:30Z')).alert?.title).toBe(
      'Clôture de New York maintenant',
    );
    expect(run(NONE, utc('2026-12-24T18:01:30Z')).alert).toBeNull();
  });

  const event = (patch: Partial<MacroEvent>): MacroEvent => ({
    id: 'cpi',
    kind: 'cpi',
    time: NOW + 15 * MINUTE,
    detail: null,
    impact: 'high',
    source: 'BLS',
    url: 'https://www.bls.gov/cpi/',
    tentative: false,
    ...patch,
  });

  it('annonce macro 15 min avant, sans doublon, même avec une source en panne', () => {
    const macro = rule([{ type: 'macro', impact: 'high', before: 15 }], { market: null });
    const data = (events: MacroEvent[], failed: string[] = []): AlertData => ({
      ...NONE,
      macro: () => ({ events, failed }),
    });
    const run = runner(macro);
    expect(run(data([event({})], ['BEA'])).alert?.title).toBe('Inflation CPI, dans 15 min');
    expect(run(data([event({})]), NOW + MINUTE).alert).toBeNull();
    expect(runner(macro)(data([event({ impact: 'medium' })])).state).toBe('unmet');
    expect(runner(macro)(data([], ['BEA'])).state).toBe('blocked');
  });

  it('actualités : seulement les nouvelles, jamais celles déjà parues', () => {
    const item = (url: string): NewsGroup => ({
      url,
      title: `Titre ${url}`,
      lang: 'en',
      time: NOW - HOUR,
      source: 'Fed',
      categories: ['centralBanks'],
      also: [],
    });
    const data = (urls: string[]): AlertData => ({
      ...NONE,
      news: () => ({ value: urls.map(item), at: NOW }),
    });
    const run = runner(rule([{ type: 'news', category: 'centralBanks' }], { market: null }));
    expect(run(data(['a', 'b'])).alert).toBeNull();
    expect(run(data(['c', 'a', 'b'])).alert?.lines.map((l) => l.url)).toEqual(['c']);
    expect(run(data(['c', 'a', 'b'])).alert).toBeNull();
  });

  it('un briefing n’alerte qu’une fois', () => {
    const run = runner(rule([{ type: 'briefing' }], { market: null }));
    expect(run(NONE).alert).toBeNull();
    const data: AlertData = {
      ...NONE,
      briefing: () => ({ id: '2026-12-14', generatedAt: NOW, headline: 'BTC +1 %' }),
    };
    expect(run(data).alert?.lines[0]?.text).toBe('BTC +1 %');
    expect(run(data).alert).toBeNull();
  });
});

describe('règles', () => {
  it('les règles de départ sont valides et regroupent leurs données', () => {
    const rules = defaultAlertRules();
    expect(rules.map(ruleProblem)).toEqual(rules.map(() => null));
    const twice = alertNeeds([...rules, ...rules]).map(needId);
    expect(twice).toHaveLength(9);
    expect(alertNeeds(rules.map((r) => ({ ...r, enabled: false })))).toEqual([]);
  });

  it('refuse une règle incomplète', () => {
    expect(ruleProblem(rule([]))).toContain('condition');
    expect(ruleProblem(rule([above], { market: null }))).toContain('marché');
    expect(ruleProblem(rule([{ ...above, value: Number.NaN }]))).toContain('seuil');
    expect(
      ruleProblem(
        rule([{ type: 'funding', side: 'below', percent: -0.01 }], {
          market: { ...BTC, kind: 'spot' },
        }),
      ),
    ).toContain('perpétuel');
    expect(ruleProblem(rule([{ type: 'funding', side: 'below', percent: -0.01 }]))).toBeNull();
  });
});

describe('pause, plage silencieuse et historique', () => {
  it('pause temporaire', () => {
    const s = { ...DEFAULT_ALERT_SETTINGS, pausedUntil: NOW + HOUR };
    expect(mutedBy(s, 'critical', NOW, ZONE)).toBe('pause');
    expect(mutedBy(s, 'critical', NOW + HOUR, ZONE)).toBeNull();
  });

  it('plage silencieuse de nuit en heure locale, sauf alerte critique', () => {
    const quiet = { on: true, from: '22:00', to: '07:00', allowCritical: true };
    const s = { ...DEFAULT_ALERT_SETTINGS, quiet };
    const at = (t: string) => mutedBy(s, 'important', utc(t), ZONE);
    expect(at('2026-12-14T20:59:00Z')).toBeNull();
    expect(at('2026-12-14T21:00:00Z')).toBe('quiet');
    expect(at('2026-12-15T05:59:00Z')).toBe('quiet');
    expect(at('2026-12-15T06:00:00Z')).toBeNull();
    // Heure d'été : 22 h à Paris = 20 h UTC.
    expect(at('2027-07-14T20:00:00Z')).toBe('quiet');
    expect(mutedBy(s, 'critical', utc('2026-12-14T22:00:00Z'), ZONE)).toBeNull();
  });

  it('une même clé n’entre qu’une fois dans l’historique', () => {
    const a = { id: 'x' } as AlertRecord;
    const once = addAlert([], a);
    expect(addAlert(once, { ...a })).toBe(once);
  });
});
