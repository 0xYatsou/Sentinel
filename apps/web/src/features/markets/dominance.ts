import { addSample, type HistoryPoint } from '@sentinel/core';

/**
 * L'historique de la dominance est payant chez CoinGecko : SENTINEL garde sur cet appareil les
 * valeurs réelles reçues pendant son utilisation.
 */
const KEY = 'sentinel.dominance.v1';

const isPoint = (p: unknown): p is HistoryPoint =>
  typeof p === 'object' &&
  p !== null &&
  'time' in p &&
  'value' in p &&
  Number.isFinite(p.time) &&
  Number.isFinite(p.value);

/** Relevés en %, du plus ancien au plus récent. */
export function loadDominance(): HistoryPoint[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter(isPoint) : [];
  } catch {
    return [];
  }
}

export function recordDominance(crypto: { btcDominance: number; time: number }): void {
  const samples = loadDominance();
  const next = addSample(samples, { time: crypto.time, value: crypto.btcDominance * 100 });
  if (next === samples) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Stockage indisponible : aucun historique local.
  }
}
