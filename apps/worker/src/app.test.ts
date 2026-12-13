import { describe, expect, it } from 'vitest';
import { app } from './app.ts';
import type { Env } from './env.ts';

const env: Env = { APP_ENV: 'local', TELEGRAM_BOT_TOKEN: 'secret-de-test' };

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
