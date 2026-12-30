// Challenges, collectibles, postcards: played by the bot in the real game. Exit code 1 when anything fails.
//
//   node tests/modes_check.mjs            the whole check (about 4 minutes)
//   node tests/modes_check.mjs tune       play every challenge once and print the bot's times (for the medals)
//   node tests/modes_check.mjs items      walk to every collectible and note page; suggests a spot for any that fails
//   node tests/modes_check.mjs shots      the screenshots in screenshots/modes_*.png (desktop and 390 x 844)
//   ... only=late_lt1,notes               limit the challenges played
//
// The bot finds its own way: a grid search over the physics world (down-rays for the ground, rays at knee,
// waist and head for what is in the way), pulled straight where it can see, then walked with game.bot at a run.
// It is a good player with a perfect line and no hesitation, which is what the gold times are set against.
import fs from 'node:fs';
import { launch, openGame, sleep } from './lib.mjs';

const args = process.argv.slice(2);
const mode = ['tune', 'items', 'shots'].find((m) => args.includes(m)) ?? 'check';
const only = (args.find((a) => a.startsWith('only=')) ?? '').slice(5).split(',').filter(Boolean);
const QUALITY = mode === 'shots' ? 'high' : 'low';

// ---------------------------------------------------------------------------------------------- in the page

