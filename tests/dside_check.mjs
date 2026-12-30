// D side check: the open centre lane from the D-Mess door to the D-Spine exit, and the covered way that
// links the D hostels and the mess.
//
//   lane     the mess front door stands on the lane's line and looks down it; the bot walks the lane in a straight
//            line from the door to the Spine exit without a hop; open sky all the way between the two gateways;
//            no plant, hedge, lamp, bench or collider on the paving; a cycle rides it end to end
//   cover    the bot walks from under the Spine roof along the covered way to a gateway of every D hostel and
//            to the mess verandah; an up-ray from the head (the test the rain itself uses) must find a roof
//   order    name boards, map places and the guide's routes agree with the owner's order of the hostels
//   people   the crowd walks the lane and the covered way and sits on its benches; nobody stands in a pier
//   physics  piers and seat walls stop the player, the paving is flush, no grass on it, the camera under the roof
//   fps      frame rate, draw calls and triangles for the view down the lane, by day and by night
//   shots    the finished pictures, screenshots/dside_*.png (only when asked for)
//
//   node tests/dside_check.mjs                 everything except the pictures
//   node tests/dside_check.mjs lane cover      only these parts
//   node tests/dside_check.mjs shots           only the pictures
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openGame, sleep } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARTS = ['lane', 'cover', 'order', 'people', 'physics', 'fps', 'shots'];
const asked = process.argv.slice(2).filter((a) => PARTS.includes(a));
const run = (part) => (asked.length ? asked.includes(part) : part !== 'shots');

const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};
const note = (text) => console.log(`     ${text}`);
const f1 = (v) => (+v).toFixed(1);
const f2 = (v) => (+v).toFixed(2);

// ---------------------------------------------------------------- where the hostels stand (from their own files)
const hero = (m) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/heroes', `${m}.hero.json`), 'utf8'));
const site = (m) => JSON.parse(fs.readFileSync(path.join(ROOT, 'blender/footprints', `${m}.site.json`), 'utf8'));
/** model metres (x east, y north before turning) to world [x, z]: the same formula as tests/hostels_cd_check.mjs */
const toWorld = (p) => {
  const a = ((p.angle ?? 0) * Math.PI) / 180;
  return ([lx, ly]) => [p.x + lx * Math.cos(a) - ly * Math.sin(a), p.z - lx * Math.sin(a) - ly * Math.cos(a)];
};
const dhA = hero('dh_a');
const dhASite = site('dh_a');
const dh5 = hero('dh_5');
const dh5Site = site('dh_5');
const dh6 = hero('dh_6');
const dh6Site = site('dh_6');
const mess = hero('mess_d');
const placements = [
  ...[dhA, ...(dhA.copies ?? [])].map((p) => ({ model: 'dh_a', p, site: dhASite })),
  { model: 'dh_5', p: dh5, site: dh5Site },
  { model: 'dh_6', p: dh6, site: dh6Site },
];
const byName = Object.fromEntries(placements.map((h) => [h.p.vars.name, h]));
/** The mess model faces the other way round its own axes (blender/mess_d.py): verandah along y = -26.15 .. -23.3. */
const messWorld = ([lx, ly]) => {
  const a = (mess.angle * Math.PI) / 180;
  return [mess.x - lx * Math.cos(a) + ly * Math.sin(a), mess.z + lx * Math.sin(a) + ly * Math.cos(a)];
};

// Covered entrances: the way in from the covered way to each hostel, as world points from outside to inside.
// The walks of the model files start beyond the foot of the steps, then the porch, then the courtyard; the
// courtyard has no roof, so the last point here is inside the gateway passage instead (under the building).
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const inPassage = (pts) => [...pts.slice(0, -1), lerp(pts[pts.length - 2], pts[pts.length - 1], 0.42)];
const gateWalks = (name) => {
  const h = byName[name];
  const w = toWorld(h.p);
  const walks = h.site.walks;
  if (h.model === 'dh_a') {
    return {
      north: inPassage(walks.through.slice(0, 4)).map(w), // the main gateway: a sideways flight up to the landing, then in
      west: inPassage(walks.through.slice(-3).reverse()).map(w),
    };
  }
  // DH-5: the long flight on the side that faces the covered way (the model calls it east: the block is turned)
  if (h.model === 'dh_5') return { north: inPassage(walks['south court'].slice(-3).reverse()).map(w) };
  return { north: inPassage(walks['north gate'].slice(0, 3)).map(w) };
};

