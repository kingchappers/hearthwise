import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

// infra/cdn/app-shell.js runs on CloudFront as a viewer-request function. It is loaded here the way CloudFront loads it: a
// script that defines `handler(event)`. The static handler (src/static/handler.ts) is the specification: a path it answers with
// the app shell must be rewritten to /index.html, and a path it answers with 404 must be left alone so S3 answers 404.
const SOURCE = readFileSync(join(__dirname, '..', '..', '..', 'infra', 'cdn', 'app-shell.js'), 'utf8');

interface CloudFrontRequest {
  uri: string;
  method: string;
  querystring: Record<string, { value: string }>;
  headers: Record<string, { value: string }>;
}

function rewrite(uri: string): string {
  const context = vm.createContext({});
  vm.runInContext(SOURCE, context);
  const request: CloudFrontRequest = { uri, method: 'GET', querystring: {}, headers: {} };
  const result = (context as { handler: (event: { request: CloudFrontRequest }) => CloudFrontRequest }).handler({ request });
  return result.uri;
}

// What the static handler does for a path with no matching file (there is no index.html below the root, so a path ending in "/"
// is also the shell): a last segment with an extension is a missing file, anything else is the app.
function expected(uri: string): string {
  if (uri.endsWith('/')) return '/index.html';
  return extname(uri) === '' ? '/index.html' : uri;
}

describe('the app shell function (infra/cdn/app-shell.js)', () => {
  it.each(['/', '/transactions', '/join', '/plan/projects/abc123', '/icons', '/icons/', '/assets/nope', '/a/b/c/d'])(
    'answers the client-side route %s with the app shell',
    uri => {
      expect(rewrite(uri)).toBe('/index.html');
    },
  );

  it.each([
    '/index.html',
    '/sw.js',
    '/manifest.webmanifest',
    '/config.json',
    '/favicon.ico',
    '/assets/index-abc12345.js',
    '/icons/icon-192.png',
    '/about/home-phone-light.webp',
    '/missing-worker.js',
    '/icons/missing.png',
  ])('leaves the file path %s alone', uri => {
    expect(rewrite(uri)).toBe(uri);
  });

  it('treats a file name with a dot only at the start as a route, as the static handler does', () => {
    expect(rewrite('/.hidden')).toBe('/index.html');
  });

  it('treats a trailing dot as an extension, as the static handler does', () => {
    expect(rewrite('/x.')).toBe('/x.');
  });

  it('only looks at the last segment, so a dot in a folder name does not make a route a file', () => {
    expect(rewrite('/v1.2/settings')).toBe('/index.html');
    expect(rewrite('/v1.2/app.js')).toBe('/v1.2/app.js');
  });

  it('serves a path below a file name as the app, as the static handler does', () => {
    expect(rewrite('/index.html/foo')).toBe('/index.html');
  });

  it('answers an overlong segment without an extension with the app, and one with an extension with 404', () => {
    expect(rewrite('/' + 'a'.repeat(300))).toBe('/index.html');
    expect(rewrite('/x.' + 'a'.repeat(300))).toBe('/x.' + 'a'.repeat(300));
  });

  it('keeps the query string, the method and the headers as they were', () => {
    const context = vm.createContext({});
    vm.runInContext(SOURCE, context);
    const request: CloudFrontRequest = {
      uri: '/transactions',
      method: 'GET',
      querystring: { page: { value: '2' } },
      headers: { host: { value: 'hearthwise.scgrid.xyz' } },
    };
    const result = (context as { handler: (event: { request: CloudFrontRequest }) => CloudFrontRequest }).handler({ request });
    expect(result.uri).toBe('/index.html');
    expect(result.querystring).toEqual({ page: { value: '2' } });
    expect(result.method).toBe('GET');
    expect(result.headers).toEqual({ host: { value: 'hearthwise.scgrid.xyz' } });
  });

  it('never touches /api, which has its own behaviour and never reaches this function', () => {
    // The distribution attaches this function to the default behaviour only. Pin the source so nobody adds an /api rule here.
    expect(SOURCE).not.toContain('/api');
  });

  it('agrees with the static handler\'s rule on every path in a spread of shapes', () => {
    const paths = ['/', '/a', '/a/', '/a.b', '/a.b/', '/a/b.c', '/.x', '/a/.x', '/a/b.', '/..', '/a..b', '/a.b.c', '/%E2%9C%93', '/ü', '/a b'];
    for (const uri of paths) {
      if (uri === '/..') continue; // CloudFront resolves dot segments before a function sees the path
      expect(rewrite(uri), uri).toBe(expected(uri));
    }
  });
});
