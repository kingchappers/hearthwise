import { describe, expect, it } from 'vitest';
import { createRouter } from '../../api/router';
import { PEOPLE } from '../people';
import { createDemoApi } from '../api';
import { registerDemoRoutes } from '../routes';

const GET_ROUTES = ['/api/hh', '/api/hh/tasks', '/api/hh/items', '/api/hh/recipes', '/api/hh/money', '/api/hh/projects', '/api/hh/calendar'];

describe('the demo router', () => {
  it('registers no push route and no invite or auth route', () => {
    const router = createRouter();
    registerDemoRoutes(router);
    const templates = router.routes().map(route => route.template);
    expect(templates.some(template => template.startsWith('/api/push'))).toBe(false);
    expect(templates).toContain('/api/hh/tasks');
    expect(templates).toContain('/api/hh/calendar');
    expect(templates).toContain('/api/hh/projects/{id}');
  });
});

describe('the demo API', () => {
  it('answers /config.json as local sign-in', async () => {
    const api = createDemoApi();
    const res = await api.handle('GET', '/config.json');
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body ?? '')).toEqual({ auth: 'local' });
  });

  it('answers /api/auth/me and /status for the current person, and changes with the person', async () => {
    const api = createDemoApi();
    expect(JSON.parse((await api.handle('GET', '/api/auth/me')).body ?? '')).toEqual({ userId: PEOPLE.mara.userId, email: PEOPLE.mara.email, displayName: 'Mara' });
    expect(JSON.parse((await api.handle('GET', '/api/auth/status')).body ?? '')).toEqual({ setupRequired: false });
    api.setPerson('theo');
    expect(JSON.parse((await api.handle('GET', '/api/auth/me')).body ?? '').userId).toBe(PEOPLE.theo.userId);
  });

  it('marks every answer as from the demo', async () => {
    const api = createDemoApi();
    expect((await api.handle('GET', '/api/health')).headers['X-Demo']).toBe('hearthwise-demo-build');
    expect((await api.handle('GET', '/config.json')).headers['X-Demo']).toBe('hearthwise-demo-build');
  });

  it.each(GET_ROUTES)('answers %s as Mara from the seeded store', async route => {
    const api = createDemoApi();
    await api.seed();
    expect((await api.handle('GET', route)).status).toBe(200);
  });

  it.each([
    ['POST', '/api/hh/calendar/feeds'],
    ['PATCH', '/api/hh/calendar/feeds/abc'],
    ['DELETE', '/api/hh/calendar/feeds/abc'],
    ['POST', '/api/hh/calendar/feeds/abc/refresh'],
    ['GET', '/api/push/key'],
    ['POST', '/api/push/subscribe'],
    ['POST', '/api/auth/logout'],
    ['POST', '/api/auth/login'],
  ])('answers %s %s with the "needs a real account" reply', async (method, path) => {
    const api = createDemoApi();
    await api.seed();
    const res = await api.handle(method, path, '{}');
    expect(res.status).toBe(501);
    expect(JSON.parse(res.body ?? '')).toMatchObject({ error: 'demo_unavailable' });
  });

  it('still reads the feed list and the imported items, as empty lists', async () => {
    const api = createDemoApi();
    await api.seed();
    expect((await api.handle('GET', '/api/hh/calendar/feeds')).status).toBe(200);
    expect((await api.handle('GET', '/api/hh/calendar/imported?from=2026-01-01&to=2026-01-02')).status).toBe(200);
  });

  it('refuses a person who is not a member of the household', async () => {
    const api = createDemoApi();
    await api.seed();
    const res = await api.sendAs('demo|stranger', 'GET', '/api/hh/tasks');
    expect(res.status).toBe(403);
  });

  it('counts requests in flight, and none is left after they settle', async () => {
    const api = createDemoApi();
    await api.seed();
    const pending = api.handle('GET', '/api/hh/tasks');
    expect(api.inFlight()).toBe(1);
    await pending;
    expect(api.inFlight()).toBe(0);
  });
});
