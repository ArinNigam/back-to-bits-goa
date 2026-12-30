// Draw calls, triangles and frame rate at fixed heavy viewpoints, by day and at night, with a breakdown of who
// draws them. The budget is 350 calls and 1.6 M triangles (docs/ENGINE.md, "Draw calls").
//   node tests/perf_views.mjs [names] [tier=high|phone|low|both|<list>] [cpu=<n,n..>] [time=day|night|both] [pics=<prefix>] [json=<file>] [parts] [ab] [q=<extra query>]
//     names     viewpoints to run, comma separated (default all)
//     tier      high = 1600x900 desktop; phone = 390x844 at 3x, medium tier, phone settings; low = the same phone on
//               the low tier; a comma-separated list, or both = high,phone (default)
//     cpu       also measures the speed with the page's processor slowed down that many times, e.g. cpu=4,6 (an ordinary
//               phone against a laptop); the graphics chip cannot be slowed down: "gpu" is its time per frame here
//     pics      saves <prefix><tier>_<view>_<day|night>.png
//     parts     prints every owner (default: the eight largest)
//     ab        every view twice on the same frozen frame: with the merged landmarks and without; prints both and
//               the share of pixels that differ (needs `pics` for the pictures: _with, _without)
//     nosoft    without Rapier's search for soft bodies after every physics step
//     fps       also the average milliseconds of script per frame ("ms"): it says more than fps on a 60 Hz screen
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { BASE, launch, sleep } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(k + '=')) ?? `${k}=${d}`).slice(k.length + 1);
const flag = (k) => args.includes(k);
/** most calls and triangles a frame may take */
const BUDGETS = { high: [350, 1.9e6], phone: [250, 0.7e6], low: [150, 0.35e6] };
const cpus = opt('cpu', '').split(',').filter(Boolean).map(Number);

// p: the player's feet [x, z] or [x, z, y]; to: what the camera looks at [x, z]; the camera stands behind the
// player as in the game. air: a camera of its own [x, y, z, tx, ty, tz].
export const VIEWS = {
  d_lane: { p: 'lane', dist: 5, pitch: 8, what: 'down the D lane from the D-Mess door' },
  spine_east: { p: [391, -117.4], to: [510, -152], dist: 4, pitch: 6, what: 'D-Spine from its west end' },
  spine_west: { p: [500.5, -149.2], to: [385.2, -115.7], dist: 4, pitch: 6, what: 'D-Spine from its east end' },
  forecourt: { p: [190, -122], to: [245, -176], dist: 5, pitch: 8, what: 'forecourt, looking at the B-Dome' },
  gate: { p: [-243, 408], to: [-120, 200], dist: 5, pitch: 10, what: 'main gate, looking in' },
  lawns: { p: [0, 40], to: [250, -60], dist: 5, pitch: 10, what: 'central lawns, looking east' },
  a_street: { p: [-95, -18.7], to: [-184, 71], dist: 5, pitch: 8, what: 'the A-side hostel street' },
  sac: { p: [-190, -190], to: [-264, -118], dist: 5, pitch: 8, what: 'the SAC from the cricket field' },
  library_lawn: { p: [258, -30], to: [258, -70], dist: 5, pitch: 8, what: 'the lawn by Food King and the library' },
  shops: { p: [-150, -60], to: [-172, -103], dist: 5, pitch: 8, what: 'the Shopping Complex' },
  corridor: { p: [19.85, -77.76, 73.02], to: [38, -59.8], dist: 3, pitch: 6, what: 'the corridor outside room 217' },
  courtyard: { p: [14.1, -95.8], to: [38, -84], dist: 5, pitch: 6, what: 'the AH-2 courtyard' },
  air: { air: [100, 125, 95, 245, 66, -150], what: 'from the air above CH-1' },
};

// `walk`: twelve stops on the way from the central lawns to the B-Dome. With `ab` it shows how much the picture can
// jump when a building changes to a simpler or a finer shape on the way.
const WALK = Array.from({ length: 12 }, (_, i) => `walk${i}`);
WALK.forEach((n, i) => (VIEWS[n] = { p: [20 + 15 * i, 20 - 12.5 * i], to: [245, -176], dist: 5, pitch: 6, what: `on the way to the B-Dome, stop ${i}` }));

