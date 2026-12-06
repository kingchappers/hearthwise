import { describe, expect, it } from 'vitest';
import {
  cacheControlFor,
  contentTypeFor,
  INVALIDATION_PATHS,
  planPrune,
  planUploads,
  runSmokeChecks,
  type SmokeFetch,
} from '../../../scripts/deploy-site.mjs';

const FILES = [
  'index.html',
  'index.js',
  'csp.json',
  'config.json',
  'sw.js',
  'manifest.webmanifest',
  'favicon.ico',
  'favicon.svg',
  'apple-touch-icon.png',
  'assets/index-abc12345.js',
  'assets/index-abc12345.css',
  'assets/font-1.woff2',
  'icons/icon-192.png',
  'about/home-phone-light.webp',
  'splash/phone.png',
];

describe('cacheControlFor', () => {
  it('makes hashed assets immutable for a year', () => {
    expect(cacheControlFor('assets/index-abc12345.js')).toBe('public, max-age=31536000, immutable');
  });

  it.each(['icons/icon-192.png', 'about/home-phone-light.webp'])('gives %s a one-day cache', key => {
    expect(cacheControlFor(key)).toBe('public, max-age=86400');
  });

  it.each(['index.html', 'sw.js', 'manifest.webmanifest', 'config.json', 'favicon.ico', 'splash/phone.png'])(
    'makes %s revalidate every time, so a new version is seen at once',
    key => {
      expect(cacheControlFor(key)).toBe('no-cache');
    },
  );
});

describe('contentTypeFor', () => {
  it.each([
    ['index.html', 'text/html'],
    ['assets/a.js', 'application/javascript'],
    ['assets/a.css', 'text/css'],
    ['config.json', 'application/json'],
    ['favicon.svg', 'image/svg+xml'],
    ['manifest.webmanifest', 'application/manifest+json'],
    ['icons/icon.png', 'image/png'],
    ['about/a.webp', 'image/webp'],
    ['favicon.ico', 'image/x-icon'],
    ['assets/font.woff2', 'font/woff2'],
    ['assets/unknown.xyz', 'application/octet-stream'],
  ])('types %s as %s, so S3 does not guess', (key, type) => {
    expect(contentTypeFor(key)).toBe(type);
  });
});

describe('planUploads', () => {
  const plan = planUploads(FILES);
  const keys = plan.map(entry => entry.key);

  it('never uploads the Lambda handler or the policy settings file', () => {
    expect(keys).not.toContain('index.js');
    expect(keys).not.toContain('csp.json');
  });

  it('uploads every other file once', () => {
    expect([...keys].sort()).toEqual(FILES.filter(file => file !== 'index.js' && file !== 'csp.json').sort());
  });

  it('puts every hashed asset before any file that refers to it', () => {
    const lastAsset = Math.max(...keys.map((key, index) => (key.startsWith('assets/') ? index : -1)));
    const firstOther = keys.findIndex(key => !key.startsWith('assets/'));
    expect(lastAsset).toBeLessThan(firstOther);
  });

  it('puts index.html last, so no page is live before what it loads', () => {
    expect(keys[keys.length - 1]).toBe('index.html');
  });

  it('puts the service worker, manifest and config after the other files', () => {
    const entry = ['config.json', 'manifest.webmanifest', 'sw.js'].map(key => keys.indexOf(key));
    const rest = ['favicon.ico', 'icons/icon-192.png', 'about/home-phone-light.webp', 'splash/phone.png'].map(key => keys.indexOf(key));
    expect(Math.min(...entry)).toBeGreaterThan(Math.max(...rest));
  });

  it('gives each entry the cache control and content type for its key', () => {
    const asset = plan.find(entry => entry.key === 'assets/index-abc12345.js');
    expect(asset).toEqual({ key: 'assets/index-abc12345.js', cacheControl: 'public, max-age=31536000, immutable', contentType: 'application/javascript' });
    const config = plan.find(entry => entry.key === 'config.json');
    expect(config).toEqual({ key: 'config.json', cacheControl: 'no-cache', contentType: 'application/json' });
  });

  it('is the same for the same files in a different order', () => {
    expect(planUploads([...FILES].reverse())).toEqual(plan);
  });

  it('turns Windows separators into S3 keys', () => {
    expect(planUploads(['assets\\a.js', 'index.html']).map(entry => entry.key)).toEqual(['assets/a.js', 'index.html']);
  });
});

describe('planPrune', () => {
  const NOW = Date.parse('2026-12-31T00:00:00Z');
  const DAY = 24 * 60 * 60 * 1000;
  const aged = (key: string, days: number): { key: string; lastModified: string } => ({ key, lastModified: new Date(NOW - days * DAY).toISOString() });
  const current = ['index.html', 'assets/new-1.js'];

  it('removes a file the current build no longer has once it is older than 30 days', () => {
    expect(planPrune([aged('assets/old-1.js', 31)], current, NOW)).toEqual(['assets/old-1.js']);
  });

  it('keeps an old build\'s file for 30 days, because open tabs and installed service workers still ask for it', () => {
    expect(planPrune([aged('assets/old-1.js', 29), aged('assets/old-2.js', 1)], current, NOW)).toEqual([]);
  });

  it('never removes a file the current build has, however old, so a site nobody has deployed to for months stays up', () => {
    expect(planPrune([aged('index.html', 400), aged('assets/new-1.js', 400)], current, NOW)).toEqual([]);
  });

  it('removes nothing at all when the current build is empty, so a broken build cannot empty the bucket', () => {
    expect(planPrune([aged('assets/old-1.js', 400), aged('index.html', 400)], [], NOW)).toEqual([]);
  });

  it('removes only the old files that are not current, from a mixed list', () => {
    const existing = [aged('index.html', 400), aged('assets/new-1.js', 2), aged('assets/old-1.js', 90), aged('assets/old-2.js', 5)];
    expect(planPrune(existing, current, NOW)).toEqual(['assets/old-1.js']);
  });

  it('does not remove a file whose age it cannot read', () => {
    expect(planPrune([{ key: 'assets/odd.js', lastModified: 'not a date' }], current, NOW)).toEqual([]);
  });
});

