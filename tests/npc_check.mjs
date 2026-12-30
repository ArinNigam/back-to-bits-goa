// caffeinate -dimsu node tests/npc_check.mjs [bg]
// Single browser, real game time. Set SHOTS=1 to refresh the four deliverables.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { launch, openGame, sleep } from './lib.mjs';

const load = process.argv[2] ?? 'all';
const shots = process.env.SHOTS === '1';
const params = {
  freeze: 1, load, only: 'nav,npc,ui,friends,vegetation,walkways', heroes: 'ah_hostel,library,mess_a,food_fk',
  at: '26,36', q: 'high', t: 16.5, w: 'clear', yaw: 4, pitch: 9, dist: 4.3,
};
if (process.platform === 'darwin') {
  const ps = execFileSync('ps', ['-axo', 'command'], { encoding: 'utf8' });
  assert(!/^\/Applications\/Google Chrome.* --headless/m.test(ps), 'Headless Chrome is busy');
}
const { browser, page, logs } = await launch();
const shot = async name => {
  if (shots) await page.screenshot({ path: fileURLToPath(new URL('../screenshots/friends_' + name + '.png', import.meta.url)) });
};
const press = async key => {
  await page.keyboard.press(key);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
};
const wait = (fn, arg, timeout = 8000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const phone = page.locator('.wing');
const place = async (x, z, yaw = 0) => {
  await page.evaluate(([x, z, yaw]) => {
    const g = window.__game;
    g.bot.teleport(x, z, undefined, Math.PI);
    g.bot.look(yaw, 9, 4.3);
  }, [x, z, yaw]);
  await sleep(700);
};
async function call(id, key = false) {
  await press('p');
  await phone.waitFor({ state: 'visible' });
  const t = await page.evaluate(() => window.__game.elapsed);
  if (key) await press('Enter');
  else await phone.locator('[data-id="' + id + '"]').click();
  await wait(id => window.__game.service('friends').calling?.id === id, id);
  await wait(() => window.__game.player.avatar.phone > .9);
  await wait(id => !!window.__game.service('friends').get(id), id);
  const spawn = await page.evaluate(id => {
    const g = window.__game, a = g.service('friends').get(id).position;
    const v = a.clone(); v.y += 1; v.project(g.camera);
    return { distance: a.distanceTo(g.player.body.position), hidden: v.z > 1 || v.z < -1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1 };
  }, id);
  console.log('calling', id, spawn);
  assert(spawn.hidden && spawn.distance > 38 && spawn.distance < 92);
  await wait(id => window.__game.service('friends').get(id)?.state === 'following', id, 24000);
  const dt = await page.evaluate(() => window.__game.elapsed) - t;
  console.log('arrived', id, dt.toFixed(2), 's');
  assert(dt < 24);
  assert(await page.evaluate(id => window.arrivals.includes(id), id));
}
async function dismiss(id) {
  await press('Tab');
  await phone.locator('[data-id="' + id + '"]').click();
  await phone.locator('[data-act=home]').click();
  await wait(id => window.__game.service('friends').get(id)?.state === 'leaving', id);
  // Turn away from the departing NPC after seeing them start to walk home.
  await sleep(2250);
  await page.evaluate(id => {
    const g = window.__game, b = g.service('friends').get(id), p = g.player.body.position;
    if (b) g.bot.look(Math.atan2(b.position.x - p.x, b.position.z - p.z) * 180 / Math.PI, 8, 3.2);
  }, id);
  await wait(id => !window.__game.service('friends').get(id), id, 9500);
  console.log('home', id);
}

async function perf(n) {
  const stats = await page.evaluate(async () => {
    const g = window.__game, f = g.service('friends'), npc = g.service('npc');
    const start = performance.now();
    let cost = 0, people = 0;
    for (let i = 0; i < 120; i++) {
      await new Promise(requestAnimationFrame);
      cost += f.cost;
      people += npc.crowd.stats.ms;
    }
    const r = g.renderer.info.render;
    return { fps: +(120000 / (performance.now() - start)).toFixed(2), calls: r.calls, triangles: r.triangles,
      friendsMs: +(cost / 120).toFixed(4), npcMs: +(people / 120).toFixed(4), heroTris: npc.stats.friendTriangles };
  });
  console.log(load, n, stats);
  return stats;
}

try {
  // Keep unrelated edits on the shared Vite server from reloading the test mid-walk.
  await page.routeWebSocket(/vite|token=/, () => {});
  await openGame(page, params);
  await wait(() => window.__game.heroes.settled, null, 60000);
  await page.evaluate(() => {
    const g = window.__game;
    window.arrivals = [];
    g.events.on('friendArrived', ({ id }) => window.arrivals.push(id));
  });
  await sleep(2300);
  const zero = await perf(0);
  await press('Tab');
  assert(await phone.isVisible());
  await shot('phone');
  await press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.id), 'tanvi');
  await press('ArrowRight');
  const before = await phone.locator('article').count();
  assert(before >= 3);
  await page.evaluate(() => window.__game.env.setTime(23.5));
  await wait(n => document.querySelectorAll('.wing article').length > n, before);
  await page.evaluate(() => window.__game.env.setTime(16.5));
  await press('ArrowLeft');
  await press('Escape');
  assert(await phone.isHidden());
  await place(27, -60);
  await call('kabir', true);
  await sleep(1800);
  await wait(() => window.__game.interact.current?.id === 'friend:kabir');
  await press('e');
  await phone.locator('[data-act=wait]').click();
  assert.equal(await page.evaluate(() => window.__game.service('friends').get('kabir').state), 'waiting');
  await press('e');
  await phone.locator('[data-act=follow]').click();
  await dismiss('kabir');
  await place(258, -15);
  await call('tanvi');
  await dismiss('tanvi');
  await place(26, 36, 4);
  await call('rocky');
  await sleep(1600);
  await page.evaluate(() => {
    const g = window.__game, buddy = g.service('friends').get('rocky');
    const result = window.walk = { min: Infinity, max: 0, metres: 0, frames: 0 };
    const prev = g.player.body.position.clone();
    g.add({ lateUpdate() {
      if (result.done) return;
      const p = g.player.body.position, a = buddy.position;
      result.metres += p.distanceTo(prev);
      prev.copy(p);
      const gap = Math.hypot(a.x - p.x, a.z - p.z);
      result.frames++;
      result.min = Math.min(gap, result.min);
      result.max = Math.max(gap, result.max);
    } });
    g.bot.look(157, 9, 3.9);
    window.firstLeg = g.bot.walkTo(39, 23, { timeout: 10 });
  });
  await sleep(2000);
  await shot('walk');
  const walk = await page.evaluate(async () => {
    const g = window.__game;
    const ok = await window.firstLeg && await g.bot.walkTo(84, -22, { run: true, timeout: 16 })
      && await g.bot.walkTo(26, 36, { run: true, timeout: 20 });
    return Object.assign(window.walk, { done: true, ok, pos: g.player.body.position.toArray() });
  });
  console.log('walk', walk);
  assert(walk.ok && walk.metres >= 150 && walk.min >= .57 && walk.max <= 12);
  await page.evaluate(() => window.__game.bot.look(4, 9, 4.3));
  await call('meher');
  await call('dhruv');
  await sleep(2200);
  assert(await page.evaluate(() => {
    const f = window.__game.service('friends');
    return f.following().length === 3 && !f.call('kabir');
  }));
  const three = await perf(3);
  console.log('friends + NPC ms delta', (three.friendsMs + three.npcMs - zero.friendsMs - zero.npcMs).toFixed(3));
  assert(three.friendsMs < 1);
  // Walk to open grass for a group portrait.
  assert(await page.evaluate(() => window.__game.bot.walkTo(18, 29, { timeout: 10 })));
  await page.evaluate(() => window.__game.bot.look(252, 12, 4.8));
  await sleep(2900);
  console.log('formation', await page.evaluate(() => {
    const g = window.__game;
    return g.service('friends').following().map(b => [b.id, b.position.distanceTo(g.player.body.position)]);
  }));
  await shot('lawns');
  await openGame(page, { ...params, touch: 1 });
  await wait(() => window.__game.heroes.settled, null, 60000);
  await wait(() => ['rocky','meher','dhruv'].every(id => window.__game.service('friends').get(id)));
  await sleep(1000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.bu-tool.tphone').click();
  await phone.waitFor({ state: 'visible' });
  await sleep(300);
  await shot('mobile');
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(200);
  assert(await phone.locator('[data-id=dhruv]').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  await phone.locator('header button').click();
  await page.setViewportSize({ width: 1600, height: 900 });
  assert(!logs.some(s => /^\[(error|pageerror)\]/.test(s)), logs.join('\n'));
} catch (error) {
  console.dir(await page.evaluate(() => {
    const g = window.__game, f = g?.service('friends');
    return { pos: g?.player.body.position, zone: g?.heroes.currentZone, prompt: g?.interact.current?.id, arrivals: window.arrivals,
      friends: f?.contacts.map(c => f.get(c.id)).filter(Boolean).map(b => ({ id: b.id, state: b.state, p: b.position, stuck: b.npc.stuck, route: b.npc.path, target: b.goal })) };
  }).catch(() => null), { depth: 5 });
  throw error;
} finally {
  await browser.close();
  if (logs.length) console.log([...new Set(logs)].slice(0, 8));
}
