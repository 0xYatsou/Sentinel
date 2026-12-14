import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { InPanel, PanelShown } from '../../ui/inPanel.ts';
import { DESK_TABS, tabId, type DeskState, type DeskTab } from './useDeskTab.ts';

const LABEL: Record<DeskTab, string> = {
  liquidations: 'Liquidations',
  etf: 'Flux ETF',
  funding: 'Funding',
  openInterest: 'Open Interest',
  longshort: 'Ratio long/short',
  news: 'Actualités',
  calendar: 'Calendrier',
  briefing: 'Briefing',
  alerts: 'Alertes',
};

/** Panneau à onglets : liquidations, ETF, dérivés, actualités, calendrier, briefing et alertes. */
export function Desk({
  state: { tab, opened, choose },
  panels,
}: {
  state: DeskState;
  panels: Record<DeskTab, () => ReactNode>;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Sur téléphone, la rangée défile : l'onglet choisi est ramené au centre, sans bouger la page.
  useEffect(() => {
    const row = list.current;
    const el = document.getElementById(tabId(tab));
    if (!row || !el) return;
    row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
  }, [tab]);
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
    document.getElementById(tabId(next))?.focus();
  };

  return (
    <div className="panel h-full">
      <div
        ref={list}
        role="tablist"
        aria-label="Liquidations, ETF, dérivés, actualités, calendrier, briefing et alertes"
        onKeyDown={onKey}
        className="flex overflow-x-auto [scrollbar-width:none] border-b border-line px-1"
      >
        {DESK_TABS.map((t) => (
          <button
            key={t}
            id={tabId(t)}
            type="button"
            role="tab"
            aria-selected={t === tab}
            aria-controls={`desk-panel-${t}`}
            tabIndex={t === tab ? 0 : -1}
            onClick={() => choose(t)}
            className={`min-h-12 shrink-0 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors -outline-offset-2 sm:px-4 ${
              t === tab ? 'border-mint text-text' : 'border-transparent text-muted hover:text-text'
            }`}
          >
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
            aria-labelledby={tabId(t)}
            hidden={t !== tab}
            className="p-4 md:p-5"
          >
            {opened.includes(t) && <PanelShown value={t === tab}>{panels[t]()}</PanelShown>}
          </div>
        ))}
      </InPanel>
    </div>
  );
}
