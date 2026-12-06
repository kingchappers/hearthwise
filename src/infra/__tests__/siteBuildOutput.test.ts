import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCsp } from '../../static/handler';

// The front door's response headers policy takes its Content-Security-Policy from build/csp-report-only.txt, which the build writes
// with the same buildCsp the container uses. These need `yarn build`: `yarn test:build` sets REQUIRE_BUILD_OUTPUT so a missing
// output fails instead of being skipped, and CI runs it after the build.
const root = join(__dirname, '../../..');
const required = process.env.REQUIRE_BUILD_OUTPUT === '1';
const policyFile = join(root, 'build', 'csp-report-only.txt');
const built = existsSync(policyFile) && existsSync(join(root, 'build', 'client', 'index.html'));

describe.skipIf(!built && !required)('the content security policy file the front door reads', () => {
  it('exists after the build', () => {
    expect(existsSync(policyFile)).toBe(true);
  });

  it('is exactly what buildCsp makes from the built index.html and the Auth0 domain', () => {
    const indexHtml = readFileSync(join(root, 'build', 'client', 'index.html'), 'utf8');
    const { auth0Domain } = JSON.parse(readFileSync(join(root, 'build', 'client', 'csp.json'), 'utf8')) as { auth0Domain?: string };
    expect(readFileSync(policyFile, 'utf8')).toBe(buildCsp(indexHtml, auth0Domain));
  });

  it('is one line with no trailing newline, because it becomes a header value', () => {
    const policy = readFileSync(policyFile, 'utf8');
    expect(policy).not.toMatch(/[\r\n]/);
    expect(policy.length).toBeGreaterThan(0);
  });

  it('allows the inline scripts of the built page by hash', () => {
    const indexHtml = readFileSync(join(root, 'build', 'client', 'index.html'), 'utf8');
    const inline = [...indexHtml.matchAll(/<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)].filter(match => match[1].trim() !== '');
    const policy = readFileSync(policyFile, 'utf8');
    expect(policy.match(/'sha256-/g)?.length ?? 0).toBe(inline.length);
  });

  it('is never uploaded with the site: it sits beside build/client, not inside it', () => {
    expect(existsSync(join(root, 'build', 'client', 'csp-report-only.txt'))).toBe(false);
  });
});
