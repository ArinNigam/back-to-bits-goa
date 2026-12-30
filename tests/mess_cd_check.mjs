// C-Mess and D-Mess check: each hall is a whole working mess, at every meal, in both loading modes.
//
// For each hall:
//   - the model is there, inside its budget (outside 25 draw calls / 120k triangles, inside 40 more / 150k),
//     no static collider longer than 30 m, and it has everything the mess plugin looks for
//   - the floor is above the ground everywhere (no grass through it) and every way in ends on the ground
//   - at breakfast, between meals, lunch, snacks, dinner and at night the bot walks in from outside (a
//     different door each time), takes a plate, is served at every counter that has food at that meal, sits
//     down, eats (the whole meal at lunch, a few bites otherwise), puts the plate back and walks out again
//
//   node tests/mess_cd_check.mjs                  both halls, load=all (only the hall and what it needs is loaded)
//   node tests/mess_cd_check.mjs mess_c           one hall
//   node tests/mess_cd_check.mjs mess_c bg        the real loading mode (whole campus, nothing filtered): the hall arrives
//                                                 after the game has started; lunch and night only unless times are named
//   node tests/mess_cd_check.mjs mess_c lunch     only the times named (breakfast between lunch snacks dinner night)
//
// One headless Chrome, one page per hall. Exit code 1 if anything fails.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openGame, sleep } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Routes are in each model's own plan (the frame of blender/mess_<x>.py: front towards -y, kitchen at +y).
// `flip`: the model is built turned by 180 degrees (plan = -hero frame).
const HALLS = {
  mess_c: {
    flip: true,
    place: 'c_mess',
    plate: [15.0, -3.4],
    ways: {
      main: { out: [8.04, -27.6], in: [[8.04, -22.2, 900], [8.04, -19.0], [8.04, -8.0], [6.0, -8.0], [6.0, -4.6]], leave: [[6.0, -4.6], [6.0, -8.0], [8.04, -8.0], [8.04, -18.6, 900], [8.04, -22.0], [8.04, -27.6]] },
      east: { out: [31.6, -8.6], in: [[29.9, -8.6, 900], [27.4, -8.3], [25.2, -8.0], [25.2, -4.6]], leave: [[25.2, -4.6], [25.2, -8.0], [27.0, -8.5, 900], [29.9, -8.6], [31.6, -8.6]] },
      back: { out: [-28.4, 5.9], in: [[-28.4, 1.2], [-28.4, -3.9], [-28.4, -5.1], [-26.2, -5.1]], leave: [[-26.2, -5.1], [-28.4, -5.1], [-28.4, -0.4], [-28.4, 1.4], [-28.4, 5.9]] },
    },
    lineY: -4.6, // the open strip of the serving passage, clear of counters and queue
    toSeat: [[-6.9, -4.6], [-6.9, -8.0]],
    seatNear: [-6.9, -8.4],
    toReturn: [[-6.9, -8.0], [-6.9, -4.6], [-16.0, -4.6], [-16.0, -1.9]],
    slots: ['roti', 'rice', 'extra', 'sabzi1', 'sabzi2', 'dal', 'curd', 'salad', 'crisp', 'sweet', 'pickle', 'drink'],
  },
  mess_d: {
    flip: true,
    place: 'd_mess',
    plate: [23.9, -5.05],
    ways: {
      main: { out: [0, -29.6], in: [[0, -24.9, 900], [0, -21.8], [0, -7.5], [18.3, -7.5], [18.3, -5.0]], leave: [[0, -5.0], [0, -7.5], [0, -21.6, 900], [0, -24.9], [0, -29.6]] },
      west: { out: [-20.37, -29.6], in: [[-20.37, -24.9, 900], [-20.37, -21.8], [-20.37, -7.5], [-18.3, -7.5], [-18.3, -5.0]], leave: [[-18.3, -5.0], [-18.3, -7.5], [-20.37, -7.5], [-20.37, -21.6, 900], [-20.37, -24.9], [-20.37, -29.6]] },
      east: { out: [20.37, -29.6], in: [[20.37, -24.9, 900], [20.37, -21.8], [20.37, -7.5], [18.3, -7.5], [18.3, -5.0]], leave: [[18.3, -5.0], [18.3, -7.5], [20.37, -7.5], [20.37, -21.6, 900], [20.37, -24.9], [20.37, -29.6]] },
    },
    lineY: -5.0, // between the yellow pillars and the counters
    toSeat: [[0, -5.0], [0, -7.5]],
    seatNear: [-4.0, -8.2],
    toReturn: [[0, -7.5], [0, -5.0], [-14.0, -5.0], [-14.0, -1.7]],
    slots: ['curd', 'salad', 'crisp', 'roti', 'rice', 'sabzi1', 'sabzi2', 'dal', 'extra', 'sweet', 'pickle', 'drink'],
  },
};

