import { useState } from 'react';
import { About } from './features/shell/About.tsx';
import { Header, type Tab } from './features/shell/Header.tsx';
import { Terminal } from './features/shell/Terminal.tsx';
import { useNow } from './features/shell/useNow.ts';
import { usePrefs } from './features/shell/usePrefs.ts';
import { useLayout } from './features/layout/useLayout.ts';
import { hasCoin, sourceFor } from './features/market/sources.ts';
import { useMarket } from './features/market/useMarket.ts';

export function App() {
  const [tab, setTab] = useState<Tab>('terminal');
  const [editing, setEditing] = useState(false);
  const [prefs, setPrefs] = usePrefs();
  const layout = useLayout();
  const now = useNow();
  const source = sourceFor(prefs.exchange, prefs.kind);
  const market = useMarket(source, prefs.coin, prefs.interval);

  const openPerp = (coin: string) => setPrefs({ coin, exchange: 'hyperliquid', kind: 'perp' });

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
      />
      {tab === 'terminal' ? (
        <Terminal
          now={now.getTime()}
          market={market}
          exchange={prefs.exchange}
          onExchange={(exchange) => setPrefs({ exchange })}
          onKind={(kind) => setPrefs({ kind })}
          onCoin={(coin) => (hasCoin(source, coin) ? setPrefs({ coin }) : openPerp(coin))}
          onMarket={openPerp}
          onInterval={(interval) => setPrefs({ interval })}
          layout={layout}
          editing={editing}
          onEditing={setEditing}
        />
      ) : (
        <About />
      )}
    </>
  );
}
