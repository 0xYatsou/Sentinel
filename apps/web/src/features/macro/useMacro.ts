import { useEffect, useMemo, useState } from 'react';
import { macroCalendarSchema, type MacroCalendar } from '@sentinel/adapters/macro';
import {
  mergeMacroEvents,
  scheduledMacroEvents,
  type MacroEvent,
  type MacroSource,
} from '@sentinel/core';

const REFRESH_MS = 30 * 60_000;
const RETRY_MS = 2 * 60_000;
const SCHEDULED = scheduledMacroEvents();

export interface MacroState {
  events: readonly MacroEvent[];
  loading: boolean;
  /** Sources en direct indisponibles : leurs événements peuvent manquer. */
  failed: readonly MacroSource[];
}

/** Calendrier macro : dates intégrées (BLS, FOMC) complétées par le service (BEA, Fed). */
export function useMacro(): MacroState {
  const [live, setLive] = useState<MacroCalendar | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      let next: MacroCalendar | null = null;
      try {
        const res = await fetch('/api/macro/calendar', { signal: controller.signal });
        if (res.ok) next = macroCalendarSchema.parse(await res.json());
      } catch {
        // Service injoignable ou réponse invalide : signalé comme source indisponible.
      }
      if (controller.signal.aborted) return;
      setLive((prev) => {
        if (!next) return { events: prev?.events ?? [], failed: ['BEA', 'Fed'] };
        // Une source en panne garde ses derniers événements connus, avec l'avertissement.
        const { failed } = next;
        const kept = prev?.events.filter((e) => failed.includes(e.source)) ?? [];
        return { events: [...next.events, ...kept], failed };
      });
      const delay = !next || next.failed.length > 0 ? RETRY_MS : REFRESH_MS;
      timer = setTimeout(() => void load(), delay);
    };
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  const events = useMemo(() => mergeMacroEvents(live?.events ?? [], SCHEDULED), [live]);
  return { events, loading: live === null, failed: live?.failed ?? [] };
}
