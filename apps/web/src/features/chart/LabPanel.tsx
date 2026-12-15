import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BTC5M_COLORS,
  LAB_METHODS,
  LAB_MIN_TRAIN_TRADES,
  LAB_STOPS,
  labMethod,
  labStats,
  labStudy,
  type Candle,
  type LabRow,
  type LabStats,
  type LabTrade,
} from '@sentinel/core';
import { binance } from '@sentinel/adapters';
import { formatAmount, formatDateTime, formatSigned } from '../market/format.ts';
import { EquityChart } from './Btc5mBacktest.tsx';
import { LAB_RISK_USD, type LabTracking } from './labDrawing.ts';

/** Apprentissage du 1er janvier 2021 au 31 décembre 2024, test à partir du 1er janvier 2025. */
const START = Date.UTC(2021, 0, 1);
const SPLIT = Date.UTC(2025, 0, 1);
const TF_MS = { '1h': 3_600_000, '4h': 14_400_000 } as const;
type Tf = keyof typeof TF_MS;

const r = (v: number | null, d = 2) => (v === null ? '–' : `${formatSigned(v, d)} R`);
const pct = (v: number | null) => (v === null ? '–' : `${formatAmount(v * 100, 1)} %`);
const tone = (v: number | null) =>
  v === null || Math.abs(v) < 1e-9 ? 'text-text' : v > 0 ? 'text-mint' : 'text-down';

/** Critère fixé avant l'étude : positif après frais sur le test et sur chacune de ses moitiés. */
const holds = (row: LabRow) => row.test.netR > 0 && row.testHalves[0] > 0 && row.testHalves[1] > 0;

type Study = { tf: Tf; candles: number; rows: LabRow[] }[];

/**
 * Labo 2 pour 1 : étude des méthodes fixées à l'avance sur l'historique Binance, puis suivi papier
 * en direct d'un réglage choisi par l'utilisateur. Aucun ordre, aucune recommandation.
 */
