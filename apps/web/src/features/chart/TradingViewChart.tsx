import { useEffect, useRef, useState } from 'react';
import type { Interval } from '@sentinel/core';
import { tradingViewFrame, tradingViewPage } from './tradingView.ts';

const HEIGHTS: Record<number, string> = {
  1: 'h-[65dvh] md:h-[500px]',
  2: 'h-[70dvh] md:h-[660px]',
  3: 'h-[75dvh] md:h-[820px]',
};

/**
 * Graphique complet de TradingView. L'adresse du cadre est figée au montage : la changer le
 * rechargerait et effacerait les indicateurs et dessins posés.
 */
export function TradingViewChart({
  symbol,
  interval,
  size,
}: {
  symbol: string;
  interval: Interval;
  size: number;
}) {
  const [src] = useState(() =>
    tradingViewFrame(symbol, interval, Intl.DateTimeFormat().resolvedOptions().timeZone),
  );
  const [large, setLarge] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!large) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    toggle.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLarge(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [large]);

  return (
    // Agrandi en CSS et non déplacé dans la page : le cadre garde son contenu, iPhone compris.
    <div
      className={
        large
          ? 'fixed inset-0 z-50 flex flex-col bg-panel p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]'
          : `flex flex-col ${HEIGHTS[size] ?? HEIGHTS[2]}`
      }
    >
      <iframe
        src={src}
        title={`Graphique TradingView ${symbol}`}
        lang="fr"
        allow="clipboard-write; fullscreen"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads"
        className="min-h-0 w-full flex-1 rounded-lg border border-line"
      />
      <div className="flex flex-wrap items-center justify-between gap-x-4 text-xs text-muted">
        <p>
          <span className="max-sm:hidden">Graphique et données : </span>
          <a
            href={tradingViewPage(symbol)}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-h-9 items-center text-mint underline pointer-coarse:min-h-11"
          >
            ouvrir sur TradingView
          </a>
        </p>
        <button
          ref={toggle}
          type="button"
          aria-pressed={large}
          onClick={() => setLarge((v) => !v)}
          className="min-h-9 rounded-lg px-2.5 text-sm hover:bg-raised hover:text-text pointer-coarse:min-h-11"
        >
          {large ? 'Réduire' : 'Agrandir'}
        </button>
      </div>
    </div>
  );
}
