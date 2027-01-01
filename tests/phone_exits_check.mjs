// On a phone, with real taps only: everything that takes the player over (shop lists, food orders, games, seats,
// boards, beds) must work by touch AND let go again. Nothing here calls close(): only what a thumb can do.
//   node tests/phone_exits_check.mjs [only=<text in the id>]     GAME_URL=... for another build
// A close button that is merely on screen is not enough: the tap has to reach it (this is how the shops were
// broken on phones in the first release: "#ui > *" switched their pointer events off and only keys worked).
import { chromium } from 'playwright-core';
const BASE = process.env.GAME_URL || 'http://127.0.0.1:5173/';
const only = (process.argv.find((a) => a.startsWith('only=')) || '').slice(5);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
let fails = 0, passed = 0;
const ok = (c, m, x = '') => { c ? passed++ : fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${x ? '  ' + x : ''}`); return !!c; };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });

const held = () => {
  const g = window.__game;
  const why = [];
  if (g.input.uiCapture) why.push('window');
  if (g.player.mode !== 'foot') why.push(g.player.mode);
  if (g.follow.override) why.push('camera');
  if (g.player.externalControl) why.push('control');
  if (g.paused) why.push('paused');
  return why.join('+');
};
/** where a thumb can press: only buttons whose centre really receives the tap */
const reach = (sel) => {
  const all = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && r.width > 0 && getComputedStyle(e).visibility === 'visible'; });
  for (const e of all) {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const h = document.elementFromPoint(x, y);
    if (h && (h === e || e.contains(h))) return { x, y, t: e.textContent.trim().slice(0, 40) };
  }
  return all.length ? { blocked: all[0].textContent.trim().slice(0, 30) || sel } : null;
};
const CLOSE = '.sh-pick [data-close], .fd-sheet [data-close], .sac-g button, .wing [data-act=close], .bu-modal:not([hidden]) .bu-x, .bu-modal:not([hidden]) [data-close], [aria-label="Close"]';

async function open(size, mode = '&freeze=1') {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: UA });
  const page = await ctx.newPage();
  await page.routeWebSocket(/.*/, () => {});
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}?q=low&load=all${mode}&w=clear&t=13`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 100000 });
  await page.evaluate(async () => { const g = window.__game; await g.heroes.loadAll(); g.env.timeScale = 0; });
  await sleep(1500);
  const cdp = await ctx.newCDPSession(page);
  const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const stick = async (ms) => {
    const x = size.width * 0.2, y = size.height * 0.75;
    await T('touchStart', [{ x, y }]);
    for (let i = 1; i <= 5; i++) { await T('touchMove', [{ x, y: y - i * 11 }]); await sleep(16); }
    await sleep(ms);
    await T('touchEnd', []);
  };
  // a real thumb rests on the glass for about a tenth of a second: long enough for a menu to open under it
  const press = async (x, y) => { await T('touchStart', [{ x, y }]); await sleep(100); await T('touchEnd', []); };
  return { page, errors, stick, press, name: `${size.width}x${size.height}` };
}
const tap = async (s, sel) => { const b = await s.page.evaluate(reach, sel); if (!b || b.blocked !== undefined) return b; await s.press(b.x, b.y); await sleep(350); return b; };

/** stand where the thing can be used; true when its prompt is the current one */
const goTo = (s, id, hours) => s.page.evaluate(async ([id, hours]) => {
  const g = window.__game, it = g.interact.items.get(id);
  const wait = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
  g.env.setTime(hours);
  let label = null;
  const p = { x: it.position.x, y: it.position.y, z: it.position.z };
  for (const d of [0, 0.5, 0.9, 1.25]) for (let a = 0; a < (d ? 6.2 : 0.1); a += 1.05) {
    g.bot.teleport(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, p.y - 0.9);
    await wait(d ? 3 : 14);
    if (g.interact.current?.id === id) return true;
  }
  try { label = typeof it.label === 'function' ? it.label() : it.label; } catch { /* not now */ }
  return label ? false : null; // null: it has nothing to offer now (a plate to give back, food to pick up)
}, [id, hours]);

