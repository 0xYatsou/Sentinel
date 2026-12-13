import { NEWS_FEEDS, parseNews, type News } from '@sentinel/adapters/news';
import { groupNews } from '@sentinel/core';
import { loadText } from './source.ts';

const TTL_SECONDS = 600;

/** Publications officielles récentes. Adresses fixes : aucun paramètre de l'utilisateur. */
export async function news(now: number): Promise<News> {
  const failed = new Set<string>();
  const items = await Promise.all(
    NEWS_FEEDS.map(async (feed) => {
      const { data, ok } = await loadText(
        { name: `Actualités ${feed.url}`, url: feed.url, ttlSeconds: TTL_SECONDS },
        (body) => parseNews(feed, body, now),
      );
      if (!ok) failed.add(feed.source);
      return data ?? [];
    }),
  );
  return { items: groupNews(items.flat()), failed: [...failed] };
}
