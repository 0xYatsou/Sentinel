import { z } from 'zod';
import {
  ETF_ASSETS,
  publishedDays,
  sumFlows,
  type EtfAsset,
  type EtfDay,
  type EtfFund,
} from '@sentinel/core';
import { SourceError } from './errors.ts';
import { getJson, parseWith, type HttpOpts } from './http.ts';

/** Flux des ETF américains : CoinBoss (API publique sans clé), d'après Farside Investors. */
export const ETF_FLOWS_URL = 'https://www.coinboss.com/api/etf';

/**
 * Premier jour de cotation. Le cumul n'est donné que si l'historique remonte jusque-là : celui de
 * HYPE commence après le lancement et a des trous (relevé le 14/12/2026).
 */
const LAUNCH: Partial<Record<EtfAsset, string>> = { BTC: '2024-01-11', ETH: '2024-07-23' };
const KEPT_DAYS = 60;
const MILLION = 1e6;
/** CoinBoss garde parfois une requête ouverte plus d'une minute : mieux vaut redemander. */
const TIMEOUT_MS = 12_000;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const unit = z.literal('million_usd');
const flowsSchema = z.object({
  success: z.literal(true),
  unit,
  data: z.array(z.object({ date: day, flow: z.number().nullable() })).min(1),
});
const fundsSchema = z.object({
  success: z.literal(true),
  unit,
  funds: z.array(
    z.object({
      ticker: z.string(),
      issuer: z.string(),
      latest_date: day.nullable(),
      latest_flow: z.number().nullable(),
    }),
  ),
});

const stored = z.object({
  asset: z.enum(ETF_ASSETS),
  days: z.array(z.object({ date: day, flow: z.number() })).min(1),
  total: z.object({ since: day, flow: z.number() }).nullable(),
  funds: z.array(z.object({ ticker: z.string(), issuer: z.string(), date: day, flow: z.number() })),
  at: z.number(),
});

export interface EtfFlows {
  asset: EtfAsset;
  /** Dernières séances publiées, de la plus ancienne à la plus récente. */
  days: EtfDay[];
  /** Cumul depuis le lancement, nul si l'historique est incomplet. */
  total: { since: string; flow: number } | null;
  /** Vide si le détail par fonds n'a pas répondu. */
  funds: EtfFund[];
  /** Heure du relevé. */
  at: number;
}

/** Relit un relevé gardé par le navigateur. */
export function parseStoredEtfFlows(raw: unknown): EtfFlows | null {
  return stored.safeParse(raw).data ?? null;
}

async function read(path: string, opts: HttpOpts): Promise<unknown> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  return getJson(`${ETF_FLOWS_URL}/${path}`, 'coinboss', 'CoinBoss', { ...opts, signal });
}

async function readFunds(asset: EtfAsset, opts: HttpOpts): Promise<EtfFund[]> {
  const raw = await read(`funds?asset=${asset}`, opts);
  const { funds } = parseWith(fundsSchema, raw, 'coinboss', 'CoinBoss', 'fonds');
  return funds.flatMap((f) =>
    f.latest_date === null || f.latest_flow === null
      ? []
      : [
          {
            ticker: f.ticker,
            issuer: f.issuer,
            date: f.latest_date,
            flow: f.latest_flow * MILLION,
          },
        ],
  );
}

export async function fetchEtfFlows(
  asset: EtfAsset,
  opts: HttpOpts & { now?: number } = {},
): Promise<EtfFlows> {
  const now = opts.now ?? Date.now();
  const [raw, funds] = await Promise.all([
    read(`flows?asset=${asset}`, opts),
    readFunds(asset, opts).catch(() => []),
  ]);
  const { data } = parseWith(flowsSchema, raw, 'coinboss', 'CoinBoss', 'flux des ETF');
  const all = data
    .flatMap((d) => (d.flow === null ? [] : [{ date: d.date, flow: d.flow * MILLION }]))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const days = publishedDays(all, funds);
  const first = days[0];
  if (!first) throw new SourceError('CoinBoss n’a publié aucun flux d’ETF', 'coinboss');
  return {
    asset,
    days: days.slice(-KEPT_DAYS),
    total: first.date === LAUNCH[asset] ? { since: first.date, flow: sumFlows(days) } : null,
    funds,
    at: now,
  };
}
