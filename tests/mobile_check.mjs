// The game on a phone: layout rules, real touch input, rotation, a lost graphics context, and pictures.
//   node tests/mobile_check.mjs [sizes] [only=<part,part>]
//     sizes  default 390x844,360x640,844x390,640x360 (CSS px; 3x screen, touch, a phone user agent)
//     GAME_URL=http://127.0.0.1:4174/ to run against a production preview
//   Pictures: 390x844 -> screenshots/mobile_portrait_*.png, 844x390 -> screenshots/mobile_landscape_*.png,
//   the other sizes and the panel pictures -> screenshots/wip/mobile_<size>_*.png
// Own launcher (tests/lib.mjs has no phone emulation). One headless Chrome at a time: waits for other people's.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';

const BASE = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const args = process.argv.slice(2);
const sizes = (args.find((a) => /^\d+x\d+/.test(a)) || '390x844,360x640,844x390,640x360').split(',');
const only = (args.find((a) => a.startsWith('only=')) || '').slice(5).split(',').filter(Boolean);
const part = (name) => !only.length || only.includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the room door of the hostel the game starts in, and an open lawn for walking about
const DOOR = [18.25, -76.55, 73.02];
const LAWN = [26, 36];

let failures = 0;
const ok = (cond, msg, extra = '') => {
  if (cond) console.log(`  ok   ${msg}`);
  else {
    failures++;
    console.log(`  FAIL ${msg}${extra ? '  ' + extra : ''}`);
  }
  return cond;
};

for (let i = 0; i < 60; i++) {
  let busy = '';
  try {
    busy = execSync('pgrep -f "Chrome.*--headless" || true').toString().trim();
  } catch {
    busy = '';
  }
  if (!busy) break;
  if (i === 0) console.log('waiting for another headless Chrome to finish…');
  await sleep(8000);
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'],
});

