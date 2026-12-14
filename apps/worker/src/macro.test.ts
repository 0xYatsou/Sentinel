import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MacroCalendar } from '@sentinel/adapters/macro';
import { app } from './app.ts';
import type { Env } from './env.ts';

const env = { APP_ENV: 'local' } as Env;

const ICS = `BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Personal Income and Outlays\\, November 2026
DTSTART;VALUE=DATE-TIME:20261223T133000Z
END:VEVENT
END:VCALENDAR`;
const FED = JSON.stringify({
  events: [
    { type: 'FOMC', title: 'FOMC Minutes', month: '2026-12', days: '30', time: '2:00 p.m.' },
  ],
});

const upstream = (bea: () => Response, fed: () => Response) => {
  const mock = vi.fn(async (url: string) => (url.includes('bea.gov') ? bea() : fed()));
  vi.stubGlobal('fetch', mock);
  return mock;
};
const get = async () => {
  const res = await app.request('/api/macro/calendar?url=https://exemple.test/', {}, env);
  return { res, body: (await res.json()) as MacroCalendar };
};

describe('API /api/macro/calendar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-13T16:00:00Z'), toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('réunit BEA et Fed, sans jamais suivre un paramètre de l’utilisateur', async () => {
    const mock = upstream(
      () => new Response(ICS),
      () => new Response(FED),
    );
    const { res, body } = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('max-age');
    expect(body.events.map((e) => e.kind)).toEqual(['pce', 'minutes']);
    expect(body.failed).toEqual([]);
    expect(mock.mock.calls.map(([url]) => new URL(url).hostname).sort()).toEqual([
      'www.bea.gov',
      'www.federalreserve.gov',
    ]);
  });

  it('continue avec une seule source et ne met pas la réponse partielle en cache', async () => {
    upstream(
      () => new Response('Accès refusé', { status: 403 }),
      () => new Response(FED),
    );
    const { res, body } = await get();
    expect(body.events.map((e) => e.kind)).toEqual(['minutes']);
    expect(body.failed).toEqual(['BEA']);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('signale une panne complète sans inventer d’événement', async () => {
    upstream(
      () => {
        throw new Error('réseau');
      },
      () => new Response('<html>'),
    );
    const { body } = await get();
    expect(body).toEqual({ events: [], failed: ['BEA', 'Fed'] });
  });
});
