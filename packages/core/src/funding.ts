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

/** Funding réalisé : taux payé à un instant donné. */
export interface FundingPayment {
  time: number;
  rate: number;
}

export interface FundingSummary {
  /** Somme des taux payés : coût d'un long (ou gain s'il est négatif) à taille constante. */
  total: number;
  /** Moyenne ramenée à 8 h, d'après la durée réellement couverte. */
  average8h: number;
  min: FundingPayment;
  max: FundingPayment;
  /** Part des paiements où les longs paient les shorts. */
  positiveShare: number;
}

const HOUR_MS = 3_600_000;

/** Résumé de paiements triés ; `null` s'il y en a moins de deux. */
export function fundingSummary(rows: readonly FundingPayment[]): FundingSummary | null {
  const first = rows[0];
  const second = rows[1];
  const last = rows.at(-1);
  if (!first || !second || !last) return null;
  const total = rows.reduce((sum, r) => sum + r.rate, 0);
  // Chaque paiement couvre la période qui le précède ; la première se déduit de la suivante.
  const hours = (last.time - first.time + (second.time - first.time)) / HOUR_MS;
  return {
    total,
    average8h: (total / hours) * 8,
    min: rows.reduce((a, r) => (r.rate < a.rate ? r : a), first),
    max: rows.reduce((a, r) => (r.rate > a.rate ? r : a), first),
    positiveShare: rows.filter((r) => r.rate > 0).length / rows.length,
  };
}
