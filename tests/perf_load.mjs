// Loading and arriving models: bytes and seconds until the start, and how smooth the frames are while the other
// landmarks stream in (the real mode, load=bg). Phone emulation, CPU slowed four times. About a minute per run.
//   on a production build served on a port of its own (build it outside the project: a build inside makes open dev pages reload)
//   GAME_URL=http://127.0.0.1:4188/ node tests/perf_load.mjs [desktop] [q=<extra query>] [cpu=4]
import { chromium } from 'playwright-core';
const BASE = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(k + '=')) ?? `${k}=${d}`).slice(k.length + 1);
const desktop = args.includes('desktop');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const ctx = await browser.newContext(desktop ? { viewport: { width: 1600, height: 900 } } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.routeWebSocket(/.*/, () => {});
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt('cpu', 4)) });
  let bytes = 0;
  cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
  const t0 = Date.now();
  await page.goto(`${BASE}?${new URLSearchParams({ q: desktop ? 'high' : 'medium', w: 'clear', freeze: '1', load: 'bg', ...Object.fromEntries(new URLSearchParams(opt('q', ''))) })}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000, polling: 50 });
  const ready = (Date.now() - t0) / 1000;
  const first = bytes;
  const r = await page.evaluate(() => new Promise((done) => {
    const g = window.__game;
    const d = [];
    let last = performance.now();
    const start = last;
    let settledAt = 0;
    const f = () => {
      const n = performance.now();
      d.push(n - last);
      last = n;
      const ok = g.heroes.settled && (g.heroes.merged?.settled ?? true);
      if (ok && !settledAt) settledAt = n;
      if ((settledAt && n - settledAt > 4000) || n - start > 80000) {
        const s = [...d].sort((a, b) => a - b);
        const tail = d.slice(-60);
        done({ settled: settledAt ? (settledAt - start) / 1000 : null, frames: d.length, p50: s[s.length >> 1], p99: s[Math.floor(s.length * 0.99)], max: s[s.length - 1], over50: d.filter((v) => v > 50).length, over100: d.filter((v) => v > 100).length, fps: 60000 / tail.reduce((a, b) => a + b, 0), calls: g.renderer.info.render.calls, merged: g.heroes.merged?.stats?.(), heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), gl: g.renderer.info.memory });
      } else requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }));
  const n = (v) => (v == null ? '-' : (+v).toFixed(1));
  console.log(`${desktop ? 'desktop' : 'phone'} cpu/${opt('cpu', 4)} ${opt('q', '')}: ready ${n(ready)} s, ${(first / 1e6).toFixed(2)} MB before the start; everything in after another ${n(r.settled)} s, ${(bytes / 1e6).toFixed(2)} MB in all`);
  console.log(`  frames while models arrive: median ${n(r.p50)} ms, 99th ${n(r.p99)} ms, longest ${n(r.max)} ms, ${r.over50} over 50 ms, ${r.over100} over 100 ms of ${r.frames}; at the end ${n(r.fps)} fps, ${r.calls} calls; heap ${r.heapMB} MB; ${JSON.stringify(r.merged)} ${JSON.stringify(r.gl)}`);
  if (errs.length) console.log('errors: ' + [...new Set(errs)].slice(0, 5).join(' | '));
} finally {
  await browser.close();
}
