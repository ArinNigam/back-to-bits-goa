// The New Academic Block on foot: every stair, verandah, bridge and room, then the labs, the doubts and prom night.
//   node tests/nab_check.mjs [walk] [use] [prom]        SHOTS=1 for pictures
import { launch, openGame, sleep } from './lib.mjs';
const asked = process.argv.slice(2);
const run = (p) => !asked.length || asked.includes(p);
const fails = [];
const ok = (c, what, d = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${what}${d ? '  ' + d : ''}`); if (!c) fails.push(what); };
const G = -3.15, F1 = 0.45, F2 = 4.05, F3 = 7.65;
// local plan points of blender/nab.py: x, y, floor. First point = teleport.
const north = (s) => {
  const X = (x) => (s > 0 ? x : 2 - x);
  const f = s > 0 ? [-12.9 + 1.8, -5.7 - 1.8] : [15 - 1.9 , 7.6 + 1.9];
  const st = (z) => [[f[0], 21, z], [f[0], 26.4, z + 1.8], [f[1], 26.4, z + 1.8], [f[1], 21, z + 3.6]];
  const ct = s > 0 ? -11.6 : 13.9;
  return {
    'garden to first floor by the stair': [[1, 56, -3.3], [1, 40, -3.3], [X(-9), 42.6, -3.3], [X(-14.4), 42.7, G], [X(-14.4), 21, G], ...st(G), ...st(F1)],
    'verandahs of the top floor': [[X(-14.4), 21, F2], [X(-14.4), 55, F2], [X(-14.4), 21, F2], [X(-14.4), 18.4, F2], [X(-39), 18.4, F2]],
    'lower lab': [[X(-14.4), 50, G], [X(-14.4), 45.6, G], [X(-17.2), 45.6, G]],
    'upper lab': [[X(-14.4), 50, F1], [X(-14.4), 45.6, F1], [X(-17.2), 45.6, F1]],
    'chamber': [[X(-14.4), 44, F2], [X(-14.4), 39.4, F2], [X(-17.2), 39.4, F2]],
    'plaza to verandah': [[ct, 11, -0.9], [ct, 18.4, F1], [X(-14.4), 18.6, F1], [X(-14.4), 30, F1]],
  };
};
const south = (s) => {
  const X = (x) => (s > 0 ? x : 8 - x);
  const f = s > 0 ? [-11.9, -9.4] : [18.6 + 1.3, 17.4];
  const st = (z) => [[f[0], -15.2, z], [f[0], -9.1, z + 1.8], [f[1], -9.1, z + 1.8], [f[1], -15.2, z + 3.6]];
  return {
    'plaza up to the stair and both floors': [[X(-8.56), 4, -0.9], [X(-8.56), -2.6, F1], [X(-17.6), -2.6, F1], [X(-17.6), -15.4, F1], ...st(F1), ...st(F2)],
    'long verandah': [[X(-17), -15.4, F3], [X(-39.5), -15.4, F3], [X(-39.5), 14, F3]],
    'court terrace to verandah': [[X(-21), 8, -0.6], [X(-30), 7.7, 0], [X(-36), 5.93, 0], [X(-39.5), 5.93, F1], [X(-39.5), 18.4, F1], [X(-30), 18.4, F1]],
    'chamber': [[X(-39.5), 6, F1], [X(-39.5), 3.6, F1], [X(-42.4), 3.6, F1]],
  };
};
const walks = [
  ...Object.entries(north(1)).map(([k, v]) => ['EEE ' + k, v]), ...Object.entries(north(-1)).map(([k, v]) => ['CS ' + k, v]),
  ...Object.entries(south(1)).map(([k, v]) => ['Eco ' + k, v]), ...Object.entries(south(-1)).map(([k, v]) => ['Phy ' + k, v]),
  ['from the spine to the stage and out to the south road', [[-0.6, 88, null], [-0.6, 74, null], [1, 58, null], [1, 30, -3.3], [1, 17.5, -0.9], [4, 8, -0.54], [4, 1.5, -0.9], [4, -6, 0], [4, -33, 0], [4, -46, null], [2.5, -58, null]]],
  ['bridge', [[-4, -15.4, F2], [12.2, -15.4, F2]]],
];
const { browser, page, logs } = await launch({ width: 1280, height: 800 });
try {
  await openGame(page, { freeze: 1, q: 'low', t: 11, w: 'clear', at: '472,-50' });
  await page.evaluate(async () => { await window.__game.heroes.loadAll(); });
  await page.evaluate(() => {
    const g = window.__game, c = Math.cos(14.4 * Math.PI / 180), s = Math.sin(14.4 * Math.PI / 180);
    window.W = (x, y) => [470 + x * c - y * s, -44 - x * s - y * c];
    window.run = (sec) => { g.setPaused(false); g.manual = true; for (let i = 0; i < sec * 30; i++) g.advance(1 / 30); };
    window.walk = (pts, door) => {
      g.setPaused(false); g.manual = true;
      const bad = [];
      pts.forEach(([x, y, z], i) => {
        const [wx, wz] = window.W(x, y);
        if (door && i === 2) window.run(1.5);   // the door opens by itself
        if (!i) { g.bot.teleport(wx, wz, z == null ? undefined : 72.7 + z + 0.15); g.bot.simWait(0.4); }
        else {
          const r = g.bot.simWalk(wx, wz, { maxSteps: 1500 });
          const q = g.player.body.position;
          if (!r.reached || (z != null && Math.abs(q.y - 72.7 - z) > 0.35)) bad.push({ i, to: [x, y, z], reached: r.reached, dist: +r.dist.toFixed(2), z: +(q.y - 72.7).toFixed(2) });
        }
      });
      return bad;
    };
  });
  if (run('walk')) for (const [n, pts] of walks) { const bad = await page.evaluate(([p, d]) => window.walk(p, d), [pts, /lab|chamber/.test(n)]); ok(!bad.length, n, bad.length ? JSON.stringify(bad.slice(0, 3)) : ''); }
  const S = () => page.evaluate(() => window.__game.service('nab').state());
  // go to a marker and press the interact action of the one that is offered
  const use = (name, wait = 0.5) => page.evaluate(([name, wait]) => {
    const g = window.__game, h = g.heroes.get('nab'), m = h.markersOf('use').find((m) => m.name.replace(/^MK_use_/, '') === name);
    const toasts = []; const off = g.events.on('toast', (e) => toasts.push(e.text)); const off2 = g.events.on('say', (e) => toasts.push(e.text));
    g.setPaused(false); g.manual = true;
    const F = [-3.15, 0.45, 4.05, -0.9].map((z) => 72.7 + z), y = F.reduce((a, b) => (b < m.position.y && b > a ? b : a), 0);
    const a = m.heading;
    g.bot.teleport(m.position.x + Math.sin(a) * 0.3, m.position.z + Math.cos(a) * 0.3, y + 0.1); window.run(0.8);
    const cur = g.interact.current, label = cur && (typeof cur.label === 'function' ? cur.label() : cur.label);
    cur?.onUse(); window.run(wait);
    off?.(); off2?.();
    return { id: cur?.id, label, toasts };
  }, [name, wait]);
  if (run('use')) {
    for (const [i, on] of [[0, false], [1, true], [2, true], [3, false]]) { const r = await use('xor'), s = await S(); ok(s.bits === i && s.led === on, `XOR inputs ${i}: LED ${on ? 'on' : 'off'}`, `${r.label} | ${r.toasts[0]}`); }
    let r = await use('motor', 6); ok((await S()).speed > 20, 'motor runs up', r.label);
    r = await use('motor', 12); ok((await S()).speed < 1, 'motor stops', r.label);
    for (const n of ['ping', 'server']) { r = await use(n); ok(r.toasts.length, n, `${r.label} | ${r.toasts[0]}`); }
    r = await use('job', 9); ok(r.toasts.length >= 2, 'job', r.toasts.join(' | '));
    for (const d of ['eee', 'cse', 'phy', 'eco']) { r = await use('doubt_' + d, 4); ok(r.toasts.length >= 2, 'doubt ' + d, `${r.label} | ${r.toasts.join(' | ')}`); }
    await page.evaluate(() => window.__game.env.setTime(20)); r = await use('doubt_eee', 3); ok(/khaali/.test(r.toasts[0] ?? ''), 'chamber empty at night', r.label); await page.evaluate(() => window.__game.env.setTime(11));
  }
  if (run('prom')) {
    await page.evaluate(() => window.run(1)); let s = await S(); ok(!s.party, 'no party in the morning');
    const r = await use('prom', 3); s = await S(); ok(s.party && s.couples === 6, 'prom night starts', `${r.label} | ${JSON.stringify(s)}`);
    const three = await page.evaluate(() => { const g = window.__game, out = []; const off = g.events.on('say', (e) => out.push(e.text)); for (let i = 0; i < 3; i++) { const [x, z] = window.W(4, 8); g.bot.teleport(x, z, 72.7 - 0.4); window.run(0.5); const c = g.interact.current; if (c?.id === 'nab:dance') { c.onUse(); window.run(21); } else out.push('offered: ' + c?.id); } off?.(); return { out, s: g.service('nab').state() }; });
    ok(three.out.filter((t) => /Dance karoge/.test(t)).length === 3 && !three.s.mate, 'asked three times, partner gone after each', three.out.join(' | '));
    await page.evaluate(() => { window.__game.env.setTime(1); window.run(2); }); s = await S(); ok(!s.party && !s.couples, 'over after midnight');
  }
  ok(!logs.length, 'no console errors', [...new Set(logs)].slice(0, 5).join(' / '));
} finally { await browser.close(); }
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);
