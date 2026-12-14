import { APP_NAME, APP_TAGLINE } from '@sentinel/core';
import { AlertBell } from '../alerts/AlertBell.tsx';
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
  onAlerts,
}: {
  tab: Tab;
  onTab: (t: Tab) => void;
  now: Date;
  feed: FeedState;
  feedSource: string;
  editing: boolean;
  onEditing: (v: boolean) => void;
  onAlerts: () => void;
}) {
  const fullscreen = useFullscreen();
  const online = useOnline();
  const service = useServiceHealth();
  const serviceTone = service === 'online' ? 'ok' : service === 'offline' ? 'down' : 'idle';

  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-1 px-3 sm:gap-x-3 sm:px-4 lg:gap-x-8">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <RadarMark size={28} className="size-6 text-mint sm:size-7" />
          <div className="leading-tight">
            <h1 className="wordmark text-[15px] md:text-base">{APP_NAME}</h1>
            <div className="hidden text-xs text-muted xl:block">{APP_TAGLINE}</div>
          </div>
        </div>

        <nav aria-label="Navigation principale" className="flex sm:gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`-mb-px min-h-14 border-b-2 px-1.5 text-sm font-medium transition-colors sm:px-2 md:px-3 ${
                tab === t.id
                  ? 'border-mint text-text'
                  : 'border-transparent text-muted hover:text-text'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-x-3 lg:gap-x-5 text-xs text-muted">
          {!online && (
            <span role="status" className="flex items-center gap-1.5 text-warn">
              <Dot tone="warn" /> Hors ligne
              <span className="hidden md:inline"> : données figées</span>
            </span>
          )}
          <span className="hidden items-center gap-1.5 lg:flex" title={`Flux ${feedSource}`}>
            <Dot tone={FEED_TONE[feed]} /> {feedSource} : {FEED_LABEL[feed]}
          </span>
          <span
            className={`items-center gap-1.5 ${service === 'offline' ? 'hidden text-warn md:flex' : 'hidden xl:flex'}`}
          >
            <Dot tone={serviceTone} /> {SERVICE_LABEL[service]}
          </span>
          {tab === 'terminal' && (
            <button
              type="button"
              aria-pressed={editing}
              onClick={() => onEditing(!editing)}
              className={`hidden min-h-9 rounded-lg px-2.5 text-sm transition-colors md:block ${
                editing ? 'bg-mint/15 text-mint' : 'hover:bg-raised hover:text-text'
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
              className="hidden min-h-9 rounded-lg px-2.5 text-sm transition-colors hover:bg-raised hover:text-text lg:block"
            >
              {fullscreen.active ? 'Quitter le plein écran' : 'Plein écran'}
            </button>
          )}
          <time
            dateTime={now.toISOString()}
            className="tabular hidden text-right text-sm text-text md:block"
            title={`Heure locale (${zone})`}
          >
            <span className="mr-2 hidden text-muted lg:inline">{dateFmt.format(now)}</span>
            {timeFmt.format(now)}
          </time>
          <AlertBell onOpen={onAlerts} />
        </div>
      </div>
    </header>
  );
}
