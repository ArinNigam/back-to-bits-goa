// Common room check (AH-2): the player walks from room 217 down to the courtyard and in through the double door,
// sits on the mattress and gets up, plays a point of table tennis; at 22:30 the wingies are there, each on a seat
// or on the floor and none inside the furniture; at 10:00 it is empty; the other hostels' doors stay shut.
//
//   node tests/common_room_check.mjs           exit code 1 when anything fails
//   node tests/common_room_check.mjs shots     the same, and writes screenshots/common_room_*.png
//   node tests/common_room_check.mjs only-shots [dir] [name]
//   node tests/common_room_check.mjs full      the same as the first with every plugin and model, loading as in the real game
import { statSync, existsSync, readFileSync } from 'node:fs';
import { launch, openGame, sleep } from './lib.mjs';

const mode = process.argv[2] ?? '';
const shotDir = process.argv[3] ?? 'screenshots';
const { browser, page, logs } = await launch({ width: 1600, height: 900 });
const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};

// the hostel's own frame, as in tests/hostel_check.mjs
const TO_COMMON = [
  [-0.757, 14.0], [-0.757, 12.1], // room 217, corridor
  [-26.2, 12.0], [-26.2, -0.3], [-24.6, -0.79], [-20.8, -0.79], [-20.8, 0.79], [-24.7, 0.79], [-26.2, 0.6], // down the west stairs
  [-26.2, 12.0], [-2.965, 12.1], // the ground-floor corridor to the entrance passage
  [-2.965, 8.4], [-4.6, 6.4], [-4.6, -2.4], // down the path to the doors
];
// everything below is in the room's own frame (x 9.6..19.4), as in common_room() of blender/ah_hostel.py: the room
// was moved in one piece, and `dx` (read off the table) says where it stands in the hostel
const INSIDE = [[9.7, -2.4], [11.2, -2.4]];

/** in the page: helpers shared by the steps */
const install = () => {
  const g = window.__game;
  const hero = g.heroes.get('ah_hostel');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const v = g.player.body.position.clone();
  const dx = hero.root.worldToLocal(hero.marker('common', 'table').position.clone()).x - 14.3;
  window.__cr = {
    wait,
    room: g.service('hostel').common,
    dx,
    hostel: ([lx, ly]) => (v.set(lx, 0, -ly), hero.root.localToWorld(v), [v.x, v.z]),
    world: ([lx, ly]) => (v.set(lx + dx, 0, -ly), hero.root.localToWorld(v), [v.x, v.z]),
    local: (p) => (v.set(p.x, p.y, p.z), hero.root.worldToLocal(v), [v.x - dx, -v.z]),
    mk: (n) => hero.marker('common', n),
    floor: hero.marker('common', 'tt_w').position.y,
    /** a fixed camera: model-frame x, y, height above the room's floor, looking at the same */
    cam: (a, b, fov = 62) => {
      const [ax, az] = window.__cr.world(a);
      const [bx, bz] = window.__cr.world(b);
      const f = window.__cr.floor;
      g.follow.override = (c) => {
        c.position.set(ax, f + a[2], az);
        c.lookAt(bx, f + b[2], bz);
        if (c.fov !== fov) (c.fov = fov), c.updateProjectionMatrix();
      };
    },
    put: (x, y, lookX, lookY) => {
      const [wx, wz] = window.__cr.world([x, y]);
      const [lx, lz] = window.__cr.world([lookX, lookY]);
      g.bot.teleport(wx, wz, window.__cr.floor, Math.atan2(lx - wx, lz - wz));
      g.follow.snapBehind(Math.atan2(lx - wx, lz - wz));
    },
    perf: () => {
      const i = g.renderer.info.render;
      return { fps: Math.round(g.fps), calls: i.calls, tris: i.triangles };
    },
  };
};

const shoot = async (name, { t, player, cam, act }) => {
  if (process.argv[4] && process.argv[4] !== name) return;
  await page.evaluate(({ t, player, cam, act }) => {
    const c = window.__cr;
    const g = window.__game;
    g.env.hours = t;
    c.put(...player);
    if (cam) c.cam(...cam);
    else g.follow.override = null;
    if (act === 'sit') setTimeout(() => c.room.sit(), 500);
    if (act === 'tt') setTimeout(() => (c.room.play(), (c.room.tt.autopilot = 'win')), 500);
  }, { t, player, cam, act });
  await sleep(2600);
  await page.screenshot({ path: `${shotDir}/common_room_${name}.png` });
  console.log(`     ${shotDir}/common_room_${name}.png`, JSON.stringify(await page.evaluate(() => window.__cr.perf())));
};

