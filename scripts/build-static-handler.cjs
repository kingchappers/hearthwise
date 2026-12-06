const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const tmpDir = path.join(root, 'build/static-handler');
const target = path.join(root, 'build/client/index.js');

fs.rmSync(tmpDir, { recursive: true, force: true });

console.log('Compiling static handler...');
execSync(
  'tsc src/static/handler.ts --outDir build/static-handler --module commonjs --skipLibCheck --strict --target es2020 --esModuleInterop',
  { cwd: root, stdio: 'inherit' }
);

// Lambda loads build/client/index.js, so the compiled single file replaces it.
fs.copyFileSync(path.join(tmpDir, 'handler.js'), target);
// The package is "type": "module", so a .js file is read as an ES module; the copy as .cjs is read as the CommonJS it is.
fs.copyFileSync(path.join(tmpDir, 'handler.js'), path.join(tmpDir, 'handler.cjs'));
const { buildCsp } = require(path.join(tmpDir, 'handler.cjs'));
fs.rmSync(tmpDir, { recursive: true, force: true });

const auth0Domain = (process.env.VITE_AUTH0_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
fs.writeFileSync(path.join(root, 'build/client/csp.json'), JSON.stringify({ auth0Domain }) + '\n');

// The CloudFront front door sends this policy as a header (infra/cdn.tf reads the file). It is built here, from the page that was
// just built, by the same function the container uses. It sits beside build/client, not inside it, so it is never uploaded.
// The value becomes an HTTP header, so it has no newline.
fs.writeFileSync(
  path.join(root, 'build/csp-report-only.txt'),
  buildCsp(fs.readFileSync(path.join(root, 'build/client/index.html'), 'utf8'), auth0Domain || undefined),
);

// One frontend build serves both deployments, so the login mode and Auth0 values are read at runtime from /config.json.
const runtimeConfig = {
  auth: 'auth0',
  domain: auth0Domain,
  clientId: process.env.VITE_AUTH0_CLIENT_ID || '',
  audience: process.env.VITE_AUTH0_AUDIENCE || '',
};
// The public half of the push key only: it is meant to be seen by the browser. The private half is never read here.
if (process.env.VAPID_PUBLIC_KEY) runtimeConfig.vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
fs.writeFileSync(path.join(root, 'build/client/config.json'), JSON.stringify(runtimeConfig) + '\n');
if (auth0Domain === '') {
  console.warn('VITE_AUTH0_DOMAIN is not set; the content security policy will not allow Auth0.');
}

console.log('✓ Static handler compiled to build/client/index.js');
