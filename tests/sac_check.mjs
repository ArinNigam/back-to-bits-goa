// Student Activity Centre check: the rooms are on the floors the owner (an alumnus) remembers, the signs agree
// with the rooms, and a player can walk from the front door to every room on all three floors and back out.
//
//   ground floor   squash court (behind the door at the back of the stair hall), carrom room, prayer room
//   first floor    snooker room directly above the squash court, gymnasium
//   second floor   table tennis
//
// The bot walks in at the front door, visits the carrom room, the prayer room and the squash court, climbs to
// the snooker room and the gym, climbs to the table tennis hall, plays a rally at a table, leans on every
// railing on the way and walks back out. At each room it checks the height of the floor under its feet, the
// zone the game says it is in and the name that zone shows, the sign over the door, and what is drawn.
//
//   node tests/sac_check.mjs            the walk, with only the SAC and what it needs loaded
//   node tests/sac_check.mjs shots      the same, and writes screenshots/sac_*.png
//   node tests/sac_check.mjs full       the same with the whole campus loaded (the frame budget that counts)
//   node tests/sac_check.mjs bg         the real loading mode: the SAC arrives after the game has started
//
// Coordinates are the model's own (blender/sac.py): x along the building, y to the left, z up, in metres.
// One headless Chrome. Exit code 1 if anything fails.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openGame, sleep } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const shots = args.includes('shots');
const full = args.includes('full');
const bg = args.includes('bg');

const GF = 0.45;
const FF = 4.65;
const SF = 8.85;
const FLOOR = { ground: GF, first: FF, second: SF };

// the rooms: floor, the zone of the model, the name the game shows, the sign over the door and where the door is
const ROOMS = {
  carrom: { floor: 'ground', zone: 'carrom', label: 'Carrom room', sign: 'Carrom Room', door: [4.5, 6.95], board: 'Carrom Room' },
  prayer: { floor: 'ground', zone: 'prayer', label: 'Prayer room', sign: 'Prayer Room', door: [4.5, -7.2], board: 'Prayer Room' },
  squash: { floor: 'ground', zone: 'squash', label: 'Squash court', sign: 'Squash Court', door: [4.5, 19.45], board: 'Squash Court' },
  snooker: { floor: 'first', zone: 'snooker', label: 'Snooker room', sign: 'Snooker Room', door: [4.5, 19.45], board: 'Snooker Room' },
  gym: { floor: 'first', zone: 'gym', label: 'Gym', sign: 'Gymnasium', door: [4.5, 7.0], board: 'Gymnasium' },
  tt: { floor: 'second', zone: 'tt', label: 'Table tennis hall', sign: 'Table Tennis', door: [4.5, 12.4], board: 'Table Tennis' },
};
const BOARD_FLOOR = { ground: 'GROUND FLOOR', first: 'FIRST FLOOR', second: 'SECOND FLOOR' };

// ways through the building; a third number is a wait in ms (a door opening)
const W = {
  enter: [[-0.12, -17.5, 900], [-0.12, -15.2, 900], [-0.12, -11]],
  lobbyToCarrom: [[2.6, -11], [2.6, 6.95, 500], [5.4, 6.95, 500], [7.2, 6.95]],
  carromToPrayer: [[5.9, 6.95, 700], [2.6, 6.95], [2.6, -7.2, 300], [6.6, -7.2]],
  prayerToSquash: [[2.6, -7.2], [2.6, 12.3], [2.6, 19.45, 600], [5.6, 19.45]],
  squashCourt: [[5.9, 19.85, 700], [8.4, 19.85], [9.0, 21.2]],
  squashToStairs: [[8.4, 19.85, 500], [5.9, 19.85, 500], [2.6, 19.45], [2.6, 12.3], [-2.36, 12.3]],
  up: [[-2.36, 17.9], [-4.05, 17.9], [-4.05, 12.3]],
  down: [[-4.05, 17.9], [-2.36, 17.9], [-2.36, 12.3]],
  landingToSnooker: [[2.6, 12.3], [2.6, 19.45, 600], [5.6, 19.45], [7.0, 19.45]],
  snookerToGym: [[5.9, 19.45, 700], [2.6, 19.45], [3.35, 12.3], [3.35, 7.0, 700], [5.6, 7.0], [7.4, 7.0]],
  gymToStairs: [[5.9, 7.0, 700], [3.35, 7.0], [3.35, 12.3], [-2.36, 12.3]],
  landingToTT: [[2.6, 12.4, 700], [5.6, 12.4], [7.2, 12.4]],
  ttToStairs: [[5.9, 12.4, 700], [2.6, 12.4], [-4.05, 12.3]],
  firstToStairsDown: [[-4.05, 12.3]],
  leave: [[-0.12, 12.3], [-0.12, -12.6, 900], [-0.12, -15.4, 600], [-0.12, -19]],
};

