import { useState } from 'react';
import {
  EMA_WARMUP_BARS,
  closedCandles,
  type ExchangeId,
  type Interval,
  type MarketKind,
} from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Select } from '../../ui/Select.tsx';
import { formatCountdown, formatDateTime, formatPrice } from '../market/format.ts';
import { FEED_LABEL } from '../market/feedLabel.ts';
import { EXCHANGE_LABEL, EXCHANGE_ORDER, KIND_LABEL, KIND_ORDER } from '../market/sources.ts';
import type { MarketState } from '../market/useMarket.ts';
import { PriceChart } from './PriceChart.tsx';
import { DRAWING_HINT, DRAWING_LABEL, DRAWING_TOOLS, useDrawings } from './useDrawings.ts';
import {
  INDICATORS,
  INDICATOR_COLOR,
  INDICATOR_LABEL,
  useIndicators,
  type IndicatorSet,
} from './useIndicators.ts';
import { ZonePanel } from './ZonePanel.tsx';
import { useKillzoneBands, useSessionLines, useZoneSettings } from './useZones.ts';
import { LEVEL_GROUPS, LEVEL_GROUP_LABEL, useLevelGroups, useLevels } from './useLevels.ts';

const HEIGHTS: Record<number, string> = {
  1: 'h-[300px] md:h-[340px]',
  2: 'h-[360px] md:h-[460px]',
  3: 'h-[420px] md:h-[640px]',
};

/** Plus de hauteur quand RSI ou Stoch RSI ajoutent des panneaux. */
const HEIGHTS_WITH_PANES: Record<number, string> = {
  1: 'h-[420px] md:h-[460px]',
  2: 'h-[520px] md:h-[600px]',
  3: 'h-[580px] md:h-[760px]',
};

const DRAWING_ACTION =
  'min-h-8 rounded-md border border-line px-2 text-[11px] font-medium text-muted transition-colors enabled:hover:text-text disabled:opacity-40';

const toggleClass = (on: boolean) =>
  `min-h-8 rounded-md border px-2 text-[11px] font-medium transition-colors disabled:opacity-40 ${
    on ? 'border-line bg-line/60 text-text' : 'border-line text-muted hover:text-text'
  }`;

