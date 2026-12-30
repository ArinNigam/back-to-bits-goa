// C wing check: the covered way from the D-Spine through the brick arch and the wing to the B-Dome, the paved way in
// from the forecourt, walls that stop you, roofs over your head, the class in C301, cycles, people and speed.
//
//   node tests/mab_c_check.mjs                      everything (about a minute)
//   node tests/mab_c_check.mjs walk roof            only these parts: walk roof solid rooms people cycle fps
import { launch, openGame } from './lib.mjs';

const PARTS = ['walk', 'roof', 'solid', 'rooms', 'people', 'cycle', 'fps'];
const asked = process.argv.slice(2).filter((a) => PARTS.includes(a));
const run = (p) => !asked.length || asked.includes(p);
const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};
const at = (r) => `at ${r.x}, ${r.y}, ${r.z}${r.failedAt >= 0 ? ` (leg ${r.failedAt})` : ''}`;

const { browser, page, logs } = await launch({ width: 1600, height: 900 });
try {
  await openGame(page, { freeze: 1, t: 10, w: 'clear', at: '262,-94' });
  await page.waitForFunction(() => window.__game.heroes.get('mab_c') && window.__game.heroes.get('b_dome'), null, { timeout: 40000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.manual = true; // no frames of its own: the test steps the game
    g.setPaused(false);
    const frame = (id) => {
      const e = g.heroes.get(id).root.matrixWorld.elements;
      // model x, y (north), z (up) -> world
      return (x, y, z = 0) => [e[0] * x - e[8] * y + e[12], e[13] + z, e[2] * x - e[10] * y + e[14]];
    };
    const W = frame('mab_c');
    const D = frame('b_dome');
    const plan = (f, list) => list.map(([x, y]) => { const p = f(x, y); return [p[0], p[2]]; });
    const T = (window.T = { g, W, D, plan });
    // D-Spine's first leg -> brick arch -> hall -> street -> link -> beside the central block -> cafeteria -> stair -> atrium
    T.spine = plan(W, [[6.5, -15.5], [6.0, -6], [5.75, -1.4]]);
    T.street = plan(W, [[5.75, 1.0], [7.0, 2.6], [7.4, 9.2], [8.8, 11.0], [14.2, 10.6], [15.9, 13.5], [15.9, 32], [15.9, 50], [15.9, 58], [15.9, 66]]);
    T.lane = plan(D, [[16.4, 9.5], [16.4, 17], [16.4, 24.0], [15.4, 24.65], [12.9, 24.65], [11.0, 23.2], [10.4, 22.2], [2.0, 22.4], [0.4, 22.4]]);
    T.stair = plan(D, [[0.4, 20.8], [0, 17], [0, 13.2]]);
    T.atrium = plan(D, [[3.1, 12.9], [3.1, 11.2], [3.1, 8.4], [3.0, 5.0]]);
    T.route = [...T.spine, ...T.street, ...T.lane, ...T.stair, ...T.atrium];
    T.up = [...plan(W, [[8.8, 11.0], [8.8, 4.0], [9.4, 0.9], [13.1, 1.9], [13.1, 3.6], [13.1, 7.4], [11.45, 7.5], [11.45, 3.2], [15.6, 2.4], [15.9, 13], [15.9, 32], [15.9, 50], [15.9, 60], [15.9, 66]]), ...plan(D, [[15.4, 6.7], [13.2, 6.7], [10.5, 5.6]])];
    T.north = plan(W, [[15.9, 38], [17.4, 41.8], [20.65, 42.0], [20.65, 46.9], [18.8, 47.0], [18.8, 42.0], [15.9, 41.8], [15.9, 50]]);
    T.forecourt = plan(W, [[-31, -10], [-27, -8.2], [-22, -6], [-16.5, -4], [-11, -2.6], [-5.5, -1.95], [-1, -1.9], [3.4, -1.9], [5.75, -1.6], [5.75, 1.4]]);
    T.ring = plan(W, [[15.9, 13], [22, 12.7], [40, 12.7], [49.8, 12.9], [49.8, 26], [49.8, 39.5], [36, 39.5], [22, 39.5], [15.9, 39.5]]);
    T.lawn = plan(W, [[15.9, 34.5], [19.6, 34.5], [30, 34.5], [44, 34], [44, 19], [32, 18.5], [30, 16.6], [19.4, 16.2], [15.9, 16.2]]);
    T.lt = plan(W, [[49.8, 39.5], [57, 39.5], [64, 39.5], [66.6, 39.5], [74.6, 30.8], [76.8, 28.4]]);
    T.lt2 = plan(W, [[66.6, 39.5], [74.6, 48.6], [79.2, 52.9]]);
    /** walk a list of points; no jumping allowed */
    T.go = (pts, z, y) => {
      if (z !== undefined) { g.bot.teleport(pts[0][0], pts[0][1], y ?? 62.81 + z); g.bot.simWait(0.4); }
      // like bot.simPath without jumping, but the doors get their per-frame update too, as in the running game
      const p = g.player, at = p.body.position;
      const out = (reached, failedAt) => (p.setWish(0, 0), { reached, failedAt, x: +at.x.toFixed(2), y: +at.y.toFixed(2), z: +at.z.toFixed(2) });
      for (let i = 0; i < pts.length; i++) {
        let still = 0, lx = at.x, lz = at.z;
        for (let k = 0; ; k++) {
          const dx = pts[i][0] - at.x, dz = pts[i][1] - at.z, d = Math.hypot(dx, dz);
          if (d <= 0.5) break;
          if (k % 30 === 29) {
            still = Math.hypot(at.x - lx, at.z - lz) < 0.15 ? still + 1 : 0;
            lx = at.x; lz = at.z;
          }
          if (still >= 5 || k > 2400) return out(false, i);
          p.setWish(dx / d, dz / d, false);
          if (k % 6 === 0) g.heroes.update(0.1);
          g.stepFixed(1);
        }
      }
      return out(true, -1);
    };
  });

  if (run('walk')) {
    console.log('\n== walking');
    const R = await page.evaluate(() => {
      const T = window.T, o = {};
      const S = T.spine[0];
      const y0 = T.g.physics.groundBelow(S[0], 62.81 + 9.5, S[1], 6);
      o.spine = y0;
      o.there = T.go(T.route, y0 - 62.81 + 0.1);
      o.back = T.go([...T.route].reverse());
      o.main = T.go(T.forecourt, 6.7);
      o.out = T.go([...T.forecourt].reverse());
      o.upstairs = T.go(T.up, 1.45);
      o.down = T.go([...T.up].reverse());
      o.north = T.go(T.north, 1.45);
      o.ring = T.go(T.ring, 1.45);
      o.ringUp = T.go(T.ring, 5.3);
      o.lawn = T.go(T.lawn, 1.45);
      o.lt = T.go(T.lt, 1.45);
      o.lt2 = T.go(T.lt2, 1.5);
      return o;
    });
    const A = 62.81 + 5.2;
    ok(R.there.reached && Math.abs(R.there.y - A) < 0.3, 'D-Spine -> arch -> hall -> street -> cafeteria -> stair -> atrium', at(R.there));
    ok(R.back.reached && Math.abs(R.back.y - R.spine) < 0.5, 'and all the way back up to the D-Spine', at(R.back));
    ok(R.main.reached, 'forecourt -> paved way -> porch -> arch', at(R.main));
    ok(R.out.reached, 'and back up to the forecourt', at(R.out));
    ok(R.upstairs.reached && Math.abs(R.upstairs.y - A) < 0.3, 'hall stair -> upper corridor -> straight into the atrium', at(R.upstairs));
    ok(R.down.reached && Math.abs(R.down.y - 62.81 - 1.35) < 0.3, 'and back down to the hall', at(R.down));
    ok(R.north.reached && Math.abs(R.north.y - A) < 0.3, 'the north stair joins both corridors', at(R.north));
    ok(R.ring.reached, 'round the courtyard under the verandahs, lower floor', at(R.ring));
    ok(R.ringUp.reached && Math.abs(R.ringUp.y - A) < 0.3, 'round the courtyard, upper floor', at(R.ringUp));
    ok(R.lawn.reached, 'across the lawn and back into the street', at(R.lawn));
    ok(R.lt.reached, 'covered walk to LT-1', at(R.lt));
    ok(R.lt2.reached, 'covered walk to LT-2', at(R.lt2));
  }

  if (run('roof')) {
    console.log('\n== a roof all the way');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, bare = [];
      let n = 0;
      const pts = T.route;
      // follow the floor from point to point, so the right storey is tested
      let y = g.physics.groundBelow(pts[0][0], 62.81 + 9.5, pts[0][1], 6);
      for (let i = 0; i + 1 < pts.length; i++) {
        const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        for (let s = 0; s < L; s += 0.4) {
          const x = pts[i][0] + ((pts[i + 1][0] - pts[i][0]) * s) / L, z = pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * s) / L;
          y = g.physics.groundBelow(x, y + 0.7, z, 2.5) ?? y;
          n++;
          if (!g.physics.raycast(x, y + 1.85, z, 0, 1, 0, 16)) bare.push([+x.toFixed(1), +y.toFixed(1), +z.toFixed(1)]);
        }
      }
      return { n, bare };
    });
    ok(R.bare.length === 0, 'an upward ray finds a roof at every step from the D-Spine to the atrium', `${R.n} rays, ${R.bare.length} open ${JSON.stringify(R.bare.slice(0, 6))}`);
  }

  if (run('solid')) {
    console.log('\n== nothing to walk under or through');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, W = T.W, D = T.D;
      // from, towards (well inside), height above the pad; must not get past `max` of the way
      const tries = [
        ['west front, middle bay', W, [-0.5, 25], [9, 25]], ['west front, end bay', W, [-0.5, 37], [9, 37]],
        ['south pavilion, west gable', W, [-4, 8], [6, 8]], ['north pavilion', W, [-3, 46], [8, 46]],
        ['labs, south front', W, [35, -4], [35, 7]], ['labs, east end', W, [64, 6], [54, 6]],
        ['east range', W, [66, 24], [55, 24]], ['north range', W, [30, 56], [30, 45]],
        ['north stair', W, [19.8, 56], [19.8, 46]], ['link, forecourt side', W, [9, 60], [16, 60]],
        ['link, yard side', D, [23.5, 13], [15, 13]], ['corner of link and dome', D, [17, -1.5], [17, 7]],
        ['under the dome platform, from behind', D, [20.3, -14], [20.3, -27]], ['under it along the front block', D, [19.1, -14], [19.1, -27]],
        ['under it along the ramp wall', D, [21.6, -14], [21.6, -27]], ['under it aslant, from the wing', D, [25, -12], [18, -28]], ['under it from the side', D, [27.5, -24], [17, -24]],
        ['from the lawn under the verandah', W, [34, 34], [34, 45]], ['classroom front', W, [15.9, 19], [8, 19]],
      ];
      return tries.map(([name, f, a, b]) => {
        const p = f(...a), q = f(...b);
        const y = g.campus.heightAt(p[0], p[2]);
        g.bot.teleport(p[0], p[2], name === 'classroom front' ? 62.81 + 1.4 : y + 0.1);
        g.bot.simWait(0.4);
        const r = g.bot.simWalk(q[0], q[2], { maxSteps: 420 });
        const total = Math.hypot(q[0] - p[0], q[2] - p[2]);
        return { name, left: r.dist, total, y: r.y - 62.81, reached: r.reached };
      });
    });
    for (const r of R) ok(!r.reached && r.left > 1.5, `stopped: ${r.name}`, `${(r.total - r.left).toFixed(1)} of ${r.total.toFixed(1)} m, feet at ${r.y.toFixed(2)}`);
    // the dome's platform is shut all round: rays from under it, level with the knee and the chest, end at a wall, the steps or the ground
    const U = await page.evaluate(() => {
      const T = window.T, g = T.g, m = g.heroes.get('b_dome').root.matrixWorld.clone().invert().elements, open = [];
      let n = 0;
      for (const [x, y] of [[20.3, -22.5], [12, -24], [0, -24], [-12, -24], [-20.3, -22.5]]) for (const h of [0.5, 1.2]) for (let k = 0; k < 120; k++) {
        const a = (k * Math.PI) / 60, p = T.D(x, y), q = T.D(x + Math.cos(a), y + Math.sin(a));
        const Y = g.campus.heightAt(p[0], p[2]) + h, dx = q[0] - p[0], dz = q[2] - p[2];
        const hit = g.physics.raycast(p[0], Y, p[2], dx, 0, dz, 80);
        n++;
        const t = hit ? hit.toi : 80, wx = p[0] + dx * t, wz = p[2] + dz * t;
        const lx = m[0] * wx + m[8] * wz + m[12] , ly = -(m[2] * wx + m[10] * wz + m[14]);
        // the hollow under the front block and the atrium belongs to it (through the portal's foundations), but has no way out either
        const shut = ly < -19.6 ? Math.abs(lx) < 23.4 && ly > -52 : ly < -2.9 ? Math.abs(lx) < 18.65 : ly < 10.2 && Math.abs(lx) < 14.65;
        if (!hit || t < 0.05 || !shut) open.push([x, h, k * 3, +lx.toFixed(1), +ly.toFixed(1)]);
      }
      return { n, open };
    });
    ok(U.open.length === 0, 'no opening under the dome platform, on either side', `${U.n} rays, ${U.open.length} got out ${JSON.stringify(U.open.slice(0, 5))}`);
    // the seam between wing and dome: a fine comb of floor probes across it on both storeys
    const S = await page.evaluate(() => {
      const T = window.T, g = T.g, holes = [];
      let n = 0;
      for (const z of [1.35, 5.2]) for (let y = 49.5; y < 66; y += 0.15) for (const x of [14.35, 15.2, 15.9, 16.6, 17.45]) {
        const p = T.W(x, y, z);
        const h = g.physics.groundBelow(p[0], p[1] + 0.6, p[2], 3);
        n++;
        if (h === null || p[1] - h > 0.85 || h > p[1] + 0.05) holes.push([x, +y.toFixed(2), z, h === null ? null : +(h - 62.81).toFixed(2)]);
      }
      return { n, holes };
    });
    ok(S.holes.length === 0, 'no slit in the floor between the wing and the dome', `${S.n} probes ${JSON.stringify(S.holes.slice(0, 4))}`);
  }

  if (run('rooms')) {
    console.log('\n== C301 and the shut rooms');
    const R = await page.evaluate(async () => {
      const T = window.T, g = T.g, o = {};
      g.env.setTime(10);
      const inn = T.plan(T.W, [[15.9, 13.5], [13.4, 13.5], [10.5, 13.0], [10.5, 15.2]]);
      const back = T.plan(T.W, [[13.6, 22.8], [13.6, 24.5], [15.9, 24.5]]);
      o.enter = T.go(inn, 1.45);
      for (let k = 0; k < 90; k++) g.advance(1 / 30);
      o.zone = g.heroes.currentZone;
      const c = g.camera.position, p = g.player.body.position;
      o.cam = Math.hypot(c.x - p.x, c.z - p.z);
      o.pupils = g.services.get('npc').count;
      const free = T.plan(T.W, [[7.2, 13.0], [7.2, 22.6]]);
      o.aisle = T.go([...T.plan(T.W, [[10.5, 13.0]]), ...free, ...T.plan(T.W, [[10.5, 22.6]])]);
      o.leave = T.go([...T.plan(T.W, [[10.5, 22.6]]), ...back]);
      // a shut door answers
      const d = T.W(14.9, 29.5, 1.4);
      g.bot.teleport(d[0], d[2], d[1]);
      for (let k = 0; k < 20; k++) g.advance(1 / 30);
      const it = g.interact.current;
      o.prompt = it && (typeof it.label === 'function' ? it.label() : it.label);
      let said = null;
      const off = g.events.on('toast', (t) => (said = t.text));
      it?.onUse();
      if (typeof off === 'function') off();
      o.said = said;
      o.boards = g.scene.children.filter((m) => /^(mab_c|b_dome):boards$/.test(m.name)).length;
      return o;
    });
    ok(R.enter.reached && R.zone === 'mab_c:c301', 'C301 can be entered', `${at(R.enter)}, zone ${R.zone}`);
    ok(R.cam < 3.2, 'the camera stays in the room', `${R.cam.toFixed(2)} m behind`);
    ok(R.aisle.reached, 'the aisle between the tables is open', at(R.aisle));
    ok(R.leave.reached, 'and left by the other door', at(R.leave));
    ok(R.prompt === 'Open the door' && !!R.said, 'a shut room answers', `"${R.prompt}" -> "${R.said}"`);
    ok(R.boards === 2, 'boards are drawn', `${R.boards} meshes`);
  }

  if (run('people')) {
    console.log('\n== people');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g;
      const near = (h) => {
        g.env.setTime(h);
        const p = T.W(15.9, 30, 1.4);
        g.bot.teleport(p[0], p[2], p[1]);
        for (let k = 0; k < 30 * 24; k++) g.advance(1 / 30);
        const list = [];
        for (const w of T.people()?.walkers ?? []) if (w.npc.alive) list.push({ y: +(w.npc.position.y - 62.81).toFixed(2), v: +w.npc.speed.toFixed(2) });
        return { walkers: list, all: g.services.get('npc').count };
      };
      T.people = () => g.services.get('mab')?.people;
      return { day: near(10), night: near(23.5) };
    });
    ok(R.day.walkers.length >= 4, 'students walk the street by day', JSON.stringify(R.day.walkers));
    ok(R.day.walkers.every((w) => w.y > 0.4 && w.y < 1.6), 'with their feet on the floor');
    ok(R.day.walkers.filter((w) => w.v > 0.3).length >= 3, 'and they keep moving');
    ok(R.night.walkers.length < R.day.walkers.length && R.night.walkers.length <= 1, 'hardly any at night', `${R.night.walkers.length}`);
  }

  if (run('cycle')) {
    console.log('\n== cycle');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, cy = g.services.get('cycle'), o = {};
      g.env.setTime(10);
      const pts = T.forecourt;
      const s = pts[0], n = pts[1];
      const y = g.physics.groundBelow(s[0], 62.81 + 8, s[1], 6);
      g.bot.teleport(s[0], s[1], y);
      const id = cy.spawn(s[0], s[1], Math.atan2(n[0] - s[0], n[1] - s[1]));
      for (let k = 0; k < 40; k++) g.advance(1 / 60); // the game notices that the player is outdoors again
      cy.mount(id);
      for (let k = 0; k < 40; k++) g.advance(1 / 60);
      o.mounted = cy.riding;
      let i = 1, far = 0;
      o.crash = null;
      const off = cy.onCrash((c) => (o.crash = `${c.kind} at ${c.kmh.toFixed(0)} km/h`));
      for (let k = 0; k < 60 * 45 && cy.riding && i < pts.length; k++) {
        const p = g.player.body.position;
        const dx = pts[i][0] - p.x, dz = pts[i][1] - p.z;
        if (Math.hypot(dx, dz) < 1.1) { i++; continue; }
        let e = Math.atan2(dx, dz) - cy.ride.heading;
        e = Math.atan2(Math.sin(e), Math.cos(e));
        cy.drive({ pedal: cy.speed < 2.6 ? 1 : 0, sprint: false, steer: Math.max(-1, Math.min(1, -e * 2.4)), back: cy.speed > 3.2 ? 0.6 : 0, hard: false });
        g.advance(1 / 60);
        far = i;
      }
      o.leg = far;
      off();
      const at = T.g.player.body.position;
      const m = new (Object.getPrototypeOf(g.heroes.get('mab_c').root.matrixWorld).constructor)().copy(g.heroes.get('mab_c').root.matrixWorld).invert().elements;
      o.where = [m[0] * at.x + m[4] * at.y + m[8] * at.z + m[12], -(m[2] * at.x + m[6] * at.y + m[10] * at.z + m[14]), at.y - 62.81].map((v) => +v.toFixed(2));
      const npcs = g.services.get('npc');
      const c = cy.cycles[id].pos ?? cy.cycles[id].position ?? cy.cycles[id];
      o.parked = [m[0] * c.x + m[8] * c.z + m[4] * at.y + m[12], -(m[2] * c.x + m[10] * c.z + m[6] * at.y + m[14])].map((v) => +v.toFixed(2));
      o.near = (npcs.agents ?? npcs.people ?? []).filter?.((a) => a.alive !== false && Math.hypot(a.position.x - at.x, a.position.z - at.z) < 2).length ?? null;
      cy.drive(null);
      for (let k = 0; k < 60; k++) g.advance(1 / 60);
      o.riding = cy.riding;
      o.zone = g.heroes.currentZone;
      if (cy.riding) cy.dismount();
      return o;
    });
    // and nobody rides in under the dome's platform either
    const B = await page.evaluate(() => {
      const T = window.T, g = T.g, cy = g.services.get('cycle');
      const m = g.heroes.get('b_dome').root.matrixWorld.clone().invert().elements;
      return [[20.3, 20.3], [21.4, 19.4]].map(([xa, xb]) => {
        const s = T.D(xa, -7), e = T.D(xb, -30), h = Math.atan2(e[0] - s[0], e[2] - s[2]);
        g.bot.teleport(s[0], s[2]);
        const id = cy.spawn(s[0], s[2], h);
        for (let k = 0; k < 40; k++) g.advance(1 / 60);
        cy.mount(id);
        for (let k = 0; k < 40; k++) g.advance(1 / 60);
        const o = { mounted: cy.riding, far: -99, from: 0 };
        const where = () => { const p = g.player.body.position; return -(m[2] * p.x + m[10] * p.z + m[14]); };
        o.from = +where().toFixed(1);
        for (let k = 0; k < 60 * 12 && cy.riding; k++) {
          let d = h - cy.ride.heading;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          cy.drive({ pedal: cy.speed < 4 ? 1 : 0, sprint: false, steer: Math.max(-1, Math.min(1, -d * 2.4)), back: 0, hard: false });
          g.advance(1 / 60);
        }
        for (let k = 0; k < 90; k++) g.advance(1 / 60);
        o.far = +where().toFixed(2);
        cy.drive(null);
        if (cy.riding) cy.dismount();
        for (let k = 0; k < 60; k++) g.advance(1 / 60);
        return o;
      });
    });
    ok(B.every((r) => r.mounted && r.far > -20 && r.from - r.far > 5), 'a cycle ridden at the dome platform from behind is stopped at its wall (y -19.75)', JSON.stringify(B));
    ok(R.mounted && R.leg >= 5 && !R.crash, 'the paved way can be ridden down to the porch', `got to point ${R.leg} of 9, ${R.crash ?? 'no crash'}, wing frame ${R.where}, ${R.near} people within 2 m`);
    ok(R.mounted && !R.riding && R.parked[0] < -4 && R.parked[0] > -14, 'and there the cycle is parked, outside the porch', `at ${R.parked} in the wing's frame`);
  }

  if (run('fps')) {
    console.log('\n== speed');
    for (const [name, h] of [['day', 10], ['night', 21]]) for (const [view, from, to] of [['forecourt', [-33, -11, 8.4], [10, 20, 4]], ['D-Spine', [6.6, -15.5, 9.6], [6, 4, 2.5]]]) {
      const F = await page.evaluate(async ({ h, from, to }) => {
        const T = window.T, g = T.g;
        g.env.setTime(h);
        const a = T.W(...from), b = T.W(...to);
        g.bot.teleport(a[0], a[2], a[1] - 1.7);
        g.follow.override = (cam) => { cam.position.set(...a); cam.lookAt(...b); };
        g.manual = false;
        await new Promise((r) => setTimeout(r, 1500));
        const rate = async () => {
          const f0 = g.frame, t0 = performance.now();
          await new Promise((r) => setTimeout(r, 2500));
          return ((g.frame - f0) * 1000) / (performance.now() - t0);
        };
        const fps = await rate();
        const root = g.heroes.get('mab_c').root, home = root.parent;
        root.removeFromParent();
        await new Promise((r) => setTimeout(r, 500));
        const without = await rate();
        home.add(root);
        g.manual = true;
        const i = g.renderer.info.render;
        const one = () => (g.advance(1 / 60), [i.calls, i.triangles]);
        const full = one();
        const hero = g.heroes.get('mab_c');
        const off = [hero.root, ...hero.instanced, ...g.scene.children.filter((m) => m.name === 'mab_c:boards')];
        const par = off.map((o) => o.parent);
        off.forEach((o) => o.removeFromParent());
        const rest = one();
        off.forEach((o, k) => par[k]?.add(o));
        g.follow.override = null;
        return { fps, without, calls: full[0], tris: full[1], own: [full[0] - rest[0], full[1] - rest[1]], tier: g.quality.tier };
      }, { h, from, to });
      ok(F.fps > 50, `${view} view by ${name}`, `${F.fps.toFixed(1)} fps (${F.without.toFixed(1)} without the wing), tier ${F.tier}, 1600x900; whole frame ${F.calls} calls, ${(F.tris / 1e6).toFixed(2)} M triangles; the wing itself ${F.own[0]} calls, ${Math.round(F.own[1] / 1000)} k triangles (shadow passes included)`);
    }
  }
  const M = await page.evaluate(() => {
    const h = window.__game.heroes.get('mab_c');
    let calls = 0, tris = 0;
    for (const top of [h.root, ...h.instanced]) top.traverse((o) => {
      if (!o.isMesh) return;
      calls++;
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    });
    return { calls: calls + 1, tris };
  });
  ok(M.tris < 90000 && M.calls < 40, 'the model is within its budget', `${M.tris} triangles, ${M.calls} meshes (boards included)`);
  const errs = logs.filter((l) => /pageerror|\[error\]/.test(l) && /mab/i.test(l));
  ok(errs.length === 0, 'no errors from the wing in the console', errs.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} FAILED:\n  ${fails.join('\n  ')}` : '\nall ok');
process.exit(fails.length ? 1 : 0);
