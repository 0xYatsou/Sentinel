import { z } from 'zod';
import { NEWS_CATEGORIES, categorize, type NewsCategory, type NewsItem } from '@sentinel/core';
import { SourceError } from './errors.ts';
import { plainText } from './macro.ts';

/**
 * Flux d'institutions et d'exchanges, lus par le service. Seuls titre, date et lien sont repris.
 * La presse est absente : les conditions des sites vérifiés interdisent la collecte automatique.
 */
export interface NewsFeed {
  source: string;
  url: string;
  format: 'rss' | 'okx' | 'bitget';
  lang: NewsItem['lang'];
  /** Domaine attendu des liens : tout autre lien est écarté. */
  host: string;
  categories: readonly NewsCategory[];
}

const okx = (type: string): NewsFeed => ({
  source: 'OKX',
  url: `https://www.okx.com/api/v5/support/announcements?annType=announcements-${type}`,
  format: 'okx',
  lang: 'en',
  host: 'okx.com',
  categories: ['exchanges'],
});

const rss = (
  source: string,
  url: string,
  host: string,
  categories: readonly NewsCategory[],
  lang: NewsItem['lang'] = 'en',
): NewsFeed => ({ source, url, format: 'rss', lang, host, categories });

export const NEWS_FEEDS: readonly NewsFeed[] = [
  rss(
    'Réserve fédérale',
    'https://www.federalreserve.gov/feeds/press_all.xml',
    'federalreserve.gov',
    ['centralBanks'],
  ),
  rss('BCE', 'https://www.ecb.europa.eu/rss/press.html', 'ecb.europa.eu', ['centralBanks']),
  rss('Banque d’Angleterre', 'https://www.bankofengland.co.uk/rss/news', 'bankofengland.co.uk', [
    'centralBanks',
  ]),
  rss('SEC', 'https://www.sec.gov/news/pressreleases.rss', 'sec.gov', ['regulation']),
  rss('CFTC', 'https://www.cftc.gov/RSS/RSSGP/rssgp.xml', 'cftc.gov', ['regulation']),
  rss('BEA', 'https://apps.bea.gov/rss/rss.xml', 'bea.gov', ['macro']),
  rss('Maison-Blanche', 'https://www.whitehouse.gov/presidential-actions/feed/', 'whitehouse.gov', [
    'government',
  ]),
  rss(
    'Commission européenne',
    'https://ec.europa.eu/commission/presscorner/api/rss?language=fr',
    'ec.europa.eu',
    ['government'],
    'fr',
  ),
  rss(
    'ONU Info',
    'https://news.un.org/feed/subscribe/fr/news/topic/peace-and-security/feed/rss.xml',
    'news.un.org',
    ['geopolitics'],
    'fr',
  ),
  rss('EIA', 'https://www.eia.gov/rss/press_rss.xml', 'eia.gov', ['energy']),
  rss('EIA', 'https://www.eia.gov/rss/todayinenergy.xml', 'eia.gov', ['energy']),
  rss('Coinbase', 'https://status.coinbase.com/history.rss', 'status.coinbase.com', ['exchanges']),
  rss('Kraken', 'https://status.kraken.com/history.rss', 'status.kraken.com', ['exchanges']),
  okx('trading-updates'),
  okx('delistings'),
  {
    source: 'Bitget',
    url: 'https://api.bitget.com/api/v2/public/annoucements?language=en_US',
    format: 'bitget',
    lang: 'en',
    host: 'bitget.com',
    categories: ['exchanges'],
  },
];

/** Publications gardées par flux, et ancienneté maximale. */
const MAX_ITEMS = 25;
const MAX_AGE_MS = 21 * 86_400_000;
/** Une maintenance annoncée n'apparaît que la semaine qui la précède. */
const MAX_AHEAD_MS = 7 * 86_400_000;

function field(block: string, name: string): string {
  const raw = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(block)?.[1] ?? '';
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
}

