import { z } from 'zod';
import { INTERVAL_MS, type ExchangeId, type Interval } from '@sentinel/core';
import { SourceError } from './errors.ts';

/** Nombre transmis en chaîne par les API (« 47946.8 », « 1.2e-5 »). */
export const numStr = z
  .string()
  .regex(/^-?\d+(\.\d+)?(e-?\d+)?$/i, 'nombre attendu')
  .transform(Number)
  .pipe(z.number().refine(Number.isFinite, 'nombre fini attendu'));

/** Horodatage en millisecondes transmis en chaîne. */
export const msStr = z.string().regex(/^\d+$/, 'horodatage attendu').transform(Number);

export interface HttpOpts {
  signal?: AbortSignal | undefined;
  fetchImpl?: typeof fetch | undefined;
}

/**
 * GET JSON avec des erreurs explicites en français. Une restriction géographique
 * renvoyée sans en-têtes CORS apparaît comme une erreur réseau dans le navigateur.
 */
export async function getJson(
  url: string,
  source: ExchangeId,
  label: string,
  opts: HttpOpts = {},
): Promise<unknown> {
  const init: RequestInit = {};
  if (opts.signal) init.signal = opts.signal;
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(url, init);
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    throw new SourceError(
      `${label} injoignable (réseau, bloqueur ou restriction géographique).`,
      source,
    );
  }
  if (res.status === 451 || res.status === 403) {
    throw new SourceError(
      `${label} refuse l’accès depuis cette localisation (restriction géographique).`,
      source,
      res.status,
    );
  }
  if (!res.ok) throw new SourceError(`${label} a répondu ${res.status}`, source, res.status);
  return res.json();
}

export function parseWith<T>(
  schema: z.ZodType<T>,
  raw: unknown,
  source: ExchangeId,
  label: string,
  what: string,
): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new SourceError(`Réponse ${label} invalide (${what})`, source);
  return r.data;
}

/** Fin d'une bougie (ms inclus) à partir de son ouverture. */
export function closeTimeOf(openTime: number, interval: Interval): number {
  if (interval === '1M') throw new Error('Intervalle mensuel non pris en charge ici');
  return openTime + INTERVAL_MS[interval] - 1;
}

/**
 * Limite la cadence des mises à jour partielles (certains tickers poussent toutes
 * les 100 ms) : les champs sont cumulés et transmis au plus une fois par période.
 */
export function throttlePatches<T extends object>(
  emit: (patch: Partial<T>) => void,
  everyMs = 1_000,
  now: () => number = Date.now,
): (patch: Partial<T>) => void {
  let pending: Partial<T> = {};
  let last = -Infinity;
  return (patch) => {
    pending = { ...pending, ...patch };
    const t = now();
    if (t - last < everyMs) return;
    last = t;
    const out = pending;
    pending = {};
    emit(out);
  };
}