export function LabPanel({
  coin,
  tracking,
  onTrack,
  interval,
}: {
  coin: string;
  tracking: LabTracking | null;
  onTrack: (t: LabTracking | null) => void;
  interval: string;
}) {
  const [fee, setFee] = useState('0,045');
  const [state, setState] = useState<
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'done'; data: { tf: Tf; candles: Candle[]; at: number }[] }
  >({ status: 'idle' });
  const [selected, setSelected] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const available = (binance.BN_PERPS as readonly string[]).includes(coin);

  const feeValue = Number(fee.replace(',', '.'));
  const feeOk = Number.isFinite(feeValue) && feeValue >= 0 && feeValue <= 1;

  const run = () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState({ status: 'loading' });
    const now = Date.now();
    Promise.all(
      (['1h', '4h'] as const).map((tf) =>
        binance
          .fetchKlineHistory(coin, tf, Math.ceil((now - START) / TF_MS[tf]), {
            signal: controller.signal,
          })
          .then((candles) => ({ tf, candles, at: Date.now() })),
      ),
    )
      .then((data) => setState({ status: 'done', data }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', message: e instanceof Error ? e.message : 'erreur inconnue' });
      });
  };

  const study = useMemo<Study | null>(() => {
    if (state.status !== 'done' || !feeOk) return null;
    return state.data.map(({ tf, candles, at }) => ({
      tf,
      candles: candles.length,
      rows: labStudy(
        candles,
        candles.filter((c) => c.closeTime < at).length,
        SPLIT,
        feeValue / 100,
      ),
    }));
  }, [state, feeOk, feeValue]);

  const first = state.status === 'done' ? (state.data[0]?.candles[0]?.openTime ?? null) : null;
  const chosen = study
    ?.flatMap((s) => s.rows.map((row) => ({ tf: s.tf, row })))
    .find(({ tf, row }) => `${tf}:${row.method.id}` === selected);

  return (
    <section
      aria-labelledby="lab-title"
      className="@container flex flex-col gap-3 rounded-lg border border-line p-3"
    >
      <div className="flex flex-wrap items-end gap-3">
        <h3 id="lab-title" className="text-sm font-semibold text-text">
          Labo 2 pour 1
        </h3>
        <label className="flex items-center gap-2 text-xs text-muted">
          Frais par côté (%)
          <input
            inputMode="decimal"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
            aria-invalid={!feeOk}
            className="tabular w-20 rounded-md border border-line bg-bg px-2 py-1 text-sm text-text"
          />
        </label>
        <button
          type="button"
          onClick={run}
          disabled={!available || state.status === 'loading'}
          className="rounded-md border border-line px-3 py-1.5 text-sm text-text hover:bg-raised disabled:opacity-60"
        >
          {state.status === 'loading'
            ? 'Chargement de l’historique Binance…'
            : state.status === 'done'
              ? 'Relancer l’étude'
              : 'Lancer l’étude'}
        </button>
      </div>
      <p className="text-xs text-muted">
        {LAB_METHODS.length} méthodes publiques fixées à l’avance, en bougies de 1 h et 4 h, sur le
        contrat Binance {binance.bnSymbol(coin)} (réglé en USDT, prix différents d’Hyperliquid).
        Mêmes règles pour toutes : entrée à la clôture du signal, stop à {LAB_STOPS.join(', ')} ×
        ATR 14 selon le réglage, objectif à 2 fois le risque, une position à la fois, sortie au stop
        ou à l’objectif (le stop d’abord si les deux sont touchés dans la même bougie), frais à
        l’entrée et à la sortie, sans glissement. Le réglage de chaque méthode est choisi sur 2021 à
        2024 (au moins {LAB_MIN_TRAIN_TRADES} trades), puis jugé sur 2025 à aujourd’hui, une période
        qu’il n’a jamais vue. Critère fixé à l’avance : « tient » si le test est positif après
        frais, sur chacune de ses deux moitiés. Résultats en R (multiples du risque). Résultats
        passés : ils ne disent rien des résultats futurs ; aucune méthode n’est une recommandation.
      </p>
      {!available && (
        <p className="text-xs text-muted">
          Étude disponible pour {(binance.BN_PERPS as readonly string[]).join(', ')}.
        </p>
      )}
      {!feeOk && <p className="text-xs text-down">Frais : un nombre entre 0 et 1 %.</p>}
      {state.status === 'error' && (
        <p className="text-xs text-down">Binance n’a pas renvoyé l’historique : {state.message}</p>
      )}
      {study && (
        <>
          <p className="text-xs text-muted">
            Historique depuis le {first === null ? '–' : formatDateTime(first)} :{' '}
            {study.map((s) => `${formatAmount(s.candles, 0)} bougies de ${s.tf}`).join(', ')}.
          </p>
          <div className="overflow-x-auto">
            <table className="tabular w-full min-w-[60rem] text-xs text-muted">
              <caption className="sr-only">Résultats du labo par méthode et unité</caption>
              <thead>
                <tr>
                  <th scope="col" className="pb-1 pr-3 text-left font-normal">
                    Méthode
                  </th>
                  <th scope="col" className="pb-1 pr-3 text-left font-normal">
                    Réglage retenu
                  </th>
                  <th scope="col" className="pb-1 pr-3 text-right font-normal">
                    2021-2024
                  </th>
                  {[
                    'Trades test',
                    'Gagnants',
                    'Avant frais',
                    'Frais',
                    'Net test',
                    'Moyenne',
                    'Facteur',
                    'Baisse max',
                    '1re moitié',
                    '2e moitié',
                  ].map((h) => (
                    <th key={h} scope="col" className="pb-1 pr-3 text-right font-normal">
                      {h}
                    </th>
                  ))}
                  <th scope="col" className="pb-1 text-left font-normal">
                    Tient ?
                  </th>
                </tr>
              </thead>
              <tbody className="text-text">
                {study.flatMap((s) =>
                  s.rows.map((row) => {
                    const id = `${s.tf}:${row.method.id}`;
                    return (
                      <LabRowView
                        key={id}
                        tf={s.tf}
                        row={row}
                        selected={selected === id}
                        onSelect={() => setSelected(selected === id ? null : id)}
                      />
                    );
                  }),
                )}
              </tbody>
            </table>
          </div>
          {chosen ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted">
                {chosen.row.method.label} en {chosen.tf} — {chosen.row.method.rule}{' '}
                {chosen.row.method.param.label} {chosen.row.config.p}, stop{' '}
                {formatAmount(chosen.row.config.stopAtr, 1)} ATR. Courbe en R, apprentissage puis
                test (à partir du 1er janvier 2025).
              </p>
              <EquityChart points={chosen.row.equity} />
              <GridTable row={chosen.row} />
              <button
                type="button"
                onClick={() =>
                  onTrack({
                    ...chosen.row.config,
                    tf: chosen.tf,
                    coin,
                    feeRate: feeValue / 100,
                    start: Date.now(),
                  })
                }
                className="self-start rounded-md border border-line px-3 py-1.5 text-sm text-text hover:bg-raised"
              >
                Suivre ce réglage en papier
              </button>
            </div>
          ) : (
            <p className="text-xs text-muted">
              Choisis une ligne pour voir sa courbe, tous ses réglages essayés et lancer son suivi
              papier.
            </p>
          )}
        </>
      )}
      {tracking && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs text-muted">
          <span>
            Suivi papier : {labMethod(tracking.method).label} en {tracking.tf} sur {tracking.coin}{' '}
            (Hyperliquid), depuis le {formatDateTime(tracking.start)}.{' '}
            {interval === tracking.tf
              ? 'Trades tracés sur le graphique.'
              : `Passe le graphique en ${tracking.tf} pour voir les trades.`}
          </span>
          <button
            type="button"
            onClick={() => onTrack(null)}
            className="rounded-md border border-line px-3 py-1 text-sm text-text hover:bg-raised"
          >
            Arrêter le suivi
          </button>
        </div>
      )}
    </section>
  );
}

