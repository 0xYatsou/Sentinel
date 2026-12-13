import { z } from 'zod';
import type { LiquidationSample } from '@sentinel/core';
import { SourceError } from './errors.ts';
import { getJson, msStr, numStr, parseWith, type HttpOpts } from './http.ts';
import { okxInstId, OKX_REST_URL } from './okx/index.ts';

/**
 * Liquidations passées, publiées sans clé par OKX et Gate (contrats USDT). Binance et Bybit ne les
 * diffusent qu'en direct, sans passé : ils ne sont pas inclus.
 */
export const LIQUIDATION_SOURCES = ['okx', 'gate'] as const;
export type LiquidationSource = (typeof LIQUIDATION_SOURCES)[number];
export const LIQUIDATION_SOURCE_LABEL: Record<LiquidationSource, string> = {
  okx: 'OKX',
  gate: 'Gate',
};
export const LIQUIDATION_COINS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const;

export const GATE_REST_URL = 'https://api.gateio.ws/api/v4';

export interface LiquidationBook {
  samples: readonly LiquidationSample[];
  /** Début de la période réellement couverte. */
  since: number;
  /** Moment du relevé. */
  until: number;
  /** OKX : actif de base par contrat. */
  contractValue?: number;
}

interface LiquidationOpts extends HttpOpts {
  now?: number | undefined;
  /** Pause entre deux pages : OKX accepte 40 requêtes par 2 s. */
  pauseMs?: number | undefined;
  maxPages?: number | undefined;
}

const DAY = 86_400_000;
/** Relue à chaque passage : une liquidation peut être publiée avec un peu de retard. */
const OVERLAP = 5 * 60_000;
const what = 'liquidations';

const okxInstrument = z.object({
  code: z.literal('0'),
  data: z
    .array(z.object({ ctVal: numStr, ctMult: numStr, ctValCcy: z.string(), settleCcy: z.string() }))
    .min(1),
});
const okxOrders = z.object({
  code: z.literal('0'),
  data: z.array(
    z.object({
      instId: z.string(),
      details: z.array(
        z.object({ side: z.enum(['buy', 'sell']), sz: numStr, bkPx: numStr, ts: msStr }),
      ),
    }),
  ),
});
const gateStats = z.array(
  z.object({
    time: z.number().int(),
    long_liq_usd: z.number().nonnegative(),
    short_liq_usd: z.number().nonnegative(),
  }),
);

async function okxContractValue(coin: string, opts: HttpOpts): Promise<number> {
  const url = `${OKX_REST_URL}/public/instruments?instType=SWAP&instId=${okxInstId(coin)}`;
  const raw = await getJson(url, 'okx', 'OKX', opts);
  const inst = parseWith(okxInstrument, raw, 'okx', 'OKX', 'contrat').data[0];
  if (inst?.ctValCcy !== coin || inst.settleCcy !== 'USDT') {
    throw new SourceError(`Contrat OKX inattendu pour ${coin}`, 'okx');
  }
  return inst.ctVal * inst.ctMult;
}

/**
 * OKX : un ordre par liquidation, 100 par page, du plus récent au plus ancien. Un long liquidé est
 * vendu de force. Valeur au prix de faillite, le seul publié. `prev` évite de tout relire.
 * Pendant les rafales, l'API omet des ordres selon la fenêtre demandée (constaté le 13/12/2026) :
 * le total est un minimum, à présenter comme tel.
 */
async function okxLiquidations(
  coin: string,
  prev: LiquidationBook | null,
  opts: LiquidationOpts,
): Promise<LiquidationBook> {
  const now = opts.now ?? Date.now();
  const floor = now - DAY;
  const from = prev ? Math.max(prev.until - OVERLAP, floor) : floor;
  const contractValue = prev?.contractValue ?? (await okxContractValue(coin, opts));
  const instId = okxInstId(coin);

  const found: LiquidationSample[] = [];
  let reached = now;
  let after: number | null = null;
  for (let page = 0; page < (opts.maxPages ?? 80); page++) {
    if (page > 0) await new Promise((r) => setTimeout(r, opts.pauseMs ?? 110));
    const cursor: string = after === null ? '' : `&after=${after}`;
    const url = `${OKX_REST_URL}/public/liquidation-orders?instType=SWAP&uly=${coin}-USDT&state=filled&limit=100${cursor}`;
    const raw = await getJson(url, 'okx', 'OKX', opts);
    const rows = parseWith(okxOrders, raw, 'okx', 'OKX', what)
      .data.filter((d) => d.instId === instId)
      .flatMap((d) => d.details);
    const oldest = Math.min(...rows.map((r) => r.ts));
    const done = rows.length === 0 || oldest <= from;
    // La milliseconde la plus ancienne peut continuer page suivante : elle y est relue en entier.
    const single = rows.every((r) => r.ts === oldest);
    for (const r of rows) {
      if (r.ts < from || (r.ts === oldest && !done && !single)) continue;
      const value = r.sz * contractValue * r.bkPx;
      found.push(
        r.side === 'sell'
          ? { time: r.ts, long: value, short: 0 }
          : { time: r.ts, long: 0, short: value },
      );
    }
    if (done) {
      reached = from;
      break;
    }
    reached = single ? oldest : oldest + 1;
    after = reached;
  }
  // Période atteinte : raccordée au relevé précédent. Sinon, seule la partie lue est annoncée.
  const joined = prev !== null && reached === from;
  return {
    samples: joined
      ? [...prev.samples.filter((s) => s.time >= floor && s.time < from), ...found]
      : found,
    since: joined ? Math.max(prev.since, floor) : reached,
    until: now,
    contractValue,
  };
}

/** Gate : totaux en USDT par tranche de 5 minutes, datés du début de la tranche. */
async function gateLiquidations(coin: string, opts: LiquidationOpts): Promise<LiquidationBook> {
  const now = opts.now ?? Date.now();
  const url = `${GATE_REST_URL}/futures/usdt/contract_stats?contract=${coin}_USDT&interval=5m&limit=290`;
  const raw = await getJson(url, 'gate', 'Gate', opts);
  const rows = parseWith(gateStats, raw, 'gate', 'Gate', what);
  if (rows.length === 0) throw new SourceError('Gate n’a renvoyé aucune statistique', 'gate');
  const samples = rows.map((r) => ({
    time: r.time * 1000,
    long: r.long_liq_usd,
    short: r.short_liq_usd,
  }));
  return { samples, since: Math.min(...samples.map((s) => s.time)), until: now };
}

/** Liquidations des dernières 24 heures d'un actif sur une plateforme. */
export const fetchLiquidations = (
  source: LiquidationSource,
  coin: string,
  prev: LiquidationBook | null,
  opts: LiquidationOpts = {},
): Promise<LiquidationBook> =>
  source === 'okx' ? okxLiquidations(coin, prev, opts) : gateLiquidations(coin, opts);
