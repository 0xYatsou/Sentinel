import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_KILLZONES,
  SESSION_RANGE_BARS,
  VENUES,
  VENUE_IDS,
  killzoneSpans,
  sanitizeKillzones,
  sessionRanges,
  type KillzoneId,
  type Killzones,
  type SessionRange,
  type VenueId,
} from '@sentinel/core';
import type { MarketSource } from '@sentinel/adapters';
import type { Band } from './BandsPrimitive.ts';
import type { LevelLine } from './useLevels.ts';

export const KILLZONE_LABEL: Record<KillzoneId, string> = {
  asia: 'Asie',
  london: 'Londres',
  newYork: 'New York',
  londonClose: 'Clôture Londres',
};
/** Une place garde la même couleur pour sa Killzone et son haut/bas. */
export const ZONE_RGB: Record<KillzoneId | VenueId, string> = {
  sydney: '192, 132, 252',
  tokyo: '244, 114, 182',
  asia: '244, 114, 182',
  london: '96, 165, 250',
  newYork: '80, 210, 193',
  londonClose: '245, 165, 36',
};

export interface ZoneSettings {
  killzones: boolean;
  sessions: boolean;
  zones: Killzones;
  venues: Record<VenueId, boolean>;
}

const KEY = 'sentinel.zones.v1';
const DEFAULTS: ZoneSettings = {
  killzones: false,
  sessions: false,
  zones: DEFAULT_KILLZONES,
  venues: { sydney: true, tokyo: true, london: true, newYork: true },
};

function load(): ZoneSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ZoneSettings> | null;
    if (!raw || typeof raw !== 'object') return DEFAULTS;
    const on = (id: VenueId) => raw.venues?.[id] !== false;
    return {
      killzones: raw.killzones === true,
      sessions: raw.sessions === true,
      zones: sanitizeKillzones(raw.zones),
      venues: {
        sydney: on('sydney'),
        tokyo: on('tokyo'),
        london: on('london'),
        newYork: on('newYork'),
      },
    };
  } catch {
    return DEFAULTS;
  }
}

/** Réglages des zones horaires, mémorisés dans le navigateur. */
export function useZoneSettings() {
  const [settings, setSettings] = useState<ZoneSettings>(load);
  const update = (patch: Partial<ZoneSettings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Stockage indisponible : le réglage vaut pour la session.
      }
      return next;
    });
  const reset = () => update({ zones: DEFAULTS.zones, venues: DEFAULTS.venues });
  return { settings, update, reset };
}
export type ZoneApi = ReturnType<typeof useZoneSettings>;

const DAY = 86_400_000;

/** Bandes des Killzones sur la période affichée et la journée à venir. */
export function useKillzoneBands(
  zones: Killzones,
  from: number | undefined,
  to: number | undefined,
  enabled: boolean,
): readonly Band[] {
  // Au jour près : inutile de refaire les conversions de fuseau à chaque nouvelle bougie.
  const first = from === undefined ? null : Math.floor(from / DAY) * DAY;
  const last = to === undefined ? null : (Math.floor(to / DAY) + 2) * DAY;
  return useMemo(() => {
    if (!enabled || first === null || last === null) return [];
    return killzoneSpans(zones, { start: first, end: last }).map((s) => ({
      start: s.start,
      end: s.end,
      label: KILLZONE_LABEL[s.id],
      rgb: ZONE_RGB[s.id],
    }));
  }, [zones, first, last, enabled]);
}

const REFRESH_MS = 60_000;
const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });

function toLines(ranges: readonly SessionRange[]): LevelLine[] {
  const today = new Date().toDateString();
  return ranges.flatMap((r) => {
    const { city } = VENUES[r.venue];
    const old = new Date(r.end - 1).toDateString() !== today;
    const suffix = r.active ? ' en cours' : old ? ` ${weekday.format(r.start)}` : '';
    const color = `rgb(${ZONE_RGB[r.venue]})`;
    return [
      { price: r.high, color, title: `Haut ${city}${suffix}` },
      { price: r.low, color, title: `Bas ${city}${suffix}` },
    ];
  });
}

/** Hauts et bas des dernières plages conventionnelles, recalculés chaque minute. */
export function useSessionLines(
  source: MarketSource,
  coin: string,
  venues: Record<VenueId, boolean>,
  enabled: boolean,
): { lines: readonly LevelLine[]; missing: readonly string[]; failed: boolean } {
  const key = `${source.exchange}:${source.kind}:${coin}`;
  /** `ranges` nul : la source n'a pas répondu. */
  const [state, setState] = useState<{ key: string; ranges: SessionRange[] | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const run = () =>
      source
        .fetchCandles(coin, '15m', SESSION_RANGE_BARS, { signal: controller.signal })
        .then((candles) => setState({ key, ranges: sessionRanges(candles, Date.now()) }))
        .catch(() => {
          // Un haut en cours de plage ne doit pas rester affiché s'il n'est plus suivi.
          if (!controller.signal.aborted) setState({ key, ranges: null });
        });
    void run();
    const id = setInterval(() => void run(), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [source, coin, enabled, key]);

  return useMemo(() => {
    if (!enabled || state?.key !== key) return { lines: [], missing: [], failed: false };
    const { ranges } = state;
    if (!ranges) return { lines: [], missing: [], failed: true };
    const absent = VENUE_IDS.filter((id) => venues[id] && !ranges.some((r) => r.venue === id));
    return {
      lines: toLines(ranges.filter((r) => venues[r.venue])),
      missing: absent.map((id) => VENUES[id].city),
      failed: false,
    };
  }, [state, key, venues, enabled]);
}
