// Serves build/demo/client the way Cloudflare Pages will: the generated _headers are applied to every response, and any path that is not
// a file is answered with index.html (the _redirects rule).
import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? 'build/demo/client');
const port = Number(process.env.PORT ?? 5198);
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

// The same reading of _headers that Pages does, for the blocks this site writes: a path pattern, then indented "Name: value" lines.
function readHeaders() {
  const file = path.join(root, '_headers');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n\n').filter(Boolean).map(block => {
    const [pattern, ...lines] = block.split('\n');
    return { pattern: pattern.trim(), headers: lines.map(line => line.trim()).filter(Boolean).map(line => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]) };
  });
}

const rules = readHeaders();
const matches = (pattern, url) => pattern === '/*' || (pattern.endsWith('/*') && url.startsWith(pattern.slice(0, -1)));

http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost').pathname;
  let file = path.join(root, path.normalize(url));
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, 'index.html');
  const headers = { 'content-type': TYPES[path.extname(file)] ?? 'text/html' };
  for (const rule of rules) if (matches(rule.pattern, url)) for (const [name, value] of rule.headers) headers[name.toLowerCase()] = value;
  response.writeHead(200, headers);
  response.end(readFileSync(file));
}).listen(port, () => console.log(`Serving ${root} on http://localhost:${port}`));