/** Lien HTTPS du domaine attendu, sinon `null` : jamais de `javascript:` ni de redirection. */
function safeLink(href: string, feed: NewsFeed): string | null {
  let url: URL;
  try {
    url = new URL(href.replace(/&amp;/g, '&'), `https://www.${feed.host}/`);
  } catch {
    return null;
  }
  const known = url.hostname === feed.host || url.hostname.endsWith(`.${feed.host}`);
  return url.protocol === 'https:' && known && !url.username ? url.href : null;
}

interface Raw {
  title: string;
  link: string;
  time: number;
}

function rssItems(body: string): Raw[] {
  if (!/<rss|<rdf:RDF/i.test(body.slice(0, 2000))) throw new SourceError('Flux invalide', 'rss');
  const out: Raw[] = [];
  // Parcours par position : certains flux contiennent le texte entier de chaque article.
  let start = body.search(/<item[\s>]/);
  while (start !== -1 && out.length < MAX_ITEMS) {
    const end = body.indexOf('</item>', start);
    if (end === -1) break;
    const block = body.slice(start, end);
    out.push({
      title: field(block, 'title'),
      link: field(block, 'link'),
      time: Date.parse(field(block, 'pubDate')),
    });
    start = body.indexOf('<item', end);
  }
  return out;
}

const stamp = z
  .string()
  .regex(/^\d{12,14}$/)
  .transform(Number);
const okxSchema = z.object({
  data: z.array(
    z.object({ details: z.array(z.object({ title: z.string(), url: z.string(), pTime: stamp })) }),
  ),
});
const bitgetSchema = z.object({
  data: z.array(z.object({ annTitle: z.string(), annUrl: z.string(), cTime: stamp })),
});

function jsonItems(feed: NewsFeed, body: string): Raw[] {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new SourceError('Annonces illisibles', feed.source);
  }
  if (feed.format === 'okx') {
    const r = okxSchema.safeParse(raw);
    if (!r.success) throw new SourceError('Annonces OKX invalides', feed.source);
    return r.data.data
      .flatMap((d) => d.details)
      .map((d) => ({ title: d.title, link: d.url, time: d.pTime }));
  }
  const r = bitgetSchema.safeParse(raw);
  if (!r.success) throw new SourceError('Annonces Bitget invalides', feed.source);
  return r.data.data.map((d) => ({ title: d.annTitle, link: d.annUrl, time: d.cTime }));
}

/** Publications récentes d'un flux. Sans titre, date ou lien sûr, une entrée est écartée. */
export function parseNews(feed: NewsFeed, body: string, now: number): NewsItem[] {
  const raw = feed.format === 'rss' ? rssItems(body) : jsonItems(feed, body);
  return raw.slice(0, MAX_ITEMS).flatMap((r): NewsItem[] => {
    const title = plainText(r.title);
    const url = safeLink(r.link, feed);
    if (!title || !url || !Number.isFinite(r.time)) return [];
    if (now - r.time > MAX_AGE_MS || r.time - now > MAX_AHEAD_MS) return [];
    return [
      {
        url,
        title,
        // La Commission publie certains textes en anglais dans son flux français.
        lang: url.includes('/detail/en/') ? 'en' : feed.lang,
        time: r.time,
        source: feed.source,
        categories: categorize(title, feed.categories),
      },
    ];
  });
}

/** Réponse de `/api/news`, validée par l'interface. */
export const newsSchema = z.object({
  items: z.array(
    z.object({
      url: z.string().startsWith('https://'),
      title: z.string(),
      lang: z.enum(['en', 'fr']),
      time: z.number(),
      source: z.string(),
      categories: z.array(z.enum(NEWS_CATEGORIES)),
      also: z.array(z.object({ source: z.string(), url: z.string().startsWith('https://') })),
    }),
  ),
  failed: z.array(z.string()),
});
/** Publications gardées en favoris sur l’appareil. */
export const savedNewsSchema = newsSchema.shape.items;
export type News = z.infer<typeof newsSchema>;
