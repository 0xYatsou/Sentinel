import type { CSSProperties, ReactNode } from 'react';
import type { ExchangeId, MarketKind, Interval } from '@sentinel/core';
import { BriefingCard } from '../briefing/BriefingCard.tsx';
import { useBriefing } from '../briefing/useBriefing.ts';
import { ChartCard } from '../chart/ChartCard.tsx';
import { CardFrame } from '../layout/CardFrame.tsx';
import { CARD_TITLES, type CardId, type CardLayout } from '../layout/layout.ts';
import type { LayoutApi } from '../layout/useLayout.ts';
import { DerivativesCard, type HistoryView } from '../market/DerivativesCard.tsx';
import { FundingHistoryCard, OpenInterestCard } from '../market/DerivativesHistory.tsx';
import { LongShortCard } from '../market/LongShortCard.tsx';
import { CalendarCard, EventCard } from '../macro/EventCard.tsx';
import { useMacro } from '../macro/useMacro.ts';
import type { MarketState } from '../market/useMarket.ts';
import { SessionsCard } from '../sessions/SessionsCard.tsx';
import { MarketsCard } from '../markets/MarketsCard.tsx';
import { NewsCard } from '../news/NewsCard.tsx';
import { useDailyMarkets, useLiveMarkets } from '../markets/useMarkets.ts';
import { LiquidationsCard } from '../liquidations/LiquidationsCard.tsx';
import type { MarketRef } from '../picker/marketRef.ts';
import { EtfCard } from '../etf/EtfCard.tsx';
import { useFavorites } from '../picker/useFavorites.ts';
import { Desk } from './Desk.tsx';
import { QuoteBand } from './QuoteBand.tsx';
import { tabId, useDeskTab } from './useDeskTab.ts';

interface TerminalProps {
  now: number;
  market: MarketState;
  exchange: ExchangeId;
  onExchange: (e: ExchangeId) => void;
  onKind: (k: MarketKind) => void;
  /** Ouvre un marché choisi dans la liste ou parmi les favoris. */
  onMarket: (m: MarketRef) => void;
  onInterval: (i: Interval) => void;
  layout: LayoutApi;
  editing: boolean;
  onEditing: (v: boolean) => void;
}

/**
 * Disposition du cahier des charges : bandeau de cotations, sessions et prochain événement à
 * gauche, graphique large à droite avec les dérivés, puis le panneau à onglets et les
 * marchés en pleine largeur. Réorganisable et sauvegardée.
 */
export function Terminal(props: TerminalProps) {
  const { now, market, layout, editing } = props;
  const daily = useDailyMarkets();
  const live = useLiveMarkets();
  const macro = useMacro();
  const favorites = useFavorites();
  const desk = useDeskTab();
  const deskShown = layout.layout.cards.some((c) => c.id === 'desk' && !c.hidden);
  const showHistory = (view: HistoryView) => {
    desk.choose(view);
    const el = document.getElementById(tabId(view));
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.focus({ preventScroll: true });
    el?.parentElement?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  };
  // Ici et non dans la carte : le briefing est produit même si la carte est masquée.
  const briefing = useBriefing(now);

  const render = (c: CardLayout): ReactNode => {
    const cards: Record<CardId, () => ReactNode> = {
      nyse: () => <SessionsCard now={now} />,
      event: () => <EventCard now={now} macro={macro} figures={daily.data?.figures} />,
      chart: () => (
        <ChartCard
          market={market}
          now={now}
          size={c.size}
          exchange={props.exchange}
          onExchange={props.onExchange}
          onKind={props.onKind}
          onInterval={props.onInterval}
          favorites={favorites}
          onMarket={props.onMarket}
        />
      ),
      desk: () => (
        <Desk
          state={desk}
          panels={{
            liquidations: () => <LiquidationsCard now={now} />,
            etf: () => <EtfCard now={now} />,
            funding: () => <FundingHistoryCard source={market.source} coin={market.coin} />,
            openInterest: () => <OpenInterestCard source={market.source} coin={market.coin} />,
            longshort: () => (
              <LongShortCard
                coin={market.coin}
                interval={market.interval}
                chartExchange={market.source.exchange}
              />
            ),
            news: () => <NewsCard now={now} />,
            calendar: () => <CalendarCard now={now} macro={macro} figures={daily.data?.figures} />,
            briefing: () => <BriefingCard now={now} briefing={briefing} />,
          }}
        />
      ),
      markets: () => <MarketsCard now={now} live={live} daily={daily} />,
      derivatives: () => (
        <DerivativesCard
          market={market}
          now={now}
          onHistory={deskShown ? showHistory : undefined}
        />
      ),
    };
    const wide = c.zone === 'side' || c.id === 'chart' || c.size >= 2;
    return (
      <CardFrame
        key={c.id}
        card={c}
        editing={editing}
        api={layout}
        className={`min-w-0 ${wide ? 'lg:col-span-2' : ''} ${c.id === 'chart' ? 'max-lg:order-first' : ''}`}
      >
        {cards[c.id]()}
      </CardFrame>
    );
  };

  const visible = layout.layout.cards.filter((c) => !c.hidden);
  const hidden = layout.layout.cards.filter((c) => c.hidden);
  const side = visible.filter((c) => c.zone === 'side');
  const main = visible.filter((c) => c.zone === 'main');
  const wide = visible.filter((c) => c.zone === 'wide');
  // Sur mobile, les colonnes s'effacent : une seule liste, le graphique en premier.
  const column = 'contents lg:grid lg:min-w-0 lg:gap-3';

  return (
    <>
      <QuoteBand
        current={{ exchange: props.exchange, kind: market.source.kind, coin: market.coin }}
        favorites={favorites.favorites}
        onMarket={props.onMarket}
        now={now}
        live={live.data}
        daily={daily.data}
      />
      <main className="mx-auto max-w-[1920px] p-3 md:p-4">
        {editing && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-card border border-line bg-panel px-3 py-2 text-xs text-muted">
            <span className="mr-auto">
              Disposition : déplacez, changez de place, redimensionnez ou masquez les cartes.
              Sauvegarde automatique dans ce navigateur.
            </span>
            {hidden.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => layout.set(c.id, { hidden: false })}
                className="min-h-9 rounded-md border border-line px-2.5 hover:border-mint hover:text-text"
              >
                Afficher « {CARD_TITLES[c.id]} »
              </button>
            ))}
            <button
              type="button"
              onClick={layout.reset}
              className="min-h-9 rounded-md border border-line px-2.5 hover:border-warn hover:text-warn"
            >
              Réinitialiser
            </button>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]">
          {side.length > 0 && (
            <div
              className={`${column} lg:grid-rows-[repeat(var(--above),auto)_1fr]`}
              style={{ '--above': Math.max(1, side.length - 1) } as CSSProperties}
            >
              {side.map(render)}
            </div>
          )}
          {main.length > 0 && (
            <div className={`${column} lg:grid-cols-2 ${side.length === 0 ? 'lg:col-span-2' : ''}`}>
              {main.map(render)}
            </div>
          )}
          {wide.length > 0 && (
            <div className={`${column} lg:col-span-2 lg:grid-cols-2`}>{wide.map(render)}</div>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            props.onEditing(!editing);
            scrollTo(0, 0);
          }}
          className="mt-3 min-h-11 w-full rounded-lg border border-line text-sm text-muted md:hidden"
        >
          {editing ? 'Terminer la disposition' : 'Modifier la disposition'}
        </button>
      </main>
    </>
  );
}
