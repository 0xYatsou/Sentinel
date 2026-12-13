import { describe, expect, it } from 'vitest';
import { NEWS_FEEDS, parseNews, type NewsFeed } from './news.ts';

const NOW = Date.parse('2026-12-13T17:00:00Z');
const feed = (source: string): NewsFeed => {
  const f = NEWS_FEEDS.find((x) => x.source === source);
  if (!f) throw new Error(source);
  return f;
};
// Formats réels relevés le 13/12/2026.
const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel>
<title>Canal</title>${items}</channel></rss>`;
const entry = (title: string, link: string, date = 'Fri, 11 Dec 2026 16:00:00 GMT') =>
  `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;

describe('flux RSS', () => {
  it('lit CDATA, entités, attributs et dates des différentes sources', () => {
    const body = rss(`
      <item name="x"><title><![CDATA[Fed &amp; agencies&#039; rule]]></title>
      <link><![CDATA[https://www.federalreserve.gov/a.htm]]></link>
      <description>long &lt;p&gt;</description>
      <pubDate><![CDATA[Fri, 11 Dec 2026 16:00:00 GMT]]></pubDate></item>`);
    expect(parseNews(feed('Réserve fédérale'), body, NOW)).toEqual([
      {
        url: 'https://www.federalreserve.gov/a.htm',
        title: "Fed & agencies' rule",
        lang: 'en',
        time: Date.parse('2026-12-11T16:00:00Z'),
        source: 'Réserve fédérale',
        categories: ['centralBanks'],
      },
    ]);
  });

  it('comprend les fuseaux EST, Z et décalés, et les liens relatifs', () => {
    const time = (date: string) =>
      parseNews(feed('EIA'), rss(entry('Oil', '/press1.php', date)), NOW)[0];
    expect(time('Tue, 8 Dec 2026 12:00:00 EST')).toMatchObject({
      time: Date.parse('2026-12-08T17:00:00Z'),
      url: 'https://www.eia.gov/press1.php',
    });
    expect(time('Wed, 9 Dec 2026  09:00:00 EST')?.time).toBe(Date.parse('2026-12-09T14:00:00Z'));
    expect(time('Fri, 11 Dec 2026 10:00:00 Z')?.time).toBe(Date.parse('2026-12-11T10:00:00Z'));
    expect(time('Thu, 10 Dec 2026 08:00:00 +0100')?.time).toBe(Date.parse('2026-12-10T07:00:00Z'));
  });

  it('écarte les liens dangereux ou étrangers à la source', () => {
    const links = [
      'javascript:alert(1)',
      'http://www.sec.gov/a',
      'https://evil.test/sec.gov',
      'https://sec.gov.evil.test/',
      'https://user@www.sec.gov/',
      'https://notsec.gov/',
    ];
    const body = rss(links.map((l) => entry('Titre', l)).join(''));
    expect(parseNews(feed('SEC'), body, NOW)).toEqual([]);
  });

  it('retire le HTML d’un titre', () => {
    const title = '&lt;img src=x onerror=alert(1)&gt;Rule';
    const body = rss(entry(title, 'https://www.sec.gov/a'));
    expect(parseNews(feed('SEC'), body, NOW)[0]?.title).toBe('Rule');
  });

  it('écarte sans date, trop ancien ou trop lointain', () => {
    const body = rss(
      entry('a', 'https://status.kraken.com/1', '') +
        entry('b', 'https://status.kraken.com/2', 'Fri, 1 Aug 2025 10:00:00 GMT') +
        entry('c', 'https://status.kraken.com/3', 'Fri, 15 Jan 2027 23:00:00 +0000') +
        entry('d', 'https://status.kraken.com/4', 'Mon, 14 Dec 2026 10:00:00 +0000'),
    );
    expect(parseNews(feed('Kraken'), body, NOW).map((i) => i.title)).toEqual(['d']);
  });

  it('repère les textes anglais du flux français de la Commission', () => {
    const base = 'https://ec.europa.eu/commission/presscorner/detail';
    const body = rss(entry('A', `${base}/en/ip_1`) + entry('B', `${base}/fr/ip_2`));
    expect(parseNews(feed('Commission européenne'), body, NOW).map((i) => i.lang)).toEqual([
      'en',
      'fr',
    ]);
  });

  it('refuse une page d’erreur', () => {
    expect(() => parseNews(feed('SEC'), '<html>Access Denied</html>', NOW)).toThrow('invalide');
  });
});

describe('annonces d’exchanges', () => {
  it('lit OKX et Bitget', () => {
    const pTime = String(NOW - 1000);
    const okx = {
      data: [{ details: [{ title: 'OKX to delist X', url: 'https://www.okx.com/help/x', pTime }] }],
    };
    expect(parseNews(feed('OKX'), JSON.stringify(okx), NOW)[0]).toMatchObject({
      source: 'OKX',
      time: NOW - 1000,
    });
    const bitget = {
      data: [
        {
          annTitle: 'Bitget announcement on suspending CFX withdrawals',
          annUrl: 'https://www.bitget.com/en/support/articles/1',
          cTime: pTime,
        },
      ],
    };
    expect(parseNews(feed('Bitget'), JSON.stringify(bitget), NOW)[0]?.categories).toEqual([
      'exchanges',
      'incident',
    ]);
  });
  it('refuse un format inattendu', () => {
    expect(() => parseNews(feed('OKX'), '{"code":"1"}', NOW)).toThrow('invalides');
    expect(() => parseNews(feed('Bitget'), '<html>', NOW)).toThrow('illisibles');
  });
});

it('n’utilise que des adresses HTTPS', () => {
  expect(NEWS_FEEDS.filter((f) => !f.url.startsWith('https://'))).toEqual([]);
});
