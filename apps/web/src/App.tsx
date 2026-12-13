import { useState } from 'react';
import type { Interval } from '@sentinel/core';
import { About } from './features/shell/About.tsx';
import { Header, type Tab } from './features/shell/Header.tsx';
import { Terminal } from './features/shell/Terminal.tsx';
import { useNow } from './features/shell/useNow.ts';
import { useHyperliquidMarket } from './features/market/useHyperliquidMarket.ts';

export function App() {
  const [tab, setTab] = useState<Tab>('terminal');
  const [coin, setCoin] = useState('BTC');
  const [interval, setInterval] = useState<Interval>('1h');
  const now = useNow();
  const market = useHyperliquidMarket(coin, interval);

  return (
    <>
      <Header tab={tab} onTab={setTab} now={now} feed={market.feed} />
      {tab === 'terminal' ? (
        <Terminal now={now.getTime()} market={market} onCoin={setCoin} onInterval={setInterval} />
      ) : (
        <About />
      )}
    </>
  );
}