function LabRowView({
  tf,
  row,
  selected,
  onSelect,
}: {
  tf: Tf;
  row: LabRow;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = row.test;
  const ok = holds(row);
  return (
    <tr className={`border-t border-line ${selected ? 'bg-raised' : ''}`}>
      <th scope="row" className="py-1 pr-3 text-left font-normal">
        <button
          type="button"
          aria-pressed={selected}
          onClick={onSelect}
          className="text-left underline decoration-line underline-offset-2 hover:decoration-text"
        >
          {row.method.label} · {tf}
        </button>
      </th>
      <td className="py-1 pr-3 whitespace-nowrap">
        {row.method.param.label} {row.config.p}, stop {formatAmount(row.config.stopAtr, 1)} ATR
      </td>
      <td className={`py-1 pr-3 text-right whitespace-nowrap ${tone(row.train.netR)}`}>
        {r(row.train.netR, 1)} ({row.train.trades})
      </td>
      <td className="py-1 pr-3 text-right">{t.trades}</td>
      <td className="py-1 pr-3 text-right">{pct(t.winRate)}</td>
      <td className={`py-1 pr-3 text-right ${tone(t.grossR)}`}>{r(t.grossR, 1)}</td>
      <td className="py-1 pr-3 text-right">{formatAmount(t.feeR, 1)} R</td>
      <td className={`py-1 pr-3 text-right font-semibold ${tone(t.netR)}`}>{r(t.netR, 1)}</td>
      <td className={`py-1 pr-3 text-right ${tone(t.avgR)}`}>{r(t.avgR)}</td>
      <td className="py-1 pr-3 text-right">
        {t.profitFactor === null ? '–' : formatAmount(t.profitFactor, 2)}
      </td>
      <td className="py-1 pr-3 text-right">{formatAmount(t.maxDrawdownR, 1)} R</td>
      <td className={`py-1 pr-3 text-right ${tone(row.testHalves[0])}`}>
        {r(row.testHalves[0], 1)}
      </td>
      <td className={`py-1 pr-3 text-right ${tone(row.testHalves[1])}`}>
        {r(row.testHalves[1], 1)}
      </td>
      <td className={`py-1 ${ok ? 'text-mint' : 'text-down'}`}>{ok ? 'Oui' : 'Non'}</td>
    </tr>
  );
}

/** Tous les réglages essayés : montre si le résultat dépend d'un réglage chanceux. */
function GridTable({ row }: { row: LabRow }) {
  const cell = (s: LabStats) => (
    <span className={tone(s.netR)}>
      {r(s.netR, 1)} <span className="text-muted">({s.trades})</span>
    </span>
  );
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-[30rem] text-xs text-muted">
        <caption className="pb-1 text-left">
          Tous les réglages essayés : apprentissage / test, en R (trades)
        </caption>
        <thead>
          <tr>
            <th scope="col" className="pb-1 pr-3 text-left font-normal">
              {row.method.param.label}
            </th>
            <th scope="col" className="pb-1 pr-3 text-left font-normal">
              Stop
            </th>
            <th scope="col" className="pb-1 pr-3 text-right font-normal">
              2021-2024
            </th>
            <th scope="col" className="pb-1 text-right font-normal">
              2025 à aujourd’hui
            </th>
          </tr>
        </thead>
        <tbody className="text-text">
          {row.grid.map((g) => {
            const isChosen = g.p === row.config.p && g.stopAtr === row.config.stopAtr;
            return (
              <tr key={`${g.p}:${g.stopAtr}`} className="border-t border-line">
                <td
                  className="py-0.5 pr-3"
                  style={isChosen ? { color: BTC5M_COLORS.gold } : undefined}
                >
                  {g.p}
                  {isChosen ? ' ★ retenu' : ''}
                </td>
                <td className="py-0.5 pr-3">{formatAmount(g.stopAtr, 1)} ATR</td>
                <td className="py-0.5 pr-3 text-right">{cell(g.train)}</td>
                <td className="py-0.5 text-right">{cell(g.test)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Tableau de bord du suivi papier, présenté comme celui de BTC5m. */
export function LabDashboard({
  tracking,
  trades,
}: {
  tracking: LabTracking;
  trades: readonly LabTrade[];
}) {
  const method = labMethod(tracking.method);
  const followed = trades.filter((t) => t.entryTime >= tracking.start);
  const s = labStats(followed);
  const open = followed.find((t) => t.reason === null) ?? trades.find((t) => t.reason === null);
  const gray = '#787B86';
  const rows: [string, string, string][] = [
    ['Méthode', `${method.short} · ${tracking.tf}`, '#FFFFFF'],
    [
      'Réglage',
      `${method.param.label} ${tracking.p} · stop ${String(tracking.stopAtr).replace('.', ',')} ATR`,
      '#FFFFFF',
    ],
    ['Suivi papier depuis', formatDateTime(tracking.start), gray],
    ['Trades suivis', String(s.trades), '#FFFFFF'],
    ['Gagnants', pct(s.winRate), '#FFFFFF'],
    [
      'Résultat',
      s.trades ? `${r(s.netR)} (${formatSigned(s.netR * LAB_RISK_USD, 0)} $)` : '–',
      s.netR > 0 ? BTC5M_COLORS.buy : s.netR < 0 ? BTC5M_COLORS.sell : gray,
    ],
    [
      'Trade en cours',
      open ? `${open.side === 'up' ? 'LONG' : 'SHORT'} ${open.entry.toFixed(1)}` : 'Aucun',
      open ? (open.side === 'up' ? BTC5M_COLORS.buy : BTC5M_COLORS.sell) : gray,
    ],
    ['Risque / trade', `$${LAB_RISK_USD} | TP 2R`, '#FFFFFF'],
  ];
  return (
    <table
      aria-label="Tableau de bord du suivi papier du labo"
      className="tabular border-separate border-spacing-px bg-black/80 text-[11px] leading-tight"
    >
      <tbody>
        <tr>
          <th
            scope="row"
            className="px-1.5 py-0.5 text-left font-normal"
            style={{ color: '#38BDF8' }}
          >
            Labo 2:1
          </th>
          <td className="px-1.5 py-0.5" style={{ color: BTC5M_COLORS.time }}>
            papier, aucun ordre
          </td>
        </tr>
        {rows.map(([label, value, color]) => (
          <tr key={label}>
            <th scope="row" className="px-1.5 py-0.5 text-left font-normal text-white">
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
