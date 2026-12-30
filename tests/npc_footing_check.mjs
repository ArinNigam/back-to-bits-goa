// caffeinate -dimsu node tests/npc_footing_check.mjs
// People keep their feet on the floor: put down on a stool, a small table or a bucket they stand beside it,
// and walking through one they do not climb it. Checked at the Gaza stall, whose porch is full of drum stools.
import assert from 'node:assert/strict';
import { launch, openGame } from './lib.mjs';

const { browser, page, logs } = await launch();
try {
  await openGame(page, { freeze: 1, only: 'nav,npc,food,ui', heroes: 'food_gaza', at: '-61.25,-34.65', q: 'high', t: 16, w: 'clear' });
  const out = await page.evaluate(() => {
    const g = window.__game;
    const ph = g.physics;
    const npc = g.service('npc');
    const step = (n) => {
      for (let i = 0; i < n; i++) g.advance(1 / 60);
    };
    const small = (c) => {
      const t = c.shapeType();
      if (t === 1) {
        const h = c.halfExtents();
        return Math.max(h.x, h.z) <= 0.95;
      }
      return (t === 10 || t === 0) && c.radius() <= 0.95;
    };
    // the player well away, so nobody here gets a physics capsule: this is about the cheap footing of the crowd
    g.bot.teleport(-78.1, -48.8);
    step(30);
    // furniture on and around the porch: small boxes and drums that stand 0.25 to 1.4 m off the floor
    const found = new Map();
    for (let x = -69; x <= -55; x += 0.12) {
      for (let z = -41; z <= -29; z += 0.12) {
        const from = g.campus.heightAt(x, z) + 1.5;
        const hit = ph.raycast(x, from, z, 0, -1, 0, 6);
        if (!hit || hit.toi <= 1e-4 || !small(hit.collider)) continue;
        const first = hit.collider.handle;
        const floor = ph.groundBelowIf(x, from, z, 6, (c) => c.handle !== first && !small(c));
        const top = from - hit.toi;
        if (floor === null || top - floor < 0.25 || top - floor > 1.4) continue;
        const f = found.get(first) ?? { n: 0, x: 0, z: 0, top, floor };
        f.n++;
        f.x += x;
        f.z += z;
        found.set(first, f);
      }
    }
    const pieces = [...found.values()].filter((f) => f.n >= 6).map((f) => ({ x: f.x / f.n, z: f.z / f.n, top: f.top, floor: f.floor, n: f.n }));
    pieces.sort((a, b) => b.n - a.n);
    const res = { pieces: pieces.length, put: [], walk: [], player: [g.player.body.position.x, g.player.body.position.z] };
    // 1. put down right on a piece of furniture
    for (const f of pieces.slice(0, 8)) {
      const h = npc.spawn({ x: f.x, z: f.z, label: null });
      const y0 = h.position.y;
      step(40);
      res.put.push({ rise: +(f.top - f.floor).toFixed(2), at0: +(y0 - f.floor).toFixed(3), at1: +(h.position.y - f.floor).toFixed(3), body: !!h.body });
      npc.remove(h);
    }
    // 2. walked straight through one (steered: the route finder would go round)
    for (const f of pieces.slice(0, 6)) {
      for (const [dx, dz] of [[1, 0], [0, 1]]) {
        const sx = f.x - dx * 1.3;
        const sz = f.z - dz * 1.3;
        const from = g.campus.heightAt(sx, sz) + 1.5;
        const sFloor = ph.groundBelowIf(sx, from, sz, 6, (c) => !small(c));
        if (sFloor === null || Math.abs(sFloor - f.floor) > 0.05) continue;
        const h = npc.spawn({ x: sx, z: sz, y: f.floor, label: null });
        h.noMask = true;
        let top = -1e9;
        let far = 0;
        for (let i = 0; i < 150; i++) {
          h.steer(f.x + dx * 1.6, f.z + dz * 1.6, 1.25);
          g.advance(1 / 60);
          // above the real floor under the feet (the edge of the porch is a step people do take)
          const p = h.position;
          const under = ph.groundBelowIf(p.x, g.campus.heightAt(p.x, p.z) + 1.5, p.z, 6, (c) => !small(c)) ?? f.floor;
          top = Math.max(top, p.y - Math.max(under, f.floor));
          far = Math.max(far, (p.x - sx) * dx + (p.z - sz) * dz);
        }
        res.walk.push({ rise: +(f.top - f.floor).toFixed(2), top: +top.toFixed(3), far: +far.toFixed(2), body: !!h.body });
        npc.remove(h);
      }
    }
    // 3. the same with the player close by: the people nearest the player move as physics capsules
    res.capsule = [];
    const drums = pieces.filter((f) => f.top - f.floor < 0.5);
    for (const f of drums.slice(0, 4)) {
      for (const [dx, dz] of [[1, 0], [0, 1]]) {
        const sx = f.x - dx * 1.3;
        const sz = f.z - dz * 1.3;
        const from = g.campus.heightAt(sx, sz) + 1.5;
        const sFloor = ph.groundBelowIf(sx, from, sz, 6, (c) => !small(c));
        if (sFloor === null || Math.abs(sFloor - f.floor) > 0.05) continue;
        // the player 5 m off to the side
        g.bot.teleport(f.x - dz * 5, f.z + dx * 5);
        step(20);
        const h = npc.spawn({ x: sx, z: sz, y: f.floor, label: null });
        let waited = 0;
        while (!h.body && waited++ < 90) g.advance(1 / 60);
        let top = -1e9;
        for (let i = 0; i < 170; i++) {
          h.steer(f.x + dx * 1.6, f.z + dz * 1.6, 1.25);
          g.advance(1 / 60);
          top = Math.max(top, h.position.y - f.floor);
        }
        res.capsule.push({ rise: +(f.top - f.floor).toFixed(2), top: +top.toFixed(3), end: +(h.position.y - f.floor).toFixed(3), body: !!h.body });
        npc.remove(h);
      }
    }
    return res;
  });
  console.log(JSON.stringify(out));
  assert(out.pieces >= 3, 'expected stools and tables on the Gaza porch, found ' + out.pieces);
  assert(out.put.length >= 3);
  for (const p of out.put) {
    assert(!p.body, 'the test wants people without a physics capsule');
    assert(Math.abs(p.at0) < 0.08 && Math.abs(p.at1) < 0.08, 'put down on furniture ' + p.rise + ' m high: feet at ' + p.at0 + ' / ' + p.at1 + ' above the floor');
  }
  const through = out.walk.filter((w) => w.far > 2.2);
  assert(through.length >= 3, 'walked through ' + through.length + ' pieces only');
  for (const w of through) assert(w.top < 0.12, 'climbed ' + w.top + ' m walking through furniture ' + w.rise + ' m high');
  const caps = out.capsule.filter((c) => c.body);
  assert(caps.length >= 2, 'wanted people with a physics capsule near the player, got ' + caps.length);
  for (const c of caps) assert(c.top < 0.2 && c.end < 0.12, 'a capsule climbed a stool ' + c.rise + ' m high: up to ' + c.top + ', ended at ' + c.end);
  const bad = logs.filter((l) => /pageerror/.test(l));
  assert.equal(bad.length, 0, bad.join('\n'));
  console.log('npc footing: ok (' + out.put.length + ' put down, ' + through.length + ' walked through, ' + caps.length + ' capsules at stools)');
} finally {
  await browser.close();
}
