import { useState } from 'react';
import { About } from './features/shell/About.tsx';
import { Header, type Tab } from './features/shell/Header.tsx';
import { Terminal } from './features/shell/Terminal.tsx';

export function App() {
  const [tab, setTab] = useState<Tab>('terminal');
  return (
    <>
      <Header tab={tab} onTab={setTab} />
      {tab === 'terminal' ? <Terminal /> : <About />}
    </>
  );
}
