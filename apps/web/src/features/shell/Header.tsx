import { APP_NAME, APP_TAGLINE } from '@sentinel/core';
import { RadarMark } from '../../ui/RadarMark.tsx';
import { FEED_LABEL, FEED_TONE } from '../market/feedLabel.ts';
import type { FeedState } from '../market/useMarket.ts';
import { useFullscreen } from './useFullscreen.ts';
import { useOnline } from './useOnline.ts';
import { useServiceHealth, type ServiceState } from './useServiceHealth.ts';

export type Tab = 'terminal' | 'about';

const TABS: { id: Tab; label: string }[] = [
  { id: 'terminal', label: 'Terminal' },
  { id: 'about', label: 'À propos' },
];

const timeFmt = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const dateFmt = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

const SERVICE_LABEL: Record<ServiceState, string> = {
  checking: 'Service local : vérification',
  online: 'Service local : connecté',
  offline: 'Service local : injoignable',
};

function Dot({ tone }: { tone: 'ok' | 'warn' | 'down' | 'idle' }) {
  const color = {
    ok: 'bg-mint',
    warn: 'bg-warn',
    down: 'bg-down',
    idle: 'bg-muted',
  }[tone];
  return <span aria-hidden="true" className={`inline-block size-1.5 rounded-full ${color}`} />;
}

export function Header({
  tab,
  onTab,
  now,
  feed,
  feedSource,
  editing,
  onEditing,
}: {
  tab: Tab;
  onTab: (t: Tab) => void;
  now: Date;
  feed: FeedState;
  feedSource: string;
  editing: boolean;
  onEditing: (v: boolean) => void;
}) {
  const fullscreen = useFullscreen();
  const online = useOnline();
  const service = useServiceHealth();
  const serviceTone = service === 'online' ? 'ok' : service === 'offline' ? 'down' : 'idle';

  return (
    <header className="border-b border-line bg-bg/80 backdrop-blur">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <RadarMark size={28} className="text-mint" />
          <div className="leading-tight">
            <div className="text-base font-semibold tracking-[0.18em]">{APP_NAME}</div>
            <div className="hidden text-[11px] text-muted md:block">{APP_TAGLINE}</div>
          </div>
        </div>

        <nav aria-label="Navigation principale" className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`min-h-11 border-b-2 px-3 text-sm transition-colors ${
                tab === t.id
                  ? 'border-mint text-text'
                  : 'border-transparent text-muted hover:text-text'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
          {!online && (
            <span role="status" className="flex items-center gap-1.5 text-warn">
              <Dot tone="warn" /> Hors ligne : données figées
            </span>
          )}
          <span className="flex items-center gap-1.5" title={`Flux ${feedSource}`}>
            <Dot tone={FEED_TONE[feed]} /> {feedSource} : {FEED_LABEL[feed]}
          </span>
          <span className="flex items-center gap-1.5">
            <Dot tone={serviceTone} /> {SERVICE_LABEL[service]}
          </span>
          {tab === 'terminal' && (
            <button
              type="button"
              aria-pressed={editing}
              onClick={() => onEditing(!editing)}
              className={`min-h-9 rounded-md border px-2.5 ${
                editing ? 'border-mint text-mint' : 'border-line hover:text-text'
              }`}
            >
              {editing ? 'Terminer' : 'Disposition'}
            </button>
          )}
          {fullscreen.supported && (
            <button
              type="button"
              onClick={fullscreen.toggle}
              aria-pressed={fullscreen.active}
              className="hidden min-h-9 rounded-md border border-line px-2.5 hover:text-text md:block"
            >
              {fullscreen.active ? 'Quitter le plein écran' : 'Plein écran'}
            </button>
          )}
          <time
            dateTime={now.toISOString()}
            className="tabular text-right text-sm text-text"
            title={`Heure locale (${zone})`}
          >
            <span className="mr-2 text-muted">{dateFmt.format(now)}</span>
            {timeFmt.format(now)}
          </time>
        </div>
      </div>
    </header>
  );
}
