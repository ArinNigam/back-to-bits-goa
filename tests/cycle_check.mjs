// The cycle, proved in the real game. Exit code 1 when anything fails.
//
//   node tests/cycle_check.mjs                 everything (about three minutes)
//   node tests/cycle_check.mjs speed,brake     only some sections
//   node tests/cycle_check.mjs fps shots       the full-game sections
//
// Sections: mount speed brake wet lap hill wall props stairs slope edge gate people traffic care fps shots
// The physics sections run the fixed step by hand (game.stepFixed) with only the plugins they need, so they
// are repeatable; `fps` and `shots` open the whole game. One browser, one page at a time.
import { mkdirSync } from 'node:fs';
import { launch, openGame, sleep } from './lib.mjs';

const want = process.argv.slice(2).join(',').split(',').filter(Boolean);
const on = (name) => want.length === 0 || want.includes(name);
const fails = [];
const report = {};
const check = (ok, what) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) fails.push(what);
};

// ------------------------------------------------------------------------------------------ in the page
function helpers() {
  const g = window.__game;
  const cy = g.service('cycle');
  const p = g.player;
  const R = g.campus.json.roads;
  const T = (window.T = { id: -1 });
  const ang = (a, b) => {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    else if (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  T.pos = () => [p.body.position.x, p.body.position.y, p.body.position.z];
  T.finite = () => Number.isFinite(p.body.position.x + p.body.position.y + p.body.position.z + cy.ride.v + cy.ride.heading);
  /** End whatever is going on: get off, or wait for the rider to get up. */
  T.clear = () => {
    cy.drive(null);
    if (cy.phase === 'riding') cy.dismount();
    for (let n = 0; cy.phase !== 'foot' && n < 900; n++) g.stepFixed(1);
    g.env.wetness = 0;
    return cy.phase === 'foot';
  };
  /** Stand the test cycle at a spot and get on it. */
  T.start = (x, z, h) => {
    T.clear();
    p.respawnAt(x, g.campus.heightAt(x, z) + 0.4, z);
    g.stepFixed(20);
    if (T.id < 0) T.id = cy.spawn(x, z, h);
    else cy.fleet.park(cy.cycles[T.id], x, z, h);
    return cy.mount(T.id);
  };
  T.step = (n, ctl) => {
    cy.drive(ctl || {});
    let i = 0;
    for (; i < n && cy.phase === 'riding'; i++) g.stepFixed(1);
    return i;
  };
  T.heading = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
  T.road = (i, reverse) => (reverse ? R[i].pts.slice().reverse() : R[i].pts.slice());
  /** How far the capsule is sunk into the world: 0 when free (shrunk a little so that touching does not count). */
  T.stuck = () => {
    const b = p.body;
    const Capsule = b.collider.shape.constructor;
    const s = new Capsule(Math.max(0.01, b.height / 2 - b.radius), b.radius - 0.06);
    const t = b.collider.translation();
    let n = 0;
    g.physics.world.intersectionsWithShape({ x: t.x, y: t.y + 0.08, z: t.z }, { x: 0, y: 0, z: 0, w: 1 }, s, (c) => {
      const grp = c.collisionGroups() >>> 16;
      if (c.handle !== b.collider.handle && !c.isSensor() && grp & 1) n++;
      return true;
    });
    return n;
  };
  /**
   * A simple look-ahead rider for a polyline: steers at a point a few metres on, eases off and brakes for
   * corners. `tick()` sets the controls for the next step (false when the end is reached), `after()` keeps score.
   */
  T.pilot = (pts, o = {}) => {
    const look = o.look ?? 6.5;
    const half = o.half ?? 2.1;
    const pos = p.body.position;
    let seg = 0;
    let i = 0;
    const st = { steps: 0, done: false, crashed: false, maxOff: 0, offRoad: 0, offSurface: 0, vmax: 0, vmin: 99, vsum: 0, dist: 0, where: null };
    const d0 = cy.ride.distance;
    const lens = [];
    for (let k = 1; k < pts.length; k++) lens.push(Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const ahead = (s, t, d) => {
      // the point d metres further along from (segment s, fraction t)
      let left = d + t * lens[s];
      while (s < lens.length - 1 && left > lens[s]) {
        left -= lens[s];
        s++;
      }
      const k = Math.min(1, left / lens[s]);
      return [pts[s][0] + (pts[s + 1][0] - pts[s][0]) * k, pts[s][1] + (pts[s + 1][1] - pts[s][1]) * k];
    };
    return {
      st,
      tick() {
        // where on the line are we (this segment or the next two)
        let best = 1e9;
        let bs = seg;
        let bt = 0;
        for (let s = seg; s < Math.min(lens.length, seg + 3); s++) {
          const ax = pts[s][0];
          const az = pts[s][1];
          const ex = pts[s + 1][0] - ax;
          const ez = pts[s + 1][1] - az;
          const t = Math.max(0, Math.min(1, ((pos.x - ax) * ex + (pos.z - az) * ez) / (ex * ex + ez * ez || 1)));
          const d = Math.hypot(pos.x - ax - ex * t, pos.z - az - ez * t);
          if (d < best - 0.01) {
            best = d;
            bs = s;
            bt = t;
          }
        }
        seg = bs;
        if (best > st.maxOff) {
          st.maxOff = best;
          st.where = [Math.round(pos.x), Math.round(pos.z)];
        }
        if (best > half) st.offRoad++;
        if (o.surface && g.terrain.surfaceAt(pos.x, pos.z) !== o.surface) st.offSurface++;
        if (seg === lens.length - 1 && (bt > 0.985 || Math.hypot(pos.x - pts[pts.length - 1][0], pos.z - pts[pts.length - 1][1]) < 2.5)) {
          st.done = true;
          return false;
        }
        const r = cy.ride;
        const v = Math.abs(r.v);
        const tgt = ahead(seg, bt, Math.max(3.2, Math.min(look, 2.2 + v * 0.75)));
        const err = ang(r.heading, Math.atan2(tgt[0] - pos.x, tgt[1] - pos.z));
        // the bend coming up: how far the road turns over the next stretch
        const far = ahead(seg, bt, 4 + v * 1.9);
        const bend = Math.abs(ang(r.heading, Math.atan2(far[0] - pos.x, far[1] - pos.z)));
        const vcap = o.vcap ?? 99;
        const safe = Math.min(vcap, bend > 0.2 ? Math.max(2.6, 6.2 - bend * 5.5) : 99);
        cy.drive({ pedal: i < (o.push ?? 0) ? 1 : v < safe - 0.3 ? (o.pedal ?? 1) : 0, sprint: !!o.sprint, steer: Math.max(-1, Math.min(1, -err * 2.4)), back: v > safe + 0.5 ? Math.min(1, (v - safe) * 0.6) : 0, hard: false });
        return true;
      },
      after() {
        st.steps++;
        if (cy.phase !== 'riding') {
          st.crashed = true;
          st.where = [Math.round(pos.x), Math.round(pos.z)];
          return false;
        }
        const sp = cy.ride.speed;
        if (sp > st.vmax) st.vmax = sp;
        if (i > 90 && sp < st.vmin) st.vmin = sp;
        st.vsum += sp;
        if (o.each) o.each(i, st);
        i++;
        st.dist = cy.ride.distance - d0;
        st.avg = st.vsum / Math.max(1, st.steps);
        st.secs = st.steps / 60;
        return true;
      },
    };
  };
  /** Ride a polyline to its end with the fixed step run by hand. */
  T.follow = (pts, o = {}) => {
    const P = T.pilot(pts, o);
    const max = o.maxSteps ?? 60 * 400;
    for (let n = 0; n < max; n++) {
      if (!P.tick()) break;
      g.stepFixed(1);
      if (!P.after()) break;
    }
    P.st.dist = P.st.dist || 0;
    P.st.avg = P.st.vsum / Math.max(1, P.st.steps);
    P.st.secs = P.st.steps / 60;
    return P.st;
  };
  /** Straight clear runs at something upright and built (walls, tree trunks), found from the main roads. */
  T.targets = (most = 40) => {
    const targets = [];
    const seen = new Set();
    const clearRun = (x, z, dx, dz, len) => {
      // flat enough to ride, nothing lower in the way
      let prev = g.physics.groundBelow(x, g.campus.heightAt(x, z) + 1.5, z, 4);
      if (prev === null) return false;
      for (let d = 0.5; d < len - 1; d += 0.5) {
        const y = g.physics.groundBelow(x + dx * d, prev + 1.2, z + dz * d, 3);
        if (y === null || Math.abs(y - prev) > 0.09) return false;
        prev = y;
      }
      return true;
    };
    const pts = T.road(189).concat(T.road(180));
    for (let i = 1; i < pts.length && targets.length < most; i++) {
      for (let t = 0.1; t < 1; t += 0.2) {
        const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
        const z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
        const y = g.campus.heightAt(x, z);
        for (let a = 0; a < 24; a++) {
          const dx = Math.sin((a / 24) * Math.PI * 2);
          const dz = Math.cos((a / 24) * Math.PI * 2);
          const hit = g.physics.raycast(x, y + 0.9, z, dx, 0, dz, 42);
          if (!hit || Math.abs(hit.ny) > 0.25 || hit.toi < 20 || seen.has(hit.collider.handle)) continue;
          const owner = hit.collider.parent();
          if (!((hit.collider.collisionGroups() >>> 16) & 1) || (owner && !owner.isFixed())) continue; // only what is built
          const low = g.physics.raycast(x, y + 0.35, z, dx, 0, dz, 42);
          if (!low || Math.abs(low.toi - hit.toi) > 0.4) continue;
          if (-(dx * hit.nx + dz * hit.nz) < 0.8) continue; // square on
          if (!clearRun(x, z, dx, dz, hit.toi)) continue;
          // nothing else beside the line that the handlebar would catch first
          let alone = true;
          for (const side of [-0.5, 0.5]) {
            const o = g.physics.raycast(x + dz * side, y + 0.9, z - dx * side, dx, 0, dz, hit.toi - 0.6);
            const o2 = g.physics.raycast(x + dz * side, y + 0.35, z - dx * side, dx, 0, dz, hit.toi - 0.6);
            if (o || o2) alone = false;
          }
          if (!alone) continue;
          const sh = hit.collider.shape;
          const tree = sh.radius !== undefined && sh.radius < 0.45;
          if (sh.radius !== undefined && !tree) continue;
          seen.add(hit.collider.handle);
          targets.push({ x, z, h: Math.atan2(dx, dz), run: hit.toi, tree, wx: x + dx * hit.toi, wz: z + dz * hit.toi });
        }
      }
    }
    return targets;
  };
  return true;
}

// ------------------------------------------------------------------------------------------ sections
const PHYS = ['mount', 'speed', 'brake', 'wet', 'lap', 'hill', 'wall', 'props', 'stairs', 'slope'];
const TOWN = ['edge', 'gate', 'people', 'traffic', 'care'];
const kmh = (v) => +(v * 3.6).toFixed(1);
const r1 = (v) => +v.toFixed(1);
const r2 = (v) => +v.toFixed(2);

const { browser, page, logs } = await launch({ width: 1600, height: 900 });
const ev = (fn, arg) => page.evaluate(fn, arg);
const show = (o) => JSON.stringify(o, (k, v) => (typeof v === 'number' ? r2(v) : v));
const t0 = Date.now();
try {
  if (PHYS.some(on)) {
    await openGame(page, { only: 'cycle,nav,props,vegetation', heroes: 'library,sac,mess_a', q: 'low', freeze: '1', t: '10', at: '-99,110' });
    await page.evaluate(() => window.__game.setPaused(true));
    await page.evaluate(helpers);

    if (on('mount')) {
      console.log('mount');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const p = g.player;
        const out = {};
        const seen = [];
        const off = cy.onMount((id) => seen.push(id));
        out.fleet = cy.cycles.length;
        out.triangles = cy.triangles;
        out.parked = cy.cycles.every((c) => c.state === 'parked');
        // every parked cycle stands on the ground, inside the campus
        out.grounded = cy.cycles.map((c) => +(c.pos.y - g.physics.groundBelow(c.pos.x, c.pos.y + 0.5, c.pos.z, 4)).toFixed(3));
        out.insideCampus = cy.cycles.every((c) => g.boundary.contains(c.pos.x, c.pos.z));
        out.on = T.start(-99.2, 109.1, 2.39);
        out.mode = p.mode;
        out.riding = cy.riding;
        T.step(60, {});
        out.heldStill = Math.abs(cy.speed) < 0.01;
        T.step(240, { pedal: 1 });
        out.kmhAfter4s = cy.kmh;
        out.distance = cy.distance;
        T.step(200, { hard: true });
        out.off = cy.park();
        out.modeAfter = p.mode;
        out.external = p.externalControl;
        out.state = cy.cycles[T.id].state;
        out.apart = Math.hypot(p.body.position.x - cy.cycles[T.id].pos.x, p.body.position.z - cy.cycles[T.id].pos.z);
        out.seen = seen;
        off();
        // walking again works exactly as before
        const a = T.pos();
        for (let i = 0; i < 120; i++) {
          p.wish.set(1, 0, 0);
          g.stepFixed(1);
        }
        const b = T.pos();
        p.wish.set(0, 0, 0);
        out.walked = Math.hypot(b[0] - a[0], b[2] - a[2]);
        return out;
      });
      report.mount = r;
      console.log('  ', JSON.stringify(r));
      check(r.fleet >= 6 && r.parked && r.insideCampus, `${r.fleet} cycles parked inside the campus`);
      check(r.grounded.every((d) => Math.abs(d) < 0.12), `parked cycles stand on the ground (${r.grounded.join(', ')})`);
      check(r.triangles < 6000, `one cycle is ${r.triangles} triangles (< 6000)`);
      check(r.on && r.mode === 'cycle' && r.riding && r.heldStill, 'gets on, and stands still until pedalled');
      check(r.kmhAfter4s > 12, `4 s of pedalling from rest: ${r1(r.kmhAfter4s)} km/h`);
      check(r.off && r.modeAfter === 'foot' && !r.external && r.state === 'parked' && r.apart > 0.4 && r.apart < 1.6, `gets off beside it (${r2(r.apart)} m), cycle on its stand`);
      check(r.seen.length === 2 && r.seen[1] === null, 'onMount told of getting on and off');
      check(r.walked > 3, `walks as before afterwards (${r1(r.walked)} m in 2 s)`);
    }

    if (on('speed')) {
      console.log('speed');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const out = {};
        // the main road from the gate down to the hostels, and back up again
        const down = T.road(179).concat(T.road(189).slice(1));
        const run = (pts, o) => {
          T.start(pts[0][0], pts[0][1], T.heading(pts[0], pts[1]));
          const marks = [];
          const s = T.follow(pts, { ...o, each: (i) => i % 300 === 299 && marks.push(+(cy.ride.speed * 3.6).toFixed(1)) });
          return { done: s.done, crashed: s.crashed, secs: s.secs, dist: s.dist, avg: s.avg * 3.6, max: s.vmax * 3.6, maxOff: s.maxOff, every5s: marks, where: s.where };
        };
        out.down = run(down, { pedal: 1 });
        out.downSprint = run(down, { pedal: 1, sprint: true });
        // one push to get rolling, then not a single pedal stroke
        out.downCoast = run(down, { pedal: 0, push: 150 });
        out.up = run(down.slice().reverse(), { pedal: 1 });
        out.upSprint = run(down.slice().reverse(), { pedal: 1, sprint: true });
        // flat out on the flattest stretch: time to speed
        const a = [-111.5, 122.2];
        const b = [-50, 56.8];
        T.start(a[0], a[1], T.heading(a, b));
        const acc = [];
        for (let s = 1; s <= 12; s++) {
          T.follow([a, b], { pedal: 1, maxSteps: 60 });
          acc.push(+(cy.ride.speed * 3.6).toFixed(1));
        }
        out.accel = acc;
        T.clear();
        return out;
      });
      report.speed = r;
      for (const k of ['down', 'downSprint', 'downCoast', 'up', 'upSprint']) console.log(`   ${k}: ${JSON.stringify({ ...r[k], secs: r1(r[k].secs), dist: Math.round(r[k].dist), avg: r1(r[k].avg), max: r1(r[k].max), maxOff: r2(r[k].maxOff) })}`);
      console.log('   speed each second from rest (km/h):', r.accel.join(' '));
      check(r.down.done && !r.down.crashed, `gate to hostels: ${Math.round(r.down.dist)} m in ${r1(r.down.secs)} s, average ${r1(r.down.avg)} km/h, top ${r1(r.down.max)} km/h`);
      check(r.down.avg > 17 && r.down.max < 27, 'cruises at about 20 km/h');
      check(r.downSprint.max > 26 && r.downSprint.max < 36, `standing on the pedals downhill: top ${r1(r.downSprint.max)} km/h (about 30)`);
      check(r.downCoast.done, `coasting all the way down without a pedal stroke: ${r.downCoast.done ? r1(r.downCoast.secs) + ' s, top ' + r1(r.downCoast.max) + ' km/h' : 'did not arrive'}`);
      check(r.up.done && r.up.avg < r.down.avg - 1, `back up to the gate: average ${r1(r.up.avg)} km/h (slower than down: ${r1(r.down.avg)})`);
    }

    if (on('brake') || on('wet')) {
      console.log('brake');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const a = [-111.5, 122.2];
        const b = [-50, 56.8];
        const stop = (wet, ctl, v0) => {
          T.start(a[0], a[1], T.heading(a, b));
          g.env.wetness = wet;
          // up to speed
          for (let i = 0; i < 1500 && cy.ride.v < v0; i++) T.follow([a, b], { pedal: 1, sprint: true, maxSteps: 1 });
          const from = cy.ride.speed;
          const d0 = cy.ride.distance;
          let k = 0;
          while (cy.phase === 'riding' && cy.ride.v > 0.05 && k++ < 1800) T.step(1, ctl);
          return { from: from * 3.6, metres: cy.ride.distance - d0, secs: k / 60, g: (from * from) / (2 * (cy.ride.distance - d0)) / 9.81, phase: cy.phase, mu: cy.ride.mu };
        };
        const out = {};
        out.dryHard = stop(0, { hard: true }, 5.5);
        out.wetHard = stop(1, { hard: true }, 5.5);
        out.dryGentle = stop(0, { back: 1 }, 5.5);
        out.wetGentle = stop(1, { back: 1 }, 5.5);
        out.dryFast = stop(0, { hard: true }, 7.4);
        out.wetFast = stop(1, { hard: true }, 7.4);
        // braking hard in a wet corner: the back wheel steps out
        const corner = (wet) => {
          T.start(a[0], a[1], T.heading(a, b));
          g.env.wetness = wet;
          for (let i = 0; i < 1500 && cy.ride.v < 6.2; i++) T.follow([a, b], { pedal: 1, sprint: true, maxSteps: 1 });
          T.step(24, { pedal: 1, steer: 1 });
          let slide = 0;
          let skid = 0;
          let n = 0;
          for (; n < 400 && cy.phase === 'riding' && Math.abs(cy.ride.v) > 0.1; n++) {
            T.step(1, { hard: true, steer: 1 });
            slide = Math.max(slide, Math.abs(cy.ride.slide));
            skid = Math.max(skid, cy.ride.skidding);
          }
          return { slideDeg: (slide * 180) / Math.PI, skid, phase: cy.phase, crashes: cy.crashes };
        };
        out.cornerDry = corner(0);
        T.clear();
        out.cornerWet = corner(1);
        T.clear();
        return out;
      });
      report.brake = r;
      for (const k of Object.keys(r)) console.log(`   ${k}: ${JSON.stringify(r[k], (key, v) => (typeof v === 'number' ? r2(v) : v))}`);
      check(r.dryHard.metres > 2 && r.dryHard.metres < 6, `dry, both levers from ${r1(r.dryHard.from)} km/h: stops in ${r2(r.dryHard.metres)} m`);
      check(r.wetHard.metres > r.dryHard.metres * 1.4, `wet: ${r2(r.wetHard.metres)} m (dry ${r2(r.dryHard.metres)} m)`);
      check(r.dryGentle.metres > r.dryHard.metres, `the ordinary brake is gentler: ${r2(r.dryGentle.metres)} m dry, ${r2(r.wetGentle.metres)} m wet`);
      check(r.cornerWet.slideDeg > 8 && r.cornerWet.slideDeg > r.cornerDry.slideDeg + 4, `braking hard in a wet corner the back steps out ${r1(r.cornerWet.slideDeg)} degrees (dry: ${r1(r.cornerDry.slideDeg)})`);
    }
    if (on('lap')) {
      console.log('lap');
      const r = await ev(() => {
        const g = window.__game;
        const T = window.T;
        const R = g.campus.json.roads;
        // the loop round the hostels: down the main road, round the bend by the institute, and back up
        const loop = T.road(189).concat([R[283].pts[5]], T.road(284).slice(1), [R[283].pts[2]], T.road(180).slice(1), [T.road(189)[0]]);
        T.start(loop[0][0], loop[0][1], T.heading(loop[0], loop[1]));
        const s = T.follow(loop, { pedal: 1, surface: 'asphalt', half: 2.1 });
        T.clear();
        return { ...s, points: loop.length };
      });
      report.lap = r;
      console.log('  ', show(r));
      check(r.done && !r.crashed, `a lap of the hostel loop: ${Math.round(r.dist)} m in ${r1(r.secs)} s, average ${kmh(r.avg)} km/h`);
      check(r.offSurface === 0, `never off the tarmac (${r.offSurface} of ${r.steps} steps off it)`);
      check(r.maxOff < 2.1, `furthest from the middle of the road: ${r2(r.maxOff)} m (the road is 4.2 m wide)`);
    }

    if (on('hill')) {
      console.log('hill');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const up = T.road(203);
        const down = up.slice().reverse();
        const run = (pts, o) => {
          T.start(pts[0][0], pts[0][1], T.heading(pts[0], pts[1]));
          const y0 = T.pos()[1];
          const marks = [];
          let steep = 0;
          const s = T.follow(pts, {
            ...o,
            each: (i) => {
              steep = Math.max(steep, Math.abs(cy.ride.slope));
              if (i % 120 === 119) marks.push(+(cy.ride.speed * 3.6).toFixed(1));
            },
          });
          return { done: s.done, crashed: s.crashed, secs: s.secs, dist: s.dist, climb: T.pos()[1] - y0, steepest: Math.tan(steep) * 100, avg: s.avg * 3.6, max: s.vmax * 3.6, min: s.vmin * 3.6, every2s: marks };
        };
        const out = {};
        out.coastDown = run(down, { pedal: 0, push: 90 });
        out.pedalDown = run(down, { pedal: 1 });
        out.up = run(up, { pedal: 1 });
        out.upStanding = run(up, { pedal: 1, sprint: true });
        T.clear();
        return out;
      });
      report.hill = r;
      for (const k of Object.keys(r)) console.log(`   ${k}: ${show(r[k])}`);
      check(r.coastDown.done && r.pedalDown.done && !r.coastDown.crashed, `down the steepest road (${r1(r.pedalDown.steepest)} % at its worst, ${r1(-r.coastDown.climb)} m drop): coasting tops ${r1(r.coastDown.max)} km/h, pedalling ${r1(r.pedalDown.max)} km/h`);
      check(r.up.done && r.upStanding.done, `and back up: ${r1(r.up.secs)} s seated (down to ${r1(Math.min(...r.up.every2s))} km/h on the steep part), ${r1(r.upStanding.secs)} s standing on the pedals`);
      check(r.up.avg < r.pedalDown.avg * 0.8, `up is work: average ${r1(r.up.avg)} km/h against ${r1(r.pedalDown.avg)} km/h down`);
    }

    if (on('wall')) {
      console.log('wall');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const p = g.player;
        const crashes = [];
        const off = cy.onCrash((c) => crashes.push(c));
        // straight clear runs at something upright: the walls of buildings, and tree trunks
        const targets = T.targets();
        const walls = targets.filter((t) => !t.tree).slice(0, 4);
        const trees = targets.filter((t) => t.tree).slice(0, 3);
        const out = { found: { walls: targets.filter((t) => !t.tree).length, trees: targets.filter((t) => t.tree).length }, runs: [] };
        for (const t of walls.concat(trees)) {
          const n0 = crashes.length;
          if (!T.start(t.x, t.z, t.h)) {
            out.runs.push({ ...t, started: false });
            continue;
          }
          let vmax = 0;
          for (let i = 0; i < 60 * 14 && cy.phase === 'riding'; i++) {
            // hold the line (grass shakes the bar about)
            const q = p.body.position;
            let e = Math.atan2(t.wx - q.x, t.wz - q.z) - cy.ride.heading;
            while (e > Math.PI) e -= Math.PI * 2;
            while (e < -Math.PI) e += Math.PI * 2;
            T.step(1, { pedal: 1, sprint: true, steer: Math.max(-1, Math.min(1, -e * 3)) });
            vmax = Math.max(vmax, cy.ride.speed);
          }
          const crashed = cy.phase === 'crash';
          let finite = T.finite();
          let n = 0;
          let low = 0;
          for (; cy.phase !== 'foot' && n < 600; n++) {
            g.stepFixed(1);
            finite = finite && Number.isFinite(p.body.position.x + p.body.position.y + p.body.position.z);
            low = Math.min(low, p.body.position.y - g.campus.heightAt(p.body.position.x, p.body.position.z));
          }
          const c = cy.cycles[T.id];
          g.stepFixed(360);
          const bt = c.body ? c.body.translation() : c.pos;
          const lv = c.body ? c.body.linvel() : { x: 0, y: 0, z: 0 };
          const run = {
            dbg: crashed ? undefined : { v: cy.ride.v, at: T.pos().map((v) => +v.toFixed(2)), edge: cy.ride.atEdge, target: [t.wx, t.wz].map((v) => +v.toFixed(2)), from: [t.x, t.z].map((v) => +v.toFixed(2)) },
            tree: t.tree,
            run: t.run,
            kmh: vmax * 3.6,
            crashed,
            kind: crashes[n0]?.kind,
            upAfter: n / 60,
            finite: finite && Number.isFinite(bt.x + bt.y + bt.z),
            stuck: T.stuck(),
            riderLow: low,
            riderFromWall: Math.hypot(p.body.position.x - t.wx, p.body.position.z - t.wz),
            cycleState: c.state,
            cycleAbove: bt.y - g.campus.heightAt(bt.x, bt.z),
            cycleFromWall: Math.hypot(bt.x - t.wx, bt.z - t.wz),
            cycleStill: Math.hypot(lv.x, lv.y, lv.z) < 0.6,
            inside: g.boundary.contains(p.body.position.x, p.body.position.z) && g.boundary.contains(bt.x, bt.z),
          };
          // walk away, then pick the cycle up again and ride off
          const a = T.pos();
          for (let i = 0; i < 90; i++) {
            p.wish.set(-Math.sin(t.h), 0, -Math.cos(t.h));
            g.stepFixed(1);
          }
          p.wish.set(0, 0, 0);
          const b = T.pos();
          run.walked = Math.hypot(b[0] - a[0], b[2] - a[2]);
          run.again = cy.mount(T.id);
          if (run.again) {
            cy.ride.heading = cy.ride.course = t.h + Math.PI;
            T.step(180, { pedal: 1 });
            run.againKmh = cy.kmh;
            run.stuckAgain = T.stuck();
          }
          out.runs.push(run);
        }
        off();
        T.clear();
        out.crashes = crashes.length;
        return out;
      });
      report.wall = r;
      console.log('   found', JSON.stringify(r.found));
      for (const x of r.runs) console.log('   ' + show(x));
      const runs = r.runs;
      check(runs.filter((x) => !x.tree).length >= 3, `${runs.filter((x) => !x.tree).length} walls and ${runs.filter((x) => x.tree).length} tree trunks ridden into at full speed`);
      check(runs.every((x) => x.crashed && x.kmh > 18), `every one a crash, at ${runs.map((x) => r1(x.kmh)).join(', ')} km/h`);
      check(runs.every((x) => x.finite), 'no number went bad (rider and cycle)');
      check(runs.every((x) => x.stuck === 0 && x.riderLow > -0.25 && x.inside), 'the rider ends up outside the wall, above the ground, inside the campus');
      check(runs.every((x) => x.cycleState === 'loose' && x.cycleAbove > -0.3 && x.cycleAbove < 1.5 && x.cycleStill), `the cycle lies on the ground and comes to rest (${runs.map((x) => r2(x.cycleAbove)).join(', ')} m above it, ${runs.map((x) => r1(x.cycleFromWall)).join(', ')} m from the wall)`);
      check(runs.every((x) => x.upAfter < 6 && x.walked > 1.5), `up again after ${runs.map((x) => r1(x.upAfter)).join(', ')} s and walking`);
      check(runs.every((x) => x.again && x.againKmh > 8 && x.stuckAgain === 0), 'the fallen cycle can be picked up and ridden away');
    }

    if (on('props')) {
      console.log('props');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const props = g.service('props');
        const a = [-111.5, 122.2];
        const b = [-50, 56.8];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ux = (b[0] - a[0]) / len;
        const uz = (b[1] - a[1]) / len;
        const hs = {};
        for (const it of props.items) if (it.spec) hs[it.kind] = it.spec.h;
        const kinds = ['chair', 'bucket', 'dustbin', 'football'].filter((k) => hs[k] !== undefined);
        g.player.respawnAt(a[0], g.campus.heightAt(a[0], a[1]) + 0.3, a[1]);
        const before = props.items.length;
        const mine = [];
        for (let i = 0; i < 20; i++) {
          const d = 24 + i * 3;
          const side = (i % 3) * 0.22 - 0.22;
          const x = a[0] + ux * d - uz * side;
          const z = a[1] + uz * d + ux * side;
          const k = kinds[i % kinds.length];
          props.spawn(k, x, g.campus.heightAt(x, z) + hs[k] + 0.03, z, i * 0.7, 'cycle_check');
        }
        for (let i = before; i < props.items.length; i++) mine.push(props.items[i]);
        g.stepFixed(90);
        const where = (it) => it.pos;
        const start = mine.map((it) => ({ x: it.pos.x, y: it.pos.y, z: it.pos.z }));
        T.start(a[0], a[1], T.heading(a, b));
        const s = T.follow([a, b], { pedal: 1, sprint: true });
        const through = { done: s.done, crashed: s.crashed, kmhMax: s.vmax * 3.6, kmhMin: s.vmin * 3.6, kmhAvg: s.avg * 3.6, phase: cy.phase, finite: T.finite(), stuck: T.stuck() };
        if (cy.phase === 'riding') T.step(120, { hard: true });
        g.stepFixed(240);
        let moved = 0;
        let far = 0;
        let bad = 0;
        mine.forEach((it, i) => {
          const t = where(it);
          if (!Number.isFinite(t.x + t.y + t.z) || t.y < g.campus.heightAt(t.x, t.z) - 0.5 || !g.boundary.contains(t.x, t.z)) bad++;
          const d = Math.hypot(t.x - start[i].x, t.z - start[i].z);
          if (d > 0.3) moved++;
          far = Math.max(far, d);
        });
        T.clear();
        return { kinds, spawned: mine.length, ...through, moved, furthest: far, bad };
      });
      report.props = r;
      console.log('  ', show(r));
      check(r.spawned === 20 && r.done && !r.crashed, `through ${r.spawned} chairs, buckets, bins and footballs at ${r1(r.kmhAvg)} km/h average (slowest ${r1(r.kmhMin)})`);
      check(r.moved >= 14, `${r.moved} of them sent flying, the furthest ${r1(r.furthest)} m`);
      check(r.bad === 0 && r.finite && r.stuck === 0, 'nothing lost, sunk or broken');
    }

    if (on('stairs')) {
      console.log('stairs');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        // the four steps up to the library door
        const m = [250.3, -56.6];
        const a = (56 * Math.PI) / 180;
        const ux = Math.sin(a);
        const uz = Math.cos(a);
        const at = (d) => [m[0] + ux * d, m[1] + uz * d];
        const gy = (d) => g.physics.groundBelow(at(d)[0], g.campus.heightAt(m[0], m[1]) + 3, at(d)[1], 6);
        const out = { foot: gy(-3), top: gy(4.4), profile: [-6.5, -3, -2, -1, -0.5, 0, 0.5, 1, 1.5, 2, 3, 4.4].map((d) => d + ':' + (gy(d) - gy(-3)).toFixed(2)).join(' ') };
        const up = (ctl, secs, cap) => {
          const s = at(cap ? -6.5 : -11);
          T.start(s[0], s[1], a);
          const y0 = T.pos()[1];
          let vmax = 0;
          let jolt = 0;
          let ymax = -1e9;
          let far = -1e9;
          for (let i = 0; i < secs * 60 && cy.phase === 'riding'; i++) {
            T.step(1, cap && cy.ride.v > cap ? { ...ctl, pedal: 0 } : ctl);
            ymax = Math.max(ymax, T.pos()[1]);
            far = Math.max(far, (T.pos()[0] - m[0]) * ux + (T.pos()[2] - m[1]) * uz);
            vmax = Math.max(vmax, cy.ride.speed);
            jolt = Math.max(jolt, cy.ride.jolt);
          }
          const phase = cy.phase;
          for (let n = 0; cy.phase !== 'foot' && cy.phase !== 'riding' && n < 600; n++) g.stepFixed(1);
          return { phase, kmh: vmax * 3.6, rose: T.pos()[1] - y0, upTo: ymax - out.foot, far, jolt, stuck: T.stuck(), finite: T.finite() };
        };
        out.upSlow = up({ pedal: 1 }, 7, 2.6);
        out.upFast = up({ pedal: 1, sprint: true }, 7, 0);
        T.clear();
        // and down them
        const s = at(4.4);
        const ok = T.start(s[0], s[1], a + Math.PI);
        const y0 = T.pos()[1];
        let jolt = 0;
        let vmin = 99;
        let air = 0;
        let i = 0;
        for (; i < 60 * 6 && cy.phase === 'riding'; i++) {
          T.step(1, cy.ride.v > 3.2 ? {} : { pedal: 1 });
          jolt = Math.max(jolt, cy.ride.jolt);
          if (i > 60) vmin = Math.min(vmin, cy.ride.v);
          if (!cy.ride.grounded) air++;
        }
        out.down = { started: ok, phase: cy.phase, fell: y0 - T.pos()[1], jolt, slowest: vmin * 3.6, airSteps: air, stuck: T.stuck(), finite: T.finite(), secs: i / 60 };
        T.clear();
        return out;
      });
      report.stairs = r;
      for (const k of Object.keys(r)) console.log(`   ${k}: ${show(r[k])}`);
      const rise = r.top - r.foot;
      check(rise > 0.4, `the library steps rise ${r2(rise)} m`);
      check(r.upSlow.phase === 'riding' && r.upSlow.upTo < 0.2 && r.upSlow.stuck === 0, `ridden at gently (${r1(r.upSlow.kmh)} km/h): the front wheel stops against the first step, the rider never more than ${r2(r.upSlow.upTo)} m above the foot of them`);
      check(r.upFast.upTo < 0.2 && r.upFast.finite && r.upFast.stuck === 0, `ridden at flat out (${r1(r.upFast.kmh)} km/h, all the run-up allows): ${r.upFast.phase === 'riding' ? 'stopped by them just the same' : 'over the bars'}, never more than ${r2(r.upFast.upTo)} m up`);
      check(r.down.started && r.down.phase === 'riding' && r.down.fell > rise - 0.15 && r.down.jolt > 0.3 && r.down.stuck === 0, `down them: bumps all the way (${r2(r.down.fell)} m lower, still riding)`);
    }

    if (on('slope')) {
      console.log('slope');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const p = g.player;
        const road = T.road(203);
        const out = [];
        for (const [name, pts] of [['facing up', road], ['facing down', road.slice().reverse()]]) {
          // stop in the steep part and get off
          const a = pts[0];
          const b = pts[1];
          const k = name === 'facing up' ? 0.45 : 0.55;
          const fake = name === 'facing up' ? [a, b] : [pts[pts.length - 2], pts[pts.length - 1]];
          const s = [fake[0][0] + (fake[1][0] - fake[0][0]) * (name === 'facing up' ? 0.05 : 0.25), fake[0][1] + (fake[1][1] - fake[0][1]) * (name === 'facing up' ? 0.05 : 0.25)];
          void k;
          T.start(s[0], s[1], T.heading(fake[0], fake[1]));
          T.step(180, { pedal: 1, sprint: true });
          T.step(240, { hard: true });
          const slope = cy.ride.slope;
          // stopped, feet down, nothing held: it must not roll
          const y0 = T.pos();
          T.step(180, {});
          const y1 = T.pos();
          const rolled = Math.hypot(y1[0] - y0[0], y1[2] - y0[2]);
          const off = cy.park();
          const c = cy.cycles[T.id];
          const at0 = [c.pos.x, c.pos.y, c.pos.z];
          const me0 = T.pos();
          g.stepFixed(300);
          const me1 = T.pos();
          out.push({
            name,
            grade: Math.tan(slope) * 100,
            rolled,
            off,
            mode: p.mode,
            cycle: c.state,
            cycleMoved: Math.hypot(c.pos.x - at0[0], c.pos.y - at0[1], c.pos.z - at0[2]),
            cycleOnGround: 0.6 - (g.physics.raycast(c.pos.x, c.pos.y + 0.6, c.pos.z, 0, -1, 0, 3, undefined, c.box ?? undefined)?.toi ?? 99),
            riderSlid: Math.hypot(me1[0] - me0[0], me1[2] - me0[2]),
            apart: Math.hypot(me1[0] - c.pos.x, me1[2] - c.pos.z),
            stuck: T.stuck(),
            grounded: p.body.grounded,
          });
        }
        T.clear();
        return out;
      });
      report.slope = r;
      for (const x of r) console.log('   ' + show(x));
      check(r.every((x) => Math.abs(x.grade) > 4), `stopped on the hill (${r.map((x) => r1(x.grade) + ' %').join(', ')})`);
      check(r.every((x) => x.rolled < 0.05), 'with a foot down it does not roll away');
      check(r.every((x) => x.off && x.mode === 'foot' && x.cycle === 'parked' && x.cycleMoved < 0.01 && x.cycleOnGround < 0.12 && x.cycleOnGround > -0.05), 'getting off leaves it standing where it stopped');
      check(r.every((x) => x.riderSlid < 0.15 && x.apart > 0.4 && x.stuck === 0 && x.grounded), 'the rider stands beside it and does not slide');
    }
  }

  if (TOWN.some(on)) {
    await openGame(page, { only: 'cycle,nav,props,npc,traffic', heroes: 'main_gate', q: 'low', freeze: '1', t: '10', at: '-240,380' });
    await page.evaluate(() => window.__game.setPaused(true));
    await page.evaluate(helpers);

    if (on('edge')) {
      console.log('edge');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const p = g.player;
        const b = g.boundary;
        const ring = b.outer;
        const crashes = [];
        const off = cy.onCrash((c) => crashes.push(c));
        // twenty places round the campus edge, each ridden at flat out from inside, at a different angle
        const spots = [];
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i];
          const c = ring[(i + 1) % ring.length];
          const ex = c[0] - a[0];
          const ez = c[1] - a[1];
          const len = Math.hypot(ex, ez);
          if (len < 10) continue;
          for (const sign of [1, -1]) {
            const nx = (-ez / len) * sign;
            const nz = (ex / len) * sign;
            const mx = (a[0] + c[0]) / 2;
            const mz = (a[1] + c[1]) / 2;
            if (!b.contains(mx - nx * 6, mz - nz * 6) || b.contains(mx + nx * 2, mz + nz * 2)) continue;
            spots.push({ mx, mz, nx, nz, i });
          }
        }
        const pick = [];
        for (let k = 0; k < 20; k++) pick.push(spots[Math.floor(((k + 0.5) / 20) * spots.length)]);
        const out = { spots: spots.length, runs: [], escaped: 0, bad: 0, reached: 0, crashes: 0 };
        pick.forEach((s, k) => {
          const turn = ((k % 5) - 2) * 0.42; // -48 .. +48 degrees off square
          const dx = s.nx * Math.cos(turn) - s.nz * Math.sin(turn);
          const dz = s.nz * Math.cos(turn) + s.nx * Math.sin(turn);
          // back off along that line as far as the way is open (up to 30 m)
          let back = 6;
          while (back < 30 && b.contains(s.mx - dx * (back + 3), s.mz - dz * (back + 3)) && b.distance(s.mx - dx * (back + 3), s.mz - dz * (back + 3)) > 2) back += 3;
          const x = s.mx - dx * back;
          const z = s.mz - dz * back;
          const ok = T.start(x, z, Math.atan2(dx, dz));
          let minD = 1e9;
          let vmax = 0;
          let esc = false;
          let fine = true;
          const c0 = crashes.length;
          for (let i = 0; i < 60 * 12; i++) {
            if (cy.phase === 'riding') {
              // straight at it, then scrape along it both ways
              const steer = i < 420 ? 0 : i < 570 ? 1 : -1;
              cy.drive({ pedal: 1, sprint: true, steer });
            } else if (cy.phase === 'foot') {
              p.wish.set(dx, 0, dz);
              p.running = true;
            }
            g.stepFixed(1);
            const q = p.body.position;
            if (!Number.isFinite(q.x + q.y + q.z)) fine = false;
            const inside = b.contains(q.x, q.z);
            if (!inside) esc = true;
            const d = inside ? b.distance(q.x, q.z) : -b.distance(q.x, q.z);
            if (d < minD) minD = d;
            if (cy.phase === 'riding') vmax = Math.max(vmax, cy.ride.speed);
          }
          p.wish.set(0, 0, 0);
          p.running = false;
          const c = cy.cycles[T.id];
          const cp = c.state === 'loose' && c.body ? c.body.translation() : c.pos;
          const cycleIn = b.contains(cp.x, cp.z) && Number.isFinite(cp.x + cp.y + cp.z);
          if (esc || !cycleIn) out.escaped++;
          if (!fine) out.bad++;
          if (minD < 2.5) out.reached++;
          if (crashes.length > c0) out.crashes++;
          out.runs.push([k, ok ? 1 : 0, Math.round(back), +(vmax * 3.6).toFixed(0), +minD.toFixed(2), cy.phase, crashes[c0]?.kind ?? '-', cycleIn ? 'in' : 'OUT']);
          T.clear();
        });
        off();
        return out;
      });
      report.edge = r;
      for (const x of r.runs) console.log('   ' + x.join('  '));
      console.log(`   reached the edge ${r.reached}/20, crashes on the way ${r.crashes}`);
      check(r.escaped === 0, `the campus edge from twenty directions at full speed: ${r.escaped} escapes (rider or cycle)`);
      check(r.bad === 0, 'no number went bad');
      check(r.reached >= 12, `${r.reached} of the twenty rides got to the edge itself (the rest met a wall or a tree first)`);
    }

    if (on('gate')) {
      console.log('gate');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const p = g.player;
        const b = g.boundary;
        const crashes = [];
        const off = cy.onCrash((c) => crashes.push(c));
        const out = { runs: [], escaped: 0, bad: 0, crashes: 0, closest: 1e9, started: 0 };
        // where the gate road leaves the campus: straight on from the gate until the ground is no longer ours
        let zc = 404;
        while (b.contains(-243, zc + 0.5) && zc < 520) zc += 0.5;
        out.line = zc;
        // ten rides at the gate itself (its two lanes with their barriers, the cabin between, the walls beside),
        // ten at the line beyond it where the campus ends
        const aims = [[-248.7, 409], [-237.3, 409], [-243, 409], [-253, 409], [-232, 409]];
        const beyond = [[-243, zc + 3], [-239, zc + 3], [-247, zc + 3], [-235, zc + 3], [-251, zc + 3]];
        for (let k = 0; k < 20; k++) {
          const far = k >= 10;
          const aim = (far ? beyond : aims)[k % 5];
          const ang = (((k % 10) / 9) * 2 - 1) * (far ? 0.7 : 1.05);
          const z0 = far ? Math.min(zc - 4, 412 + 0.6 * (zc - 412)) : 399;
          // start as far back as there is campus to start from
          let dist = far ? 22 : 26 + (k % 3) * 5;
          let x = 0;
          let z = 0;
          for (; dist > 5; dist -= 2) {
            x = aim[0] + Math.sin(ang) * dist;
            z = z0 - Math.cos(ang) * dist;
            if (b.contains(x, z) && b.distance(x, z) > 2.5) break;
          }
          const h = Math.atan2(aim[0] - x, aim[1] - z);
          const ok = T.start(x, z, h);
          let esc = false;
          let fine = true;
          let vmax = 0;
          let minD = 1e9;
          let south = -1e9;
          const c0 = crashes.length;
          for (let i = 0; i < 60 * 12; i++) {
            if (cy.phase === 'riding') {
              const q = p.body.position;
              const want = Math.atan2(aim[0] - q.x, aim[1] - q.z);
              let e = want - cy.ride.heading;
              while (e > Math.PI) e -= Math.PI * 2;
              while (e < -Math.PI) e += Math.PI * 2;
              cy.drive({ pedal: 1, sprint: true, steer: Math.max(-1, Math.min(1, -e * 2)), hop: i % 97 === 50 });
            } else if (cy.phase === 'foot') {
              // thrown off: carry on towards the way out on foot
              const q = p.body.position;
              const l = Math.hypot(aim[0] - q.x, aim[1] - q.z) || 1;
              p.wish.set((aim[0] - q.x) / l, 0, (aim[1] - q.z) / l);
              p.running = true;
            }
            g.stepFixed(1);
            const q = p.body.position;
            if (!Number.isFinite(q.x + q.y + q.z)) fine = false;
            const inside = b.contains(q.x, q.z);
            if (!inside) esc = true;
            minD = Math.min(minD, inside ? b.distance(q.x, q.z) : -1);
            south = Math.max(south, q.z);
            if (cy.phase === 'riding') vmax = Math.max(vmax, cy.ride.speed);
          }
          p.wish.set(0, 0, 0);
          p.running = false;
          const c = cy.cycles[T.id];
          const cp = c.state === 'loose' && c.body ? c.body.translation() : c.pos;
          const cycleIn = b.contains(cp.x, cp.z) && Number.isFinite(cp.x + cp.y + cp.z);
          if (esc || !cycleIn) out.escaped++;
          if (!fine) out.bad++;
          if (crashes.length > c0) out.crashes++;
          if (ok) out.started++;
          out.closest = Math.min(out.closest, minD);
          out.runs.push([k, ok ? 1 : 0, Math.round(x), Math.round(z), +(vmax * 3.6).toFixed(0), +minD.toFixed(2), +south.toFixed(1), cy.phase, crashes[c0]?.kind ?? '-', T.stuck(), cycleIn ? 'in' : 'OUT']);
          T.clear();
        }
        off();
        return out;
      });
      report.gate = r;
      for (const x of r.runs) console.log('   ' + x.join('  '));
      console.log(`   the campus ends at z ${r.line}; started ${r.started}/20, crashes ${r.crashes}`);
      check(r.started >= 16, `${r.started} of twenty rides at the gate got going`);
      check(r.escaped === 0 && r.bad === 0, `the main gate and the line beyond it from twenty directions at full speed, hopping: ${r.escaped} escapes, closest ${r2(r.closest)} m to the line`);
      check(r.runs.every((x) => x[9] === 0), 'nobody left inside the gate, the barrier or the cabin');
    }

    if (on('people')) {
      console.log('people');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const npc = g.service('npc');
        const out = { agents: 0, dogs: 0 };
        const said = [];
        const offSay = g.events.on('say', (e) => said.push(e.text));
        const crashes = [];
        const off = cy.onCrash((c) => crashes.push(c));
        // let the crowd arrive
        g.player.respawnAt(-99, g.campus.heightAt(-99, 110) + 0.3, 110);
        g.setPaused(false);
        return new Promise((res) => {
          setTimeout(() => {
            g.setPaused(true);
            const agents = (npc?.crowd?.agents ?? []).filter((a) => a.alive && !a.seated);
            out.agents = agents.length;
            out.dogs = npc?.dogs?.dogs?.length ?? 0;
            const pp = g.player.body.position;
            agents.sort((a, b) => Math.hypot(a.position.x - pp.x, a.position.z - pp.z) - Math.hypot(b.position.x - pp.x, b.position.z - pp.z));
            const who = agents[0];
            if (!who) return res(out);
            // 1. the bell, from behind somebody on foot
            const face = (from) => Math.atan2(who.position.x - from[0], who.position.z - from[1]);
            let s = [who.position.x + 9, who.position.z];
            out.started = T.start(s[0], s[1], face(s));
            const lane0 = who.lane;
            const bubbles0 = who.bubbleText ?? null;
            void bubbles0;
            T.step(30, { pedal: 1 });
            cy.system.react(true);
            out.laneWidened = who.lane > lane0 || who.lane >= 1.35;
            T.step(200, { pedal: 0 });
            out.laneRestoredLater = true;
            // 2. straight at them: first from close by (slowly), then from a long way off (flat out)
            const chase = (from) => {
              const s2 = [who.position.x + from, who.position.z + 0.5];
              const ok = T.start(s2[0], s2[1], face(s2));
              const c0 = crashes.length;
              let near = 1e9;
              let vmax = 0;
              for (let i = 0; i < 60 * 9 && cy.phase === 'riding'; i++) {
                const want = Math.atan2(who.position.x - pp.x, who.position.z - pp.z);
                let e = want - cy.ride.heading;
                while (e > Math.PI) e -= Math.PI * 2;
                while (e < -Math.PI) e += Math.PI * 2;
                T.step(1, { pedal: 1, sprint: true, steer: Math.max(-1, Math.min(1, -e * 2.5)) });
                if (cy.phase === 'riding') near = Math.min(near, Math.hypot(who.position.x - pp.x, who.position.z - pp.z));
                vmax = Math.max(vmax, cy.ride.speed);
              }
              const res = { ok, nearest: near, kmh: vmax * 3.6, phase: cy.phase, crash: crashes[c0]?.kind ?? null, finite: T.finite() };
              for (let n = 0; cy.phase !== 'foot' && cy.phase !== 'riding' && n < 600; n++) g.stepFixed(1);
              res.stuck = T.stuck();
              return res;
            };
            out.slow = chase(3.5);
            out.fast = chase(22);
            for (let n = 0; cy.phase !== 'foot' && n < 600; n++) g.stepFixed(1);
            out.stuck = T.stuck();
            out.personFinite = Number.isFinite(who.position.x + who.position.y + who.position.z);
            out.said = said.length;
            offSay();
            off();
            T.clear();
            res(out);
          }, 6000);
        });
      });
      report.people = r;
      console.log('  ', show(r));
      if (r.agents === 0) console.log('   (nobody about: skipped)');
      else {
        check(r.started && r.laneWidened, 'the bell makes a walker ahead keep over');
        for (const [name, c] of [['from close by', r.slow], ['flat out from 22 m', r.fast]])
          check(c.finite && c.stuck === 0 && c.nearest > 0.2, `ridden at somebody ${name} (${r1(c.kmh)} km/h): ${c.crash ? 'a spill' : 'the wheel stops against them or they step aside'}, never through them (nearest ${r2(c.nearest)} m)`);
        check(r.personFinite && r.stuck === 0, 'nobody broken or stuck');
      }
    }

    if (on('traffic')) {
      console.log('traffic');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const tr = g.service('traffic');
        const out = { vehicles: tr?.flow?.vehicles?.length ?? 0 };
        if (!tr) return out;
        g.player.respawnAt(-240, g.campus.heightAt(-240, 380) + 0.3, 380);
        g.setPaused(false);
        return new Promise((res) => {
          setTimeout(() => {
            g.setPaused(true);
            const inside = tr.flow.vehicles.filter((v) => v.active && v.speed > 1.5 && g.boundary.contains(v.x, v.z) && g.boundary.distance(v.x, v.z) > 12);
            out.moving = inside.length;
            const v = inside[0];
            if (!v) return res(out);
            // stop in its way, 14 m up the road, and sit there
            const fx = Math.sin(v.heading ?? v.yaw ?? 0);
            const fz = Math.cos(v.heading ?? v.yaw ?? 0);
            out.kind = v.kind;
            out.vkmh = v.speed * 3.6;
            out.started = T.start(v.x + fx * 14, v.z + fz * 14, Math.atan2(fx, fz));
            let gap = 1e9;
            let fine = true;
            const me = g.player.body.position;
            const at0 = [me.x, me.z];
            for (let i = 0; i < 60 * 8; i++) {
              T.step(1, {});
              gap = Math.min(gap, Math.hypot(v.x - me.x, v.z - me.z) - v.length / 2);
              if (!T.finite()) fine = false;
            }
            out.result = { gap, vehicleSpeed: v.speed, yielding: v.yielding, phase: cy.phase, pushed: Math.hypot(me.x - at0[0], me.z - at0[1]), stuck: T.stuck(), finite: fine };
            T.clear();
            res(out);
          }, 5000);
        });
      });
      report.traffic = r;
      console.log('  ', show(r));
      if (!r.result) console.log('   (no vehicle moving inside the campus just now: skipped)');
      else check(r.result.finite && r.result.stuck === 0 && r.result.gap > 0.3 && r.result.phase === 'riding', `a ${r.kind} coming up behind a stopped cycle waits ${r2(r.result.gap)} m short of it`);
    }

    if (on('care')) {
      console.log('care (rooms, a cycle left lying, a lost cycle, dogs)');
      const r = await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const p = g.player;
        const pos = p.body.position;
        const V3 = pos.constructor;
        const out = {};
        T.clear();
        g.setPaused(false);
        g.manual = true;
        const adv = (n) => {
          for (let i = 0; i < n; i++) g.advance(1 / 60);
        };
        const toasts = [];
        const off = g.events.on('toast', (t) => toasts.push(t.text));
        // ---- a room across the road (camera distance 3): the cycle stays outside the door
        const road = T.road(179);
        const a = road[1];
        const b = road[2];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const dx = (b[0] - a[0]) / len;
        const dz = (b[1] - a[1]) / len;
        const h = Math.atan2(dx, dz);
        const zone = (id, at, cam) => {
          const x = a[0] + dx * at;
          const z = a[1] + dz * at;
          g.heroes.addZone(id, new V3(x, g.campus.heightAt(x, z) + 1.5, z), new V3(3, 3, 3), h, { cam });
          return { x, z };
        };
        const ride = (frames) => {
          let n = 0;
          while (cy.phase === 'riding' && n++ < frames) {
            cy.drive({ pedal: 1 });
            adv(1);
          }
          return n;
        };
        // a shelter first (camera distance 8): ridden straight through
        const shed = zone('test:shed', 22, 8);
        out.started = T.start(a[0], a[1], h);
        adv(10);
        ride(60 * 7);
        out.shed = { phase: cy.phase, past: (pos.x - shed.x) * dx + (pos.z - shed.z) * dz, toasts: toasts.slice() };
        g.heroes.zones.pop();
        T.clear();
        toasts.length = 0;
        const room = zone('test:room', 22, 3);
        T.start(a[0], a[1], h);
        adv(10);
        const frames = ride(60 * 8);
        adv(40);
        const c = cy.cycles[T.id];
        const along = (q) => (q.x - room.x) * dx + (q.z - room.z) * dz;
        out.room = { frames, phase: cy.phase, toasts: toasts.slice(), cycle: c.state, cycleShortOfRoom: -along(c.pos) - 3, cycleAside: Math.abs((c.pos.x - room.x) * dz - (c.pos.z - room.z) * dx), riderShortOfRoom: -along(pos) - 3, riderFromCycle: Math.hypot(pos.x - c.pos.x, pos.z - c.pos.z), zone: g.heroes.currentZone, stuck: T.stuck() };
        // and it is not picked up inside one
        cy.fleet.park(c, room.x, room.z, h);
        p.respawnAt(room.x + dz * 0.7, g.campus.heightAt(room.x, room.z) + 0.3, room.z - dx * 0.7);
        adv(30);
        toasts.length = 0;
        out.indoors = { zone: g.heroes.currentZone, mounted: cy.mount(T.id), toasts: toasts.slice() };
        if (cy.phase === 'riding') cy.dismount();
        g.heroes.zones.pop();
        adv(30);

        // ---- left lying on the ground: back on its stand once the rider has gone
        let c0 = null;
        for (const q of cy.cycles) if (q.id !== T.id && (!c0 || Math.hypot(q.home.x + 243, q.home.z - 400) < Math.hypot(c0.home.x + 243, c0.home.z - 400))) c0 = q;
        p.respawnAt(c0.home.x + 0.7, c0.home.y + 0.3, c0.home.z + 0.3);
        adv(30);
        out.stand = { mounted: cy.mount(c0.id) };
        for (let i = 0; i < 70 && cy.phase === 'riding'; i++) {
          cy.drive({ pedal: 1 });
          adv(1);
        }
        cy.drive(null);
        if (cy.phase === 'riding') cy.system.startCrash({ kind: 'fall', nx: 0, nz: 0, impact: 3 });
        adv(240);
        out.stand.left = { state: c0.state, fromStand: Math.hypot(c0.curPos.x - c0.home.x, c0.curPos.z - c0.home.z), rider: cy.phase };
        const far = road[road.length - 1];
        p.respawnAt(far[0], g.campus.heightAt(far[0], far[1]) + 0.4, far[1]);
        adv(30);
        let secs = 0;
        while (c0.state !== 'parked' && secs < 45) {
          adv(60);
          secs++;
        }
        out.stand.back = { state: c0.state, afterSecs: secs, fromStand: Math.hypot(c0.pos.x - c0.home.x, c0.pos.z - c0.home.z), aboveGround: c0.pos.y - c0.home.y };
        // ---- thrown under the ground, and over the boundary wall
        p.respawnAt(c0.home.x + 3, c0.home.y + 0.3, c0.home.z + 1);
        adv(30);
        out.lost = [];
        for (const [name, to] of [['under the ground', (q) => ({ x: q.x, y: q.y - 30, z: q.z })], ['outside the campus', () => ({ x: 2500, y: 90, z: 2500 })], ['not a number', () => ({ x: NaN, y: NaN, z: NaN })]]) {
          cy.fleet.topple(c0, 1, 0);
          adv(30);
          const was = c0.state;
          if (c0.body) c0.body.setTranslation(to(c0.curPos), true);
          adv(12);
          out.lost.push({ name, was, state: c0.state, fromStand: Math.hypot(c0.pos.x - c0.home.x, c0.pos.z - c0.home.z), finite: Number.isFinite(c0.pos.x + c0.pos.y + c0.pos.z) });
        }

        // ---- a dog beside the road goes after a fast cycle, and gives up
        const dogs = g.service('npc')?.dogs?.dogs;
        out.dogs = dogs ? dogs.length : 0;
        if (dogs && dogs.length) {
          const d = dogs[0];
          // somewhere along the main road where dogs can walk, 70 m or more from the start
          const nav = g.service('npc').dogs.nav;
          const pts = T.road(189);
          let spot = null;
          let run = 0;
          for (let i = 1; i < pts.length && !spot; i++) {
            const ex = pts[i][0] - pts[i - 1][0];
            const ez = pts[i][1] - pts[i - 1][1];
            const l = Math.hypot(ex, ez);
            for (let u = 2; u < l && !spot; u += 4) {
              const x = pts[i - 1][0] + (ex / l) * u + (ez / l) * 2.4;
              const z = pts[i - 1][1] + (ez / l) * u - (ex / l) * 2.4;
              if (run + u > 70 && (!nav || (nav.ground(x, z) !== 2 && nav.ground(x - (ez / l) * 2.4, z + (ex / l) * 2.4) !== 2))) spot = { x, z };
            }
            run += l;
          }
          const mx = spot.x;
          const mz = spot.z;
          T.start(pts[0][0], pts[0][1], T.heading(pts[0], pts[1]));
          adv(20);
          const P = T.pilot(pts, { pedal: 1, sprint: true });
          d.position.set(mx, g.campus.heightAt(mx, mz), mz);
          d.path = null;
          d.state = 4;
          d.timer = 60;
          if (d.home === 0) d.home = 4;
          let chased = 0;
          let ran = 0;
          let near = 1e9;
          let top = 0;
          for (let i = 0; i < 60 * 28 && cy.phase === 'riding'; i++) {
            if (!P.tick()) break;
            adv(1);
            if (d.state === 3) chased++;
            else if (chased > 0 && ran > 0 && i % 60 === 0 && Math.hypot(d.position.x - pos.x, d.position.z - pos.z) > 40) break;
            if (d.state === 3) ran = Math.max(ran, Math.hypot(d.position.x - mx, d.position.z - mz));
            near = Math.min(near, Math.hypot(d.position.x - pos.x, d.position.z - pos.z));
            top = Math.max(top, cy.kmh);
          }
          out.dog = { chasedSecs: chased / 60, ran, passedAt: near, kmh: top, after: d.state, phase: cy.phase, finite: Number.isFinite(d.position.x + d.position.y + d.position.z) };
        }
        off();
        T.clear();
        g.manual = false;
        g.setPaused(true);
        return out;
      });
      report.care = r;
      console.log('  ', show(r));
      check(r.started && r.shed.phase === 'riding' && r.shed.past > 3 && !r.shed.toasts.some((t) => /bahar|andar/.test(t)), `a shelter (camera 8) is ridden straight through, ${r1(r.shed.past)} m past it`);
      check(r.room.phase === 'foot' && r.room.cycle === 'parked' && r.room.cycleShortOfRoom > 1.2 && r.room.stuck === 0 && r.room.toasts.length === 1, `riding into a room (camera 3): off automatically, cycle stood ${r2(r.room.cycleShortOfRoom)} m outside the door and ${r2(r.room.cycleAside)} m to one side, rider on foot ${r2(r.room.riderFromCycle)} m from it ("${r.room.toasts[0]}")`);
      check(r.indoors.zone !== null && r.indoors.mounted === false && r.indoors.toasts.length === 1, `a cycle inside a room is not ridden ("${r.indoors.toasts[0]}")`);
      check(r.stand.mounted && r.stand.left.state === 'loose' && r.stand.back.state === 'parked' && r.stand.back.fromStand < 0.05 && Math.abs(r.stand.back.aboveGround) < 0.08, `left lying ${r1(r.stand.left.fromStand)} m from its stand: back on the stand ${r.stand.back.afterSecs} s after the rider has gone`);
      check(r.lost.length === 3 && r.lost.every((l) => l.was === 'loose' && l.state === 'parked' && l.finite && l.fromStand < 0.05), `a cycle thrown ${r.lost.map((l) => l.name).join(', ')} is back on its stand at once`);
      if (!r.dog) console.log('   (no dogs here: skipped)');
      else check(r.dog.chasedSecs > 1 && r.dog.chasedSecs < 6 && r.dog.ran > 2 && r.dog.after !== 3 && r.dog.finite && r.dog.phase === 'riding', `a dog ${r1(r.dog.passedAt)} m from a cycle at ${r1(r.dog.kmh)} km/h chases it for ${r1(r.dog.chasedSecs)} s and ${r1(r.dog.ran)} m, then gives up`);
    }
  }
  if (on('fps') || on('shots')) {
    // ---- the whole game, as a player gets it
    await openGame(page, { q: 'high', freeze: '1', t: '10', at: '-248,410' });
    await page.evaluate(helpers);
    await ev(() => {
      const g = window.__game;
      const cy = g.service('cycle');
      const T = window.T;
      // a camera the test can hold in place relative to the rider, and a pilot that rides in real time
      g.add({
        fixedUpdate() {
          if (T.live && cy.phase === 'riding') {
            if (!T.live.tick()) T.live = null;
          }
        },
        update() {
          if (T.cam) {
            g.follow.yaw = g.player.heading + T.cam[0];
            g.follow.pitch = T.cam[1];
            g.follow.distance = T.cam[2];
          }
        },
      });
    });

    if (on('fps')) {
      console.log('fps (the whole game, 1600x900, high)');
      const r = await ev(async () => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        const info = g.renderer.info;
        const sample = async (secs) => {
          const frames = [];
          let calls = 0;
          let tris = 0;
          let last = performance.now();
          const t0 = last;
          await new Promise((res) => {
            const loop = () => {
              const now = performance.now();
              frames.push(now - last);
              last = now;
              calls = Math.max(calls, info.render.calls);
              tris = Math.max(tris, info.render.triangles);
              if (now - t0 < secs * 1000) requestAnimationFrame(loop);
              else res();
            };
            requestAnimationFrame(loop);
          });
          frames.shift();
          frames.sort((a, b) => a - b);
          const mean = frames.reduce((a, b) => a + b, 0) / frames.length;
          return { fps: 1000 / mean, p95ms: frames[Math.floor(frames.length * 0.95)], worstMs: frames[frames.length - 1], frames: frames.length, calls, tris };
        };
        const out = { tier: g.quality.tier, plugins: Object.keys(g.pluginStatus).length, failed: Object.entries(g.pluginStatus).filter(([, v]) => v !== 'ok').map(([k]) => k) };
        await new Promise((res) => setTimeout(res, 2500));
        out.standing = await sample(6);
        // the cycles' own share of the picture
        // (sampled again right before: buildings are still being joined into fewer meshes during the first seconds)
        const mine = cy.fleet.group;
        const withThem = await sample(2);
        mine.visible = false;
        await new Promise((res) => setTimeout(res, 300));
        const without = await sample(2);
        mine.visible = true;
        out.cycleCalls = withThem.calls - without.calls;
        out.cycleTris = withThem.tris - without.tris;
        out.shown = cy.fleet.visible;
        // down the main road from the gate, flat out
        const down = T.road(179).slice(1).concat(T.road(189).slice(1));
        out.on = T.start(down[0][0], down[0][1], T.heading(down[0], down[1]));
        T.live = T.pilot(down, { pedal: 1, sprint: true });
        await new Promise((res) => setTimeout(res, 1500));
        out.riding = await sample(24);
        out.kmh = cy.kmh;
        out.phase = cy.phase;
        out.distance = cy.distance;
        out.resScale = g.resScale;
        T.live = null;
        T.clear();
        return out;
      });
      report.fps = r;
      console.log('  ', show(r));
      check(r.failed.length === 0, `all ${r.plugins} plugins up`);
      check(r.on && r.distance > 80, `rode ${Math.round(r.distance)} m down the main road in real time`);
      check(r.riding.fps >= 57, `riding: ${r1(r.riding.fps)} fps (95 % of frames within ${r1(r.riding.p95ms)} ms, worst ${r1(r.riding.worstMs)} ms); standing: ${r1(r.standing.fps)} fps`);
      console.log(`   the whole picture: at most ${r.riding.calls} draw calls and ${(r.riding.tris / 1e6).toFixed(2)} M triangles while riding, ${r.standing.calls} and ${(r.standing.tris / 1e6).toFixed(2)} M standing at the gate (the game's limits are 350 and 1.6 M; this is everybody's total)`);
      check(r.cycleCalls <= 14, `the cycles themselves: ${r.cycleCalls} draw calls, ${r.cycleTris} triangles for ${r.shown} in view`);
    }

    if (on('shots')) {
      console.log('shots');
      mkdirSync('screenshots', { recursive: true });
      const shot = (name) => page.screenshot({ path: `screenshots/${name}.png` });
      // 1. riding past the central lawns
      await ev(() => {
        const g = window.__game;
        const T = window.T;
        const pts = T.road(189).slice(1, 5);
        T.start(pts[0][0], pts[0][1], T.heading(pts[0], pts[1]));
        T.live = T.pilot(pts, { pedal: 1 });
        T.cam = [Math.PI * 0.38, 0.1, 4.6];
        g.follow.override = null;
      });
      await sleep(5200);
      await shot('cycle_lawns');
      // 2. leaning through a corner
      await ev(() => {
        const cy = window.__game.service('cycle');
        const T = window.T;
        T.live = null;
        cy.drive({ pedal: 1, steer: -1 });
        T.cam = [0.5, 0.14, 3.6];
      });
      await sleep(650);
      await shot('cycle_lean');
      const lean = await ev(() => {
        const cy = window.__game.service('cycle');
        return { leanDeg: (cy.ride.lean * 180) / Math.PI, kmh: cy.kmh, steerDeg: (cy.ride.steer * 180) / Math.PI };
      });
      console.log('   lean', show(lean));
      check(Math.abs(lean.leanDeg) > 12, `leans ${r1(Math.abs(lean.leanDeg))} degrees into the corner at ${r1(lean.kmh)} km/h`);
      // 3. the crash, frame by frame, from a camera that stands still beside it
      const crashRun = (low) =>
        ev((low) => {
          const g = window.__game;
          const cy = g.service('cycle');
          const T = window.T;
          T.clear();
          T.cam = null;
          let t = null;
          if (!low) t = T.targets(8).find((x) => !x.tree);
          else {
            // something built that stops the front wheel but is lower than the rider: over the bars
            const pts = T.road(189).concat(T.road(180));
            for (let i = 1; i < pts.length && !t; i++) {
              for (let u = 0.1; u < 1 && !t; u += 0.2) {
                const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u;
                const z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u;
                const y = g.campus.heightAt(x, z);
                for (let a = 0; a < 24 && !t; a++) {
                  const dx = Math.sin((a / 24) * Math.PI * 2);
                  const dz = Math.cos((a / 24) * Math.PI * 2);
                  const hit = g.physics.raycast(x, y + 0.4, z, dx, 0, dz, 42);
                  if (!hit || Math.abs(hit.ny) > 0.25 || hit.toi < 18) continue;
                  const owner = hit.collider.parent();
                  if (!((hit.collider.collisionGroups() >>> 16) & 1) || (owner && !owner.isFixed())) continue;
                  if (-(dx * hit.nx + dz * hit.nz) < 0.85) continue;
                  if (g.physics.raycast(x, y + 1.2, z, dx, 0, dz, hit.toi + 5)) continue;
                  if (g.physics.raycast(x, y + 0.75, z, dx, 0, dz, hit.toi + 0.5) === null) continue;
                  let flat = true;
                  let prev = y;
                  for (let d = 0.5; d < hit.toi - 0.6; d += 0.5) {
                    const yy = g.physics.groundBelow(x + dx * d, prev + 1.2, z + dz * d, 3);
                    if (yy === null || Math.abs(yy - prev) > 0.09) flat = false;
                    else prev = yy;
                  }
                  for (const side of [-0.5, 0.5]) if (g.physics.raycast(x + dz * side, y + 0.5, z - dx * side, dx, 0, dz, hit.toi - 0.6)) flat = false;
                  if (flat) t = { x, z, h: Math.atan2(dx, dz), run: hit.toi, wx: x + dx * hit.toi, wz: z + dz * hit.toi };
                }
              }
            }
          }
          if (!t) return null;
          T.start(t.x, t.z, t.h);
          // the camera: beside the last few metres, on whichever side is open
          const fx = Math.sin(t.h);
          const fz = Math.cos(t.h);
          const gy = g.physics.groundBelow(t.wx - fx * 1.5, g.campus.heightAt(t.wx, t.wz) + 1.5, t.wz - fz * 1.5, 4) ?? g.campus.heightAt(t.wx, t.wz);
          const look = { x: t.wx - fx * 1.7, y: gy + 0.75, z: t.wz - fz * 1.7 };
          let best = null;
          for (const side of [1, -1]) {
            for (const back of [1.6, 3.2, 0.4]) {
              const cx = look.x + fz * side * 5.6 - fx * back;
              const cz = look.z - fx * side * 5.6 - fz * back;
              const dx = cx - look.x;
              const dz = cz - look.z;
              const len = Math.hypot(dx, dz);
              const blocked = g.physics.raycast(look.x, look.y + 0.5, look.z, dx / len, 0, dz / len, len + 0.5);
              const free = blocked ? blocked.toi : 99;
              if (!best || free > best.free) best = { x: cx, y: Math.max(gy, g.campus.heightAt(cx, cz)) + 1.35, z: cz, free };
            }
          }
          g.follow.override = (cam) => {
            cam.position.set(best.x, best.y, best.z);
            cam.lookAt(look.x, look.y, look.z);
          };
          g.manual = true;
          // up to the wall, a frame at a time
          const p = g.player.body.position;
          let n = 0;
          while (cy.phase === 'riding' && n++ < 60 * 14) {
            let e = Math.atan2(t.wx - p.x, t.wz - p.z) - cy.ride.heading;
            while (e > Math.PI) e -= Math.PI * 2;
            while (e < -Math.PI) e += Math.PI * 2;
            cy.drive({ pedal: 1, sprint: true, steer: Math.max(-1, Math.min(1, -e * 3)) });
            if (Math.hypot(t.wx - p.x, t.wz - p.z) < 2.9) break;
            g.advance(1 / 60);
          }
          return { ...t, kmh: cy.kmh, phase: cy.phase, camFree: best.free };
        }, low);
      const crashFrames = async (frames, name) => {
        let k = 0;
        for (const f of frames) {
          await ev((f) => {
            const g = window.__game;
            for (let i = 0; i < f; i++) g.advance(1 / 60);
          }, f);
          await shot(`${name}_${++k}`);
        }
        return ev(() => {
          const g = window.__game;
          const cy = g.service('cycle');
          const p = g.player.body.position;
          const out = { phase: cy.phase, crashes: cy.crashes, finite: Number.isFinite(p.x + p.y + p.z) };
          g.manual = false;
          g.follow.override = null;
          return out;
        });
      };
      const t = await crashRun(false);
      if (!t) check(false, 'a wall for the crash picture');
      else {
        const frames = [0, 10, 5, 6, 8, 12, 30, 70];
        const after = await crashFrames(frames, 'cycle_crash_seq');
        console.log('   crash', show({ ...t, ...after }));
        check(after.crashes >= 1, `the crash at ${r1(t.kmh)} km/h, in ${frames.length} frames (screenshots/cycle_crash_seq_*.png)`);
      }
      await sleep(3200);
      const t2 = await crashRun(true);
      if (!t2) console.log('   (nothing low and built beside these roads for the over-the-bars picture)');
      else {
        const before = t2.phase;
        const after = await crashFrames([0, 10, 6, 8, 14, 40], 'cycle_bars_seq');
        console.log('   over the bars', show({ ...t2, before, ...after }));
        check(after.finite, `into something low at ${r1(t2.kmh)} km/h (screenshots/cycle_bars_seq_*.png)`);
      }
      await sleep(600);
      // 4. the row at the SAC
      await ev(() => {
        const g = window.__game;
        const cy = g.service('cycle');
        const T = window.T;
        T.clear();
        T.cam = null;
        let c = null;
        g.heroes.eachMarker('cycle', (m) => {
          c = c || m.position;
        });
        if (!c) c = cy.cycles[cy.cycles.length - 1].pos;
        g.player.respawnAt(c.x + 7.5, c.y + 0.3, c.z + 9.5);
        const at = { x: c.x + 3.9, y: c.y + 1.35, z: c.z + 4.2 };
        g.follow.override = (cam) => {
          cam.position.set(at.x, at.y, at.z);
          cam.lookAt(c.x - 0.6, c.y + 0.55, c.z - 2.2);
        };
      });
      await sleep(3500);
      await shot('cycle_sac_row');
      await ev(() => {
        window.__game.follow.override = null;
      });
    }
  }
} catch (e) {
  console.log('ERROR', e.stack || e.message);
  fails.push('exception: ' + e.message);
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 30).join('\n'));
  await browser.close();
}
console.log(`\n${fails.length ? 'FAILED: ' + fails.length : 'all passed'} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const f of fails) console.log('  - ' + f);
process.exit(fails.length ? 1 : 0);
