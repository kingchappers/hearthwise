import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDemoApi } from '../../../src/demo/api';
import { installDemoFetch, type FetchHost } from '../installFetch';

let host: FetchHost;
let passed: string[];

beforeEach(async () => {
  passed = [];
  host = {
    fetch: (async (input: RequestInfo | URL) => { passed.push(String(input instanceof Request ? input.url : input)); return new Response('original', { status: 200 }); }) as typeof fetch,
    location: { origin: 'https://demo.example', href: 'https://demo.example/plan' },
  };
  const api = createDemoApi();
  await api.seed({ timeZone: 'Europe/London' });
  installDemoFetch(api, host);
});

afterEach(() => vi.restoreAllMocks());

describe('the fetch takeover', () => {
  it('answers /config.json and /api/* from the in-page API, marked as from the demo', async () => {
    const config = await host.fetch('/config.json');
    expect(await config.json()).toEqual({ auth: 'local' });
    expect(config.headers.get('X-Demo')).toBe('hearthwise-demo-build');
    const tasks = await host.fetch('/api/hh/tasks');
    expect(tasks.status).toBe(200);
    expect(((await tasks.json()) as { tasks: unknown[] }).tasks).toHaveLength(6);
    expect(passed).toEqual([]);
  });

  it('answers a write with a body', async () => {
    const res = await host.fetch('/api/hh/items/00000000-0000-4000-8000-000000000001', {
      method: 'PUT', body: JSON.stringify({ mutationId: crypto.randomUUID(), text: 'Rice', textAt: Date.now() }), headers: { 'Content-Type': 'application/json' },
    });
    expect(res.status).toBe(200);
  });

  it('passes the demo\'s own static files through to the original fetch', async () => {
    await host.fetch('/assets/app.js');
    expect(passed).toEqual(['/assets/app.js']);
  });

  it('never answers a request to another origin', async () => {
    await host.fetch('https://other.example/api/hh/tasks');
    expect(passed).toEqual(['https://other.example/api/hh/tasks']);
  });

  it('answers the sign-in routes for the current person, and the "needs a real account" reply for the rest', async () => {
    expect(((await (await host.fetch('/api/auth/me')).json()) as { userId: string }).userId).toBe('demo|mara');
    const push = await host.fetch('/api/push/subscribe', { method: 'POST', body: '{}' });
    expect(push.status).toBe(501);
    expect(await push.json()).toMatchObject({ error: 'demo_unavailable' });
  });

  it('builds a response for a status that must have no body', async () => {
    const res = await host.fetch('/api/hh/items/nope', { method: 'DELETE' });
    expect([200, 204, 400, 404]).toContain(res.status);
  });
});
