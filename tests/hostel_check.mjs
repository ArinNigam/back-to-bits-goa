// Hostel check: the player wakes in room 217 and can walk out of the room, along the corridor, down the
// stairs, out of AH-2 onto the road, and all the way back up to the room, without getting stuck.
// Also: the room door and the entrance doors open by themselves in real time, and the light switch,
// the fan regulator and the notice board do what they say.
//
// And the layout the owner described: a washroom with a cooler in every corner tower on every floor, the stairs in
// the middle of the end wings, nothing across the courtyard, no way out of a tower or a stair hall but the door.
//
//   node tests/hostel_check.mjs            exit code 1 when anything fails
//   node tests/hostel_check.mjs full       the same with every plugin and every model loaded (slow)
//   node tests/hostel_check.mjs bg         as the first, with the models arriving while the game runs (load=bg)
import { readFileSync } from 'node:fs';
import { launch, openGame, sleep } from './lib.mjs';

const full = process.argv[2] === 'full';
const load = process.argv[2] === 'bg' ? 'bg' : 'all';
const { browser, page, logs } = await launch({ width: 1280, height: 720 });
const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};

// The route in the hostel's own frame (metres; x along the long corridor, y across, as in blender/ah_hostel.py).
// Room 217 is on the first floor of the north wing; the way down is the stair hall in the middle of the west
// wing: down its south flight, across the half landing, down the north one.
const DOWN = [
  [-0.757, 14.0], // inside the room, in front of the door
  [-0.757, 12.1], // out in the corridor
  [-26.2, 12.0], // along the corridor to its west end, where the washroom and the cooler are
  [-26.2, -0.3], // down the closed corridor of the west wing to the stair hall
  [-24.6, -0.79], // top of the upper flight
  [-20.8, -0.79], // half landing
  [-20.8, 0.79],
  [-24.7, 0.79], // bottom of the lower flight, ground floor
  [-26.2, 0.6],
  [-26.2, 12.0],
  [-2.965, 12.1], // ground-floor corridor to the entrance passage
  [-2.965, 16.2], // the passage, inside the entrance doors
  [-2.965, 19.4], // the porch
  [-2.965, 23.0], // down the porch steps
];

