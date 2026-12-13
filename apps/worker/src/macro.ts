import {
  BEA_CALENDAR_URL,
  FED_CALENDAR_URL,
  parseBeaCalendar,
  parseFedCalendar,
  type MacroCalendar,
} from '@sentinel/adapters/macro';
import type { MacroEvent, MacroSource } from '@sentinel/core';

const DAY = 86_400_000;
const CACHE_SECONDS = 1800;
const TIMEOUT_MS = 10_000;

/** Adresses fixes uniquement : aucun paramètre de l'utilisateur n'atteint ces requêtes. */
async function load(
  source: MacroSource,
  url: string,
  parse: (body: string) => MacroEvent[],
): Promise<MacroEvent[] | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
    });
    if (!res.ok) throw new Error(`réponse ${res.status}`);
    return parse(await res.text());
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Calendrier macro indisponible',
        source,
        detail: err instanceof Error ? err.message : 'erreur inconnue',
      }),
    );
    return null;
  }
}

/** PIB, PCE et événements de la Fed depuis la veille. Une source en panne n'empêche pas l'autre. */
export async function macroCalendar(now: number): Promise<MacroCalendar> {
  const since = now - DAY;
  const [bea, fed] = await Promise.all([
    load('BEA', BEA_CALENDAR_URL, (body) => parseBeaCalendar(body, since)),
    load('Fed', FED_CALENDAR_URL, (body) => parseFedCalendar(body, since)),
  ]);
  const failed: MacroSource[] = [];
  if (!bea) failed.push('BEA');
  if (!fed) failed.push('Fed');
  return { events: [...(bea ?? []), ...(fed ?? [])].sort((a, b) => a.time - b.time), failed };
}
