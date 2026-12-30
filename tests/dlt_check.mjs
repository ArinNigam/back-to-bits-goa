// DLT check: the six lecture theatres along the D-Spine (blender/dlt.py, src/plugins/lt/dlt.ts).
//
//   enter    from the Spine to every door under a roof (the ray straight up that the rain itself uses); the open
//            halls let the bot in and out again, the shut ones stay shut and say so
//   walls    the bot walks at every block from all four sides at four places each, by foot and with a low ray under
//            the wall, and never gets through; in the open halls it cannot leave through a wall or cross a row
//   sit      a lecture at a class hour, the study room in the evening, locked and dark (or still open: DLT-6) at night
//   people   students sit on the seats, nobody stands in a wall, somebody walks between the Spine and the doors
//   lt       LT-1 and LT-2 still work: take a seat, sit through the class, locked at night
//   fps      frame rate, draw calls and triangles down the Spine with all six in view, day and night, with and without them
//   shots    the finished pictures screenshots/dlt_*.png (only when asked for)
//
//   node tests/dlt_check.mjs                everything except the pictures
//   node tests/dlt_check.mjs enter walls    only these parts        --bg  let models arrive in the background, as in the real game
import { launch, openGame, sleep } from './lib.mjs';

const PARTS = ['enter', 'walls', 'sit', 'people', 'lt', 'fps', 'shots'];
const asked = process.argv.slice(2).filter((a) => PARTS.includes(a));
const run = (p) => (asked.length ? asked.includes(p) : p !== 'shots');
const bg = process.argv.includes('--bg');
const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};

// the blocks as in blender/dlt.py: outer faces in the frame of their model (x along the Spine, y away from it)
const HALLS = [
  { n: '5', model: 'dlt_n', b: [-23.45, -4.25, 6.7, 33.5], open: false },
  { n: '6', model: 'dlt_n', b: [4.25, 25.85, 5.25, 33.1], open: true },
  { n: '9', model: 'dlt_w', b: [-21.15, -4.35, 6.2, 33.9], open: true },
  { n: '10', model: 'dlt_w', b: [4.35, 26.85, 5.25, 32.75], open: false },
  { n: '7', model: 'dlt_e', b: [-25.5, -3.2, 6.65, 34.4], open: true },
  { n: '8', model: 'dlt_e', b: [3.2, 25.1, 6.55, 33.2], open: false },
];

