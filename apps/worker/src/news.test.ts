import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEWS_FEEDS, type News } from '@sentinel/adapters/news';
import { app } from './app.ts';
import type { Env } from './env.ts';
import { clearSourceMemory } from './source.ts';

const env = { APP_ENV: 'local' } as Env;
const SEC = `<rss><channel><item><title>SEC rule on crypto assets</title>
<link>https://www.sec.gov/a</link><pubDate>Fri, 11 Dec 2026 14:00:00 -0500</pubDate></item></channel></rss>`;

describe('API /api/news', () => {
  beforeEach(() => {
    clearSourceMemory();
    vi.useFakeTimers({ now: Date.parse('2026-12-13T17:00:00Z'), toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('garde les flux valides, signale les autres et ignore les paramètres reçus', async () => {
    const upstream = vi.fn<(url: string) => Promise<Response>>(async (url) =>
      url.includes('sec.gov') ? new Response(SEC) : new Response('<html>', { status: 403 }),
    );
    vi.stubGlobal('fetch', upstream);
    const res = await app.request('/api/news?url=https://exemple.test/', {}, env);
    const body = (await res.json()) as News;
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ source: 'SEC', categories: ['regulation', 'crypto'] });
    expect(body.failed).toContain('BCE');
    expect(body.failed).not.toContain('SEC');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(upstream.mock.calls.map(([u]) => u).sort()).toEqual(NEWS_FEEDS.map((f) => f.url).sort());
  });

  it('ne sollicite pas les sources à chaque ouverture de page', async () => {
    const upstream = vi.fn(async () => new Response(SEC));
    vi.stubGlobal('fetch', upstream);
    await app.request('/api/news', {}, env);
    await app.request('/api/news', {}, env);
    expect(upstream).toHaveBeenCalledTimes(NEWS_FEEDS.length);
  });
});
