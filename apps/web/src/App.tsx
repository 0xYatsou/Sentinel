import { useState } from 'react';
import { AlertToast } from './features/alerts/AlertToast.tsx';
import { useAlertEngine } from './features/alerts/useAlertEngine.ts';
import { useBriefing } from './features/briefing/useBriefing.ts';
import { About } from './features/shell/About.tsx';
import { Header, type Tab } from './features/shell/Header.tsx';
import { Terminal } from './features/shell/Terminal.tsx';
import { revealTab, useDeskTab } from './features/shell/useDeskTab.ts';
import { useNow } from './features/shell/useNow.ts';
import { usePrefs } from './features/shell/usePrefs.ts';
import { useLayout } from './features/layout/useLayout.ts';
import { sourceFor } from './features/market/sources.ts';
import { useMarket } from './features/market/useMarket.ts';
import { useListedCoin } from './features/picker/useListedCoin.ts';

export function App() {
  const [tab, setTab] = useState<Tab>('terminal');
  const [editing, setEditing] = useState(false);
  const [prefs, setPrefs] = usePrefs();
  const layout = useLayout();
  const desk = useDeskTab();
  const now = useNow();
  // Ici et non dans le panneau : les règles sont contrôlées quelle que soit la page affichée.
  useAlertEngine();
  // De même, le briefing est produit même depuis la page « À propos » ou carte masquée.
  const briefing = useBriefing(now.getTime());
  const openAlerts = () => {
    setTab('terminal');
    layout.set('desk', { hidden: false });
    desk.choose('alerts');
    // Le temps que le panneau, peut-être masqué, soit affiché.
    setTimeout(() => revealTab('alerts'), 60);
  };
  const source = sourceFor(prefs.exchange, prefs.kind);
  const market = useMarket(source, prefs.coin, prefs.interval);

  // Même règle qu'au changement de plateforme : un actif absent revient à BTC.
  useListedCoin(prefs.exchange, prefs.kind, prefs.coin, () => setPrefs({ coin: 'BTC' }));

  return (
    <>
      <Header
        tab={tab}
        onTab={setTab}
        now={now}
        feed={market.feed}
        feedSource={source.label}
        editing={editing}
        onEditing={setEditing}
        onAlerts={openAlerts}
      />
      {tab === 'terminal' ? (
        <Terminal
          now={now.getTime()}
          market={market}
          exchange={prefs.exchange}
          onExchange={(exchange) => setPrefs({ exchange })}
          onKind={(kind) => setPrefs({ kind })}
          onMarket={setPrefs}
          onInterval={(interval) => setPrefs({ interval })}
          layout={layout}
          desk={desk}
          briefing={briefing}
          editing={editing}
          onEditing={setEditing}
        />
      ) : (
        <About />
      )}
      <AlertToast now={now.getTime()} onOpen={openAlerts} />
    </>
  );
}
