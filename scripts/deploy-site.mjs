// Usage: node scripts/deploy-site.mjs [--dir build/client] [--infra infra] [--dry-run]
//
// Run by the deploy job after `tofu apply`. It puts the built app into the front door's S3 bucket and makes CloudFront serve it:
//   1. uploads every file with the right Cache-Control and Content-Type (S3 keeps one of each per object),
//      hashed assets first and index.html last, so no page is live before the files it loads;
//   2. clears CloudFront's copies (one path, "/*", which counts as one of the 1,000 free paths a month);
//   3. checks the live site against the rules the app relies on, and exits 1 if one fails.
// A deploy never deletes what the last one needed: open tabs and installed service workers still ask for the previous version's
// hashed files. Once the live checks pass it removes files the current build does not have that are over 30 days old (planPrune).
// There is no age rule on the bucket itself: that would delete the live site after a month with no deploy.
//
// The bucket, distribution and address come from `tofu output`, never from the command line, so a mistyped name cannot send the
// app to another bucket. Only the pure parts are tested (src/infra/__tests__/deploySite.test.ts); the AWS calls are plain CLI calls.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// The compiled Lambda handler and the settings its policy was built from: neither is for browsers.
const NOT_UPLOADED = new Set(['index.js', 'csp.json']);
// Files a browser asks for before it knows which hashed files it needs. They are written after everything else.
const ENTRY_FILES = ['config.json', 'manifest.webmanifest', 'sw.js'];

export const INVALIDATION_PATHS = ['/*'];

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const ICON_CACHE = 'public, max-age=86400';
const NO_CACHE = 'no-cache';

// Same table as src/static/handler.ts, so the types do not change when the files move off Lambda.
const CONTENT_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export function cacheControlFor(key) {
  if (key.startsWith('assets/')) return IMMUTABLE_CACHE;
  if (key.startsWith('icons/') || key.startsWith('about/')) return ICON_CACHE;
  return NO_CACHE;
}

export function contentTypeFor(key) {
  const dot = key.lastIndexOf('.');
  const extension = dot > key.lastIndexOf('/') ? key.slice(dot).toLowerCase() : '';
  return CONTENT_TYPES[extension] ?? 'application/octet-stream';
}

function uploadGroup(key) {
  if (key.startsWith('assets/')) return 0;
  if (key === 'index.html') return 3;
  if (ENTRY_FILES.includes(key)) return 2;
  return 1;
}

export function planUploads(files) {
  return files
    .map(file => file.split('\\').join('/'))
    .filter(key => !NOT_UPLOADED.has(key))
    .sort((a, b) => uploadGroup(a) - uploadGroup(b) || (a < b ? -1 : a > b ? 1 : 0))
    .map(key => ({ key, cacheControl: cacheControlFor(key), contentType: contentTypeFor(key) }));
}

const PRUNE_AFTER_DAYS = 30;

// Which stored files to delete: those the current build does not have, once they are older than 30 days. Open tabs and installed
// service workers still ask for the previous version's hashed files, so those are kept for a month. A file the current build has is
// never deleted, however old, so a site that nobody has deployed to for months stays up. An empty current build deletes nothing,
// so a broken build cannot empty the bucket. A date that cannot be read counts as not old.
export function planPrune(existing, currentKeys, now) {
  if (currentKeys.length === 0) return [];
  const current = new Set(currentKeys);
  const cutoff = now - PRUNE_AFTER_DAYS * 24 * 60 * 60 * 1000;
  return existing
    .filter(({ key, lastModified }) => {
      const modified = Date.parse(lastModified);
      return !current.has(key) && Number.isFinite(modified) && modified < cutoff;
    })
    .map(({ key }) => key);
}

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'referrer-policy': 'strict-origin-when-cross-origin',
};
const PRIVATE_FIELD = /private|secret/i;

function hasPrivateField(value) {
  if (Array.isArray(value)) return value.some(hasPrivateField);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(([name, inner]) => PRIVATE_FIELD.test(name) || hasPrivateField(inner));
}