try {
  // iterate on a model that is not live yet: HOSTEL_GLB=<file> serves it in place of the live one
  if (process.env.HOSTEL_GLB) await page.route('**/models/ah_hostel.glb*', (r) => r.fulfill({ body: readFileSync(process.env.HOSTEL_GLB), contentType: 'model/gltf-binary' }));
  await openGame(page, mode === 'full' ? { freeze: '1', t: '10', load: 'bg' } : { freeze: '1', t: '10', heroes: 'ah_hostel', only: 'hostel,nav,ui,audio,npc,sac,vegetation' });
  if (mode === 'full') await page.waitForFunction(() => window.__game.service('sac') && window.__game.service('hostel'), null, { timeout: 60000 });
  await sleep(1000);
  const boot = await page.evaluate(() => ({ status: window.__game.pluginStatus, common: !!window.__game.service('hostel')?.common, live: window.__game.service('hostel')?.common?.live }));
  ok(boot.common, 'the common room is there', JSON.stringify(boot.status.hostel));
  ok(boot.live === false, 'in room 217 nothing of it is built or drawn yet');
  await page.evaluate(install);

  if (mode !== 'only-shots') {
    // ---- 1. on foot from room 217 into the room (simulated), and the doors by themselves in real time
    const walk = await page.evaluate(async ({ TO_COMMON, INSIDE }) => {
      const g = window.__game;
      const c = window.__cr;
      const out = { legs: [] };
      const spawn = g.heroes.get('ah_hostel').marker('spawn', 'player');
      g.setPaused(true);
      g.bot.teleport(spawn.position.x, spawn.position.z, spawn.position.y);
      g.heroes.door('ah_hostel', 'DOOR_room217', true);
      g.bot.simWait(1.2);
      const r = g.bot.simPath(TO_COMMON.map(c.hostel), { tol: 0.35 });
      out.legs.push(['from room 217 to the common-room door', r.reached, `${(r.steps / 60).toFixed(0)} s, waypoint ${r.failedAt}, at ${c.local(r).map((n) => n.toFixed(2))}, ${r.dist} m short`]);
      const shut = g.bot.simPath(INSIDE.map(c.world), { tol: 0.35, maxSteps: 240 });
      out.shutHolds = !shut.reached;
      g.heroes.door('ah_hostel', 'DOOR_room217', false);
      const [sx, sz] = c.world([8.0, -2.4]);
      g.bot.teleport(sx, sz, c.floor - 0.28);
      g.setPaused(false);
      await c.wait(1300);
      const pts = INSIDE.map(c.world);
      out.legs.push(['in through the double door, which opens by itself', (await g.bot.walkTo(...pts[0], { tol: 0.35, timeout: 9 })) && (await g.bot.walkTo(...pts[1], { tol: 0.35, timeout: 6 })), '']);
      await c.wait(500);
      out.zone = g.heroes.currentZone;
      out.dy = g.player.body.position.y - c.floor;
      out.lightsNoon = c.room.lights;
      // right round the table between it and the walls, and past the desk: nowhere to get stuck
      const round = [[11.2, -2.4], [14.3, -2.6], [16.9, -1.8], [16.6, 1.3], [15.9, 1.5], [12.4, 1.3], [11.8, -1.2], [11.2, -2.4]];
      g.setPaused(true);
      const loop = g.bot.simPath(round.map(c.world), { tol: 0.35, maxSteps: 900, hop: false });
      out.legs.push(['round the table and back to the door', loop.reached, `waypoint ${loop.failedAt} at ${c.local(loop).map((n) => n.toFixed(2))}`]);
      // push into the windows and corners, jumping: the player must still be inside
      out.escaped = [];
      for (const [name, from, to] of [
        ['north window', [14.0, 1.6], [14.95, 9]], ['south window', [12.3, -2.6], [12.3, -9]], ['east wall', [16.6, -1.5], [24, -1.5]],
        ['over the mattress', [17.6, 1.6], [22, 7]], ['over the desk', [11.4, 2.0], [6, 5]], ['over the TV', [17.2, -2.6], [17.2, -9]],
      ]) {
        const a = c.world(from);
        const b = c.world(to);
        g.bot.teleport(a[0], a[1], c.floor);
        for (let k = 0; k < 4; k++) {
          g.player.queueJump();
          g.bot.simWalk(b[0], b[1], { tol: 0.3, maxSteps: 70 });
        }
        const [lx, ly] = c.local(g.player.body.position);
        const y = g.player.body.position.y - c.floor;
        if (lx < 9.6 || lx > 19.4 || ly < -4.4 || ly > 4.6 || y < -0.1 || y > 2) out.escaped.push(`${name}: ${lx.toFixed(2)},${ly.toFixed(2)},${y.toFixed(2)}`);
        // and can walk away from there
        const back = c.world([16.7, -1.6]);
        const free = g.bot.simPath([...(lx < 13 ? [c.world([11.7, ly > 0 ? 1.6 : -2.2]), c.world([12.4, -2.0])] : ly > 1 ? [c.world([16.7, 1.4])] : []), back], { tol: 0.45, maxSteps: 700 });
        if (!free.reached) out.escaped.push(`${name}: stuck at ${c.local(free).map((n) => n.toFixed(2))}`);
      }
      g.setPaused(false);
      return out;
    }, { TO_COMMON, INSIDE });
    for (const [n, good, d] of walk.legs) ok(good, `walk: ${n}`, d);
    ok(walk.shutHolds, 'the shut door holds while nobody opens it');
    ok(walk.zone === 'ah_hostel:common' && Math.abs(walk.dy) < 0.08, 'inside: the zone and the floor are right', `${walk.zone}, ${walk.dy.toFixed(2)} m`);
    ok(walk.escaped.length === 0, 'no way out through a window, no corner to get stuck in', walk.escaped.join(' | '));

    // ---- 2. by day it is quiet; mattress, TV, carrom, table tennis
    const day = await page.evaluate(async () => {
      const g = window.__game;
      const c = window.__cr;
      const out = { toasts: [] };
      g.events.on('toast', (t) => out.toasts.push(t.text));
      const at = async (x, y, lx, ly) => {
        c.put(x, y, lx, ly);
        await c.wait(700);
        return g.interact.current ? { id: g.interact.current.id, label: typeof g.interact.current.label === 'function' ? g.interact.current.label() : g.interact.current.label } : null;
      };
      out.people = c.room.people.filter((p) => p.h).length;
      await at(12.4, -2.4, 16, -1);
      await c.wait(1500);
      out.perf = c.perf();
      // sit and get up
      out.mat = await at(16.75, 2.3, 18.0, 2.4); // from the west; the player's place is on the far side
      g.bot.press('interact');
      await c.wait(1100);
      const seat = c.mk('player').position;
      const p = g.player.body.position;
      out.sat = { mode: g.player.mode, off: Math.hypot(p.x - seat.x, p.z - seat.z), seated: c.room.seated };
      const hips = g.player.avatar?.bones.get('Hips');
      if (hips) out.sat.hips = hips.getWorldPosition(seat.clone()).y - seat.y;
      g.bot.press('jump');
      await c.wait(600);
      out.up = { mode: g.player.mode, seated: c.room.seated };
      const free = c.world([16.7, 1.4]);
      out.walked = await g.bot.walkTo(free[0], free[1], { tol: 0.4, timeout: 6 });
      out.tv = await at(17.2, -2.9, 17.2, -4);
      g.bot.press('interact');
      await c.wait(300);
      out.carrom = await at(14.75, 1.75, 14.75, 2.6);
      g.bot.press('interact');
      await c.wait(400);
      out.shot = { shots: c.room.shots, moving: c.room.carrom.moving };
      // table tennis from the west end
      out.tt = await at(12.35, 0.1, 14, 0);
      g.bot.press('interact');
      await c.wait(500);
      const t = c.room.tt;
      out.game = { started: c.room.playing };
      if (t) {
        t.autopilot = 'win';
        const until = performance.now() + 22000;
        while (performance.now() < until && t.stats.points < 1) await c.wait(200);
        out.game.points = t.stats.points;
        out.game.hits = t.stats.hits;
        out.game.score = { ...t.score };
        const sess = g.service('sac-session') ?? c.room.session;
        out.game.shared = c.room.session === g.service('sac-session');
        t.autopilot = null;
        sess.stop();
        await c.wait(500);
        out.game.over = !c.room.playing && g.player.mode === 'foot';
        out.game.zone = g.heroes.currentZone;
      }
      return out;
    });
    ok(day.people === 0, 'at 10:00 nobody is there', `${day.people}`);
    console.log(`     inside by day: ${JSON.stringify(day.perf)}`);
    ok(day.mat?.id === 'hostel:common:mattress' && day.sat.mode === 'seated' && day.sat.off < 0.3, 'sits on the mattress', JSON.stringify([day.mat, day.sat]));
    ok(day.sat.hips > 0.05 && day.sat.hips < 0.3, 'the hips are on it, not in it or above it', `${day.sat.hips?.toFixed(2)} m`);
    ok(day.up.mode === 'foot' && !day.up.seated && day.walked, 'and gets up and walks off');
    ok(day.tv?.id === 'hostel:common:tv' && day.toasts.length >= 1, 'the TV answers', JSON.stringify([day.tv, day.toasts]));
    ok(day.carrom?.id === 'hostel:common:carrom' && day.shot.shots === 1, 'a shot at carrom', JSON.stringify([day.carrom, day.shot]));
    ok(day.tt?.id === 'hostel:common:tt' && day.game.started, 'table tennis starts', JSON.stringify(day.tt));
    ok(day.game.points >= 1 && day.game.over, 'a point is played, and the game can be left', JSON.stringify(day.game));

    // ---- 3. 22:30
    const night = await page.evaluate(async () => {
      const g = window.__game;
      const c = window.__cr;
      const out = {};
      g.env.hours = 22.5;
      c.put(12.0, -2.9, 16, 0);
      await c.wait(3500);
      const RAY = 0xffff0001;
      void RAY;
      out.lights = c.room.lights;
      out.tv = c.room.tvOn;
      out.people = c.room.people.map((p) => {
        if (!p.h) return { who: p.who, here: false };
        const a = p.h.figure?.avatar;
        const hip = a?.bones.get('Hips')?.getWorldPosition(p.m.position.clone());
        const foot = ['LeftFoot', 'RightFoot'].map((b) => a?.bones.get(b)?.getWorldPosition(p.m.position.clone()).y - c.floor);
        const [lx, ly] = c.local(p.h.pos ?? p.m.position);
        // furniture as boxes in the model's frame: x0,x1,y0,y1
        const solid = { table: [12.93, 15.67, -0.77, 0.77], carrom: [14.3, 15.2, 2.17, 3.07], desk: [9.6, 10.25, 2.15, 3.4], tv: [16.7, 17.7, -4.4, -3.95] };
        const inIt = Object.entries(solid).filter(([, b]) => lx > b[0] - 0.12 && lx < b[1] + 0.12 && ly > b[2] - 0.12 && ly < b[3] + 0.12).map((e) => e[0]);
        const inside = lx > 9.8 && lx < 19.25 && ly > -4.25 && ly < 4.25;
        const onMat = lx > 17.13 && lx < 19.14 && ly > 1.95 && ly < 3.8;
        return { who: p.who, here: true, name: p.h.name, sits: p.sits, hip: hip ? +(hip.y - c.floor).toFixed(2) : null, foot: foot.map((f) => +f.toFixed(2)), at: [+lx.toFixed(2), +ly.toFixed(2)], inIt, inside, onMat };
      });
      out.perf = c.perf();
      // someone answers
      let said = null;
      g.events.on('say', (s) => (said = s));
      c.put(15.4, 1.35, 18.1, 2.9);
      await c.wait(500);
      const seat = c.mk('cards_a').position;
      const p = c.world([16.85, 2.6]);
      g.bot.teleport(p[0], p[1], c.floor, Math.atan2(seat.x - p[0], seat.z - p[1]));
      await c.wait(700);
      out.prompt = g.interact.current ? { id: g.interact.current.id } : null;
      const talk = c.room.people.find((q) => q.who === 'striker');
      const s = c.world([13.3, 2.3]);
      g.bot.teleport(s[0], s[1], c.floor, Math.atan2(talk.m.position.x - s[0], talk.m.position.z - s[1]));
      await c.wait(700);
      out.talkPrompt = g.interact.current?.id ?? null;
      g.bot.press('interact');
      await c.wait(400);
      out.said = said ? { who: said.who, text: said.text } : null;
      return out;
    });
    const here = night.people.filter((p) => p.here);
    ok(here.length >= 4 && here.length <= 6, 'at 22:30 the wingies are there', `${here.length}`);
    for (const p of here) {
      const good = p.inside && !p.inIt.length && (p.sits ? p.onMat && p.hip > 0.15 && p.hip < 0.45 : Math.min(...p.foot) > -0.03 && Math.min(...p.foot) < 0.16 && p.hip > 0.7);
      ok(good, `${p.who}: ${p.sits ? 'on the mattress' : 'on the floor'}, clear of the furniture`, JSON.stringify(p));
    }
    ok(night.lights && night.tv, 'tube lights and TV are on');
    ok(!!night.said, 'a wingie answers', JSON.stringify([night.talkPrompt, night.said]));
    console.log(`     inside by night: ${JSON.stringify(night.perf)}  prompt at the mattress: ${JSON.stringify(night.prompt)}`);

    // ---- 4. empty again in the morning; the copies stay shut
    const rest = await page.evaluate(async () => {
      const g = window.__game;
      const c = window.__cr;
      const out = { copies: [] };
      g.env.hours = 10;
      await c.wait(900);
      out.morning = c.room.people.filter((p) => p.h).length;
      const toasts = [];
      g.events.on('toast', (t) => toasts.push(t.text));
      const hero = g.heroes.get('ah_hostel');
      for (const m of hero.markersOf('shut').filter((q) => q.name === 'common_l' && q.placement !== 'ah_hostel')) {
        // the courtyard side is where the plugin's markers look back from: 1.1 m west of the leaf in the copy's own frame
        const w = m.position.clone();
        const out1 = w.clone().set(-1, 0, 0).applyQuaternion(m.quaternion).setY(0).normalize();
        const tries = [out1, out1.clone().negate()].map((d) => {
          const y = g.physics.groundBelow(w.x + d.x * 1.1, w.y, w.z + d.z * 1.1, 4) ?? -99;
          return { d, y };
        }).sort((a, b) => a.y - b.y);
        const from = tries[0];
        g.setPaused(true);
        g.bot.teleport(w.x + from.d.x * 1.1, w.z + from.d.z * 1.1, from.y, Math.atan2(-from.d.x, -from.d.z));
        g.bot.simWait(0.4);
        const r = g.bot.simWalk(w.x - from.d.x * 1.2, w.z - from.d.z * 1.2, { tol: 0.3, maxSteps: 260 });
        g.setPaused(false);
        const n = toasts.length;
        await c.wait(350);
        const id = g.interact.current?.id ?? null;
        g.bot.press('interact');
        await c.wait(250);
        out.copies.push({ copy: m.placement, held: !r.reached, id, line: toasts.length > n });
      }
      return out;
    });
    ok(rest.morning === 0, 'at 10:00 the room is quiet again', `${rest.morning}`);
    ok(rest.copies.length === 5 && rest.copies.every((c) => c.held && c.line), 'the other five hostels: the door stays shut and says so', JSON.stringify(rest.copies));

    const mb = (f) => (existsSync(f) ? `${(statSync(f).size / 1000).toFixed(0)} kB` : '?');
    console.log(`     ah_hostel.glb: ${mb('tmp/common_room/ah_hostel.before.glb')} before, ${mb('public/models/ah_hostel.glb')} now`);
  }

  if (mode === 'shots' || mode === 'only-shots') {
    // the player stands out of the way (or takes part where noted); the camera is fixed
    await page.addStyleTag({ content: '#ui,.hud,#hud{visibility:hidden}' }).catch(() => {});
    await shoot('photo_view_night', { t: 22.5, player: [10.4, -3.9, 12, -3], cam: [[14.35, -4.0, 1.5], [14.5, 1.2, 1.02], 62] });
    await shoot('mattress_night', { t: 22.5, player: [10.4, -3.9, 12, -3], cam: [[16.35, 0.95, 1.35], [18.2, 2.95, 0.42], 60] });
    await shoot('tv_wall', { t: 22.5, player: [10.4, 1.5, 12, 1], cam: [[15.1, 1.2, 1.6], [17.0, -4.3, 1.0], 58] });
    await shoot('day', { t: 10, player: [10.4, -3.9, 12, -3], cam: [[10.35, -2.75, 1.62], [15.6, 1.2, 1.12], 66] });
    await shoot('courtyard_night', { t: 22.5, player: [17.6, 7.6, 14.9, 3], cam: [[15.7, 8.3, 1.6], [14.6, 0, 0.95], 56] });
    await shoot('door_outside', { t: 17.6, player: [6.4, -0.2, 9.6, -2.4], cam: [[4.9, -0.7, 1.5], [9.6, -2.3, 1.25], 58] });
    await shoot('playing', { t: 22.5, player: [17.4, -1.9, 14, 0], cam: null });
    await shoot('sitting', { t: 22.5, player: [18.4, 1.5, 18.4, 3], cam: [[16.2, 1.3, 1.3], [18.2, 2.7, 0.5], 58], act: 'sit' });
    await page.evaluate(() => window.__cr.room.stand());
    await shoot('table_tennis', { t: 22.5, player: [12.35, 0.1, 14, 0], cam: null, act: 'tt' });
  }

  const errors = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]'));
  ok(errors.length === 0, 'no errors in the console', errors.slice(0, 4).join(' | '));
} catch (err) {
  ok(false, 'the check ran to the end', String(err));
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 20).join('\n'));
  await browser.close();
}
console.log(fails.length ? `\nFAILED (${fails.length}): ${fails.join('; ')}` : '\ncommon room check passed');
process.exit(fails.length ? 1 : 0);
