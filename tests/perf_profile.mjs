// Where a phone's processor time goes: a CPU profile with the processor slowed down, by system and by function.
//   node tests/perf_profile.mjs [view] [q=low|medium] [cpu=4] [walk] [x=<extra query>]
import { chromium } from 'playwright-core';
import { BASE, sleep } from './lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(k + '=')) ?? `${k}=${d}`).slice(k.length + 1);
const AT = { sac: [-190, -190], lawns: [0, 40], a_street: [-95, -18.7], spine_west: [500.5, -149.2], library_lawn: [258, -30] };
const at = AT[args.find((a) => a in AT) ?? 'lawns'];
const rate = Number(opt('cpu', '4'));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const page = await ctx.newPage();
  await page.routeWebSocket(/.*/, () => {});
  await page.goto(`${BASE}?load=all&freeze=1&w=clear&q=${opt('q', 'low')}&t=10&${opt('x', '')}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 180000 });
  await page.evaluate(([x, z]) => { const g = window.__game; g.bot.teleport(x, z, undefined, Math.PI); g.follow.snapBehind(Math.PI); }, at);
  await page.waitForFunction(() => window.__game.heroes.settled && (window.__game.heroes.merged?.settled ?? true), null, { timeout: 120000 });
  await sleep(2000);
  if (args.includes("stats")) console.log(await page.evaluate(() => { const by = {}; for (const c of window.__game.scene.children) { let n = 0, a = 0; c.traverse((o) => { n++; if (o.matrixAutoUpdate) a++; }); by[c.name || c.type] = [n, a]; } return Object.entries(by).sort((x, y) => y[1][0] - x[1][0]).slice(0, 14).map((e) => e.join(" ")).join(" | "); }));
  // time per system: update, late, fixed; plus the physics step and the drawing
  await page.evaluate(() => {
    const g = window.__game;
    const T = (window.T = { by: {}, frames: 0, steps: 0 });
    const wrap = (o, k, name) => {
      const f = o[k];
      if (typeof f !== 'function') return;
      o[k] = function (...a) {
        const t = performance.now();
        const r = f.apply(this, a);
        T.by[name] = (T.by[name] ?? 0) + performance.now() - t;
        return r;
      };
    };
    g.systems.forEach((s, i) => {
      const n = s.name ?? (s.constructor?.name && s.constructor.name !== 'Object' ? s.constructor.name : String(s.update ?? s.fixedUpdate ?? s.lateUpdate).slice(0, 60).replace(/\s+/g, ' '));
      for (const k of ['update', 'fixedUpdate', 'lateUpdate']) wrap(s, k, `${i} ${n} ${k}`);
    });
    wrap(g.physics, 'step', 'PHYSICS step');
    wrap(g.renderer, 'render', 'DRAW');
    const st = g.physics.step;
    g.physics.step = function () { T.steps++; return st.call(this); };
    const tk = g.tick.bind(g);
    g.tick = () => { const t = performance.now(); tk(); T.frames++; T.all = (T.all ?? 0) + performance.now() - t; };
  });
  const cdp = await ctx.newCDPSession(page);
  console.log('fixed colliders and bodies:', await page.evaluate(() => [window.__game.physics.world.colliders.len(), window.__game.physics.world.bodies.len()]));
  for (const [r, fixed] of [[1, false], [rate, false], [rate, true]]) {
    // the third time without Rapier's search for soft bodies after every step (this game has none)
    if (fixed) await page.evaluate(() => void (window.__game.physics.world.mapNewSoftBodies = () => {}));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: r });
    await sleep(500);
    await page.evaluate(() => { window.T.by = {}; window.T.frames = window.T.steps = window.T.all = 0; });
    if (r > 1 && !fixed) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); }
    await sleep(6000);
    const prof = r > 1 && !fixed ? (await cdp.send('Profiler.stop')).profile : null;
    const t = await page.evaluate(() => window.T);
    console.log(`\n== ${r}x slower${fixed ? ', without the soft body search' : ''}: ${(t.frames / 6).toFixed(0)} fps, ${(t.all / t.frames).toFixed(1)} ms a frame, ${(t.steps / t.frames).toFixed(1)} physics steps a frame`);
    for (const [k, v] of Object.entries(t.by).sort((a, b) => b[1] - a[1]).slice(0, 24)) console.log(`${(v / t.frames).toFixed(2).padStart(7)} ms  ${k}`);
    if (!prof) continue;
    const self = new Map();
    const id = new Map(prof.nodes.map((n) => [n.id, n]));
    prof.samples.forEach((s, i) => {
      const f = id.get(s).callFrame;
      const k = `${f.functionName || '(anonymous)'} ${f.url.replace(/^.*?\/\/[^/]*/, '').replace(/\?.*/, '')}:${f.lineNumber + 1}`;
      self.set(k, (self.get(k) ?? 0) + prof.timeDeltas[i]);
    });
    const sum = [...self.values()].reduce((a, b) => a + b, 0);
    console.log('self time');
    for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`${((100 * v) / sum).toFixed(1).padStart(6)} %  ${k}`);
  }
} finally {
  await browser.close();
}