export function ChartCard({
  market,
  now,
  size,
  exchange,
  onExchange,
  onKind,
  onCoin,
  onInterval,
}: {
  market: MarketState;
  now: number;
  size: number;
  exchange: ExchangeId;
  onExchange: (e: ExchangeId) => void;
  onKind: (k: MarketKind) => void;
  onCoin: (c: string) => void;
  onInterval: (i: Interval) => void;
}) {
  const { candles, interval, coin, source } = market;
  const indicators = useIndicators();
  const groups = useLevelGroups();
  const marketKey = `${source.exchange}:${source.kind}:${coin}`;
  const drawings = useDrawings(marketKey);
  const { tool, selected } = drawings;
  const selectedKind = drawings.list.find((d) => d.id === selected)?.kind;
  const levels = useLevels(
    source,
    coin,
    LEVEL_GROUPS.some((g) => groups.set[g]),
  );
  const zoneApi = useZoneSettings();
  const zones = zoneApi.settings;
  const [tuning, setTuning] = useState(false);
  // Une bande de deux heures n'a pas de sens sur des bougies de 4 h ou d'un jour.
  const bandsAvailable = interval !== '4h' && interval !== '1d';
  const bands = useKillzoneBands(
    zones.zones,
    candles[0]?.openTime,
    candles.at(-1)?.openTime,
    zones.killzones && bandsAvailable,
  );
  const sessions = useSessionLines(source, coin, zones.venues, zones.sessions);
  // Le VWAP est ancré sur la journée UTC : sans objet en bougies journalières.
  const vwapAvailable = interval !== '1d';
  const shown: IndicatorSet = { ...indicators.set, vwap: indicators.set.vwap && vwapAvailable };
  const lastClosed = closedCandles(candles, now).at(-1);
  const current = candles.at(-1);
  const closesIn = current && current.closeTime >= now ? current.closeTime + 1 - now : null;
  const instrument = source.instrument(coin);

  return (
    <Card
      title={`${coin} · ${KIND_LABEL[source.kind]} · ${EXCHANGE_LABEL[source.exchange]}`}
      aside={
        <div className="flex flex-wrap justify-end gap-2">
          <Select
            label="Exchange"
            options={EXCHANGE_ORDER}
            value={exchange}
            onChange={onExchange}
            format={(e) => EXCHANGE_LABEL[e]}
          />
          <Segmented
            label="Type de marché"
            options={KIND_ORDER}
            value={source.kind}
            onChange={onKind}
            format={(k) => KIND_LABEL[k]}
          />
          <Segmented label="Actif" options={source.coins} value={coin} onChange={onCoin} />
          <Segmented
            label="Intervalle"
            options={source.intervals}
            value={interval}
            onChange={onInterval}
          />
        </div>
      }
    >
      <div className="mb-2 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-xs text-muted">
        {current && (
          <span>
            Dernier échange{' '}
            <span className="tabular text-base font-medium text-text">
              {formatPrice(current.close)}
            </span>{' '}
            {instrument.quote}
          </span>
        )}
        {lastClosed && (
          <span>
            Dernière clôture {interval}{' '}
            <span className="tabular text-text">{formatPrice(lastClosed.close)}</span> ·{' '}
            {formatDateTime(lastClosed.closeTime + 1)}
          </span>
        )}
        {closesIn != null && (
          <span>
            Clôture dans <span className="tabular text-text">{formatCountdown(closesIn)}</span>
          </span>
        )}
        <span className="flex items-center gap-3">
          <span className="text-mint">EMA 9</span>
          <span className="text-warn">EMA 26</span>
        </span>
      </div>
      <div role="group" aria-label="Indicateurs" className="mb-2 flex flex-wrap gap-1.5">
        {INDICATORS.map((id) => {
          const disabled = id === 'vwap' && !vwapAvailable;
          const active = shown[id];
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              title={disabled ? 'VWAP de séance (00:00 UTC) : sans objet en 1d' : undefined}
              onClick={() => indicators.toggle(id)}
              className={`flex min-h-8 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors disabled:opacity-40 ${
                active
                  ? 'border-line bg-line/60 text-text'
                  : 'border-line text-muted hover:text-text'
              }`}
            >
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-3 rounded"
                style={{ backgroundColor: INDICATOR_COLOR[id] }}
              />
              {INDICATOR_LABEL[id]}
            </button>
          );
        })}
        <span aria-hidden="true" className="mx-1 w-px self-stretch bg-line" />
        {LEVEL_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={groups.set[g]}
            onClick={() => groups.toggle(g)}
            className={toggleClass(groups.set[g])}
          >
            {LEVEL_GROUP_LABEL[g]}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={zones.sessions}
          onClick={() => zoneApi.update({ sessions: !zones.sessions })}
          className={toggleClass(zones.sessions)}
        >
          Sessions H/B
        </button>
        <button
          type="button"
          aria-pressed={zones.killzones && bandsAvailable}
          disabled={!bandsAvailable}
          title={bandsAvailable ? undefined : 'Killzones : visibles jusqu’aux bougies de 1 h'}
          onClick={() => zoneApi.update({ killzones: !zones.killzones })}
          className={toggleClass(zones.killzones && bandsAvailable)}
        >
          Killzones
        </button>
        <button
          type="button"
          aria-expanded={tuning}
          aria-label="Régler les sessions et les Killzones"
          onClick={() => setTuning((v) => !v)}
          className={DRAWING_ACTION}
        >
          Régler
        </button>
      </div>
      {tuning && <ZonePanel api={zoneApi} />}
      {(sessions.failed || sessions.missing.length > 0) && (
        <p role="status" className="mb-2 text-xs text-warn">
          {sessions.failed
            ? `${source.label} n’a pas renvoyé les bougies de 15 min : hauts et bas par session non affichés.`
            : `Bougies incomplètes, haut et bas non affichés : ${sessions.missing.join(', ')}.`}
        </p>
      )}
      <div
        role="group"
        aria-label="Dessins"
        data-drawing-toolbar
        className="mb-2 flex flex-wrap gap-1.5"
      >
        {DRAWING_TOOLS.map((t) => (
          <button
            key={t}
            type="button"
            data-tool={t}
            aria-pressed={tool === t}
            aria-describedby="drawing-keys"
            onClick={() => drawings.setTool(tool === t ? null : t)}
            className={`min-h-8 rounded-md border px-2 text-[11px] font-medium transition-colors ${
              tool === t
                ? 'border-mint/60 bg-mint/15 text-mint'
                : 'border-line text-muted hover:text-text'
            }`}
          >
            {DRAWING_LABEL[t]}
          </button>
        ))}
        <span aria-hidden="true" className="mx-1 w-px self-stretch bg-line" />
        <button
          type="button"
          disabled={drawings.list.length === 0}
          title="Sélectionner le dessin suivant"
          aria-describedby="drawing-keys"
          onClick={drawings.selectNext}
          className={DRAWING_ACTION}
        >
          Sélectionner
        </button>
        <button
          type="button"
          disabled={!selected}
          title="Supprimer le dessin sélectionné (touche Suppr)"
          onClick={() => selected && drawings.remove(selected)}
          className={DRAWING_ACTION}
        >
          Supprimer
        </button>
        <button
          type="button"
          disabled={drawings.list.length === 0}
          onClick={() => {
            const n = drawings.list.length;
            const what = n > 1 ? `les ${n} dessins` : 'le dessin';
            const market = `${coin} ${KIND_LABEL[source.kind]} ${EXCHANGE_LABEL[source.exchange]}`;
            if (window.confirm(`Effacer ${what} de ${market} ?`)) drawings.clear();
          }}
          className={DRAWING_ACTION}
        >
          Tout effacer
        </button>
        <p id="drawing-keys" className="sr-only">
          Au clavier : Entrée sur un outil pose le dessin au centre du graphique. Flèches pour le
          déplacer, Maj et flèches pour déplacer son second point, Contrôle et flèches pour
          l’objectif d’un risque/rendement, Suppr pour l’effacer.
        </p>
      </div>
      <div
        className={`relative ${(shown.rsi || shown.stochRsi ? HEIGHTS_WITH_PANES : HEIGHTS)[size] ?? HEIGHTS[2]}`}
      >
        <p
          role="status"
          className={
            tool
              ? 'pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-line bg-bg/90 px-2 py-1 text-[11px] text-text'
              : 'sr-only'
          }
        >
          {tool
            ? DRAWING_HINT[tool]
            : selectedKind && `Dessin sélectionné : ${DRAWING_LABEL[selectedKind]}`}
        </p>
        {market.feed === 'error' && candles.length === 0 ? (
          <Pending>
            Source {source.label} indisponible : {market.error} Les autres cartes restent actives.
          </Pending>
        ) : (
          <PriceChart
            candles={candles}
            indicators={shown}
            levels={levels}
            levelGroups={groups.set}
            sessionLines={sessions.lines}
            bands={bands}
            drawings={drawings}
            quote={instrument.quote}
            seriesKey={`${marketKey}:${interval}`}
            warmup={EMA_WARMUP_BARS}
          />
        )}
      </div>
      <p className="mt-2 text-[11px] text-muted">
        Source : {source.label} · {instrument.symbol}{' '}
        {source.kind === 'spot' ? 'spot' : 'perpétuel'} · prix du dernier échange en{' '}
        {instrument.quote} · flux {FEED_LABEL[market.feed]} · EMA sur clôtures, préchauffage de{' '}
        {EMA_WARMUP_BARS} bougies (EMA 50/200 affichées après 4 × leur période) · VWAP ancré à 00:00
        UTC, volume de cette plateforme · RSI de Wilder · niveaux : jour, semaine (lundi) et mois en
        UTC, bougies 1d de cette plateforme · graphique TradingView Lightweight Charts™
      </p>
    </Card>
  );
}
