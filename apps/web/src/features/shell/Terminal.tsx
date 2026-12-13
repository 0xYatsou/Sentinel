import type { ReactNode } from 'react';
import type { ExchangeId, MarketKind, Interval } from '@sentinel/core';
import { BriefingCard } from '../briefing/BriefingCard.tsx';
import { useBriefing } from '../briefing/useBriefing.ts';
import { ChartCard } from '../chart/ChartCard.tsx';
import { CardFrame } from '../layout/CardFrame.tsx';
import { CARD_TITLES, type CardId, type CardLayout } from '../layout/layout.ts';
import type { LayoutApi } from '../layout/useLayout.ts';
import { DerivativesCard } from '../market/DerivativesCard.tsx';
import { LongShortCard } from '../market/LongShortCard.tsx';
import { EventCard } from '../macro/EventCard.tsx';
import type { MarketState } from '../market/useMarket.ts';
import { SessionsCard } from '../sessions/SessionsCard.tsx';
import { MarketsCard } from '../markets/MarketsCard.tsx';
import { NewsCard } from '../news/NewsCard.tsx';
import { useDailyMarkets } from '../markets/useMarkets.ts';
import { ScannerCard } from '../scanner/ScannerCard.tsx';

interface TerminalProps {
  now: number;
  market: MarketState;
  exchange: ExchangeId;
  onExchange: (e: ExchangeId) => void;
  onKind: (k: MarketKind) => void;
  onCoin: (c: string) => void;
  onInterval: (i: Interval) => void;
  layout: LayoutApi;
  editing: boolean;
}

/**
 * Disposition du cahier des charges : sessions et prochain événement à gauche,
 * graphique large à droite, puis dérivés et ratio. Réorganisable et sauvegardée.
 */
export function Terminal(props: TerminalProps) {
  const { now, market, layout, editing } = props;
  const daily = useDailyMarkets();
  // Ici et non dans la carte : le briefing est produit même si la carte est masquée.
  const briefing = useBriefing(now);

  const render = (c: CardLayout): ReactNode => {
    const cards: Record<CardId, () => ReactNode> = {
      nyse: () => <SessionsCard now={now} />,
      event: () => <EventCard now={now} figures={daily.data?.figures} />,
      chart: () => (
        <ChartCard
          market={market}
          now={now}
          size={c.size}
          exchange={props.exchange}
          onExchange={props.onExchange}
          onKind={props.onKind}
          onCoin={props.onCoin}
          onInterval={props.onInterval}
        />
      ),
      briefing: () => <BriefingCard now={now} briefing={briefing} />,
      scanner: () => <ScannerCard />,
      markets: () => <MarketsCard now={now} daily={daily} />,
      news: () => <NewsCard now={now} />,
      derivatives: () => <DerivativesCard market={market} now={now} />,
      longshort: () => (
        <LongShortCard
          coin={market.coin}
          interval={market.interval}
          chartExchange={market.source.exchange}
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
        className={`min-w-0 ${wide ? 'xl:col-span-2' : ''}`}
      >
        {cards[c.id]()}
      </CardFrame>
    );
  };

  const visible = layout.layout.cards.filter((c) => !c.hidden);
  const hidden = layout.layout.cards.filter((c) => c.hidden);
  const side = visible.filter((c) => c.zone === 'side');
  const main = visible.filter((c) => c.zone === 'main');

  return (
    <main className="mx-auto max-w-[1920px] p-3 md:p-4">
      {editing && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-card border border-line bg-panel px-3 py-2 text-xs text-muted">
          <span className="mr-auto">
            Disposition : déplacez, changez de colonne, redimensionnez ou masquez les cartes.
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
      <div className="grid gap-3 lg:grid-cols-[minmax(280px,360px)_1fr]">
        {side.length > 0 && <div className="grid content-start gap-3">{side.map(render)}</div>}
        <div
          className={`grid min-w-0 content-start gap-3 xl:grid-cols-2 ${side.length === 0 ? 'lg:col-span-2' : ''}`}
        >
          {main.map(render)}
        </div>
      </div>
    </main>
  );
}
