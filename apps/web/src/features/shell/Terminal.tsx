import { Card, Pending } from '../../ui/Card.tsx';

/**
 * Disposition 1440 × 900 du cahier des charges : sessions et prochain événement empilés
 * à gauche, graphique large à droite. Aucune donnée n'est affichée tant qu'une source
 * réelle n'est pas branchée.
 */
export function Terminal() {
  return (
    <main className="mx-auto grid max-w-[1920px] gap-3 p-3 md:p-4 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <div className="grid content-start gap-3">
        <Card title="Sessions">
          <Pending>
            Sydney, Tokyo, Londres et New York avec compte à rebours NYSE : branchement prévu à
            l'étape 2, sur le calendrier officiel du NYSE.
          </Pending>
        </Card>
        <Card title="Prochain événement">
          <Pending>
            Calendrier macro officiel (CPI, NFP, FOMC…) : branchement prévu à l'étape 5.
          </Pending>
        </Card>
      </div>
      <Card title="BTC · Perpétuel · Hyperliquid" className="min-h-[420px]">
        <Pending>
          Graphique réel avec volume et EMA 9/26, funding et Open Interest : branchement prévu à
          l'étape 2. Aucune donnée n'est simulée en attendant.
        </Pending>
      </Card>
    </main>
  );
}
