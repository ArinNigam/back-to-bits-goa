// The big files may come from a second host (VITE_FILES_URL): every one of them does, none is downloaded twice,
// and the game still starts from its own copies when that host is down.
// Build first:  VITE_FILES_URL=http://127.0.0.1:4177 npx vite build --outDir tmp/files_dist
// Run:          node tests/files_host_check.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const DIR = path.resolve(process.env.DIR ?? 'tmp/files_dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const serve = (port, cors) => {
  const log = [];
  const s = http.createServer((q, r) => {
    const f = path.join(DIR, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (q.method === 'GET' && /^\/(models|data|physics)\//.test(q.url)) log.push(q.url);
    if (!f.startsWith(DIR) || !fs.existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'max-age=600', ...(cors ? { 'access-control-allow-origin': '*' } : {}) });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok({ log, close: () => { s.closeAllConnections(); s.close(); } })));
};
let bad = 0;
const check = (ok, what, more = '') => { console.log(ok ? 'ok  ' : 'FAIL', what, more); if (!ok) bad++; };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] });
try {
  for (const up of [true, false]) {
    const page_ = await serve(4176, false);
    const files = up ? await serve(4177, true) : null;
    const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const t = Date.now();
    await page.goto('http://127.0.0.1:4176/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /enter campus/i }).waitFor({ timeout: 40000 });
    await page.waitForTimeout(5000);
    const own = page_.log.filter((u) => !u.includes('lines.json'));
    if (up) {
      check(files.log.length > 8, 'big files come from the files host', `${files.log.length} files, ready in ${Date.now() - t - 5000} ms`);
      check(own.length === 0, 'and none from the page host', own.join(' '));
      const twice = files.log.filter((u, i, a) => a.indexOf(u) !== i);
      check(!twice.length, 'none is downloaded twice', twice.join(' '));
    } else check(own.length > 8, 'files host down: the game starts from its own copies', `${own.length} files, ready in ${Date.now() - t - 5000} ms`);
    check(!errors.length, 'no page errors', errors.join(' | '));
    await ctx.close();
    page_.close();
    files?.close();
  }
} finally {
  await browser.close();
}
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