function pageLib(HALLS) {
  const g = window.__game;
  const T = (window.T = { HALLS });
  const spec = (m) => g.heroes.get?.(m)?.spec ?? g.heroes.loaded.get(m).spec;
  T.hero = (m) => g.heroes.loaded.get(m);
  T.w = (m, x, y) => {
    const p = spec(m);
    const a = (p.angle * Math.PI) / 180;
    return [p.x + x * Math.cos(a) - y * Math.sin(a), p.z - x * Math.sin(a) - y * Math.cos(a)];
  };
  T.l = (m, x, z) => {
    const p = spec(m);
    const a = (p.angle * Math.PI) / 180;
    const dx = x - p.x;
    const dz = z - p.z;
    return [dx * Math.cos(a) - dz * Math.sin(a), -dx * Math.sin(a) - dz * Math.cos(a)];
  };
  T.y0 = (m) => spec(m).y;
  T.pos = (m) => {
    const p = g.player.body.position;
    return [...T.l(m, p.x, p.z), p.y - T.y0(m)];
  };
  T.floor = (m, x, y, h) => {
    const [X, Z] = T.w(m, x, y);
    return g.physics.groundBelow(X, T.y0(m) + h, Z, 12);
  };
  T.covered = () => {
    const p = g.player.body.position;
    return g.physics.raycast(p.x, p.y + 1.7, p.z, 0, 1, 0, 40) !== null;
  };
  /** put the player down at a local point, on the highest floor below local height h */
  T.stand = (m, x, y, h = 1.2) => {
    g.setPaused(true);
    const [X, Z] = T.w(m, x, y);
    g.player.mode = 'foot';
    g.player.externalControl = false;
    g.bot.teleport(X, Z, T.floor(m, x, y, h) + 0.03);
    T.step(20);
    return T.pos(m);
  };
  // doors run on frames, walking on the fixed step: do both by hand, no picture needed
  const crowd = g.services.get('npc')?.crowd;
  T.step = (n, each) => {
    for (let i = 0; i < n; i++) {
      g.stepFixed(1);
      if (i % 3 === 0) {
        g.heroes.update(0.05);
        crowd?.update(0.05); // people go on walking, or a stopped one would block a doorway for good
      }
      each?.();
    }
  };
  T.walk = (m, pts, opts = {}) => {
    const r = { reached: true, open: 0, dist: 0, at: null };
    const pos = g.player.body.position;
    for (const [x, y] of pts) {
      const [X, Z] = T.w(m, x, y);
      let stuck = 0;
      let last = [pos.x, pos.z];
      let d = Infinity;
      for (let k = 0; k < (opts.max ?? 1500); k++) {
        d = Math.hypot(X - pos.x, Z - pos.z);
        if (d < (opts.tol ?? 0.3)) break;
        g.player.setWish((X - pos.x) / d, (Z - pos.z) / d, false);
        const q = [pos.x, pos.z];
        T.step(1);
        const moved = Math.hypot(pos.x - q[0], pos.z - q[1]);
        r.dist += moved;
        if (!T.covered()) { r.open += moved; r.openAt ??= T.pos(m).map((v) => +v.toFixed(1)); }
        if (k % 20 === 19) {
          stuck = Math.hypot(pos.x - last[0], pos.z - last[1]) < 0.08 ? stuck + 1 : 0;
          last = [pos.x, pos.z];
          if (stuck >= 1 && (r.round ?? 0) < 6) {
            // somebody stands in the way (not something): step round them, as a player would
            const b = (crowd?.agents ?? []).find((a) => a.alive && Math.hypot(a.position.x - pos.x, a.position.z - pos.z) < 0.85);
            if (b) {
              r.round = (r.round ?? 0) + 1;
              const s = r.round % 2 ? 1 : -1;
              const ux = (X - pos.x) / d;
              const uz = (Z - pos.z) / d;
              g.player.setWish(-uz * s, ux * s, false);
              T.step(45);
              g.player.setWish(ux, uz, false);
              T.step(45);
              stuck = 0;
              last = [pos.x, pos.z];
              continue;
            }
          }
          if (stuck >= 2) break;
        }
      }
      g.player.setWish(0, 0);
      if (d >= (opts.tol ?? 0.3)) { r.reached = false; r.at = T.pos(m).map((v) => +v.toFixed(2));
        // who or what is in the way
        const who = (crowd?.agents ?? []).filter((a) => a.alive).map((a) => [a.name, +Math.hypot(a.position.x - pos.x, a.position.z - pos.z).toFixed(2)]).sort((a, b) => a[1] - b[1])[0];
        r.at.push(who, ...g.heroes.doors.filter((q) => Math.hypot(q.centre.x - pos.x, q.centre.z - pos.z) < 2).map((q) => `${q.id.split('_').slice(-2).join('_')} ${q.angle.toFixed(2)}`));
        break; }
    }
    return r;
  };
  T.door = (h) => {
    const mk = T.hero(h.model).markersOf('dltdoor').find((q) => q.name === h.n);
    return T.l(h.model, mk.position.x, mk.position.z);
  };
  /** one drawn frame of dt seconds after the other, as fast as they come */
  T.frames = async (n, dt, until) => {
    g.setPaused(false);
    g.manual = true;
    for (let i = 0; i < n; i++) {
      g.advance(dt);
      if (until?.()) break;
      if (i % 10 === 9) await new Promise((r) => setTimeout(r, 0));
    }
    g.manual = false;
  };
  T.prompt = () => { const c = g.interact.current; return c ? (typeof c.label === 'function' ? c.label() : c.label) : null; };
  T.toasts = [];
  g.events.on('toast', (t) => T.toasts.push(t.text));
  T.says = [];
  g.events.on('say', (t) => T.says.push(t.text));
  return Object.fromEntries(['dlt_n', 'dlt_w', 'dlt_e'].map((m) => [m, !!T.hero(m)]));
}

