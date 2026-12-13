/**
 * Funding : chaque plateforme publie un taux par période native.
 * Hyperliquid : taux horaire, payé à chaque heure pleine UTC.
 */

export interface FundingView {
  /** Taux par période native (fraction, ex. 0.0000125 = 0,00125 %). */
  rate: number;
  intervalHours: number;
  /** Équivalent simple sur 8 h = taux × (8 / période). Étiqueté comme tel. */
  equivalent8h: number;
  /** Équivalent annualisé simple (sans capitalisation). */
  annualized: number;
}

export function fundingView(rate: number, intervalHours: number): FundingView {
  if (!(intervalHours > 0)) throw new RangeError('Période de funding invalide');
  return {
    rate,
    intervalHours,
    equivalent8h: rate * (8 / intervalHours),
    annualized: rate * ((24 * 365) / intervalHours),
  };
}

/** Prochain paiement d'un funding payé toutes les `intervalHours` heures, aligné sur minuit UTC. */
export function nextFundingTime(now: number, intervalHours: number): number {
  const period = intervalHours * 3_600_000;
  return (Math.floor(now / period) + 1) * period;
}
