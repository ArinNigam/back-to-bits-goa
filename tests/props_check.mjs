// caffeinate -dimsu node tests/props_check.mjs [--shots] [--wip]
import { launch, openGame } from './lib.mjs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const shots = process.argv.includes('--shots') || process.argv.includes('--wip');
const output = fileURLToPath(new URL('../screenshots/' + (process.argv.includes('--wip') ? 'wip/' : ''), import.meta.url));
const { browser, page, logs } = await launch();
const params = {
  q: 'high',
  freeze: '1',
  only: 'grounds,props',
  heroes: 'mess_a,food_gaza,ah_hostel',
  at: '-77,-260',
  t: '16.5',
  w: 'clear',
};
const check = async (name, fn) => {
  const result = await page.evaluate(fn);
  console.log(name, JSON.stringify(result));
};
const photo = async (name) => {
  if (!shots) return;
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  await page.waitForTimeout(360);
  await page.screenshot({ path: output + 'props_' + name + '.png' });
  await page.waitForFunction(() => !document.querySelector('.toast'));
};
try {
  await openGame(page, params);
  await page.waitForTimeout(1150);
  await check('boot', () => {
    const g = window.__game,
      m = g.service('props'),
      s = g.service('grounds');
    g.setPaused(true);
    const step = (n = 1) => {
      g.stepFixed(n);
      m.sync();
    };
    const vec = (x, y, z) => g.player.renderPos.clone().set(x, y, z);
    const ground = (x, z) => g.campus.heightAt(x, z);
    const aim = (x, z, pitch = 0.2) => {
      g.follow.yaw = Math.atan2(-x, -z);
      g.follow.pitch = pitch;
      g.player.heading = Math.atan2(x, z);
    };
    const assert = (ok, msg) => {
      if (!ok) throw Error(msg);
    };
    const cam = (from, target, fov = 45, elapsed = 1) => {
      g.alpha = 1;
      g.player.update(1 / 60);
      m.pose.update(elapsed, m.held);
      g.interact.update();
      g.camera.fov = fov;
      g.camera.updateProjectionMatrix();
      g.camera.position.copy(from);
      g.camera.lookAt(target);
    };
    const keeps = [],
      fx = [];
    g.events.onAny('keepsake', (e) => keeps.push(e.id));
    g.events.onAny('sfx', (e) => fx.push(e.name));
    const markers = {};
    g.heroes.eachMarker('prop', (m) => (markers[m.extras.kind] = (markers[m.extras.kind] ?? 0) + 1));
    assert(
      m?.items.some((a) => a.source === 'mess_a:chair0'),
      'mess marker missing',
    );
    const goal = s.goals[1],
      spot = goal.spot,
      ball = m.items.find((a) => a.kind === 'football' && a.source === 'grounds');
    Object.assign(window, { g, m, s, step, vec, ground, aim, assert, cam, keeps, fx, goal, spot, ball });
    return { stats: m.stats(), markers, fps: g.fps, calls: g.renderer.info.render.calls, triangles: g.renderer.info.render.triangles };
  });

  await check('kick', () => {
    const { x, y, z } = spot;
    g.bot.teleport(x - 0.85, z, y);
    aim(1, 0, 0.1);
    step(20);
    m.place(ball, vec(x, y + 0.114, z));
    step(5);
    assert(m.kick(ball, 0.31), 'kick rejected');
    step(13);
    cam(vec(x + 4.9, y + 0.42, z + 1.7), vec(x + 2.25, y + 0.76, z), 40, 13 / 60);
    return { position: ball.pos.toArray(), velocity: ball.velocity.toArray() };
  });
  await photo('kick');
  await check('settle', () => {
    let peak = 0,
      bounces = 0,
      last = 0,
      t = 13,
      minHeight = 1;
    for (; t < 720; t++) {
      step();
      const p = ball.pos,
        v = ball.velocity,
        h = p.y - ground(p.x, p.z);
      if (last < -0.5 && v.y > 0.4) bounces++;
      last = v.y;
      peak = Math.max(peak, h);
      minHeight = Math.min(minHeight, h);
      assert(!ball.invalid && ball.body && g.boundary.contains(p.x, p.z), 'lost ball');
      if (ball.body.isSleeping()) break;
    }
    const travel = ball.pos.distanceTo(spot);
    const stats = { peak, bounces, travel, minHeight, seconds: t / 60, speed: ball.velocity.length(), asleep: ball.body.isSleeping() };
    assert(
      bounces > 0 && travel > 5 && travel < 30 && peak > 0.35 && minHeight > 0.04 && stats.asleep && stats.speed < 0.16,
      JSON.stringify(stats),
    );
    return stats;
  });
  await check('goal', () => {
    const { x, y, z, ox, oz } = goal;
    const loc = (d, h, side = 0) => vec(x + ox * d - oz * side, y + h, z + oz * d + ox * side);
    const start = loc(-9, 0.11),
      p = loc(-9.87, 0);
    g.bot.teleport(p.x, p.z);
    aim(ox, oz, -0.08);
    step(16);
    m.place(ball, start.setY(ground(start.x, start.z) + 0.117));
    step(3);
    assert(m.kick(ball, 0.43), 'kick at goal');
    let n = 0;
    while (!m.sports.scores.goals && n++ < 75) step();
    assert(m.sports.scores.goals === 1 && fx.includes('whistle'), 'missed goal ' + JSON.stringify(ball.pos));
    step(2);
    cam(loc(-3.1, 1.25, 2.1), loc(0.35, 1.04, 0.2), 42);
    return { frames: n, distance: m.sports.best.goal, ball: ball.pos.toArray() };
  });
  await photo('goal');
  await check('net', () => {
    let depth = 0;
    for (let i = 0; i < 90; i++) {
      step();
      depth = Math.max(depth, (ball.pos.x - goal.x) * goal.ox + (ball.pos.z - goal.z) * goal.oz);
    }
    assert(depth < 2 && depth > 0.11 && m.sports.scores.goals === 1, 'net leak or duplicate');
    const other = s.goals[0],
      { x, y, z, ox, oz } = other;
    g.bot.teleport(x - ox * 6, z - oz * 6);
    step(18);
    const start = vec(x - ox * 4, y + 0.5, z - oz * 4);
    m.place(ball, start);
    step(1);
    assert(m.launch(ball, 40 * ox, 1, 40 * oz), 'second launch');
    for (let i = 0; i < 24; i++) {
      step();
      assert((ball.pos.x - x) * ox + (ball.pos.z - z) * oz < 2, '40 m/s net leak');
    }
    assert(m.sports.scores.goals === 2 && keeps.filter((k) => k === 'props:goal').length === 1, 'second goal');
    m.place(ball, vec(x + ox * 0.85, y + 0.5, z + oz * 0.85));
    m.launch(ball, -12 * ox, 1, -12 * oz);
    step(10);
    assert(m.sports.scores.goals === 2, 'reverse goal counted');
    m.reset(ball);
    return { depth, bothEnds: true };
  });
  if (shots) await page.waitForFunction(() => !document.querySelector('.toast'));
  await check('basket', () => {
    const h = s.hoops.find((h) => h.id === 'new0n');
    const loc = (d, height, side = 0) => vec(h.x + h.nx * d - h.nz * side, h.y + height, h.z + h.nz * d + h.nx * side);
    const p = loc(7.6, -3.05),
      b = m.items.find((a) => a.kind === 'basketball' && a.home.distanceTo(h) < 5);
    g.bot.teleport(p.x, p.z, p.y);
    aim(-h.nx, -h.nz);
    step(20);
    m.place(b, loc(6.8, -2.92));
    step(5);
    assert(m.pickUp(b) && m.held === b, 'pick up basketball');
    step(5);
    assert(m.throwHeld(), 'throw rejected');
    let n = 0,
      nearest = 99;
    while (!m.sports.scores.baskets && n++ < 110) {
      step();
      nearest = Math.min(nearest, b.pos.distanceTo(h));
    }
    assert(
      m.sports.scores.threes === 1 && fx.includes('swish') && fx.includes('hoop'),
      'missed basket ' + JSON.stringify({ nearest, p: b.pos }),
    );
    cam(loc(1.04, 0.5, 1.54), loc(-0.05, 0.025, 0), 44);
    return { frames: n, nearest, distance: m.sports.best.basket, ball: b.pos.toArray() };
  });
  await photo('basket');
  await check('wicket', () => {
    const w = s.stumps[0],
      b = m.items.find((a) => a.kind === 'cricketball' && a.home.distanceTo(w) < 26);
    const loc = (d, height) => vec(w.x + w.bx * d, w.y + height, w.z + w.bz * d);
    const p = loc(10, 0);
    g.bot.teleport(p.x, p.z, p.y);
    aim(-w.bx, -w.bz);
    step(25);
    m.place(b, loc(9.22, 0.045));
    step(5);
    assert(m.pickUp(b) && m.throwHeld(), 'cricket throw');
    step(90);
    const st = m.items.find((a) => a.kind === 'stumps' && a.home.distanceTo(w) < 1);
    assert(m.sports.scores.wickets === 1, 'wicket not detected ' + JSON.stringify({ pos: b.pos, rot: st.rot, bowled: st.bowled }));
    assert(
      g.save.get('props.best', {}).basket > 6.75 &&
        keeps.includes('props:goal') &&
        keeps.includes('props:basket') &&
        keeps.includes('props:wicket'),
      'scoring events',
    );
    return { scores: m.sports.scores, keeps };
  });

  if (shots) await page.waitForFunction(() => !document.querySelector('.toast'));
  await check('mess', () => {
    g.bot.teleport(-11.8, -18.2);
    step(80);
    const chairs = m.items.filter((a) => a.kind === 'chair' && a.source === 'campus');

    const run = g.bot.simWalk(-6.4, -23.6, { run: true, hop: false, tol: 0.18, maxSteps: 120 });
    g.player.setWish(0, 0);
    step(50);
    const tilt = chairs.map((a) => 2 * (a.rot.x ** 2 + a.rot.z ** 2));
    const y = ground(-9, -21);
    cam(vec(-5.9, y + 1.25, -17.9), vec(-8.63, y + 0.86, -21.75), 50);
    assert(run.reached && tilt.filter((v) => v > 0.5).length >= 2, 'mess chairs');
    return { run, tilt };
  });
  await photo('chairs');
  await check('upright', () => {
    g.interact.update();
    assert(g.interact.current?.id === 'props:use', 'no chair hint');
    const chair = m.items
      .filter((a) => a.kind === 'chair' && a.source === 'campus')
      .sort((a, b) => a.pos.distanceTo(g.player.body.position) - b.pos.distanceTo(g.player.body.position))[0];
    g.bot.press('interact');
    g.interact.update();
    step(20);
    const tilt = 2 * (chair.rot.x ** 2 + chair.rot.z ** 2);
    assert(tilt < 0.1, 'chair still down ' + tilt);
    return { tilt };
  });
  await check('pile', () => {
    const z = spot.z + 5,
      x = spot.x - 12;
    g.bot.teleport(x, z);
    const pile = [];
    for (let i = 0; i < 20; i++) {
      const X = x + 2 + i * 0.82,
        Z = z + 0.09 * (i % 2 ? 1 : -1);
      pile.push(m.spawn('chair', X, ground(X, Z) + 0.45, Z, 0.5 * i));
    }
    for (let i = 0; i < 18; i++) {
      const X = x + 19 + (i % 3) * 0.35,
        Z = z + ((Math.floor(i / 3) % 3) - 1) * 0.35;
      pile.push(m.spawn('bucket', X, ground(X, Z) + 0.18 + Math.floor(i / 9) * 0.35, Z));
    }
    step(60);
    let peak = 0,
      lowest = 99,
      maxMove = 0;
    const prev = pile.map((a) => a.pos.clone());
    for (let i = 0; i < 360; i++) {
      const p = g.player.body.position;
      if (p.x < x + 22) g.player.setWish(1, 0, true);
      else g.player.setWish(0, 0);
      step();
      peak = Math.max(peak, p.y - ground(p.x, p.z));
      for (let j = 0; j < pile.length; j++) {
        const a = pile[j],
          q = a.pos;
        lowest = Math.min(lowest, q.y - ground(q.x, q.z));
        maxMove = Math.max(maxMove, prev[j].distanceTo(q));
        prev[j].copy(q);
        assert(
          a.body && !a.invalid && Number.isFinite(q.x + q.y + q.z + a.rot.w) && lowest > -0.01 && maxMove < 0.9,
          'invalid pile ' + JSON.stringify({ i, j, lowest, maxMove, q }),
        );
      }
    }
    const p = g.player.body.position;
    const result = {
      distance: p.x - x,
      drift: p.z - z,
      peak,
      lowest,
      maxMove,
      toppled: pile.slice(0, 20).filter((a) => a.rot.x ** 2 + a.rot.z ** 2 > 0.25).length,
    };
    assert(
      result.distance > 21.9 && result.distance < 24 && Math.abs(result.drift) < 0.45 && peak < 0.3 && result.toppled >= 10,
      JSON.stringify(result),
    );
    pile.forEach((a) => m.remove(a));
    return result;
  });

  await check('walls', () => {
    const find = (ring, boundary) => {
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i],
          [bx, bz] = ring[(i + 1) % ring.length],
          len = Math.hypot(ax - bx, az - bz);
        if (len < 10) continue;
        const x = (ax + bx) / 2,
          z = (az + bz) / 2;
        for (const sign of boundary ? [1] : [1, -1]) {
          const nx = (sign * (az - bz)) / len,
            nz = (sign * (bx - ax)) / len;
          const sx = x - 4 * nx,
            sz = z - 4 * nz,
            y = ground(sx, sz) + (boundary ? 4 : 1.2);
          if (!g.boundary.contains(sx, sz)) continue;
          const hit = g.physics.raycast(sx, y, sz, nx, 0, nz, 5, boundary ? 0xffff0008 : 0xffff0001);
          if (!hit || Math.abs(hit.toi - 4) > 0.4 || Math.abs(hit.ny) > 0.1) continue;
          if (
            !boundary &&
            (sx - x) * (ring.reduce((a, b) => a + b[0], 0) / ring.length - x) +
              (sz - z) * (ring.reduce((a, b) => a + b[1], 0) / ring.length - z) >
              0
          )
            continue;
          return { sx, sz, nx, nz, y, limit: hit.toi };
        }
      }
    };
    const exterior = g.campus.json.buildings.filter((b) => b.inside && b.area > 300 && g.buildings.has(b.id) && b.kind === 'hostel');
    const bounds = find(g.boundary.outer, true),
      wall = exterior.map((b) => find(b.outer, false)).find(Boolean);
    const results = [];
    for (const t of [bounds, wall]) {
      assert(t, 'no wall');
      const { sx, sz, nx, nz, y, limit } = t;
      g.bot.teleport(sx - nx, sz - nz);
      step(18);
      const b = m.spawn('tennis', sx, y, sz);
      step(2);
      m.launch(b, 40 * nx, 0, 40 * nz);
      let max = -1,
        reversed = false;
      for (let i = 0; i < 14; i++) {
        step();
        const p = b.pos;
        max = Math.max(max, (p.x - sx) * nx + (p.z - sz) * nz);
        if (b.velocity.x * nx + b.velocity.z * nz < -0.1) reversed = true;
        assert(!b.invalid && b.body && max < limit + 0.01 && g.boundary.contains(p.x, p.z), 'tunnel ' + JSON.stringify({ max, t, p }));
      }
      assert(max >= limit - 0.7 && reversed, 'no impact ' + JSON.stringify({ max, t, reversed }));
      results.push({ limit, max, reversed });
      m.remove(b);
    }
    const { sx, sz, nx, nz, limit } = wall;
    const coord = (d) => vec(sx + d * nx, 0, sz + d * nz);
    const start = coord(1);
    g.bot.teleport(start.x, start.z);
    aim(nx, nz);
    step(18);
    const c = coord(1.7),
      b = m.spawn('basketball', c.x, ground(c.x, c.z) + 0.13, c.z);
    step(6);
    assert(m.pickUp(b), 'pickup by building');
    const end = coord(limit + 2);
    const walk = g.bot.simWalk(end.x, end.z, { run: true, hop: false, maxSteps: 60 });
    step(12);
    assert(!m.held && (b.pos.x - sx) * nx + (b.pos.z - sz) * nz < limit && !walk.reached, 'carried ball through wall');
    const inside = coord(limit + 2);
    m.place(b, inside.setY(ground(inside.x, inside.z) + 0.16));
    step(80);
    assert(!b.invalid && b.pos.distanceTo(b.home) < 0.4, 'ball stayed inside a building');
    m.remove(b);
    const chairAt = coord(limit - 1.1),
      chair = m.spawn('chair', chairAt.x, ground(chairAt.x, chairAt.z) + 0.45, chairAt.z);
    g.bot.teleport(start.x, start.z);
    step(10);
    const push = g.bot.simWalk(end.x, end.z, { run: true, hop: false, maxSteps: 80 });
    const back = g.bot.simWalk(start.x, start.z, { run: true, hop: false, maxSteps: 80 });
    assert(!push.reached && back.reached && (push.x - sx) * nx + (push.z - sz) * nz < limit, 'stuck at chair');
    m.remove(chair);
    return { results, walk, push, back };
  });
  await check('controls and recovery', () => {
    const { x, y, z } = spot;
    g.bot.teleport(x - 0.73, z);
    aim(1, 0, 0.75);
    step(30);
    m.place(ball, vec(x, y + 0.113, z));
    step(4);
    const tap = () => {
      g.bot.press('mount');
      m.update(1 / 60);
    };
    tap();
    step(28);
    tap();
    step(26);
    tap();
    step(4);
    const juggle = ball.touches;
    assert(juggle === 3 && keeps.filter((k) => k === 'props:juggle').length === 1, 'keep-ups ' + juggle);
    step(58);
    assert(ball.touches === 0, 'ground did not reset keep-ups');
    m.place(ball, vec(x, y + 0.115, z));
    aim(1, 0, 0.16);
    step(6);
    g.input.setVirtual('mount', true);
    for (let i = 0; i < 52; i++) {
      step();
      m.update(1 / 60);
    }
    g.input.setVirtual('mount', false);
    m.update(1 / 60);
    const charged = ball.velocity.x;
    assert(charged > 26, 'failed charged shot ' + charged);
    step(18);
    m.place(ball, vec(x, y + 0.112, z));
    step(5);
    g.bot.press('interact');
    g.interact.update();
    assert(m.held === ball, 'E pickup');
    step(4);
    g.bot.press('interact');
    g.interact.update();
    step(2);
    assert(!m.held && ball.velocity.x > 5, 'E throw');
    m.place(ball, vec(x, y - 2, z));
    step(65);
    assert(ball.pos.distanceTo(ball.home) < 0.35 && !ball.invalid, 'reset under terrain');
    const dribble = (run) => {
      g.bot.teleport(x - 3, z);
      m.place(ball, vec(x, y + 0.113, z));
      step(12);
      let max = 0;
      for (let i = 0; i < 100; i++) {
        g.player.setWish(1, 0, run);
        step();
        max = Math.max(max, ball.velocity.x);
        if (max > 1) break;
      }
      g.player.setWish(0, 0);
      return max;
    };
    const walk = dribble(false),
      sprint = dribble(true);
    assert(walk > 2 && sprint > walk * 1.6, 'dribble ' + walk + ' ' + sprint);
    m.place(ball, vec(x, y + 0.112, z));
    g.bot.teleport(x, z, y + 0.7);
    let rise = 0;
    for (let i = 0; i < 90; i++) {
      step();
      rise = Math.max(rise, g.player.body.position.y - y);
    }
    assert(rise < 0.8 && g.player.body.position.y - y < 0.08, 'standing on ball ' + rise);
    g.bot.teleport(x - 2, z);
    step(12);
    const npc = g.physics.addCylinder(x + 3, y + 0.83, z, 0.83, 0.26, (4 << 16) | 16);
    m.place(ball, vec(x, y + 0.6, z));
    step(2);
    m.launch(ball, 15, 2, 0);
    let reflected = false;
    for (let i = 0; i < 24; i++) {
      step();
      if (ball.velocity.x < 0) reflected = true;
    }
    assert(reflected && ball.pos.x < x + 3, 'G_NPC');
    g.physics.remove(npc);
    m.reset(ball);
    return { juggle, charged, walk, sprint, rise, reflected };
  });
  await check('bucket', () => {
    const { x, y, z } = spot;
    g.bot.teleport(x - 0.84, z);
    aim(1, 0);
    const b = m.spawn('bucket', x, y + 0.178, z);
    step(36);
    assert(m.pickUp(b), 'bucket pickup');
    step(6);
    assert(m.throwHeld(), 'bucket throw');
    const start = fx.length;
    step(115);
    assert(b.pos.x > x + 2 && fx.slice(start).includes('clang'), 'no bucket clatter');
    m.remove(b);
    return { thrown: true, clattered: true };
  });
  await check('walk away', () => {
    const { ox, oz } = goal;
    const at = (d) => vec(spot.x + d * ox - oz * 7, 0, spot.z + d * oz + ox * 7);
    const a = at(-42),
      b = at(42);
    g.bot.teleport(a.x, a.z);
    step(22);
    const bucket = m.spawn('bucket', a.x, ground(a.x, a.z) + 0.17, a.z);
    step(45);
    assert(bucket.body, 'bucket failed to spawn');
    const walk = g.bot.simWalk(b.x, b.z, { run: true, hop: false, maxSteps: 1000 });
    step(20);
    assert(walk.reached && !bucket.body, 'walk out of range ' + JSON.stringify(walk));
    g.bot.teleport(a.x, a.z);
    step(24);
    assert(bucket.body, 'did not wake on return');
    m.remove(bucket);
    return { metres: 84, steps: walk.steps };
  });
  await check('stress', async () => {
    const { x, y, z } = spot;
    g.bot.teleport(x, z);
    step(40);
    const pile = [];
    for (let i = 0; i < 150; i++) {
      const X = x + ((i % 15) - 7) * 0.65,
        Z = z - 4 - Math.floor(i / 15) * 0.65;
      pile.push(m.spawn('basketball', X, y + 3 + (i % 7) * 0.065, Z));
    }
    step(2);
    assert(m.stats().live >= 150, 'load ' + JSON.stringify(m.stats()));
    g.bot.look(0, 14, 7);
    g.setPaused(false);
    const frame = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < 10; i++) await frame();
    const ts = [];
    for (let i = 0; i < 45; i++) ts.push(await frame());
    g.setPaused(true);
    const info = g.renderer.info.render;
    const count = m.stats(),
      ms = (ts.at(-1) - ts[0]) / (ts.length - 1);
    const t = performance.now();
    step(120);
    const simMs = (performance.now() - t) / 120;
    step(600);
    const asleep = m.stats();
    assert(
      count.count >= 150 && count.count <= count.cap && ms > 0 && ms < 100 && simMs < 16 && asleep.sleeping > 130,
      'stress ' + JSON.stringify({ count, ms, simMs, asleep }),
    );
    const walk = g.bot.simWalk(x + 12, z, { run: true, hop: false });
    step(15);
    g.bot.teleport(26, 36);
    step(30);
    const away = m.stats();
    assert(walk.reached && pile.every((a) => !a.body) && away.stored >= 150, 'storage');
    g.bot.teleport(x, z);
    step(40);
    assert(
      pile.every((a) => a.body),
      'restore',
    );
    for (let i = 0; i < 20; i++) pile.push(m.spawn('bucket', x + 12 + i * 0.4, y + 0.5, z + 3));
    step(4);
    assert(m.stats().count === m.cap, 'tier cap');
    pile.forEach((a) => m.remove(a));
    return { count, ms, fps: 1000 / ms, simMs, calls: info.calls, triangles: info.triangles, asleep, away };
  });
  // Exercise the real browser event path in addition to deterministic steps.
  await page.evaluate(() => {
    const { x, y, z } = spot;
    g.bot.teleport(x - 0.85, z);
    aim(1, 0);
    m.place(ball, vec(x, y + 0.115, z));
    step(16);
    g.setPaused(false);
  });
  await page.waitForFunction(() => g.interact.current?.id === 'props:use', null, { timeout: 3000 });
  await page.keyboard.press('e');
  await page.waitForFunction(() => m.held === ball, null, { timeout: 3000 });
  await page.mouse.click(800, 450);
  await page.waitForFunction(() => m.held === null && ball.velocity.x > 4, null, { timeout: 3000 });
  console.log('E and click passed');
  // The game normally treats either filter as load=all. Preserve both GET
  // filters, but let load=bg use the ordinary planFirst radius in this page.
  await page.addInitScript(() => {
    const has = URLSearchParams.prototype.has;
    URLSearchParams.prototype.has = function (k, ...rest) {
      if (this.get('load') === 'bg' && (k === 'heroes' || k === 'only')) return false;
      return has.call(this, k, ...rest);
    };
  });
  await openGame(page, {
    ...params,
    load: 'bg',
    heroes: 'mess_a,food_gaza,food_fk,food_ins,food_subspot,b_dome,lt_a,lt_b,shopping_complex,sac,dominos,ah_hostel',
    q: 'low',
    props: 'debug',
  });
  await page.waitForFunction(() => window.__game.heroes.settled && window.__game.frame > 15);
  await check('background', () => {
    const g = window.__game,
      m = g.service('props');
    if (
      !m.items.some((a) => a.source === 'food_gaza:ball') ||
      !m.items.some((a) => a.source === 'mess_a:chair0') ||
      !g.ui.textContent.includes('stored')
    )
      throw Error('late markers/debug');
    const markers = {};
    const missing = [];
    g.heroes.eachMarker('prop', (mark) => {
      const kind = mark.extras.kind;
      markers[kind] = (markers[kind] ?? 0) + 1;
      const name = mark.placement + ':' + mark.name;
      const owned = kind !== 'shuttle' && kind !== 'ttball';
      if (m.items.some((a) => a.source === name) !== owned) missing.push(name);
    });
    if (missing.length) throw Error('marker mismatch ' + missing.join(', '));
    const room = g.heroes.marker('ah_hostel','spawn','player');
    const hostel = m.items.filter(a=>a.source.startsWith('ah_hostel:'));
    if (room && hostel.length) {
      const p=room.position;
      g.setPaused(true);
      g.bot.teleport(p.x,p.z,p.y);
      g.bot.simWait(2);
      m.sync();
      for(const a of hostel) {
        if(a.invalid || !a.body || a.pos.y<a.home.y-.3) throw Error('hostel placement '+a.source+' '+JSON.stringify(a.pos));
      }
    }
    return { settled: g.heroes.settled, markers,hostel:hostel.length, stats: m.stats() };
  });
  assert.deepEqual(
    logs.filter((l) => l.startsWith('[pageerror]') || l.includes('[props]') || l.includes('eachMarker(prop)')),
    [],
  );
  console.log('PASS');
} finally {
  await browser.close();
  if (logs.length) console.log([...new Set(logs)].slice(0, 10));
}
