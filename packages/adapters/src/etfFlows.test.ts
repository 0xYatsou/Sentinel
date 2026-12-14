import { describe, expect, it } from 'vitest';
import { fetchEtfFlows, parseStoredEtfFlows } from './etfFlows.ts';

// Extraits de réponses réelles du 14/12/2026.
const now = Date.parse('2026-12-14T14:00:00Z');
const flows = (data: unknown[], unit = 'million_usd') => ({ success: true, unit, data });
const btc = flows([
  { date: '2024-01-11', flow: 655.3, cum: 655.3, aum: null },
  { date: '2026-12-10', flow: -40.8 },
  { date: '2026-12-11', flow: -197.2 },
  { date: '2026-12-14', flow: 0 },
]);
const funds = {
  success: true,
  unit: 'million_usd',
  funds: [
    { ticker: 'IBIT', issuer: 'BlackRock', latest_date: '2026-12-11', latest_flow: -75.8 },
    { ticker: 'DEFI', issuer: 'Hashdex', latest_date: null, latest_flow: null },
  ],
};
const api =
  (f: unknown, g: unknown): typeof fetch =>
  async (url) => {
    const body = String(url).includes('/funds') ? g : f;
    return body ? Response.json(body) : new Response('', { status: 503 });
  };

describe('flux des ETF (CoinBoss)', () => {
  it('convertit en USD et écarte la séance pas encore publiée', async () => {
    const r = await fetchEtfFlows('BTC', { now, fetchImpl: api(btc, funds) });
    expect(r.days.at(-1)?.date).toBe('2026-12-11');
    expect(r.days.at(-1)?.flow).toBeCloseTo(-197.2e6);
    expect(r.total?.since).toBe('2024-01-11');
    expect(r.total?.flow).toBeCloseTo(417.3e6);
    expect(r.funds).toHaveLength(1);
    expect(parseStoredEtfFlows(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });

  it('ne donne pas de cumul quand l’historique commence après le lancement', async () => {
    const hype = flows([
      { date: '2026-06-23', flow: 1 },
      { date: '2026-12-10', flow: -1.2 },
    ]);
    const r = await fetchEtfFlows('HYPE', { now, fetchImpl: api(hype, null) });
    expect(r.total).toBeNull();
    // Le détail par fonds manque : les flux restent affichés.
    expect(r.funds).toEqual([]);
  });

  it('refuse une panne ou une unité inattendue', async () => {
    await expect(fetchEtfFlows('BTC', { now, fetchImpl: api(null, funds) })).rejects.toThrow('503');
    const eur = api(flows([{ date: '2026-12-10', flow: 1 }], 'million_eur'), funds);
    await expect(fetchEtfFlows('BTC', { now, fetchImpl: eur })).rejects.toThrow('invalide');
    expect(parseStoredEtfFlows({ asset: 'BTC' })).toBeNull();
  });
});
