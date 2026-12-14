import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { InPanel } from '../../ui/inPanel.ts';

const DESK_TABS = ['liquidations', 'etf', 'news', 'calendar', 'briefing'] as const;
type DeskTab = (typeof DESK_TABS)[number];

const LABEL: Record<DeskTab, string> = {
  liquidations: 'Liquidations',
  etf: 'ETF',
  news: 'Actualités',
  calendar: 'Calendrier',
  briefing: 'Briefing',
};
const KEY = 'sentinel.desk.v1';

function load(): DeskTab {
  try {
    const raw = localStorage.getItem(KEY);
    return DESK_TABS.find((t) => t === raw) ?? 'liquidations';
  } catch {
    return 'liquidations';
  }
}

/** Panneau à onglets : liquidations, flux des ETF, actualités, calendrier et briefing partagent la même place. */
export function Desk({ panels }: { panels: Record<DeskTab, () => ReactNode> }) {
  const [tab, setTab] = useState<DeskTab>(load);
  // Un onglet déjà ouvert reste monté : recherche, filtre et traduction sont conservés.
  const [opened, setOpened] = useState<readonly DeskTab[]>([tab]);
  const choose = (t: DeskTab) => {
    setTab(t);
    setOpened((o) => (o.includes(t) ? o : [...o, t]));
    try {
      localStorage.setItem(KEY, t);
    } catch {
      // Stockage indisponible : le choix vaut pour la session.
    }
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = DESK_TABS.indexOf(tab);
    const last = DESK_TABS.length - 1;
    const to =
      e.key === 'ArrowRight'
        ? (i + 1) % DESK_TABS.length
        : e.key === 'ArrowLeft'
          ? (i + last) % DESK_TABS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    const next = to === null ? undefined : DESK_TABS[to];
    if (!next) return;
    e.preventDefault();
    choose(next);
    document.getElementById(`desk-tab-${next}`)?.focus();
  };

  return (
    <div className="rounded-card border border-line bg-panel">
      <div
        role="tablist"
        aria-label="Liquidations, flux des ETF, actualités, calendrier et briefing"
        onKeyDown={onKey}
        className="flex overflow-x-auto [scrollbar-width:none] border-b border-line px-1 sm:px-2"
      >
        {DESK_TABS.map((t) => (
          <button
            key={t}
            id={`desk-tab-${t}`}
            type="button"
            role="tab"
            aria-selected={t === tab}
            aria-controls={`desk-panel-${t}`}
            tabIndex={t === tab ? 0 : -1}
            onClick={() => choose(t)}
            className={`min-h-12 flex-1 border-b-2 px-1.5 text-sm font-medium whitespace-nowrap transition-colors -outline-offset-2 sm:flex-none sm:px-4 ${
              t === tab ? 'border-mint text-text' : 'border-transparent text-muted hover:text-text'
            }`}
          >
            {/* Cinq onglets sur un téléphone : libellé raccourci. */}
            {t === 'etf' && <span className="max-sm:hidden">Flux </span>}
            {LABEL[t]}
          </button>
        ))}
      </div>
      <InPanel value={true}>
        {DESK_TABS.map((t) => (
          <div
            key={t}
            id={`desk-panel-${t}`}
            role="tabpanel"
            aria-labelledby={`desk-tab-${t}`}
            hidden={t !== tab}
            className="p-4"
          >
            {opened.includes(t) && panels[t]()}
          </div>
        ))}
      </InPanel>
    </div>
  );
}