// `get` is `(path) => Promise<{ status, headers: Headers, text(): Promise<string> }>`. Each check is its own request, and a
// request that cannot be made fails that check with the reason, so one dead path never hides the others.
export async function runSmokeChecks(get, { assetPath }) {
  const checks = [
    [
      'the page has the security headers and the content security policy',
      async () => {
        const res = await get('/');
        if (res.status !== 200) return `status ${res.status}`;
        if (!(res.headers.get('content-type') ?? '').includes('text/html')) return 'not HTML';
        for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
          if (res.headers.get(name) !== value) return `${name} is ${res.headers.get(name) ?? 'missing'}`;
        }
        return res.headers.get('content-security-policy-report-only') ? null : 'no content-security-policy-report-only header';
      },
    ],
    [
      'a deep link is answered with the app',
      async () => {
        const res = await get('/transactions');
        if (res.status !== 200) return `status ${res.status}`;
        return (res.headers.get('content-type') ?? '').includes('text/html') ? null : 'not HTML';
      },
    ],
    [
      'a hashed asset is cached for a year',
      async () => {
        const res = await get(assetPath);
        if (res.status !== 200) return `status ${res.status}`;
        return (res.headers.get('cache-control') ?? '').includes('immutable') ? null : `cache-control is ${res.headers.get('cache-control') ?? 'missing'}`;
      },
    ],
    [
      'a missing file is a 404',
      async () => {
        const res = await get('/assets/__smoke-missing__.js');
        return res.status === 404 ? null : `status ${res.status}`;
      },
    ],
    [
      'the API path reaches the API and answers JSON',
      async () => {
        const res = await get('/api/__smoke__');
        if (![401, 403, 404].includes(res.status)) return `status ${res.status}`;
        return (res.headers.get('content-type') ?? '').includes('json') ? null : 'not JSON, so the request did not reach the API';
      },
    ],
    [
      'config.json is fresh and holds no private key',
      async () => {
        const res = await get('/config.json');
        if (res.status !== 200) return `status ${res.status}`;
        if (!(res.headers.get('cache-control') ?? '').includes('no-cache')) return `cache-control is ${res.headers.get('cache-control') ?? 'missing'}`;
        return hasPrivateField(JSON.parse(await res.text())) ? 'a field name mentions private or secret' : null;
      },
    ],
  ];

  const results = [];
  for (const [name, run] of checks) {
    try {
      const problem = await run();
      results.push({ name, ok: problem === null, detail: problem ?? 'ok' });
    } catch (error) {
      results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) });
    }
  }
  return results;
}

function listFiles(root, directory = root) {
  return readdirSync(directory).flatMap(name => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? listFiles(root, path) : [relative(root, path).split(sep).join('/')];
  });
}

function aws(args) {
  return execFileSync('aws', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
}

function tofuOutputs(infraDir) {
  const raw = JSON.parse(execFileSync('tofu', [`-chdir=${infraDir}`, 'output', '-json'], { encoding: 'utf8' }));
  const read = name => {
    const value = raw[name]?.value;
    if (typeof value !== 'string' || value === '') throw new Error(`tofu output ${name} is missing: has the front door been applied?`);
    return value;
  };
  return { bucket: read('site_bucket'), distributionId: read('distribution_id'), domain: read('distribution_domain') };
}

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index > 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

async function main() {
  const dir = option('--dir', 'build/client');
  const infraDir = option('--infra', 'infra');
  const dryRun = process.argv.includes('--dry-run');

  if (!existsSync(join(dir, 'index.html'))) {
    console.error(`Deploy site: ${dir}/index.html is missing. Run the build first.`);
    process.exit(2);
  }
  const uploads = planUploads(listFiles(dir));

  if (dryRun) {
    for (const entry of uploads) console.log(`${entry.key}  ${entry.contentType}  ${entry.cacheControl}`);
    return;
  }

  const { bucket, distributionId, domain } = tofuOutputs(infraDir);
  console.log(`Uploading ${uploads.length} files to s3://${bucket}`);
  for (const { key, cacheControl, contentType } of uploads) {
    aws(['s3', 'cp', join(dir, key), `s3://${bucket}/${key}`, '--cache-control', cacheControl, '--content-type', contentType, '--only-show-errors']);
  }

  console.log('Clearing the CloudFront cache');
  const invalidationId = aws(['cloudfront', 'create-invalidation', '--distribution-id', distributionId, '--paths', ...INVALIDATION_PATHS, '--query', 'Invalidation.Id', '--output', 'text']);
  aws(['cloudfront', 'wait', 'invalidation-completed', '--distribution-id', distributionId, '--id', invalidationId]);

  const assetPath = `/${uploads.find(entry => entry.key.startsWith('assets/') && entry.key.endsWith('.js'))?.key ?? 'assets/missing.js'}`;
  const results = await runSmokeChecks(async path => fetch(`https://${domain}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(10_000) }), { assetPath });
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'} ${result.name}${result.ok ? '' : `: ${result.detail}`}`);
  if (results.some(result => !result.ok)) process.exit(1);

  // Only after the live site has passed its checks, so a bad deploy never also removes what a rollback would need.
  const listing = aws(['s3api', 'list-objects-v2', '--bucket', bucket, '--query', 'Contents[].{key:Key,lastModified:LastModified}', '--output', 'json']);
  const stale = planPrune(JSON.parse(listing) ?? [], uploads.map(entry => entry.key), Date.now());
  for (const key of stale) aws(['s3', 'rm', `s3://${bucket}/${key}`, '--only-show-errors']);
  console.log(`Removed ${stale.length} files from builds older than ${PRUNE_AFTER_DAYS} days`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(`Deploy site failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