const { browser, page, logs } = await launch({ width: 1600, height: 900 });
const t0 = Date.now();
try {
  await openGame(page, { freeze: '1', at: '447,-134', t: '11', ...(bg ? { load: 'bg' } : {}) });
  await page.waitForFunction(() => ['dlt_n', 'dlt_w', 'dlt_e'].every((m) => window.__game.heroes.loaded.has(m)), null, { timeout: 40000 });
  await sleep(1500);
  const up = await page.evaluate(pageLib, HALLS);
  ok(Object.values(up).every(Boolean), 'the three models are in the world', `boot ${((Date.now() - t0) / 1000).toFixed(0)} s${bg ? ', background loading' : ''}`);
  const setTime = (h) => page.evaluate(async (h) => { const g = window.__game; g.env.setTime(h); await T.frames(12, 0.05); }, h);

  if (run('enter')) {
    console.log('\n== from the Spine to every door');
    for (const h of HALLS) {
      const r = await page.evaluate(async (h) => {
        const g = window.__game;
        const m = h.model;
        const [dx, dy] = T.door(h);
        const s = Math.sign(dx);
        const out = { door: [dx, dy] };
        T.stand(m, s * 0.8, 0.3, 2.5);
        out.start = T.pos(m);
        out.way = T.walk(m, [[s * 0.8, 6.4], [dx - s * 1.0, dy]]);
        const inside = dx + s * 2.6;
        if (h.open) {
          out.in = T.walk(m, [[inside, dy]]);
          T.step(30);
          out.zone = g.heroes.currentZone;
          out.inPos = T.pos(m);
          out.back = T.walk(m, [[dx - s * 1.0, dy], [s * 0.8, 6.4], [s * 0.8, 0.3]]);
          out.wayBack = T.walk(m, [[s * 0.8, 6.4], [s * 0.8, 9.5], [s * (Math.abs(dx) - 0.9), 15.2], [s * (Math.abs(dx) - 0.7), 24.6]]);
        } else {
          await T.frames(6, 0.05);
          out.prompt = T.prompt();
          T.toasts.length = 0;
          g.bot.press('interact');
          await T.frames(3, 0.05);
          out.toast = T.toasts[0] ?? null;
          g.setPaused(true);
          T.walk(m, [[inside, dy]], { max: 240 });
          out.inPos = T.pos(m);
        }
        return out;
      }, h);
      const name = `DLT-${h.n}`;
      ok(r.way.reached, `${name}: walk from the Spine to the door`, r.way.reached ? `${r.way.dist.toFixed(1)} m` : JSON.stringify(r.way));
      ok(r.way.open < 0.05, `${name}: dry all the way`, `${r.way.open.toFixed(2)} m without a roof ${r.way.openAt ?? ''}`);
      if (h.open) {
        ok(r.in.reached && r.zone === `${h.model}:hall${h.n}`, `${name}: the bot is inside`, `${r.zone} ${JSON.stringify(r.in.at ?? '')}`);
        ok(r.back.reached, `${name}: and out again`, JSON.stringify(r.back.at ?? ''));
        ok(r.wayBack.reached, `${name}: past the planter to the back of the atrium`, JSON.stringify(r.wayBack.at ?? ''));
      } else {
        ok(Math.abs(r.inPos[0]) < Math.abs(h.b[0] < 0 ? h.b[1] : h.b[0]) + 0.05, `${name}: the shut door holds`, `stopped at x ${r.inPos[0].toFixed(2)}`);
        ok(r.prompt === 'Open the door' && !!r.toast, `${name}: prompt and answer`, `"${r.prompt}" -> "${r.toast}"`);
      }
    }
  }

  if (run('walls')) {
    console.log('\n== through and under the walls');
    for (const h of HALLS) {
      const r = await page.evaluate((h) => {
        const g = window.__game;
        const m = h.model;
        const [x0, x1, y0, y1] = h.b;
        const bad = [];
        const tried = { walk: 0, ray: 0, far: 0 };
        const [, doorY] = T.door(h);
        const side = (k, f) => {
          const X = x0 + (x1 - x0) * f;
          const Y = y0 + (y1 - y0) * f;
          return [[X, y0, 0, 1], [X, y1, 0, -1], [x0, Y, 1, 0], [x1, Y, -1, 0]][k];
        };
        const deep = (q) => Math.min(q[0] - x0, x1 - q[0], q[1] - y0, y1 - q[1]); // > 0 = inside the outline
        for (let k = 0; k < 4; k++) for (const f of [0.13, 0.38, 0.62, 0.87]) {
          const [x, y, nx, ny] = side(k, f);
          const inner = (k === 2 && x > 0) || (k === 3 && x < 0);
          if (h.open && inner && Math.abs(y - doorY) < 1.6) continue; // that is the way in
          let start = null;
          for (const back of [1.3, 1.0, 0.8]) {
            const q = T.stand(m, x - nx * back, y - ny * back, 1.4);
            if (deep(q) < -0.2) { start = q; break; }
          }
          if (!start) { tried.far++; continue; }
          tried.walk++;
          T.walk(m, [[x + nx * 3, y + ny * 3]], { max: 200 });
          const e = T.pos(m);
          if (deep(e) > 0.02) bad.push(['walk', k, f, e.map((v) => +v.toFixed(2))]);
          // under: a ray a hand's breadth over the ground has to meet the plinth
          const o = T.w(m, start[0], start[1]);
          const t = T.w(m, start[0] + nx, start[1] + ny);
          const gy = T.y0(m) + start[2] + 0.12;
          const hit = g.physics.raycast(o[0], gy, o[1], t[0] - o[0], 0, t[1] - o[1], 4);
          tried.ray++;
          if (!hit) bad.push(['ray', k, f]);
        }
        // from inside, at the walls and across the rows
        const inn = { n: 0 };
        if (h.open) {
          const outs = T.hero(m).markersOf('dltout').filter((q) => String(q.extras.hall) === h.n);
          const cx = (x0 + x1) / 2;
          for (const o of outs) {
            const [ox, oy] = T.l(m, o.position.x, o.position.z);
            const oh = o.position.y - T.y0(m);
            for (const [tx, ty] of [[ox, y1 + 2], [ox < cx ? x0 - 3 : x1 + 3, oy], [ox, oy - 3], [cx, oy]]) {
              T.stand(m, ox, oy, oh + 0.6);
              T.walk(m, [[tx, ty]], { max: 260 });
              const e = T.pos(m);
              inn.n++;
              if (deep(e) < 0.2 || e[2] < -0.2 || e[2] > 1.45) bad.push(['inside', [+ox.toFixed(1), +oy.toFixed(1)], [+tx.toFixed(1), +ty.toFixed(1)], e.map((v) => +v.toFixed(2))]);
            }
            // and nobody is stuck there: down the aisle to the front
            T.stand(m, ox, oy, oh + 0.6);
            const w = T.walk(m, [[ox + (ox < cx ? -0.0 : 0.0), y0 + 5.2]], { max: 700, tol: 0.8 });
            const e = T.pos(m);
            inn.free = (inn.free ?? 0) + (w.reached || e[1] < oy - 0.6 || oy < y0 + 6.6 ? 1 : 0);
            inn.outs = outs.length;
          }
        }
        return { bad, tried, inn };
      }, h);
      ok(r.bad.length === 0, `DLT-${h.n}: nobody gets through or under`, `${r.tried.walk} walks, ${r.tried.ray} low rays, ${r.tried.far} places with no room to stand${h.open ? `, ${r.inn.n} tries from inside` : ''} ${r.bad.length ? JSON.stringify(r.bad.slice(0, 6)) : ''}`);
      if (h.open) ok(r.inn.free === r.inn.outs, `DLT-${h.n}: every aisle place leads down to the front`, `${r.inn.free} of ${r.inn.outs}`);
    }
  }

  if (run('sit')) {
    console.log('\n== sitting down');
    const sit = (n, model) => page.evaluate(async ([n, model]) => {
      const g = window.__game;
      const o = T.hero(model).markersOf('dltout').filter((q) => String(q.extras.hall) === n)[3];
      const [x, y] = T.l(model, o.position.x, o.position.z);
      T.stand(model, x, y, o.position.y - T.y0(model) + 0.6);
      await T.frames(20, 0.05);
      const r = { prompt: T.prompt(), h0: g.env.hours, state: g.services.get('dlt').stateOf(n), here: g.services.get('dlt').halls.find((q) => q.name === n).here.length };
      T.says.length = 0;
      T.toasts.length = 0;
      g.bot.press('interact');
      await T.frames(6, 0.05);
      r.mode = g.player.mode;
      await T.frames(400, 0.05, () => g.player.mode === 'foot');
      if (g.player.mode !== 'foot') { g.bot.press('interact'); await T.frames(4, 0.05); }
      r.after = g.player.mode;
      r.h1 = g.env.hours;
      r.said = T.says.length;
      r.toast = T.toasts.at(-1) ?? null;
      await T.frames(20, 0.05);
      const p = g.player.body.position;
      r.off = Math.hypot(p.x - o.position.x, p.z - o.position.z);
      r.dy = p.y - o.position.y;
      return r;
    }, [n, model]);
    for (const h of HALLS.filter((q) => q.open)) {
      await setTime(10);
      let r = await sit(h.n, h.model);
      ok(r.state === 'class' && r.prompt === 'Attend lecture' && r.mode === 'seated', `DLT-${h.n} at 10:00: sits down for the lecture`, `"${r.prompt}", ${r.here} people`);
      ok(r.said >= 3 && r.h1 - r.h0 > 0.7 && r.after === 'foot' && r.off < 0.6 && Math.abs(r.dy) < 0.2, `DLT-${h.n}: the lecture runs and lets the player go in the aisle`, `${r.said} lines, ${((r.h1 - r.h0) * 60).toFixed(0)} min, "${r.toast}", ${r.off.toFixed(2)} m off`);
      await setTime(19);
      r = await sit(h.n, h.model);
      ok(r.state === 'study' && r.prompt === 'Sit and study' && r.mode === 'seated' && r.after === 'foot' && r.here > 2 && r.here < 10, `DLT-${h.n} at 19:00: study room`, `"${r.prompt}", ${r.here} people`);
      await setTime(21.2);
      const q = await page.evaluate(async (h) => {
        const g = window.__game;
        const [dx, dy] = T.door(h);
        const s = Math.sign(dx);
        T.stand(h.model, 0, 0.3, 2.5); // out on the Spine, while the doors swing shut
        await T.frames(80, 0.05);
        T.stand(h.model, dx - s * 1.0, dy);
        await T.frames(10, 0.05);
        const hall = g.services.get('dlt').halls.find((k) => k.name === h.n);
        const r = { state: g.services.get('dlt').stateOf(h.n), prompt: T.prompt(), here: hall.here.length, locked: hall.doors.map((d) => !!d.locked), lamp: hall.lamps[0].emissiveIntensity / hall.lamps[0].userData.full };
        g.setPaused(true);
        const w = T.walk(h.model, [[dx + s * 2.6, dy]], { max: 400 });
        r.in = w.reached;
        return r;
      }, h);
      if (h.n === '6') ok(q.state === 'study' && q.in && q.here > 2 && q.lamp > 0.9, 'DLT-6 at 21:12: still open, a few quiet students', `${q.here} people, lights on`);
      else ok(q.state === 'shut' && !q.in && q.locked.every(Boolean) && q.here === 0 && q.lamp < 0.1 && q.prompt === 'Open the door', `DLT-${h.n} at 21:12: empty, dark and locked`, `"${q.prompt}"`);
    }
    await setTime(11);
  }

  if (run('people')) {
    console.log('\n== people');
    for (const h of HALLS.filter((q) => q.open)) {
      await setTime(10);
      const r = await page.evaluate(async (h) => {
        const g = window.__game;
        T.stand(h.model, T.door(h)[0] + Math.sign(T.door(h)[0]) * 3, T.door(h)[1] - 0.5);
        await T.frames(80, 0.05);
        const hall = g.services.get('dlt').halls.find((k) => k.name === h.n);
        const seats = hall.people;
        const bad = [];
        for (const a of hall.here) {
          if (a.name === 'Professor') continue;
          const s = seats.map((q) => Math.hypot(q.position.x - a.position.x, q.position.z - a.position.z)).sort((x, y) => x - y)[0];
          if (s > 0.25) bad.push([a.name, +s.toFixed(2)]);
        }
        const near = [];
        for (let i = 0; i < hall.here.length; i++) for (let j = i + 1; j < hall.here.length; j++) {
          const d = hall.here[i].position.distanceTo(hall.here[j].position);
          if (d < 0.45) near.push(+d.toFixed(2));
        }
        return { n: hall.here.length, bad, near, want: Math.min(22, Math.round(g.quality.npcCount * 0.5)) };
      }, h);
      ok(r.n - 1 >= r.want && !r.bad.length && !r.near.length, `DLT-${h.n}: a class of ${r.n - 1} sits on its own seats`, JSON.stringify([r.bad, r.near]));
    }
    // the crowd: half a minute of the clock around each pair
    const c = await page.evaluate(async () => {
      const g = window.__game;
      const svc = g.services.get('npc');
      const all = () => svc.crowd.agents.filter((a) => a.alive);
      const out = { api: all().length, wall: [], atrium: {} };
      const mine = new Set(g.services.get('dlt').halls.flatMap((h) => h.here));
      for (const m of ['dlt_w', 'dlt_e', 'dlt_n']) {
        T.stand(m, 0, 8);
        const seen = new Set();
        for (let k = 0; k < 24; k++) {
          await T.frames(12, 0.05);
          for (const h of g.services.get('dlt').halls) for (const a of h.here) mine.add(a);
          for (const a of all()) {
            if (mine.has(a)) continue;
            const [x, y] = T.l(m, a.position.x, a.position.z);
            if (Math.abs(x) > 28 || y < 0 || y > 36) continue;
            const gap = T.HALLS.filter((h) => h.model === m);
            const x0 = gap[0].b[1];
            const x1 = gap[1].b[0];
            if (x > x0 && x < x1 && y > 6.2) seen.add(a.id ?? a);
            for (const h of gap) {
              const d = Math.min(x - h.b[0], h.b[1] - x, y - h.b[2], h.b[3] - y);
              if (d > 0.05) out.wall.push([h.n, +x.toFixed(1), +y.toFixed(1)]);
            }
          }
        }
        out.atrium[m] = seen.size;
      }
      return out;
    });
    ok(c.api > 0, 'the crowd can be read', `${c.api} people`);
    ok(!c.wall.length, 'nobody of the crowd stands in a block', JSON.stringify(c.wall.slice(0, 5)));
    ok(Object.values(c.atrium).filter((v) => v > 0).length >= 2, 'students come up from the Spine to the doors', JSON.stringify(c.atrium));
  }

  if (run('lt')) {
    console.log('\n== LT-1 and LT-2');
    for (const id of ['lt_a', 'lt_b']) {
      const r = await page.evaluate(async (id) => {
        const g = window.__game;
        g.env.setTime(10);
        const hero = g.heroes.loaded.get(id);
        const m = hero.markersOf('seat').filter((q) => q.extras.kind === 'lecture')[2];
        g.setPaused(true);
        g.player.mode = 'foot';
        g.player.externalControl = false;
        g.bot.teleport(m.position.x + Math.sin(m.heading) * 0.22, m.position.z + Math.cos(m.heading) * 0.22, m.position.y - 0.4);
        T.step(20);
        await T.frames(20, 0.05);
        const out = { prompt: T.prompt(), h0: g.env.hours };
        T.says.length = 0;
        T.toasts.length = 0;
        g.bot.press('interact');
        await T.frames(6, 0.05);
        out.mode = g.player.mode;
        await T.frames(400, 0.05, () => g.player.mode === 'foot');
        out.after = g.player.mode;
        out.min = (g.env.hours - out.h0) * 60;
        out.said = T.says.length;
        const p = hero.markersOf('ltdoor')[0].position;
        g.env.setTime(22);
        g.bot.teleport(p.x + 40, p.z + 40);
        await T.frames(80, 0.05);
        out.locked = g.heroes.doors.filter((d) => d.id.startsWith(id + ':') && d.auto !== undefined).map((d) => !!d.locked);
        return out;
      }, id);
      ok(r.prompt === 'Attend lecture' && r.mode === 'seated' && r.after === 'foot' && r.said >= 3 && r.min > 40, `${id}: the lecture still runs`, `"${r.prompt}", ${r.said} lines, ${r.min.toFixed(0)} min`);
      ok(r.locked.length > 0 && r.locked.every(Boolean), `${id}: locked at 22:00`, `${r.locked.length} leaves`);
    }
  }

  if (run('fps')) {
    console.log('\n== down the Spine with all six');
    for (const [label, hours] of [['day 11:00', 11], ['evening 19:30', 19.5], ['night 21:30', 21.5]]) {
      const r = await page.evaluate(async (hours) => {
        const g = window.__game;
        g.setPaused(false);
        g.manual = false;
        g.env.setTime(hours);
        const A = [385.24, -115.7];
        const D = [0.9603, -0.279];
        const W = (t, v, h) => [A[0] + D[0] * t - D[1] * v, h, A[1] + D[1] * t + D[0] * v];
        const e = W(22, -1.2, 0);
        g.player.mode = 'foot';
        g.player.externalControl = false;
        g.bot.teleport(e[0], e[2]);
        const c = W(20, -1.2, 70.4);
        const l = W(80, 0, 69.6);
        g.follow.override = (cam) => { cam.position.set(...c); cam.lookAt(...l); };
        const roots = ['dlt_n', 'dlt_w', 'dlt_e'].map((m) => T.hero(m).root);
        const measure = async (ms) => {
          await new Promise((q) => setTimeout(q, 2200));
          const dts = [];
          let last = performance.now();
          const end = last + ms;
          while (last < end) {
            await new Promise((q) => requestAnimationFrame(q));
            const n = performance.now();
            dts.push(n - last);
            last = n;
          }
          dts.sort((a, b) => a - b);
          const i = g.renderer.info.render;
          return { fps: +(1000 / (dts.reduce((a, b) => a + b, 0) / dts.length)).toFixed(1), worst: +dts[Math.floor(dts.length * 0.98)].toFixed(1), calls: i.calls, tris: i.triangles, scale: g.renderer.getPixelRatio() };
        };
        const on = await measure(3500);
        for (const o of roots) o.visible = false;
        const off = await measure(800);
        for (const o of roots) o.visible = true;
        return { on, off };
      }, hours);
      ok(r.on.fps >= 57, `${label}: ${r.on.fps} fps`, `98% of the frames under ${r.on.worst} ms, ${r.on.calls} draw calls, ${(r.on.tris / 1000).toFixed(0)}k triangles; the DLTs add ${r.on.calls - r.off.calls} calls and ${((r.on.tris - r.off.tris) / 1000).toFixed(0)}k (shadow pass included), pixel ratio ${r.on.scale}`);
    }
    await page.evaluate(() => { window.__game.follow.override = null; });
  }

  if (run('shots')) {
    const A = [385.24, -115.7];
    const D = [0.9603, -0.279];
    const W = ([t, v, h]) => [A[0] + D[0] * t - D[1] * v, h, A[1] + D[1] * t + D[0] * v];
    const L = [
      ['1_spine_day', 11, [3, 0, 70], [60, 0, 69.5]], ['2_spine_night', 21.5, [3, 0, 70], [60, 0, 69.5]],
      ['3_dlt9_10', 11, [36.5, -2.6, 70.3], [36.5, 14, 70.4]], ['4_dlt7_8', 11, [92.5, -2.6, 69.7], [92.5, 14, 70]],
      ['5_dlt5_6', 11, [92.7, 2.6, 69.6], [92.7, -14, 69.2]], ['6_dlt5_6_night', 21.5, [92.7, 2.6, 69.6], [92.7, -14, 69.2]],
      ['14_top', 11, [66, 1, 158], [66, 0, 60]], ['15_air', 11, [10, 62, 112], [68, 0, 68]],
    ];
    for (const [name, hours, a, b] of L) {
      await page.evaluate(async ([hours, a, b]) => {
        const g = window.__game;
        g.setPaused(false);
        g.env.setTime(hours);
        g.player.mode = 'frozen';
        g.player.externalControl = true;
        g.player.body.teleport(a[0], Math.min(a[1] - 1.6, 72), a[2]);
        g.follow.override = (cam) => { cam.position.set(...a); cam.lookAt(...b); if (g.player.avatar) g.player.avatar.root.visible = false; };
        await new Promise((r) => setTimeout(r, 2000));
      }, [hours, W(a), W(b)]);
      await page.screenshot({ path: `screenshots/dlt_${name}.png` });
    }
    // inside: from the back row to the board, and from the board to the rows; full, empty (13:30) and the evening
    let k = 7;
    for (const h of HALLS.filter((q) => q.open)) for (const [what, hours, from] of [['lecture', 10, 'back'], ['empty', 13.5, 'front'], ...(h.n === '6' ? [['study_night', 22, 'front']] : [])]) {
      await page.evaluate(async ([h, hours, from]) => {
        const g = window.__game;
        const [x0, x1, y0, y1] = h.b;
        const y = T.y0(h.model);
        const cx = (x0 + x1) / 2;
        const end = y0 + (h.model === 'dlt_n' ? 17 : 19);
        const at = from === 'back' ? [cx + 1.2, end - 0.9, h.model === 'dlt_n' ? 2.3 : 3.1] : [cx + (x1 - x0) * 0.3, y0 + 1.6, 2.1];
        const to = from === 'back' ? [cx, y0 + 1, 1.3] : [cx - 3, end, 1.0];
        const w = (p) => { const [X, Z] = T.w(h.model, p[0], p[1]); return [X, y + p[2], Z]; };
        g.setPaused(false);
        g.env.setTime(hours);
        const a = w(at);
        const b = w(to);
        g.player.body.teleport(a[0], y + 0.1, a[2]);
        g.follow.override = (cam) => { cam.position.set(...a); cam.lookAt(...b); if (g.player.avatar) g.player.avatar.root.visible = false; };
        await new Promise((r) => setTimeout(r, 3500));
      }, [h, hours, from]);
      await page.screenshot({ path: `screenshots/dlt_${k++}_dlt${h.n}_${what}.png` });
    }
  }
} catch (e) {
  ok(false, 'the check ran to its end', e.message.split('\n')[0]);
} finally {
  const errs = [...new Set(logs)].filter((l) => !/WebSocket|\[vite\]|favicon/.test(l));
  ok(!errs.some((l) => /pageerror|\[error\]/.test(l)), 'no errors in the console', errs.slice(0, 4).join(' | '));
  await browser.close();
}
console.log(`\n${fails.length ? `${fails.length} FAILED: ${fails.join('; ')}` : 'all good'}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(fails.length ? 1 : 0);
