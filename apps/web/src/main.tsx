import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { fontReady } from './ui/font.ts';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');

void fontReady().then(() =>
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
