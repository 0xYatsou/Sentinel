import { Hono, type Context } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { APP_FULL_NAME, HISTORY_IDS } from '@sentinel/core';
import type { Env } from './env.ts';
import { macroCalendar } from './macro.ts';
import { dailyMarkets, liveMarkets, marketHistory } from './markets.ts';
import { news } from './news.ts';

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

/**
 * Relais en lecture seule des statistiques long/short d'OKX : ces routes publiques
 * n'envoient pas d'en-têtes CORS, le navigateur ne peut donc pas les lire directement.
 * Liste blanche stricte (3 statistiques, paramètres validés), aucune autre destination.
 */
const OKX_RATIO_STATS = new Set([
  'long-short-account-ratio-contract',
  'long-short-account-ratio-contract-top-trader',
  'long-short-position-ratio-contract-top-trader',
]);
const OKX_INST = /^[A-Z0-9]{2,15}-USDT-SWAP$/;
const OKX_PERIODS = new Set(['5m', '15m', '1H', '4H', '1D']);

app.get('/okx/ratios/:stat', async (c) => {
  const stat = c.req.param('stat');
  const instId = c.req.query('instId') ?? '';
  const period = c.req.query('period') ?? '';
  if (!OKX_RATIO_STATS.has(stat) || !OKX_INST.test(instId) || !OKX_PERIODS.has(period)) {
    return c.json({ error: 'Paramètres refusés' }, 400);
  }
  return relayOkx(c, `${stat}?instId=${instId}&period=${period}&limit=1`);
});

/** Historique d'Open Interest d'OKX, même liste blanche : 100 relevés par page au plus. */
const OKX_OI_PERIODS = new Set(['1H', '4H']);
const OKX_END = /^\d{13}$/;

app.get('/okx/open-interest', async (c) => {
  const instId = c.req.query('instId') ?? '';
  const period = c.req.query('period') ?? '';
  const end = c.req.query('end');
  if (
    !OKX_INST.test(instId) ||
    !OKX_OI_PERIODS.has(period) ||
    (end !== undefined && !OKX_END.test(end))
  ) {
    return c.json({ error: 'Paramètres refusés' }, 400);
  }
  const page = end === undefined ? '' : `&end=${end}`;
  const query = `instId=${instId}&period=${period}&limit=100${page}`;
  return relayOkx(c, `open-interest-history?${query}`);
});

async function relayOkx(c: Context, path: string): Promise<Response> {
  const url = `https://www.okx.com/api/v5/rubik/stat/contracts/${path}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: 'application/json' } });
  } catch {
    return c.json({ error: 'OKX injoignable depuis le service' }, 502);
  }
  if (!res.ok) return c.json({ error: `OKX a répondu ${res.status}` }, 502);
  // Flux transmis tel quel, sans mise en mémoire tampon.
  return new Response(res.body, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=30',
    },
  });
}

/** Calendrier macro officiel (BEA et Réserve fédérale), allégé et normalisé pour l'interface. */
app.get('/macro/calendar', async (c) => {
  const calendar = await macroCalendar(Date.now());
  // Une réponse incomplète n'est pas gardée en cache : elle sera redemandée.
  c.header('cache-control', calendar.failed.length > 0 ? 'no-store' : 'public, max-age=900');
  return c.json(calendar);
});

/** Or, marché crypto global et sentiment. */
app.get('/markets/live', async (c) => {
  c.header('cache-control', 'no-store');
  return c.json(await liveMarkets());
});

/** Séries journalières FRED et dernières valeurs macro. La clé reste dans le service. */
app.get('/markets/daily', async (c) => {
  const daily = await dailyMarkets(c.env.FRED_API_KEY);
  const complete = daily.configured && daily.failed.length === 0;
  c.header('cache-control', complete ? 'private, max-age=900' : 'no-store');
  return c.json(daily);
});

/** Historique d'un indicateur. Liste blanche stricte : aucune autre série n'est accessible. */
app.get('/markets/history/:id', async (c) => {
  const id = HISTORY_IDS.find((known) => known === c.req.param('id'));
  if (!id) return c.json({ error: 'Indicateur inconnu' }, 404);
  const history = await marketHistory(id, c.env.FRED_API_KEY, Date.now());
  c.header('cache-control', history.stale ? 'no-store' : 'private, max-age=900');
  return c.json(history);
});

/** Publications officielles : titres, dates et liens, regroupés et classés. */
app.get('/news', async (c) => {
  const feed = await news(Date.now());
  c.header('cache-control', feed.failed.length > 0 ? 'no-store' : 'public, max-age=300');
  return c.json(feed);
});

app.notFound((c) => c.json({ error: 'Ressource introuvable' }, 404));
app.onError((err, c) => {
  console.error(
    JSON.stringify({
      level: 'error',
      message: 'Erreur API',
      detail: err.message,
      path: c.req.path,
    }),
  );
  return c.json({ error: 'Erreur interne' }, 500);
});
