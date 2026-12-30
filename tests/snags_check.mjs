// Small faults found while reviewing the buildings, each with the check that would have caught it:
// the Gaza stall's counter and roof, the same at Ice 'n' Spice, the closed kitchen door of A-Mess and the way to its
// counter, people standing on hedges near the C wing, the back edge of the B-Dome's porch platform.
//
//   node tests/snags_check.mjs [gaza] [ins] [door] [mess] [hedge] [porch]
import { launch, openGame } from './lib.mjs';

const PARTS = ['gaza', 'ins', 'door', 'mess', 'hedge', 'porch'];
const asked = process.argv.slice(2).filter((a) => PARTS.includes(a));
const run = (p) => !asked.length || asked.includes(p);
const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};

const { browser, page } = await launch({ width: 1280, height: 720 });
try {
  await openGame(page, { freeze: 1, t: 10, w: 'clear', at: '-66,-40', heroes: 'food_gaza,food_ins,food_ins_wall,mess_a,mab_a,mab_c,b_dome,library' });
  await page.evaluate(() => {
    const g = window.__game;
    g.manual = true;
    g.setPaused(false);
    const both = (id) => {
      const m = g.heroes.get(id).root.matrixWorld, e = m.elements, i = m.clone().invert().elements;
      return {
        // model x, y (north), z (up) <-> world
        out: (x, y, z = 0) => [e[0] * x - e[8] * y + e[12], e[13] + z, e[2] * x - e[10] * y + e[14]],
        in: (p) => [i[0] * p.x + i[8] * p.z + i[12], -(i[2] * p.x + i[10] * p.z + i[14]), p.y - e[13]],
      };
    };
    const T = (window.T = { g, both });
    /** put the player on a spot of a model and push him in a direction, jumping whenever he stands; what() sees every step */
    T.push = (f, from, dir, seconds, jump, what) => {
      const p = f.out(...from);
      g.player.respawnAt(p[0], p[1] + 0.03, p[2]);
      g.bot.simWait(0.15);
      const a = f.out(0, 0), b = f.out(...dir), L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      for (let k = 0; k < seconds * 60; k++) {
        g.player.setWish((b[0] - a[0]) / L, (b[2] - a[2]) / L, false);
        if (jump && g.player.body.grounded) g.player.queueJump();
        g.stepFixed(1);
        what(f.in(g.player.body.position), g.player.body.grounded);
      }
      g.player.setWish(0, 0);
    };
  });

  if (run('gaza')) {
    const R = await page.evaluate(() => {
      const T = window.T, f = T.both('food_gaza'), o = { inside: [], through: [], onRoof: [] };
      const F = 0.284, W = 2.8, r2 = (v) => v.map((n) => +n.toFixed(2));
      // over the counter
      for (const x of [-0.6, -0.2, 0.2, 0.7]) {
        let worst = null;
        T.push(f, [x, -0.95, F], [0, 1], 4, true, (q) => { if (q[1] > 0.45 && Math.abs(q[0]) < W && (!worst || q[1] > worst[1])) worst = q; });
        if (worst) o.inside.push(r2(worst));
      }
      // from the kitchen up through the sheet over it: the head may not pass the slope
      for (const x of [-2, 0, 1.8]) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0]]) {
        let worst = null;
        T.push(f, [x, 1.9, F], [dx, dy], 3, true, (q) => {
          const over = q[2] + 1.74 - (F + 3.05 - (0.69 / 3.62) * Math.max(0, q[1]));
          if (q[1] > 0.4 && q[1] < 3.3 && Math.abs(q[0]) < W && over > 0.12 && (!worst || over > worst[3])) worst = [...q, over];
        });
        if (worst) o.through.push(r2(worst));
      }
      // onto the roof from anything outside that can be climbed
      const starts = { bin: [-3.6, -0.6, 0.89], table: [1.75, -2.35, F + 1.06], chairs: [-4.4, -1.2, 0.2], plastic: [-5.2, -1.2, 0.45], stool: [-2, -1.75, F + 0.45], ground: [3.6, 1.5, 0.2], behind: [0, 4.4, 0.3] };
      for (const [name, s] of Object.entries(starts)) for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6;
        let best = -9;
        T.push(f, s, [Math.cos(a), Math.sin(a)], 1.6, true, (q, grounded) => { if (grounded && Math.abs(q[0]) < 3.7 && q[1] > -3.8 && q[1] < 3.8) best = Math.max(best, q[2]); });
        if (best > F + 2.2) o.onRoof.push([name, k * 30, +best.toFixed(2)]);
      }
      return o;
    });
    ok(!R.inside.length, 'Gaza: nobody climbs over the counter into the kitchen', JSON.stringify(R.inside));
    ok(!R.through.length, 'Gaza: the roof over the kitchen is solid', JSON.stringify(R.through.slice(0, 4)));
    ok(!R.onRoof.length, 'Gaza: the roof cannot be climbed from outside (7 places, 12 directions, jumping)', JSON.stringify(R.onRoof.slice(0, 6)));
  }

  if (run('ins')) {
    const R = await page.evaluate(() => {
      const T = window.T, f = T.both('food_ins'), o = { inside: [], kitchen: [], onRoof: [], queue: null };
      const F = 0.14, HEAD = 1.74, r2 = (v) => v.map((n) => +n.toFixed(2));
      // over the counter (its middle line is y = -0.3), through every bay. The roof hangs 2.63 m over the floor, so nobody fits on
      // the counter; the sheet along the front stays without a collider: with one, the roof can be climbed from the bins
      for (const x of [-4.4, -2.3, -1.2, 0, 1.2, 2.4, 3.2, 4.4]) {
        let worst = null;
        T.push(f, [x, -0.98, F], [0, 1], 4, true, (q) => { if (q[1] > 0.2 && Math.abs(q[0]) < 5 && (!worst || q[1] > worst[1])) worst = q; });
        if (worst) o.inside.push(r2(worst));
      }
      // from the kitchen up through the roof
      for (const x of [-2, 0, 2]) for (const d of [[0, 1], [0, -1], [1, 0]]) {
        let worst = 0;
        T.push(f, [x, 1.4, F], d, 2, true, (q) => { if (q[1] > 0.2 && q[1] < 3.6 && Math.abs(q[0]) < 5) worst = Math.max(worst, q[2] + HEAD - F); });
        if (worst > 2.75) o.kitchen.push([x, ...d, +worst.toFixed(2)]);
      }
      // onto the roof from anything outside that can be climbed
      const starts = { bin: [-5, -4.35, 1.26], bin2: [-5, -5, 1.26], crate: [3.95, -4.25, 0.58], stool: [2.81, -3.24, 0.6], stool2: [-2.61, -3.24, 0.6], table: [-3.3, -5.4, 0.9], table2: [2.7, -5.5, 0.9], counter: [0, -0.55, 1.16], left: [-5.8, 1, 0.4], right: [5.8, 1, 0.4], behind: [0, 4.6, 0.4] };
      for (const [name, s] of Object.entries(starts)) for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6;
        let best = -9;
        T.push(f, s, [Math.cos(a), Math.sin(a)], 1.6, true, (q, grounded) => { if (grounded && Math.abs(q[0]) < 5.6 && q[1] > -4.2 && q[1] < 4.2) best = Math.max(best, q[2]); });
        if (best > F + 2.2) o.onRoof.push([name, k * 30, +best.toFixed(2)]);
      }
      // and the queue still walks in under the sheet, up to the counter
      T.push(f, [0.6, -4.7, F], [0, 1], 3, false, (q) => { o.queue = r2(q); });
      return o;
    });
    ok(!R.inside.length, 'Ice n Spice: nobody climbs over the counter into the kitchen', JSON.stringify(R.inside));
    ok(!R.kitchen.length, 'Ice n Spice: the roof over the kitchen is solid', JSON.stringify(R.kitchen.slice(0, 4)));
    ok(!R.onRoof.length, 'Ice n Spice: the roof cannot be climbed from outside (11 places, 12 directions, jumping)', JSON.stringify(R.onRoof.slice(0, 8)));
    ok(R.queue[1] > -1.3 && R.queue[1] < -0.8, 'Ice n Spice: one walks in under the sheet up to the counter', JSON.stringify(R.queue));
  }

  if (run('door')) {
    const R = await page.evaluate(() => {
      const T = window.T, f = T.both('mess_a');
      const p = f.out(11.55, -6.4);
      T.g.bot.teleport(p[0], p[2]);
      for (let k = 0; k < 90; k++) T.g.advance(1 / 60); // the hall is furnished when the player is near
      return [-0.55, -0.3, 0, 0.3, 0.55, 1.5].map((dx) => {
        let far = -99;
        T.push(f, [11.55 + dx, -5.9, 0.5], [0, 1], 2, false, (q) => { far = Math.max(far, q[1]); });
        return [dx, +far.toFixed(2)];
      });
    });
    // wall face y = -4.765, the player is 0.3 m thick
    ok(R.every(([, y]) => y < -5.0 && y > -5.3), 'A-Mess: the closed kitchen door stops the player where the wall does', JSON.stringify(R));
  }

  if (run('mess')) {
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, f = T.both('mess_a'), o = { legs: [], floor: [] };
      g.env.setTime(13);
      const p = f.out(0.9, -29.5);
      g.bot.teleport(p[0], p[2]);
      for (let k = 0; k < 60; k++) g.advance(1 / 60);
      const go = (x, y) => {
        const q = f.out(x, y);
        let r;
        for (let k = 0; k < 90; k++) {
          r = g.bot.simWalk(q[0], q[2], { tol: 0.3, maxSteps: 12 }); // short pieces with whole frames between, so doors open
          g.advance(1 / 60);
          const m = f.in(g.player.body.position);
          if (m[1] > -24 && Math.abs(m[2] - 0.45) > 0.12) o.floor.push(m.map((n) => +n.toFixed(2)));
          if (r.reached) break;
        }
        o.legs.push([x, y, r.reached, +r.dist.toFixed(2)]);
      };
      const prompt = () => { for (let k = 0; k < 20; k++) g.advance(1 / 60); return g.interact.current?.id ?? null; };
      go(0.9, -23); go(0.9, -8.6); go(5.7, -8.3);
      const pl = f.in(g.heroes.get('mess_a').markersOf('mess').find((m) => /plates/.test(m.name)).position);
      go(pl[0], pl[1]);
      o.plates = prompt();
      // along the counters, as the queue does
      const hall = g.services.get('mess').state.halls.find((h) => h.id === 'mess_a');
      o.stations = hall.stations.length;
      for (const s of hall.stations) { const q = f.in(s.pos); go(q[0], q[1]); }
      go(0.9, -8.6); go(0.9, -23); go(0.9, -29.5);
      g.env.setTime(10);
      return o;
    });
    const bad = R.legs.filter((l) => !l[2]);
    ok(!bad.length && R.stations > 5, 'A-Mess: in by the porch, along every counter and out again', `${R.legs.length} legs, ${R.stations} stations ${JSON.stringify(bad)}`);
    ok(R.plates === 'mess_a:thali', 'A-Mess: the plates offer themselves', String(R.plates));
    ok(!R.floor.length, 'A-Mess: feet on the floor all the way', JSON.stringify(R.floor.slice(0, 4)));
  }

  if (run('porch')) {
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, f = T.both('b_dome'), Z = 5.2, o = { fell: [], tries: 0, far: -99, hop: [] };
      const r2 = (v) => v.map((n) => +n.toFixed(2));
      for (const s of [-1, 1]) for (const x of [18.95, 20.3, 21.65]) for (const dx of [-0.6, 0, 0.6]) {
        let low = 99, last = null;
        T.push(f, [s * x, -22.5, Z], [dx, 1], 3, false, (q) => { low = Math.min(low, q[2]); o.far = Math.max(o.far, q[1]); last = q; });
        o.tries++;
        if (low < Z - 0.15) o.fell.push([s < 0 ? 'A side' : 'C side', x, dx, ...r2(last)]);
      }
      // told, not judged: a jump at it (a jump is 1.05 m high, all the porch's walls are 0.9 m), and whether one gets away from where one lands
      for (const s of [-1, 1]) {
        let last = null;
        T.push(f, [s * 20.3, -22.5, Z], [0, 1], 3, true, (q) => (last = q));
        const over = last[2] < Z - 0.5;
        let away = 0;
        if (over) for (let k = 0; k < 8; k++) {
          const from = f.out(...last), to = f.out(last[0] + 12 * Math.cos((k * Math.PI) / 4), last[1] + 12 * Math.sin((k * Math.PI) / 4));
          g.player.respawnAt(...from);
          g.bot.simWait(0.2);
          g.bot.simWalk(to[0], to[2], { maxSteps: 300 });
          const p = g.player.body.position;
          away = Math.max(away, Math.hypot(p.x - from[0], p.z - from[2]));
        }
        o.hop.push([s < 0 ? 'A side' : 'C side', over ? 'jumps over' : 'stays', ...r2(last), +away.toFixed(1)]);
      }
      return o;
    });
    ok(!R.fell.length, 'B-Dome porch: nobody steps off the back edge, on either side', `${R.tries} walks, farthest y ${R.far.toFixed(2)}, fell on the A side ${R.fell.filter((q) => q[0] === 'A side').length}, on the C side ${R.fell.filter((q) => q[0] === 'C side').length} ${JSON.stringify(R.fell.slice(0, 2))}`);
    console.log(`     jumping at it: ${JSON.stringify(R.hop)}`);
  }

  if (run('hedge')) {
    const R = await page.evaluate(() => {
      const T = window.T, g = T.g, npc = g.services.get('npc'), found = new Map();
      let seen = 0;
      g.bot.teleport(262, -90);
      const y = g.player.body.position.y;
      for (let k = 0; k < 30 * 60; k++) {
        g.advance(1 / 30);
        if (k % 30) continue;
        for (const a of npc.crowd.agents) {
          if (!a.alive || a.seated || Math.hypot(a.position.x - 262, a.position.z + 95) > 90) continue;
          seen++;
          const up = a.position.y - g.campus.heightAt(a.position.x, a.position.z);
          if (up < 0.35) continue;
          const hit = g.physics.raycast(a.position.x, a.position.y + 0.3, a.position.z, 0, -1, 0, 1.2);
          if (!hit || hit.collider.shapeType() !== 1) continue;
          const h = hit.collider.halfExtents();
          // a hedge: a narrow box, knee to chest high, standing on the lawn
          if (h.z < 0.75 && h.y < 0.9 && h.y > 0.3 && Math.abs(hit.collider.translation().y - h.y + 0.3 - g.campus.heightAt(a.position.x, a.position.z)) < 0.25) found.set(a.id, [+a.position.x.toFixed(1), +up.toFixed(2), +a.position.z.toFixed(1)]);
        }
      }
      return { seen, found: [...found.values()], y };
    });
    ok(R.seen > 50 && !R.found.length, 'nobody stands on a hedge near the C wing (one minute by day)', `${R.seen} sightings, on hedges ${JSON.stringify(R.found)}`);
  }
} finally {
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} FAILED:\n  ${fails.join('\n  ')}` : '\nall ok');
process.exit(fails.length ? 1 : 0);
