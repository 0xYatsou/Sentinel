import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { APP_FULL_NAME } from '@sentinel/core';
import type { Env } from './env.ts';

export const app = new Hono<{ Bindings: Env }>().basePath('/api');

app.use('*', secureHeaders());

/**
 * État du service. N'expose jamais la valeur d'un secret : seulement s'il est configuré.
 */
app.get('/health', (c) => {
  const env = c.env;
  return c.json({
    service: APP_FULL_NAME,
    environment: env.APP_ENV,
    time: new Date().toISOString(),
    configured: {
      telegram: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
      fred: Boolean(env.FRED_API_KEY),
      coingecko: Boolean(env.COINGECKO_API_KEY),
    },
  });
});

app.notFound((c) => c.json({ error: 'Ressource introuvable' }, 404));
app.onError((err, c) => {
  console.error('Erreur API', err.message);
  return c.json({ error: 'Erreur interne' }, 500);
});
