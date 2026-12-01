import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findExternalReferences, findMarkerFiles, findServerOnlyCode, inlineScriptHashes } from '../../../scripts/check-demo-build.mjs';
import { DEMO_MARKER } from '../marker';

// Reads the built demo (`yarn build:demo`). `yarn test:demo` sets REQUIRE_DEMO_OUTPUT so a missing build fails; a plain `yarn test`
// skips these when there is no build, as the other build-output tests do.
const dir = join(__dirname, '../../../build/demo/client');
const required = process.env.REQUIRE_DEMO_OUTPUT === '1';
const built = existsSync(join(dir, 'index.html'));
const run = required || built ? describe : describe.skip;

const everyFile = (base: string): string[] => readdirSync(base, { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? everyFile(join(base, entry.name)) : [join(base, entry.name)]));

run('the built demo', () => {
  it('exists when it is required', () => {
    expect(built).toBe(true);
  });

  it('holds the demo marker and nothing server-only or external', () => {
    expect(findMarkerFiles(dir, DEMO_MARKER).length).toBeGreaterThan(0);
    expect(findServerOnlyCode(dir)).toEqual([]);
    expect(findExternalReferences(dir)).toEqual([]);
  });

  it('writes the headers: connect-src is self, and every inline script has its hash', () => {
    const headers = readFileSync(join(dir, '_headers'), 'utf8');
    expect(headers).toContain("connect-src 'self'");
    expect(headers).toContain("frame-ancestors 'none'");
    expect(headers).toContain('X-Robots-Tag: noindex');
    const hashes = inlineScriptHashes(readFileSync(join(dir, 'index.html'), 'utf8'));
    expect(hashes.length).toBeGreaterThan(0);
    for (const hash of hashes) expect(headers).toContain(`'${hash}'`);
    expect(headers.split('\n').every(line => line.length <= 2000)).toBe(true);
  });

  it('answers every other path with the one page', () => {
    expect(readFileSync(join(dir, '_redirects'), 'utf8')).toBe('/* /index.html 200\n');
  });

  it('has no service worker and links no manifest', () => {
    expect(everyFile(dir).map(file => file.slice(dir.length + 1)).filter(file => /^sw\.js$|workbox/.test(file))).toEqual([]);
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).not.toMatch(/rel="manifest"/);
  });

  it('holds no real Auth0 value, only the dummy ones', () => {
    for (const file of everyFile(dir).filter(file => /\.(js|html)$/.test(file))) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/\.auth0\.com/);
    }
  });
});