/** Installed in the page as window.MB. Everything here runs with the game paused, in fixed steps. */
function installBot() {
  const g = window.__game;
  const P = g.physics;
  const C = 1.5;
  const learned = new Set();
  // a ray that runs exactly along an edge of the terrain's height field can slip through: ask again beside it
  const down = (x, y, z) => P.groundBelow(x, y + 1.3, z, 4.2) ?? P.groundBelow(x + 0.013, y + 1.3, z + 0.007, 4.2);
  // the grid is kept off the terrain's own 3 m lines for the same reason
  const OX = 0.37;
  const OZ = 0.23;
  const cellKey = (x, z) => Math.round((x - OX) / C) + ',' + Math.round((z - OZ) / C);
  /** what the mover can do: step height, body radius, shoulder width (a walker here; the cycle sets its own) */
  const K = { up: 0.62, r: 0.42, sh: 0.36 };
  const DIRS = [];
  for (let i = 0; i < 8; i++) DIRS.push([Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

  function clearRay(ax, ay, az, bx, by, bz) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return true;
    for (const h of [0.6, 1.1, 1.65]) if (P.raycast(ax, ay + h, az, dx / len, dy / len, dz / len, len)) return false;
    return true;
  }
  /** Room for a body to stand at (x, y, z). */
  function roomy(x, y, z) {
    for (const [dx, dz] of DIRS) if (P.raycast(x, y + 1.0, z, dx, 0, dz, K.r)) return false;
    return true;
  }
  /** Can a walker go from a to the point (bx, bz)? Returns the ground height there, or null. */
  function edge(ax, ay, az, bx, bz) {
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const ym = down(mx, ay, mz);
    if (ym === null || ym - ay > K.up || ay - ym > 2.6) return null;
    const yb = down(bx, ym, bz);
    if (yb === null || yb - ym > K.up || ym - yb > 2.6) return null;
    if (!clearRay(ax, ay, az, mx, ym, mz) || !clearRay(mx, ym, mz, bx, yb, bz)) return null;
    return yb;
  }
  /** A straight walk from a to b with shoulder room. */
  function sight(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 0.01) return true;
    const n = Math.ceil(d / 0.75);
    const px = (-(b.z - a.z) / d) * K.sh;
    const pz = ((b.x - a.x) / d) * K.sh;
    let x = a.x;
    let y = a.y;
    let z = a.z;
    for (let i = 1; i <= n; i++) {
      const nx = a.x + ((b.x - a.x) * i) / n;
      const nz = a.z + ((b.z - a.z) * i) / n;
      const ny = down(nx, y, nz);
      if (ny === null || ny - y > Math.min(0.4, K.up) || y - ny > 1.2) return false;
      if (!clearRay(x, y, z, nx, ny, nz) || !clearRay(x + px, y, z + pz, nx + px, ny, nz + pz) || !clearRay(x - px, y, z - pz, nx - px, ny, nz - pz)) return false;
      if (learned.has(cellKey(nx, nz))) return false;
      x = nx;
      y = ny;
      z = nz;
    }
    return Math.abs(y - b.y) < 0.9;
  }

  class Heap {
    constructor() {
      this.a = [];
    }
    push(n) {
      const a = this.a;
      a.push(n);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= a[i].f) break;
        [a[p], a[i]] = [a[i], a[p]];
        i = p;
      }
    }
    pop() {
      const a = this.a;
      const top = a[0];
      const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < a.length && a[l].f < a[m].f) m = l;
          if (r < a.length && a[r].f < a[m].f) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]];
          i = m;
        }
      }
      return top;
    }
  }

  /**
   * Search from where the player stands (or `from`) to (tx, tz). `reach` = how close is close enough.
   * Returns { path: [{x, y, z}], closest } where closest is the nearest point found when there is no way.
   */
  function plan(tx, tz, opts = {}) {
    const p = opts.from ?? g.player.body.position;
    const reach = opts.reach ?? 1.2;
    const maxNodes = opts.maxNodes ?? 90000;
    const start = { x: p.x, y: down(p.x, p.y, p.z) ?? p.y, z: p.z, gc: 0, f: 0, prev: null, k: 'S' };
    const seen = new Map([[start.k, start]]);
    const open = new Heap();
    start.f = Math.hypot(tx - p.x, tz - p.z);
    open.push(start);
    let closest = start;
    let closestD = start.f;
    let n = 0;
    let goal = null;
    while (open.a.length && n++ < maxNodes) {
      const cur = open.pop();
      if (cur.done) continue;
      cur.done = true;
      const d = Math.hypot(tx - cur.x, tz - cur.z);
      if (d < closestD && (opts.ty === undefined || Math.abs(cur.y - opts.ty) < 1.6)) {
        closestD = d;
        closest = cur;
      }
      if (d <= reach && (opts.ty === undefined || Math.abs(cur.y - opts.ty) < 1.6)) {
        // the last stretch to the exact point
        if (d < 0.05 || edge(cur.x, cur.y, cur.z, tx, tz) !== null) {
          goal = cur;
          break;
        }
      }
      const ix = Math.round((cur.x - OX) / C);
      const iz = Math.round((cur.z - OZ) / C);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          if (!ox && !oz && cur !== start) continue;
          const jx = ix + ox;
          const jz = iz + oz;
          const k = jx + ',' + jz;
          if (learned.has(k)) continue;
          const old = seen.get(k);
          if (old && old.done) continue;
          const bx = jx * C + OX;
          const bz = jz * C + OZ;
          const step = Math.hypot(bx - cur.x, bz - cur.z);
          if (step < 0.01) continue;
          const gc = cur.gc + step;
          if (old && old.gc <= gc) continue;
          const y = edge(cur.x, cur.y, cur.z, bx, bz);
          if (y === null) continue;
          if (!old && !roomy(bx, y, bz)) {
            seen.set(k, { done: true, wall: true });
            continue;
          }
          const node = old ?? { x: bx, y, z: bz, k };
          node.y = y;
          node.gc = gc;
          node.prev = cur;
          node.f = gc + Math.hypot(tx - bx, tz - bz) * 1.02;
          seen.set(k, node);
          open.push(node);
        }
      }
    }
    const raw = [];
    for (let c = goal ?? closest; c; c = c.prev) raw.push({ x: c.x, y: c.y, z: c.z });
    raw.reverse();
    if (goal && Math.hypot(tx - goal.x, tz - goal.z) > 0.05) raw.push({ x: tx, y: down(tx, goal.y, tz) ?? goal.y, z: tz });
    // pull it straight wherever there is a clear line
    const path = [raw[0]];
    let i = 0;
    while (i < raw.length - 1) {
      let j = i + 1;
      while (j + 1 < raw.length && sight(raw[i], raw[j + 1])) j++;
      path.push(raw[j]);
      i = j;
    }
    return { ok: !!goal, path, nodes: n, closest: { x: closest.x, y: closest.y, z: closest.z, d: closestD } };
  }

  /** Plan and run to (tx, tz). Learns from getting stuck and tries again. Returns { ok, steps }. */
  function go(tx, tz, opts = {}) {
    let steps = 0;
    const tol = opts.tol ?? 0.9;
    for (let attempt = 0; attempt < (opts.tries ?? 7); attempt++) {
      const pl = plan(tx, tz, { reach: opts.reach ?? 1.2, ty: opts.ty, maxNodes: opts.maxNodes });
      if (!pl.ok) return { ok: false, steps, why: 'no way', closest: pl.closest, nodes: pl.nodes };
      let failed = false;
      for (let i = 1; i < pl.path.length; i++) {
        const q = pl.path[i];
        const last = i === pl.path.length - 1;
        const r = g.bot.simWalk(q.x, q.z, { run: opts.run !== false, tol: last ? tol : 0.7, maxSteps: 2400 });
        steps += r.steps;
        if (opts.until && opts.until()) return { ok: true, steps };
        if (!r.reached) {
          // whatever stopped us is not on the map: wall off the cells ahead and plan again
          const pos = g.player.body.position;
          const d = Math.hypot(q.x - pos.x, q.z - pos.z) || 1;
          for (const f of [0.6, 1.4]) learned.add(cellKey(pos.x + ((q.x - pos.x) / d) * f, pos.z + ((q.z - pos.z) / d) * f));
          failed = true;
          break;
        }
      }
      if (!failed) return { ok: true, steps };
    }
    return { ok: false, steps, why: 'stuck' };
  }

  function doors(open) {
    const list = { ah_hostel: ['DOOR_room217', 'DOOR_main_nl', 'DOOR_main_nr', 'DOOR_main_sl', 'DOOR_main_sr'], mess_a: ['DOOR_front_l', 'DOOR_front_r'], library: ['DOOR_mainL', 'DOOR_mainR'], lt_a: ['DOOR_left_a', 'DOOR_left_b', 'DOOR_right_a', 'DOOR_right_b'] };
    for (const [hero, names] of Object.entries(list)) for (const n of names) g.heroes.door(hero, n, open);
    g.stepFixed(40);
  }

  // The way out of room 217 in the hostel's own frame (the same route tests/hostel_check.mjs walks): the corridor to
  // its west end, down the west wing to the stair hall in its middle (two flights), back along the ground floor,
  // the entrance passage and the porch steps. (Until 30 Dec the stairs stood in a tower at the corner.)
  // Rooms and stairs are too tight for the 1.5 m grid, so indoors the bot follows these points.
  const DOWN = [[-0.757, 14.0], [-0.757, 12.1], [-26.2, 12.0], [-26.2, -0.3], [-24.6, -0.79], [-20.8, -0.79], [-20.8, 0.79], [-24.7, 0.79], [-26.2, 0.6], [-26.2, 12.0], [-2.965, 12.1], [-2.965, 16.2], [-2.965, 19.4], [-2.965, 23.0]];
  function hostelRoute() {
    const hero = g.heroes.get('ah_hostel');
    const v = g.player.body.position.clone();
    return DOWN.map(([lx, ly]) => {
      v.set(lx, 0, -ly);
      hero.root.localToWorld(v);
      return [v.x, v.z];
    });
  }
  function leaveHostel() {
    return g.bot.simPath(hostelRoute(), { run: true, tol: 0.4, maxSteps: 3600 });
  }
  function enterHostel(until) {
    const pts = hostelRoute().reverse();
    let steps = 0;
    for (const q of pts) {
      const r = g.bot.simWalk(q[0], q[1], { run: true, tol: 0.4, maxSteps: 3600 });
      steps += r.steps;
      if (!r.reached) return { reached: false, steps };
      if (until()) break;
    }
    return { reached: true, steps };
  }

  const modes = () => g.service('modes');
  const runner = () => modes().runner;

  /** Start a challenge the way a test wants it: no countdown, no cards. */
  function begin(id, quiet = true) {
    g.setPaused(true);
    const ok = runner().start(id, { instant: true, quiet });
    doors(true);
    return ok;
  }

  /** The order that makes the shortest round through the open targets, from where the player stands. */
  function order(targets) {
    const p = g.player.body.position;
    const left = targets.filter((t) => !t.done);
    if (left.length <= 8) {
      let best = null;
      let bestLen = Infinity;
      const used = left.map(() => false);
      const seq = [];
      const rec = (x, z, len) => {
        if (len >= bestLen) return;
        if (seq.length === left.length) {
          bestLen = len;
          best = seq.slice();
          return;
        }
        for (let i = 0; i < left.length; i++) {
          if (used[i]) continue;
          used[i] = true;
          seq.push(left[i]);
          rec(left[i].x, left[i].z, len + Math.hypot(left[i].x - x, left[i].z - z));
          seq.pop();
          used[i] = false;
        }
      };
      rec(p.x, p.z, 0);
      return best;
    }
    // many targets: nearest neighbour, then 2-opt
    const seq = [];
    let x = p.x;
    let z = p.z;
    const pool = left.slice();
    while (pool.length) {
      let bi = 0;
      for (let i = 1; i < pool.length; i++) if (Math.hypot(pool[i].x - x, pool[i].z - z) < Math.hypot(pool[bi].x - x, pool[bi].z - z)) bi = i;
      const t = pool.splice(bi, 1)[0];
      seq.push(t);
      x = t.x;
      z = t.z;
    }
    const len = (s) => s.reduce((a, t, i) => a + Math.hypot(t.x - (i ? s[i - 1].x : p.x), t.z - (i ? s[i - 1].z : p.z)), 0);
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < seq.length - 1; i++) {
        for (let j = i + 1; j < seq.length; j++) {
          const alt = seq.slice(0, i).concat(seq.slice(i, j + 1).reverse(), seq.slice(j + 1));
          if (len(alt) + 0.01 < len(seq)) seq.splice(0, seq.length, ...alt);
        }
      }
    }
    return seq;
  }

  /** Play a challenge to win. Returns the outcome and how it went. */
  function play(id, opts = {}) {
    const r = runner();
    if (!begin(id, !opts.loud)) return { id, error: 'did not start' };
    const run = r.run;
    const log = [];
    const over = () => r.run !== run;
    if (id === 'keepups') {
      const props = g.service('props');
      let kicks = 0;
      for (let i = 0; i < run.limit * 60 + 120 && !over(); i++) {
        const ball = run.data.ball;
        const p = g.player.body.position;
        if (ball && ball.body) {
          const h = ball.pos.y - p.y;
          const near = Math.hypot(ball.pos.x - p.x, ball.pos.z - p.z);
          const first = ball.touches === 0 && ball.velocity.y > -0.2 && h < 0.4;
          if ((first || (ball.velocity.y < -0.4 && h < 0.8)) && near < 1.3 && ball.cooldown <= 0) {
            if (props.kick(ball, 0)) kicks++;
          }
        }
        g.stepFixed(1);
      }
      log.push({ kicks });
    } else if (id === 'cycle_tt') {
      return rideLap(run, over, log);
    } else {
      const seq = run.ordered ? run.targets.slice() : order(run.targets);
      const door = hostelRoute()[DOWN.length - 1];
      let n = 0;
      for (const t of seq) {
        if (over()) break;
        // for a picture of a run in progress: stop part of the way and leave it running
        if (opts.stopAfter !== undefined && n++ >= opts.stopAfter) {
          g.setPaused(false);
          return { id, stopped: true, log };
        }
        if (Math.hypot(g.player.body.position.x - 17.26, g.player.body.position.z + 76.14) < 4 && Math.abs(g.player.body.position.y - 73) < 1.5 && t.label !== 'Room 217') {
          const out = leaveHostel();
          log.push({ to: 'hostel door', ok: out.reached, s: +(out.steps / 60).toFixed(1), failedAt: out.failedAt });
          if (!out.reached) break;
        }
        if (t.label === 'Room 217') {
          // back to the porch steps by the grid, then up the same stairs
          const a = go(door[0], door[1], { tol: 0.6 });
          const b = a.ok ? enterHostel(() => t.done || over()) : { reached: false, steps: 0 };
          log.push({ to: t.label, ok: a.ok && b.reached, s: +((a.steps + b.steps) / 60).toFixed(1), why: a.why });
          if (!t.done && !over()) {
            const r = g.bot.simWalk(t.x, t.z, { run: true, tol: 0.5 });
            log.push({ to: 'room spot', ok: r.reached });
          }
          continue;
        }
        const res = go(t.x, t.z, { tol: Math.min(0.9, t.r * 0.6), reach: Math.max(1.2, t.r * 0.8), ty: t.y, until: () => t.done || over() });
        log.push({ to: t.label, ok: res.ok, s: +(res.steps / 60).toFixed(1), why: res.why, closest: res.closest });
        if (!res.ok) break;
        // an order being packed: wait inside the ring
        for (let i = 0; i < 300 && !t.done && !over(); i++) g.bot.simWait(1 / 60);
      }
    }
    const o = r.last;
    const done = over();
    if (!done) r.quit();
    doors(false);
    g.setPaused(false);
    return { id, finished: done, outcome: done ? { value: o.value, medal: o.medal, won: o.won, reason: o.reason, newBest: o.newBest, medals: o.medals } : null, log, limit: run.limit, medals: run.medals };
  }

  /** The cycle lap: the same grid search with a cycle's limits (no kerbs, more room), ridden with its scripted controls. */
  function rideLap(run, over, log) {
    const r = runner();
    const cy = g.service('cycle');
    const walker = { ...K };
    Object.assign(K, { up: 0.11, r: 1.0, sh: 0.75 });
    g.stepFixed(3);
    const mine = cy.cycles.findIndex((c) => c.state === 'ridden');
    let crashes = 0;
    const off = cy.onCrash(() => crashes++);
    let steps = 0;
    const max = run.limit * 60 + 120;
    let last = { x: 0, z: 0 };
    let stuck = 0;
    const tick = (n = 1) => {
      g.stepFixed(n);
      steps += n;
    };
    for (const t of run.targets) {
      let pts = null;
      let i = 0;
      const t0 = steps;
      while (!t.done && !over() && steps < max) {
        const p = g.player.body.position;
        if (!cy.riding) {
          cy.drive(null);
          if (steps % 20 === 0) cy.mount(mine >= 0 ? mine : undefined);
          tick();
          pts = null;
          continue;
        }
        if (!pts) {
          const pl = plan(t.x, t.z, { reach: 3, maxNodes: 70000 });
          pts = pl.path;
          i = Math.min(1, pts.length - 1);
          if (!pl.ok) log.push({ to: t.label, plan: 'no way', closest: pl.closest });
        }
        while (i < pts.length - 1 && Math.hypot(pts[i].x - p.x, pts[i].z - p.z) < 3.4) i++;
        const q = pts[i];
        const want = Math.atan2(q.x - p.x, q.z - p.z);
        let d = want - g.player.heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        // look one point further: slow down for a sharp turn
        const nx = pts[Math.min(pts.length - 1, i + 1)];
        let turn = i + 1 < pts.length ? Math.atan2(nx.x - q.x, nx.z - q.z) - want : 0;
        turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
        const dist = Math.hypot(q.x - p.x, q.z - p.z);
        const fast = cy.speed;
        const cap = Math.abs(d) > 0.9 ? 2.2 : turn > 1.0 && dist < 10 ? 3.6 : turn > 0.5 && dist < 8 ? 5 : 99;
        cy.drive({ steer: Math.max(-1, Math.min(1, -d * 2.2)), pedal: fast < cap ? 1 : 0, back: fast > cap + 1 ? 1 : 0, sprint: cap > 50 && Math.abs(d) < 0.3, hard: false, hop: false });
        tick();
        if (steps % 60 === 0) {
          const moved = Math.hypot(p.x - last.x, p.z - last.z);
          last = { x: p.x, z: p.z };
          stuck = moved < 0.8 ? stuck + 1 : 0;
          if (stuck >= 2) {
            // wheel it back a little, then look for another way from here
            cy.drive({ steer: 0, pedal: 0, back: 1, sprint: false, hard: false, hop: false });
            tick(80);
            learned.add(cellKey(p.x + Math.sin(g.player.heading) * 2.4, p.z + Math.cos(g.player.heading) * 2.4));
            stuck = 0;
            pts = null;
          }
        }
      }
      log.push({ to: t.label, s: +((steps - t0) / 60).toFixed(1), done: t.done });
    }
    cy.drive(null);
    off();
    Object.assign(K, walker);
    const o = r.last;
    const done = over();
    if (!done) r.quit();
    if (cy.riding) cy.dismount();
    doors(false);
    g.setPaused(false);
    log.push({ crashes });
    return { id: 'cycle_tt', finished: done, outcome: done ? { value: o.value, medal: o.medal, won: o.won, reason: o.reason, newBest: o.newBest, medals: o.medals } : null, log, limit: run.limit, medals: run.medals };
  }

  /** Start and let the time run out without moving. */
  function fail(id) {
    const r = runner();
    if (!begin(id)) return { id, error: 'did not start' };
    const run = r.run;
    const max = run.limit * 60 + 240;
    let n = 0;
    for (; n < max && r.run === run; n += 60) g.stepFixed(60);
    const done = r.run !== run;
    const o = r.last;
    if (!done) r.quit();
    doors(false);
    g.setPaused(false);
    return { id, finished: done, outcome: done ? { value: o.value, medal: o.medal, won: o.won, reason: o.reason } : null, seconds: n / 60 };
  }

  /** Walk from the nearest path to a point; pick up what lies there. */
  function reach(x, z, tol = 1.0) {
    g.setPaused(true);
    const n = g.nav.nearest(x, z);
    g.bot.teleport(n.x, n.z);
    g.stepFixed(20);
    const res = go(x, z, { tol, reach: 1.2, tries: 4, maxNodes: 30000 });
    // stand there for a moment: what lies on the ground is looked for a few times a second
    g.stepFixed(18);
    const p = g.player.body.position;
    const out = { ok: res.ok, d: +Math.hypot(p.x - x, p.z - z).toFixed(2), y: +p.y.toFixed(2), from: +Math.hypot(n.x - x, n.z - z).toFixed(1), why: res.why, closest: res.closest };
    g.setPaused(false);
    return out;
  }

  /** A good spot near an anchor that the bot can walk to: open ground with room around it. */
  function suggest(x, z) {
    g.setPaused(true);
    const n = g.nav.nearest(x, z);
    g.bot.teleport(n.x, n.z);
    g.stepFixed(20);
    let best = null;
    for (const [ox, oz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [3, 3], [-3, 3], [3, -3], [-3, -3], [5, 0], [-5, 0], [0, 5], [0, -5], [7, 4], [-7, 4], [7, -4], [-7, -4]]) {
      const pl = plan(x + ox, z + oz, { reach: 0.8, maxNodes: 20000 });
      const c = pl.ok ? pl.path[pl.path.length - 1] : pl.closest;
      const d = Math.hypot(c.x - x, c.z - z);
      let open = true;
      for (const [dx, dz] of DIRS) if (P.raycast(c.x, c.y + 0.9, c.z, dx, 0, dz, 1.1)) open = false;
      const fromPath = Math.hypot(c.x - n.x, c.z - n.z);
      if (open && fromPath > 1.5 && (!best || d < best.d)) best = { x: +c.x.toFixed(2), z: +c.z.toFixed(2), d: +d.toFixed(1), y: +c.y.toFixed(2) };
      if (best && best.d < 2.5) break;
    }
    g.setPaused(false);
    return best;
  }

  window.MB = { plan, go, play, fail, reach, suggest, doors, begin, learned };
}