const TIMES = [
  { id: 'breakfast', h: 8.0, meal: 'breakfast' },
  { id: 'between', h: 15.5, meal: null },
  { id: 'lunch', h: 13.0, meal: 'lunch', full: true },
  { id: 'snacks', h: 17.5, meal: 'snacks' },
  { id: 'dinner', h: 20.0, meal: 'dinner' },
  { id: 'night', h: 23.5, meal: 'night' },
];

const args = process.argv.slice(2);
const bg = args.includes('bg');
const wantTimes = args.filter((a) => TIMES.some((t) => t.id === a));
const wantHalls = args.filter((a) => a in HALLS);
const halls = (wantHalls.length ? wantHalls : Object.keys(HALLS)).filter((id) => fs.existsSync(path.join(ROOT, 'src/heroes', `${id}.hero.json`)) && HALLS[id].ways);
const times = TIMES.filter((t) => (wantTimes.length ? wantTimes.includes(t.id) : bg ? t.id === 'lunch' || t.id === 'night' : true));

const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
  return !!cond;
};

/** Node names and scales of a GLB, read straight from the file. */
function glbNodes(file) {
  const buf = fs.readFileSync(file);
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8')).nodes ?? [];
}

function fileChecks(id) {
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/heroes', `${id}.hero.json`), 'utf8'));
  const file = path.join(ROOT, 'public', spec.glb);
  if (!ok(fs.existsSync(file), `${id}: the model file is there`, spec.glb)) return;
  const nodes = glbNodes(file);
  const names = nodes.map((n) => n.name ?? '');
  const count = (p) => names.filter((n) => n.startsWith(p)).length;
  let longest = 0;
  let worst = '';
  for (const n of nodes) {
    if (!/^COL_(box|ramp)_/.test(n.name ?? '')) continue;
    const L = 2 * Math.max(...(n.scale ?? [1, 1, 1]).map(Math.abs));
    if (L > longest) [longest, worst] = [L, n.name];
  }
  ok(longest <= 30.01, `${id}: no static collider longer than 30 m`, `longest ${longest.toFixed(1)} m (${worst}), ${count('COL_')} colliders`);
  ok(count('DOOR_') >= 2, `${id}: door leaves`, `${count('DOOR_')}`);
  ok(count('INT_') >= 1, `${id}: interior groups`, `${count('INT_')}`);
  const need = { MK_seatrow_: 6, MK_well_: 8, MK_station_: 8, MK_panel_: 12, MK_zone_: 1, MK_light_: 4, MK_sound_: 1, MK_npc_: 12, MK_prop_: 2, MK_info_: 4, MK_sign_: 2 };
  for (const [p, n] of Object.entries(need)) ok(count(p) >= n, `${id}: ${p}* markers`, `${count(p)} (at least ${n})`);
  for (const n of ['MK_mess_plates', 'MK_mess_return', 'MK_mess_desk', 'MK_mess_queue', 'MK_entrance_main']) ok(names.includes(n), `${id}: ${n}`);
  for (const s of HALLS[id].slots) ok(names.includes(`MK_station_${s}`) && names.includes(`MK_well_${s}`), `${id}: counter for ${s} (station and well)`);
}