describe('INVALIDATION_PATHS', () => {
  it('is one path, so it costs one of the 1,000 free paths a month', () => {
    expect(INVALIDATION_PATHS).toEqual(['/*']);
  });
});

describe('runSmokeChecks', () => {
  const SECURITY = {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
    'referrer-policy': 'strict-origin-when-cross-origin',
  };

  interface Reply {
    status: number;
    headers?: Record<string, string>;
    body?: string;
  }

  // A fake site that behaves as the front door should. A test overrides one reply to break one rule.
  function site(overrides: Record<string, Reply> = {}): SmokeFetch {
    const replies: Record<string, Reply> = {
      '/': { status: 200, headers: { ...SECURITY, 'content-type': 'text/html', 'cache-control': 'no-cache', 'content-security-policy-report-only': "default-src 'self'" }, body: '<html></html>' },
      '/transactions': { status: 200, headers: { ...SECURITY, 'content-type': 'text/html', 'content-security-policy-report-only': "default-src 'self'" }, body: '<html></html>' },
      '/assets/index-abc12345.js': { status: 200, headers: { ...SECURITY, 'content-type': 'application/javascript', 'cache-control': 'public, max-age=31536000, immutable' }, body: '' },
      '/assets/__smoke-missing__.js': { status: 404, headers: { 'content-type': 'application/xml' }, body: '' },
      '/api/__smoke__': { status: 401, headers: { 'content-type': 'application/json' }, body: '{"message":"Unauthorized"}' },
      '/config.json': { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-cache' }, body: '{"auth":"auth0","domain":"x.auth0.com","clientId":"abc","audience":"api"}' },
      ...overrides,
    };
    return async (path: string) => {
      const reply = replies[path];
      if (!reply) throw new Error(`unexpected request for ${path}`);
      return { status: reply.status, headers: new Headers(reply.headers ?? {}), text: async () => reply.body ?? '' };
    };
  }

  const options = { assetPath: '/assets/index-abc12345.js' };
  const failed = (results: { name: string; ok: boolean }[]): string[] => results.filter(result => !result.ok).map(result => result.name);

  it('passes when the site behaves as designed', async () => {
    expect(failed(await runSmokeChecks(site(), options))).toEqual([]);
  });

  it('fails when the page lacks a security header', async () => {
    const results = await runSmokeChecks(
      site({ '/': { status: 200, headers: { 'content-type': 'text/html', 'cache-control': 'no-cache' }, body: '' } }),
      options,
    );
    expect(failed(results)).toContain('the page has the security headers and the content security policy');
  });

  it('fails when the page lacks the content security policy', async () => {
    const results = await runSmokeChecks(
      site({ '/': { status: 200, headers: { ...SECURITY, 'content-type': 'text/html', 'cache-control': 'no-cache' }, body: '' } }),
      options,
    );
    expect(failed(results)).toContain('the page has the security headers and the content security policy');
  });

  it('fails when a deep link is not answered with the app', async () => {
    const results = await runSmokeChecks(site({ '/transactions': { status: 404, headers: { 'content-type': 'text/html' } } }), options);
    expect(failed(results)).toContain('a deep link is answered with the app');
  });

  it('fails when a missing file is answered with the app instead of 404', async () => {
    const results = await runSmokeChecks(
      site({ '/assets/__smoke-missing__.js': { status: 200, headers: { 'content-type': 'text/html' }, body: '<html></html>' } }),
      options,
    );
    expect(failed(results)).toContain('a missing file is a 404');
  });

  it('fails when the API path is answered with HTML, which means it never reached the API', async () => {
    const results = await runSmokeChecks(site({ '/api/__smoke__': { status: 200, headers: { 'content-type': 'text/html' }, body: '<html></html>' } }), options);
    expect(failed(results)).toContain('the API path reaches the API and answers JSON');
  });

  it('fails when the config can be cached', async () => {
    const results = await runSmokeChecks(
      site({ '/config.json': { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' }, body: '{"auth":"auth0"}' } }),
      options,
    );
    expect(failed(results)).toContain('config.json is fresh and holds no private key');
  });

  it.each(['vapidPrivateKey', 'privateKey', 'clientSecret', 'secret'])('fails when the config has a field called %s', async key => {
    const results = await runSmokeChecks(
      site({ '/config.json': { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-cache' }, body: JSON.stringify({ [key]: 'x' }) } }),
      options,
    );
    expect(failed(results)).toContain('config.json is fresh and holds no private key');
  });

  it('fails when a hashed asset is not immutable', async () => {
    const results = await runSmokeChecks(
      site({ '/assets/index-abc12345.js': { status: 200, headers: { 'content-type': 'application/javascript', 'cache-control': 'no-cache' } } }),
      options,
    );
    expect(failed(results)).toContain('a hashed asset is cached for a year');
  });

  it('reports a request that cannot be made as a failed check, not a crash', async () => {
    const broken: SmokeFetch = async () => {
      throw new Error('network down');
    };
    const results = await runSmokeChecks(broken, options);
    expect(failed(results).length).toBe(results.length);
    expect(results[0].detail).toContain('network down');
  });
});
