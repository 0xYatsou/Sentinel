import { APP_FULL_NAME, APP_TAGLINE } from '@sentinel/core';
import { RadarMark } from '../../ui/RadarMark.tsx';
import { Card } from '../../ui/Card.tsx';

export function About() {
  return (
    <main className="mx-auto max-w-2xl p-4">
      <Card title="À propos">
        <div className="flex items-center gap-3">
          <RadarMark size={40} className="text-mint" />
          <div>
            <div className="wordmark text-lg">SENTINEL</div>
            <div className="text-sm text-muted">{APP_TAGLINE}</div>
          </div>
        </div>
        <ul className="mt-4 space-y-1.5 text-sm text-muted">
          <li>{APP_FULL_NAME} : application personnelle de surveillance des marchés.</li>
          <li>Données publiques uniquement. Aucun ordre, aucun wallet, aucune clé de trading.</li>
          <li>
            Graphiques :{' '}
            <a
              className="text-mint underline"
              href="https://www.tradingview.com/lightweight-charts/"
              target="_blank"
              rel="noreferrer noopener"
            >
              TradingView Lightweight Charts™
            </a>{' '}
            (licence Apache 2.0).
          </li>
          <li>
            Police :{' '}
            <a
              className="text-mint underline"
              href="https://github.com/Omnibus-Type/Archivo"
              target="_blank"
              rel="noreferrer noopener"
            >
              Archivo
            </a>{' '}
            (licence SIL Open Font 1.1).
          </li>
          <li>Ceci n'est pas un conseil en investissement.</li>
        </ul>
      </Card>
    </main>
  );
}