/** Every visible HUD and control element with its box. kind: 'tap' = something to press, 'hud' = something to read. */
const READ_HUD = () => {
  const vis = (el) => {
    if (!el || el.hidden) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility !== 'visible' || Number(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const out = [];
  const pick = (sel, kind) => {
    for (const el of document.querySelectorAll(sel)) {
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect();
      out.push({ kind, name: `${sel} ${(el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}`.trim(), x: r.left, y: r.top, w: r.width, h: r.height });
    }
  };
  pick('.bu-sign', 'hud');
  pick('.bu-tools button', 'tap');
  pick('.bu-mini', 'tap');
  pick('.md-goal', 'tap');
  pick('.md-hud', 'hud');
  pick('.bu-touch .bu-tb', 'tap');
  pick('.bu-ctx', 'tap');
  pick('.bu-tip', 'hud');
  pick('#ui > .toasts > .toast', 'hud');
  pick('#ui > .hint.show', 'hud');
  pick('.bu-sub', 'hud');
  // the stick's rest ring is drawn by a pseudo-element around a point
  const rest = document.querySelector('.bu-stick-rest');
  if (rest && getComputedStyle(rest).visibility === 'visible' && Number(getComputedStyle(rest).opacity) > 0.05) {
    const r = rest.getBoundingClientRect();
    out.push({ kind: 'hud', name: 'stick rest ring', x: r.left - 52, y: r.top - 52, w: 104, h: 104 });
  }
  const g = window.__game;
  const c = g.renderer.domElement;
  const kbd = [...document.querySelectorAll('kbd')].filter(vis).length;
  return { out, W: innerWidth, H: innerHeight, canvas: [c.width, c.height], ratio: g.quality.pixelRatio, dpr: devicePixelRatio, tier: g.quality.tier, phone: g.quality.phone, aspect: g.camera.aspect, kbd };
};

function checkHud(tag, s, safe) {
  const [st, sr, sb, sl] = safe;
  const { out, W, H } = s;
  const hit = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
  const gap = (a, b) => Math.max(Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w), Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  const fmt = (e) => `${e.name} [${e.x.toFixed(0)},${e.y.toFixed(0)} ${e.w.toFixed(0)}x${e.h.toFixed(0)}]`;
  const outside = out.filter((e) => e.x < sl - 0.5 || e.y < st - 0.5 || e.x + e.w > W - sr + 0.5 || e.y + e.h > H - sb + 0.5);
  ok(!outside.length, `${tag}: ${out.length} HUD elements inside the screen minus the safe area`, outside.map(fmt).join(' ; '));
  const taps = out.filter((e) => e.kind === 'tap');
  const small = taps.filter((e) => e.w < 43.5 || e.h < 43.5);
  ok(taps.length >= 3 && !small.length, `${tag}: ${taps.length} tap targets, each at least 44 px`, small.map(fmt).join(' ; '));
  const close = [];
  for (let i = 0; i < taps.length; i++) for (let j = i + 1; j < taps.length; j++) if (gap(taps[i], taps[j]) < 7.5) close.push(`${fmt(taps[i])} / ${fmt(taps[j])}`);
  ok(!close.length, `${tag}: at least 8 px between tap targets`, close.join(' ; '));
  const over = [];
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) if (hit(out[i], out[j])) over.push(`${fmt(out[i])} / ${fmt(out[j])}`);
  ok(!over.length, `${tag}: no two HUD elements overlap`, over.join(' ; '));
  // the middle of the usable view: a notch or a home bar pushes the whole HUD inwards, so the insets do not count
  const mid = { x: sl + (W - sl - sr) * 0.25, y: st + (H - st - sb) * 0.3, w: (W - sl - sr) * 0.5, h: (H - st - sb) * 0.4 };
  const inMid = out.filter((e) => hit(e, mid));
  ok(!inMid.length, `${tag}: the middle of the view (50 % x 40 %) is free of HUD`, inMid.map(fmt).join(' ; '));
  ok(s.kbd === 0, `${tag}: no keyboard key caps on a touch screen`, `${s.kbd} visible <kbd>`);
}

function checkCanvas(tag, s) {
  const per = s.canvas[0] / s.W;
  const want = Math.max(1, Math.min(s.dpr, s.tier === 'low' ? 1.5 : 2, Math.sqrt(((s.tier === 'low' ? 0.9 : s.tier === 'medium' ? 1.6 : 2.2) * 1e6) / (s.W * s.H))));
  ok(s.phone && Math.abs(per - want) < 0.02 && per <= s.dpr + 0.01 && per >= (s.tier === 'low' ? 1 : 1.75), `${tag}: canvas ${s.canvas.join('x')} = ${per.toFixed(2)} device px per CSS px (rule: ${want.toFixed(2)}, tier ${s.tier}, screen ${s.dpr}x)`);
  ok(Math.abs(s.canvas[0] / s.canvas[1] - s.W / s.H) < 0.01 && Math.abs(s.aspect - s.W / s.H) < 0.01, `${tag}: picture not stretched (canvas and camera match ${s.W}x${s.H})`);
}

/** Raw multi-touch through the DevTools protocol: every event carries all fingers that are down. */
function fingers(cdp) {
  const down = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...down.entries()].map(([id, p]) => ({ x: Math.round(p.x), y: Math.round(p.y), id, radiusX: 8, radiusY: 8, force: 1 })) });
  return {
    async press(id, x, y) {
      down.set(id, { x, y });
      await send('touchStart');
    },
    async move(id, x, y, steps = 6) {
      const p = down.get(id);
      const x0 = p.x;
      const y0 = p.y;
      for (let i = 1; i <= steps; i++) {
        p.x = x0 + ((x - x0) * i) / steps;
        p.y = y0 + ((y - y0) * i) / steps;
        await send('touchMove');
        await sleep(16);
      }
    },
    async lift(id) {
      // a finger that is missing from the next event has been lifted; "touchEnd" lifts them all
      down.delete(id);
      await send(down.size ? 'touchMove' : 'touchEnd');
    },
    async liftAll() {
      down.clear();
      await send('touchEnd');
    },
  };
}

const STATE = () => {
  const g = window.__game;
  const p = g.player.body.position;
  return { x: p.x, y: p.y, z: p.z, yaw: g.follow.yaw, run: g.input.isDown('run'), speed: g.player.speed, grounded: g.player.body.grounded, frame: g.frame, mark: window.__mark || null };
};