// ---------------------------------------------------------------------------------------------- node side

let failures = 0;
const ok = (cond, text, extra = '') => {
  if (!cond) failures++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${text}${extra ? '  ' + extra : ''}`);
  return cond;
};

async function boot(page, extra = {}) {
  await openGame(page, { modes: '1', freeze: '1', q: QUALITY, ...extra });
  await page.waitForFunction(() => window.__game?.service('modes') && !window.__game.service('modes').quiet, null, { timeout: 30000 });
  await sleep(1200);
  await page.evaluate(`(${installBot.toString()})()`);
}

const { browser, page, logs } = await launch(mode === 'shots' ? { width: 1600, height: 900 } : { width: 1280, height: 720 });
try {
  if (mode === 'tune') await tune();
  else if (mode === 'items') await items();
  else if (mode === 'shots') await shots();
  else await check();
} catch (err) {
  failures++;
  console.error('FAIL', err);
} finally {
  const bad = [...new Set(logs)].filter((l) => !/favicon|DevTools|GPU stall|WebGL: INVALID|Automatic fallback/.test(l));
  if (bad.length) console.log('console:\n' + bad.slice(0, 25).join('\n'));
  await browser.close();
}
process.exit(failures ? 1 : 0);

/** Stand at a challenge's start with the game running for a moment, so per-frame state (the zone the player is in) is true. */
async function prep(id) {
  await page.evaluate(async (id) => {
    const g = window.__game;
    const s = g.service('modes').runner.get(id).start(g);
    g.setPaused(false);
    g.bot.teleport(s.x, s.z, s.y, s.heading);
    await new Promise((r) => setTimeout(r, 350));
  }, id);
}

async function ids() {
  const all = await page.evaluate(() => window.__game.service('modes').runner.list().map((c) => c.id));
  return only.length ? all.filter((id) => only.includes(id)) : all;
}

async function tune() {
  await boot(page);
  for (const id of await ids()) {
    const t0 = Date.now();
    await prep(id);
    const r = await page.evaluate((id) => window.MB.play(id), id);
    console.log(JSON.stringify({ id, value: r.outcome?.value, medal: r.outcome?.medal, reason: r.outcome?.reason, medals: r.medals, limit: r.limit, finished: r.finished, log: r.log, ms: Date.now() - t0 }));
  }
}

async function items() {
  await boot(page);
  const list = await page.evaluate(() => {
    const m = window.__game.service('modes');
    return { items: m.items.map((i) => ({ id: i.id, x: i.x, z: i.z })), pages: m.pages.map(([x, z], i) => ({ id: 'page' + i, x, z })) };
  });
  const want = only.length ? (i) => only.includes(i.id) : () => true;
  for (const it of [...list.items, ...list.pages].filter(want)) {
    const r = await page.evaluate(({ x, z }) => window.MB.reach(x, z), it);
    let fix = '';
    if (!r.ok || r.d > 1.2) fix = '  -> ' + JSON.stringify(await page.evaluate(({ x, z }) => window.MB.suggest(x, z), it));
    console.log(`${r.ok && r.d <= 1.2 ? 'ok  ' : 'FAIL'} ${it.id.padEnd(16)} ${String(it.x).padStart(8)} ${String(it.z).padStart(8)}  d=${r.d} from path ${r.from} m ${r.why ?? ''}${fix}`);
  }
}

async function check() {
  await boot(page);
  await page.evaluate(() => window.__game.service('modes').reset());
  const list = await ids();
  ok(list.length >= (only.length ? 1 : 8), `challenges on offer: ${list.join(', ')}`);

  // ---- every challenge can be started, failed and won
  const won = {};
  for (const id of list) {
    await prep(id);
    const f = await page.evaluate((id) => window.MB.fail(id), id);
    ok(f.finished && f.outcome && !f.outcome.won && f.outcome.medal === 0, `${id}: standing still fails it`, f.outcome ? `(${f.outcome.reason} after ${f.seconds}s)` : JSON.stringify(f));
    await prep(id);
    const w = await page.evaluate((id) => window.MB.play(id), id);
    const o = w.outcome;
    ok(w.finished && o && o.won && o.medal >= 1, `${id}: the bot wins it`, o ? `${o.value} -> medal ${o.medal} of [${o.medals}]` : JSON.stringify(w.log).slice(0, 400));
    if (o?.won) won[id] = o;
  }

  // ---- medals and bests are saved and survive a reload
  const before = await page.evaluate(() => {
    const m = window.__game.service('modes');
    m.store.save();
    return JSON.parse(JSON.stringify(m.store.data.best));
  });
  for (const id of Object.keys(won)) ok(before[id] && before[id].medal === won[id].medal && before[id].value === won[id].value && before[id].runs >= 2, `${id}: best ${before[id]?.value} and medal ${before[id]?.medal} recorded`);

  // ---- a collectible is picked up by walking over it, with its toast and sound
  // (the bot may already have walked over one or two between challenges: take the first still lying there)
  let picked = null;
  if (!only.length) {
    const pick = await page.evaluate(async () => {
      const g = window.__game;
      const m = g.service('modes');
      const heard = [];
      g.events.onAny('sfx', (e) => heard.push(e.name));
      m.screens.closeAll();
      const had = m.found();
      const it = m.items.find((i) => !had.includes(i.id));
      const r = window.MB.reach(it.x, it.z);
      await new Promise((res) => setTimeout(res, 700));
      const toasts = [...document.querySelectorAll('.md-found b')].map((e) => e.textContent);
      return { r, id: it.id, had: had.length, found: m.found(), toast: toasts.includes(it.title), heard: heard.includes('pickup') };
    });
    picked = pick;
    ok(pick.found.includes(pick.id) && pick.found.length === pick.had + 1 && pick.toast && pick.heard, 'walking over a collectible picks it up, with a card and a sound', `${pick.id} ${JSON.stringify(pick.r)} had ${pick.had}, toast ${pick.toast}, sound ${pick.heard}`);
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 90000 });
  await page.waitForFunction(() => window.__game?.service('modes'), null, { timeout: 30000 });
  await sleep(800);
  await page.evaluate(`(${installBot.toString()})()`);
  const after = await page.evaluate(() => {
    const m = window.__game.service('modes');
    return { best: m.store.data.best, found: m.found(), medals: m.store.medals() };
  });
  ok(JSON.stringify(after.best) === JSON.stringify(before), 'bests and medals are the same after a reload', `medals b/s/g ${after.medals}`);
  if (picked) ok(after.found.includes(picked.id) && after.found.length === picked.found.length, 'the collectibles found are still found after a reload', `${after.found.length}`);

  if (!only.length) {
    // ---- every collectible and every page of notes lies on ground the bot can walk to
    const list2 = await page.evaluate(() => {
      const m = window.__game.service('modes');
      return { items: m.items.map((i) => ({ id: i.id, x: i.x, z: i.z })), pages: m.pages.map(([x, z], i) => ({ id: 'page' + i, x, z })) };
    });
    ok(list2.items.length >= 40, `${list2.items.length} collectibles`);
    const bad = [];
    for (const it of [...list2.items, ...list2.pages]) {
      const r = await page.evaluate(({ x, z }) => window.MB.reach(x, z), it);
      if (!r.ok || r.d > 1.2) bad.push(`${it.id} (${r.why ?? 'd=' + r.d})`);
    }
    ok(bad.length === 0, `the bot walks to all ${list2.items.length} collectibles and ${list2.pages.length} pages`, bad.join(', '));
    const got = await page.evaluate(() => window.__game.service('modes').found().length);
    ok(got === list2.items.length, `all of them were picked up on the way (${got})`);

    // ---- postcards and the campus card: the right size and not blank
    for (const [format, w, h] of [['post', 1080, 1350], ['story', 1080, 1920]]) {
      const pc = await page.evaluate(async (format) => {
        const g = window.__game;
        const m = g.service('modes');
        g.bot.teleport(214, -128);
        g.bot.look(200, 8, 6);
        await new Promise((r) => setTimeout(r, 900));
        const stats = (c, x0, y0, x1, y1) => {
          const d = c.getContext('2d').getImageData(x0, y0, x1 - x0, y1 - y0).data;
          let sum = 0;
          let sq = 0;
          const n = d.length / 4;
          for (let i = 0; i < d.length; i += 4) {
            const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
            sum += l;
            sq += l * l;
          }
          return { mean: sum / n, sd: Math.sqrt(sq / n - (sum / n) ** 2) };
        };
        const p = m.postcard(format, 0);
        const c = p.canvas;
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
        const card = m.campusCard(format);
        return { w: c.width, h: c.height, photo: stats(c, 120, 300, 960, 800), words: stats(c, 60, c.height - 330, 700, c.height - 60), bytes: blob.size, place: p.place?.name, lines: p.lines.length, cw: card.width, ch: card.height, card: stats(card, 100, 400, 980, 1200) };
      }, format);
      ok(pc.w === w && pc.h === h, `postcard (${format}) is ${w} x ${h}`, `${pc.w} x ${pc.h}, ${Math.round(pc.bytes / 1024)} kB, "${pc.place}", ${pc.lines} lines`);
      ok(pc.photo.sd > 12 && pc.photo.mean > 25 && pc.photo.mean < 235, `postcard (${format}) has a picture in it`, `mean ${pc.photo.mean.toFixed(0)}, sd ${pc.photo.sd.toFixed(0)}`);
      ok(pc.words.sd > 8, `postcard (${format}) has its words`, `sd ${pc.words.sd.toFixed(0)}`);
      ok(pc.cw === w && pc.ch === h && pc.card.sd > 15, `campus card (${format}) is ${w} x ${h} and drawn`, `sd ${pc.card.sd.toFixed(0)}`);
    }

    // ---- quiet on test and screenshot URLs
    await openGame(page, { freeze: '1', q: QUALITY });
    await sleep(600);
    const quiet = await page.evaluate(() => ({ quiet: window.__game.service('modes')?.quiet, hud: !!document.querySelector('.md-hud'), goal: !!document.querySelector('.md-goal'), mesh: !!window.__game.scene.getObjectByName('modes_glints') }));
    ok(quiet.quiet === true && !quiet.hud && !quiet.goal && !quiet.mesh, 'with ?freeze the plugin stays silent: nothing on screen, nothing in the world');
  }
  console.log(failures ? `\n${failures} FAILED` : '\nall good');
}

/** A played-in save, so the screens have something to show. */
async function seed(thread = -1) {
  await page.evaluate((thread) => {
    const g = window.__game;
    const m = g.service('modes');
    m.reset();
    const d = m.store.data;
    const day = new Date().toISOString().slice(0, 10);
    d.best = {
      late_lt1: { value: 91.4, medal: 2, runs: 7, wins: 5, day },
      mess_run: { value: 96.2, medal: 3, runs: 4, wins: 3, day },
      anc_run: { value: 55.8, medal: 2, runs: 5, wins: 2, day },
      notes: { value: 131.5, medal: 1, runs: 2, wins: 1, day },
      keepups: { value: 17, medal: 2, runs: 9, wins: 6, day },
    };
    d.walked = 18460;
    d.stay = { gaza: 940, library: 410, ah2: 300 };
    d.name = 'Rohan';
    d.thread = thread;
    d.keepsakes = [
      { id: 'demo:1', title: 'Pehla goal', text: 'Football ground pe pehla goal. Net hila, dil bhi.', place: 'football_ground' },
      { id: 'demo:2', title: 'Ek hi table', text: 'Wingie ke saath mess ki thali. Aur phir chai.', place: 'a_mess' },
    ];
    // (the store is filled directly: collect() would also queue the first-find hint)
    d.found = ['bucket', 'mess_coupon', 'gaza_bill', 'candle', 'coke_float', 'fk_token', 'frisbee', 'reg_slip', 'oreo_straw', 'ic_cup', 'pyq', 'atm_slip', 'shuttle'];
    const all = g.places.listed();
    all.forEach((p, i) => {
      if (i % 5 !== 3 && i % 7 !== 2) g.places.markVisited(p.id);
    });
    m.store.save();
    document.querySelectorAll('.toast').forEach((t) => t.remove());
  }, thread);
}

async function shots() {
  fs.mkdirSync('screenshots/wip', { recursive: true });
  const want = (name) => !only.length || only.some((o) => name.startsWith(o));
  const saveCanvas = async (fn, arg, file) => {
    const url = await page.evaluate(fn, arg);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log('saved', file);
  };
  const closeAll = () => page.evaluate(() => window.__game.service('modes').screens.closeAll());
  // where the three postcards are taken: [name, time, camera x y z, looking at x y z, format, line, where the player stands]
  const CARDS = [
    ['dome', 17.7, [197, 71.6, -129, 226, 74.5, -160], 'post', 0],
    ['gaza', 17.4, [-51, 73.3, -47, -64, 72.9, -35], 'post', 0, [-58, -44]],
    ['subspot', 16.9, [302, 75.6, -53, 258, 75.5, -53], 'story', 0, [286, -50]],
  ];
  for (const phone of [false, true]) {
    const sfx = phone ? '_phone' : '';
    const snap = async (name, wip = false) => {
      await sleep(450);
      const file = `screenshots/${wip ? 'wip/' : ''}modes_${name}${sfx}.png`;
      await page.screenshot({ path: file });
      console.log('shot', file);
    };
    await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1600, height: 900 });
    await boot(page, phone ? { touch: '1' } : {});
    await seed();
    const camera = (c) =>
      page.evaluate((c) => {
        const g = window.__game;
        g.follow.override = c ? (cam) => (cam.position.set(c[0], c[1], c[2]), cam.lookAt(c[3], c[4], c[5])) : null;
      }, c);

    if (want('beacon')) {
      await page.evaluate(() => {
        const g = window.__game;
        g.env.setTime(17.2);
        g.bot.teleport(22.5, -60.5);
        g.bot.look(150, 6, 5.5);
      });
      await snap('beacon', true);
    }
    if (want('list')) {
      await page.evaluate(() => window.__game.service('modes').screens.showPage('list'));
      await snap('list', true);
      await page.evaluate(() => window.__game.service('modes').screens.showPage('brief:late_lt1'));
      await snap('brief', true);
      await page.evaluate(() => window.__game.service('modes').screens.showPage('brief:darshan'));
      await snap('brief_darshan', true);
      await closeAll();
      await page.evaluate(() => window.__game.service('ui').open('pause'));
      await snap('pause', true);
      await closeAll();
    }
    if (want('challenge')) {
      await prep('notes');
      await page.evaluate(() => {
        const g = window.__game;
        g.env.setTime(16.6);
        window.MB.play('notes', { loud: true, stopAfter: 6 });
        g.bot.look(205, 14, 7.5);
      });
      await snap('challenge');
      await page.evaluate(() => window.__game.service('modes').runner.quit());
      await sleep(1600);
      await closeAll();
      await prep('anc_run');
      await page.evaluate(() => {
        const g = window.__game;
        window.MB.play('anc_run', { loud: true, stopAfter: 1 });
        g.setPaused(true);
        g.bot.simWait(1.6);
        g.setPaused(false);
        g.bot.look(40, 10, 5);
      });
      await snap('challenge_anc', true);
      await page.evaluate(() => window.__game.service('modes').runner.quit());
      await sleep(1600);
      await closeAll();
    }
    if (want('result')) {
      await prep('late_lib');
      await page.evaluate(() => {
        const g = window.__game;
        window.MB.play('late_lib', { loud: true });
        g.bot.look(160, 8, 6);
      });
      await sleep(1500);
      await snap('result');
      await closeAll();
    }
    if (want('album')) {
      await page.evaluate(() => {
        window.__game.service('ui').open('album');
        document.querySelector('.bu-album [data-cat="modes"]').click();
      });
      await snap('album');
      await closeAll();
    }
    if (want('postcard')) {
      let n = 0;
      for (const [name, hours, cam, format, line, stand] of CARDS) {
        n++;
        await page.evaluate(([hours, cam, stand]) => {
          const g = window.__game;
          g.env.setTime(hours);
          g.bot.teleport(stand ? stand[0] : cam[3], stand ? stand[1] : cam[5]);
        }, [hours, cam, stand]);
        await camera(cam);
        await sleep(900);
        if (!phone) {
          await saveCanvas(([format, line]) => window.__game.service('modes').postcard(format, line).canvas.toDataURL('image/jpeg', 0.92), [format, line], `screenshots/modes_postcard_${n}_${name}.jpg`);
          if (n === 1) await saveCanvas(() => window.__game.service('modes').postcard('story', 2).canvas.toDataURL('image/jpeg', 0.92), null, `screenshots/modes_postcard_${n}_${name}_story.jpg`);
        }
        // the composer inside photo mode, as the player sees it
        await page.evaluate(() => window.__game.service('ui').open('photo'));
        await camera(cam);
        await sleep(300);
        await page.evaluate((format) => {
          document.querySelector('.md-ph-btn').click();
          if (format === 'story') document.querySelector('.md-pc [data-md-fmt="story"]').click();
        }, format);
        await snap(`postcard_${n}_${name}`);
        await closeAll();
      }
      await camera(null);
    }
    if (want('card')) {
      await page.evaluate(() => {
        const g = window.__game;
        g.env.setTime(16.8);
        g.bot.teleport(-48, -24);
        g.bot.look(30, 8, 5);
      });
      await sleep(700);
      await page.evaluate(() => window.__game.service('modes').screens.showPage('card'));
      await snap('card');
      if (!phone) {
        await saveCanvas(() => window.__game.service('modes').campusCard('post').toDataURL('image/png'), null, 'screenshots/modes_card_post.png');
        await saveCanvas(() => window.__game.service('modes').campusCard('story').toDataURL('image/png'), null, 'screenshots/modes_card_story.png');
      }
      await closeAll();
    }
    if (want('thread')) {
      await seed(0);
      await page.evaluate(() => {
        const g = window.__game;
        g.env.setTime(8.2);
        g.bot.teleport(16, -62);
        g.bot.look(120, 8, 5.5);
      });
      await sleep(8200);
      await snap('thread', true);
      await page.evaluate(() => window.__game.service('modes').thread.complete('chai'));
      await sleep(500);
      await snap('thread_done', true);
    }
  }
}