const names = args.filter((a) => a.split(',').every((n) => n in VIEWS)).flatMap((a) => a.split(','));
const views = flag('walk') ? [...names, ...WALK] : names.length ? names : Object.keys(VIEWS).filter((n) => !WALK.includes(n));
const tiers = opt('tier', 'both') === 'both' ? ['high', 'phone'] : opt('tier', 'both').split(',');
const times = opt('time', 'both') === 'both' ? ['day', 'night'] : [opt('time', 'both')];
const pics = opt('pics', '');
const out = [];

async function open(tier) {
  let s;
  if (tier === 'high') s = await launch({ width: 1600, height: 900 });
  else {
    const browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'],
    });
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    });
    const page = await ctx.newPage();
    await page.routeWebSocket(/.*/, () => {});
    const logs = [];
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`[${m.type()}] ${m.text()}`));
    page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
    s = { browser, page, logs };
  }
  const q = new URLSearchParams({ load: 'all', freeze: '1', q: tier === 'phone' ? 'medium' : tier, w: 'clear', ...Object.fromEntries(new URLSearchParams(opt('q', ''))) });
  await s.page.goto(`${BASE}?${q}`, { waitUntil: 'domcontentloaded' });
  await s.page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 180000 });
  const err = await s.page.evaluate(() => window.__error || null);
  if (err) throw new Error('game failed to boot: ' + err);
  await s.page.evaluate(install);
  if (flag('nosoft')) await s.page.evaluate(() => void (window.__game.physics.world.mapNewSoftBodies = () => {}));
  await s.page.waitForFunction(() => window.__game.heroes.settled && (window.__game.heroes.merged?.settled ?? true), null, { timeout: 120000 });
  const cdp = await s.page.context().newCDPSession(s.page);
  s.slow = (rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate });
  return s;
}

