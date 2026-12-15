import type { Btc5m, Btc5mSignal, Btc5mTradeEnd, Quality } from './btc5m.ts';
import type { Candle } from './market.ts';
import type { Side } from './fiveMin.ts';

/**
 * Backtest de BTC5m : rejoue les trades que le script suit (entrée à la clôture du signal, sortie
 * au SL, au TP, à la fin du suivi ou au signal inverse) et en tire les statistiques.
 * Résultats passés, sur l'historique chargé : ils ne disent rien des résultats futurs.
 * Pas de glissement de prix ; frais en pourcentage de la valeur échangée, à l'entrée et à la sortie.
 */

export interface BacktestTrade {
  entryTime: number;
  exitTime: number;
  side: Side;
  breakout: boolean;
  quality: Quality;
  entry: number;
  exit: number;
  reason: Btc5mTradeEnd['reason'];
  qty: number;
  /** Durée en bougies. */
  bars: number;
  /** Résultat avant frais, en devise de cotation. */
  gross: number;
  fees: number;
  net: number;
  /** Résultat net en multiples du risque prévu (entrée - stop). */
  r: number;
}

export interface BacktestStats {
  trades: number;
  wins: number;
  losses: number;
  /** Part des trades gagnants (net > 0), de 0 à 1 ; `null` sans trade. */
  winRate: number | null;
  net: number;
  gross: number;
  fees: number;
  /** Gains nets / pertes nettes ; `null` sans perte. */
  profitFactor: number | null;
  /** Résultat net moyen par trade. */
  expectancy: number | null;
  avgR: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  best: number | null;
  worst: number | null;
  /** Plus forte baisse depuis un sommet de la courbe des résultats cumulés. */
  maxDrawdown: number;
  longestLosingStreak: number;
  avgBars: number | null;
}

export interface Btc5mBacktest {
  /** Trades clos, du plus ancien au plus récent. */
  trades: BacktestTrade[];
  /** Trade encore suivi à la dernière bougie (non compté). */
  open: Btc5mSignal | null;
  stats: BacktestStats;
  byQuality: Record<Quality, BacktestStats>;
  byKind: { breakout: BacktestStats; retest: BacktestStats };
  bySide: Record<Side, BacktestStats>;
  byReason: Record<Btc5mTradeEnd['reason'], number>;
  /** Résultat net cumulé à chaque sortie. */
  equity: { time: number; value: number }[];
  from: number | null;
  to: number | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function backtestStats(trades: readonly BacktestTrade[]): BacktestStats {
  const nets = trades.map((t) => t.net);
  const wins = nets.filter((n) => n > 0);
  const losses = nets.filter((n) => n <= 0);
  const won = wins.reduce((a, b) => a + b, 0);
  const lost = -losses.reduce((a, b) => a + b, 0);
  let peak = 0;
  let cum = 0;
  let maxDrawdown = 0;
  let streak = 0;
  let longestLosingStreak = 0;
  for (const n of nets) {
    cum += n;
    peak = Math.max(peak, cum);
    maxDrawdown = Math.max(maxDrawdown, peak - cum);
    streak = n > 0 ? 0 : streak + 1;
    longestLosingStreak = Math.max(longestLosingStreak, streak);
  }
  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length ? wins.length / trades.length : null,
    net: cum,
    gross: trades.reduce((a, t) => a + t.gross, 0),
    fees: trades.reduce((a, t) => a + t.fees, 0),
    profitFactor: lost > 0 ? won / lost : null,
    expectancy: mean(nets),
    avgR: mean(trades.map((t) => t.r)),
    avgWin: mean(wins),
    avgLoss: mean(losses),
    best: nets.length ? Math.max(...nets) : null,
    worst: nets.length ? Math.min(...nets) : null,
    maxDrawdown,
    longestLosingStreak,
    avgBars: mean(trades.map((t) => t.bars)),
  };
}

/** `feeRate` : frais par côté, en fraction de la valeur échangée (0.00045 = 0,045 %). */
export function btc5mBacktest(
  r: Btc5m,
  candles: readonly Candle[],
  feeRate: number,
): Btc5mBacktest {
  const trades: BacktestTrade[] = [];
  let open: Btc5mSignal | null = null;
  for (const s of r.signals) {
    if (!s.exit) {
      open = s;
      continue;
    }
    const dir = s.side === 'up' ? 1 : -1;
    const gross = dir * (s.exit.price - s.entry) * s.qty;
    const fees = s.qty * (s.entry + s.exit.price) * feeRate;
    const net = gross - fees;
    const risk = Math.abs(s.entry - s.sl) * s.qty;
    trades.push({
      entryTime: (candles[s.index] as Candle).closeTime + 1,
      exitTime: (candles[s.exit.index] as Candle).closeTime + 1,
      side: s.side,
      breakout: s.breakout,
      quality: s.quality,
      entry: s.entry,
      exit: s.exit.price,
      reason: s.exit.reason,
      qty: s.qty,
      bars: s.exit.index - s.index,
      gross,
      fees,
      net,
      r: risk > 0 ? net / risk : 0,
    });
  }
  let cum = 0;
  const equity = trades.map((t) => ({ time: t.exitTime, value: (cum += t.net) }));
  const where = (f: (t: BacktestTrade) => boolean) => backtestStats(trades.filter(f));
  const byReason = { SL: 0, TP: 0, 'Fin du suivi': 0, 'Signal inverse': 0 };
  for (const t of trades) byReason[t.reason]++;
  return {
    trades,
    open,
    stats: backtestStats(trades),
    byQuality: {
      2: where((t) => t.quality === 2),
      1: where((t) => t.quality === 1),
      0: where((t) => t.quality === 0),
    },
    byKind: { breakout: where((t) => t.breakout), retest: where((t) => !t.breakout) },
    bySide: { up: where((t) => t.side === 'up'), down: where((t) => t.side === 'down') },
    byReason,
    equity,
    from: candles[0]?.openTime ?? null,
    to: candles.at(-1) ? (candles.at(-1) as Candle).closeTime + 1 : null,
  };
}
