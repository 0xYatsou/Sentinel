import { useState } from 'react';
import {
  EMA_WARMUP_BARS,
  closedCandles,
  type ExchangeId,
  type Interval,
  type MarketKind,
} from '@sentinel/core';
import { Card, Pending } from '../../ui/Card.tsx';
import { Menu, MenuToggle } from '../../ui/Menu.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Select } from '../../ui/Select.tsx';
import { formatCountdown, formatDateTime, formatPct, formatPrice } from '../market/format.ts';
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
  'min-h-9 rounded-lg px-2.5 text-sm text-muted transition-colors enabled:hover:bg-raised enabled:hover:text-text disabled:opacity-40 pointer-coarse:min-h-11';

function Key({ color, children }: { color: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`h-0.5 w-3 rounded ${color}`} />
      {children}
    </span>
  );
}

export function ChartCard({
  market,
  now,
  size,
  exchange,
  onExchange,
  onKind,
  onInterval,
}: {
  market: MarketState;
  now: number;
  size: number;
  exchange: ExchangeId;
  onExchange: (e: ExchangeId) => void;
  onKind: (k: MarketKind) => void;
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

  const change = source.derivatives ? market.snapshot?.change24h : null;
  const levelCount =
    LEVEL_GROUPS.filter((g) => groups.set[g]).length +
    Number(zones.sessions) +
    Number(zones.killzones && bandsAvailable);

  return (
    <Card
      title={`${coin} ${KIND_LABEL[source.kind].toLowerCase()}`}
      aside={
        <div className="flex flex-wrap gap-2 sm:justify-end">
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
          <Segmented
            label="Intervalle"
            options={source.intervals}
            value={interval}
            onChange={onInterval}
          />
        </div>
      }
      note={
        <p>
          Source : {source.label}, {instrument.symbol}{' '}
          {source.kind === 'spot' ? 'spot' : 'perpétuel'}, prix du dernier échange en{' '}
          {instrument.quote}. EMA sur clôtures, préchauffage de {EMA_WARMUP_BARS} bougies (EMA
          50/200 affichées après 4 × leur période). VWAP ancré à 00:00 UTC, volume de cette
          plateforme. RSI de Wilder. Niveaux : jour, semaine (lundi) et mois en UTC, bougies 1d de
          cette plateforme. Graphique TradingView Lightweight Charts™.
        </p>
      }
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        {current && (
          <p>
            <span className="figure text-3xl leading-9">
              <span className="sr-only">Dernier échange </span>
              {formatPrice(current.close)}
            </span>{' '}
            <span className="text-sm text-muted">{instrument.quote}</span>
            {change != null && (
              <span
                className={`tabular ml-3 text-sm font-medium ${change > 0 ? 'text-mint' : change < 0 ? 'text-down' : 'text-muted'}`}
              >
                {formatPct(change)} <span className="font-normal text-muted">sur 24 h</span>
              </span>
            )}
            <span className="block text-xs text-muted">
              Dernier échange {EXCHANGE_LABEL[source.exchange]}, flux {FEED_LABEL[market.feed]}
            </span>
          </p>
        )}
        <dl className="flex gap-x-6 text-xs text-muted">
          {lastClosed && (
            <div>
              <dt>Clôture {interval} précédente</dt>
              <dd
                className="tabular text-sm text-text"
                title={formatDateTime(lastClosed.closeTime + 1)}
              >
                {formatPrice(lastClosed.close)}
              </dd>
            </div>
          )}
          {closesIn != null && (
            <div>
              <dt>Bougie close dans</dt>
              <dd className="tabular text-sm text-text">{formatCountdown(closesIn)}</dd>
            </div>
          )}
        </dl>
      </div>
      <div className="relative mb-2 flex flex-wrap items-center gap-y-1 border-t sm:gap-x-1 border-line pt-2">
        <Menu label="Indicateurs" count={INDICATORS.filter((id) => shown[id]).length}>
          {() =>
            INDICATORS.map((id) => {
              const disabled = id === 'vwap' && !vwapAvailable;
              return (
                <MenuToggle
                  key={id}
                  checked={shown[id]}
                  disabled={disabled}
                  color={INDICATOR_COLOR[id]}
                  hint={disabled ? 'Sans objet en bougies d’un jour' : undefined}
                  onChange={() => indicators.toggle(id)}
                >
                  {INDICATOR_LABEL[id]}
                </MenuToggle>
              );
            })
          }
        </Menu>
        <Menu label="Niveaux" count={levelCount}>
          {(close) => (
            <>
              {LEVEL_GROUPS.map((g) => (
                <MenuToggle key={g} checked={groups.set[g]} onChange={() => groups.toggle(g)}>
                  {LEVEL_GROUP_LABEL[g]}
                </MenuToggle>
              ))}
              <MenuToggle
                checked={zones.sessions}
                onChange={() => zoneApi.update({ sessions: !zones.sessions })}
              >
                Hauts et bas par session
              </MenuToggle>
              <MenuToggle
                checked={zones.killzones && bandsAvailable}
                disabled={!bandsAvailable}
                hint={bandsAvailable ? undefined : 'Visibles jusqu’aux bougies de 1 h'}
                onChange={() => zoneApi.update({ killzones: !zones.killzones })}
              >
                Killzones
              </MenuToggle>
              <button
                type="button"
                aria-expanded={tuning}
                onClick={() => {
                  setTuning((v) => !v);
                  close();
                }}
                className="mt-1 min-h-10 w-full rounded-lg border-t border-line px-2.5 text-left text-sm text-muted hover:bg-line/60 hover:text-text"
              >
                {tuning ? 'Fermer le réglage des sessions' : 'Régler sessions et Killzones'}
              </button>
            </>
          )}
        </Menu>
        <div
          role="group"
          aria-label="Dessins"
          data-drawing-toolbar
          className="flex flex-wrap items-center gap-1"
        >
          <Menu label="Dessiner" count={drawings.list.length}>
            {(close) =>
              DRAWING_TOOLS.map((t) => (
                <button
                  key={t}
                  type="button"
                  data-tool={t}
                  aria-pressed={tool === t}
                  aria-describedby="drawing-keys"
                  onClick={() => {
                    drawings.setTool(tool === t ? null : t);
                    close();
                  }}
                  className={`block min-h-10 w-full rounded-lg px-2.5 text-left text-sm hover:bg-line/60 ${
                    tool === t ? 'text-mint' : ''
                  }`}
                >
                  {DRAWING_LABEL[t]}
                </button>
              ))
            }
          </Menu>
          {drawings.list.length > 0 && (
            <>
              <button
                type="button"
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
            </>
          )}
          <p id="drawing-keys" className="sr-only">
            Au clavier : Entrée sur un outil pose le dessin au centre du graphique. Flèches pour le
            déplacer, Maj et flèches pour déplacer son second point, Contrôle et flèches pour
            l’objectif d’un risque/rendement, Suppr pour l’effacer.
          </p>
        </div>
        <p className="ml-auto hidden gap-4 px-1 text-xs text-muted sm:flex">
          <Key color="bg-mint">EMA 9</Key>
          <Key color="bg-warn">EMA 26</Key>
        </p>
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
        className={`relative ${(shown.rsi || shown.stochRsi ? HEIGHTS_WITH_PANES : HEIGHTS)[size] ?? HEIGHTS[2]}`}
      >
        <p
          role="status"
          className={
            tool
              ? 'pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-line bg-bg/90 px-2 py-1 text-xs text-text'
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
    </Card>
  );
}
