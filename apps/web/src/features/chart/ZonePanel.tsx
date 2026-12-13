import {
  KILLZONE_IDS,
  VENUES,
  VENUE_IDS,
  isClock,
  type Killzone,
  type KillzoneId,
} from '@sentinel/core';
import { CITY_RGB } from '../../ui/cityColors.ts';
import { KILLZONE_LABEL, type ZoneApi } from './useZones.ts';

const TIME =
  'min-h-9 rounded-md border border-line bg-bg px-2 text-xs text-text [color-scheme:dark] disabled:opacity-40';

const Swatch = ({ rgb }: { rgb: string }) => (
  <span
    aria-hidden="true"
    className="inline-block size-2.5 rounded-sm"
    style={{ backgroundColor: `rgb(${rgb})` }}
  />
);

/** Réglage des Killzones et des places dont on trace le haut et le bas. */
export function ZonePanel({ api }: { api: ZoneApi }) {
  const { settings, update, reset } = api;
  const { zones, venues } = settings;
  const setZone = (id: KillzoneId, patch: Partial<Killzone>) =>
    update({ zones: { ...zones, [id]: { ...zones[id], ...patch } } });

  return (
    <div
      id="zone-settings"
      className="mb-2 grid gap-x-8 gap-y-4 rounded-lg border border-line p-3 text-xs lg:grid-cols-[auto_1fr]"
    >
      <fieldset className="min-w-0">
        <legend className="text-muted">Killzones, heure de New York</legend>
        <ul className="mt-2 space-y-1.5">
          {KILLZONE_IDS.map((id) => {
            const z = zones[id];
            const name = KILLZONE_LABEL[id];
            return (
              <li key={id} className="flex flex-wrap items-center gap-2">
                <label className="flex min-h-9 w-full items-center gap-2 sm:w-36">
                  <input
                    type="checkbox"
                    checked={z.on}
                    onChange={(e) => setZone(id, { on: e.target.checked })}
                    className="size-4 accent-mint"
                  />
                  <Swatch rgb={CITY_RGB[id]} />
                  {name}
                </label>
                {(['start', 'end'] as const).map((edge) => (
                  <input
                    key={edge}
                    type="time"
                    aria-label={`${edge === 'start' ? 'Début' : 'Fin'} de ${name}`}
                    value={z[edge]}
                    disabled={!z.on}
                    onChange={(e) => {
                      // Un champ vidé ne remplace pas l'heure enregistrée.
                      if (isClock(e.target.value)) setZone(id, { [edge]: e.target.value });
                    }}
                    className={TIME}
                  />
                ))}
                {z.on && z.start === z.end && (
                  <span className="text-warn">Durée nulle : zone masquée</span>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="text-muted">Hauts et bas par session</legend>
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
          {VENUE_IDS.map((id) => (
            <li key={id}>
              <label className="flex min-h-9 items-center gap-2">
                <input
                  type="checkbox"
                  checked={venues[id]}
                  onChange={(e) => update({ venues: { ...venues, [id]: e.target.checked } })}
                  className="size-4 accent-mint"
                />
                <Swatch rgb={CITY_RGB[id]} />
                {VENUES[id].city}
              </label>
            </li>
          ))}
        </ul>
        <p className="mt-2 max-w-prose leading-relaxed text-muted">
          Les Killzones sont des plages d’usage chez les traders, sans définition officielle ;
          aucune n’est tracée le week-end. Les hauts et bas portent sur la dernière plage
          conventionnelle de chaque place (voir la carte Sessions), en cours ou terminée.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-2 min-h-9 rounded-md border border-line px-2.5 font-medium text-muted transition-colors hover:text-text"
        >
          Rétablir les réglages d’origine
        </button>
      </fieldset>
    </div>
  );
}
