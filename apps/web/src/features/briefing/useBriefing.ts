import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { briefingArchiveSchema } from '@sentinel/adapters/briefing';
import { archiveBriefing, dueBriefing, type Briefing, type BriefingKind } from '@sentinel/core';
import { collectBriefing } from './collect.ts';

const KEY = 'sentinel.briefings.v1';
const RETRY_MS = 60_000;

/** Briefings archivés, du plus récent au plus ancien. */
export function loadBriefings(): Briefing[] {
  try {
    const r = briefingArchiveSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}

/** Séances ayant déjà leur briefing automatique ; un briefing manuel n'en tient pas lieu. */
const sessionsDone = (archive: readonly Briefing[]) =>
  new Set(archive.filter((b) => b.kind !== 'manual').map((b) => b.id));

/** Un seul onglet à la fois : deux onglets ouverts ne produisent pas deux briefings. */
async function exclusive(signal: AbortSignal, run: () => Promise<void>): Promise<void> {
  if ('locks' in navigator) await navigator.locks.request(KEY, { signal }, run);
  else await run();
}

export interface BriefingState {
  archive: readonly Briefing[];
  running: boolean;
  /** Dernière tentative sans aucune donnée. */
  failed: boolean;
  generate: () => void;
}

/**
 * Briefing automatique de 9 h 30 à New York, produit par cette page si elle est ouverte, sinon
 * rattrapé à son ouverture pendant la séance.
 */
export function useBriefing(now: number): BriefingState {
  const [archive, setArchive] = useState<Briefing[]>(loadBriefings);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);

  const produce = useCallback(async (manual: boolean, signal: AbortSignal): Promise<boolean> => {
    let done = false;
    await exclusive(signal, async () => {
      // Relu sous verrou : un autre onglet a pu produire ce briefing entre-temps.
      const stored = loadBriefings();
      const due = dueBriefing(Date.now(), sessionsDone(stored));
      const kind: BriefingKind | null = manual ? 'manual' : (due?.kind ?? null);
      if (!kind) {
        setArchive(stored);
        done = true;
        return;
      }
      setRunning(true);
      try {
        const briefing = await collectBriefing(kind, stored, signal);
        if (!briefing) return;
        const next = archiveBriefing(stored, briefing);
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          // Stockage indisponible : le briefing reste affiché pour cette session.
        }
        setArchive(next);
        done = true;
      } finally {
        setRunning(false);
      }
    });
    setFailed(!done);
    return done;
  }, []);

  const done = useMemo(() => sessionsDone(archive), [archive]);
  const due = dueBriefing(now, done)?.session.date ?? null;
  useEffect(() => {
    if (!due) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = async () => {
      let ok = false;
      try {
        ok = await produce(false, controller.signal);
      } catch {
        // Interruption ou erreur imprévue : nouvel essai si la page est toujours là.
      }
      if (!ok && !controller.signal.aborted) timer = setTimeout(() => void attempt(), RETRY_MS);
    };
    timer = setTimeout(() => void attempt(), 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [due, produce]);

  // Un autre onglet vient d'archiver un briefing.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === KEY) setArchive(loadBriefings());
    };
    addEventListener('storage', sync);
    return () => removeEventListener('storage', sync);
  }, []);

  const manual = useRef<AbortController | null>(null);
  useEffect(() => () => manual.current?.abort(), []);
  const generate = useCallback(() => {
    manual.current?.abort();
    const controller = new AbortController();
    manual.current = controller;
    produce(true, controller.signal).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
  }, [produce]);

  return { archive, running, failed, generate };
}