async function run(size, safe) {
  const [W, H] = size.split('x').map(Number);
  const portrait = H > W;
  const tag = `${size}${safe ? ' safe=' + safe.join(',') : ''}`;
  const finished = !safe && (size === '390x844' || size === '844x390');
  const pic = (n) => (finished ? `screenshots/mobile_${portrait ? 'portrait' : 'landscape'}_${n}.png` : `screenshots/wip/mobile_${size}${safe ? '_safe' : ''}_${n}.png`);
  const insets = safe || [0, 0, 0, 0];
  console.log(`\n== ${tag}`);
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA });
  const page = await ctx.newPage();
  await page.routeWebSocket(/.*/, () => {});
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  const touch = fingers(cdp);
  const q = new URLSearchParams({ load: 'bg', wake: '0', t: '10', w: 'clear' });
  if (safe) q.set('safe', safe.join(','));
  const t0 = Date.now();
  await page.goto(`${BASE}?${q}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 180000 });
  const bootErr = await page.evaluate(() => window.__error || null);
  if (!ok(!bootErr, `${tag}: the game boots (${((Date.now() - t0) / 1000).toFixed(1)} s)`, String(bootErr))) {
    await ctx.close();
    return;
  }
  await sleep(900);

  // ---- the title
  const start = await page.evaluate(() => {
    const el = document.querySelector('.bu-start');
    const go = el.querySelector('[data-go]').getBoundingClientRect();
    const lines = [...el.querySelectorAll('.bu-keys > div')].filter((d) => d.getBoundingClientRect().height > 0);
    const kbd = [...el.querySelectorAll('kbd')].filter((k) => k.getBoundingClientRect().width > 0).length;
    const fine = el.querySelector('.bu-fine').getBoundingClientRect();
    return { sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight, go: [go.left, go.top, go.right, go.bottom], lines: lines.length, kbd, fineBottom: fine.bottom, doc: document.documentElement.scrollWidth, W: innerWidth, H: innerHeight };
  });
  ok(start.sw <= start.cw + 1 && start.doc <= start.W + 1, `${tag}: title has no sideways scroll`, JSON.stringify(start));
  ok(start.go[0] >= insets[3] && start.go[2] <= start.W - insets[1] && start.go[1] >= insets[0] && start.go[3] <= start.H - insets[2], `${tag}: "Enter campus" is on screen without scrolling`, JSON.stringify(start.go));
  ok(start.lines >= 1 && start.lines <= 3 && start.kbd === 0, `${tag}: title shows ${start.lines} hint lines (at most three), no key caps`);
  ok(start.sh <= start.ch + 1, `${tag}: the whole title fits without scrolling`, `content ${start.sh} px in ${start.ch} px`);
  await page.screenshot({ path: pic('1_start') });

  // ---- into the game: a real tap (this is also the gesture that starts the sound)
  await page.evaluate(() => (window.__mark = 'same-page'));
  const goBox = start.go;
  await page.touchscreen.tap((goBox[0] + goBox[2]) / 2, (goBox[1] + goBox[3]) / 2);
  await page.waitForFunction(() => document.querySelector('.bu.playing') && !document.querySelector('.bu-start'), null, { timeout: 8000 }).catch(() => {});
  ok(await page.evaluate(() => !!document.querySelector('.bu.playing') && document.body.classList.contains('bu-istouch')), `${tag}: a tap on "Enter campus" starts the game with the touch controls on`);
  // the first objective slides in a few seconds after the start: wait for it so the HUD is complete
  await page.waitForFunction(() => document.querySelector('.md-goal') && !document.querySelector('.md-goal').hidden, null, { timeout: 15000 }).catch(() => {});
  await sleep(700);
  let hud = await page.evaluate(READ_HUD);
  ok(hud.out.some((e) => e.name.startsWith('.md-goal')), `${tag}: the objective is on screen as one compact line`, hud.out.map((e) => e.name).join(' | '));
  const goal = hud.out.find((e) => e.name.startsWith('.md-goal'));
  if (goal) ok(goal.h <= 48, `${tag}: objective closed is ${goal.h.toFixed(0)} px tall`);
  checkHud(`${tag} play`, hud, insets);
  checkCanvas(tag, hud);
  ok(hud.out.filter((e) => e.kind === 'tap' && /bu-tb|bu-ctx/.test(e.name)).length === 1, `${tag}: on foot the right thumb has Jump only (the context button is away until there is something to do)`, hud.out.filter((e) => /bu-tb|bu-ctx/.test(e.name)).map((e) => e.name).join(' | '));
  if (!finished) await page.screenshot({ path: pic('2_room') });

  if (part('touch')) {
    // ---- the context button at the room door
    await page.evaluate((d) => {
      const g = window.__game;
      window.__doors = 0;
      window.__jumps = 0;
      g.events.on('door', () => window.__doors++);
      g.events.on('jump', () => window.__jumps++);
      g.bot.teleport(d[0], d[1], d[2]);
    }, DOOR);
    await page.waitForFunction(() => document.querySelector('.bu-ctx') && !document.querySelector('.bu-ctx').hidden, null, { timeout: 6000 }).catch(() => {});
    await sleep(500);
    hud = await page.evaluate(READ_HUD);
    const ctxBtn = hud.out.find((e) => e.name.startsWith('.bu-ctx'));
    const label = await page.evaluate(() => ({ text: document.querySelector('.bu-ctx span').textContent, bar: !!document.querySelector('#ui > .hint.show'), prompt: (() => { const c = window.__game.interact.current; return c ? (typeof c.label === 'function' ? c.label() : c.label) : null; })() }));
    ok(!!ctxBtn && !!label.prompt && label.text === label.prompt, `${tag}: at the door the context button says "${label.text}" (the prompt's own words)`, JSON.stringify(label));
    ok(!label.bar, `${tag}: the bottom prompt bar is not shown as well`);
    checkHud(`${tag} at the door`, hud, insets);
    await page.screenshot({ path: pic('4_action') });
    if (ctxBtn) {
      const doors0 = await page.evaluate(() => {
        window.__used = [];
        window.__game.events.on('interact', (e) => window.__used.push(e.id));
        return window.__doors;
      });
      await page.touchscreen.tap(ctxBtn.x + ctxBtn.w / 2, ctxBtn.y + ctxBtn.h / 2);
      await sleep(900);
      const after = await page.evaluate(() => ({ doors: window.__doors, used: window.__used }));
      ok(after.used.length === 1 && /DOOR/.test(after.used[0]) && after.doors > doors0, `${tag}: tapping it does the action once (${after.used[0]}, the door moved)`, JSON.stringify(after));
    }

    // ---- walking: the stick, on the lawns
    await page.evaluate((p) => {
      const g = window.__game;
      g.bot.teleport(p[0], p[1]);
      g.follow.snapBehind(g.player.heading);
    }, LAWN);
    await sleep(1200);
    const rest = await page.evaluate(() => {
      const r = document.querySelector('.bu-stick-rest').getBoundingClientRect();
      return [r.left, r.top];
    });
    const s0 = await page.evaluate(STATE);
    await touch.press(1, rest[0], rest[1]);
    await touch.move(1, rest[0], rest[1] - 26);
    await sleep(1100);
    const s1 = await page.evaluate(STATE);
    const walked = Math.hypot(s1.x - s0.x, s1.z - s0.z);
    ok(walked > 0.8 && !s1.run, `${tag}: the stick walks the player (${walked.toFixed(1)} m in 1.1 s at ${s1.speed.toFixed(1)} m/s, not running)`, JSON.stringify(s1));
    await touch.move(1, rest[0], rest[1] - 60);
    await sleep(1100);
    const s2 = await page.evaluate(STATE);
    ok(s2.run && s2.speed > s1.speed * 1.3, `${tag}: pushed to the edge the stick runs (${s2.speed.toFixed(1)} m/s against ${s1.speed.toFixed(1)})`, JSON.stringify(s2));
    // ---- looking and jumping while the stick is held: three fingers at once
    const lx = W - insets[1] - (portrait ? 90 : 190);
    const ly = H * (portrait ? 0.52 : 0.45);
    await touch.press(2, lx, ly);
    await touch.move(2, lx - 84, ly + 4, 10);
    await sleep(250);
    const s3 = await page.evaluate(STATE);
    const turned = Math.abs(s3.yaw - s2.yaw);
    const jump = hud.out.find((e) => /bu-tb.*Jump/.test(e.name));
    await touch.press(3, jump.x + jump.w / 2, jump.y + jump.h / 2);
    await sleep(120);
    await touch.lift(3);
    await sleep(400);
    const s4 = await page.evaluate(() => ({ ...(() => { const g = window.__game; const p = g.player.body.position; return { x: p.x, z: p.z, run: g.input.isDown('run') }; })(), jumps: window.__jumps }));
    ok(turned > 0.25, `${tag}: a drag elsewhere turns the camera (${turned.toFixed(2)} rad) while the stick is held`);
    ok(Math.hypot(s4.x - s2.x, s4.z - s2.z) > 1 && s4.run, `${tag}: the player keeps running while looking around`);
    ok(s4.jumps >= 1, `${tag}: Jump works with two other fingers down (${s4.jumps} jump)`);
    await touch.liftAll();
    await sleep(500);
    const s5 = await page.evaluate(STATE);
    ok(!s5.run && s5.speed < 1, `${tag}: letting go stops the player`, JSON.stringify(s5));
    const tips = await page.evaluate(() => [...document.querySelectorAll('.bu-tip')].filter((t) => getComputedStyle(t).display !== 'none').length);
    ok(tips === 0, `${tag}: the first-time tips are gone once the stick and the look-drag have been used`);
    hud = await page.evaluate(READ_HUD);
    checkHud(`${tag} outdoors`, hud, insets);
    await sleep(500);
    await page.screenshot({ path: pic('3_walk') });
  }

  if (part('rotate') && !safe) {
    // ---- turn the phone in mid-game
    const before = await page.evaluate(STATE);
    await page.setViewportSize({ width: H, height: W });
    await sleep(900);
    const turnedHud = await page.evaluate(READ_HUD);
    const after = await page.evaluate(STATE);
    ok(after.mark === 'same-page' && Math.hypot(after.x - before.x, after.z - before.z) < 0.5 && after.frame > before.frame, `${tag}: turning the phone keeps the game (no reload, player where he was, frames still coming)`);
    ok(turnedHud.W === H && turnedHud.H === W, `${tag}: turned to ${turnedHud.W}x${turnedHud.H}`);
    checkCanvas(`${tag} turned`, turnedHud);
    checkHud(`${tag} turned`, turnedHud, insets);
    await page.setViewportSize({ width: W, height: H });
    await sleep(700);
    checkCanvas(`${tag} turned back`, await page.evaluate(READ_HUD));
  }

  if (part('panels') && !safe) {
    // ---- every panel fits: close button reachable, nothing wider than the screen
    const fits = async (name, opener, shot) => {
      await opener();
      await sleep(650);
      const r = await page.evaluate(() => {
        const vis = (el) => {
          const cs = getComputedStyle(el);
          const b = el.getBoundingClientRect();
          return cs.display !== 'none' && cs.visibility === 'visible' && b.width > 0 && b.height > 0;
        };
        const roots = [...document.querySelectorAll('.bu-modal, #ui > .wing, .fd-sheet')].filter((el) => !el.hidden && vis(el));
        const root = roots[roots.length - 1];
        if (!root) return null;
        const W = innerWidth;
        const H = innerHeight;
        const closes = [...root.querySelectorAll('[data-close], .bu-x, [data-act="close"], [aria-label="Close"], [aria-label="Back"]')].filter(vis).map((el) => el.getBoundingClientRect());
        const close = closes.find((b) => b.left >= -0.5 && b.top >= -0.5 && b.right <= W + 0.5 && b.bottom <= H + 0.5);
        const wide = [];
        for (const el of root.querySelectorAll('*')) {
          if (!vis(el)) continue;
          const b = el.getBoundingClientRect();
          // inside a sideways scroller (chips) things may run past the edge: that is the scroller's job
          let p = el.parentElement;
          let scroller = false;
          while (p && p !== root.parentElement) {
            const o = getComputedStyle(p).overflowX;
            if (o === 'auto' || o === 'scroll' || o === 'hidden') scroller = true;
            p = p.parentElement;
          }
          if (!scroller && (b.right > W + 1.5 || b.left < -1.5)) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 24)} ${b.left.toFixed(0)}..${b.right.toFixed(0)}`);
        }
        const kbd = [...root.querySelectorAll('kbd')].filter(vis).length;
        return { cls: String(root.className).slice(0, 40), close: close ? [close.left, close.top, close.width, close.height].map((v) => +v.toFixed(0)) : null, closes: closes.length, wide: wide.slice(0, 5), kbd };
      });
      ok(!!r && !!r.close && r.close[2] >= 44 && r.close[3] >= 44 && !r.wide.length, `${tag}: ${name} fits (close button on screen${r?.close ? ` at ${r.close[0]},${r.close[1]}, ${r.close[2]}x${r.close[3]}` : ''}, nothing wider than the screen)`, JSON.stringify(r));
      if (r) ok(r.kbd === 0, `${tag}: ${name} shows no keyboard key caps`, `${r.kbd} visible <kbd>`);
      await page.screenshot({ path: shot });
    };
    const ui = (id, arg) => () => page.evaluate(([i, a]) => window.__game.service('ui').open(i, a), [id, arg]);
    const shut = () => page.evaluate(() => { const g = window.__game; g.service('ui').close(); g.service('ui').close(); g.service('phone')?.close?.(); });
    const tabs = (t) => async () => {
      await page.evaluate(() => window.__game.service('ui').open('pause'));
      await sleep(200);
      await page.evaluate((x) => document.querySelector(`.bu-pause [data-tab="${x}"]`).click(), t);
    };
    // the menu and the map are opened the way a player does: Pause, and a tap on the minimap
    const pauseBtn = hud.out.find((e) => /bu-tools.*Pause/.test(e.name));
    await fits('pause menu', () => page.touchscreen.tap(pauseBtn.x + pauseBtn.w / 2, pauseBtn.y + pauseBtn.h / 2), pic('5_menu'));
    ok(await page.evaluate(() => window.__game.paused), `${tag}: the Pause button pauses`);
    await fits('settings', tabs('settings'), `screenshots/wip/mobile_${size}_settings.png`);
    await fits('controls', tabs('controls'), `screenshots/wip/mobile_${size}_controls.png`);
    await fits('credits', tabs('credits'), `screenshots/wip/mobile_${size}_credits.png`);
    await shut();
    await sleep(300);
    const mini = hud.out.find((e) => e.name.startsWith('.bu-mini'));
    await fits('full map', () => page.touchscreen.tap(mini.x + mini.w / 2, mini.y + mini.h / 2), pic('6_map'));
    await shut();
    await sleep(300);
    const phoneBtn = hud.out.find((e) => /bu-tools.*Phone/.test(e.name));
    if (ok(!!phoneBtn, `${tag}: the Phone button is beside Pause`)) {
      await fits('phone', () => page.touchscreen.tap(phoneBtn.x + phoneBtn.w / 2, phoneBtn.y + phoneBtn.h / 2), pic('7_phone'));
      ok(await page.evaluate(() => !!window.__game.service('phone')?.isOpen), `${tag}: the Phone button opens the phone`);
    }
    await shut();
    await sleep(300);
    await fits('album', ui('album'), `screenshots/wip/mobile_${size}_album.png`);
    await shut();
    await sleep(300);
    await fits('photo mode', ui('photo'), `screenshots/wip/mobile_${size}_photo.png`);
    await shut();
    await sleep(300);
    await fits('challenges', ui('modes', 'list'), `screenshots/wip/mobile_${size}_challenges.png`);
    await shut();
    await sleep(300);
  }

  if (part('context') && !safe) {
    // ---- the phone takes the graphics context away and gives it back
    const f0 = await page.evaluate(() => {
      const g = window.__game;
      window.__lose = g.renderer.getContext().getExtension('WEBGL_lose_context');
      window.__lose.loseContext();
      return g.frame;
    });
    await sleep(700);
    await page.evaluate(() => window.__lose.restoreContext());
    await sleep(1800);
    const back = await page.evaluate(() => ({ frame: window.__game.frame, lost: !!document.querySelector('.bu-lost'), gl: !window.__game.renderer.getContext().isContextLost() }));
    ok(back.gl && back.frame > f0 + 20 && !back.lost, `${tag}: a lost graphics context that comes back is recovered (drawing again, no notice)`, JSON.stringify(back));
    await page.evaluate(() => window.__lose.loseContext());
    await sleep(3200);
    const gone = await page.evaluate(() => {
      const b = document.querySelector('.bu-lost button');
      const r = b ? b.getBoundingClientRect() : null;
      return r ? { text: b.textContent, w: r.width, h: r.height, in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight } : null;
    });
    ok(!!gone && gone.in && gone.h >= 44, `${tag}: a context that stays lost shows "${gone?.text}" (never a frozen picture)`, JSON.stringify(gone));
    if (portrait || size === '640x360') await page.screenshot({ path: `screenshots/wip/mobile_${size}_lost.png` });
    await page.evaluate(() => window.__lose.restoreContext());
    await sleep(1500);
    ok(await page.evaluate(() => !document.querySelector('.bu-lost') && !window.__game.renderer.getContext().isContextLost()), `${tag}: and the notice goes away if the context does come back`);
  }

  // ---- the game runs badly: the offer to lower the graphics is a button to tap (no G key on a phone)
  if (part('slow') && !safe) {
    // most phones start on the low tier, which has nothing below it to offer: ask the way a phone on medium does
    await page.evaluate(() => {
      const g = window.__game;
      if (g.quality.tier === 'low') g.quality.tier = 'medium';
      g.events.emitAny('slowDevice', { fps: 18 });
    });
    await sleep(2200);
    const offer = await page.evaluate(() => {
      const t = document.querySelector('#ui .toast.action');
      if (!t) return null;
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height, in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 };
      };
      return { text: t.textContent.trim(), kbd: !!t.querySelector('kbd'), go: box(t.querySelector('[data-go]')), no: box(t.querySelector('[data-no]')), all: box(t) };
    });
    const fine = !!offer && !offer.kbd && offer.go.in && offer.no.in && offer.go.h >= 44 && offer.no.h >= 44 && offer.no.w >= 44;
    ok(fine, `${tag}: a slow phone is offered "${offer?.text}" as buttons of 44 px, no G key`, JSON.stringify(offer));
    if (portrait || size === '640x360') await page.screenshot({ path: `screenshots/wip/mobile_${size}_slow.png` });
    if (offer) {
      const before = await page.evaluate(() => window.__game.quality.tier);
      await page.touchscreen.tap(offer.go.x + offer.go.w / 2, offer.go.y + offer.go.h / 2);
      const went = await page.waitForURL(/[?&]q=(low|medium|high)/, { timeout: 15000 }).then(() => true, () => false);
      ok(went && !page.url().includes(`q=${before}`), `${tag}: a tap on it reloads a tier down (${before} -> ${(page.url().match(/[?&]q=(\w+)/) || [])[1]})`, page.url());
    }
  }

  ok(!errors.length, `${tag}: no page errors`, [...new Set(errors)].slice(0, 4).join(' | '));
  await ctx.close();

  // ---- the real first start, with the wake-up scene (a picture only)
  if (finished && part('wake')) {
    const c2 = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA });
    const p2 = await c2.newPage();
    await p2.routeWebSocket(/.*/, () => {});
    const e2 = [];
    p2.on('pageerror', (e) => e2.push(e.message));
    await p2.goto(`${BASE}?load=bg`, { waitUntil: 'domcontentloaded' });
    await p2.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 180000 });
    await sleep(900);
    await p2.tap('[data-go]');
    await sleep(4200);
    await p2.screenshot({ path: pic('2_wake') });
    const cine = await p2.evaluate(() => ({ cine: document.body.classList.contains('bu-cine'), controls: getComputedStyle(document.querySelector('.bu-touch')).visibility }));
    ok(cine.cine ? cine.controls === 'hidden' : true, `${tag}: during the wake-up scene the controls are away`, JSON.stringify(cine));
    ok(!e2.length, `${tag}: no page errors on a first start`, e2.slice(0, 3).join(' | '));
    await c2.close();
  }
}

try {
  for (const size of sizes) await run(size, null);
  if (part('safe')) {
    // a notch and a home indicator cannot be emulated: ?safe= sets the same CSS variables env() would
    if (sizes.includes('390x844')) await run('390x844', [47, 0, 34, 0]);
    if (sizes.includes('844x390')) await run('844x390', [0, 47, 21, 47]);
  }
} finally {
  await browser.close();
}
console.log(failures ? `\nmobile_check: ${failures} FAILED` : '\nmobile_check: all passed');
process.exit(failures ? 1 : 0);