async function hallChecks(page, id) {
  const cfg = HALLS[id];
  const t0 = Date.now();
  // load=bg is the real game: any `only=` or `heroes=` filter makes the loader wait for every model, so this
  // mode runs unfiltered, and the hall arrives after the game has started
  await openGame(page, bg ? { load: 'bg', freeze: '1', t: '13' } : { heroes: id, only: 'mess,npc,people,nav,walkways', freeze: '1', t: '13' });
  if (bg) {
    const first = await page.evaluate((id) => !!window.__game.heroes.get(id), id);
    console.log(`     ${id} in place at the first frame: ${first ? 'yes' : 'no (it is far from the start point)'}`);
    let arrived = first;
    for (let i = 0; i < 240 && !arrived; i++) {
      await sleep(500);
      arrived = await page.evaluate((id) => !!window.__game.heroes.get(id), id);
    }
    if (!ok(arrived, `${id}: arrives in the background`, `${((Date.now() - t0) / 1000).toFixed(1)} s after the page opened`)) return;
    await sleep(600);
  }

  // ---- helpers inside the page
  const ready = await page.evaluate(
    ({ id, flip }) => {
      const g = window.__game;
      const hero = g.heroes.get(id);
      if (!hero) return { error: 'model not loaded' };
      const mess = g.services.get('mess')?.state;
      if (!mess) return { error: 'the mess plugin made no service' };
      const hall = mess.halls.find((h) => h.id === id);
      if (!hall) return { error: 'the mess plugin did not take this hall' };
      const V3 = g.camera.position.constructor;
      const s = flip ? -1 : 1;
      hero.root.updateWorldMatrix(true, false);
      const T = (window.__t = {
        hero,
        mess,
        hall,
        w: (px, py, z = 0) => hero.root.localToWorld(new V3(s * px, z, -s * py)),
        plan: (v) => {
          const l = hero.root.worldToLocal(new V3(v.x, v.y, v.z));
          return [+(s * l.x).toFixed(2), +(-s * l.z).toFixed(2), +l.y.toFixed(2)];
        },
        me: () => T.plan(g.player.body.position),
        walk: (px, py, tol = 0.3) => {
          const p = T.w(px, py);
          const r = g.bot.simWalk(p.x, p.z, { tol, maxSteps: 2400 });
          return { reached: r.reached, at: T.me(), dist: r.dist };
        },
        now: () => ({ phase: mess.phase, zone: g.heroes.currentZone, use: g.interact.current?.id ?? null, taken: mess.taken.map((q) => q[0]), left: +mess.left.toFixed(2), mode: g.player.mode, at: T.me() }),
      });
      g.setPaused(false);
      // what is drawn of this model, outside and inside
      const tally = { ext: [0, 0], int: [0, 0] };
      hero.root.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        let inside = false;
        for (let q = o; q && q !== hero.root.parent; q = q.parent) if ((q.name ?? '').startsWith('INT_')) inside = true;
        const k = inside ? tally.int : tally.ext;
        const n = (Array.isArray(o.material) ? o.material.length : 1) * 1;
        k[0] += n;
        k[1] += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      });
      // the floor against the ground: every marker that stands on the floor
      let poke = 0;
      let worst = 0;
      for (const type of ['seatrow', 'station', 'mess', 'npc']) {
        for (const m of hero.markersOf(type)) {
          if (type === 'npc' && m.extras.when !== 'meal') continue;
          const d = g.campus.heightAt(m.position.x, m.position.z) - m.position.y;
          if (d > -0.04) poke++;
          worst = Math.max(worst, d);
        }
      }
      const ways = ['entrance', 'entrance2'].flatMap((t) => hero.markersOf(t)).map((m) => ({ name: m.name, off: +(m.position.y - g.campus.heightAt(m.position.x, m.position.z)).toFixed(2) }));
      return { tally, poke, worst: +worst.toFixed(2), ways, stations: hall.stations.length, rows: hall.rows.length, zone: hero.markersOf('zone').map((m) => `${m.name}:${m.extras.place}:${m.extras.cam}`) };
    },
    { id, flip: cfg.flip },
  );
  if (!ok(!ready.error, `${id}: loaded and taken by the mess plugin`, ready.error ?? `${ready.stations} stations, ${ready.rows} seat rows`)) return;
  ok(ready.tally.ext[0] <= 25 && ready.tally.ext[1] <= 120000, `${id}: outside within budget`, `${ready.tally.ext[0]} draw calls, ${Math.round(ready.tally.ext[1])} triangles`);
  ok(ready.tally.int[0] <= 40 && ready.tally.int[1] <= 150000, `${id}: inside within budget`, `${ready.tally.int[0]} draw calls, ${Math.round(ready.tally.int[1])} triangles`);
  ok(ready.poke === 0, `${id}: the floor is above the ground everywhere`, `ground at most ${(-ready.worst).toFixed(2)} m below a floor marker`);
  for (const w of ready.ways) ok(Math.abs(w.off) <= 0.35, `${id}: way in "${w.name}" ends on the ground`, `${w.off} m`);
  ok(ready.zone.length >= 1 && ready.zone.every((z) => z.includes(cfg.place)), `${id}: zones belong to ${cfg.place}`, ready.zone.join(' '));

  const ev = (fn, arg) => page.evaluate(fn, arg);
  const now = () => ev(() => window.__t.now());
  const walk = async (pts, what) => {
    for (const [x, y, wait] of pts) {
      const r = await ev(([x, y]) => window.__t.walk(x, y), [x, y]);
      if (!r.reached) {
        ok(false, what, `stuck at plan (${r.at[0]}, ${r.at[1]}, z ${r.at[2]}) on the way to (${x}, ${y}), ${r.dist} m short`);
        return false;
      }
      await sleep(wait ?? 60);
    }
    return true;
  };
  const press = async (action, wait = 250) => {
    await ev((a) => window.__game.bot.press(a), action);
    await sleep(wait);
  };

  const wayNames = Object.keys(cfg.ways);
  let k = 0;
  for (const t of times) {
    const tag = `${id} ${t.id}${bg ? ' (bg)' : ''}`;
    const wayIn = cfg.ways[wayNames[k % wayNames.length]];
    const inName = wayNames[k % wayNames.length];
    const outName = wayNames[(k + 1) % wayNames.length];
    const wayOut = cfg.ways[outName];
    k++;
    const start = await ev(
      ({ h, p }) => {
        const g = window.__game;
        g.env.setTime(h);
        const w = window.__t.w(p[0], p[1]);
        g.bot.teleport(w.x, w.z, g.campus.heightAt(w.x, w.z));
        return { meal: window.__t.mess.meal(), zone: g.heroes.currentZone };
      },
      { h: t.h, p: wayIn.out },
    );
    await sleep(500);
    if (!ok(start.meal === t.meal, `${tag}: the clock says ${t.meal ?? 'no meal'}`, `plugin: ${start.meal}`)) continue;

    // in from outside, to the plates
    if (!(await walk(wayIn.in, `${tag}: walk in by the ${inName} door`))) continue;
    if (!(await walk([[cfg.plate[0], cfg.lineY], cfg.plate], `${tag}: walk to the plates`))) continue;
    await sleep(350);
    let s = await now();
    ok(s.zone?.startsWith(id + ':'), `${tag}: inside by the ${inName} door`, `zone ${s.zone}`);
    ok(s.use === `${id}:thali`, `${tag}: the plates can be used`, `prompt: ${s.use}`);
    await press('interact');
    s = await now();
    if (!t.meal) {
      ok(s.phase === 'none', `${tag}: no plate between meals`, `phase ${s.phase}`);
      // a chair still works
      if (!(await walk(cfg.toSeat, `${tag}: walk to a chair`))) continue;
    } else {
      if (!ok(s.phase === 'carry', `${tag}: plate in hand`, `phase ${s.phase}`)) continue;
      // along the counters, in the order they stand
      const expect = await ev(({ place, meal }) => Object.entries(window.__t.mess.dishes(place, meal) ?? {}).filter(([slot, d]) => d && window.__t.hall.stations.some((q) => q.slot === slot)).map(([slot]) => slot), { place: cfg.place, meal: t.meal });
      const stops = await ev(() => window.__t.hall.stations.map((q) => ({ slot: q.slot, p: window.__t.plan(q.pos) })));
      let lineOk = true;
      for (const st of stops) {
        const r = await ev(([x, y]) => window.__t.walk(x, y, 0.25), st.p);
        if (!r.reached) {
          lineOk = ok(false, `${tag}: walk the counters`, `stuck at (${r.at[0]}, ${r.at[1]}) before the ${st.slot} counter`);
          break;
        }
        await sleep(140);
      }
      if (!lineOk) continue;
      s = await now();
      const missing = expect.filter((q) => !s.taken.includes(q));
      ok(expect.length > 0 && missing.length === 0, `${tag}: served at every counter that has food`, `${s.taken.length} of ${expect.length}: ${s.taken.join(' ')}${missing.length ? ' | missing ' + missing.join(' ') : ''}`);
      if (!(await walk([[stops[stops.length - 1].p[0], cfg.lineY], ...cfg.toSeat], `${tag}: carry the plate to the hall`))) continue;
    }

    // sit
    const seat = await ev(([nx, ny]) => {
      const T = window.__t;
      const n = T.w(nx, ny);
      let best = null;
      for (const r of T.hall.rows)
        for (const side of [-1, 1])
          for (let i = 0; i < r.n; i++) {
            if (r.no.has(`${side}:${i}`)) continue;
            const x = -r.half + (i + 0.5) * r.step;
            const sx = r.o.x + r.u.x * x + r.v.x * side * (r.off + 0.72);
            const sz = r.o.z + r.u.z * x + r.v.z * side * (r.off + 0.72);
            const d = (sx - n.x) ** 2 + (sz - n.z) ** 2;
            if (!best || d < best.d) best = { d, p: T.plan({ x: sx, y: r.o.y, z: sz }) };
          }
      return best;
    }, cfg.seatNear);
    if (!(await walk([[seat.p[0], seat.p[1]]], `${tag}: walk to a free chair`))) continue;
    await sleep(400);
    s = await now();
    ok(s.use === 'mess:seat', `${tag}: a chair offers itself`, `prompt: ${s.use}`);
    await press('interact', 400);
    s = await now();
    ok(s.mode === 'seated' && s.phase === (t.meal ? 'eat' : 'sit'), `${tag}: seated`, `mode ${s.mode}, phase ${s.phase}`);
    if (t.meal && t.full) {
      for (let i = 0; i < 40 && s.phase === 'eat'; i++) {
        await sleep(500);
        s = await now();
      }
      ok(s.phase === 'full' && s.left <= 0.05, `${tag}: ate the whole plate`, `phase ${s.phase}, ${Math.round(s.left * 100)}% left`);
      await press('interact', 400);
    } else {
      await sleep(t.meal ? 1700 : 900);
      await press(t.meal ? 'jump' : 'interact', 400);
    }
    s = await now();
    ok(s.mode === 'foot' && s.phase === (t.meal ? 'carry' : 'none'), `${tag}: stood up`, `mode ${s.mode}, phase ${s.phase}`);

    // plate back
    if (t.meal) {
      if (!(await walk(cfg.toReturn, `${tag}: walk to the return window`))) continue;
      await sleep(350);
      s = await now();
      ok(s.use === `${id}:return`, `${tag}: the return window can be used`, `prompt: ${s.use}`);
      await press('interact', 1100);
      s = await now();
      ok(s.phase === 'none', `${tag}: plate returned`, `phase ${s.phase}`);
    } else if (!(await walk([cfg.toSeat[cfg.toSeat.length - 1], cfg.toSeat[0]], `${tag}: back to the passage`))) continue;

    // and out
    const from = await ev(() => window.__t.me());
    const first = wayOut.leave[0];
    const lane = [[from[0], cfg.lineY], [first[0], cfg.lineY]];
    if (!(await walk([...lane, ...wayOut.leave], `${tag}: walk out by the ${outName} door`))) continue;
    await sleep(500);
    const end = await ev(() => {
      const g = window.__game;
      const p = g.player.body.position;
      const r = g.renderer.info.render;
      return { zone: g.heroes.currentZone, off: +(p.y - g.campus.heightAt(p.x, p.z)).toFixed(2), phase: window.__t.mess.phase, fps: Math.round(g.fps), calls: r.calls, tris: r.triangles };
    });
    // a covered walkway has a zone and a paved floor of its own
    ok(!String(end.zone).startsWith(id + ':') && Math.abs(end.off) < 0.6 && end.phase === 'none', `${tag}: out by the ${outName} door, on the ground`, `zone ${end.zone}, ${end.off} m above the ground | ${end.fps} fps, ${end.calls} draw calls, ${end.tris} triangles`);
  }
}

const { browser, page, logs } = await launch({ width: 1280, height: 720 });
try {
  if (!halls.length) ok(false, 'no hall to check', 'no src/heroes/mess_c.hero.json or mess_d.hero.json with a route in this test');
  for (const id of halls) {
    console.log(`\n== ${id}${bg ? ' (load=bg)' : ''}`);
    if (!bg) fileChecks(id);
    await hallChecks(page, id);
  }
} catch (err) {
  ok(false, 'the check ran to the end', String(err?.stack ?? err));
} finally {
  const mine = [...new Set(logs)].filter((l) => /mess|pageerror/i.test(l));
  if (mine.length) console.log('console:\n' + mine.slice(0, 20).join('\n'));
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} FAILED:\n  ${fails.join('\n  ')}` : '\nall ok');
process.exit(fails.length ? 1 : 0);