// ---------------------------------------------------------------- helpers that live in the page
function pageLib() {
  const g = window.__game;
  const c = g.campus;
  const D = (window.D = {});
  const lane = c.json.roads.find((r) => r.id === 'x_d_lane');
  const n = lane.pts.length;
  // the lane's straight: its last stretch, from where it leaves the Spine side to the foot of the mess steps
  let w = lane.pts[n - 2];
  let e = lane.pts[n - 1];
  if (w[0] > e[0]) [w, e] = [e, w];
  const len = Math.hypot(e[0] - w[0], e[1] - w[1]);
  const dir = [(e[0] - w[0]) / len, (e[1] - w[1]) / len];
  const nrm = [dir[1], -dir[0]]; // to the left of someone walking from the Spine to the mess (north)
  D.lane = { west: w, east: e, len, dir, nrm, width: lane.width, pts: lane.pts };
  /** a point `t` metres from the Spine end of the straight and `off` metres to the north of its centre line */
  D.at = (t, off = 0) => [w[0] + dir[0] * t + nrm[0] * off, w[1] + dir[1] * t + nrm[1] * off];
  D.along = (x, z) => ({ t: (x - w[0]) * dir[0] + (z - w[1]) * dir[1], off: (x - w[0]) * nrm[0] + (z - w[1]) * nrm[1] });
  D.ground = (x, z) => g.physics.groundBelow(x, c.heightAt(x, z) + 1.6, z, 30) ?? c.heightAt(x, z);
  /** the weather's own test for "under a roof": a ray straight up from head height */
  D.covered = (x, z, y) => g.physics.raycast(x, (y ?? D.ground(x, z)) + 1.6, z, 0, 1, 0, 40) !== null;
  D.ww = () => g.services.get('walkways');
  D.gates = () => [...D.ww().gates].sort((a, b) => a.x - b.x);

  /**
   * Walk through the points one step of the simulation at a time, never hopping. Reports how far the player got,
   * how much of the way had no roof overhead, the biggest sideways drift from the straight line between two
   * points and the biggest change of height in one step (a kerb or a lip shows up as a jolt).
   */
  D.walk = (points, opts = {}) => {
    const p = g.player;
    const tol = opts.tol ?? 0.45;
    const pos = p.body.position;
    const r = { reached: true, failedAt: -1, steps: 0, dist: 0, open: 0, longestOpen: 0, spans: [], drift: 0, jolt: 0, joltAt: null, minY: 1e9, maxY: -1e9 };
    let span = null;
    let from = [pos.x, pos.z];
    const closeSpan = () => {
      if (!span) return;
      if (span.len > r.longestOpen) r.longestOpen = span.len;
      r.spans.push({ at: [+span.x.toFixed(1), +span.z.toFixed(1)], to: [+pos.x.toFixed(1), +pos.z.toFixed(1)], len: +span.len.toFixed(2) });
      span = null;
    };
    for (let i = 0; i < points.length; i++) {
      const [tx, tz] = points[i];
      const sl = Math.hypot(tx - from[0], tz - from[1]) || 1;
      const sd = [(tx - from[0]) / sl, (tz - from[1]) / sl];
      let lastX = pos.x;
      let lastZ = pos.z;
      let stuck = 0;
      let dist = Infinity;
      for (let k = 0; k < (opts.maxSteps ?? 6000); k++) {
        const dx = tx - pos.x;
        const dz = tz - pos.z;
        dist = Math.hypot(dx, dz);
        if (dist <= tol) break;
        p.setWish(dx / dist, dz / dist, !!opts.run);
        const px = pos.x;
        const py = pos.y;
        const pz = pos.z;
        const was = p.body.grounded;
        g.stepFixed(1);
        r.steps++;
        const moved = Math.hypot(pos.x - px, pos.z - pz);
        r.dist += moved;
        if (was && p.body.grounded && Math.abs(pos.y - py) > r.jolt) {
          r.jolt = Math.abs(pos.y - py);
          r.joltAt = [+pos.x.toFixed(1), +pos.z.toFixed(1)];
        }
        r.minY = Math.min(r.minY, pos.y);
        r.maxY = Math.max(r.maxY, pos.y);
        const side = Math.abs((pos.x - from[0]) * sd[1] - (pos.z - from[1]) * sd[0]);
        if (side > r.drift) r.drift = side;
        if (D.covered(pos.x, pos.z, pos.y)) closeSpan();
        else {
          r.open += moved;
          if (!span) span = { x: pos.x, z: pos.z, len: 0 };
          span.len += moved;
        }
        if (k % 30 === 29) {
          const m = Math.hypot(pos.x - lastX, pos.z - lastZ);
          lastX = pos.x;
          lastZ = pos.z;
          stuck = m < 0.15 ? stuck + 1 : 0;
          if (stuck >= 3) break;
        }
      }
      p.setWish(0, 0);
      if (dist > tol) {
        r.reached = false;
        r.failedAt = i;
        break;
      }
      from = [tx, tz];
    }
    closeSpan();
    r.x = +pos.x.toFixed(2);
    r.y = +pos.y.toFixed(2);
    r.z = +pos.z.toFixed(2);
    for (const k of ['dist', 'open', 'longestOpen', 'drift', 'jolt', 'minY', 'maxY']) r[k] = +r[k].toFixed(3);
    return r;
  };

  /** Stand the player at a point (on whatever floor is there) and let him settle. */
  D.stand = (x, z, y) => {
    g.setPaused(true);
    g.bot.teleport(x, z, y ?? D.ground(x, z) + 0.05);
    g.bot.simWait(0.6);
    const p = g.player.body.position;
    return [p.x, p.y, p.z];
  };

  // ---- the covered way as a graph: centre lines of every piece of the D family
  D.graph = () => {
    const segs = D.ww().segments.filter((s) => s.family === 'dside');
    const nodes = [];
    const id = (q) => {
      for (let i = 0; i < nodes.length; i++) if (Math.hypot(nodes[i].x - q.x, nodes[i].z - q.z) < 0.5) return i;
      nodes.push({ x: q.x, z: q.z, adj: [] });
      return nodes.length - 1;
    };
    const edges = segs.map((s) => {
      const a = id(s.from);
      const b = id(s.to);
      const l = Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z);
      nodes[a].adj.push([b, l]);
      nodes[b].adj.push([a, l]);
      return { a, b, l, s };
    });
    return { nodes, edges, segs };
  };
  /** Shortest way along the centre lines from the point nearest `a` to the point nearest `b`: a list of [x, z]. */
  D.route = (a, b) => {
    const G = D.graph();
    const near = (q) => {
      let best = null;
      for (const e of G.edges) {
        const A = G.nodes[e.a];
        const B = G.nodes[e.b];
        const t = Math.max(0, Math.min(1, ((q[0] - A.x) * (B.x - A.x) + (q[1] - A.z) * (B.z - A.z)) / (e.l * e.l || 1)));
        const x = A.x + (B.x - A.x) * t;
        const z = A.z + (B.z - A.z) * t;
        const d = Math.hypot(q[0] - x, q[1] - z);
        if (!best || d < best.d) best = { d, e, t, x, z };
      }
      return best;
    };
    const na = near(a);
    const nb = near(b);
    if (na.e === nb.e) return { pts: [[na.x, na.z], [nb.x, nb.z]], gap: nb.d, len: Math.abs(na.t - nb.t) * na.e.l };
    const dist = G.nodes.map(() => Infinity);
    const prev = G.nodes.map(() => -1);
    const todo = new Set(G.nodes.map((_, i) => i));
    dist[na.e.a] = na.t * na.e.l;
    dist[na.e.b] = (1 - na.t) * na.e.l;
    while (todo.size) {
      let u = -1;
      for (const i of todo) if (u < 0 || dist[i] < dist[u]) u = i;
      if (dist[u] === Infinity) break;
      todo.delete(u);
      for (const [v, l] of G.nodes[u].adj) if (dist[u] + l < dist[v]) { dist[v] = dist[u] + l; prev[v] = u; }
    }
    const viaA = dist[nb.e.a] + nb.t * nb.e.l;
    const viaB = dist[nb.e.b] + (1 - nb.t) * nb.e.l;
    const chain = [];
    for (let u = viaA <= viaB ? nb.e.a : nb.e.b; u >= 0; u = prev[u]) chain.unshift(u);
    const pts = [[na.x, na.z], ...chain.map((i) => [G.nodes[i].x, G.nodes[i].z]), [nb.x, nb.z]];
    return { pts, gap: nb.d, len: Math.min(viaA, viaB) };
  };
  return true;
}

// ================================================================= run
const { browser, page, logs } = await launch({ width: 1600, height: 900 });
let booted = null;
const boot = async (params = {}) => {
  // parts that need the same things loaded share one page: a boot is the slowest step
  const key = JSON.stringify(params);
  if (key === booted) return;
  booted = key;
  await openGame(page, { freeze: '1', ...params });
  await sleep(1200);
  await page.evaluate(pageLib);
};

