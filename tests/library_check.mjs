// The Library's rooms as the owner described them (1 Jan 2027): portraits on the LEFT of the passage, conference
// room on the right, then the reading hall to the right with the big portrait at the far end, and the reading
// lounge beside the conference room. Walks the whole route and checks floors, seats and zones.
//   WAIT=600 tmp/browser_queue.sh node tests/library_check.mjs [pics]
import { fileURLToPath } from 'node:url';
import { launch, openGame, sleep } from './lib.mjs';
let bad = 0;
const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const { browser, page, logs } = await launch({ width: 1280, height: 800 });
// building frame (x, y, z up) of blender/library.py -> world
const setup = () => {
  const g = window.__game;
  const hero = g.heroes.markers('entrance').find((m) => m.hero?.startsWith?.('library') || m.placement === 'library');
  let n = hero.node; while (n && !/^library/.test(n.name) && n.parent?.parent) n = n.parent;
  const V = g.camera.position.constructor;
  const root = g.heroes.markers('zone').find((m) => m.placement === 'library').node.parent;
  root.updateWorldMatrix(true, false);
  window.__w = (x, y, z = 0.45) => new V(x, z, -y).applyMatrix4(root.matrixWorld);
};
try {
  await openGame(page, { freeze: 1, t: 15, w: 'clear', q: 'high', at: '252,-60' });
  await page.evaluate(setup);
  const walk = async (name, from, pts, zone) => {
    const r = await page.evaluate(([name, from, pts, zone]) => {
    const g = window.__game, W = window.__w;
    if (from) { const a = W(from[0], from[1], from[2] ?? 0.5); g.bot.teleport(a.x, a.z, a.y); g.bot.simWait(0.4); }
    const r = g.bot.simPath(pts.map((p) => { const q = W(p[0], p[1]); return [q.x, q.z]; }), { hop: false, tol: 0.35, maxSteps: 900 });
    const p = g.player.body.position, f = W(0, 0, 0.45).y;
    return { name, ...r, floor: +(p.y - f).toFixed(2), want: zone };
  }, [name, from, pts, zone]);
    await sleep(450);      // zones and the place label follow in the next frames
    return { ...r, ...(await page.evaluate(() => ({ zone: window.__game.heroes.currentZone, place: window.__game.places.current?.id }))) };
  };
  // free floor of the hall on a 20 cm grid (a person is 30 cm in radius), and a way through it
  const route = (a, b) => page.evaluate(([a, b]) => {
    const g = window.__game, W = window.__w, s = 0.2, x0 = -42, y0 = -32, nx = 120, ny = 120, top = W(0, 0, 1.7).y, fl = W(0, 0, 0.45).y;
    const solid = new Uint8Array(nx * ny), N = (x, y) => Math.round((y - y0) / s) * nx + Math.round((x - x0) / s);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = W(x0 + i * s, y0 + j * s); const h = g.physics.raycast(q.x, top, q.z, 0, -1, 0, 4); if (!h || top - h.toi > fl + 0.2 || h.toi < 0.01) solid[j * nx + i] = 1; }
    const free = (i, j) => { for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { if (a * a + b * b > 5) continue; const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= nx || v >= ny || solid[v * nx + u]) return false; } return true; };
    const from = new Int32Array(nx * ny).fill(-1), S = N(...a), E = N(...b), Q = [S]; from[S] = S;
    for (let k = 0; k < Q.length && from[E] < 0; k++) { const c = Q[k], i = c % nx, j = (c / nx) | 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const d = (j + v) * nx + i + u; if (from[d] < 0 && free(i + u, j + v)) { from[d] = c; Q.push(d); } } }
    if (from[E] < 0) return null;
    const P = []; for (let c = E; c !== S; c = from[c]) P.push([x0 + (c % nx) * s, y0 + ((c / nx) | 0) * s]);
    return P.reverse().filter((_, i, l) => i % 3 === 2 || i === l.length - 1);
  }, [a, b]);
  const pic = [-40.6, -17.2], lane = [-32.4, -10.0], pass = [-20.9, -10.4];
  const there = await route(lane, pic), back = await route(pic, pass);
  ok(there && back, 'there is free floor from the lounge door to the portrait and back to the passage ' + JSON.stringify(there));
  const legs = [
    ['front door to the passage', [-19, 24.6], [[-19, 20], [-21.3, 14.6], [-21.3, 10], [-21, 2.5], [-20.9, -2]], 'corridor'],
    ['passage to the conference room (right)', null, [[-20.9, -6.4], [-24.6, -6.4]], 'conf'],
    ['to the whiteboard and the TV', null, [[-29.2, -6.6], [-29.2, -0.2]], 'conf'],
    ['back out and straight on into the hall', null, [[-29.2, -6.6], [-24.6, -6.4], [-20.9, -6.4], [-20.9, -10.4]], null],
    ['turn right, along the aisle to the lounge door', null, [[-25, -10.0], [-32.35, -10.0], [-32.35, -6.9], [-33.2, -5.9]], 'lounge'],
    ['from the lounge to the big portrait', null, [[-32.35, -6.9], lane, ...(there ?? [pic])], 'hall'],
    ['from the portrait back to the passage', null, back ?? [pass], 'hall'],
    ['along the side aisle of the hall', null, [[-20.9, -17], [-21, -23.9]], 'hall'],
  ];
  for (const l of legs) {
    const r = await walk(...l);
    ok(r.reached && Math.abs(r.floor) < 0.12 && (!r.want || r.zone === 'library:' + r.want) && r.place === 'library', `${r.name} ${JSON.stringify(r.reached ? { zone: r.zone, place: r.place, floor: r.floor } : r)}`);
  }
  // the curved wings: tables along the back windows, the stacks in the middle, and still room to walk between them
  const Pl = (r, t) => [-19 + r * Math.sin((t * Math.PI) / 180), 92.7 - r * Math.cos((t * Math.PI) / 180)];
  for (const [n, ts] of [['west', [-6, -8, -10, -12, -14.0, -16, -18, -20]], ['east', [8, 10, 12, 14, 16, 18, 20]]]) {
    const r = await walk(`aisle between the stacks and the window tables, ${n}`, Pl(77.1, ts[0]), ts.slice(1).map((t) => Pl(Math.abs(t) === 14 ? 77.05 : 76.95, t)), null);
    ok(r.reached && Math.abs(r.floor) < 0.12 && r.place === 'library', `${r.name} ${JSON.stringify(r)}`);
  }
  // the compartment in the wall across the passage (owner's photo): cooler at the end, washrooms on the left
  const H = (x, y) => [y - 10.1, -x - 29.05];      // the hall's own frame -> building
  const wash = [
    ['hall to the recessed compartment and the water cooler', H(-13.2, -10.2), [H(-13.65, -8.6), H(-13.65, -6.2), H(-13.2, -5.0), H(-13.2, -1.95)], 'wash'],
    ['into the boys washroom on the left', null, [H(-13.2, -5.4), H(-14.9, -5.4), H(-15.4, -5.4)], 'boys'],
    ['and back out to the hall', null, [H(-13.3, -5.4), H(-13.65, -6.2), H(-13.65, -8.6), H(-13.2, -10.2)], 'hall'],
  ];
  for (const l of wash) {
    const r = await walk(...l);
    const prompt = await page.evaluate(() => window.__game.interact.current?.id ?? null);
    ok(r.reached && Math.abs(r.floor) < 0.12 && r.zone === 'library:' + r.want && r.place === 'library', `${r.name} ${JSON.stringify({ ...r, prompt })}`);
    if (l[3] === 'wash') ok(prompt === 'library:cooler', 'the cooler offers water');
  }
  const shut = await page.evaluate((p) => { const g = window.__game, W = window.__w, a = W(p[0][0], p[0][1], 0.5); g.bot.teleport(a.x, a.z, a.y); g.bot.simWait(0.3); const q = W(p[1][0], p[1][1]); return g.bot.simPath([[q.x, q.z]], { hop: false, tol: 0.3, maxSteps: 200 }).reached; }, [H(-13.2, -2.2), H(-15.2, -2.2)]);
  ok(!shut, 'the girls washroom stays shut');
  // where the portrait wall meets the stair hall there was a hole to the lawn (owner's screenshot), on both floors
  for (const [z, t] of [[0.5, 'ground floor'], [3.95, 'first floor']]) {
    const x = await page.evaluate((z) => { const g = window.__game, W = window.__w, a = W(-19.6, 0.7, z), q = W(-16.5, 0.7); g.bot.teleport(a.x, a.z, a.y); g.bot.simWait(0.3); return g.bot.simPath([[q.x, q.z]], { hop: false, tol: 0.3, maxSteps: 200 }).dist; }, z);
    ok(x > 1.5, `no way out beside the portraits, ${t} (${x} m short)`);
  }
  // upstairs, over the passage and round the gallery
  const up = await page.evaluate(() => {
    const g = window.__game, W = window.__w, a = W(-20.9, -2, 3.95);
    g.bot.teleport(a.x, a.z, a.y); g.bot.simWait(0.4);
    const r = g.bot.simPath([[-20.9, -10.3], [-22.6, -11.6], [-22.6, -23.4], [-22.6, -11.6], [-25.3, -9.0]].map((p) => { const q = W(p[0], p[1]); return [q.x, q.z]; }), { hop: false, tol: 0.4, maxSteps: 900 });
    return { ...r, floor: +(g.player.body.position.y - W(0, 0, 3.85).y).toFixed(2) };
  });
  ok(up.reached && Math.abs(up.floor) < 0.12, 'first floor gallery ' + JSON.stringify(up));
  // where things are, seen by somebody walking in
  const at = await page.evaluate(() => {
    const g = window.__game, V = g.camera.position.constructor;
    const root = g.heroes.markers('zone').find((m) => m.placement === 'library').node.parent, inv = root.matrixWorld.clone().invert();
    const L = (t, n) => { const m = g.heroes.markers(t).find((q) => q.placement === 'library' && q.name === n); if (!m) return null; const v = new V().copy(m.position).applyMatrix4(inv); return [+v.x.toFixed(1), +(-v.z).toFixed(1)]; };
    const seats = g.heroes.markersOf?.('seat') ?? g.heroes.markers('seat').filter((q) => q.placement === 'library');
    const sunk = seats.filter((s) => { const f = g.physics.raycast(s.position.x, s.position.y + 1.6, s.position.z, 0, -1, 0, 4); return !f || s.position.y + 1.6 - f.toi < s.position.y - 0.1; }).map((s) => s.name);
    return { plaque: L('decal', 'plaque'), conf: L('zone', 'conf'), lounge: L('zone', 'lounge'), pic: L('decal', 'hallpic'), hall: L('zone', 'hall'), passage: L('zone', 'corridor'), seats: seats.length, sunk };
  });
  console.log(JSON.stringify(at));
  // walking in means going towards -y, so left is +x
  ok(at.plaque[0] > at.passage[0] + 2, 'portraits on the left of the passage');
  ok(at.conf[0] < at.passage[0] - 4, 'conference room on the right');
  ok(at.hall[0] < at.passage[0] - 5 && at.hall[1] < at.passage[1] - 8, 'reading hall further on, to the right');
  ok(at.pic[0] < -42, 'the big portrait on the far wall');
  ok(at.lounge[0] < at.conf[0] && Math.abs(at.lounge[1] - at.conf[1]) < 1, 'reading lounge beside the conference room');
  ok(at.seats > 20 && !at.sunk.length, `${at.seats} seats stand on a floor ${at.sunk}`);
  // everybody who works here or teaches only says lines of their own job, 60 times each, in five places
  const talk = await page.evaluate(() => {
    const g = window.__game, c = g.services.get('npc')?.crowd;
    if (!c) return null;
    const d = c.lines.data, out = { roles: {}, wrong: [], agents: 0, studentSays: 0 };
    for (const role of Object.keys(d.role)) {
      if (role === 'wingie') continue;
      out.roles[role] = d.role[role].length;
      for (const place of ['library', 'nab', 'b_dome', 'food_king', null])
        for (let i = 0; i < 60; i++) {
          const t = c.lines.talk({ place, role, hour: i % 24, rain: i % 2, exam: i % 3 === 0 });
          if (!d.role[role].includes(t)) out.wrong.push(role + ': ' + t);
        }
    }
    // the real people standing around: everybody who is not a student
    const say = c.say; let said = null; c.say = (a, t) => { said = t; };
    for (const a of c.agents) {
      if (a.role === 'student' || a.role === 'wingie' || a.onTalk) continue;
      out.agents++;
      for (let i = 0; i < 12; i++) {
        said = null; c.talk(a);
        const own = [...(a.lines ?? []), ...(d.role[a.role] ?? []), ...(d.role.librarian ?? [])];
        if (said && !own.includes(said)) out.wrong.push(a.role + '@' + a.place + ': ' + said);
      }
    }
    c.say = say;
    return out;
  });
  console.log('talk', JSON.stringify({ ...talk, wrong: talk?.wrong.slice(0, 5) }));
  ok(talk && talk.agents > 3 && !talk.wrong.length, `${talk?.agents} people at work only say lines of their own job`);
  if (process.argv[2] === 'pics') {
    const W = 'screenshots/wip/';
    const shots = { lib1_link: [-20.9, 12.6, 2.2, -21.1, -6, 1.6], lib2_passage: [-21.3, 0.6, 2.1, -20.9, -12, 1.7], lib3_conf: [-24.2, -7.3, 2.3, -28.2, -1, 1.1], lib4_hall: [-24.0, -20.6, 2.9, -40, -14.6, 2.7], lib5_back: [-38.9, -17.2, 2.4, -20, -17.25, 3.6],
      lib6_lounge: [-31.6, -7.2, 2.2, -38, -1.5, 1.3], lib7_lounge_out: [-33.5, -13.4, 2.1, -31.5, -5, 1.6], lib8_air: [-75, -60, 42, -22, -8, 3], lib9_glass: [-20, -5.2, 2.0, -25.5, 0.2, 1.7], lib10_west: [-62, -18, 5, -42, -17, 4], lib11_picture: [-34.5, -17.25, 2.2, -42, -17.25, 2.3], lib12_gap1: [-21.5, -5.5, 2.1, -18.2, -8.1, 2.0], lib14_wash: [...H(-12.6, -12.6), 2.2, ...H(-13.4, -7.5), 1.6], lib15_cooler: [...H(-12.9, -6.6), 2.1, ...H(-13.5, -0.8), 1.4], lib16_boys: [...H(-14.7, -5.0), 2.1, ...H(-16.6, -5.2), 1.3], lib17_basin: [...H(-16.0, -6.3), 2.1, ...H(-15.2, -3.9), 1.4], lib18_owner: [-22.6, 2.3, 2.1, -17.0, 0.3, 1.9], lib19_corner: [-39.5, -4.0, 2.2, -42.9, -8, 1.6], lib20_win: [...Pl(77.0, -6.0), 2.2, ...Pl(77.9, -14.5), 1.2], lib21_sock: [...Pl(76.9, -12.6), 2.0, ...Pl(78.9, -13.4), 1.25], lib22_east: [...Pl(77.0, 8.6), 2.2, ...Pl(77.9, 16.0), 1.2], lib13_gap2: [-27, -5.5, 2.2, -23.9, 0.9, 1.9] };
    for (const [k, c] of Object.entries(shots)) {
      if (process.argv[3] && !process.argv[3].split(',').some((q) => k.startsWith(q + '_'))) continue;
      await page.evaluate((c) => {
        const g = window.__game, a = window.__w(c[0], c[1], c[2]), t = window.__w(c[3], c[4], c[5]);
        const s = window.__w(c[0], c[1], 0.5);
        if (c[2] < 4) g.bot.teleport(s.x, s.z, s.y);
        g.player.avatar.root.visible = false;
        g.follow.override = (cam) => { cam.position.copy(a); cam.lookAt(t); };
      }, c);
      await sleep(1100);
      await page.screenshot({ path: fileURLToPath(new URL('../' + W + k + '.png', import.meta.url)) });
    }
  }
  const errs = logs.filter((l) => /pageerror|\[error\]|atlas is full/.test(l));
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'ran to the end: ' + e.message); }
await browser.close();
console.log(bad ? bad + ' FAILED' : 'ALL PASSED');
process.exit(bad ? 1 : 0);
