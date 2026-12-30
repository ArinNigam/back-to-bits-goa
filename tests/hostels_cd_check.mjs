// Hostels check (AH-7/8/9, the C side, the D side): every block stands properly on its ground and can be
// walked through.
//
// For each model and each of its placements (the first one and its copies):
//   - the model is loaded and within its budget (triangles and draw calls of the outside)
//   - no courtyard floor is below the terrain (the ground would show through it)
//   - the steps of every gateway come down to within one step of the ground, and are not buried at the top
//   - the name board says the right hostel, and the courtyard is a zone that belongs to the right place
//   - the A and C side blocks have the plan the owner described: nothing across a courtyard above the common room, and
//     a stair hall in the middle of each end wing (AH-7/8/9 and CH-2/3 one courtyard, CH-1/4/5 two)
//   - the bot walks every route in blender/footprints/<model>.site.json (in through a gateway, along the
//     corridor, across the courtyard, out by another gateway) without getting stuck or falling through
//
//   node tests/hostels_cd_check.mjs                 all eight models, one after the other
//   node tests/hostels_cd_check.mjs dh_a ch_7       only these
//   node tests/hostels_cd_check.mjs site dh_a       only the ground checks, and print the lift each placement needs
//   HOSTEL_OUT=<dir> node tests/hostels_cd_check.mjs ...   a trial build of blender/hostel_common.py (models and site files there)
//   node tests/hostels_cd_check.mjs bg              the real loading mode (load=bg, whole campus): the models arrive in the
//                                                    background after the game starts; each one then holds the player up
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openGame, sleep } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALL = ['ah_78', 'ah_9', 'ch_a', 'ch_b', 'ch_7', 'dh_a', 'dh_5', 'dh_6'];
const args = process.argv.slice(2);
const siteOnly = args[0] === 'site';
const bgOnly = args[0] === 'bg';
const want = args.filter((a) => a !== 'site' && a !== 'bg');
const models = (want.length ? want : ALL).filter((m) => fs.existsSync(path.join(ROOT, 'src/heroes', `${m}.hero.json`)));
const OUT = process.env.HOSTEL_OUT;
const siteOf = (m) => {
  const trial = OUT && path.join(OUT, `${m}.site.json`);
  return JSON.parse(fs.readFileSync(trial && fs.existsSync(trial) ? trial : path.join(ROOT, 'blender/footprints', `${m}.site.json`), 'utf8'));
};
const PLAN = { ah_78: { courts: 1, stairs: 2 }, ah_9: { courts: 1, stairs: 2 }, ch_a: { courts: 2, stairs: 2 }, ch_b: { courts: 1, stairs: 2 } };
const MAX_TRIS = 25000;
const MAX_CALLS = 12;

const fails = [];
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
  if (!cond) fails.push(what);
};

