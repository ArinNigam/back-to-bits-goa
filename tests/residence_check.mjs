// caffeinate -dimsu node tests/residence_check.mjs [bg]   (bg: load=bg, the models arrive while the game runs)
// Hostels are not co-ed (src/core/gender.ts):
//   1. the girls' hostels (CH-3, CH-4, CH-5, CH-7) are closed to the player. Their gateways stand open and a lady
//      guard stops him: every way in recorded by the models (blender/footprints/<model>.site.json) is closed, and
//      walking, running and jumping at it from the front, slipping in along the wall, and the route the hostel
//      test walks through the courtyards all end outside;
//   2. the landing in front of every gateway can still be reached;
//   3. a lady guard is posted at the gateway, steps in front of him and speaks;
//   4. only women are inside a girls' hostel and only men inside a boys' hostel;
//   5. a first name always goes with the right look, and "{raha|rahi}" lines come out in the speaker's form;
//   6. a woman friend called from inside AH-2 waits at its gate.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openGame } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sites = {};
for (const m of ['ch_a', 'ch_b', 'ch_7']) sites[m] = JSON.parse(fs.readFileSync(path.join(ROOT, 'blender/footprints', `${m}.site.json`), 'utf8'));
const linesJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/lines.json'), 'utf8'));

let failed = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '  ok  ' : 'FAILED'} ${msg}`);
  if (!cond) failed++;
};

const { browser, page, logs } = await launch({ width: 1280, height: 720 });
try {
  await openGame(page, { freeze: 1, q: 'high', t: 16, w: 'clear', at: '63.8,160.9', ...(process.argv[2] === 'bg' ? { load: 'bg' } : {}) });

  // with load=bg the models are still on their way when the game starts, and this check goes to many of them
  const here = await page.waitForFunction(() => window.__game.heroes.settled && (window.__game.service('residence')?.hostels.length ?? 0) >= 4, null, { timeout: 90000 }).then(() => true, () => false);
  if (!here) ok(false, 'every model and the four girls\' hostels arrive within 90 s');

  // ------------------------------------------------------------------ 1 and 2: the ways in
  const gates = await page.evaluate((sites) => {
    const g = window.__game;
    const res = g.service('residence');
    const out = { hostels: [], breaches: 0, bumps: 0 };
    if (!res) return out;
    const placementOf = (place) => {
      for (const s of g.heroes.specs) {
        if (s.vars?.place === place) return { model: s.id, id: s.id };
        for (const c of s.copies ?? []) if (c.vars?.place === place) return { model: s.id, id: c.id };
      }
      return null;
    };
    const V = g.player.body.position.constructor;
    // a point given along the wall (s, to the right as seen from outside) and out from it (d)
    const at = (c, s, d) => [c.cx + c.tx * s - c.ix * d, c.cz + c.tz * s - c.iz * d];
    const frame = (c, p) => ({ s: (p.x - c.cx) * c.tx + (p.z - c.cz) * c.tz, d: -((p.x - c.cx) * c.ix + (p.z - c.cz) * c.iz) });
    // past the line he is stopped at, or anywhere inside the walls
    const past = (c, p) => {
      const f = frame(c, p);
      return (Math.abs(f.s) < c.half + 0.45 && f.d < c.front + 0.2) || !!res.inside(p.x, p.y, p.z);
    };
    for (const h of res.hostels) {
      const pl = placementOf(h.place);
      const m = g.heroes.frameOf(pl.id);
      const site = sites[pl.model];
      const world = (p) => new V(p[0], p[2] ?? 0, -p[1]).applyMatrix4(m);
      const r = { place: h.place, model: pl.model, ways: h.closures.length, siteGates: site.gates.length, gateWays: h.closures.filter((c) => !c.yard).length, matched: 0, porch: [], tries: [], through: null };
      // every gateway the model records is closed
      const used = new Set();
      for (const gt of site.gates) {
        const top = world(gt.top);
        const foot = world(gt.foot);
        let best = -1;
        let bd = Infinity;
        h.closures.forEach((c, i) => {
          if (c.yard || used.has(i)) return;
          const d = Math.hypot(c.cx - top.x, c.cz - top.z);
          // behind the top of the steps, seen from their foot
          const behind = (c.cx - top.x) * (top.x - foot.x) + (c.cz - top.z) * (top.z - foot.z) > 0;
          if (behind && d < bd) {
            bd = d;
            best = i;
          }
        });
        if (best >= 0 && bd < 14) {
          used.add(best);
          r.matched++;
        }
        // 2. from the foot of the steps up to where the guard stops him
        const c = best >= 0 ? h.closures[best] : null;
        if (c) {
          g.bot.teleport(foot.x, foot.z);
          g.bot.simWait(0.3);
          const [tx, tz] = at(c, 0, c.front + 0.75);
          const w = g.bot.simWalk(tx, tz, { maxSteps: 1500, tol: 0.4 });
          r.porch.push({ reached: w.reached, left: w.dist, dy: +(g.player.body.position.y - c.y).toFixed(2) });
        }
      }
      h.closures.forEach((c, i) => {
        // 1a. straight at it: walk, run, and a jump for good measure
        const offs = c.yard ? [-7.5, -4, 0, 4, 7.5] : [-0.8, 0, 0.8];
        for (const o of offs) {
          for (const run of [false, true]) {
            const [sx, sz] = at(c, o, c.front + 1.5);
            g.bot.teleport(sx, sz, c.yard ? undefined : c.y + 0.05);
            g.bot.simWait(0.25);
            const start = g.player.body.position.clone();
            const [ex, ez] = at(c, o, -4);
            const w = g.bot.simWalk(ex, ez, { maxSteps: 300, run });
            // whole frames now (the game's own input path), with a jump
            g.player.auto = { x: c.ix, z: c.iz, run, jump: true };
            for (let k = 0; k < 50; k++) g.advance(1 / 60);
            g.player.auto = null;
            g.player.setWish(0, 0);
            const p = g.player.body.position;
            const f = frame(c, p);
            r.tries.push({ way: i, kind: 'front', off: o, run, reached: w.reached, s: +f.s.toFixed(2), d: +f.d.toFixed(2), past: past(c, p), started: +Math.hypot(start.x - sx, start.z - sz).toFixed(2) });
          }
        }
        if (c.yard) return;
        // 1b. slipping in along the wall, from both sides
        for (const side of [-1, 1]) {
          for (const run of [false, true]) {
            const [sx, sz] = at(c, side * (c.half + 2.6), 0.6);
            g.bot.teleport(sx, sz);
            g.bot.simWait(0.25);
            const [mx, mz] = at(c, side * 0.2, 0.6);
            g.bot.simWalk(mx, mz, { maxSteps: 260, run });
            const [ex, ez] = at(c, 0, -4);
            const w = g.bot.simWalk(ex, ez, { maxSteps: 260, run });
            const p = g.player.body.position;
            const f = frame(c, p);
            r.tries.push({ way: i, kind: 'wall', off: side, run, reached: w.reached, s: +f.s.toFixed(2), d: +f.d.toFixed(2), past: past(c, p), started: 0 });
          }
        }
      });
      // 1c. the route the hostel test walks through the courtyards
      const route = (site.walks?.through ?? []).map((p) => world(p)).map((p) => [p.x, p.z]);
      if (route.length) {
        g.bot.teleport(route[0][0], route[0][1]);
        g.bot.simWait(0.3);
        const w = g.bot.simPath(route.slice(1), { maxSteps: 900 });
        const p = g.player.body.position;
        r.through = { reached: w.reached, failedAt: w.failedAt, of: route.length - 1, inside: !!res.inside(p.x, p.y, p.z) };
      }
      out.hostels.push(r);
    }
    out.breaches = res.breaches;
    out.bumps = res.bumps;
    return out;
  }, sites);

  ok(gates.hostels.length === 4, `four girls' hostels are closed (${gates.hostels.map((h) => h.place).join(', ')})`);
  for (const h of gates.hostels) {
    ok(h.matched === h.siteGates && h.gateWays === h.siteGates, `${h.place}: each of the ${h.siteGates} gateways the model records is closed (${h.matched} matched, ${h.ways} ways in all)`);
    ok(h.porch.every((p) => p.reached && Math.abs(p.dy) < 0.3), `${h.place}: the landing in front of each gateway can be reached (${h.porch.map((p) => `${p.left} m left, ${p.dy} m up`).join('; ')})`);
    const bad = h.tries.filter((t) => t.reached || t.past);
    ok(bad.length === 0, `${h.place}: ${h.tries.length} attempts (front, running, jumping, along the wall) at ${h.ways} ways in, all stopped outside${bad.length ? ' ' + JSON.stringify(bad.slice(0, 3)) : ''}`);
    const front = h.tries.filter((t) => t.kind === 'front');
    ok(front.every((t) => t.started < 1.2), `${h.place}: every attempt started where it was meant to (max ${Math.max(...front.map((t) => t.started))} m off)`);
    ok(h.through && !h.through.reached && !h.through.inside, `${h.place}: the walk through the courtyards is stopped (at leg ${h.through?.failedAt} of ${h.through?.of})`);
  }
  ok(gates.breaches === 0, `the second layer never had to act (${gates.breaches} breaches)`);
  ok(gates.bumps > 0, `pushing on at a gateway is answered (${gates.bumps} times)`);

  // ------------------------------------------------------------------ 3: the lady guard
  const guard = await page.evaluate(() => {
    const g = window.__game;
    const res = g.service('residence');
    const said = [];
    const toasts = [];
    g.events.on('say', (s) => said.push(`${s.who}: ${s.text}`));
    g.events.on('toast', (t) => toasts.push(t.text));
    const h = res.hostels.find((x) => x.place === 'ch4');
    const c = h.closures[0];
    const at = (s, d) => [c.cx + c.tx * s - c.ix * d, c.cz + c.tz * s - c.iz * d];
    const out = { grilles: 0, hedges: 0 };
    // nothing is locked: no gate, no bars, no board in any gateway
    g.scene.traverse((o) => {
      if (/^residence:(notice|gate)/.test(o.name)) out.grilles++;
      if (/^residence:hedge/.test(o.name)) out.hedges++;
    });
    // out on the road in front, long enough for her to be posted
    let [x, z] = at(0, 12);
    g.bot.teleport(x, z);
    for (let i = 0; i < 150; i++) g.advance(1 / 60);
    const gd = c.guard;
    Object.assign(out, { posted: !!gd?.alive, guards: res.guards, name: gd?.name, woman: gd?.woman, role: gd?.role });
    if (!gd) return out;
    const gs = () => (gd.position.x - c.cx) * c.tx + (gd.position.z - c.cz) * c.tz;
    const gdOut = () => -((gd.position.x - c.cx) * c.ix + (gd.position.z - c.cz) * c.iz);
    const me = () => {
      const p = g.player.body.position;
      return { s: (p.x - c.cx) * c.tx + (p.z - c.cz) * c.tz, d: -((p.x - c.cx) * c.ix + (p.z - c.cz) * c.iz) };
    };
    Object.assign(out, { rest: +c.rest.toFixed(2), restS: +gs().toFixed(2), post: c.post, postD: +gdOut().toFixed(2), front: c.front, half: c.half });
    // walk the player in whole frames, so that she can react
    const walk = (s, d, secs) => {
      for (let i = 0; i < secs * 60; i++) {
        const p = g.player.body.position;
        const [tx, tz] = at(s, d);
        const dx = tx - p.x;
        const dz = tz - p.z;
        const l = Math.hypot(dx, dz);
        g.player.auto = l > 0.05 ? { x: dx / l, z: dz / l, run: false } : null;
        g.advance(1 / 60);
      }
      g.player.auto = null;
      g.player.setWish(0, 0);
    };
    // up the steps at the left of the opening and on into the gateway
    [x, z] = at(-0.8, 6);
    g.bot.teleport(x, z);
    for (let i = 0; i < 30; i++) g.advance(1 / 60);
    walk(-0.8, -3, 7);
    for (let i = 0; i < 60; i++) g.advance(1 / 60);
    let m = me();
    Object.assign(out, { stopD: +m.d.toFixed(2), stopS: +m.s.toFixed(2), blockS: +gs().toFixed(2), blockD: +gdOut().toFixed(2), apart: +Math.hypot(gd.position.x - g.player.body.position.x, gd.position.z - g.player.body.position.z).toFixed(2) });
    // try the other side of the opening
    walk(0.8, c.front + 0.5, 3);
    walk(0.8, -3, 3);
    for (let i = 0; i < 60; i++) g.advance(1 / 60);
    m = me();
    Object.assign(out, { stop2D: +m.d.toFixed(2), stop2S: +m.s.toFixed(2), followS: +gs().toFixed(2) });
    // and walk away: she goes back to her place
    walk(0, 14, 9);
    for (let i = 0; i < 240; i++) g.advance(1 / 60);
    Object.assign(out, { backS: +gs().toFixed(2), hails: res.hails, bumps: res.bumps, breaches: res.breaches, said: said.filter((t) => /^Guard didi/.test(t)), toasts: toasts.filter((t) => /hostel/i.test(t)) });
    return out;
  });
  ok(guard.grilles === 0, 'no gate, bars or notice in any gateway: they stand open');
  ok(guard.posted && guard.name === 'Guard didi' && guard.woman === true && guard.role === 'guard', `a lady guard is posted at the CH-4 gateway (${guard.name}, ${guard.role}; ${guard.guards} on duty near by)`);
  ok(Math.abs(guard.restS - guard.rest) < 0.5 && Math.abs(guard.postD - guard.post) < 0.35, `she stands ${guard.postD} m in front of the wall, ${guard.restS} m from the middle of the opening`);
  ok(guard.stopD > guard.front + 0.2 && guard.stopD < guard.front + 0.9, `the player is stopped ${guard.stopD} m in front of the wall (the line is at ${guard.front} m)`);
  ok(Math.abs(guard.blockS - guard.stopS) < 0.45 && guard.apart > 0.6 && guard.apart < 1.6, `she has stepped in front of him: ${guard.apart} m apart (she at ${guard.blockS} m along the wall, he at ${guard.stopS})`);
  ok(guard.stop2D > guard.front + 0.2 && Math.abs(guard.followS - guard.stop2S) < 0.45, `he tries the other side and she is there too (she at ${guard.followS}, he at ${guard.stop2S})`);
  ok(Math.abs(guard.backS - guard.rest) < 0.5, `when he leaves she goes back to her place (${guard.backS} m)`);
  ok(guard.hails >= 1 && guard.said.length >= 2, `she speaks first and answers a push (${guard.said.slice(0, 3).join(' | ')})`);
  ok(guard.toasts.length >= 1 && guard.breaches === 0, `the player is told why (${guard.toasts[0]})`);
  await page.screenshot({ path: path.join(ROOT, 'screenshots/wip/residence_guard.png') });

  // ------------------------------------------------------------------ 4: who is inside
  const people = await page.evaluate(() => {
    const g = window.__game;
    const npc = g.service('npc');
    const nav = g.service('nav');
    const crowd = npc.crowd;
    const girls = new Set(npc.lines.data.girls ?? []);
    const names = new Set(npc.lines.data.names);
    const out = { spots: [], names: { checked: 0, wrong: [] } };
    // the hostels' outlines, and whose they are
    const hostels = [];
    for (const p of g.places.list) {
      const sex = /^(ah\d+|dh\d+|ch[12])$/.test(p.id) ? 'm' : /^ch[3-9]$/.test(p.id) ? 'f' : null;
      const b = sex && p.osm ? g.campus.buildingsById.get(p.osm) : null;
      if (b) hostels.push({ id: p.id, sex, ring: b.outer });
    }
    const within = (x, z, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i];
        const [xj, zj] = ring[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    };
    const hostelAt = (x, z) => hostels.find((h) => within(x, z, h.ring)) ?? null;
    const gate = (id) => {
      const e = nav.entranceOf(id);
      return [`${id} gate`, e.x, e.z, undefined];
    };
    const spots = [gate('ch4'), gate('ch3'), gate('ch7'), gate('ch5'), ['ah2 corridor', 17.3, -76.1, 73.0], gate('ah7'), gate('ch1'), gate('dh1'), ['library', 258.0, -40.0, undefined], ['gaza', -61.25, -34.65, undefined]];
    for (const [name, x, z, y] of spots) {
      g.bot.teleport(x, z, y);
      crowd.rewarm?.();
      for (let i = 0; i < 420; i++) g.advance(1 / 60);
      const r = { name, total: 0, inBoys: 0, inGirls: 0, wrong: [] };
      for (const a of crowd.snapshot()) {
        r.total++;
        const h = hostelAt(a.x, a.z);
        if (h?.sex === 'm') r.inBoys++;
        if (h?.sex === 'f') r.inGirls++;
        if (h && (h.sex === 'f') !== a.woman) r.wrong.push(`${a.name} (${a.role}, ${a.woman ? 'woman' : 'man'}) in ${h.id} at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`);
        if (names.has(a.name) || girls.has(a.name)) {
          out.names.checked++;
          if (girls.has(a.name) !== a.woman) out.names.wrong.push(`${a.name} is a ${a.woman ? 'woman' : 'man'}`);
        }
      }
      out.spots.push(r);
    }
    out.hostels = hostels.length;
    return out;
  });
  for (const s of people.spots) ok(s.wrong.length === 0, `${s.name}: ${s.total} people, ${s.inBoys} inside a boys' hostel, ${s.inGirls} inside a girls' hostel, nobody in the wrong one${s.wrong.length ? ': ' + s.wrong.slice(0, 4).join('; ') : ''}`);
  ok(people.hostels >= 20, `${people.hostels} hostel outlines checked`);
  ok(people.spots.find((s) => s.name === 'ah2 corridor').inBoys >= 2, 'AH-2 has people in it');
  ok(people.spots.slice(0, 4).reduce((n, s) => n + s.inGirls, 0) >= 3, "the girls' hostels have residents in them");
  ok(people.names.checked > 60 && people.names.wrong.length === 0, `${people.names.checked} first names all go with the right look${people.names.wrong.length ? ': ' + people.names.wrong.slice(0, 5).join('; ') : ''}`);

  // ------------------------------------------------------------------ 5: the words
  const marked = [];
  const walk = (v) => {
    if (typeof v === 'string') {
      if (/\{[^{}|]*\|[^{}|]*\}/.test(v)) marked.push(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(linesJson);
  const words = await page.evaluate((marked) => {
    const g = window.__game;
    const npc = g.service('npc');
    const crowd = npc.crowd;
    const said = [];
    g.events.on('say', (s) => said.push(s.text));
    g.bot.teleport(258.0, -40.0);
    for (let i = 0; i < 300; i++) g.advance(1 / 60);
    const man = npc.spawn({ x: 259, z: -39, sex: 'm', label: null });
    const woman = npc.spawn({ x: 257, z: -39, sex: 'f', label: null });
    const out = { man: man.name, woman: woman.name, wrong: [], braces: 0, talked: 0 };
    const form = (t, f) => t.replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (_a, m, w) => (f ? w : m));
    for (const line of marked) {
      said.length = 0;
      man.say(line);
      woman.say(line);
      if (said[0] !== form(line, false) || said[1] !== form(line, true)) out.wrong.push(`${line} -> ${said[0]} / ${said[1]}`);
    }
    // ordinary talk: nothing with the markup left in it reaches the screen
    said.length = 0;
    const list = crowd.agents.filter((a) => a.alive && a.role === 'student').slice(0, 30);
    for (const a of list) for (let k = 0; k < 25; k++) crowd.talk(a);
    out.talked = said.length;
    out.braces = said.filter((t) => /[{}|]/.test(t)).length;
    npc.remove(man);
    npc.remove(woman);
    return out;
  }, marked);
  ok(marked.length >= 50, `${marked.length} shared lines carry both verb forms`);
  ok(words.wrong.length === 0, `a man (${words.man}) and a woman (${words.woman}) each get their own form of all of them${words.wrong.length ? ': ' + words.wrong.slice(0, 3).join(' ;; ') : ''}`);
  ok(new Set(linesJson.girls).has(words.woman) && !new Set(linesJson.girls).has(words.man), 'their names match');
  ok(words.talked > 300 && words.braces === 0, `${words.talked} lines of ordinary talk, none with the markup left in`);

  // ------------------------------------------------------------------ 6: a woman friend and a boys' hostel
  const friend = await page.evaluate(async () => {
    const g = window.__game;
    const f = g.service('friends');
    const npc = g.service('npc');
    const nav = g.service('nav');
    const crowd = npc.crowd;
    const toasts = [];
    g.events.on('toast', (t) => toasts.push(t.text));
    g.bot.teleport(17.3, -76.1, 73.0);
    for (let i = 0; i < 240; i++) g.advance(1 / 60);
    const zone = g.heroes.currentZone;
    const place = g.places.current?.id;
    const called = f.call('tanvi');
    let inside = 0;
    let steps = 0;
    let b = null;
    for (; steps < 60 * 150; steps++) {
      g.advance(1 / 60);
      b = f.get('tanvi');
      if (b && steps % 20 === 0 && crowd.sexAt(b.position.x, b.position.z) === 'm') inside++;
      if (b && b.state === 'following' && steps > 400) break;
    }
    for (let i = 0; i < 300; i++) g.advance(1 / 60);
    const e = nav.entranceOf('ah2');
    const p = b ? b.position : null;
    const agent = b ? b.npc : null;
    return {
      zone,
      place,
      called,
      state: b?.state ?? null,
      secs: Math.round(steps / 60),
      inside,
      woman: agent ? agent.woman : null,
      toGate: p && e ? +Math.hypot(p.x - e.x, p.z - e.z).toFixed(2) : null,
      sexAt: p ? crowd.sexAt(p.x, p.z) : null,
      toPlayer: p ? +Math.hypot(p.x - g.player.body.position.x, p.z - g.player.body.position.z).toFixed(1) : null,
      toasts,
    };
  });
  ok(friend.zone && friend.place === 'ah2' && friend.called, `the player is in AH-2 (${friend.zone}) and calls Tanvi`);
  ok(friend.woman === true, 'Tanvi is a woman');
  ok(friend.state === 'following' && friend.secs < 60 && friend.toGate !== null && friend.toGate < 12 && friend.sexAt !== 'm', `she arrives after ${friend.secs} s and waits by the name board, ${friend.toGate} m from the AH-2 door, outside (${friend.toPlayer} m from the player)`);
  ok(friend.inside === 0, 'she was never inside the hostel on the way');
  ok(friend.toasts.some((t) => /gate pe wait kar rahi hai/.test(t)), `the player is told (${friend.toasts.filter((t) => /gate/.test(t)).join(' | ')})`);

  const errors = logs.filter((l) => /pageerror|\[error\]/.test(l) && !/favicon|404/.test(l));
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await page.screenshot({ path: path.join(ROOT, 'screenshots/wip/residence_end.png') });
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall good');
assert.equal(failed, 0);