/** what a player would try, in order, until the game lets go */
async function escape(s) {
  const did = [];
  for (let i = 0; i < 16; i++) {
    const why = await s.page.evaluate(held);
    if (!why) return { free: true, did };
    const b = await tap(s, CLOSE);
    if (b?.blocked !== undefined) return { free: false, did, why, blocked: b.blocked };
    if (b) { did.push(`tap "${b.t}"`); continue; }
    if (why.includes('seated')) {
      const j = await tap(s, '.bu-tb.jump');
      if (j?.t && did.at(-1) !== `button "${j.t}"`) did.push(`button "${j.t}"`);
      if (!(await s.page.evaluate(held))) continue;
    }
    if (!why.includes('window')) { await s.stick(350); if (did.at(-1) !== 'stick') did.push('stick'); await sleep(300); }
    if (!(await s.page.evaluate(held))) continue;
    const c = await tap(s, '.bu-ctx');
    if (c?.t) did.push(`button "${c.t}"`);
    await sleep(500);
  }
  return { free: false, did, why: await s.page.evaluate(held) };
}

async function one(s, id, hours) {
  for (let i = 0; i < 25 && /^food:/.test(id) && (await s.page.evaluate(() => { const f = window.__game.service('food'); if (f.holding) f.eat(); return !!(f.holding || f.cooking); })); i++) await sleep(400);
  const at = await goTo(s, id, hours);
  if (at === null) return console.log(`--   ${id}: nothing to use now`);
  if (!at) { console.log(`--   ${id}: its prompt did not come up where the test stood, used directly`); await s.page.evaluate((i) => window.__game.interact.items.get(i).onUse(), id); }
  else {
    await sleep(120);
    const b = await tap(s, '.bu-ctx');
    if (!ok(b && b.blocked === undefined, `${s.name} ${id}: the action button can be tapped`, b?.t ?? JSON.stringify(b))) return;
  }
  await sleep(650);
  const why = await s.page.evaluate(held);
  if (!why && /^(food:[a-z]|shops:(mart|salon)$|sac:play|mab:pragati$|hostel:common:tt)/.test(id)) return ok(false, `${s.name} ${id}: opens and stays open`);
  if (!why) return ok(true, `${s.name} ${id}: does not hold the player`);
  const e = await escape(s);
  ok(e.free, `${s.name} ${id}: [${why}] and out again: ${e.did.join(', ')}`, e.free ? '' : `STUCK in ${e.why}${e.blocked ? `, "${e.blocked}" does not get the tap` : ''}`);
  if (!e.free) { // free the player for the next one
    await s.page.keyboard.press('Escape'); await sleep(300); await s.page.keyboard.press('KeyE'); await sleep(300);
    await s.page.evaluate(() => { const g = window.__game; g.service('sac-session')?.stop(); g.service('ui').close(); });
  }
}

/** buy something by tapping a row, then finish it */
async function buy(s, id, hours) {
  const at = await goTo(s, id, hours);
  if (!ok(at, `${s.name} ${id}: reached`)) return;
  await sleep(120); await tap(s, '.bu-ctx'); await sleep(300);
  ok((await s.page.evaluate(held)).includes('window'), `${s.name} ${id}: the list opens and stays open`);
  const food = id.startsWith('food:');
  await s.page.evaluate(() => { const g = window.__game; window.__ev = []; if (!window.__evOn) { window.__evOn = true; for (const e of ['foodOrdered', 'foodReady', 'foodEaten', 'bought']) g.events.onAny(e, () => window.__ev.push(e)); } });
  const row = await tap(s, food ? '.fd-item' : '.sh-list button');
  await sleep(200);
  const ev = () => s.page.evaluate(() => window.__ev);
  for (let i = 0; i < 30 && id === 'shops:salon' && !(await ev()).includes('bought'); i++) await sleep(400); // paid when it is done
  if (!food) { ok((await ev()).includes('bought'), `${s.name} ${id}: a tap buys "${row?.t ?? '?'}"`, row?.blocked !== undefined ? 'the tap does not reach the row' : ''); const e = await escape(s); if (!ok(e.free, `${s.name} ${id}: and out again`, e.did.join(', '))) await s.page.keyboard.press('Escape'); return; }
  if (!ok((await ev()).includes('foodOrdered'), `${s.name} ${id}: a tap orders "${row?.t ?? '?'}"`, row?.blocked !== undefined ? 'the tap does not reach the row' : '')) { await s.page.keyboard.press('Escape'); return; }
  for (let i = 0; i < 26 && !(await ev()).includes('foodEaten'); i++) { await tap(s, '.bu-ctx'); await sleep(350); }
  ok((await ev()).includes('foodEaten'), `${s.name} ${id}: picked up and eaten with taps`, (await ev()).join(' > '));
}