const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
  return !!cond;
};

// ---------------------------------------------------------------------------------------- the model file
function fileChecks() {
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/heroes/sac.hero.json'), 'utf8'));
  const file = path.join(ROOT, 'public', spec.glb);
  if (!ok(fs.existsSync(file), 'the model file is there', spec.glb)) return;
  const buf = fs.readFileSync(file);
  const nodes = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8')).nodes ?? [];
  const byName = new Map(nodes.map((n) => [n.name ?? '', n]));
  // a marker in the model's own frame: glTF (x, y up, -y)
  const at = (n) => [n.translation[0], -n.translation[2], n.translation[1]];
  ok(buf.length < 7e6, 'the model file is small', `${(buf.length / 1e6).toFixed(2)} MB`);

  let longest = 0;
  let worst = '';
  for (const n of nodes) {
    if (!/^COL_(box|ramp)_/.test(n.name ?? '')) continue;
    const L = 2 * Math.max(...(n.scale ?? [1, 1, 1]).map(Math.abs));
    if (L > longest) [longest, worst] = [L, n.name];
  }
  // the long ones are the floors and walls of the badminton hall and the spine, as before this rework
  ok(longest <= 50, 'no collider longer than the building is wide', `longest ${longest.toFixed(1)} m (${worst})`);

  // each room: its zone on its floor, named in English; a sign over its door that names it
  const signs = nodes.filter((n) => (n.name ?? '').startsWith('MK_sign_')).map((n) => ({ name: n.name, text: String(n.extras?.text ?? ''), p: at(n) }));
  for (const [id, r] of Object.entries(ROOMS)) {
    const z = byName.get(`MK_zone_${r.zone}`);
    if (!ok(!!z, `${id}: the model has a zone for it`)) continue;
    const [, , zc] = at(z);
    const lo = zc - z.scale[1];
    const hi = zc + z.scale[1];
    const f = FLOOR[r.floor];
    ok(lo <= f + 0.2 && lo >= f - 0.6 && hi > f + 2, `${id}: its zone stands on the ${r.floor} floor`, `zone from ${lo.toFixed(2)} to ${hi.toFixed(2)} m, floor at ${f} m`);
    ok(z.extras?.label === r.label, `${id}: the zone is called "${r.label}"`, `model: "${z.extras?.label}"`);
    const near = signs.filter((s) => Math.hypot(s.p[0] - r.door[0], s.p[1] - r.door[1]) < 1.2 && s.p[2] > f + 1.9 && s.p[2] < f + 3.2);
    ok(near.some((s) => s.text === r.sign), `${id}: the sign over its door reads "${r.sign}"`, near.map((s) => `"${s.text}"`).join(', ') || 'no sign over the door');
    // and no door sign of another room hangs there
    const names = Object.values(ROOMS).map((q) => q.sign);
    const wrong = near.filter((s) => names.includes(s.text) && s.text !== r.sign);
    ok(wrong.length === 0, `${id}: no other room's sign on its door`, wrong.map((s) => s.text).join(', '));
  }
  // the owner's complaint: "Carrom Room" on the door of a room with a pool table
  const tables = nodes.filter((n) => /^MK_(seat|npc|info|sound)_.*(snooker|pool|cue)/i.test(n.name ?? '')).map(at);
  const carromSigns = signs.filter((s) => /carrom/i.test(s.text));
  ok(carromSigns.length >= 1 && carromSigns.every((s) => Math.hypot(s.p[0] - ROOMS.carrom.door[0], s.p[1] - ROOMS.carrom.door[1]) < 1.5 && s.p[2] < FF), 'the only "Carrom Room" sign is on the carrom room, on the ground floor', carromSigns.map((s) => `${s.name} at (${s.p.map((v) => v.toFixed(1))})`).join('; '));
  ok(tables.length > 0 && tables.every((p) => p[2] > FF - 0.2 && p[2] < SF), 'snooker and pool tables are on the first floor only', `${tables.length} markers`);

  // snooker directly above squash: the same footprint, one floor up
  const sq = byName.get('MK_zone_squash');
  const sn = byName.get('MK_zone_snooker');
  if (sq && sn) {
    const d = Math.hypot(sq.translation[0] - sn.translation[0], sq.translation[2] - sn.translation[2]);
    ok(d < 0.5 && sn.translation[1] - sq.translation[1] > 3, 'the snooker room is directly above the squash court', `centres ${d.toFixed(2)} m apart in plan, ${(sn.translation[1] - sq.translation[1]).toFixed(2)} m apart in height`);
  }
  // what moved with its room
  const on = (re, lo, hi, what, least = 1) => {
    const list = nodes.filter((n) => re.test(n.name ?? ''));
    ok(list.length >= least && list.every((n) => n.translation[1] > lo && n.translation[1] < hi), what, `${list.length} markers, heights ${[...new Set(list.map((n) => n.translation[1].toFixed(2)))].slice(0, 4).join(', ')}`);
  };
  on(/^MK_play_tt/, SF - 0.1, SF + 0.3, 'the playable table tennis tables are on the second floor', 3);
  on(/^MK_play_tread/, FF - 0.1, FF + 0.5, 'the treadmills are on the first floor', 4);
  on(/^MK_play_shuttle/, GF - 0.1, GF + 0.3, 'badminton stays on the ground floor', 2);
  on(/^MK_npc_squash/, GF - 0.1, GF + 0.3, 'the squash players are on the ground floor', 2);
  on(/^MK_seat_game/, GF - 0.1, GF + 0.8, 'the carrom and chess boards are on the ground floor', 8);
  on(/^MK_seat_prayer/, GF - 0.1, GF + 0.8, 'the prayer room has a place to sit, on the ground floor', 1);

  // language: what the game tells the player is plain English (what people say may stay Hinglish)
  const hinglish = /\b(baith|baitho|baithke|dekho|khelo|kholo|karo|uchhalo|daudo|darwaza|yahan|andar|bahar|upar|neeche|khula|chalo|kamra|hai|hain|nahi|aur|mein|yeh|woh|kya|abhi|baje)\b/i;
  const told = [];
  for (const n of nodes) {
    const m = /^MK_(zone|seat|play|door|prop|entrance|use)_/.exec(n.name ?? '');
    const e = n.extras ?? {};
    for (const k of ['label', 'locked', 'prompt']) if ((m || k === 'locked') && typeof e[k] === 'string' && e[k]) told.push([n.name, e[k]]);
    if ((n.name ?? '').startsWith('MK_info_')) for (const k of ['title', 'text', 'label']) if (typeof e[k] === 'string' && e[k]) told.push([n.name, e[k]]);
  }
  const bad = told.filter(([, t]) => hinglish.test(t));
  ok(bad.length === 0, 'labels, prompts and info cards of the model are plain English', bad.length ? bad.slice(0, 6).map(([n, t]) => `${n}: "${t}"`).join('; ') : `${told.length} texts`);
  // the hostel rule: a fixed line must not put a gendered first-person verb in a mouth the game picks at random
  const gendered = /\b(raha hoon|rahi hoon|karta hoon|karti hoon|gaya tha|gayi thi|aaya hoon|aayi hoon|jaunga|jaungi|karunga|karungi|aaunga|aaungi|khelunga|khelungi|thak gaya|thak gayi|aa gaya|aa gayi|sakta|sakti|lunga|lungi|dunga|dungi|rahunga|rahungi)\b/i;
  const lines = nodes.filter((n) => (n.name ?? '').startsWith('MK_npc_') && typeof n.extras?.line === 'string' && gendered.test(n.extras.line) && !n.extras.sex);
  ok(lines.length === 0, 'no npc line with a gendered first-person verb and no sex pinned', lines.slice(0, 5).map((n) => `${n.name}: "${n.extras.line}"`).join('; '));
  return { nodes };
}