try {
  // ---------------------------------------------------------------------------------------------- lane
  if (run('lane')) {
    console.log('\n== the open centre lane');
    await boot();
    const L = await page.evaluate(() => {
      const g = window.__game;
      const D = window.D;
      const out = { lane: { len: D.lane.len, width: D.lane.width, west: D.lane.west, east: D.lane.east } };
      // the mess door nearest the lane's end
      const doors = g.heroes.doors.filter((d) => d.id.startsWith('mess_d:'));
      let door = null;
      for (const d of doors) {
        const k = Math.hypot(d.centre.x - D.lane.east[0], d.centre.z - D.lane.east[1]);
        if (!door || k < door.k) door = { k, d };
      }
      const dc = door.d.centre;
      const a = D.along(dc.x, dc.z);
      out.door = { id: door.d.id, x: dc.x, z: dc.z, off: a.off, t: a.t, facing: Math.abs(door.d.normal.x * D.lane.dir[0] + door.d.normal.z * D.lane.dir[1]), doors: doors.length };
      // the other leaf of the same doorway, if it is a double door: the opening's middle is between the two
      const pair = doors.filter((d) => d !== door.d && Math.hypot(d.centre.x - dc.x, d.centre.z - dc.z) < 2.2);
      if (pair.length) {
        const mx = (dc.x + pair[0].centre.x) / 2;
        const mz = (dc.z + pair[0].centre.z) / 2;
        out.door.off = D.along(mx, mz).off;
        out.door.x = mx;
        out.door.z = mz;
        out.door.leaves = 2;
      }
      const gates = D.gates();
      out.gates = gates.map((q) => ({ x: q.x, z: q.z, ...D.along(q.x, q.z) }));
      // ---- sky: every half metre of the centre line and of both edges
      const half = D.lane.width / 2;
      const sky = [];
      // (the middle two metres: the eaves of the hostel porches reach over the outer 45 cm of the paving)
      for (let t = -12; t <= D.lane.len + 0.01; t += 0.5) sky.push({ t, c: [0, 1, -1].map((o) => D.covered(...D.at(t, o))) });
      out.sky = sky.map((s) => [s.t, s.c.map((v) => (v ? 1 : 0)).join('')]);
      // ---- the eye: from the door at head height to head height at the Spine end
      const floor = g.physics.groundBelow(out.door.x - D.lane.dir[0] * 1.0, dc.y + 0.5, out.door.z - D.lane.dir[1] * 1.0, 6) ?? D.ground(out.door.x, out.door.z);
      const eye = [out.door.x - D.lane.dir[0] * 0.6, floor + 1.6, out.door.z - D.lane.dir[1] * 0.6];
      const far = D.at(0);
      const fy = D.ground(far[0], far[1]) + 1.6;
      const v = [far[0] - eye[0], fy - eye[1], far[1] - eye[2]];
      const vl = Math.hypot(...v);
      const hit = g.physics.raycast(eye[0], eye[1], eye[2], v[0] / vl, v[1] / vl, v[2] / vl, vl);
      out.sight = { len: vl, hit: hit ? { toi: hit.toi ?? hit.distance ?? hit } : null, floor };
      // ---- nothing stands on the paving
      const veg = g.services.get('vegetation');
      const onLane = (x, z, pad) => {
        const q = D.along(x, z);
        return q.t > 0.5 && q.t < D.lane.len - 0.2 && Math.abs(q.off) < half + pad;
      };
      out.plants = (veg?.plants?.() ?? []).filter((pl) => onLane(pl[1], pl[2], pl[0] === 'grass' ? 0 : 0.35)).map((pl) => [pl[0], +pl[1].toFixed(1), +pl[2].toFixed(1)]);
      out.plantCount = veg?.plants?.().length ?? -1;
      // hedges and flower beds are blocks: a centre, a half vector along the block and a width
      out.hedges = [];
      for (const b of veg?.blocks?.() ?? []) {
        for (const k of [-1, -0.5, 0, 0.5, 1]) {
          const q = D.along(b.x + b.hx * k, b.z + b.hz * k);
          if (q.t > 0.5 && q.t < D.lane.len - 0.2 && Math.abs(q.off) < half + b.w / 2) {
            out.hedges.push([+b.x.toFixed(1), +b.z.toFixed(1), b.bed ? 'bed' : 'hedge']);
            break;
          }
        }
      }
      out.blockCount = veg?.blocks?.().length ?? -1;
      const ww = D.ww();
      out.lamps = ww.lamps.filter((l) => onLane(l.x, l.z, 0) && !gates.some((q) => Math.hypot(q.x - l.x, q.z - l.z) < 5)).length;
      out.benches = ww.benches.filter((b) => onLane(b.x, b.z, 0)).length;
      out.piers = ww.piers.filter((p) => onLane(p.x, p.z, -0.6)).map((p) => [+p.x.toFixed(1), +p.z.toFixed(1), +D.along(p.x, p.z).off.toFixed(2)]);
      // colliders: short level rays from sample to sample at shin, waist and head height, across the width
      out.solid = [];
      for (const o of [-(half - 0.35), -half / 2, 0, half / 2, half - 0.35]) {
        for (let t = 0; t < D.lane.len - 1.2; t += 1) {
          const a0 = D.at(t, o);
          const a1 = D.at(t + 1, o);
          const y0 = D.ground(a0[0], a0[1]);
          const y1 = D.ground(a1[0], a1[1]);
          for (const h of [0.3, 0.9, 1.6]) {
            const d = [a1[0] - a0[0], y1 - y0, a1[1] - a0[1]];
            const l = Math.hypot(...d);
            if (g.physics.raycast(a0[0], y0 + h, a0[1], d[0] / l, d[1] / l, d[2] / l, l)) out.solid.push([t, o, h]);
          }
        }
      }
      // surface and level
      out.surface = {};
      out.heights = [];
      out.bare = [];
      for (let t = 0.5; t < D.lane.len; t += 0.5) {
        for (const o of [-(half - 0.3), 0, half - 0.3]) {
          const q = D.at(t, o);
          const s = g.terrain.surfaceAt(q[0], q[1]);
          out.surface[s] = (out.surface[s] ?? 0) + 1;
          if (s !== 'paver' && s !== 'asphalt' && o === 0) out.bare.push([t, s]);
        }
        const q = D.at(t);
        out.heights.push(D.ground(q[0], q[1]));
      }
      return out;
    });
    note(`lane: ${f1(L.lane.len)} m straight, ${L.lane.width} m wide, from ${L.lane.west.map(f1)} (Spine side) to ${L.lane.east.map(f1)} (foot of the mess steps)`);
    ok(Math.abs(L.door.off) < 0.5, 'the mess front door stands on the centre line of the lane', `${f2(L.door.off)} m to one side (${L.door.id}${L.door.leaves ? ', double door' : ''})`);
    ok(L.door.facing > 0.97, 'the mess front door faces straight down the lane', `${f1((Math.acos(Math.min(1, L.door.facing)) * 180) / Math.PI)} degrees off`);
    ok(L.sight.hit === null, 'from the mess door the eye reaches the Spine end of the lane', `${f1(L.sight.len)} m, ${L.sight.hit ? 'blocked after ' + f1(L.sight.hit.toi) + ' m' : 'nothing in the way'}`);
    ok(L.gates.length === 2, 'the covered way crosses the lane at two gateways', L.gates.map((q) => `${f1(q.t)} m from the Spine end`).join(', '));
    const [gw, ge] = L.gates;
    if (gw && ge) {
      const between = L.sky.filter(([t]) => t > gw.t + 3.5 && t < ge.t - 3.5);
      const roofed = between.filter(([, c]) => c !== '000');
      ok(roofed.length === 0, 'open sky over the lane between the two gateways', `${f1(ge.t - gw.t - 7)} m, ${between.length * 3} up-rays${roofed.length ? ', roof found at ' + roofed.slice(0, 5).map(([t]) => f1(t)) : ''}`);
      for (const [nm, q] of [['west', gw], ['east', ge]]) {
        const at = L.sky.filter(([t]) => Math.abs(t - q.t) < 0.6);
        ok(at.every(([, c]) => c === '111'), `the ${nm} gateway roofs the lane where the covered way crosses it`);
      }
      const beyond = L.sky.filter(([t]) => t > ge.t + 3.5);
      note(`east of the east gateway to the mess steps: ${beyond.filter(([, c]) => c[0] === '0').length * 0.5} m of ${f1(L.lane.len - ge.t - 3.5)} m under open sky`);
      const before = L.sky.filter(([t]) => t < gw.t - 3.5);
      note(`Spine side of the west gateway: ${before.filter(([, c]) => c[0] === '0').length * 0.5} m of the ${before.length * 0.5} m sampled under open sky`);
    }
    ok(L.plants.length === 0, 'no tree, bush or flower bed on the lane', L.plants.length ? JSON.stringify(L.plants.slice(0, 6)) : `${L.plantCount} plants on the campus, none here`);
    ok(L.hedges.length === 0, 'no hedge on the lane', L.hedges.length ? JSON.stringify(L.hedges.slice(0, 4)) : `${L.blockCount} hedges and beds on the campus, none here`);
    ok(L.lamps === 0 && L.benches === 0 && L.piers.length === 0, 'no lamp, bench or pier on the paving of the lane', `${L.lamps} lamps, ${L.benches} benches, ${L.piers.length} piers${L.piers.length ? ' ' + JSON.stringify(L.piers.slice(0, 4)) : ''}`);
    ok(L.solid.length === 0, 'no collider on the lane (level rays at shin, waist and head height, five lines across)', L.solid.length ? `${L.solid.length} hits, first at ${JSON.stringify(L.solid.slice(0, 5))}` : '');
    // The ground under a building's own plot is 'soil' for the terrain (no grass grows there); the last metres of the
    // lane lie on the plot of the mess, where the paving is the road ribbon drawn over it.
    const bareWest = L.bare.filter(([t]) => !ge || t < ge.t);
    ok((L.surface.grass ?? 0) === 0 && bareWest.length === 0, 'the lane is paved from the Spine end to the east gateway, and no grass grows on any of it', `${JSON.stringify(L.surface)}${L.bare.length ? `; '${L.bare[0][1]}' from ${f1(L.bare[0][0])} m to ${f1(L.bare[L.bare.length - 1][0])} m (the plot of the mess)` : ''}`);
    note(`lane ground: ${f2(Math.min(...L.heights))} to ${f2(Math.max(...L.heights))} m`);

    // ---- the walk: mess door to under the Spine roof, straight, no hop; then the two edges of the lane
    const W = await page.evaluate((door) => {
      const g = window.__game;
      const D = window.D;
      const out = {};
      const spine = D.at(-8);
      out.spineRoof = D.covered(spine[0], spine[1]);
      const start = [door.x - D.lane.dir[0] * 1.1, door.z - D.lane.dir[1] * 1.1];
      D.stand(start[0], start[1], door.floor + 0.05);
      const p = g.player.body.position;
      out.startY = p.y;
      out.centre = D.walk([spine], { tol: 0.6 });
      out.zone = g.heroes.currentZone;
      const half = D.lane.width / 2;
      out.edges = [];
      for (const o of [half - 0.6, -(half - 0.6)]) {
        const a = D.at(D.lane.len - 1.5, o);
        D.stand(a[0], a[1]);
        out.edges.push({ o, ...D.walk([D.at(1, o)], { tol: 0.6 }) });
      }
      // and back the other way, running
      const b = D.at(1);
      D.stand(b[0], b[1]);
      out.back = D.walk([D.at(D.lane.len - 1)], { tol: 0.6, run: true });
      return out;
    }, { x: L.door.x, z: L.door.z, floor: L.sight.floor });
    const speed = (r) => r.dist / (r.steps / 60);
    ok(W.centre.reached, 'the bot walks from the mess door to the Spine exit in one straight line, without a hop', W.centre.reached ? `${f1(W.centre.dist)} m in ${f1(W.centre.steps / 60)} s (${f2(speed(W.centre))} m/s)` : `stuck at ${W.centre.x}, ${W.centre.z}`);
    ok(W.centre.drift < 0.3, 'nothing pushes the walker off the line', `${f2(W.centre.drift)} m of sideways drift at most`);
    ok(W.spineRoof, 'the walk ends under the roof of the Spine');
    note(`on that walk: ${f1(W.centre.open)} m under open sky, ${f1(W.centre.dist - W.centre.open)} m under a roof (mess verandah, the two gateways, the Spine); biggest jolt in one step ${f2(W.centre.jolt * 100)} cm at ${W.centre.joltAt}`);
    for (const e of W.edges) ok(e.reached && e.drift < 0.3, `the bot walks the ${e.o > 0 ? 'north' : 'south'} edge of the lane end to end`, e.reached ? `${f1(e.dist)} m, drift ${f2(e.drift)} m, jolt ${f2(e.jolt * 100)} cm` : `stuck at ${e.x}, ${e.z}`);
    ok(W.back.reached && W.back.drift < 0.3, 'and runs it back from the Spine end to the mess steps', W.back.reached ? `${f1(W.back.dist)} m in ${f1(W.back.steps / 60)} s` : `stuck at ${W.back.x}, ${W.back.z}`);

    // ---- a cycle down the lane
    // on a page of its own, with everything solid but no crowd: the ride does not steer round people, and running
    // into one (or waiting behind one) says nothing about the lane
    await boot({ only: 'walkways,streets,vegetation,cycle,hostel,mess,props,shops', heroes: 'dh_a,dh_5,dh_6,mess_d' });
    await page.waitForFunction(() => window.__game.services.get('vegetation').stats().swept, null, { timeout: 40000, polling: 250 });
    const C = await page.evaluate(() => {
      const g = window.__game;
      const D = window.D;
      const cy = g.services.get('cycle');
      if (!cy) return null;
      const b = D.at(-2);
      g.setPaused(true);
      // as near the mess steps as the game lets a cycle be mounted (not in the porch of the mess)
      let id = -1;
      let from = 0;
      let mounted = false;
      for (const back of [3, 6, 9, 12]) {
        from = D.lane.len - back;
        const a = D.at(from);
        const h = Math.atan2(b[0] - a[0], b[1] - a[1]);
        g.player.respawnAt(a[0], D.ground(a[0], a[1]) + 0.4, a[1]);
        g.stepFixed(20);
        // the zone he stands in is worked out once per frame of the running game, not in a paused one
        g.setPaused(false);
        for (let k = 0; k < 10; k++) g.advance(1 / 60);
        g.setPaused(true);
        if (id < 0) id = cy.spawn(a[0], a[1], h);
        else cy.fleet.park(cy.cycles[id], a[0], a[1], h);
        mounted = cy.mount(id);
        if (mounted) break;
      }
      if (!mounted) return { mounted: false, phase: cy.phase, mode: g.player.mode };
      const pos = g.player.body.position;
      const ang = (x, y) => {
        let d = (y - x) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        else if (d < -Math.PI) d += Math.PI * 2;
        return d;
      };
      let crash = null;
      const unhook = cy.onCrash((c) => {
        crash = { kind: c.kind, kmh: +c.kmh.toFixed(0) };
      });
      let steps = 0;
      let off = 0;
      let vmax = 0;
      let jolt = 0;
      let py = pos.y;
      for (; steps < 3600 && cy.phase === 'riding'; steps++) {
        const q = D.along(pos.x, pos.z);
        if (q.t < 0) break;
        off = Math.max(off, Math.abs(q.off));
        const tgt = D.at(q.t - 6);
        const err = ang(cy.ride.heading, Math.atan2(tgt[0] - pos.x, tgt[1] - pos.z));
        cy.drive({ pedal: cy.ride.speed < 5 ? 1 : 0, steer: Math.max(-1, Math.min(1, -err * 2.4)), back: 0, sprint: false });
        g.stepFixed(1);
        vmax = Math.max(vmax, cy.ride.speed);
        if (steps > 30) jolt = Math.max(jolt, Math.abs(pos.y - py));
        py = pos.y;
      }
      const end = D.along(pos.x, pos.z);
      const phase = cy.phase;
      unhook();
      cy.drive(null);
      if (cy.phase === 'riding') cy.dismount();
      for (let k = 0; cy.phase !== 'foot' && k < 900; k++) g.stepFixed(1);
      return { mounted: true, phase, steps, t: end.t, off, vmax, jolt, from, crash };
    });
    if (!C) note('no cycle service in this build: the ride is skipped');
    else ok(C.mounted && C.phase === 'riding' && C.t < 0.5, 'a cycle rides the lane from the mess to the Spine end without a fall', C.mounted ? `from ${f1(C.from)} m, ${f1(C.steps / 60)} s, top speed ${f1(C.vmax * 3.6)} km/h, ${f2(C.off)} m off the centre at most, biggest jolt ${f1(C.jolt * 100)} cm${C.phase !== 'riding' ? ', ended ' + C.phase + ' at ' + f1(C.t) + ' m ' + JSON.stringify(C.crash) : ''}` : `could not get on (${C.phase}, ${C.mode})`);
  }

  // ---------------------------------------------------------------------------------------------- cover
  if (run('cover')) {
    console.log('\n== the covered way');
    await boot({ only: 'walkways,hostel,mess', heroes: 'dh_a,dh_5,dh_6,mess_d' }); // roofs, floors and walls only
    const targets = [];
    for (const name of ['DH-1', 'DH-2', 'DH-3', 'DH-4', 'DH-5', 'DH-6']) for (const [gate, pts] of Object.entries(gateWalks(name))) targets.push({ name: `${name} ${gate} gateway`, hostel: name, gate, pts });
    // the mess: from the end of the covered link up the steps of the verandah's north door, then along the verandah to the main door
    targets.push({ name: 'D-Mess verandah and main door', hostel: 'D-Mess', gate: 'verandah', pts: [messWorld([-20.37, -28.4]), messWorld([-20.37, -24.7]), messWorld([-1.2, -24.7])] });
    const R = await page.evaluate((targets) => {
      const g = window.__game;
      const D = window.D;
      const gw = D.gates()[0];
      const out = { ww: D.ww().stats, segs: D.graph().segs.length, nodes: D.graph().nodes.length, walks: [] };
      const spine = D.at(-8);
      out.spineRoof = D.covered(spine[0], spine[1]);
      for (const t of targets) {
        // the main gateways of DH-3 and DH-4 open on the lane itself: one walks down the lane to them
        const q = D.along(...t.pts[0]);
        const onLane = Math.abs(q.off) < 4 && q.t > 5;
        const rt = onLane ? { pts: [[gw.x, gw.z], D.at(q.t)], gap: Math.abs(q.off), len: q.t } : D.route([gw.x, gw.z], t.pts[0]);
        D.stand(spine[0], spine[1]);
        const pts = [...rt.pts, ...t.pts];
        const r = D.walk(pts, { tol: 0.45 });
        out.walks.push({ name: t.name, hostel: t.hostel, gate: t.gate, gap: rt.gap, way: rt.len, n: pts.length, ring: rt.pts.length, r, zone: g.heroes.currentZone, target: pts[Math.max(0, r.failedAt)] });
      }
      return out;
    }, targets);
    note(`covered way of the D family: ${R.segs} pieces, ${R.nodes} joints`);
    ok(R.spineRoof, 'the start of every walk is under the roof of the Spine');
    const best = {};
    for (const w of R.walks) {
      const r = w.r;
      const where = r.spans.filter((s) => s.len > 0.3).map((s) => `${f1(s.len)} m at ${s.at}`).join('; ');
      ok(r.reached, `${w.name}: the bot walks there along the covered way without a hop`, r.reached ? `${f1(r.dist)} m, ${f1(r.steps / 60)} s` : `stuck at ${r.x}, ${r.z} going to point ${r.failedAt + 1} of ${w.n} ${JSON.stringify((w.target ?? []).map((v) => +(+v).toFixed(1)))}`);
      note(`${w.name}: ${f1(r.open)} m of ${f1(r.dist)} m without a roof overhead${where ? ' (' + where + ')' : ''}`);
      if (r.reached && (!(w.hostel in best) || r.open < best[w.hostel].r.open)) best[w.hostel] = w;
    }
    // The owner: "the spine exit directly takes us to a passage for hostels like A spine": no open crossing in between.
    const crossing = await page.evaluate(() => {
      const D = window.D;
      let open = 0;
      const p = [D.at(-10), D.at(D.gates()[0] ? D.along(D.gates()[0].x, D.gates()[0].z).t : 3)];
      for (let i = 0; i <= 60; i++) if (!D.covered(p[0][0] + ((p[1][0] - p[0][0]) * i) / 60, p[0][1] + ((p[1][1] - p[0][1]) * i) / 60)) open++;
      return open;
    });
    ok(crossing === 0, 'the roof of the Spine runs straight into the hostels\' passage, over the road', `${crossing} of 61 up-rays without a roof`);
    for (const name of ['DH-1', 'DH-2', 'DH-3', 'DH-4', 'DH-5', 'DH-6', 'D-Mess']) {
      const w = best[name];
      const open = w ? w.r.open : Infinity;
      ok(!!w && open <= 0.8, `${name}: reached from the Spine exit without stepping into the rain`, w ? `by the ${w.gate} ${name === 'D-Mess' ? '' : 'gateway'}: ${f1(open)} m without a roof on ${f1(w.r.dist)} m` : 'not reached');
    }
  }
  // ---------------------------------------------------------------------------------------------- order
  if (run('order')) {
    console.log('\n== the order of the hostels');
    await boot();
    const names = ['DH-1', 'DH-2', 'DH-3', 'DH-4', 'DH-5', 'DH-6'];
    const O = await page.evaluate(({ placements }) => {
      const g = window.__game;
      const D = window.D;
      const out = { hostels: {}, routes: [] };
      const signs = g.heroes.markers('sign');
      const pip = (x, z, ring) => {
        let c = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > z !== ring[j][1] > z && x < ((ring[j][0] - ring[i][0]) * (z - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c;
        return c;
      };
      const doors = g.heroes.markers('entrance');
      for (const p of placements) {
        const place = g.places.get(p.name.toLowerCase().replace('-', ''));
        const b = g.campus.buildingsById.get(p.replaces);
        const mine = signs.filter((m) => m.placement === p.id && /HOSTEL/.test(String(m.extras.text)));
        out.hostels[p.name] = {
          ...D.along(p.x, p.z),
          boards: mine.map((m) => String(m.extras.text)),
          place: place ? { name: place.name, short: place.short, inside: pip(place.x, place.z, b.outer), d: Math.hypot(place.x - p.x, place.z - p.z) } : null,
          building: b?.name,
          door: doors.filter((m) => m.placement === p.id).map((m) => [m.position.x, m.position.z])[0] ?? null,
        };
      }
      // the guide: from the mess door and from the Spine, to every hostel; and from the mess to the Spine
      const from = { mess: D.at(D.lane.len - 1), spine: D.at(-6) };
      const go = (nm, a, b, name) => {
        const r = g.nav?.route(a[0], a[1], b[0], b[1]);
        if (!r) return void out.routes.push({ nm, name, none: true });
        const pts = [{ x: a[0], z: a[1] }, ...r];
        let len = 0;
        let lane = 0;
        const past = [];
        for (let i = 1; i < pts.length; i++) {
          const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
          len += l;
          for (let k = 0.25; k < l; k += 0.5) {
            const x = pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / l;
            const z = pts[i - 1].z + ((pts[i].z - pts[i - 1].z) * k) / l;
            const q = D.along(x, z);
            if (q.t > 0 && q.t < D.lane.len && Math.abs(q.off) < D.lane.width / 2 + 0.3) lane += 0.5;
            for (const p of placements) if (b.length && !past.includes(p.name) && Math.abs(q.t - out.hostels[p.name].t) < 1 && Math.abs(q.off) < 3 && Math.abs(out.hostels[p.name].off) < 30) past.push(p.name);
          }
        }
        const e = pts[pts.length - 1];
        out.routes.push({ nm, name, len, lane, past, miss: Math.hypot(e.x - b[0], e.z - b[1]), direct: Math.hypot(a[0] - b[0], a[1] - b[1]) });
      };
      go('mess', from.mess, from.spine, 'D-Spine');
      for (const nm of ['mess', 'spine']) for (const p of placements) {
        const place = g.places.get(p.name.toLowerCase().replace('-', ''));
        go(nm, from[nm], [place.door?.x ?? place.x, place.door?.z ?? place.z], p.name);
        const h = out.hostels[p.name];
        out.routes[out.routes.length - 1].own = h.door ? Math.hypot((place.door?.x ?? place.x) - h.door[0], (place.door?.z ?? place.z) - h.door[1]) : 99;
      }
      return out;
    }, { placements: placements.map((h) => ({ id: h.p.id, name: h.p.vars.name, x: h.p.x, z: h.p.z, replaces: h.p.replaces[0] })) });
    const at = (n) => O.hostels[n];
    const four = names.slice(0, 4).sort((a, b) => at(b).t - at(a).t);
    note(`walking from the mess to the Spine: ${four.map((n) => `${n} (${f1(at('DH-1') && 141.8 - at(n).t)} m on, on the ${at(n).off > 0 ? 'right' : 'left'})`).join(', ')}`);
    ok(new Set(four.slice(0, 2)).size === 2 && ['DH-2', 'DH-3'].every((n) => four.slice(0, 2).includes(n)), 'coming from the mess, DH-3 and DH-2 come first and then DH-4 and DH-1', four.join(' > '));
    ok(at('DH-3').off < 0 && at('DH-4').off < 0 && at('DH-1').off > 0 && at('DH-2').off > 0, 'DH-3 and DH-4 on the left (south), DH-2 and DH-1 on the right (north)');
    ok(at('DH-5').off < -40 && at('DH-6').off < -40, 'DH-5 and DH-6 lie south of them, across the covered way');
    for (const n of names) {
      const h = at(n);
      ok(h.boards.length > 0 && h.boards.every((t) => t.includes(n)), `${n}: its boards read its own name`, `${h.boards.length} boards`);
      ok(h.place?.name === n && h.place.inside && h.building === n, `${n}: the map label sits on its own block`, h.place ? `${f1(h.place.d)} m from the middle` : 'no place');
    }
    const line = O.routes[0];
    ok(!line.none && line.lane > 125 && line.len < line.direct * 1.04, 'the route arrows from the mess to the Spine run down the lane', line.none ? 'no route' : `${f1(line.lane)} of ${f1(line.len)} m on the lane`);
    ok(!line.none && ['DH-2', 'DH-3'].every((n) => line.past.indexOf(n) >= 0 && line.past.indexOf(n) < 2), 'and pass the hostels in the order of the owner', (line.past ?? []).join(' > '));
    for (const r of O.routes.slice(1)) ok(!r.none && r.miss < 3 && r.own < 3, `the route from the ${r.nm} to ${r.name} ends at its own entrance`, r.none ? 'no route' : `${f1(r.len)} m, ${f1(r.miss)} m short of the pin, pin ${f1(r.own)} m from the entrance`);
  }

  // ---------------------------------------------------------------------------------------------- physics
  if (run('physics')) {
    console.log('\n== physics');
    await boot();
    await page.waitForFunction(() => window.__game.services.get('vegetation').stats().swept, null, { timeout: 40000, polling: 250 });
    await page.setViewportSize({ width: 480, height: 270 }); // nothing here is judged by its looks: small pictures draw faster
    const P = await page.evaluate(() => {
      const g = window.__game;
      const D = window.D;
      const ww = D.ww();
      const G = D.graph();
      const out = { piers: [], walls: [], floors: 0, floorBad: [], floorHigh: 0, grass: [], cam: [] };
      g.setPaused(true);
      const pos = g.player.body.position;
      /** push from (x, z) in a direction for a while, no path following */
      const push = (dx, dz, n) => {
        for (let i = 0; i < n; i++) {
          g.player.setWish(dx, dz, true);
          g.stepFixed(1);
        }
        g.player.setWish(0, 0);
      };
      // ---- every fourth pier of the ring and all eight of the gateways: run straight at the middle of it
      const onRing = (p) => G.segs.some((s) => {
        const dx = (s.to.x - s.from.x) / s.length;
        const dz = (s.to.z - s.from.z) / s.length;
        const t = (p.x - s.from.x) * dx + (p.z - s.from.z) * dz;
        return t > -3 && t < s.length + 3 && Math.abs(-(p.x - s.from.x) * dz + (p.z - s.from.z) * dx) < 3;
      });
      const all = ww.piers.filter(onRing);
      out.pierCount = all.length;
      const gates = D.gates();
      const big = all.filter((p) => gates.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3.4));
      out.gatePiers = big.length;
      for (const p of [...big, ...all.filter((q, i) => i % 4 === 0 && !big.includes(q))]) {
        // from the middle of the covered way, or of the gateway
        let a = null;
        const gate = big.includes(p) ? gates.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3.4) : null;
        if (gate) a = [gate.x, gate.z];
        else {
          for (const s of G.segs) {
            const dx = (s.to.x - s.from.x) / s.length;
            const dz = (s.to.z - s.from.z) / s.length;
            const t = Math.max(0, Math.min(s.length, (p.x - s.from.x) * dx + (p.z - s.from.z) * dz));
            const q = [s.from.x + dx * t, s.from.z + dz * t];
            const d = Math.hypot(q[0] - p.x, q[1] - p.z);
            if (!a || d < a[2]) a = [...q, d];
          }
        }
        const l = Math.hypot(p.x - a[0], p.z - a[1]);
        D.stand(a[0], a[1], (ww.floorAt(a[0], a[1]) ?? D.ground(a[0], a[1])) + 0.05);
        let min = 9;
        for (let k = 0; k < 6; k++) {
          push((p.x - a[0]) / l, (p.z - a[1]) / l, 10);
          min = Math.min(min, Math.hypot(pos.x - p.x, pos.z - p.z));
        }
        out.piers.push({ x: +p.x.toFixed(1), z: +p.z.toFixed(1), r: p.r, min: +min.toFixed(2) });
      }
      // ---- the seat walls: run at the middle of every third one. They are knee-high (0.5 m) and the player may climb
      // over them, as over those of the A side, but never through: over the wall his feet are on top of it
      const seats = ww.benches.filter((b) => G.segs.some((s) => {
        const dx = (s.to.x - s.from.x) / s.length;
        const dz = (s.to.z - s.from.z) / s.length;
        const t = (b.x - s.from.x) * dx + (b.z - s.from.z) * dz;
        return t > 0 && t < s.length && Math.abs(-(b.x - s.from.x) * dz + (b.z - s.from.z) * dx) < 1.6;
      }));
      out.seatWalls = seats.length;
      seats.forEach((b, i) => {
        if (i % 3) return;
        const f = [Math.sin(b.heading), Math.cos(b.heading)];
        D.stand(b.x + f[0] * 1.2, b.z + f[1] * 1.2, b.floorY + 0.05);
        let low = 9;
        let up = 0;
        for (let k = 0; k < 45; k++) {
          push(-f[0], -f[1], 1);
          const d = Math.abs((pos.x - b.x) * f[0] + (pos.z - b.z) * f[1]);
          if (d < 0.15) low = Math.min(low, pos.y - b.floorY); // his middle is over the wall
          up = Math.max(up, pos.y - b.floorY);
        }
        out.walls.push({ low: +low.toFixed(2), up: +up.toFixed(2), seat: b.seat });
      });
      // ---- the floor: where it is, how high over the ground, no grass on it
      const veg = g.services.get('vegetation');
      for (const s of G.segs) {
        const dx = (s.to.x - s.from.x) / s.length;
        const dz = (s.to.z - s.from.z) / s.length;
        for (let t = 0.5; t < s.length; t += 1) for (const v of [-1.1, 0, 1.1]) {
          const x = s.from.x + dx * t - dz * v;
          const z = s.from.z + dz * t + dx * v;
          const y = ww.floorAt(x, z);
          if (veg.grassAt(x, z)) out.grass.push([+x.toFixed(1), +z.toFixed(1)]);
          if (y === null) continue;
          out.floors++;
          const top = g.physics.groundBelow(x, y + 0.6, z, 2);
          const over = y - g.campus.heightAt(x, z);
          if (top === null || (Math.abs(top - y) > 0.03 && top < y) || over < 0) out.floorBad.push([+x.toFixed(1), +z.toFixed(1), top === null ? null : +(top - y).toFixed(3), +over.toFixed(3)]);
          out.floorHigh = Math.max(out.floorHigh, over);
        }
      }
      for (let t = 0; t < D.lane.len; t += 1) for (const o of [-1.4, -0.8, 0, 0.8, 1.4]) {
        const q = D.at(t, o);
        if (!veg.grassAt(q[0], q[1])) continue;
        if (Math.abs(o) < 1) out.grass.push([+q[0].toFixed(1), +q[1].toFixed(1), 'lane']);
        else out.edge = (out.edge ?? 0) + 1;
      }
      out.vegReady = veg.stats().swept;
      // ---- all the way round the ring, and step on and off it: the steepest change of height in one step
      const loop = [[504.18, -192.21], [568.26, -209.51], [627.76, -225.56], [638.26, -186.65], [649.07, -146.59], [589.57, -130.53], [525.49, -113.24], [514.68, -153.3], [504.18, -192.21]];
      D.stand(loop[0][0], loop[0][1]);
      out.loop = D.walk(loop.slice(1), { tol: 0.5, run: true });
      // ---- the camera under the roof
      g.setPaused(false);
      g.follow.override = null;
      const mid = (id) => {
        const s = G.segs.find((q) => q.way === id);
        return [s.from.x * 0.6 + s.to.x * 0.4, s.from.z * 0.6 + s.to.z * 0.4];
      };
      for (const id of ['x_d_cw_w', 'x_d_cw_n', 'x_d_cw_e', 'x_d_cw_s']) {
        const [x, z] = mid(id);
        g.bot.teleport(x, z, ww.floorAt(x, z) + 0.05);
        for (const yaw of [0, 90, 180, 270]) {
          for (const pitch of [10, 35]) {
            g.bot.look(yaw, pitch, 5);
            for (let k = 0; k < 40; k++) g.advance(1 / 30);
            const c = g.camera.position;
            const p = g.player.body.position;
            const h = [p.x, p.y + 1.45, p.z];
            const d = [c.x - h[0], c.y - h[1], c.z - h[2]];
            const l = Math.hypot(...d);
            const hit = g.physics.raycast(h[0], h[1], h[2], d[0] / l, d[1] / l, d[2] / l, Math.max(0.05, l - 0.05));
            out.cam.push({ id, yaw, pitch, dist: +l.toFixed(2), over: +(c.y - p.y).toFixed(2), blocked: !!hit });
          }
        }
      }
      g.setPaused(true);
      return out;
    });
    await page.setViewportSize({ width: 1600, height: 900 });
    const through = P.piers.filter((p) => p.min < p.r + 0.12);
    ok(P.piers.length > 20 && through.length === 0, 'the player cannot run through a pier', `${P.piers.length} of ${P.pierCount} piers tried, all ${P.gatePiers} of the gateways among them${through.length ? '; through ' + JSON.stringify(through.slice(0, 4)) : `; never nearer than ${f2(Math.min(...P.piers.map((p) => p.min - p.r)))} m to the face`}`);
    const thru = P.walls.filter((w) => w.low < w.seat - 0.12);
    ok(P.walls.length > 5 && thru.length === 0, 'the seat walls are solid: he can climb over one but not walk through it', `${P.walls.length} of ${P.seatWalls} tried, ${P.walls.filter((w) => w.low < 9).length} climbed`);
    ok(P.floors > 800 && P.floorBad.length === 0, 'the floor of the covered way is solid everywhere and never under the ground', `${P.floors} points, at most ${f2(P.floorHigh)} m over the terrain${P.floorBad.length ? ', bad: ' + JSON.stringify(P.floorBad.slice(0, 5)) : ''}`);
    ok(P.vegReady, 'the planting has finished its sweep before the grass is judged');
    note(`tufts along the two edges of the lane, where its paving fades into the ground: ${P.edge ?? 0} of 284 square metres looked at`);
    ok(P.grass.length === 0, 'no grass through the paving of the covered way or the lane', P.grass.length ? `${P.grass.length} cells, ${JSON.stringify(P.grass.slice(0, 6))}` : '');
    ok(P.loop.reached && P.loop.longestOpen < 0.3, 'he runs once round the whole ring without a hop, always under a roof', P.loop.reached ? `${f1(P.loop.dist)} m, ${f1(P.loop.open)} m open` : `stuck at ${P.loop.x}, ${P.loop.z}`);
    ok(P.loop.jolt < 0.12, 'and without tripping', `biggest change of height in one step ${f1(P.loop.jolt * 100)} cm at ${P.loop.joltAt}`);
    const cam = P.cam;
    ok(cam.every((c) => !c.blocked && c.over < 3.3), 'the camera stays under the roof with a clear view of the player', `${cam.length} views, highest ${f1(Math.max(...cam.map((c) => c.over)))} m over the floor${cam.some((c) => c.blocked) ? ', blocked: ' + JSON.stringify(cam.filter((c) => c.blocked).slice(0, 3)) : ''}`);
    const along = cam.filter((c) => c.dist < 1.6);
    ok(along.length <= cam.length / 4, 'and is seldom pressed against his back', `${along.length} of ${cam.length} views nearer than 1.6 m, median ${f1([...cam].sort((a, b) => a.dist - b.dist)[cam.length >> 1].dist)} m`);
  }

  // ---------------------------------------------------------------------------------------------- people
  if (run('people')) {
    console.log('\n== the crowd');
    await boot();
    await page.setViewportSize({ width: 480, height: 270 }); // two minutes of campus life: small pictures draw faster
    const C = await page.evaluate(async () => {
      const g = window.__game;
      const D = window.D;
      const ww = D.ww();
      const npc = g.services.get('npc');
      const G = D.graph();
      const out = { samples: 0, lane: 0, way: 0, sit: 0, laneIds: new Set(), wayIds: new Set(), inPier: [], sat: 0, spots: [] };
      g.env.setTime(17.5);
      g.env.setWeather('clear');
      g.setPaused(false);
      const half = D.lane.width / 2;
      const seats = ww.benches.filter((b) => Math.hypot(b.x - 577, b.z + 170) < 100);
      const pierNear = ww.piers.filter((p) => p.x > 495);
      const spots = [D.at(20), D.at(75), D.at(120), [589.57, -130.53], [568.26, -209.51]];
      for (const [x, z] of spots) {
        g.bot.teleport(x, z);
        const s0 = { x: +x.toFixed(0), z: +z.toFixed(0), lane: 0, way: 0, sit: 0 };
        for (let k = 0; k < 600; k++) {
          g.advance(1 / 25);
          if (k % 10) continue;
          out.samples++;
          let lane = 0, way = 0, sit = 0;
          for (const a of npc.crowd.snapshot()) {
            const q = D.along(a.x, a.z);
            const id = a.name + a.role + a.woman;
            if (q.t > 3 && q.t < D.lane.len && Math.abs(q.off) < half) { lane++; out.laneIds.add(id); }
            const f = ww.floorAt(a.x, a.z);
            if (f !== null && Math.abs(a.y - f) < 0.6 && a.x > 502 && G.segs.some((s) => {
              const dx = (s.to.x - s.from.x) / s.length, dz = (s.to.z - s.from.z) / s.length;
              const t = (a.x - s.from.x) * dx + (a.z - s.from.z) * dz;
              return t > 0 && t < s.length && Math.abs(-(a.x - s.from.x) * dz + (a.z - s.from.z) * dx) < 1.5;
            })) { way++; out.wayIds.add(id); }
            if (a.sit && seats.some((b) => Math.hypot(b.x - a.x, b.z - a.z) < b.length / 2 + 0.3)) sit++;
            for (const p of pierNear) {
              const d = Math.hypot(p.x - a.x, p.z - a.z);
              if (d < p.r) out.inPier.push([+a.x.toFixed(2), +a.z.toFixed(2), +d.toFixed(2), a.state, a.name]);
            }
          }
          s0.lane = Math.max(s0.lane, lane);
          s0.way = Math.max(s0.way, way);
          s0.sit = Math.max(s0.sit, sit);
        }
        out.spots.push(s0);
      }
      out.lane = out.laneIds.size;
      out.way = out.wayIds.size;
      delete out.laneIds;
      delete out.wayIds;
      out.sat = Math.max(...out.spots.map((s) => s.sit));
      out.benches = seats.length;
      g.setPaused(true);
      return out;
    });
    await page.setViewportSize({ width: 1600, height: 900 });
    note(`most people at one moment, 24 s at each of five spots: ${C.spots.map((s) => `(${s.x}, ${s.z}) lane ${s.lane}, covered way ${s.way}, sitting ${s.sit}`).join('; ')}`);
    ok(C.lane >= 3, 'people walk the lane', `${C.lane} different people`);
    ok(C.way >= 3, 'people walk the covered way', `${C.way} different people`);
    ok(C.sat >= 1, 'people sit on its seat walls', `${C.sat} at once, ${C.benches} benches`);
    ok(C.inPier.length === 0, 'nobody walks through a pier', C.inPier.length ? `${C.inPier.length} times, ${JSON.stringify(C.inPier.slice(0, 5))}` : `${C.samples} moments looked at`);
  }

  // ---------------------------------------------------------------------------------------------- fps
  if (run('fps')) {
    console.log('\n== speed');
    await boot();
    for (const [name, h] of [['by day', 10], ['by night', 21]]) {
      const F = await page.evaluate(async ({ h }) => {
        const g = window.__game;
        const D = window.D;
        g.env.setTime(h);
        g.setPaused(false);
        const p = D.at(D.lane.len - 2);
        g.bot.teleport(p[0], p[1]);
        g.bot.look((Math.atan2(D.lane.dir[0], D.lane.dir[1]) * 180) / Math.PI, 8, 5);
        await new Promise((r) => setTimeout(r, 2500));
        const f0 = g.frame, t0 = performance.now();
        await new Promise((r) => setTimeout(r, 4000));
        const i = g.renderer.info.render;
        const out = { fps: ((g.frame - f0) * 1000) / (performance.now() - t0), calls: i.calls, tris: i.triangles, tier: g.quality.tier };
        // what the D side itself draws: the same frame with its models and the covered ways left out
        const one = () => (g.advance(1 / 60), [i.calls, i.triangles]);
        const full = one();
        const off = [g.scene.children.find((o) => o.name === 'walkways')];
        for (const id of ['dh_a', 'dh_5', 'dh_6', 'mess_d']) {
          const h = g.heroes.get(id);
          off.push(h.root, ...h.instanced);
        }
        const vis = off.map((o) => o.visible);
        const par = off.map((o) => o.parent);
        off.forEach((o) => o.removeFromParent());
        const rest = one();
        off.forEach((o, k) => ((o.visible = vis[k]), par[k]?.add(o)));
        out.own = [full[0] - rest[0], full[1] - rest[1]];
        g.setPaused(true);
        return out;
      }, { h });
      ok(F.fps > 50, `the view down the lane from the mess ${name} runs smoothly`, `${f1(F.fps)} fps, tier ${F.tier}, 1600x900`);
      ok(F.own[0] < 250 && F.own[1] < 0.8e6, `the D side's own share of it is within reason`, `${F.own[0]} draw calls, ${(F.own[1] / 1e6).toFixed(2)} M triangles (four hostel models with their copies, the mess, all walkways, shadows included)`);
      note(`whole frame: ${F.calls} draw calls, ${(F.tris / 1e6).toFixed(2)} M triangles${F.calls >= 350 || F.tris >= 1.6e6 ? ' -- OVER the guide\'s budget of 350 calls / 1.6 M: this view looks along the whole campus' : ''}`);
    }
  }

  // ---------------------------------------------------------------------------------------------- shots
  if (run('shots') && asked.includes('shots')) {
    console.log('\n== pictures');
    await boot();
    await page.waitForFunction(() => window.__game.services.get('vegetation').stats().swept, null, { timeout: 40000, polling: 250 });
    // where the player stands and the eye and the point it looks at: [t along the lane, metres north of it, height]
    const S = [
      ['1_lane_from_mess_door', { t: 9.5, me: [131, 0.9], eye: [144.4, 0, 2.6], to: [90, 0, 1.2] }],
      ['2_lane_from_spine_end', { t: 9.5, me: [9, -0.9], eye: [3.2, 0, 2.1], to: [60, 0, 1.6] }],
      ['3_spine_exit_into_passage', { t: 9.5, me: [-9, 1], eye: [-15.5, -0.6, 2.7], to: [6, 0, 2.4] }],
      ['4_spine_roof_over_road', { t: 9.5, me: [-1.5, -9], eye: [-5.5, -21, 4.6], to: [1, 0, 3] }],
      ['5_covered_way_day', { t: 15.5, way: 'x_d_cw_n', at: 0.35 }],
      ['6_covered_way_rain', { t: 15.5, way: 'x_d_cw_s', at: 0.25, w: 'rain' }],
      ['7_covered_way_night', { t: 21, way: 'x_d_cw_n', at: 0.35 }],
      ['8_west_gateway_night', { t: 21, me: [-6, 0.9], eye: [-11, 0, 2.6], to: [8, 0, 2.2] }],
      ['9_lane_night', { t: 21, me: [100, 0.9], eye: [124, 0, 2.2], to: [60, 0, 1.6] }],
      ['10_link_to_mess', { t: 16.5, me: [137.6, 14], eye: [139.2, 6, 3.2], to: [135.8, 21, 2] }],
      ['11_covered_way_and_dh6', { t: 9.5, way: 'x_d_cw_s', at: 0.72 }],
      ['12_top_view', { t: 11, top: 1 }],
    ];
    for (const [name, o] of S) {
      await page.evaluate(async (o) => {
        const g = window.__game;
        const D = window.D;
        g.env.setTime(o.t);
        g.env.setWeather(o.w ?? 'clear', true);
        g.setPaused(false);
        g.ui.style.display = 'none';
        let me, eye, to;
        if (o.way) {
          const s = D.ww().segments.filter((q) => q.way === o.way);
          const a = s[0].from;
          const b = s[s.length - 1].to;
          const l = Math.hypot(b.x - a.x, b.z - a.z);
          const p = (k, y) => {
            const x = a.x + ((b.x - a.x) * k) / l;
            const z = a.z + ((b.z - a.z) * k) / l;
            return [x, (D.ww().floorAt(x, z) ?? D.ground(x, z)) + y, z];
          };
          me = p(l * o.at + 5, 0.05);
          eye = p(l * o.at, 1.9);
          to = p(l * o.at + 14, 1.5);
        } else if (o.top) {
          me = [577, 65, -170];
          eye = [594, 65 + 205, -139];
          to = [594, 65, -140];
        } else {
          const p = ([t, off, y], floor) => {
            const q = D.at(t, off);
            return [q[0], (floor ? D.ground(q[0], q[1]) : g.campus.heightAt(q[0], q[1])) + y, q[1]];
          };
          me = p([...o.me, 0.05], true);
          eye = p(o.eye);
          to = p(o.to);
        }
        const dir = Math.atan2(to[0] - eye[0], to[2] - eye[2]);
        g.bot.teleport(me[0], me[2], me[1]);
        g.player.heading = dir;
        g.follow.override = (cam) => {
          cam.position.set(...eye);
          cam.lookAt(...to);
        };
        await new Promise((r) => setTimeout(r, o.w ? 6000 : 2500));
      }, o);
      const file = path.join(ROOT, 'screenshots', `dside_${name}.png`);
      await page.screenshot({ path: file });
      note(path.relative(ROOT, file));
    }
  }
} finally {
  if (logs.length) console.log('\nconsole:\n' + [...new Set(logs)].slice(0, 20).join('\n'));
  await browser.close();
}

console.log(fails.length ? `\n${fails.length} FAILED:\n  ${fails.join('\n  ')}` : '\nall D side checks passed');
process.exit(fails.length ? 1 : 0);