/** a whole mess meal: thali, a chair, eat, up again (once in the middle of it, once at the end) */
async function meal(s, half) {
  const tag = `${s.name} mess meal${half ? ', leaving half way' : ''}`;
  if (!ok(await goTo(s, 'mess_a:thali', 13), `${tag}: at the plates`)) return;
  await sleep(150); await tap(s, '.bu-ctx'); await sleep(700);
  const sat = await s.page.evaluate(async () => {
    const g = window.__game, h = g.heroes.get('mess_a');
    // along the counter, so that there is food on the plate
    for (const st of g.service('mess').state.halls.find((q) => q.id === 'mess_a').stations) { g.player.body.teleport(st.pos.x, st.pos.y + 0.05, st.pos.z); await new Promise((r) => setTimeout(r, 200)); }
    for (const m of h.markers.filter((q) => q.type === 'seat')) { g.player.body.teleport(m.position.x, m.position.y - 0.4, m.position.z); await new Promise((r) => setTimeout(r, 300)); if (g.interact.current?.id === 'mess:seat') return true; }
    return false;
  });
  if (!ok(sat, `${tag}: a chair offers itself`)) return;
  await tap(s, '.bu-ctx'); await sleep(half ? 2500 : 12500);
  ok((await s.page.evaluate(held)).includes('seated'), `${tag}: eating`);
  const e = await escape(s); ok(e.free, `${tag}: up again: ${e.did.join(', ')}`, e.why ?? '');
}
/** the restaurant: table, menu, order, eat, leave */
async function restaurant(s) {
  const at = await s.page.evaluate(async () => {
    const g = window.__game; g.env.setTime(13);
    for (const m of g.heroes.get('shopping_complex')?.markers ?? [...g.heroes.loaded?.values?.() ?? []].flatMap((h) => h.markers)) {
      if (!/^rc_/.test(m.name) || !['seat', 'shop'].includes(m.type)) continue;
      for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7], [1, 1], [-1, -1]]) { g.bot.teleport(m.position.x + dx, m.position.z + dz, m.position.y - 0.46); await new Promise((r) => setTimeout(r, 260)); if (g.interact.current?.id === 'shops:seat') return g.interact.current.label(); }
    }
    return null;
  });
  if (!ok(at === 'Get a table', `${s.name} restaurant: a table offers itself`, String(at))) return;
  await tap(s, '.bu-ctx'); await sleep(900);
  await s.page.evaluate(() => { window.__eat = 0; window.__game.events.onAny('foodEaten', () => window.__eat++); });
  await tap(s, '.bu-ctx'); await sleep(300);
  const row = await tap(s, '.sh-list button');
  ok(row?.t, `${s.name} restaurant: a tap orders "${row?.t ?? '?'}"`);
  for (let i = 0; i < 30 && !(await s.page.evaluate(() => window.__eat)); i++) { await sleep(400); if (await s.page.evaluate(() => /^Eat/.test(document.querySelector('.bu-ctx span').textContent))) await tap(s, '.bu-ctx'); }
  ok(await s.page.evaluate(() => window.__eat), `${s.name} restaurant: served and eaten`);
  const e = await escape(s); ok(e.free, `${s.name} restaurant: out again: ${e.did.join(', ')}`, e.why ?? '');
}

