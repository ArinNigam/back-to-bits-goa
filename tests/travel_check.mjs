// Domino's can be walked into, and quick travel from the map: only to places already found, to every one of them,
// never outside the limit, never stuck, not from a seat or a challenge, and off a cycle.
//   node tests/travel_check.mjs [dominos] [all] [card]
import { launch, openGame, sleep } from './lib.mjs';

const asked = process.argv.slice(2);
const run = (p) => !asked.length || asked.includes(p);
const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};
const { browser, page, logs } = await launch({ width: 390, height: 780 });
try {
  await openGame(page, { freeze: 1, q: 'low', t: 16, w: 'clear', at: '540,-60', touch: 1 });
  await page.evaluate(() => window.__game.heroes.loadAll());
  if (run('dominos')) {
    const R = await page.evaluate(() => {
      const g = window.__game, h = g.heroes.get('dominos'), e = h.root.matrixWorld.elements;
      const w = (x, z) => [e[0] * x + e[8] * z + e[12], e[2] * x + e[10] * z + e[14]];
      g.setPaused(false); g.manual = true;
      g.bot.teleport(551, -40);
      g.bot.simWait(0.5);
      g.heroes.door('dominos', 'DOOR_front', true); g.bot.simWait(1.5);
      const steps = [['front', w(-4.2, 8.6)], ['door', w(-4.2, 6.87)], ['terrace', w(-4.2, 4.5)], ['hall', w(-4.2, 1.3)], ['back of hall', w(1, -1)]];
      const out = steps.map(([n, p]) => { const r = g.bot.simWalk(p[0], p[1], { maxSteps: 900 }); const q = g.player.body.position; return { n, reached: r.reached, dist: +r.dist.toFixed(2), at: [q.x, q.y, q.z].map((v) => +v.toFixed(2)), edge: +g.boundary.distance(q.x, q.z).toFixed(2), inside: g.boundary.contains(q.x, q.z) }; });
      const corners = [[-11, -5], [11, -5], [11, 5], [-11, 5]].map(([x, z]) => { const p = w(x, z); return g.boundary.contains(p[0], p[1]); });
      for (let i = 0; i < 40; i++) g.places.update(0.4);
      return { out, corners, visited: g.places.isVisited('dominos'), breaches: g.boundary.breaches };
    });
    for (const s of R.out) ok(s.reached && s.inside, `Domino's: ${s.n}`, JSON.stringify(s));
    ok(R.corners.every(Boolean), "Domino's: the whole shop is inside the limit");
    ok(R.visited && !R.breaches, "Domino's: counted as visited, limit never had to step in");
    for (const [n, yaw, x, z] of [['front', 214, 545, -24], ['side', 120, 527, -12], ['back', 33, 0, 0]]) {
      await page.evaluate(([yaw, x, z]) => { const g = window.__game; if (x) g.bot.teleport(x, z); else { const e = g.heroes.get('dominos').root.matrixWorld.elements; g.bot.teleport(e[0] * -1 + e[12], e[2] * -1 + e[14], e[13] + 0.2); } g.manual = false; g.setPaused(false); g.bot.look(yaw, 12, 7); }, [yaw, x, z]);
      await sleep(1500);
      await page.screenshot({ path: `screenshots/wip/dominos_${n}.png` });
    }
  }
  if (run('all')) {
    const R = await page.evaluate(async () => {
      const g = window.__game; g.manual = false; g.setPaused(false);
      const travel = g.service('ui').travel;
      const list = g.places.list.filter((p) => p.listed !== false), bad = [];
      const none = await travel.go(list.find((p) => !g.places.isVisited(p.id)));
      for (const p of list) g.places.markVisited(p.id);
      const t = performance.now();
      const nap = window.setTimeout;
      window.setTimeout = (f, ms, ...a) => nap(f, Math.min(ms ?? 0, 5), ...a);
      for (const p of list) {
        g.manual = false;
        const went = await travel.go(p);
        g.manual = true;
        g.bot.simWait(0.6);
        const q = g.player.body.position, s = { x: q.x, y: q.y, z: q.z };
        const b = p.osm && g.campus.buildingsById.get(p.osm), H = g.player.heading, bl = b ? Math.hypot(b.cx - s.x, b.cz - s.z) : 0;
        const facing = bl > 2 ? ((b.cx - s.x) * Math.sin(H) + (b.cz - s.z) * Math.cos(H)) / bl : 1;
        let far = 0;
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          g.player.respawnAt(s.x, s.y + 0.03, s.z);
          for (let i = 0; i < 60; i++) { g.player.setWish(Math.sin(a), Math.cos(a), false); g.stepFixed(1); }
          far = Math.max(far, Math.hypot(q.x - s.x, q.z - s.z));
        }
        g.player.setWish(0, 0);
        g.player.respawnAt(s.x, s.y + 0.03, s.z);
        const d = Math.hypot((p.door?.x ?? p.x) - s.x, (p.door?.z ?? p.z) - s.z), up = s.y - g.campus.heightAt(s.x, s.z);
        if (!went || !g.boundary.contains(s.x, s.z) || far < 1 || d > 45 || up < -0.5 || up > 4 || facing < 0.7) bad.push({ id: p.id, facing: +facing.toFixed(2), went, far: +far.toFixed(2), d: +d.toFixed(1), up: +up.toFixed(2), at: [s.x, s.z].map((v) => +v.toFixed(1)) });
      }
      window.setTimeout = nap;
      return { none, n: list.length, bad, breaches: g.boundary.breaches, guard: g.service('residence')?.breaches, ms: Math.round(performance.now() - t) };
    });
    ok(R.none === false, 'a place not found yet: no travel');
    ok(!R.bad.length, `travel works to all ${R.n} places`, JSON.stringify(R.bad));
    ok(!R.breaches && !R.guard, 'no limit or hostel guard had to step in', JSON.stringify([R.breaches, R.guard, R.ms]));
  }
  if (run('card')) {
    await page.evaluate(() => { const g = window.__game; g.manual = false; g.setPaused(false); g.places.resetVisited(); g.places.markVisited('library'); g.bot.teleport(540, -60); g.service('ui').open('map', 'gaza'); });
    await sleep(700);
    ok(!(await page.$('.bu-pcard [data-jump]')) && !!(await page.$('.bu-pc-lock')), 'not visited: no button, a line says how to get it');
    await page.screenshot({ path: 'screenshots/wip/travel_locked.png' });
    await page.evaluate(() => { const u = window.__game.service('ui'); u.close?.(); u.closeAll?.(); });
    await page.evaluate(() => window.__game.service('ui').open('map', 'library'));
    await sleep(700);
    await page.screenshot({ path: 'screenshots/wip/travel_card.png' });
    await page.click('.bu-pcard [data-jump]');
    await sleep(2500);
    const at = await page.evaluate(() => { const g = window.__game, p = g.places.get('library'), q = g.player.body.position; return { d: Math.hypot(p.door.x - q.x, p.door.z - q.z), veil: document.querySelector('.bu-veil').classList.contains('on') }; });
    ok(at.d < 6 && !at.veil, 'the button brings the player to the library', JSON.stringify(at));
    await page.screenshot({ path: 'screenshots/wip/travel_arrived.png' });
    const B = await page.evaluate(async () => {
      const g = window.__game, t = g.service('ui').travel, p = g.places.get('library'), o = {};
      g.places.markVisited('a_mess');
      g.player.mode = 'seated'; o.seated = await t.go(p); g.player.mode = 'foot';
      const c = g.service('cycle'), q = g.player.body.position;
      const id = c.spawn(q.x + 1, q.z, 0); o.on = c.mount(id); o.riding = c.riding;
      o.ride = await t.go(g.places.get('a_mess')); o.after = c.riding; o.mode = g.player.mode;
      const m = g.places.get('a_mess'); o.d = Math.hypot(m.door.x - g.player.body.position.x, m.door.z - g.player.body.position.z);
      return o;
    });
    ok(B.seated === false, 'not from a seat');
    ok(B.on && B.riding && B.ride && !B.after && B.mode === 'foot' && B.d < 6, 'from a cycle: gets off, then travels', JSON.stringify(B));
  }
  const errs = logs.filter((l) => /error/i.test(typeof l === 'string' ? l : `${l.type} ${l.text}`));
  ok(!errs.length, 'no errors on the page', JSON.stringify(errs.slice(0, 4)));
} finally {
  await browser.close();
}
console.log(fails.length ? `${fails.length} FAILED` : 'all passed');
process.exit(fails.length ? 1 : 0);
