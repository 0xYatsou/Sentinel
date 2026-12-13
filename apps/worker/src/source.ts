const TIMEOUT_MS = 10_000;
/** Certaines sources refusent un client non déclaré. Nom générique, sans donnée personnelle. */
const USER_AGENT = 'market-dashboard/1.0';

/** Après un échec, la source est laissée au repos au lieu d'être sollicitée à chaque page ouverte. */
const PAUSE_MS = 5 * 60_000;

interface Entry {
  data: unknown;
  /** Pas de nouvelle requête avant cet instant. */
  until: number;
  ok: boolean;
}
/**
 * Dernière réponse valide par source. Données publiques identiques pour tous, jamais liées à une
 * requête ni à la clé. Simple économie d'appels : perdue sans conséquence si l'instance redémarre.
 */
const memory = new Map<string, Entry>();
export const clearSourceMemory = () => memory.clear();

export interface Loaded<T> {
  /** Dernière valeur valide, éventuellement antérieure à une panne ; `null` si aucune. */
  data: T | null;
  ok: boolean;
}

interface Source {
  /** Nom unique : clé de la mémoire et libellé du journal. */
  name: string;
  url: string;
  ttlSeconds: number;
  /** Corps JSON d'une requête POST. */
  body?: string;
}

async function load<T>(
  { name, url, ttlSeconds, body }: Source,
  accept: string,
  read: (res: Response) => Promise<T>,
): Promise<Loaded<T>> {
  // Une source est toujours lue avec le même analyseur : le type mémorisé est donc le bon.
  const known = memory.get(name) as (Entry & Loaded<T>) | undefined;
  if (known && Date.now() < known.until) return { data: known.data, ok: known.ok };
  const headers = { accept, 'user-agent': USER_AGENT };
  let reason = 'injoignable';
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body
        ? // Une requête POST n'est pas identifiée par son adresse : pas de cache Cloudflare.
          { method: 'POST', body, headers: { ...headers, 'content-type': 'application/json' } }
        : {
            headers,
            cf: {
              cacheTtlByStatus: { '200-299': ttlSeconds, '300-599': 0 },
              cacheEverything: true,
            },
          }),
    });
    reason = res.ok ? 'réponse invalide' : `réponse ${res.status}`;
    if (res.ok) {
      const data = await read(res);
      memory.set(name, { data, ok: true, until: Date.now() + ttlSeconds * 1000 });
      return { data, ok: true };
    }
  } catch {
    // Détail volontairement ignoré : le message d'erreur pourrait contenir l'adresse et sa clé.
  }
  console.error(
    JSON.stringify({ level: 'error', message: 'Source indisponible', source: name, reason }),
  );
  const data = known?.data ?? null;
  memory.set(name, { data, ok: false, until: Date.now() + PAUSE_MS });
  return { data, ok: false };
}

/**
 * Lecture d'une source publique. L'adresse n'est jamais journalisée, car celle de FRED contient
 * la clé : seuls la source et l'état le sont.
 */
export const loadJson = <T>(source: Source, parse: (raw: unknown) => T) =>
  load(source, 'application/json', async (res) => parse(await res.json()));

export const loadText = <T>(source: Source, parse: (raw: string) => T) =>
  load(source, 'application/rss+xml, application/xml, application/json, text/xml', async (res) =>
    parse(await res.text()),
  );