/** the interface's own screens: each closes with a tap on its own button */
async function screens(s) {
  for (const [id, arg] of [['pause'], ['map'], ['album'], ['photo'], ['idcard']]) {
    await s.page.evaluate(([i, a]) => window.__game.service('ui').open(i, a), [id, arg]); await sleep(600);
    if (!(await s.page.evaluate(held))) { ok(false, `${s.name} screen ${id}: opens`); continue; }
    const b = await tap(s, '.bu-modal:not([hidden]) [data-close]'); await sleep(200);
    ok(!(await s.page.evaluate(held)), `${s.name} screen ${id}: closes with a tap`, JSON.stringify(b)); await s.page.evaluate(() => { const u = window.__game.service('ui'); u.close(); u.close(); });
  }
  await tap(s, '.bu-tools [data-press=phone]'); await sleep(500);
  ok((await s.page.evaluate(held)).includes('window'), `${s.name} friends phone: opens`);
  const b = await tap(s, '.wing [data-act=close]'); ok(!(await s.page.evaluate(held)), `${s.name} friends phone: closes with a tap`, JSON.stringify(b));
}

const SKIP = /DOOR|door|gate|knock_|hostel:shut|closed|^mab:(b_dome|mab_|pu_)|^nab:d|lt_[ab]:(?!.*0)/;
const s0 = await open({ width: 390, height: 780 });
const ids = await s0.page.evaluate(() => [...window.__game.interact.items.keys()]);
const seen = {};
const list = ids.filter((id) => !SKIP.test(id) && (!only || id.includes(only))).filter((id) => {
  const fam = /^(shops|food|sac:play|hostel:common|nab)/.test(id) ? id : id.replace(/[#\d][\w.#:\-]*/g, '').replace(/^(\w+:seat).*/, '$1').replace(/^(lt:lt_\w).*/, '$1');
  seen[fam] = (seen[fam] ?? 0) + 1;
  return seen[fam] <= 1;
});
console.log(list.length + ' things to use');
// three phones side by side in one browser: two upright, one on its side
const s1 = await open({ width: 360, height: 640 });
const s2 = await open({ width: 780, height: 390 });
const lanes = [[], [], []];
list.forEach((id, i) => lanes[i % 3].push(id));
const night = (id) => (/^nab:(prom|dance)/.test(id) ? 20 : /nescafe|sbi|khet/.test(id) ? 11 : 13);
await Promise.all([s0, s1, s2].map(async (s, i) => {
  for (const id of ['food:gaza', 'food:ice_n_spice', 'food:food_king', 'food:amul', 'shops:mart', 'shops:salon'].filter((x, k) => k % 3 === i && (!only || x.includes(only)))) await buy(s, id, 17).catch((e) => ok(false, id, e.message));
  if (!only || only === 'eat') await (i === 0 ? meal(s, true) : i === 1 ? meal(s, false) : restaurant(s)).catch((e) => ok(false, 'eating', e.message));
  if (!only || only === 'screens') await screens(s).catch((e) => ok(false, 'screens', e.message));
  for (const id of lanes[i]) await one(s, id, night(id)).catch((e) => ok(false, id, e.message));
  ok(!s.errors.length, `${s.name}: no errors`, s.errors.slice(0, 3).join(' | '));
}));
// challenges only exist in the ordinary game (not with ?freeze): open the list, start one, leave it
if (!only || only === 'challenge') {
  const s = await open({ width: 390, height: 780 }, '&wake=0');
  await tap(s, '.bu-start [data-go]'); await sleep(600);
  await s.page.evaluate(() => window.__game.service('ui').open('modes', 'list')); await sleep(600);
  ok((await s.page.evaluate(held)).includes('window'), 'challenges: the list opens');
  const b = await tap(s, '.bu-modal:not([hidden]) [data-md=close]'); ok(!(await s.page.evaluate(held)), 'challenges: the list closes with a tap', JSON.stringify(b));
  await s.page.evaluate(() => { const g = window.__game; window.__ui = g.service('ui'); return g.service('modes').start('anc_run', { instant: true }); }); await sleep(900);
  ok(await s.page.evaluate(() => !!window.__game.service('modes').runner.run), 'challenge: started');
  const q = await tap(s, '.md-hud [data-md=quit]'); await sleep(400);
  ok(await s.page.evaluate(() => !window.__game.service('modes').runner.run), 'challenge: a tap on the cross leaves it', JSON.stringify(q));
  const e = await escape(s); ok(e.free, `challenge: back to walking ${e.did.join(', ')}`, e.why ?? '');
}
await browser.close();
console.log(`\n${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
