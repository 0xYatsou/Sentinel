import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from './app.ts';
import type { Env } from './env.ts';

const env = { APP_ENV: 'local', TELEGRAM_BOT_TOKEN: 'secret-de-test' } as Env;

describe('API /api/health', () => {
  it("répond avec l'identité SENTINEL", async () => {
    const res = await app.request('/api/health', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { service: string; configured: Record<string, boolean> };
    expect(body.service).toBe('SENTINEL | Market Intelligence Terminal');
    expect(body.configured.telegram).toBe(false);
  });

  it("n'expose jamais la valeur d'un secret", async () => {
    const res = await app.request('/api/health', {}, env);
    expect(await res.text()).not.toContain('secret-de-test');
  });

  it('renvoie 404 en français pour une route inconnue', async () => {
    const res = await app.request('/api/inconnu', {}, env);
    expect(res.status).toBe(404);
  });
});

describe('API /api/okx/ratios', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('relaie une statistique autorisée vers OKX uniquement', async () => {
    const upstream = vi.fn(async () => Response.json({ code: '0', data: [['1', '2']] }));
    vi.stubGlobal('fetch', upstream);
    const res = await app.request(
      '/api/okx/ratios/long-short-account-ratio-contract?instId=BTC-USDT-SWAP&period=1H',
      {},
      env,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ code: '0', data: [['1', '2']] });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(String(upstream.mock.calls[0]?.[0 as never])).toBe(
      'https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio-contract?instId=BTC-USDT-SWAP&period=1H&limit=1',
    );
  });

  it('relaie l’historique d’Open Interest avec une page bornée', async () => {
    const upstream = vi.fn(async () => Response.json({ code: '0', data: [] }));
    vi.stubGlobal('fetch', upstream);
    const path =
      '/api/okx/open-interest?instId=BTC-USDT-SWAP&period=4H&end=1797181200000&limit=9999';
    expect((await app.request(path, {}, env)).status).toBe(200);
    expect(String(upstream.mock.calls[0]?.[0 as never])).toBe(
      'https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=BTC-USDT-SWAP&period=4H&limit=100&end=1797181200000',
    );
  });

  it('refuse toute autre statistique ou paramètre', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    for (const path of [
      '/api/okx/ratios/taker-volume?instId=BTC-USDT-SWAP&period=1H',
      '/api/okx/ratios/long-short-account-ratio-contract?instId=BTC-USDT-SWAP%26x=1&period=1H',
      '/api/okx/ratios/long-short-account-ratio-contract?instId=BTC-USDT-SWAP&period=2H',
      '/api/okx/open-interest?instId=BTC-USDT-SWAP&period=5m',
      '/api/okx/open-interest?instId=BTC-USDT-SWAP&period=1H&end=1%26x=2',
      '/api/okx/open-interest?instId=../x&period=1H',
    ]) {
      expect((await app.request(path, {}, env)).status).toBe(400);
    }
    expect(upstream).not.toHaveBeenCalled();
  });
});
