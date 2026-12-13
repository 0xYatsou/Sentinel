import { useEffect, useState } from 'react';

export interface Polled<T> {
  data: T | null;
  /** Dernière tentative en échec : `data` peut alors être ancienne. */
  error: boolean;
}

const RETRY_MS = 5 * 60_000;

/** Interroge régulièrement une route du service et garde la dernière réponse valide. */
export function usePolled<T>(
  url: string,
  parse: (raw: unknown) => T,
  everyMs: number,
  complete: (data: T) => boolean,
): Polled<T> {
  const [state, setState] = useState<Polled<T>>({ data: null, error: false });
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      let data: T | null = null;
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (res.ok) data = parse(await res.json());
      } catch {
        // Service injoignable ou réponse invalide : signalé par `error`.
      }
      if (controller.signal.aborted) return;
      const next = data;
      setState((prev) => (next ? { data: next, error: false } : { data: prev.data, error: true }));
      timer = setTimeout(
        () => void load(),
        next && complete(next) ? everyMs : Math.min(everyMs, RETRY_MS),
      );
    };
    // Différé d'un tour : un montage aussitôt annulé (mode strict de React) n'envoie rien.
    timer = setTimeout(() => void load(), 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, parse, everyMs, complete]);
  return state;
}