// ---------------------------------------------------------------------------------------- in the game
async function run(page) {
  const t0 = Date.now();
  // day=3 (a Wednesday), 5 pm: the evening session, the doors are open
  const params = bg ? { load: 'bg', freeze: '1', t: '17', day: '3', q: 'high' } : full ? { freeze: '1', t: '17', day: '3', q: 'high' } : { heroes: 'sac', only: 'sac,npc,nav,walkways,ui,audio', freeze: '1', t: '17', day: '3', q: 'high' };
  await openGame(page, params, 180000);
  let arrived = await page.evaluate(() => !!window.__game.heroes.get('sac'));
  if (bg) console.log(`     SAC in place at the first frame: ${arrived ? 'yes' : 'no (it is far from the start point)'}`);
  for (let i = 0; i < 360 && !arrived; i++) {
    await sleep(500);
    arrived = await page.evaluate(() => !!window.__game.heroes.get('sac'));
  }
  if (!ok(arrived, 'the SAC model is loaded', `${((Date.now() - t0) / 1000).toFixed(1)} s after the page opened`)) return;
  await sleep(800);

  const ready = await page.evaluate(() => {
    const g = window.__game;
    const hero = g.heroes.get('sac');
    const sac = g.services.get('sac');
    if (!sac) return { error: 'the sac plugin made no service' };
    const V3 = g.camera.position.constructor;
    hero.root.updateWorldMatrix(true, false);
    window.__toasts = [];
    g.events.on('toast', (t) => window.__toasts.push(String(t.text)));
    const T = (window.__t = {
      hero,
      sac,
      w: (x, y, z = 0) => hero.root.localToWorld(new V3(x, z, -y)),
      plan: (v) => {
        const l = hero.root.worldToLocal(new V3(v.x, v.y, v.z));
        return [+l.x.toFixed(2), +(-l.z).toFixed(2), +l.y.toFixed(2)];
      },
      me: () => T.plan(g.player.body.position),
      walk: (x, y, tol = 0.3) => {
        const p = T.w(x, y);
        const r = g.bot.simWalk(p.x, p.z, { tol, maxSteps: 2400 });
        return { reached: r.reached, at: T.me(), dist: r.dist };
      },
      put: (x, y, z) => {
        const p = T.w(x, y, z);
        g.bot.teleport(p.x, p.z, p.y);
      },
      zone: () => {
        const id = g.heroes.currentZone;
        const name = id?.startsWith('sac:') ? id.slice(4) : null;
        const m = name ? hero.markersOf('zone').find((q) => q.name === name) : null;
        return { id, label: m ? String(m.extras.label ?? '') : null };
      },
      // what is drawn of this model right now
      drawn: () => {
        const n = { ext: [0, 0], int: [0, 0], halls: [] };
        const shown = (o) => {
          for (let q = o; q; q = q.parent) if (!q.visible) return false;
          return true;
        };
        hero.root.traverse((o) => {
          if (!o.isMesh || !o.geometry || !shown(o)) return;
          let hall = null;
          for (let q = o; q && q !== hero.root.parent; q = q.parent) if ((q.name ?? '').startsWith('INT_')) hall = q.name.slice(4);
          const k = hall ? n.int : n.ext;
          k[0] += Array.isArray(o.material) ? o.material.length : 1;
          k[1] += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
          if (hall && !n.halls.includes(hall)) n.halls.push(hall);
        });
        const r = g.renderer.info.render;
        return { ext: n.ext, int: [n.int[0], Math.round(n.int[1])], halls: n.halls, calls: r.calls, tris: r.triangles, fps: Math.round(g.fps) };
      },
      cam: (c, t) => {
        if (!c) return void (g.follow.override = null);
        const a = T.w(c[0], c[1], c[2]);
        const b = T.w(t[0], t[1], t[2]);
        g.follow.override = (cam) => {
          cam.position.copy(a);
          cam.lookAt(b);
        };
      },
    });
    g.setPaused(false);
    const all = { ext: [0, 0], int: [0, 0] };
    hero.root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      let inside = false;
      for (let q = o; q && q !== hero.root.parent; q = q.parent) if ((q.name ?? '').startsWith('INT_')) inside = true;
      const k = inside ? all.int : all.ext;
      k[0] += Array.isArray(o.material) ? o.material.length : 1;
      k[1] += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    });
    return { all, directory: sac.directory ?? null, open: sac.doors.isOpen, tier: g.quality.tier, ways: hero.markersOf('entrance').map((m) => ({ name: m.name, place: m.extras.place, off: +(m.position.y - g.campus.heightAt(m.position.x, m.position.z)).toFixed(2), at: T.plan(m.position) })) };
  });
  if (!ok(!ready.error, 'the sac plugin is running', ready.error ?? `quality ${ready.tier}`)) return;
  ok(ready.open, 'the SAC is open at 5 pm on a weekday');
  ok(ready.all.ext[0] <= 25 && ready.all.ext[1] <= 120000, 'outside of the model within budget (25 draw calls, 120k triangles)', `${ready.all.ext[0]} draw calls, ${Math.round(ready.all.ext[1])} triangles`);
  ok(ready.all.int[1] <= 150000, 'inside of the model within the triangle budget (150k)', `${Math.round(ready.all.int[1])} triangles in ${ready.all.int[0]} meshes over all halls (only the halls in sight are drawn: see each room below)`);
  const mainWay = ready.ways.find((w) => w.name === 'main');
  ok(mainWay && Math.abs(mainWay.off) <= 0.35, 'the way in ends on the ground', mainWay ? `${mainWay.off} m` : 'no entrance marker "main"');
  const gymWay = ready.ways.find((w) => w.place === 'gym');
  ok(!!gymWay, 'the map\'s way to the gym leads into the SAC (to the foot of the stairs: the gym is upstairs)', gymWay ? `at (${gymWay.at})` : 'no entrance marker for the gym');

  // the direction board agrees with the rooms
  if (ok(Array.isArray(ready.directory), 'the direction board lists rooms floor by floor')) {
    for (const [id, r] of Object.entries(ROOMS)) {
      const f = ready.directory.find((q) => q.rooms.some(([name]) => name === r.board));
      ok(f?.floor === BOARD_FLOOR[r.floor], `${id}: the direction board puts "${r.board}" on the ${r.floor} floor`, f ? `board: ${f.floor}` : 'not on the board');
    }
    const everything = ready.directory.flatMap((q) => q.rooms.map(([name]) => name));
    ok(!everything.some((n) => /pool table/i.test(n)), 'the direction board has no stale "Pool Table" row');
  }

  const ev = (fn, arg) => page.evaluate(fn, arg);
  let worstInt = 0;
  let worstFrame = { calls: 0, tris: 0 };
  let lowFps = 999;
  let n = 0;
  const walk = async (pts, what) => {
    for (const [x, y, wait] of pts) {
      const r = await ev(([x, y]) => window.__t.walk(x, y), [x, y]);
      if (!r.reached) {
        ok(false, what, `stuck at (${r.at[0]}, ${r.at[1]}, height ${r.at[2]}) on the way to (${x}, ${y}), ${r.dist} m short`);
        return false;
      }
      await sleep(wait ?? 90);
    }
    return ok(true, what);
  };
  const here = async (what, floor, zones, label) => {
    await sleep(700);
    const s = await ev(() => ({ at: window.__t.me(), zone: window.__t.zone(), drawn: window.__t.drawn(), toasts: window.__toasts.splice(0) }));
    ok(Math.abs(s.at[2] - FLOOR[floor]) < 0.15, `${what}: standing on the ${floor} floor`, `feet at ${s.at[2]} m, floor at ${FLOOR[floor]} m, at (${s.at[0]}, ${s.at[1]})`);
    ok(zones.includes(s.zone.id), `${what}: the game says the zone is ${zones.join(' or ')}`, `zone ${s.zone.id}`);
    if (label !== undefined) {
      ok(s.zone.label === label, `${what}: the zone label reads "${label}"`, `label "${s.zone.label}"`);
      if (label) ok(s.toasts.includes(label), `${what}: the name "${label}" is shown on the way in`, `shown: ${s.toasts.map((t) => `"${t}"`).join(', ') || 'nothing'}`);
    }
    console.log(`     drawn: ${s.drawn.fps} fps, frame ${s.drawn.calls} draw calls / ${s.drawn.tris} triangles; SAC inside ${s.drawn.int[0]} draw calls / ${s.drawn.int[1]} triangles (${s.drawn.halls.join(', ')})`);
    worstInt = Math.max(worstInt, s.drawn.int[0]);
    if (s.drawn.calls > worstFrame.calls) worstFrame = { calls: s.drawn.calls, tris: s.drawn.tris };
    lowFps = Math.min(lowFps, s.drawn.fps);
    return s;
  };
  const shot = async (name, cam, target, player) => {
    if (!shots) return;
    if (player) await ev((p) => window.__t.put(...p), player);
    await ev(([c, t]) => window.__t.cam(c, t), [cam, target]);
    await sleep(1100);
    await page.screenshot({ path: path.join(ROOT, 'screenshots', `sac_${String(++n).padStart(2, '0')}_${name}.png`) });
    await ev(() => window.__t.cam(null));
    await sleep(150);
  };
  // lean on a railing or a wall: walk at it for a while, the feet must stay on the floor they were on
  const lean = async (what, from, to, floor) => {
    await ev((p) => window.__t.put(...p), [...from, FLOOR[floor]]);
    await sleep(250);
    const r = await ev(([x, y]) => window.__t.walk(x, y), to);
    await sleep(2000); // the bot hops when it is stuck: let it land
    const at = await ev(() => window.__t.me());
    ok(!r.reached && Math.abs(at[2] - FLOOR[floor]) < 0.2, `${what}: cannot walk off the ${floor} floor`, `stopped at (${at[0]}, ${at[1]}), feet at ${at[2]} m`);
  };

  // ---- outside, in at the front door
  await ev(() => {
    const g = window.__game;
    const p = window.__t.w(-0.12, -21);
    g.bot.teleport(p.x, p.z, g.campus.heightAt(p.x, p.z));
  });
  await sleep(600);
  await shot('front', [10, -52, 9], [3, -6, 6]);
  await shot('east_block', [44, -22, 11], [10, 4, 6]);
  await shot('back', [26, 52, 12], [8, 14, 6]);
  if (!(await walk(W.enter, 'walk in at the front door'))) return;
  await here('lobby', 'ground', ['sac:foyer'], 'SAC lobby');
  await shot('lobby_owner_view_foyer', [-2.6, 0.2, 2.15], [4.5, 7.2, 1.55], [0.3, 3.6, GF]);
  await shot('lobby_direction_board', [-1.22, 11.0, 2.0], [-1.22, 13.0, 2.0], [1.5, 9.5, GF]);
  await shot('lobby_prayer_door', [-0.5, -3.6, 1.9], [4.5, -7.6, 1.45], [1.4, -9.4, GF]);
  if (shots) await ev(() => window.__t.put(-0.12, -11, 0.45));

  // ---- ground floor: carrom room
  if (!(await walk(W.lobbyToCarrom, 'lobby to the carrom room'))) return;
  await here('carrom room', 'ground', ['sac:carrom'], 'Carrom room');
  await shot('carrom_room', [5.1, 13.2, 2.5], [12.4, 3.6, 0.8], [6.2, 8.6, GF]);
  await shot('carrom_room_from_door', [5.0, 6.95, 1.75], [13, 7.4, 1.0], [7.0, 5.2, GF]);
  if (shots) await ev(() => window.__t.put(7.2, 6.95, 0.45));

  // ---- ground floor: prayer room
  if (!(await walk(W.carromToPrayer, 'carrom room to the prayer room'))) return;
  await here('prayer room', 'ground', ['sac:prayer'], 'Prayer room');
  await shot('prayer_room', [5.0, -4.0, 2.1], [10.2, -10.4, 0.5], [6.0, -8.6, GF]);
  if (shots) await ev(() => window.__t.put(6.6, -7.2, 0.45));

  // ---- ground floor: squash court, behind the door at the back of the stair hall
  if (!(await walk(W.prayerToSquash, 'prayer room to the squash court door'))) return;
  await here('squash court (behind the glass)', 'ground', ['sac:squash'], 'Squash court');
  if (!(await walk(W.squashCourt, 'onto the squash court'))) return;
  await here('squash court (on the floor)', 'ground', ['sac:squash']);
  const rally = await ev(async () => {
    const r = window.__t.sac.rallies?.list.find((q) => q.hall === 'squash');
    if (!r) return null;
    const a = r.mesh.position.clone();
    let far = 0;
    for (let i = 0; i < 12; i++) {
      await new Promise((res) => setTimeout(res, 120));
      far = Math.max(far, r.mesh.position.distanceTo(a));
    }
    return { visible: r.mesh.visible, moved: +far.toFixed(2), height: window.__t.plan(r.mesh.position)[2] };
  });
  ok(rally && rally.visible && rally.moved > 1 && rally.height < FF, 'a squash rally is being played on the ground floor', rally ? `ball moved ${rally.moved} m, height ${rally.height} m` : 'no squash rally');
  await shot('squash_court', [7.5, 23.5, 2.5], [16.6, 19.6, 1.3], [8.3, 21.6, GF]);
  await shot('squash_court_glass_wall', [15.9, 23.4, 2.3], [7.0, 20.0, 1.2], [9.0, 21.2, GF]);
  await shot('lobby_owner_view_stair_hall', [-1.25, 19.75, 2.25], [4.5, 19.45, 1.6], [1.5, 19.6, GF]);
  await shot('stairs_from_lobby', [2.2, 11.6, 1.8], [-3.2, 16.2, 3.4], [1.0, 14.6, GF]);
  if (shots) await ev(() => window.__t.put(9.0, 21.2, 0.45));

  // ---- up to the first floor: snooker room directly above the squash court
  if (!(await walk(W.squashToStairs, 'squash court to the foot of the stairs'))) return;
  if (!(await walk(W.up, 'climb the stairs to the first floor'))) return;
  await here('first floor landing', 'first', ['sac:stairhall', 'sac:gallery'], '');
  await shot('first_floor_landing', [-3.9, 11.9, FF + 1.75], [4.5, 19.2, FF + 1.3], [0.6, 14.4, FF]);
  if (shots) await ev((z) => window.__t.put(-4.05, 12.3, z), FF);
  if (!(await walk(W.landingToSnooker, 'landing to the snooker room'))) return;
  const sn = await here('snooker room', 'first', ['sac:snooker'], 'Snooker room');
  // the same spot one floor down is the squash court
  const below = await ev(
    ([x, y, z]) => {
      const g = window.__game;
      const p = window.__t.w(x, y, z + 1);
      return window.__t.sac.halls.hallAt(p);
    },
    [sn.at[0], sn.at[1], GF],
  );
  ok(below === 'squash', 'straight below the snooker room is the squash court', `hall below (${sn.at[0]}, ${sn.at[1]}): ${below}`);
  await shot('snooker_room', [5.1, 17.3, FF + 2.3], [14.6, 23.4, FF + 0.7], [6.6, 19.6, FF]);
  await shot('snooker_room_tables', [16.4, 24.2, FF + 2.2], [8.0, 19.4, FF + 0.8], [12.0, 21.0, FF]);
  if (shots) await ev((z) => window.__t.put(7.0, 19.45, z), FF);

  // ---- first floor: gym
  if (!(await walk(W.snookerToGym, 'snooker room to the gym'))) return;
  await here('gym', 'first', ['sac:gym'], 'Gym');
  const tread = await ev(async () => {
    const g = window.__game;
    const m = window.__t.hero.markersOf('play').find((q) => q.name === 'tread1');
    g.bot.teleport(m.position.x, m.position.z, m.position.y);
    await new Promise((res) => setTimeout(res, 500));
    const c = g.interact.current;
    return { id: c?.id ?? null, label: c ? (typeof c.label === 'function' ? c.label() : c.label) : null, at: window.__t.me() };
  });
  ok(tread.id === 'sac:play:tread1' && tread.label === 'Run on the treadmill', 'gym: a treadmill offers "Run on the treadmill"', `prompt: ${tread.label} (${tread.id}) at height ${tread.at[2]}`);
  await ev(() => window.__game.bot.press('interact'));
  await sleep(500);
  const running = await ev(() => ({ on: !!window.__t.sac.session.current, at: window.__t.me() }));
  ok(running.on && running.at[2] > FF - 0.1, 'gym: the treadmill starts, on the first floor', `feet at ${running.at[2]} m`);
  await ev(() => window.__t.sac.session.stop());
  await sleep(300);
  await shot('gym', [5.3, 13.0, FF + 2.4], [18.5, -4.5, FF + 0.9], [7.4, 7.0, FF]);
  await shot('gym_mirror_and_weights', [20.6, -12.6, FF + 2.2], [9.5, 2.0, FF + 0.9], [14.0, -4.0, FF]);
  await shot('gym_door_shoes_outside', [2.75, 12.6, FF + 1.75], [4.25, 5.2, FF + 0.5], [3.3, 3.0, FF]);
  await ev((z) => window.__t.put(7.4, 7.0, z), FF);
  await sleep(300);

  // ---- the railings of the first floor
  await lean('gallery railing over the lobby', [3.35, 0], [0, 0], 'first');
  await lean('bridge railing over the lobby', [0, 12.0], [0, 8.5], 'first');
  await lean('stairwell railing', [0.5, 16], [-2.8, 16], 'first');
  await ev((z) => window.__t.put(7.4, 7.0, z), FF);
  await sleep(300);

  // ---- up to the second floor: table tennis
  if (!(await walk(W.gymToStairs, 'gym to the stairs'))) return;
  if (!(await walk(W.up, 'climb the stairs to the second floor'))) return;
  await here('second floor landing', 'second', ['sac:stairhall'], '');
  await shot('second_floor_landing', [-3.9, 11.9, SF + 1.75], [4.5, 12.6, SF + 1.5], [1.0, 12.8, SF]);
  if (shots) await ev((z) => window.__t.put(-4.05, 12.3, z), SF);
  if (!(await walk(W.landingToTT, 'landing to the table tennis hall'))) return;
  await here('table tennis hall', 'second', ['sac:tt'], 'Table tennis hall');
  await shot('table_tennis_hall', [5.3, 13.0, SF + 2.5], [17.5, -7, SF + 0.7], [7.2, 12.4, SF]);

  // ---- play a rally
  const table = await ev(async () => {
    const g = window.__game;
    const m = window.__t.hero.markersOf('play').find((q) => q.extras.kind === 'tt');
    g.bot.teleport(m.position.x, m.position.z, m.position.y);
    await new Promise((res) => setTimeout(res, 500));
    const c = g.interact.current;
    return { n: Number(m.extras.table), id: c?.id ?? null, label: c ? (typeof c.label === 'function' ? c.label() : c.label) : null, at: window.__t.me() };
  });
  ok(table.label === 'Play table tennis' && Math.abs(table.at[2] - SF) < 0.2, 'table tennis: a free table offers "Play table tennis", on the second floor', `prompt: ${table.label} (${table.id}), feet at ${table.at[2]} m`);
  await ev(() => window.__game.bot.press('interact'));
  await sleep(600);
  const began = await ev((k) => {
    const t = window.__t.sac.tables[k];
    if (!t) return null;
    t.autopilot = 'win';
    return { state: t.state, at: window.__t.me() };
  }, table.n);
  if (ok(began && Math.abs(began.at[2] - SF) < 0.2, 'table tennis: the game starts at the table', began ? `state ${began.state}, feet at ${began.at[2]} m` : 'no game')) {
    let st = null;
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      st = await ev((k) => {
        const g = window.__game;
        const t = window.__t.sac.tables[k];
        if (t.state === 'serve') g.bot.press('jump');
        const b = t.ball ? window.__t.plan(t.ball.translation()) : null;
        return { state: t.state, stats: { ...t.stats }, score: { ...t.score }, ball: b, panel: document.body.innerText.match(/Table \d[^\n]*/)?.[0] ?? '' };
      }, table.n);
      if (i === 8) await shot('table_tennis_game', null, null);
      if (st.stats.hits >= 6 && st.stats.points >= 2) break;
    }
    ok(st.stats.hits >= 6 && st.stats.bounces >= 6, 'table tennis: a rally is played (the ball is hit and bounces on the table)', `${st.stats.hits} hits, ${st.stats.bounces} bounces, ${st.stats.points} points, score ${st.score.me}:${st.score.opp}`);
    ok(st.ball === null || (st.ball[2] > SF && st.ball[2] < SF + 3), 'table tennis: the ball is over the table on the second floor', st.ball ? `ball at height ${st.ball[2]} m` : 'no ball in play');
    ok(/first to/.test(st.panel) || st.panel === '', 'table tennis: the score panel is in English', `"${st.panel}"`);
    await ev(() => window.__t.sac.session.stop());
    await sleep(500);
    const after = await ev(() => ({ on: !!window.__t.sac.session.current, at: window.__t.me(), zone: window.__t.zone().id }));
    ok(!after.on && Math.abs(after.at[2] - SF) < 0.2 && after.zone === 'sac:tt', 'table tennis: stopping leaves the player in the hall', `feet at ${after.at[2]} m, zone ${after.zone}`);
  }
  await shot('table_tennis_tables', [20.8, -12.8, SF + 2.4], [9, 2, SF + 0.8], [12.0, -2.0, SF]);

  // ---- the railings of the second floor
  await lean('second floor stairwell railing', [0.5, 16], [-2.8, 16], 'second');
  await lean('second floor stairwell railing (bridge side)', [-2.4, 12.4], [-2.4, 15.5], 'second');
  await lean('second floor south wall', [0, 12.4], [0, 8.5], 'second');
  await ev((z) => window.__t.put(7.2, 12.4, z), SF);
  await sleep(300);

  // ---- all the way back out
  if (!(await walk(W.ttToStairs, 'table tennis hall to the stairs'))) return;
  if (!(await walk(W.down, 'down to the first floor'))) return;
  await here('first floor again', 'first', ['sac:stairhall', 'sac:gallery']);
  if (!(await walk(W.firstToStairsDown, 'across the landing'))) return;
  if (!(await walk(W.down, 'down to the ground floor'))) return;
  await here('ground floor again', 'ground', ['sac:stairhall', 'sac:foyer']);
  if (!(await walk(W.leave, 'out at the front door'))) return;
  await sleep(600);
  const out = await ev(() => ({ zone: window.__t.zone().id, at: window.__t.me(), ground: +(window.__game.player.body.position.y - window.__game.campus.heightAt(window.__game.player.body.position.x, window.__game.player.body.position.z)).toFixed(2) }));
  ok(out.at[1] < -18 && (out.zone === null || out.zone === 'sac:porch') && Math.abs(out.ground) < 0.6, 'back outside, on the ground', `at (${out.at[0]}, ${out.at[1]}), ${out.ground} m above the ground, zone ${out.zone}`);

  ok(worstInt <= 40 + 40, 'inside: draw calls of the halls in sight stay low', `at most ${worstInt} draw calls of the SAC interior drawn at once (the budget of 40 is per landmark interior; the SAC is eleven halls of which two to four are in sight)`);
  ok(worstFrame.calls < 350 && worstFrame.tris < 1.6e6, 'whole frame within budget everywhere on the walk (350 draw calls, 1.6 M triangles)', `worst ${worstFrame.calls} draw calls, ${worstFrame.tris} triangles; lowest ${lowFps} fps${full || bg ? '' : ' (only the SAC loaded: run with "full" for the real frame)'}`);
}

fileChecks();
const { browser, page, logs } = await launch({ width: 1600, height: 900 });
try {
  await run(page);
} catch (e) {
  ok(false, 'the check ran to the end', String(e?.message ?? e));
} finally {
  const mine = [...new Set(logs)].filter((l) => /sac|pageerror/i.test(l));
  ok(mine.length === 0, 'no errors in the console from the SAC', mine.slice(0, 6).join(' | '));
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} FAILED:\n  ${fails.join('\n  ')}` : '\nall SAC checks passed');
process.exit(fails.length ? 1 : 0);
