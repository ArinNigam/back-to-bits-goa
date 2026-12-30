// A wing check: Ice n Spice -> Placement Unit -> the lower passage -> Pragati -> left -> cafeteria -> stairs -> the
// centre of the B-Dome, and back; walls that stop you, a roof over the passage, Pragati's counter, hours, people, speed.
//
//   node tests/mab_a_check.mjs                      everything (about a minute and a half)
//   node tests/mab_a_check.mjs walk roof            only these parts: walk roof solid shop rooms people cycle fps
import { launch, openGame } from './lib.mjs';

const PARTS = ['walk', 'roof', 'solid', 'shop', 'rooms', 'people', 'cycle', 'fps'];
const asked = process.argv.slice(2).filter((a) => PARTS.includes(a));
const run = (p) => !asked.length || asked.includes(p);
const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};
const at = (r) => `at ${r.x}, ${r.y}, ${r.z}${r.failedAt >= 0 ? ` (leg ${r.failedAt})` : ''}`;
const PAD = 62.81, LOW = PAD + 0.6, MAIN = PAD + 5.2;

const { browser, page, logs } = await launch({ width: 1600, height: 900 });
try {
  await openGame(page, { freeze: 1, t: 10, w: 'clear', at: '150,-200' });
  await page.waitForFunction(() => window.__game.heroes.get('mab_a') && window.__game.heroes.get('b_dome') && window.__game.heroes.get('food_ins') && window.__game.services.get('mab_a'), null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.manual = true; // no frames of its own: the test steps the game
    g.setPaused(false);
    const frame = (id, f) => {
      const e = g.heroes.get(id).root.matrixWorld.elements;
      return (a, b, z = 0) => { const [x, y] = f(a, b); return [e[0] * x - e[8] * y + e[12], e[13] + z, e[2] * x - e[10] * y + e[14]]; };
    };
    const W = frame('mab_a', (u, v) => [v, u]); // plan coordinates of blender/mab_a.py: u into the block, v towards the dome
    const D = frame('b_dome', (x, y) => [x, y]); // the A side of the dome is at negative x
    const plan = (f, list) => list.map(([x, y]) => { const p = f(x, y); return [p[0], p[2]]; });
    const T = (window.T = { g, W, D, plan });
    const ins = g.heroes.markers('entrance').find((m) => m.hero === 'food_ins').position;
    T.ins = [ins.x, ins.z];
    // from Ice n Spice onto the covered walkway beside it, along it, to the Placement Unit's own platform
    T.walkway = [[104.0, -158.0], [124.0, -178.1], [152.6, -206.6], [164.6, -204.6]];
    T.front = plan(W, [[8.6, -7.4], [4.95, -4.6], [4.95, -1.2]]);
    T.lobby = plan(W, [[4.95, 1.4], [5.6, 3.0], [8.4, 5.4], [12.4, 8.0], [15.9, 8.0]]);
    T.outside = plan(W, [[9.5, -5.6], [15.9, -4.6], [15.9, 1.6]]);
    T.passage = plan(W, [[15.9, 13.5], [15.9, 32], [15.9, 49.5], [15.9, 60.5]]);
    T.corner = plan(D, [[-15.9, 6.9]]);
    T.lane = plan(D, [[-16.3, 10], [-16.3, 17], [-16.3, 24.0], [-15.4, 24.65], [-12.9, 24.65], [-11.2, 23.0], [-10.4, 22.2], [-2.0, 22.4], [-0.4, 22.4]]);
    T.stair = plan(D, [[-0.4, 20.8], [0, 17], [0, 13.2]]);
    T.atrium = plan(D, [[-3.1, 12.9], [-3.1, 11.2], [-3.1, 8.4], [-2.4, 3.0], [0, 0]]);
    T.inside = [...T.passage, ...T.corner, ...T.lane, ...T.stair, ...T.atrium];
    T.route = [T.ins, ...T.walkway, ...T.front, ...T.lobby, ...T.inside];
    T.bypass = [...T.walkway, ...T.outside, ...T.inside];
    T.shop = plan(D, [[-15.9, 6.75], [-14.3, 6.75], [-12.4, 6.75], [-12.2, 6.0]]);
    T.up = [...plan(W, [[15.9, 13], [15.9, 32], [15.9, 49], [15.9, 61]]), ...plan(D, [[-15.4, 6.7], [-13.2, 6.7], [-10.5, 5.6]])];
    T.north = plan(W, [[15.9, 36], [17.4, 40.7], [20.8, 40.9], [20.8, 46.1], [18.8, 46.1], [18.8, 40.8], [15.9, 40.7], [15.9, 48]]);
    T.ring = plan(W, [[15.9, 13], [22, 12.7], [40, 12.7], [49.8, 12.9], [49.8, 26], [49.8, 38.4], [36, 38.4], [22, 38.4], [15.9, 38.4]]);
    T.lawn = plan(W, [[15.9, 33.4], [19.6, 33.4], [30, 33.4], [44, 33], [44, 19], [32, 18.5], [30, 16.6], [19.4, 16.2], [15.9, 16.2]]);
    T.lt3 = plan(W, [[49.8, 38.4], [57, 38.4], [64, 38.4], [67.4, 38.4], [75.2, 45.5]]);
    T.lt4 = plan(W, [[67.4, 38.4], [85.4, 33.6]]);
    T.yard = plan(D, [[-16.3, 24.65], [-18.9, 24.65], [-21.5, 24.65]]);
    /** walk a list of points; no jumping allowed */
    T.go = (pts, y) => {
      if (y !== undefined) { g.bot.teleport(pts[0][0], pts[0][1], y); g.bot.simWait(0.4); }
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
    /** run the game (plugins, npcs) for some seconds */
    T.live = (s) => { for (let k = 0; k < s * 30; k++) g.advance(1 / 30); };
    T.prompt = () => { const it = g.interact.current; return it ? (typeof it.label === 'function' ? it.label() : it.label) : null; };
    T.use = () => {
      let said = null;
      const off = g.events.on('toast', (t) => (said = t.text));
      g.interact.current?.onUse();
      if (typeof off === 'function') off();
      return said;
    };
  });

  if (run('walk')) {
    console.log('\n== walking');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, o = {};
      T.live(1); // the glass doors learn the time of day
      const y0 = g.campus.heightAt(...T.ins) + 0.2;
      o.there = T.go(T.route, y0);
      o.back = T.go([...T.route].reverse());
      o.y0 = y0;
      o.bypass = T.go(T.bypass, g.physics.groundBelow(T.walkway[0][0], g.campus.heightAt(...T.walkway[0]) + 1.5, T.walkway[0][1], 4) + 0.1);
      o.bypassBack = T.go([...T.bypass].reverse());
      o.shop = T.go(T.shop, 62.81 + 0.7);
      o.shopOut = T.go([...T.shop].reverse());
      o.up = T.go(T.up, 62.81 + 5.3);
      o.upBack = T.go([...T.up].reverse());
      o.north = T.go(T.north, 62.81 + 0.7);
      o.down = T.go([...T.north].reverse());
      o.ring = T.go(T.ring, 62.81 + 0.7);
      o.ringUp = T.go(T.ring, 62.81 + 5.3);
      o.lawn = T.go(T.lawn, 62.81 + 0.7);
      o.lt3 = T.go(T.lt3, 62.81 + 0.7);
      o.lt4 = T.go(T.lt4, 62.81 + 0.6);
      o.yard = T.go(T.yard, 62.81 + 0.7);
      o.yardIn = T.go([...T.yard].reverse());
      const c = T.D(0, 0);
      o.centre = Math.hypot(o.there.x - c[0], o.there.z - c[2]);
      return o;
    });
    ok(R.there.reached && Math.abs(R.there.y - MAIN) < 0.3 && R.centre < 1, 'Ice n Spice -> Placement Unit -> passage -> Pragati corner -> left -> cafeteria -> stairs -> centre of the B-Dome', at(R.there));
    ok(R.back.reached && Math.abs(R.back.y - R.y0) < 0.6, 'and all the way back to Ice n Spice', at(R.back));
    ok(R.bypass.reached && Math.abs(R.bypass.y - MAIN) < 0.3, 'the same past the Placement Unit, through the brick arch', at(R.bypass));
    ok(R.bypassBack.reached, 'and back', at(R.bypassBack));
    ok(R.shop.reached && Math.abs(R.shop.y - LOW) < 0.2, 'into Pragati, up to the counter', at(R.shop));
    ok(R.shopOut.reached, 'and out again', at(R.shopOut));
    ok(R.up.reached && Math.abs(R.up.y - MAIN) < 0.3, 'upper corridor -> straight into the atrium', at(R.up));
    ok(R.upBack.reached && Math.abs(R.upBack.y - MAIN) < 0.3, 'and back into the wing', at(R.upBack));
    ok(R.north.reached && Math.abs(R.north.y - MAIN) < 0.3, 'the stair joins both corridors', at(R.north));
    ok(R.down.reached && Math.abs(R.down.y - LOW) < 0.3, 'and back down', at(R.down));
    ok(R.ring.reached, 'round the courtyard, lower floor', at(R.ring));
    ok(R.ringUp.reached && Math.abs(R.ringUp.y - MAIN) < 0.3, 'round the courtyard, upper floor', at(R.ringUp));
    ok(R.lawn.reached, 'across the lawn and back into the passage', at(R.lawn));
    ok(R.lt3.reached, 'covered walk to LT-3', at(R.lt3));
    ok(R.lt4.reached, 'covered walk to LT-4', at(R.lt4));
    ok(R.yard.reached && R.yardIn.reached, 'out to the yard beside the auditorium and in again', at(R.yardIn));
  }

  if (run('walk')) {
    // the covered walkway itself, over the whole width between its posts: from the road at the arches past Ice n Spice to the
    // Placement Unit and back; the feet never leave its paving
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, ways = g.services.get('walkways');
      const nodes = [[95.6, -149.6], [102.03, -156.62], [153.24, -207.42], [164.2, -204.7]];
      const line = (v) => nodes.map((p, i) => {
        const a = nodes[Math.max(0, i - 1)], b = nodes[Math.min(nodes.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [p[0] - ((b[1] - a[1]) / L) * v, p[1] + ((b[0] - a[0]) / L) * v];
      });
      const go = (pts) => {
        // inside the gateway over the road, and at the outer edge of the corner, floorAt() knows no height, though both are paved
        const known = (x, z) => Math.hypot(x - 94.76, z + 148.72) > 7.4 && Math.hypot(x - 153.24, z + 207.42) > 2.6;
        let last = null;
        const at = g.player.body.position, out = { stopped: null, off: 0, steps: 0, first: null };
        g.bot.teleport(pts[0][0], pts[0][1], (ways.floorAt(...pts[0]) ?? g.campus.heightAt(...pts[0])) + 0.1);
        g.bot.simWait(0.3);
        for (const [x, z] of pts.slice(1)) {
          let still = 0, lx = at.x, lz = at.z;
          for (let k = 0; k < 4000; k++) {
            const dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz);
            if (d < 0.4) break;
            if (k % 30 === 29) { still = Math.hypot(at.x - lx, at.z - lz) < 0.6 ? still + 1 : 0; lx = at.x; lz = at.z; }
            if (still >= 2) { out.stopped = [+at.x.toFixed(1), +at.z.toFixed(1)]; g.player.setWish(0, 0); return out; }
            g.player.setWish(dx / d, dz / d, false);
            g.stepFixed(1);
            const f = ways.floorAt(at.x, at.z) ?? (known(at.x, at.z) ? null : last ?? at.y);
            last = f;
            out.steps++;
            if (f === null || Math.abs(at.y - f) > 0.45) { out.off++; out.first ??= [+at.x.toFixed(1), +at.y.toFixed(1), +at.z.toFixed(1), f]; }
          }
        }
        g.player.setWish(0, 0);
        return out;
      };
      return [0, 1, -1].flatMap((v) => [[`${v} m, there`, go(line(v))], [`${v} m, back`, go(line(v).reverse())]]);
    });
    for (const [name, r] of R) ok(!r.stopped && !r.off && r.steps > 1000, `covered walkway, Ice n Spice to the Placement Unit, beside its middle by ${name}`, JSON.stringify(r));
    // out of the gateway by its small arch and on through the small arch of the pink wall, and back
    const S = await page.evaluate(() => {
      const T = window.T, g = T.g, e = g.heroes.get('food_ins_wall').root.matrixWorld.elements;
      const pts = [[-8.6, -17.2], [-6.5, -16.83], [-2.9, -16.83], [-2.9, -18.38], [1.6, -18.38]].map(([x, y]) => [e[0] * x - e[8] * y + e[12], e[2] * x - e[10] * y + e[14]]);
      return { out: T.go(pts, g.physics.groundBelow(pts[0][0], g.campus.heightAt(...pts[0]) + 1.5, pts[0][1], 4) + 0.1), back: T.go([...pts].reverse()) };
    });
    ok(S.out.reached && S.back.reached, 'through the small arches beside the road, both ways', `${at(S.out)}; ${at(S.back)}`);
  }

  if (run('roof')) {
    console.log('\n== a roof all the way');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, bare = [];
      let n = 0;
      const pts = [...T.plan(T.W, [[15.9, -7]]), ...T.plan(T.W, [[15.9, 1.6]]), ...T.inside];
      let y = g.physics.groundBelow(pts[0][0], 62.81 + 2, pts[0][1], 4);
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
    ok(R.bare.length === 0, 'an upward ray finds a roof at every step from the walkway to the atrium', `${R.n} rays, ${R.bare.length} open ${JSON.stringify(R.bare.slice(0, 6))}`);
  }

  if (run('solid')) {
    console.log('\n== nothing to walk under or through');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, W = T.W, D = T.D;
      const tries = [
        ['front range from the forecourt, middle bay', W, [-1, 20], [9, 20]], ['front range, end bay', W, [-1, 36], [9, 36]],
        ['Placement Unit, forecourt side', W, [-4, 6], [6, 6]], ['pavilion at the dome end', W, [-4, 44], [7, 44]],
        ['Chemical Engineering, from the lawn', W, [35, -6], [35, 6]], ['Chemical Engineering, far end', W, [66, 5], [55, 5]],
        ['far range', W, [66, 24], [55, 24]], ['dome-side range, from the service road', W, [34, 55], [34, 44]],
        ['stair block', W, [21, 54], [20, 45]], ['corner between wing and dome', W, [-3.5, 50.6], [8, 50.6]],
        ['the dome platform from below', D, [-20.3, -14], [-20.3, -27]], ['link, yard side', D, [-23.5, 13], [-15, 13]],
        ['workshop', W, [80, -47], [80, -60]], ['labs', W, [85, -30.5 + 7], [85, -40]], ['lab by LT-4', W, [90, 5], [90, -6]],
        ['from the courtyard lawn into a room', W, [34, 33], [34, 44]],
      ];
      return tries.map(([name, f, a, b]) => {
        const p = f(...a), q = f(...b);
        const y = g.campus.heightAt(p[0], p[2]);
        g.bot.teleport(p[0], p[2], y + 0.1);
        g.bot.simWait(0.4);
        const s = g.player.body.position, free = Math.hypot(s.x - p[0], s.z - p[2]) < 0.6;
        const r = g.bot.simWalk(q[0], q[2], { maxSteps: 500 });
        const total = Math.hypot(q[0] - p[0], q[2] - p[2]);
        return { name, free, left: r.dist, total, y: r.y - 62.81, reached: r.reached };
      });
    });
    for (const r of R) ok(r.free && !r.reached && r.left > 1.5, `stopped: ${r.name}`, `${(r.total - r.left).toFixed(1)} of ${r.total.toFixed(1)} m, feet at ${r.y.toFixed(2)}`);
    const S = await page.evaluate(() => {
      const T = window.T, g = T.g, holes = [];
      let n = 0;
      for (const z of [0.6, 5.2]) for (let v = 47.5; v < 62.5; v += 0.15) for (const u of [14.35, 15.2, 15.9, 16.6, 17.45]) {
        const p = T.W(u, v, z);
        const h = g.physics.groundBelow(p[0], p[1] + 0.6, p[2], 3);
        n++;
        if (h === null || p[1] - h > 0.3 || h > p[1] + 0.05) holes.push([u, +v.toFixed(2), z, h === null ? null : +(h - 62.81).toFixed(2)]);
      }
      return { n, holes };
    });
    ok(S.holes.length === 0, 'no slit in the floor between the wing and the dome', `${S.n} probes ${JSON.stringify(S.holes.slice(0, 4))}`);
  }

  if (run('shop')) {
    console.log('\n== Pragati');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, o = {}, A = g.services.get('mab_a');
      g.env.setTime(10);
      T.go(T.shop, 62.81 + 0.7);
      T.live(3);
      o.zone = g.heroes.currentZone;
      o.keeper = !!A.keepers.get('pragati')?.alive;
      const c = g.camera.position, p = g.player.body.position;
      o.cam = Math.hypot(c.x - p.x, c.z - p.z);
      o.prompt = T.prompt();
      let bought = null;
      g.events.on('bought', (e) => (bought = e));
      T.use();
      o.open = A.picker.isOpen;
      o.rows = document.querySelectorAll('.sh-pick:not([hidden]) [data-i]').length;
      document.querySelector('.sh-pick:not([hidden]) [data-i="1"]')?.click();
      o.bought = bought;
      document.querySelector('.sh-pick:not([hidden]) [data-close]')?.click();
      o.closed = !A.picker.isOpen;
      o.leave = T.go([...T.shop].reverse());
      // the evening: shut, and it says so
      g.env.setTime(22);
      T.live(2);
      o.night = T.go(T.shop.slice(0, 3), 62.81 + 0.7);
      T.live(1);
      o.nightPrompt = T.prompt();
      o.nightSaid = T.use();
      // nobody is locked in when it closes
      g.env.setTime(10);
      T.live(1);
      T.go(T.shop, 62.81 + 0.7);
      g.env.setTime(22);
      T.live(1);
      o.late = T.go([...T.shop].reverse());
      g.env.setTime(10);
      T.live(1);
      return o;
    });
    ok(R.zone === 'mab_a:a_pragati' && R.keeper, 'the player is in the shop and somebody is behind the counter', R.zone);
    ok(R.cam < 3.2, 'the camera stays in the shop', `${R.cam.toFixed(2)} m behind`);
    ok(R.prompt === 'Buy stationery or get a printout', 'the counter has a plain prompt', `"${R.prompt}"`);
    ok(R.open && R.rows >= 5 && R.bought?.item === 'printout' && R.closed, 'a printout can be bought and the list closes', JSON.stringify(R.bought));
    ok(R.leave.reached, 'and the player walks out', at(R.leave));
    ok(!R.night.reached && R.nightPrompt === 'Open the door' && /Pragati band/.test(R.nightSaid ?? ''), 'shut at night, with a line', `"${R.nightSaid}"`);
    ok(R.late.reached, 'nobody is locked in at closing time', at(R.late));
  }

  if (run('rooms')) {
    console.log('\n== Placement Unit, Student Welfare Division and the shut rooms');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, o = {};
      const stand = (f, a, b, z = 0.7) => { const p = f(a, b, z); g.bot.teleport(p[0], p[2], p[1]); T.live(1.5); };
      g.env.setTime(10);
      T.live(1);
      o.enter = T.go([...T.front, ...T.lobby.slice(0, 3)], 62.81 + 0.4);
      T.live(1.5);
      o.zone = g.heroes.currentZone;
      o.desk = !!g.services.get('mab_a').keepers.get('placement')?.alive;
      stand(T.W, 14.9, 22.5);
      o.room = [T.prompt(), T.use()];
      stand(T.D, -15.2, 13.2);
      o.swd = [T.prompt(), T.use()];
      g.env.setTime(20);
      stand(T.D, -15.2, 13.2);
      o.swdLate = T.use();
      o.night = T.go([...T.front, ...T.lobby.slice(0, 2)], 62.81 + 0.4);
      T.live(1);
      o.nightSaid = [T.prompt(), T.use()];
      o.open = T.go(T.bypass.slice(3), 62.81 + 0.4);
      g.env.setTime(10);
      o.boards = g.scene.children.filter((m) => /^(mab_a|mab_c|b_dome):boards$/.test(m.name)).length;
      return o;
    });
    ok(R.enter.reached && R.zone === 'mab_a:a_pu' && R.desk, 'the Placement Unit can be entered by day, somebody is at the desk', `${at(R.enter)}, zone ${R.zone}`);
    ok(R.room[0] === 'Open the door' && /^A502/.test(R.room[1] ?? ''), 'a shut room answers', R.room.join(' -> '));
    ok(R.swd[0] === 'Open the door' && /^STUDENT WELFARE/.test(R.swd[1] ?? ''), 'the Student Welfare Division answers', R.swd.join(' -> '));
    ok(/Office band/.test(R.swdLate ?? ''), 'and is shut in the evening', R.swdLate);
    ok(!R.night.reached && /Placement Unit band/.test(R.nightSaid[1] ?? ''), 'the Placement Unit is locked at night, with a line', R.nightSaid.join(' -> '));
    ok(R.open.reached, 'but the passage stays open at night', at(R.open));
    ok(R.boards === 3, 'boards are drawn', `${R.boards} meshes`);
  }

  if (run('people')) {
    console.log('\n== people');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g;
      const near = (h) => {
        g.env.setTime(h);
        const p = T.W(16.8, 30, 0.7);
        g.bot.teleport(p[0], p[2], p[1]);
        T.live(24);
        const P = g.services.get('mab_a').people;
        return {
          walkers: P.walkers.filter((w) => w.npc.alive).map((w) => ({ y: +(w.npc.position.y - 62.81).toFixed(2), v: +w.npc.speed.toFixed(2), k: w.k })),
          standers: P.standers.filter((s) => s.npc?.alive).length,
        };
      };
      return { day: near(10), night: near(23.5) };
    });
    ok(R.day.walkers.length >= 4, 'students walk the passage by day', JSON.stringify(R.day.walkers));
    ok(R.day.walkers.every((w) => w.y > 0.45 && w.y < 0.8), 'with their feet on the floor');
    ok(R.day.walkers.filter((w) => w.v > 0.3).length >= 3, 'and they keep moving');
    ok(R.day.standers >= 4, 'some stand about', `${R.day.standers}`);
    ok(R.night.walkers.length <= 1 && R.night.standers <= 3, 'hardly any at night', `${R.night.walkers.length} walking, ${R.night.standers} standing`);
  }

  if (run('cycle')) {
    console.log('\n== cycle');
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, cy = g.services.get('cycle'), out = {};
      g.env.setTime(10);
      const toasts = []; g.events.on('toast', (t) => toasts.push(t.text));
      // over open ground from either side (the covered walkway is itself a roofed zone: no cycles in it, as everywhere)
      const rides = { 'lawn to the brick arch': T.plan(T.W, [[24, -17], [17.5, -13], [15.9, -10], [15.9, -4], [15.9, 5], [15.9, 12]]), 'lawn to the Placement Unit': T.plan(T.W, [[-1, -17], [4, -12], [4.95, -8], [4.95, -3], [4.95, 2]]) };
      const a = T.W(0, 0), b = T.W(0, 1);
      // somebody may be standing in the way (a cycle stops behind a person): then ride again a little to the side, as a player would
      for (const [name, line] of Object.entries(rides)) for (const aside of [0, 1.3, -1.3]) {
        if (out[name] && out[name].ended !== 'riding') continue;
        const e0 = T.W(0, 0), e1 = T.W(aside, 0);
        const pts = line.map(([x, z]) => [x + e1[0] - e0[0], z + e1[2] - e0[2]]);
        const o = { pts: pts.length, blockedBefore: out[name]?.blocker }, [s, n] = pts;
        out[name] = o;
        const crashes = cy.system.crashes;
        toasts.length = 0;
        g.bot.teleport(s[0], s[1]);
        const id = cy.spawn(s[0], s[1], Math.atan2(n[0] - s[0], n[1] - s[1]));
        for (let k = 0; k < 40; k++) g.advance(1 / 60);
        cy.mount(id);
        for (let k = 0; k < 40; k++) g.advance(1 / 60);
        o.mounted = cy.riding;
        const p0 = g.player.body.position, x0 = p0.x, z0 = p0.z;
        let i = 1, x = x0, z = z0;
        let still = 0;
        for (let k = 0; k < 60 * 60 && cy.riding && i < pts.length && still < 240; k++) {
          still = cy.speed < 0.1 ? still + 1 : 0;
          const p = g.player.body.position;
          x = p.x; z = p.z;
          const dx = pts[i][0] - p.x, dz = pts[i][1] - p.z;
          if (Math.hypot(dx, dz) < 1.3) { i++; continue; }
          let e = Math.atan2(dx, dz) - cy.ride.heading;
          e = Math.atan2(Math.sin(e), Math.cos(e));
          cy.drive({ pedal: cy.speed < 2.6 ? 1 : 0, sprint: false, steer: Math.max(-1, Math.min(1, -e * 2.4)), back: cy.speed > 3.2 ? 0.6 : 0, hard: false });
          g.advance(1 / 60);
        }
        cy.drive(null);
        o.ended = cy.system.phase;
        if (cy.riding) {
          const who = (g.services.get('npc')?.crowd?.agents ?? []).filter((q) => q.alive).map((q) => [+Math.hypot(q.position.x - x, q.position.z - z).toFixed(2), q.name ?? q.role ?? '?']).sort((p, q) => p[0] - q[0])[0];
          const h = cy.ride.heading, hit = g.physics.raycast(x, g.player.body.position.y + 0.5, z, Math.sin(h), 0, Math.cos(h), 2.5, undefined, g.player.body.collider);
          o.blocker = { person: who, solid: hit ? +hit.toi.toFixed(2) : null, at: [+x.toFixed(1), +z.toFixed(1)] };
        } o.zone = g.heroes.currentZone; o.crashes = cy.system.crashes - crashes;
        for (let k = 0; k < 300; k++) g.advance(1 / 60);
        const front = (x, z) => +((x - a[0]) * (b[0] - a[0]) + (z - a[2]) * (b[2] - a[2])).toFixed(1); // metres along the passage; the arch is at 0
        const c = cy.cycles.find((c) => c.id === id) ?? cy.cycles[id];
        o.leg = i; o.rode = +Math.hypot(x - x0, z - z0).toFixed(1); o.last = front(x, z); o.cycle = front(c.pos.x, c.pos.z); o.toasts = [...toasts];
        if (cy.riding) cy.dismount();
      }
      return out;
    });
    for (const [name, r] of Object.entries(R)) ok(r.mounted && !r.crashes && r.rode > 3 && r.ended === 'foot' && r.cycle < 0.5 && r.cycle > -12, `by cycle, ${name}: the rider gets off and the cycle waits outside`, JSON.stringify(r));
  }

  if (run('fps')) {
    console.log('\n== speed');
    const views = [['Ice n Spice', [150, null, -165], [215, 68, -215]], ['forecourt', [196, null, -150], [205, 68, -200]]];
    for (const [name, h] of [['day', 10], ['night', 21]]) for (const [view, from, to] of views) {
      const F = await page.evaluate(async ({ h, from, to }) => {
        const T = window.T, g = T.g;
        g.env.setTime(h);
        g.bot.teleport(from[0], from[2]);
        const y = g.campus.heightAt(from[0], from[2]) + 2.6;
        g.follow.override = (cam) => { cam.position.set(from[0], y, from[2]); cam.lookAt(...to); };
        g.manual = false;
        await new Promise((r) => setTimeout(r, 1500));
        const rate = async () => {
          const f0 = g.frame, t0 = performance.now();
          await new Promise((r) => setTimeout(r, 2500));
          return ((g.frame - f0) * 1000) / (performance.now() - t0);
        };
        const fps = await rate();
        const root = g.heroes.get('mab_a').root, home = root.parent;
        root.removeFromParent();
        await new Promise((r) => setTimeout(r, 500));
        const without = await rate();
        home.add(root);
        g.manual = true;
        const i = g.renderer.info.render;
        const one = () => (g.advance(1 / 60), [i.calls, i.triangles]);
        const full = one();
        const hero = g.heroes.get('mab_a');
        const off = [hero.root, ...hero.instanced, ...g.scene.children.filter((m) => m.name === 'mab_a:boards')];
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
    const h = window.__game.heroes.get('mab_a');
    const count = { calls: 0, tris: 0, rooms: {} };
    h.root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry;
      count.tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      let p = o;
      while (p && !p.name.startsWith('INT_')) p = p.parent;
      if (p) count.rooms[p.name.split('__')[0]] = (count.rooms[p.name.split('__')[0]] ?? 0) + 1;
      else count.calls++;
    });
    return count;
  });
  // the two furnished rooms are 60 m apart and never drawn together
  const most = M.calls + 1 + Math.max(...Object.values(M.rooms));
  ok(M.tris < 90000 && most < 40, 'the model is within its budget', `${M.tris} triangles; ${M.calls} meshes + 1 for the boards, rooms ${JSON.stringify(M.rooms)}: at most ${most} drawn at once`);
  const errs = logs.filter((l) => /pageerror|\[error\]/.test(l) && /mab/i.test(l));
  ok(errs.length === 0, 'no errors from the wing in the console', errs.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} FAILED:\n  ${fails.join('\n  ')}` : '\nall ok');
process.exit(fails.length ? 1 : 0);
