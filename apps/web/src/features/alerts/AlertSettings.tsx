import { useState } from 'react';
import {
  ALERT_PRIORITIES,
  ALERT_SOUNDS,
  PRIORITY_LABEL,
  type AlertPriority,
  type AlertSettings as Settings,
  type AlertSound,
} from '@sentinel/core';
import { MenuToggle } from '../../ui/Menu.tsx';
import { Select } from '../../ui/Select.tsx';
import { notificationState, notify, playSound, unlockAudio } from './deliver.ts';
import { usePersisted } from './persisted.ts';
import { settingsStore } from './store.ts';

const SOUND_LABEL: Record<AlertSound, string> = {
  none: 'Aucun son',
  soft: 'Note douce',
  double: 'Deux notes',
  alarm: 'Alarme',
};
const VOLUMES = ['0.25', '0.5', '1'] as const;
const VOLUME_LABEL = { '0.25': 'Volume faible', '0.5': 'Volume moyen', '1': 'Volume fort' };

const patch = (p: Partial<Settings>) => settingsStore.update((s) => ({ ...s, ...p }));

async function enableSound() {
  patch({ soundOn: true });
  if (await unlockAudio()) await playSound('soft', settingsStore.get().volume);
}

/** Autorisation demandée ici seulement, sur un clic. */
async function enableSystem() {
  if ((await Notification.requestPermission()) === 'granted') patch({ systemOn: true });
}

/** Deux interrupteurs, coupés au départ : rien ne sonne ni ne notifie sans un geste volontaire. */
export function Channels() {
  const s = usePersisted(settingsStore);
  // Relu à chaque affichage : l'autorisation peut changer dans les réglages du navigateur.
  const permission = notificationState();
  const systemOn = s.systemOn && permission === 'granted';
  return (
    <>
      <button
        type="button"
        onClick={() => (s.soundOn ? patch({ soundOn: false }) : void enableSound())}
        className={`btn ${s.soundOn ? 'text-mint' : ''}`}
      >
        {s.soundOn ? 'Couper le son' : 'Activer le son'}
      </button>
      {permission !== 'unsupported' && permission !== 'denied' && (
        <button
          type="button"
          onClick={() => (systemOn ? patch({ systemOn: false }) : void enableSystem())}
          className={`btn ${systemOn ? 'text-mint' : ''}`}
        >
          {systemOn ? 'Couper les notifications' : 'Activer les notifications'}
        </button>
      )}
    </>
  );
}

export function AlertSettings() {
  const s = usePersisted(settingsStore);
  const permission = notificationState();
  const [tested, setTested] = useState<string | null>(null);

  const setChannel = (p: AlertPriority, c: Partial<Settings['channels'][AlertPriority]>) =>
    patch({ channels: { ...s.channels, [p]: { ...s.channels[p], ...c } } });
  const setQuiet = (q: Partial<Settings['quiet']>) => patch({ quiet: { ...s.quiet, ...q } });

  const testSound = async (p: AlertPriority) => {
    const { sound } = s.channels[p];
    if (sound === 'none') return 'aucun son prévu';
    if (!s.soundOn) return 'son désactivé';
    return (await playSound(sound, s.volume)) ? 'son joué' : 'son bloqué par le navigateur';
  };
  const testSystem = async (p: AlertPriority) => {
    if (!s.channels[p].system) return 'aucune notification prévue';
    if (!s.systemOn || permission !== 'granted') return 'notifications désactivées';
    const sent = await notify(
      'SENTINEL · Test des alertes',
      `Priorité ${PRIORITY_LABEL[p].toLowerCase()}. Ceci est un test : aucune règle n’a été déclenchée.`,
      `test:${crypto.randomUUID()}`,
    );
    return sent ? 'notification envoyée' : 'notification en échec';
  };
  const test = async (p: AlertPriority) => {
    const results = await Promise.all([testSound(p), testSystem(p)]);
    setTested(`Test ${PRIORITY_LABEL[p].toLowerCase()} : ${results.join(', ')}.`);
  };

  return (
    <div className="mb-6 grid gap-x-10 gap-y-6 rounded-lg border border-line p-4 lg:grid-cols-2">
      <section aria-label="Son et notification par priorité">
        <h3 className="mb-2 text-sm font-semibold">Par priorité</h3>
        <ul className="space-y-2">
          {ALERT_PRIORITIES.map((p) => (
            <li key={p} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm sm:w-28">{PRIORITY_LABEL[p]}</span>
              <button
                type="button"
                onClick={() => void test(p)}
                className="btn ml-auto sm:order-last"
              >
                Tester<span className="sr-only"> la priorité {PRIORITY_LABEL[p]}</span>
              </button>
              <span aria-hidden="true" className="basis-full sm:hidden" />
              <Select
                label={`Son, priorité ${PRIORITY_LABEL[p]}`}
                options={ALERT_SOUNDS}
                value={s.channels[p].sound}
                onChange={(sound) => setChannel(p, { sound })}
                format={(v) => SOUND_LABEL[v]}
              />
              <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  checked={s.channels[p].system}
                  onChange={(e) => setChannel(p, { system: e.target.checked })}
                  className="size-4 accent-mint"
                />
                Notification
                <span className="sr-only"> pour la priorité {PRIORITY_LABEL[p]}</span>
              </label>
            </li>
          ))}
        </ul>
        <p role="status" className="mt-2 min-h-5 text-xs text-muted">
          {tested}
        </p>
        {permission === 'denied' && (
          <p className="text-xs text-warn">
            Notifications bloquées pour ce site : à autoriser dans les réglages du navigateur.
          </p>
        )}
        {permission === 'unsupported' && (
          <p className="text-xs text-muted">
            Ce navigateur ne propose pas les notifications. Sur iPhone, il faut d’abord installer
            SENTINEL sur l’écran d’accueil.
          </p>
        )}
      </section>
      <section aria-label="Volume et plage silencieuse">
        <h3 className="mb-2 text-sm font-semibold">Volume et plage silencieuse</h3>
        <Select
          label="Volume"
          options={VOLUMES}
          value={VOLUMES.find((v) => Number(v) === s.volume) ?? '0.5'}
          onChange={(v) => patch({ volume: Number(v) })}
          format={(v) => VOLUME_LABEL[v]}
        />
        <div className="mt-2 -ml-2.5">
          <MenuToggle checked={s.quiet.on} onChange={() => setQuiet({ on: !s.quiet.on })}>
            Plage silencieuse
          </MenuToggle>
        </div>
        {s.quiet.on && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {(['from', 'to'] as const).map((k) => (
                <label key={k} className="flex items-center gap-2">
                  {k === 'from' ? 'De' : 'à'}
                  <input
                    type="time"
                    value={s.quiet[k]}
                    onChange={(e) => {
                      if (e.target.value) setQuiet({ [k]: e.target.value });
                    }}
                    className="tabular min-h-9 rounded-lg bg-bg px-3 scheme-dark pointer-coarse:min-h-11"
                  />
                </label>
              ))}
              <span className="text-muted">heure locale</span>
            </div>
            <div className="-ml-2.5">
              <MenuToggle
                checked={s.quiet.allowCritical}
                onChange={() => setQuiet({ allowCritical: !s.quiet.allowCritical })}
              >
                Laisser passer les alertes critiques
              </MenuToggle>
            </div>
          </>
        )}
        <p className="mt-1 text-xs text-muted">
          Pendant une pause ou la plage silencieuse, les alertes vont dans l’historique, sans son ni
          notification.
        </p>
      </section>
    </div>
  );
}
