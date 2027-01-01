// Umbrellas in the rain: open under the sky, shut under every roof.
//   WAIT=600 tmp/browser_queue.sh node tests/umbrella_check.mjs
import { fileURLToPath } from 'node:url';
import { launch, openGame, sleep } from './lib.mjs';
let bad = 0;
const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const { browser, page, logs } = await launch({ width: 1200, height: 760 });
try {
  await openGame(page, { freeze: 1, t: 16.5, w: 'rain', q: 'high', at: '26,36' });
  await page.waitForFunction(() => window.__game.env.rain > 0.3, null, { timeout: 20000 });
  // every indoor volume: does a look up from a person's head find the ceiling?
  const zones = await page.evaluate(() => {
    const g = window.__game, V = g.camera.position.constructor, out = [];
    for (const z of g.heroes.zones) {
      const m = z.inv.clone().invert(), miss = [];
      let n = 0;
      for (const fx of [-0.6, 0, 0.6]) for (const fz of [-0.6, 0, 0.6]) {
        const c = new V(fx, 0, fz).applyMatrix4(m);
        const fl = g.physics.groundBelow(c.x, c.y, c.z, 12);
        if (fl === null) continue;
        n++;
        if (!g.physics.raycast(c.x, fl + 1.7, c.z, 0, 1, 0, 40) && !g.heroes.indoorsAt(c.x, fl + 0.9, c.z)) miss.push([+c.x.toFixed(1), +fl.toFixed(1), +c.z.toFixed(1)]);
      }
      out.push({ id: z.id, indoor: z.extras.indoor ?? null, n, miss: miss.length, at: miss[0] });
    }
    return out;
  });
  const open = zones.filter((z) => z.miss);
  console.log(zones.length + ' zones, with open spots: ' + open.length);
  for (const z of open) console.log('  ', JSON.stringify(z));
  // only places that are open to the sky may be left over (indoor 0 or none)
  ok(!open.some((z) => z.indoor >= 0.2 && z.miss > 3), 'every indoor volume counts as indoors');
  // real people, everywhere people gather: force everyone to carry one
  const spots = process.env.SPOTS ? JSON.parse(process.env.SPOTS) : null;
  const places = spots ?? await page.evaluate(() => {
    const g = window.__game, V = g.camera.position.constructor, seen = {}, out = [['lawns', 26, 36, null], ['mess_d:hall', 661.5, -211.9, 65.4], ['dlt_e:atrium', 479.8, -122.8, 71.1], ['food_subspot:bay', 279.4, -45.8, 71.3], ['ah_78:z3', -64.3, -118, 67.8], ['nab:court', 446.8, -49.2, 72.1]];
    for (const z of g.heroes.zones) {
      const k = z.id.startsWith('walkway') ? 'walkway' : z.id.split(':')[0];
      if ((seen[k] = (seen[k] ?? 0) + 1) > 1) continue;
      const c = new V(0, 0, 0).applyMatrix4(z.inv.clone().invert());
      const fl = g.physics.groundBelow(c.x, c.y, c.z, 12);
      if (fl !== null) out.push([z.id, c.x, c.z, fl]);
    }
    return out;
  });
  let sky = 0, roof = 0;
  for (const [id, x, z, y] of places) {
    await page.evaluate(([x, z, y]) => {
      const g = window.__game;
      g.bot.teleport(x, z, y ?? undefined, 0);
      window.__t?.remove?.();
      const svc = g.service('npc');
      if (window.__h) svc.remove(window.__h);
      const at = g.player.body.position;
      window.__h = svc.spawn({ x: x + 0.9, y: y ?? undefined, z, heading: 0, role: 'prof', pose: 'stand', free: true, range: 60 });
      window.__h.umb = true;
    }, [x, z, y]);
    await sleep(1500);
    const r = await page.evaluate(() => {
      const g = window.__game, c = g.service('npc').crowd ?? window.__h.crowd;
      const res = { wrong: [], roof: 0, sky: 0 };
      for (const a of c.agents) {
        if (!a.alive || !a.figure || !a.umb || a.seated) continue;
        const p = a.position, hit = g.physics.raycast(p.x, p.y + 1.7, p.z, 0, 1, 0, 40);
        const up = a.figure.umbrella > 0;
        if (hit && (hit.collider.shapeType() !== 10 || hit.collider.radius() >= 1)) { res.roof++; if (up && a.speed < 0.1) res.wrong.push([a.role, +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)]); }
        else if (!hit) { if (up) res.sky++; }
      }
      const h = window.__h, zone = g.heroes.currentZone;
      return { ...res, zone, mine: h.figure ? h.figure.umbrella : null };
    });
    sky += r.sky; roof += r.roof;
    const inside = id !== 'lawns' && id !== 'nab:court';
    ok(r.wrong.length === 0 && (inside ? !r.mine : r.mine === 1), `${id}: under a roof ${r.roof}, umbrellas in the open ${r.sky}, mine ${r.mine} ${JSON.stringify(r.wrong)}`);
    if (id === 'lawns') await page.screenshot({ path: fileURLToPath(new URL('../screenshots/wip/umb_lawns.png', import.meta.url)) });
    if (id.startsWith('ah_hostel')) await page.screenshot({ path: fileURLToPath(new URL('../screenshots/wip/umb_hostel.png', import.meta.url)) });
  }
  ok(sky > 5 && roof > 10, `people seen: ${sky} umbrellas open, ${roof} people under roofs`);
  const errs = logs.filter((l) => /pageerror|\[error\]/.test(l));
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'ran to the end: ' + e.message); }
await browser.close();
console.log(bad ? bad + ' FAILED' : 'ALL PASSED');
process.exit(bad ? 1 : 0);