const { browser, page, logs } = await launch({ width: 1280, height: 720 });
try {
  for (const m of OUT ? ALL : []) {
    const f = path.join(OUT, `${m}.glb`);
    if (fs.existsSync(f)) await page.route(`**/models/${m}.glb*`, (r) => r.fulfill({ body: fs.readFileSync(f), contentType: 'model/gltf-binary' }));
  }
  if (bgOnly) {
    // The real game: nothing is filtered, far models come in after the first frame.
    const t0 = Date.now();
    await openGame(page, { load: 'bg', freeze: '1' }); // freeze skips the title screen, as in every test
    const atStart = await page.evaluate((ids) => ids.filter((id) => !!window.__game.heroes.get(id)), models);
    console.log(`     in place at the first frame: ${atStart.join(', ') || 'none of these (they are far from the start point)'}`);
    const arrived = {};
    for (let i = 0; i < 240 && Object.keys(arrived).length < models.length; i++) {
      const now = await page.evaluate((ids) => ids.filter((id) => !!window.__game.heroes.get(id)), models);
      for (const id of now) arrived[id] ??= +((Date.now() - t0) / 1000).toFixed(1);
      if (Object.keys(arrived).length < models.length) await sleep(500);
    }
    for (const model of models) {
      ok(model in arrived, `${model}: arrives in the background`, model in arrived ? `${arrived[model]} s after the page opened` : 'never arrived in 120 s');
      if (!(model in arrived)) continue;
      const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/heroes', `${model}.hero.json`), 'utf8'));
      const site = siteOf(model);
      for (const p of [spec, ...(spec.copies ?? [])]) {
        const a = ((p.angle ?? 0) * Math.PI) / 180;
        const [x0, y0, x1, y1] = site.courts[0].rect;
        const lx = (x0 + x1) / 2 + 1.1, ly = y0 + 1.5;
        const mid = [p.x + lx * Math.cos(a) - ly * Math.sin(a), p.z - lx * Math.sin(a) - ly * Math.cos(a)];
        const z = await page.evaluate(
          async ({ mid, py, gz, bid, place }) => {
            const g = window.__game;
            const y = (py ?? g.campus.buildingsById.get(bid)?.base ?? g.campus.heightAt(mid[0], mid[1])) + gz;
            g.setPaused(true);
            g.bot.teleport(mid[0], mid[1], y + 1.2);
            g.bot.simWait(1.2);
            const pos = g.player.body.position;
            const out = { h: +(pos.y - y).toFixed(2), grounded: g.player.body.grounded };
            g.setPaused(false);
            await new Promise((r) => setTimeout(r, 500));
            // the girls' hostels are closed to the player: the residence plugin puts him back where he last was allowed
            const res = g.service('residence');
            const p = g.player.body.position;
            const closed = !!res?.hostels.some((h) => h.place === place);
            return { ...out, zone: g.heroes.currentZone, closed, away: +Math.hypot(p.x - mid[0], p.z - mid[1]).toFixed(1), inside: !!res?.inside(p.x, p.y, p.z) };
          },
          { place: p.vars?.place ?? '', mid, py: typeof p.y === 'number' ? p.y : null, gz: site.courts[0].z, bid: (p.replaces ?? [])[0] ?? '' },
        );
        const name = p.vars?.name ?? p.id;
        ok(z.grounded && Math.abs(z.h) < 0.6, `${name}: the player stands on the courtyard floor`, `${z.h} m above it`);
        if (z.closed) ok(!z.inside && z.away > 15, `${name}: closed to the player, who is put back outside`, `${z.away} m away`);
        else ok(typeof z.zone === 'string' && z.zone.startsWith(`${p.id}:`), `${name}: the courtyard is a zone of this placement`, String(z.zone));
      }
    }
  }
  for (const model of bgOnly ? [] : models) {
    const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/heroes', `${model}.hero.json`), 'utf8'));
    const site = siteOf(model);
    const placements = [{ ...spec, id: spec.id, first: true }, ...(spec.copies ?? [])];
    console.log(`\n== ${model} (${placements.map((p) => p.vars?.name ?? p.id).join(', ')})`);
    await openGame(page, { freeze: '1', heroes: model, only: 'nav' });
    await sleep(800);

    // ---- the model itself
    const info = await page.evaluate((id) => {
      const g = window.__game;
      const hero = g.heroes.get(id);
      if (!hero) return null;
      let tris = 0, calls = 0, det = 0, detCalls = 0;
      hero.root.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        let inside = false, detail = false, door = false;
        for (let n = o; n && n !== hero.root; n = n.parent) {
          if (n.name.startsWith('INT_')) inside = true;
          if (n.name.startsWith('DET_')) detail = true;
          if (n.name.startsWith('DOOR_')) door = true;
        }
        if (inside) return;
        const t = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
        tris += t;
        calls += 1;
        if (detail) { det += t; detCalls += 1; }
        void door;
      });
      return { tris, calls, det, detCalls, signs: hero.markers.filter((m) => m.type === 'sign').map((m) => String(m.extras.text)), zones: hero.markers.filter((m) => m.type === 'zone').length };
    }, model);
    ok(!!info, `${model}: the model is loaded`);
    if (!info) continue;
    ok(info.tris <= MAX_TRIS, `${model}: outside is within ${MAX_TRIS} triangles`, `${info.tris} (${info.det} of them small detail that is hidden when far)`);
    ok(info.calls <= MAX_CALLS, `${model}: outside is within ${MAX_CALLS} draw calls`, `${info.calls}`);

    for (const p of placements) {
      const name = p.vars?.name ?? p.id;
      const a = ((p.angle ?? 0) * Math.PI) / 180;
      const world = ([lx, ly]) => [p.x + lx * Math.cos(a) - ly * Math.sin(a), p.z - lx * Math.sin(a) - ly * Math.cos(a)];
      // ---- ground: courtyards above the terrain, steps down to it
      const courtPts = site.courts.map((c) => {
        const [x0, y0, x1, y1] = c.rect;
        const pts = [];
        for (let x = x0; x <= x1 + 1e-6; x += Math.min(2, (x1 - x0) / 4)) for (let y = y0; y <= y1 + 1e-6; y += Math.min(2, (y1 - y0) / 4)) pts.push(world([x, y]));
        return { z: c.z, pts };
      });
      const gatePts = site.gates.map((gt) => ({ top: world(gt.top), foot: world(gt.foot), topZ: gt.top[2], footZ: gt.foot[2] }));
      const ground = await page.evaluate(
        ({ p, courtPts, gatePts }) => {
          const g = window.__game;
          const c = g.campus;
          const b = p.replaces?.length ? c.buildingsById.get(p.replaces[0]) : undefined;
          const pad = b?.base ?? c.heightAt(p.x, p.z);
          const y = typeof p.y === 'number' ? p.y : pad;
          return {
            pad,
            y,
            courts: courtPts.map((ct) => Math.max(...ct.pts.map((q) => c.heightAt(q[0], q[1]))) - (y + ct.z)),
            gates: gatePts.map((gt) => ({ top: c.heightAt(gt.top[0], gt.top[1]) - (y + gt.topZ), foot: c.heightAt(gt.foot[0], gt.foot[1]) - (y + gt.footZ) })),
          };
        },
        { p, courtPts, gatePts },
      );
      const worst = Math.max(...ground.courts, -9);
      ok(worst <= -0.03, `${name}: courtyard floors are above the terrain`, `terrain reaches ${worst.toFixed(2)} m relative to the floor`);
      if (siteOnly) console.log(`     ${name}: pad ${ground.pad.toFixed(2)}, placed at ${ground.y.toFixed(2)}; to clear the terrain by 6 cm it needs y = ${(ground.y + Math.max(0, worst + 0.06)).toFixed(2)} (lift ${(ground.y + Math.max(0, worst + 0.06) - ground.pad).toFixed(2)})`);
      ground.gates.forEach((gt, i) => {
        // foot: the ground may lie up to one step (0.4 m) below the last tread, or anywhere above it (the flight sinks in)
        ok(gt.foot >= -0.4, `${name}: gateway ${i + 1} steps reach the ground`, `ground is ${gt.foot.toFixed(2)} m from the last tread`);
        ok(gt.top <= 0.3, `${name}: gateway ${i + 1} is not buried`, `ground is ${gt.top.toFixed(2)} m above the porch floor`);
      });
      if (siteOnly) continue;

      // ---- markers
      const want = `HOSTEL|${name}`;
      const marks = await page.evaluate(
        ({ id, pid, first }) => {
          const g = window.__game;
          const hero = g.heroes.get(id);
          const mine = hero.markers.filter((m) => (m.placement?.id ?? m.copy ?? null) === pid);
          return { boards: hero.markers.filter((m) => m.type === 'sign').map((m) => String(m.extras.text)), n: mine.length, first };
        },
        { id: model, pid: p.id, first: !!p.first },
      );
      ok(marks.boards.includes(want), `${name}: the name board reads "${want.replace('|', ' / ')}"`);

      // ---- the plan: open courtyards, a stair hall in the middle of the end wings
      const plan = PLAN[model];
      if (plan) {
        ok(site.courts.length === plan.courts && (site.stairs ?? []).length === plan.stairs, `${name}: ${plan.courts} courtyard${plan.courts > 1 ? 's' : ''} and ${plan.stairs} stair halls`, `${site.courts.length}, ${(site.stairs ?? []).length}`);
        const rays = [];
        for (const { rect: [x0, y0, x1, y1] } of site.courts) for (const z of [5.3, 7.9]) for (let k = 0; k <= 8; k++) {
          const y = y0 + 0.8 + ((y1 - y0 - 1.6) * k) / 8;
          rays.push({ a: world([x0 + 2.0, y]), b: world([x1 - 2.0, y]), z, want: null });
        }
        const open = rays.length;
        for (const [front, before] of site.stairs ?? []) for (const z of [1.5, 5.0, 8.5]) rays.push({ a: world(before), b: world(front), z, want: 3 });
        const hits = await page.evaluate(({ rays, y }) => rays.map(({ a, b, z }) => {
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const h = window.__game.physics.raycast(a[0], y + z, a[1], (b[0] - a[0]) / L, 0, (b[1] - a[1]) / L, L + 0.5);
          return h ? +(h.toi ?? h.distance).toFixed(2) : null;
        }), { rays: rays.map((r, i) => (i < open ? { ...r, b: [r.b[0] - (r.b[0] - r.a[0]) * 0.03, r.b[1] - (r.b[1] - r.a[1]) * 0.03] } : r)), y: ground.y });
        const across = hits.slice(0, open).filter((h) => h !== null);
        ok(!across.length, `${name}: nothing stands across a courtyard above the common room (${open} rays)`, across.slice(0, 5).join(' '));
        ok(hits.slice(open).every((h) => h !== null && Math.abs(h - 3) < 0.1), `${name}: the stair halls stand in the middle of the end wings, on every floor`, hits.slice(open).join(' '));
      }

      // ---- walks
      for (const [wname, pts] of Object.entries(site.walks ?? {})) {
        const way = pts.map(world);
        const res = await page.evaluate(
          ({ way, y }) => {
            const g = window.__game;
            g.setPaused(true);
            const c = g.campus;
            g.bot.teleport(way[0][0], way[0][1], Math.max(c.heightAt(way[0][0], way[0][1]), -999) + 1.2);
            g.bot.simWait(1.0);
            const start = g.player.body.position.y;
            const r = g.bot.simPath(way.slice(1), { tol: 0.45, maxSteps: 2400 });
            let low = 0;
            const pos = g.player.body.position;
            low = pos.y - c.heightAt(pos.x, pos.z);
            const zone = g.heroes.currentZone;
            // stand in the middle of the route for the zone name (the courtyard or a corridor)
            return { reached: r.reached, failedAt: r.failedAt, steps: r.steps, x: +r.x.toFixed(1), z: +r.z.toFixed(1), py: +pos.y.toFixed(2), start: +start.toFixed(2), low: +low.toFixed(2), zone, y };
          },
          { way, y: ground.y },
        );
        ok(res.reached, `${name}: walk "${wname}" (${way.length} points)`, res.reached ? `${res.steps} steps` : `stuck before point ${res.failedAt + 2} at ${res.x}, ${res.z} (height ${res.py}, model point ${JSON.stringify(pts[res.failedAt + 1])})`);
        ok(res.low > -1.0, `${name}: walk "${wname}" does not fall through the ground`, `${res.low} m above the terrain at the end`);
      }
      // ---- the courtyard is a zone of this hostel and marks the place as visited
      if (site.courts.length) {
        const [x0, y0, x1, y1] = site.courts[0].rect;
        const mid = world([(x0 + x1) / 2 + 1.1, y0 + 1.5]);
        const z = await page.evaluate(
          async ({ mid, y, gz, place }) => {
            const g = window.__game;
            g.setPaused(true);
            g.bot.teleport(mid[0], mid[1], y + gz + 1.2);
            g.bot.simWait(1.2);
            const p = g.player.body.position;
            const h = +(p.y - (y + gz)).toFixed(2);
            const grounded = g.player.body.grounded;
            // zones are worked out by the running game, not by the simulated steps
            g.setPaused(false);
            await new Promise((r) => setTimeout(r, 500));
            const pl = g.places?.get?.(place);
            return { zone: g.heroes.currentZone, h, grounded, place: pl ? { door: !!pl.door } : null };
          },
          { mid, y: ground.y, gz: site.courts[0].z, place: p.vars?.place ?? '' },
        );
        ok(z.grounded && Math.abs(z.h) < 0.6, `${name}: the player stands on the courtyard floor`, `${z.h} m above it`);
        ok(typeof z.zone === 'string' && z.zone.startsWith(`${p.id}:`), `${name}: the courtyard is a zone of this placement`, String(z.zone));
      }
    }
  }
} finally {
  const bad = logs.filter((l) => !/favicon|DevTools|\[vite\]/.test(l));
  if (bad.length) console.log('\nconsole:\n' + [...new Set(bad)].slice(0, 20).join('\n'));
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} FAILED:\n - ${fails.join('\n - ')}` : '\nall hostel checks passed');
process.exit(fails.length ? 1 : 0);
