import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createRouter } from '../api/router';
import { setStore } from '../store';
import { MemoryStore } from '../store/memory';
import { DEMO_MARKER } from './marker';
import { PEOPLE, type PersonKey } from './people';
import { registerDemoRoutes } from './routes';
import { seedDemo, type SeedOptions } from './seed';

export interface DemoResponse {
  status: number;
  headers: Record<string, string>;
  body?: string;
}

const BASE = 'http://demo.invalid';

const reply = (status: number, body: object): DemoResponse => ({
  status,
  headers: { 'Content-Type': 'application/json', 'X-Demo': DEMO_MARKER },
  body: JSON.stringify(body),
});

function buildEvent(method: string, target: URL, body?: string): APIGatewayProxyEventV2 {
  const query: Record<string, string> = {};
  target.searchParams.forEach((value, name) => { query[name] = value; });
  return {
    version: '2.0',
    routeKey: `${method} /api/{proxy+}`,
    rawPath: target.pathname,
    rawQueryString: target.search.slice(1),
    headers: {},
    queryStringParameters: Object.keys(query).length > 0 ? query : undefined,
    body,
    isBase64Encoded: false,
    requestContext: { http: { method, path: '/api/{proxy+}', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: '' } },
  } as unknown as APIGatewayProxyEventV2;
}

// Feed writes need the network and a key, and push needs the push service. Neither can run in a browser.
const needsRealAccount = (method: string, path: string): boolean =>
  path.startsWith('/api/push') || path.startsWith('/api/auth/') || (path.startsWith('/api/hh/calendar/feeds') && method !== 'GET');

export function createDemoApi() {
  setStore(new MemoryStore());
  const router = createRouter();
  registerDemoRoutes(router);
  let current: PersonKey = 'mara';
  let pending = 0;

  async function dispatchAs(userId: string, method: string, url: string, body?: string): Promise<DemoResponse> {
    const target = new URL(url, BASE);
    pending += 1;
    try {
      const result = await router.dispatch(buildEvent(method, target, body), userId);
      const headers = Object.fromEntries(Object.entries(result.headers ?? {}).map(([name, value]) => [name, String(value)]));
      return { status: result.statusCode, headers: { ...headers, 'X-Demo': DEMO_MARKER }, body: result.body };
    } finally {
      pending -= 1;
    }
  }

  async function handle(method: string, url: string, body?: string): Promise<DemoResponse> {
    const path = new URL(url, BASE).pathname;
    if (path === '/config.json') return reply(200, { auth: 'local' });
    if (path === '/api/auth/me') return reply(200, { userId: PEOPLE[current].userId, email: PEOPLE[current].email, displayName: PEOPLE[current].displayName });
    if (path === '/api/auth/status') return reply(200, { setupRequired: false });
    if (needsRealAccount(method, path)) return reply(501, { error: 'demo_unavailable' });
    return dispatchAs(PEOPLE[current].userId, method, url, body);
  }

  return {
    handles: (pathname: string): boolean => pathname === '/config.json' || pathname.startsWith('/api/'),
    handle,
    sendAs: (userId: string, method: string, url: string, body?: unknown): Promise<DemoResponse> =>
      dispatchAs(userId, method, url, body === undefined ? undefined : JSON.stringify(body)),
    seed: (options?: SeedOptions): Promise<void> => seedDemo((userId, method, url, body) => dispatchAs(userId, method, url, body === undefined ? undefined : JSON.stringify(body)), options),
    person: (): PersonKey => current,
    setPerson: (key: PersonKey): void => { current = key; },
    inFlight: (): number => pending,
  };
}

export type DemoApi = ReturnType<typeof createDemoApi>;
