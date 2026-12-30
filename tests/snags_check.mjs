// Small faults found while reviewing the buildings, each with the check that would have caught it:
// the Gaza stall's counter and roof, the closed kitchen door of A-Mess, people standing on hedges near the C wing.
//
//   node tests/snags_check.mjs [gaza] [door] [hedge]
import { launch, openGame } from './lib.mjs';

const PARTS = ['gaza', 'door', 'hedge'];
const asked = process.argv.slice(2).filter((a) => PARTS.includes(a));
const run = (p) => !asked.length || asked.includes(p);
const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};

const { browser, page } = await launch({ width: 1280, height: 720 });
try {
  await openGame(page, { freeze: 1, t: 10, w: 'clear', at: '-66,-40', heroes: 'food_gaza,mess_a,mab_c,b_dome,library' });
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