/** runs in the page */
function install() {
  const g = window.__game;
  const r = g.renderer;
  const P = (window.P = {});
  P.go = (v, hour) => {
    g.setPaused(false);
    g.manual = false;
    g.env.setTime(hour);
    if (v.air) {
      const c = v.air;
      g.bot.teleport(c[3], c[5]);
      g.follow.override = (cam) => {
        cam.position.set(c[0], c[1], c[2]);
        cam.lookAt(c[3], c[4], c[5]);
        g.follow.target.set(c[3], c[4], c[5]);
      };
      return;
    }
    g.follow.override = null;
    let { p, to } = v;
    if (p === 'lane') {
      const pts = g.campus.json.roads.find((q) => q.id === 'x_d_lane').pts;
      const [w, e] = pts.slice(-2);
      const l = Math.hypot(e[0] - w[0], e[1] - w[1]);
      to = w;
      p = [e[0] - ((e[0] - w[0]) * 2) / l, e[1] - ((e[1] - w[1]) * 2) / l];
    }
    const h = Math.atan2(to[0] - p[0], to[1] - p[1]);
    g.bot.teleport(p[0], p[1], p[2], h);
    g.follow.snapBehind(h);
    g.follow.pitch = (v.pitch * Math.PI) / 180;
    g.follow.distance = v.dist;
  };
  // script time per frame
  let sum = 0;
  let n = 0;
  const real = r.render.bind(r);
  const tick = g.tick.bind(g);
  // graphics time per frame, where the browser offers the timer
  const gl = r.getContext();
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let open = [];
  let gpu = [];
  g.tick = () => {
    const t = performance.now();
    const q = timer && !g.manual ? gl.createQuery() : null;
    if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
    tick();
    if (q) {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      open.push(q);
    }
    open = open.filter((o) => {
      if (!gl.getQueryParameter(o, gl.QUERY_RESULT_AVAILABLE)) return true;
      gpu.push(gl.getQueryParameter(o, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(o);
      return false;
    });
    sum += performance.now() - t;
    n++;
  };
  P.speed = async (ms) => {
    sum = n = 0;
    gpu = [];
    const f0 = g.frame;
    const t0 = performance.now();
    await new Promise((q) => setTimeout(q, ms));
    return { fps: ((g.frame - f0) * 1000) / (performance.now() - t0), ms: sum / Math.max(1, n), gpu: gpu.length ? gpu.sort((a, b) => a - b)[gpu.length >> 1] : -1 };
  };
  const owner = (o) => {
    let top = o;
    let hero = null;
    while (top.parent && top.parent !== g.scene) {
      if (top.parent === g.heroes.group) hero = top;
      top = top.parent;
    }
    if (hero) {
      const [a, b] = hero.name.split(':');
      return a === 'sign' ? 'signs' : a === 'hero' ? `landmark ${b}` : a === 'merged' ? `merged ${b}` : b?.startsWith('copies') ? `landmark ${a} (copies)` : `landmark ${hero.name}`;
    }
    if (top.name) return top.name.replace(/\d+$/, '').split(/[:.]/)[0];
    if (/^(ground_|hills$|far_[0-9])/.test(o.name)) return 'terrain';
    if (/^(walls|roofs)_/.test(o.name) || /^(walls|roofs)_/.test(o.parent?.name)) return 'map buildings';
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    return `unnamed ${o.name || o.type}/${m?.name || m?.type}`;
  };
  /** one frame with every draw noted: owner, pass, triangles, diameter on screen in pixels */
  P.frame = () => {
    g.manual = true;
    const list = [];
    const direct = r.renderBufferDirect;
    const cam = g.camera;
    const half = r.domElement.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
    r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      const t0 = r.info.render.triangles;
      const c0 = r.info.render.calls;
      direct.call(r, camera, scene, geometry, material, object, group);
      let px = -1;
      const s = object.boundingSphere ?? geometry.boundingSphere;
      if (s && !object.isInstancedMesh) {
        const w = s.clone().applyMatrix4(object.matrixWorld);
        px = Math.round((2 * w.radius * half) / Math.max(0.1, cam.position.distanceTo(w.center)));
      }
      list.push({ o: owner(object), s: scene === null ? 1 : 0, c: r.info.render.calls - c0, t: r.info.render.triangles - t0, px, n: object.name || material.name || material.type });
    };
    g.advance(1 / 60);
    r.renderBufferDirect = direct;
    const i = r.info.render;
    const by = {};
    for (const d of list) {
      const e = (by[d.o] ??= { calls: 0, shadow: 0, tris: 0, px: 0, tiny: 0 });
      if (d.s) e.shadow += d.c;
      else e.calls += d.c;
      e.tris += d.t;
      if (!d.s) e.px = Math.max(e.px, d.px);
      if (!d.s && d.px >= 0 && d.px < 6) e.tiny++;
    }
    return { calls: i.calls, tris: i.triangles, by, list, programs: r.info.programs.length, geometries: r.info.memory.geometries, textures: r.info.memory.textures };
  };
  /** the same frozen moment with the merged landmarks and without */
  P.ab = (on) => {
    g.manual = true;
    if (g.heroes.merged) g.heroes.merged.enabled = on;
    if (g.heroes.ground) {
      g.heroes.ground.enabled = on;
      g.heroes.ground.update();
    }
    g.setPaused(true);
    g.advance(0);
    g.heroes.merged?.refresh?.();
    g.advance(0);
    return { calls: r.info.render.calls, tris: r.info.render.triangles };
  };
  const asLoaded = g.heroes.merged?.enabled;
  const groundAsLoaded = g.heroes.ground?.enabled;
  /** for the control: take the merged meshes away without putting the real ones back */
  P.blank = () => {
    const m = g.heroes.merged;
    if (!m) return;
    const all = m.bundles.flatMap((b) => [...b.packs.map((p) => p.mesh), ...b.copies.map((c) => c.im)]);
    const was = all.map((o) => o.visible);
    for (const o of all) o.visible = false;
    g.advance(0);
    all.forEach((o, i) => (o.visible = was[i]));
  };
  P.free = () => {
    if (g.heroes.merged) g.heroes.merged.enabled = asLoaded;
    if (g.heroes.ground) g.heroes.ground.enabled = groundAsLoaded;
    g.setPaused(false);
    g.manual = false;
  };
  void real;
}

let over = 0;
let bad = 0;
let control = false;
for (const tier of tiers) {
  const { browser, page, logs, slow } = await open(tier);
  try {
    console.log(`\n== ${tier} tier, ${tier === 'high' ? '1600x900' : '390x844 at 3x (phone settings)'}; load average ${fs.existsSync('/usr/bin/uptime') ? (await import('node:os')).loadavg().map((v) => v.toFixed(1)).join(' ') : ''}`);
    for (const name of views) {
      for (const time of times) {
        const v = VIEWS[name];
        await page.evaluate(({ v, h }) => window.P.go(v, h), { v, h: time === 'day' ? 10 : 21 });
        await sleep(1500);
        const sp = await page.evaluate(() => window.P.speed(1000));
        const slower = [];
        for (const rate of cpus) {
          await slow(rate);
          await sleep(300);
          const x = await page.evaluate(() => window.P.speed(1500));
          slower.push({ rate, fps: +x.fps.toFixed(1), ms: +x.ms.toFixed(1) });
        }
        if (cpus.length) await slow(1);
        if (pics) await page.screenshot({ path: `${pics}${tier}_${name}_${time}.png` });
        const f = await page.evaluate(() => window.P.frame());
        const row = { tier, view: name, time, fps: +sp.fps.toFixed(1), ms: +sp.ms.toFixed(2), gpu: +sp.gpu.toFixed(2), slower, ...f };
        const shadow = Object.values(f.by).reduce((a, e) => a + e.shadow, 0);
        const [most, tris] = BUDGETS[tier];
        const heavy = f.calls > most || f.tris > tris;
        if (heavy) over++;
        console.log(`${heavy ? 'OVER' : 'ok  '} ${name.padEnd(11)} ${time.padEnd(5)} ${String(f.calls).padStart(4)} calls (${String(shadow).padStart(3)} shadow)  ${(f.tris / 1e6).toFixed(2)} M tris  ${sp.fps.toFixed(0).padStart(3)} fps  ${sp.ms.toFixed(1)} ms${sp.gpu >= 0 ? `  gpu ${sp.gpu.toFixed(1)} ms` : ''}${slower.map((x) => `  | ${x.rate}x slower: ${x.fps.toFixed(0)} fps ${x.ms} ms`).join('')}`);
        const rows = Object.entries(f.by).sort((a, b) => b[1].calls + b[1].shadow - a[1].calls - a[1].shadow);
        for (const [o, e] of flag('parts') ? rows : rows.slice(0, flag('ab') ? 0 : 8)) console.log(`       ${o.padEnd(30)} ${String(e.calls).padStart(4)} + ${String(e.shadow).padStart(3)} shadow  ${String(Math.round(e.tris / 1000)).padStart(5)} k  ${e.px >= 0 ? e.px + ' px' : ''}${e.tiny ? `, ${e.tiny} under 6 px` : ''}`);
        if (flag('ab')) {
          const shot = async (on) => {
            const n = await page.evaluate((on) => window.P.ab(on), on);
            return { n, png: await page.screenshot(pics ? { path: `${pics}${tier}_${name}_${time}_${on ? 'with' : 'without'}.png` } : {}) };
          };
          const b = await shot(false);
          const a = await shot(true);
          row.without = b.n.calls;
          const compare = (x, y) => page.evaluate(async ([x, y]) => {
            const px = async (b64) => {
              const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
              const c = new OffscreenCanvas(im.width, im.height).getContext('2d');
              c.drawImage(im, 0, 0);
              return c.getImageData(0, 0, im.width, im.height).data;
            };
            const [p, q] = [await px(x), await px(y)];
            let some = 0;
            let much = 0;
            for (let i = 0; i < p.length; i += 4) {
              const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
              if (d > 8) some++;
              if (d > 40) much++;
            }
            return [(400 * some) / p.length, (400 * much) / p.length];
          }, [x.toString('base64'), y.toString('base64')]);
          row.diff = await compare(b.png, a.png);
          if (!control) {
            // the comparison must see it when landmarks really are missing
            control = true;
            await page.evaluate(() => window.P.blank());
            const d = await compare(a.png, await page.screenshot());
            console.log(`       control, landmarks taken away: ${d[0].toFixed(2)} % and ${d[1].toFixed(2)} % of the pixels differ`);
            if (d[1] < 0.5) bad++;
          }
          if (row.diff[1] > 0.3) bad++;
          console.log(`       same moment: ${b.n.calls} calls without, ${a.n.calls} with the merged landmarks; pixels off by more than 8/255: ${row.diff[0].toFixed(2)} %, more than 40/255: ${row.diff[1].toFixed(2)} %`);
        }
        await page.evaluate(() => window.P.free());
        out.push(row);
      }
    }
    const held = await page.evaluate(() => window.__game.heroes.merged?.stats?.() ?? null);
    if (held?.bundles) console.log(`merged landmarks: ${JSON.stringify(held)}`);
    if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 20).join('\n'));
  } finally {
    await browser.close();
  }
}
if (opt('json', '')) fs.writeFileSync(opt('json', ''), JSON.stringify(out));
console.log(`\n${out.length} views, ${over} over the budget${flag('ab') ? `, ${bad} where the picture differs` : ''}`);
process.exitCode = over || bad ? 1 : 0;
