// What makes the game stutter while the campus streams in: every stretch in which the processor was busy for longer
// than `over` ms, and the functions it was busy with. Use a build with readable names:
//   npx vite build --minify false --outDir <outside the project>     GAME_URL=<that build> node tests/perf_hitch.mjs [q=low] [cpu=4] [over=100] [x=<extra query>]
import { chromium } from 'playwright-core';
const BASE = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(k + '=')) ?? `${k}=${d}`).slice(k.length + 1);
const over = Number(opt('over', 100));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const page = await ctx.newPage();
  await page.routeWebSocket(/.*/, () => {});
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt('cpu', 4)) });
  await page.goto(`${BASE}?q=${opt('q', 'low')}&w=clear&freeze=1&load=bg&${opt('x', '')}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000, polling: 50 });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  await page.waitForFunction(() => window.__game.heroes.settled && (window.__game.heroes.merged?.settled ?? true), null, { timeout: 90000, polling: 500 });
  await page.waitForTimeout(3000);
  const { profile } = await cdp.send('Profiler.stop');
  const id = new Map(profile.nodes.map((n) => [n.id, n]));
  for (const n of profile.nodes) for (const c of n.children ?? []) id.get(c).up = n;
  const label = (n) => `${n.callFrame.functionName || 'anonymous'}:${n.callFrame.lineNumber + 1}`;
  const path = new Map();
  const names = (n) => {
    if (!path.has(n.id)) { const s = []; for (let p = n; p; p = p.up) if (!/^\((root|program)\)/.test(p.callFrame.functionName)) s.push(label(p)); path.set(n.id, s.reverse()); }
    return path.get(n.id);
  };
  // a frame: from one call of the game's tick to the next; busy stretches between idle samples
  const runs = [];
  let cur = null;
  let t = profile.startTime;
  profile.samples.forEach((s, i) => {
    t += profile.timeDeltas[i];
    const n = id.get(s);
    const dt = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    const st = names(n);
    const top = st[0] ?? '';
    if (n.callFrame.functionName === '(idle)') { cur = null; return; }
    if (!cur || (top !== cur.top && top && cur.top)) runs.push((cur = { at: (t - profile.startTime) / 1e6, ms: 0, top, by: new Map(), self: new Map() }));
    if (!cur.top) cur.top = top;
    cur.ms += dt;
    for (const k of new Set(st)) cur.by.set(k, (cur.by.get(k) ?? 0) + dt);
    const me = label(n);
    cur.self.set(me, (cur.self.get(me) ?? 0) + dt);
  });
  const long = runs.filter((r) => r.ms > over).sort((a, b) => b.ms - a.ms);
  console.log(`q=${opt('q', 'low')} cpu/${opt('cpu', 4)} ${opt('x', '')}: ${((Date.now() - t0) / 1000).toFixed(1)} s watched, ${long.length} stretches over ${over} ms, ${Math.round(long.reduce((a, r) => a + r.ms, 0))} ms together`);
  for (const r of long.slice(0, Number(opt('n', 14)))) {
    console.log(`\n${r.ms.toFixed(0)} ms at ${r.at.toFixed(1)} s`);
    console.log('   in    ' + [...r.by].filter(([, v]) => v > r.ms * 0.12).slice(0, 26).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' > '));
    console.log('   self  ' + [...r.self].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  }
} finally {
  await browser.close();
}
