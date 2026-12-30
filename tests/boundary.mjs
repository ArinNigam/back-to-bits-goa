// Boundary escape tests. Tries to leave the allowed area at many points, in several ways:
//   head-on at run speed, at absurd speeds (40 and 90 m/s: tunnelling), while jumping, sliding along
//   the wall, and straight at every corner of the polygon.
// Three things must hold:
//   - the player is never found outside the polygon;
//   - `boundary.breaches` stays 0: the last-resort containment check (put the player back) never fires;
//   - the player never sinks into a wall: the distance to the edge never drops below the resting distance.
// The walls are tested twice: as the game runs them (exact limit + wall colliders), and with the exact
// limit switched off, to show what the colliders manage alone (reported, and held to a looser standard:
// nothing may get out at speeds a player or cycle can reach).
//   node tests/boundary.mjs [stepMetres=12]
import { launch, openGame } from './lib.mjs';

const stepM = Number(process.argv[2] || 12);
const { browser, page, logs } = await launch({ width: 640, height: 360 });
let failed = false;
try {
  await openGame(page, { q: 'low', freeze: '1' });
  const run = (stepM, strict) => page.evaluate(([stepM, strict]) => {
    const g = window.__game;
    const b = g.boundary;
    const p = g.player;
    g.setPaused(true);
    g.stepFixed(2);
    b.limitOn = strict;
    b.limitHits = 0;
    b.limitMax = 0;
    p.body.guardHits = 0;
    const startBreaches = b.breaches;
    const ring = b.outer;
    const n = ring.length;
    const report = { samples: 0, attempts: 0, escapes: [], breaches: 0, maxOutside: 0, deepest: 9, sank: 0, slowEscapes: 0, modes: {} };

    const SPEED = { fast: 40, faster: 90 };
    const rest = p.body.radius + p.body.skin;
    const attempt = (sx, sz, dx, dz, mode) => {
      // start a few metres inside, on the ground
      const y = g.campus.heightAt(sx, sz) + 0.2;
      p.respawnAt(sx, y, sz);
      p.mode = 'foot';
      p.externalControl = false;
      const speedOverride = SPEED[mode] || 0;
      b.lastSafe.set(sx, y, sz);
      const before = b.breaches;
      let worst = 0;
      let deepest = 9;
      const steps = speedOverride ? 90 : 300;
      for (let i = 0; i < steps; i++) {
        p.wish.set(dx, 0, dz);
        p.running = true;
        p.wantsToMove = true;
        if (mode === 'jump' && i % 20 === 0) p.jumpBuffer = 0.14;
        if (speedOverride) {
          p.velocity.x = dx * speedOverride;
          p.velocity.z = dz * speedOverride;
        }
        g.stepFixed(1);
        const pos = p.body.position;
        const d = b.distance(pos.x, pos.z);
        if (!b.contains(pos.x, pos.z)) {
          if (d > worst) worst = d;
          deepest = Math.min(deepest, -d);
        } else if (d < deepest) deepest = d;
      }
      report.attempts++;
      report.modes[mode] = (report.modes[mode] || 0) + 1;
      const gained = b.breaches - before;
      if (deepest < report.deepest) report.deepest = deepest;
      const out = gained > 0 || worst > 0.05;
      // sinking in: closer to the edge than the mover's resting distance (2 cm of slack for its own rounding)
      const sank = deepest < rest - 0.02;
      if (out || (strict && sank)) {
        report.escapes.push({ mode, from: [+sx.toFixed(1), +sz.toFixed(1)], dir: [+dx.toFixed(2), +dz.toFixed(2)], worst: +worst.toFixed(2), closest: +deepest.toFixed(3), containmentHits: gained });
      }
      if (sank) report.sank++;
      if (out && !speedOverride) report.slowEscapes++;
      if (worst > report.maxOutside) report.maxOutside = worst;
    };

    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const c = ring[(i + 1) % n];
      const ex = c[0] - a[0];
      const ez = c[1] - a[1];
      const len = Math.hypot(ex, ez);
      if (len < 0.5) continue;
      const tx = ex / len;
      const tz = ez / len;
      const nx = -tz; // outward
      const nz = tx;
      const count = Math.max(1, Math.floor(len / stepM));
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        const mx = a[0] + ex * t;
        const mz = a[1] + ez * t;
        const sx = mx - nx * 5;
        const sz = mz - nz * 5;
        if (!b.contains(sx, sz) || b.distance(sx, sz) < 2) continue;
        report.samples++;
        attempt(sx, sz, nx, nz, 'run');
        attempt(sx, sz, nx, nz, 'jump');
        attempt(sx, sz, nx, nz, 'fast');
        attempt(sx, sz, nx, nz, 'faster');
        // wall-slide: mostly along the wall, leaning into it, both directions
        const s1 = Math.hypot(nx * 0.45 + tx, nz * 0.45 + tz);
        attempt(sx, sz, (nx * 0.45 + tx) / s1, (nz * 0.45 + tz) / s1, 'slide');
        const s2 = Math.hypot(nx * 0.45 - tx, nz * 0.45 - tz);
        attempt(sx, sz, (nx * 0.45 - tx) / s2, (nz * 0.45 - tz) / s2, 'slide');
        // the same slide at speed: a long run along the wall is where the engine's mover slips
        attempt(sx, sz, (nx * 0.45 + tx) / s1, (nz * 0.45 + tz) / s1, 'fast');
        attempt(sx, sz, (nx * 0.45 - tx) / s2, (nz * 0.45 - tz) / s2, 'faster');
      }
      // corner: aim exactly at vertex `c` from inside along the bisector
      const d2 = ring[(i + 2) % n];
      const fx = d2[0] - c[0];
      const fz = d2[1] - c[1];
      const fl = Math.hypot(fx, fz) || 1;
      const bx = nx + -fz / fl;
      const bz = nz + fx / fl;
      const bl = Math.hypot(bx, bz);
      if (bl > 0.2) {
        const ox = bx / bl;
        const oz = bz / bl;
        const sx = c[0] - ox * 5;
        const sz = c[1] - oz * 5;
        if (b.contains(sx, sz) && b.distance(sx, sz) > 1.5) {
          attempt(sx, sz, ox, oz, 'corner');
          attempt(sx, sz, ox, oz, 'fast');
          attempt(sx, sz, ox, oz, 'faster');
          attempt(sx, sz, ox, oz, 'jump');
        }
      }
    }
    report.breaches = b.breaches - startBreaches;
    report.limitHits = b.limitHits;
    report.limitMax = b.limitMax;
    report.guardHits = p.body.guardHits;
    b.limitOn = true;
    g.setPaused(false);
    return report;
  }, [stepM, strict]);

  const show = (title, r) => {
    console.log(`${title}: ${r.samples} wall points, ${r.attempts} escape attempts`, JSON.stringify(r.modes));
    console.log(`  found outside: ${r.escapes.filter((e) => e.worst > 0.05).length}, containment-layer hits: ${r.breaches}, furthest outside: ${r.maxOutside.toFixed(2)} m, closest to the edge: ${r.deepest.toFixed(3)} m, attempts that sank into a wall: ${r.sank}`);
    console.log(`  exact limit stepped in ${r.limitHits} times (largest correction ${r.limitMax.toFixed(3)} m), wall guard ${r.guardHits} times`);
    for (const e of r.escapes.slice(0, 25)) console.log('  FAIL', JSON.stringify(e));
  };

  const full = await run(stepM, true);
  show('boundary, as the game runs it', full);
  if (full.escapes.length || full.breaches) failed = true;

  const walls = await run(stepM * 2, false);
  show('wall colliders alone (exact limit off)', walls);
  if (walls.slowEscapes) {
    console.log(`  the colliders alone let the player out ${walls.slowEscapes} times at ordinary speed`);
    failed = true;
  }
} catch (e) {
  console.error(e);
  failed = true;
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 20).join('\n'));
  await browser.close();
}
console.log(failed ? 'BOUNDARY TEST FAILED' : 'BOUNDARY TEST PASSED');
process.exit(failed ? 1 : 0);
