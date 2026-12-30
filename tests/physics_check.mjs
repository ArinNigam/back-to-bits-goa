// Sanity checks on the physics foundation:
//  1. the render/CPU height function agrees with Rapier's heightfield (ray casts);
//  2. a walking player actually reaches the boundary wall and is stopped by it (so the escape test is meaningful);
//  3. walk / run speeds and jump height are what we expect.
import { launch, openGame } from './lib.mjs';
const { browser, page, logs } = await launch({ width: 640, height: 360 });
try {
  await openGame(page, { q: 'low', freeze: '1' });
  const r = await page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    g.setPaused(true);
    const out = {};
    // 1. heightfield agreement
    let maxErr = 0, sum = 0, n = 0, miss = 0;
    const gr = g.campus.ground;
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 4000; i++) {
      const x = gr.x0 + 5 + rnd() * (gr.width - 10);
      const z = gr.z0 + 5 + rnd() * (gr.depth - 10);
      // only open ground: skip points under roofs
      let under = false;
      for (const b of g.campus.json.buildings) {
        if (Math.abs(x - b.cx) < 90 && Math.abs(z - b.cz) < 90) { under = true; break; }
      }
      if (under) continue;
      const h = g.campus.heightAt(x, z);
      const hit = g.physics.raycast(x, h + 30, z, 0, -1, 0, 80);
      if (!hit) { miss++; continue; }
      const err = Math.abs(h + 30 - hit.toi - h);
      if (err > maxErr) maxErr = err;
      sum += err; n++;
    }
    out.heightfield = { samples: n, misses: miss, maxErrM: +maxErr.toFixed(4), meanErrM: +(sum / Math.max(1, n)).toFixed(5) };

    // 2. reach the wall
    const b = g.boundary;
    const ring = b.outer;
    let reached = 0, tried = 0, minD = 1e9;
    for (let i = 0; i < ring.length; i += 3) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      const ex = c[0] - a[0], ez = c[1] - a[1], len = Math.hypot(ex, ez);
      if (len < 12) continue;
      const nx = -ez / len, nz = ex / len;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      const sx = mx - nx * 5, sz = mz - nz * 5;
      if (!b.contains(sx, sz)) continue;
      p.respawnAt(sx, g.campus.heightAt(sx, sz) + 0.2, sz);
      for (let k = 0; k < 240; k++) { p.wish.set(nx, 0, nz); p.running = true; g.stepFixed(1); }
      const d = b.distance(p.body.position.x, p.body.position.z);
      tried++;
      if (d < 0.6 && b.contains(p.body.position.x, p.body.position.z)) reached++;
      if (d < minD) minD = d;
    }
    out.wall = { tried, reachedWall: reached, closestM: +minD.toFixed(3) };

    // 3. speeds and jump on open flat ground (cricket ground)
    const pitch = g.campus.json.areas.find((a) => a.sport === 'cricket' && a.area > 5000);
    const cx = pitch ? pitch.cx : 0, cz = pitch ? pitch.cz : 0;
    const y0 = g.campus.heightAt(cx, cz);
    p.respawnAt(cx, y0 + 0.2, cz);
    for (let k = 0; k < 60; k++) { p.wish.set(0, 0, 0); g.stepFixed(1); }
    const start = p.body.position.clone();
    for (let k = 0; k < 180; k++) { p.wish.set(1, 0, 0); p.running = false; g.stepFixed(1); }
    out.walkSpeed = +(p.body.position.distanceTo(start) / 3).toFixed(2);
    const s2 = p.body.position.clone();
    for (let k = 0; k < 180; k++) { p.wish.set(1, 0, 0); p.running = true; g.stepFixed(1); }
    out.runSpeed = +(p.body.position.distanceTo(s2) / 3).toFixed(2);
    for (let k = 0; k < 60; k++) { p.wish.set(0, 0, 0); g.stepFixed(1); }
    const gy = p.body.position.y;
    let peak = gy;
    p.jumpBuffer = 0.14;
    for (let k = 0; k < 90; k++) { g.stepFixed(1); if (p.body.position.y > peak) peak = p.body.position.y; }
    out.jumpHeight = +(peak - gy).toFixed(2);
    out.groundedAfterJump = p.body.grounded;
    out.feetVsTerrain = +(p.body.position.y - g.campus.heightAt(p.body.position.x, p.body.position.z)).toFixed(3);
    g.setPaused(false);
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 20).join('\n'));
  await browser.close();
}