try {
  await page.addInitScript(() => {
    try {
      localStorage.removeItem('bgr.hostel.room');
    } catch {}
  });
  // iterate on a model that is not live yet: HOSTEL_GLB=<file> serves it in place of the live one
  if (process.env.HOSTEL_GLB) await page.route('**/models/ah_hostel.glb*', (r) => r.fulfill({ body: readFileSync(process.env.HOSTEL_GLB), contentType: 'model/gltf-binary' }));
  await openGame(page, full ? { freeze: '1' } : { freeze: '1', load, heroes: 'ah_hostel', only: 'hostel,nav,ui,audio' });
  await sleep(1200);

  // ---- 1. the game starts in the room
  const boot = await page.evaluate(() => {
    const g = window.__game;
    const hero = g.heroes.get('ah_hostel');
    const spawn = hero?.marker('spawn', 'player');
    const p = g.player.body.position;
    return {
      status: g.pluginStatus.hostel,
      service: !!g.service('hostel'),
      hero: !!hero,
      spawn: spawn ? Math.hypot(p.x - spawn.position.x, p.z - spawn.position.z) : -1,
      dy: spawn ? p.y - spawn.position.y : 99,
      grounded: g.player.body.grounded,
      zone: g.heroes.currentZone,
      scene: g.service('hostel')?.scene.state,
      plates: g.service('hostel')?.plates.length ?? 0,
    };
  });
  ok(boot.status === 'ok' && boot.service, 'hostel plugin installed', JSON.stringify(boot.status));
  ok(boot.hero && boot.spawn >= 0 && boot.spawn < 0.5 && Math.abs(boot.dy) < 0.3, 'the player starts at MK_spawn_player in room 217', `off by ${boot.spawn.toFixed(2)} m`);
  ok(boot.grounded, 'the player stands on the room floor');
  ok(boot.zone === 'ah_hostel:room217', 'the room is an interior zone', String(boot.zone));
  ok(boot.scene === 'idle', 'no wake-up scene on a test URL (?freeze)', String(boot.scene));
  ok(boot.plates >= 6, 'room number plates are drawn for the hostel and its copies', `${boot.plates} sets`);

  // ---- 2. the whole round trip, simulated (fast): room -> corridor -> stairs -> out -> road -> back
  const trip = await page.evaluate((DOWN) => {
    const g = window.__game;
    const hero = g.heroes.get('ah_hostel');
    const v = g.player.body.position.clone();
    const world = ([lx, ly]) => {
      v.set(lx, 0, -ly);
      hero.root.localToWorld(v);
      return [v.x, v.z];
    };
    const spawn = hero.marker('spawn', 'player');
    const out = { legs: [], heights: {} };
    g.setPaused(true);
    g.bot.teleport(spawn.position.x, spawn.position.z, spawn.position.y);
    // a paused game does not run the per-frame door logic: open the doors on the way by hand
    for (const d of ['DOOR_room217', 'DOOR_main_nl', 'DOOR_main_nr']) g.heroes.door('ah_hostel', d, true);
    g.bot.simWait(1.2);
    const y0 = g.player.body.position.y;
    const leg = (name, pts, tol = 0.35) => {
      const r = g.bot.simPath(pts, { tol, maxSteps: 3600 });
      out.legs.push({ name, reached: r.reached, failedAt: r.failedAt, steps: r.steps, x: r.x, y: r.y, z: r.z, dist: r.dist });
      return r.reached;
    };
    const down = DOWN.map(world);
    out.heights.room = +y0.toFixed(2);
    let fine = leg('room to corridor', down.slice(0, 2));
    fine = fine && leg('corridor to the stairs', down.slice(2, 4));
    out.heights.corridor = +g.player.body.position.y.toFixed(2);
    fine = fine && leg('down the stairs', down.slice(4, 8));
    out.heights.ground = +g.player.body.position.y.toFixed(2);
    fine = fine && leg('ground floor to the entrance', down.slice(8, 12));
    fine = fine && leg('out through the door and down the steps', down.slice(12, 14));
    out.heights.outside = +g.player.body.position.y.toFixed(2);
    // the road outside: follow the path network from the foot of the steps to a point some 25 m up the road
    const here = g.player.body.position;
    const far = world([-2.965, 46.0]);
    const road = g.nav?.nearest(far[0], far[1]) ?? null;
    const route = road ? g.nav.route(here.x, here.z, road.x, road.z) : null;
    out.road = road ? { x: +road.x.toFixed(1), z: +road.z.toFixed(1), from: +Math.hypot(road.x - here.x, road.z - here.z).toFixed(1), points: route?.length ?? 0 } : null;
    const way = route && route.length ? route.map((q) => [q.x, q.z]) : road ? [[road.x, road.z]] : [];
    if (way.length) fine = fine && leg('along the path to the road', way, 0.8);
    const there = g.player.body.position;
    out.away = +Math.hypot(there.x - down[13][0], there.z - down[13][1]).toFixed(1);
    if (way.length) fine = fine && leg('back along the road to the steps', [...way.slice(0, -1).reverse(), down[13]], 0.8);
    out.outdoors = g.heroes.currentZone;
    const back = down.slice().reverse();
    fine = fine && leg('back to the entrance', back.slice(0, 3));
    fine = fine && leg('ground floor to the stairs', back.slice(3, 6));
    fine = fine && leg('up the stairs', back.slice(6, 11));
    fine = fine && leg('corridor back to the room door', back.slice(11, 13));
    out.heights.corridorBack = +g.player.body.position.y.toFixed(2);
    fine = fine && leg('into the room', [...back.slice(13), [spawn.position.x, spawn.position.z]]);
    const p = g.player.body.position;
    out.home = { dist: +Math.hypot(p.x - spawn.position.x, p.z - spawn.position.z).toFixed(2), dy: +(p.y - spawn.position.y).toFixed(2) };
    out.fine = fine;
    for (const d of ['DOOR_room217', 'DOOR_main_nl', 'DOOR_main_nr']) g.heroes.door('ah_hostel', d, false);
    g.bot.simWait(1.5);
    g.setPaused(false);
    return out;
  }, DOWN);
  for (const l of trip.legs) ok(l.reached, `walk: ${l.name}`, l.reached ? `${(l.steps / 60).toFixed(1)} s` : `stuck at waypoint ${l.failedAt}, ${l.dist} m short, at ${l.x},${l.y},${l.z}`);
  const h = trip.heights;
  console.log('     heights', JSON.stringify(h), 'road', JSON.stringify(trip.road));
  ok(h.room - h.ground > 2.8 && h.room - h.ground < 3.5, 'the stairs go down one full floor', `${(h.room - h.ground).toFixed(2)} m`);
  ok(Math.abs(h.corridorBack - h.corridor) < 0.1, 'the stairs come back up to the same floor');
  // (with the whole game loaded another plugin's paved walkway meets the porch steps, so the drop is small)
  ok(Math.abs(h.outside - h.ground) < 0.6, 'outside, the player stands on the ground in front of the porch', `${(h.ground - h.outside).toFixed(2)} m below the ground floor`);
  // the road runs past the hostel about 10 m from the porch steps
  ok(!!trip.road && trip.away > 7, 'the player got out onto the road in front of the hostel (nav plugin)', trip.road ? `${trip.away} m from the steps, ${trip.road.points} route points` : 'nav not loaded');
  ok(trip.fine && trip.home.dist < 0.6 && Math.abs(trip.home.dy) < 0.3, 'the round trip ends back at the bed', JSON.stringify(trip.home));

  // ---- 3. in real time the doors open by themselves
  const live = await page.evaluate(async (DOWN) => {
    const g = window.__game;
    const hero = g.heroes.get('ah_hostel');
    const room = g.service('hostel').room;
    const v = g.player.body.position.clone();
    const world = ([lx, ly]) => {
      v.set(lx, 0, -ly);
      hero.root.localToWorld(v);
      return [v.x, v.z];
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const spawn = hero.marker('spawn', 'player');
    const out = {};
    g.bot.teleport(spawn.position.x, spawn.position.z, spawn.position.y);
    await wait(400);
    out.doorShutBefore = !room.doorOpen;
    const a = world(DOWN[0]);
    const b = world(DOWN[1]);
    out.toDoor = await g.bot.walkTo(a[0], a[1], { tol: 0.3, timeout: 8 });
    out.throughDoor = await g.bot.walkTo(b[0], b[1], { tol: 0.35, timeout: 10 });
    out.doorOpened = room.doorOpen;
    out.zoneCorridor = g.heroes.currentZone;
    // the entrance: from inside the passage out to the porch
    const floorY = spawn.position.y - 3.15;
    const c = world(DOWN[11]);
    const d = world(DOWN[12]);
    g.bot.teleport(c[0], c[1], floorY);
    await wait(500);
    out.throughEntrance = await g.bot.walkTo(d[0], d[1], { tol: 0.4, timeout: 12 });
    await wait(300);
    out.fps = Math.round(g.fps);
    return out;
  }, DOWN);
  ok(live.doorShutBefore, 'the room door starts shut');
  ok(live.toDoor && live.throughDoor && live.doorOpened, 'real time: walking into the room door pushes it open', JSON.stringify(live));
  ok(live.throughEntrance, 'real time: the entrance doors open as the player walks out');

  // ---- 4. the switches really switch; the notice board is a card
  const use = await page.evaluate(async () => {
    const g = window.__game;
    const hero = g.heroes.get('ah_hostel');
    const room = g.service('hostel').room;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const spawn = hero.marker('spawn', 'player');
    const out = {};
    let card = null;
    g.events.onAny('card', (c) => (card = c));
    const sfx = [];
    g.events.onAny('sfx', (s) => sfx.push(s.name));
    // stand half a metre from a marker, on the side the spawn point is on, facing it, and press E
    const press = async (name, y = spawn.position.y) => {
      const m = hero.marker('hostel', name);
      if (!m) return 'no marker';
      const dx = spawn.position.x - m.position.x;
      const dz = spawn.position.z - m.position.z;
      const d = Math.hypot(dx, dz) || 1;
      const reach = Math.min(0.55, d);
      g.bot.teleport(m.position.x + (dx / d) * reach, m.position.z + (dz / d) * reach, y, Math.atan2(-dx, -dz));
      await wait(350);
      const cur = g.interact.current?.id ?? null;
      g.bot.press('interact');
      await wait(250);
      return cur;
    };
    const tube = hero.marker('light', 'tube217');
    out.lightBefore = room.state.light;
    out.switchHint = await press('switch');
    out.lightAfter = room.state.light;
    out.lampGone = tube.position.y < -1000;
    await press('switch');
    out.lightBack = room.state.light && tube.position.y > 0;
    out.fanBefore = room.state.fan;
    out.regulatorHint = await press('regulator');
    out.fanAfter = room.state.fan;
    await wait(1500);
    out.fanSpeed = +room.fanSpeed.toFixed(1);
    room.setFan(2);
    // the notice board is out in the corridor: come at it from the corridor side
    const n = hero.marker('hostel', 'notice');
    const q = n.position.clone().sub(spawn.position).setY(0).normalize();
    g.bot.teleport(n.position.x + q.x * 0.6, n.position.z + q.z * 0.6, spawn.position.y, Math.atan2(-q.x, -q.z));
    await wait(350);
    out.noticeHint = g.interact.current?.id ?? null;
    g.bot.press('interact');
    await wait(300);
    out.card = card ? { title: card.title, lines: card.lines?.length ?? 0, kind: card.kind } : null;
    out.sfx = sfx;
    g.input.press('pause');
    return out;
  });
  ok(use.switchHint === 'hostel:switch' && use.lightBefore === true && use.lightAfter === false && use.lampGone, 'the light switch turns the tube light off', JSON.stringify({ hint: use.switchHint, lampGone: use.lampGone }));
  ok(use.lightBack, 'and on again');
  ok(use.regulatorHint === 'hostel:regulator' && use.fanAfter === (use.fanBefore + 1) % 4, 'the regulator changes the fan speed', `${use.fanBefore} -> ${use.fanAfter}, ${use.fanSpeed} rad/s`);
  ok(use.noticeHint === 'hostel:notice' && use.card && use.card.lines >= 5 && use.card.kind === 'notice', 'the notice board opens a card', JSON.stringify(use.card));
  ok(use.sfx.includes('switch'), 'the switches click (sfx event)', use.sfx.join(','));

  // ---- 5. the layout, simulated
  const plan = await page.evaluate(() => {
    const g = window.__game;
    const hero = g.heroes.get('ah_hostel');
    const root = hero.root;
    const v = g.player.body.position.clone();
    const base = root.position.y;
    const F = [0.45, 3.6, 6.75];
    const world = ([lx, ly]) => (v.set(lx, 0, -ly), root.localToWorld(v), [v.x, v.z]);
    const local = (p) => (v.set(p.x, p.y, p.z), root.worldToLocal(v), [v.x, -v.z, v.y]);
    const me = () => local(g.player.body.position);
    const put = (x, y, z) => (g.bot.teleport(...world([x, y]), base + z + 0.03), g.bot.simWait(0.25));
    const go = (pts, max = 1500) => g.bot.simPath(pts.map(world), { tol: 0.35, maxSteps: max });
    const f2 = (a) => a.map((n) => +n.toFixed(2));
    const out = { legs: [], towers: [], leaks: [], copies: [] };
    const openMain = () => ['DOOR_main_nl', 'DOOR_main_nr'].forEach((d) => g.heroes.door('ah_hostel', d, true));
    // the game works out the zone every 0.2 s of running time: let that pass, then open the entrance again,
    // whose doors shut by themselves while nobody is near
    const look = () => {
      g.setPaused(false);
      for (let i = 0; i < 15; i++) g.advance(1 / 60);
      g.setPaused(true);
      openMain();
    };
    const leg = (name, pts) => {
      const r = go(pts, 3600);
      out.legs.push({ name, ok: r.reached, at: f2(me()), failedAt: r.failedAt });
    };
    g.setPaused(true);
    openMain();

    // from the door of 217 to the nearest corner washroom, in and out again
    put(-0.757, 12.1, F[1]);
    leg('217 to the corner washroom', [[-26.0, 12.0], [-28.4, 12.4], [-29.9, 14.6]]);
    look();
    out.zone = g.heroes.currentZone;
    leg('and out again', [[-28.4, 12.4], [-26.0, 12.0], [-0.757, 12.1]]);

    // to the stairs, down, across the courtyard past the common-room door and out through the main entrance
    leg('217 down the stairs, over the courtyard, past the common room, out of the entrance', [
      [-26.2, 12.0], [-26.2, -0.3], [-24.6, -0.79], [-20.8, -0.79], [-20.8, 0.79], [-24.7, 0.79], [-26.2, 0.6], [-26.2, 12.0],
      [-14.75, 12.0], [-14.75, 9.0], [-9.6, 7.6], [-4.6, 5.0], [-4.6, -2.4], [-4.6, 6.4], [-2.965, 8.4], [-2.965, 12.1], [-2.965, 16.2], [-2.965, 19.4], [-2.965, 23.0],
    ]);
    // all the way up to the top floor and down again, in both halls
    for (const s of [-1, 1]) {
      const up = [[s * 24.7, -s * 0.79], [s * 20.8, -s * 0.79], [s * 20.8, s * 0.79], [s * 24.6, s * 0.79], [s * 26.2, 0]];
      put(s * 26.2, 0, F[0]);
      leg(`${s < 0 ? 'west' : 'east'} stairs, ground to top`, [...up, ...up]);
      out[s < 0 ? 'topW' : 'topE'] = +(me()[2] - F[2]).toFixed(2);
      const down = up.slice(0, 4).reverse();
      leg(`${s < 0 ? 'west' : 'east'} stairs, top to ground`, [...down, [s * 26.2, 0], ...down, [s * 26.2, 0]]);
      out[s < 0 ? 'lowW' : 'lowE'] = +(me()[2] - F[0]).toFixed(2);
    }
    // straight across the courtyard, court to far lawn, on both sides of the common room
    for (const y of [6.3, -6.4]) {
      put(-14.0, y, 0.15);
      leg(`straight across the courtyard at y ${y}`, [[12.0, y]]);
    }
    put(-2.965, 12.1, F[0]);
    leg('from the entrance passage along the path to the far passage', [[-2.965, 8.4], [-4.6, 6.4], [-4.6, -7.9], [-2.965, -8.6], [-2.965, -12.1]]);

    // nothing left of the old wing: rays along the courtyard at the height of every floor, and nothing to stand on
    out.rays = [];
    for (const z of [F[0] + 1, F[1] + 0.3, F[1] + 1.2, F[2] + 0.3, F[2] + 1.2]) {
      for (const y of [-10.2, -8, -6.2, -3, 0, 3, 6.2, 8, 10.2]) {
        if (z < F[1] && Math.abs(y) < 5) continue; // the common room is there
        const [ax, az] = world([-9.5, y]);
        const [bx, bz] = world([8.5, y]);
        const L = Math.hypot(bx - ax, bz - az);
        const hit = g.physics.raycast(ax, base + z, az, (bx - ax) / L, 0, (bz - az) / L, L);
        if (hit) out.rays.push([z, y]);
      }
    }
    out.stand = 0;
    for (let x = -9; x <= 8; x += 0.5) {
      for (let y = -10; y <= 10; y += 1) {
        const [wx, wz] = world([x, y]);
        const h = g.physics.groundBelow(wx, base + 9.5, wz, 14);
        out.stand = Math.max(out.stand, h === null ? -99 : h - base);
      }
    }

    // every tower, every floor: walk in, the zone, the cooler, and no way out but the door
    const coolers = hero.markersOf('hostel').filter((m) => m.name.startsWith('cooler')).map((m) => local(m.position));
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      for (let i = 0; i < 3; i++) {
        const t = { at: `${sy > 0 ? 'n' : 's'}${sx > 0 ? 'e' : 'w'}${i}` };
        put(sx * 25.6, sy * 11.6, F[i]);
        t.inside = go([[sx * 28.4, sy * 12.4], [sx * 29.9, sy * 14.6]]).reached;
        look();
        t.zone = /:wash/.test(String(g.heroes.currentZone));
        t.level = +(me()[2] - F[i]).toFixed(2);
        const near = coolers.filter((c) => Math.abs(c[2] - F[i] - 1) < 0.6).map((c) => Math.hypot(c[0] - sx * 27.45, c[1] - sy * 12.4));
        t.cooler = near.length ? +Math.min(...near).toFixed(2) : null;
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 + 0.2;
          put(sx * 29.9, sy * 14.8, F[i]);
          for (let j = 0; j < 2; j++) {
            g.player.queueJump();
            g.bot.simWalk(...world([sx * 29.9 + Math.cos(a) * 9, sy * 14.8 + Math.sin(a) * 9]), { tol: 0.3, maxSteps: 75 });
          }
          const p = me();
          const ax = p[0] * sx;
          const ay = p[1] * sy;
          const room = ax > 27.5 && ax < 33.1 && ay > 11.7 && ay < 18.6;
          const door = ax <= 27.5 && ax > 20 && ay < 13.05 && ay > 0;
          if (!(room || door) || p[2] < F[i] - 0.1 || p[2] > F[i] + 1.5) out.leaks.push([t.at, +a.toFixed(1), ...f2(p)]);
        }
        t.back = (put(sx * 29.9, sy * 14.6, F[i]), go([[sx * 28.4, sy * 12.4], [sx * 25.6, sy * 11.6]]).reached);
        out.towers.push(t);
      }
      // the stair hall of this side: at the windows of both half landings, at the guard on top, at the side walls
      if (sy < 0) continue;
      for (const [x, y, z] of [[20.8, 0, F[0] + 1.575], [20.8, 0, F[1] + 1.575], [24.5, -0.79, F[2]], [24.5, 0.79, F[2]], [24.5, 0, F[1]]]) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          put(sx * x, sx * y, z);
          for (let j = 0; j < 3; j++) {
            g.player.queueJump();
            g.bot.simWalk(...world([sx * x + Math.cos(a) * 7, sx * y + Math.sin(a) * 7]), { tol: 0.3, maxSteps: 60 });
          }
          const p = me();
          const ax = p[0] * sx;
          const hall = ax > 20.05 && ax <= 25.3 && Math.abs(p[1]) < 1.5;
          const corridor = ax > 25.1 && ax < 27.4 && Math.abs(p[1]) < 12;
          if (!(hall || corridor) || p[2] < F[0] - 0.1) out.leaks.push([`stairs ${sx}`, x, y, +a.toFixed(1), ...f2(p)]);
        }
      }
    }

    // the five copies: the washroom doorways are shut
    const shut = hero.markersOf('shut').filter((m) => m.name.startsWith('wash') && m.placement !== 'ah_hostel');
    out.shut = shut.length;
    const seen = {};
    for (const m of shut) {
      const n = (seen[m.placement] = (seen[m.placement] ?? 0) + 1);
      if (n % 5 !== 1) continue; // three of the twelve in every copy
      const c = g.heroes.frameOf(m.placement);
      const p = m.position.clone().applyMatrix4(c.clone().invert());
      const s = Math.sign(p.x);
      const at = (dx) => m.position.clone().set(p.x + s * dx, p.y - 1.05, p.z).applyMatrix4(c);
      const a = at(-1.2);
      const b = at(1.5);
      g.bot.teleport(a.x, a.z, a.y);
      g.bot.simWait(0.3);
      const r = g.bot.simWalk(b.x, b.z, { tol: 0.3, maxSteps: 200 });
      out.copies.push({ id: `${m.placement}:${m.name}`, held: !r.reached });
    }
    out.halls = hero.markersOf('zone').filter((m) => /^st[ew]$/.test(m.name)).length;
    for (const d of ['DOOR_main_nl', 'DOOR_main_nr']) g.heroes.door('ah_hostel', d, false);
    const spawn = hero.marker('spawn', 'player');
    g.bot.teleport(spawn.position.x, spawn.position.z, spawn.position.y);
    g.bot.simWait(0.5);
    g.setPaused(false);
    return out;
  });
  for (const l of plan.legs) ok(l.ok, `layout: ${l.name}`, l.ok ? '' : `waypoint ${l.failedAt}, at ${l.at}`);
  ok(/:wash1nw/.test(String(plan.zone)), 'the corner room nearest to 217 is a washroom', String(plan.zone));
  ok([plan.topW, plan.topE, plan.lowW, plan.lowE].every((d) => Math.abs(d) < 0.12), 'both stair halls serve all three floors', JSON.stringify([plan.topW, plan.topE, plan.lowW, plan.lowE]));
  ok(plan.rays.length === 0, 'the courtyard is open from the court to the far lawn at the height of every floor', JSON.stringify(plan.rays));
  ok(plan.stand > 0 && plan.stand < 3.6, 'nothing to stand on upstairs in the courtyard', `highest ${plan.stand.toFixed(2)} m`);
  const badT = plan.towers.filter((t) => !(t.inside && t.back && t.zone && Math.abs(t.level) < 0.08 && t.cooler !== null && t.cooler <= 3));
  ok(plan.towers.length === 12 && !badT.length, 'every corner tower has a washroom on every floor, with a cooler within 3 m of its entrance', badT.length ? JSON.stringify(badT) : `cooler ${Math.max(...plan.towers.map((t) => t.cooler))} m at most`);
  ok(plan.leaks.length === 0, 'no way out of a washroom or a stair hall through a wall or a window (200 tries)', JSON.stringify(plan.leaks.slice(0, 5)));
  ok(plan.shut === 60 && plan.copies.length === 15 && plan.copies.every((c) => c.held), 'the other five hostels: the washroom doors are shut and hold', `${plan.shut} doors, ${plan.copies.length} tried ${JSON.stringify(plan.copies.filter((c) => !c.held))}`);

  const perf = await page.evaluate(() => {
    const g = window.__game;
    const i = g.renderer.info.render;
    return { fps: Math.round(g.fps), calls: i.calls, tris: i.triangles };
  });
  console.log(`     fps ${perf.fps}, draw calls ${perf.calls}, triangles ${perf.tris}`);
  const errors = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]'));
  ok(errors.length === 0, 'no errors in the console', errors.slice(0, 4).join(' | '));
} catch (err) {
  ok(false, 'the check ran to the end', String(err));
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 20).join('\n'));
  await browser.close();
}
console.log(fails.length ? `\nFAILED (${fails.length}): ${fails.join('; ')}` : '\nhostel check passed');
process.exit(fails.length ? 1 : 0);
