/** Variables et secrets du Worker. Les secrets ne quittent jamais le serveur. */
export interface Env {
  APP_ENV: 'local' | 'production';
  /** Secrets (étape 7) : définis par `wrangler secret put`, ou `.dev.vars` en local. */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  FRED_API_KEY?: string;
  COINGECKO_API_KEY?: string;
}
