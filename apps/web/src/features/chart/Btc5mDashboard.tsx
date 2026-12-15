import { BTC5M_COLORS, type Btc5mDashboard as Dashboard, type Btc5mOptions } from '@sentinel/core';

/** `color.gray` et `color.white` de TradingView. */
const GRAY = '#787B86';
const WHITE = '#FFFFFF';

/** `str.tostring(x, "#.#####")` */
const qtyText = (q: number) => String(Number(q.toFixed(5)));

/**
 * Tableau de bord du script BTC5m (lignes 283 à 303), en haut à droite du graphique :
 * mêmes lignes, mêmes textes, mêmes couleurs, lu sur la dernière bougie.
 */
export function Btc5mDashboard({
  dashboard: d,
  options: o,
  fiveMinutes,
}: {
  dashboard: Dashboard;
  options: Btc5mOptions;
  /** `timeframe.period == "5"` */
  fiveMinutes: boolean;
}) {
  const size = d.rangeSize === null ? 'NaN' : String(Math.round(d.rangeSize));
  const sizeOk = d.sizeState === 'OK';
  const rows: [string, string, string][] = [
    ['Session', d.session, d.goldWindow ? BTC5M_COLORS.gold : GRAY],
    [
      `Tendance ${o.higherMs / 60_000}`,
      d.higher === 'up' ? 'HAUSSIÈRE' : d.higher === 'down' ? 'BAISSIÈRE' : '-',
      d.higher === 'up' ? BTC5M_COLORS.buy : d.higher === 'down' ? BTC5M_COLORS.sell : GRAY,
    ],
    [
      'Prix / VWAP',
      d.aboveVwap ? 'Au-dessus' : 'En dessous',
      d.aboveVwap ? BTC5M_COLORS.buy : BTC5M_COLORS.sell,
    ],
    ['Volume', d.volumeOk ? 'OK' : 'Faible', d.volumeOk ? BTC5M_COLORS.buy : GRAY],
    [`Range (${d.rangeName})`, `${size}$ — ${d.sizeState}`, sizeOk ? BTC5M_COLORS.buy : GRAY],
    [
      'Trade suivi',
      d.trade ? `${d.trade.side === 'up' ? 'LONG' : 'SHORT'} ${qtyText(d.trade.qty)}` : 'Aucun',
      d.trade ? (d.trade.side === 'up' ? BTC5M_COLORS.buy : BTC5M_COLORS.sell) : GRAY,
    ],
    ['Risque / trade', `$${o.riskUsd} | TP ${o.tpR}R`, WHITE],
  ];
  return (
    <table
      aria-label="Tableau de bord BTC5m"
      className="tabular pointer-events-none absolute top-1 right-16 z-10 border-separate border-spacing-px bg-black/80 text-[11px] leading-tight"
    >
      <tbody>
        <tr>
          <th
            scope="row"
            className="px-1.5 py-0.5 text-left font-normal"
            style={{ color: BTC5M_COLORS.gold }}
          >
            BTC5m
          </th>
          <td className="px-1.5 py-0.5" style={{ color: BTC5M_COLORS.time }}>
            {fiveMinutes ? '' : '⚠ passer en 5 min'}
          </td>
        </tr>
        {rows.map(([label, value, color]) => (
          <tr key={label}>
            <th
              scope="row"
              className="px-1.5 py-0.5 text-left font-normal"
              style={{ color: WHITE }}
            >
              {label}
            </th>
            <td className="px-1.5 py-0.5" style={{ color }}>
              {value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
