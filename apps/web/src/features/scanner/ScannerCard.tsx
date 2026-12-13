import { alignment, type TrendCell } from '@sentinel/core';
import { hyperliquidSource } from '@sentinel/adapters';
import { Card } from '../../ui/Card.tsx';
import { formatDateTime, formatTime } from '../market/format.ts';
import { SCAN_INTERVALS, useScanner, type ScanKey } from './useScanner.ts';

function Cell({ cell, error }: { cell: TrendCell | undefined; error: string | undefined }) {
  if (error)
    return (
      <span className="text-warn" title={error}>
        indisponible
      </span>
    );
  if (!cell) return <span className="text-muted">…</span>;
  if (!cell.state)
    return (
      <span className="text-muted" title="Historique insuffisant pour l'EMA 26">
        —
      </span>
    );
  const up = cell.state === 'bullish';
  const color = up ? 'text-mint' : cell.state === 'bearish' ? 'text-down' : 'text-muted';
  const arrow = up ? '▲' : cell.state === 'bearish' ? '▼' : '=';
  const cross = cell.lastCross;
  const fresh = cross && cross.barsAgo <= 2;
  return (
    <span
      className={`inline-flex items-baseline gap-1.5 ${color}`}
      title={
        cross
          ? `Dernier croisement ${cross.direction === 'bullish' ? 'haussier' : 'baissier'} confirmé à la clôture du ${formatDateTime(cross.time + 1)}`
          : 'Aucun croisement dans l’historique chargé'
      }
    >
      <span aria-hidden="true">{arrow}</span>
      <span className="sr-only">{up ? 'EMA 9 au-dessus' : 'EMA 9 en dessous'}</span>
      <span
        className={`tabular text-xs ${fresh ? 'rounded bg-mint/15 px-1 text-text' : 'text-muted'}`}
      >
        {cross ? (cross.barsAgo === 0 ? 'à l’instant' : `il y a ${cross.barsAgo}`) : '> 140'}
      </span>
    </span>
  );
}

/**
 * Scanner EMA 9/26 : sens actuel et ancienneté du dernier croisement, par actif et unité de temps.
 * Toujours sur Hyperliquid, indépendamment de la source du graphique (choix de l'utilisateur).
 */
export function ScannerCard() {
  const source = hyperliquidSource;
  const scan = useScanner(source);
  return (
    <Card
      title={`Scanner EMA 9/26 ${source.label}`}
      aside={
        <span className="text-xs text-muted">
          EMA 9/26, {source.label}.{' '}
          {scan.running
            ? 'Analyse…'
            : scan.lastRun
              ? `Mis à jour à ${formatTime(scan.lastRun)}`
              : ''}
        </span>
      }
      note={
        <p>
          ▲ EMA 9 au-dessus de l'EMA 26, ▼ en dessous, à la dernière clôture confirmée. « Il y a N »
          : ancienneté du dernier croisement en bougies de l'unité ; surligné si 2 bougies ou moins.
          Même moteur que le graphique. Source : {source.label}, rafraîchi toutes les 5 minutes.
        </p>
      }
    >
      <div
        className="relative overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Tableau du scanner, défilement horizontal"
      >
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1.5 font-normal">Actif</th>
              {SCAN_INTERVALS.map((i) => (
                <th key={i} className="py-1.5 text-right font-normal">
                  {i}
                </th>
              ))}
              <th className="py-1.5 text-right font-normal">Alignement</th>
            </tr>
          </thead>
          <tbody>
            {source.coins.map((coin) => {
              const cells = SCAN_INTERVALS.map((i) => scan.cells[`${coin}:${i}` as ScanKey]);
              const al = alignment(cells);
              return (
                <tr key={coin} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-medium">
                    {coin}
                  </th>
                  {SCAN_INTERVALS.map((i) => {
                    const key = `${coin}:${i}` as ScanKey;
                    return (
                      <td key={i} className="py-2 text-right">
                        <Cell cell={scan.cells[key]} error={scan.errors[key]} />
                      </td>
                    );
                  })}
                  <td
                    className={`py-2 text-right text-xs ${al === 'bullish' ? 'text-mint' : al === 'bearish' ? 'text-down' : 'text-muted'}`}
                  >
                    {al === 'bullish'
                      ? 'Haussier 5m → 1d'
                      : al === 'bearish'
                        ? 'Baissier 5m → 1d'
                        : 'Mixte'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
