// People who take pictures, and the player's photo spots.   node tests/photos_check.mjs [part ...]
//   groups   17:30: every group of the hour stands on the ground, faces its photographer, one phone up in each
//   plane    the airliner: outdoor people near it stop and look up, some film; nobody under a roof does
//   player   a picture at each of the six spots gives its album page, one with the subject out of the frame does not
//   night    03:00: nobody
//   pictures only with SHOTS=1: screenshots/photos_*.png
//   fps      the forecourt with two groups in view: frame rate, draw calls, triangles
// One page load for all of them. Waiting is done in fast steps of the game's own clock without drawing.
import { execFileSync } from 'node:child_process';
import { launch, openGame, sleep } from './lib.mjs';

const parts = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const want = (p) => !parts.length || parts.includes(p);
const shots = process.env.SHOTS === '1';
if (process.platform === 'darwin') {
  const ps = execFileSync('ps', ['-axo', 'command'], { encoding: 'utf8' });
  if (/^\/Applications\/Google Chrome.* --headless/m.test(ps)) {
    console.error('another headless Chrome is running');
    process.exit(3);
  }
}
let bad = 0;
const check = (ok, text) => {
  if (!ok) bad++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}`);
};
const { browser, page, logs } = await launch();
const snap = async (name) => {
  if (!shots) return;
  await sleep(250);
  await page.screenshot({ path: new URL(`../screenshots/photos_${name}.png`, import.meta.url).pathname });
};
const T0 = Date.now();
try {
  await openGame(page, { freeze: 1, t: 17.5, w: 'clear', q: 'high', at: '196,-136', modes: 1 });
  console.log(`loaded in ${((Date.now() - T0) / 1000).toFixed(1)} s`);
  await page.evaluate(() => {
    const g = window.__game;
    const P = g.service('photos');
    const T = (window.T = { P, svc: g.service('npc') });
    /** run the game's clock without drawing until `until()` is true or `max` seconds of game time have gone by */
    T.ff = async (max, until) => {
      const draw = g.renderOverride;
      g.renderOverride = () => {};
      g.manual = true;
      let t = 0;
      try {
        while (t < max && !until?.()) {
          for (let i = 0; i < 15 && !until?.(); i++, t += 1 / 30) g.advance(1 / 30);
          await new Promise((r) => setTimeout(r));
        }
      } finally {
        g.renderOverride = draw;
        g.manual = false;
      }
      return t;
    };
    /** the airliner has gone (it comes of its own accord too, every few minutes) */
    T.noPlane = async () => {
      g.service('ambient').passPlane(4290);
      await T.ff(1.5);
    };
    T.frames = async (n) => {
      for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
    };
    T.cam = (p, t, fov = 50) => {
      g.follow.override = p && ((cam) => {
        cam.position.set(...p);
        cam.lookAt(...t);
        cam.fov = fov;
        cam.updateProjectionMatrix();
      });
    };
    T.turn = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    T.floor = (a) => g.physics.groundBelow(a.position.x, a.position.y + 0.9, a.position.z, 3);
    T.roof = (a) => !!g.physics.raycast(a.position.x, a.position.y + 2, a.position.z, 0, 1, 0, 60);
    /** where the player stands to look at a group: some metres behind the photographer */
    T.visit = (s) => g.bot.teleport(s.at[0] + s.to[0] * 9, s.at[1] + s.to[1] * 9);
    /** a picture from beside the photographer: `side` metres off, `back` behind, looking at the row */
    T.frame = (o, side = 1.5, back = 1.6, up = 1.75, fov = 50) => {
      const c = o.lay.slots[0], m = o.lay.middle;
      const l = Math.hypot(m.x - c.x, m.z - c.z), fx = (m.x - c.x) / l, fz = (m.z - c.z) / l;
      T.cam([c.x - fx * back + fz * side, c.y + up, c.z - fz * back - fx * side], [m.x - fx * 0.6, m.y - 0.05, m.z - fz * 0.6], fov);
    };
  });
  if (want('groups')) await groups();
  if (want('plane')) await plane();
  if (want('player')) await player();
  if (shots && want('pictures')) await pictures();
  if (want('night')) await night();
  if (want('fps')) await fps();
} catch (e) {
  bad++;
  console.error('stopped:', e.stack ?? e);
} finally {
  const errs = [...new Set(logs)].filter((l) => /pageerror|\[error\]/.test(l) && !/Failed to load resource|favicon/.test(l));
  check(!errs.length, `no errors on the page${errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''}`);
  await browser.close();
}
console.log(bad ? `\n${bad} check(s) failed` : `\nall photo checks passed in ${((Date.now() - T0) / 1000).toFixed(0)} s`);
process.exit(bad ? 1 : 0);

async function groups() {
  console.log('\ngroups at 17:30');
  const r = await page.evaluate(async () => {
    const g = window.__game, T = window.T, G = T.P.groups;
    g.env.setTime(17.5);
    G.clear();
    await T.noPlane();
    const natural = [...G.wanted];
    const { GROUP_SPOTS } = await import('/src/plugins/life/photo_spots.ts');
    const out = [];
    for (const s of GROUP_SPOTS) {
      G.forced.clear();
      G.forced.add(s.id);
      T.visit(s);
      G.clear();
      // first in the pose, then (after the pictures) round the phone
      await T.ff(12, () => G.live.get(s.id)?.phase === 'pose');
      const o = G.live.get(s.id);
      if (!o) {
        out.push({ id: s.id, missing: true });
        continue;
      }
      T.frame(o); // (only people in the picture have a figure)
      await T.ff(1.7);
      await T.frames(3);
      const look = (phase) => {
        const shooter = o.members[o.shooter];
        const c = shooter.a.position;
        const m = o.lay.middle;
        const list = o.members.map((x) => {
          const a = x.a, p = a.position, fl = T.floor(a);
          let wall = false;
          for (let i = 0; i < 12; i++) for (const h of [0.45, 1.2]) wall ||= !!g.physics.raycast(p.x, p.y + h, p.z, Math.cos((i / 12) * 6.283), 0, Math.sin((i / 12) * 6.283), 0.24);
          const to = x === shooter ? m : c;
          return {
            sex: a.woman ? 'f' : 'm', off: fl === null ? 9 : Math.abs(p.y - fl), drawn: a.figure ? Math.abs(a.figure.root.position.y - p.y) : 9, wall,
            turn: phase === 'pose' ? T.turn(a.heading, Math.atan2(to.x - p.x, to.z - p.z)) : 0, there: x.there,
          };
        });
        let gap = 9;
        for (let i = 0; i < o.members.length; i++) for (let j = 0; j < i; j++) gap = Math.min(gap, Math.hypot(o.members[i].a.position.x - o.members[j].a.position.x, o.members[i].a.position.z - o.members[j].a.position.z));
        // the phones drawn this frame that belong to this group, and how they are held
        const phones = T.P.props.at.slice(0, T.P.props.count).filter((p) => o.members.some((x) => Math.hypot(x.a.position.x - p.x, x.a.position.z - p.z) < 0.95));
        const hand = shooter.a.figure?.avatar.bones.get('RightHand');
        const v = c.clone();
        hand?.getWorldPosition(v);
        const s = shooter.a.look.scale;
        return { list, gap, phones: phones.length, hand: phones[0] ? phones[0].distanceTo(v) : 9, up: phones[0] ? (phones[0].y - c.y) / s : 0 };
      };
      const pose = look('pose');
      const clicks = o.clicks;
      await T.ff(26, () => o.phase === 'round' && o.members.every((x) => x.there));
      await T.ff(1.2);
      const round = look('round');
      T.cam(null);
      out.push({ id: s.id, n: o.members.length, pose, round, clicks: o.clicks - clicks, phase: o.phase });
    }
    G.forced.clear();
    return { natural, out };
  });
  check(r.natural.length >= 3 && r.natural.length <= 6, `golden hour keeps ${r.natural.length} spots busy: ${r.natural.join(', ')}`);
  const sexes = new Set();
  for (const o of r.out) {
    if (o.missing) {
      check(false, `${o.id}: no group came`);
      continue;
    }
    for (const [name, p] of [['posing', o.pose], ['round the phone', o.round]]) {
      const l = p.list;
      l.forEach((x) => sexes.add(x.sex));
      const off = Math.max(...l.map((x) => Math.max(x.off, x.drawn)));
      const turn = Math.max(...l.map((x) => x.turn));
      const up = name === 'posing' ? p.up > 1.35 && p.up < 2.1 : p.up > 0.95 && p.up < 1.6;
      check(l.every((x) => x.there && !x.wall) && off < 0.06 && p.gap > 0.5 && turn < 0.35 && p.phones === 1 && p.hand < 0.16 && up, `${o.id} ${name}: ${l.length} people (${l.map((x) => x.sex).join('')}), feet within ${(off * 100).toFixed(1)} cm of the ground, ${l.some((x) => x.wall) ? 'IN A WALL' : 'clear of walls'}, closest two ${p.gap.toFixed(2)} m, facing within ${((turn * 180) / Math.PI).toFixed(0)} deg, ${p.phones} phone at ${p.up.toFixed(2)} m, ${(p.hand * 100).toFixed(0)} cm from the wrist${l.every((x) => x.there) ? '' : ', NOT ALL IN PLACE'}`);
    }
    check(o.clicks >= 1 && o.phase === 'round', `${o.id}: ${o.clicks} clicks, then round the phone`);
  }
  check(sexes.size === 2, 'boys and girls among them');
}

async function plane() {
  console.log('\nthe airliner');
  // the lawns (open), and the library front with readers indoors a few metres away
  for (const [name, x, z] of [['lawns', 26, 36], ['library', 238, -66]]) {
    const r = await page.evaluate(async ([x, z]) => {
      const g = window.__game, T = window.T, W = T.P.watch;
      g.env.setTime(17.5);
      g.bot.teleport(x, z);
      await T.ff(4);
      g.service('ambient').passPlane(-1300, 0);
      const st = g.service('ambient').plane;
      const along = () => (90 - st.x) / 0.985;
      await T.ff(0.1);
      await T.ff(30, () => along() > x * -1 + 90 - 260);
      const near = T.svc.crowd.agents.filter((a) => a.alive && a.kind !== 2 && Math.hypot(a.position.x - x, a.position.z - z) < 80);
      const under = near.filter(T.roof);
      const out = near.filter((a) => !T.roof(a));
      // (only people in the picture have a figure, and a phone: look at one who films)
      await T.ff(0.6);
      const f = [...W.watchers.values()].filter((o) => o.films && o.on).sort((a, b) => a.a.d2 - b.a.d2)[0]?.a.position;
      if (f) T.cam([f.x - 7, f.y + 3.5, f.z + 5], [f.x, f.y + 1.2, f.z], 70);
      let seen = 0, films = 0, roofed = 0, worst = 0, phones = 0;
      const who = new Set();
      for (let k = 0; k < 4; k++) {
        await T.ff(1);
        for (const a of under) if (a.watch > 0 && T.roof(a)) roofed++;
        const w = [...W.watchers.values()].filter((o) => o.on && o.w > 0.8);
        for (const o of w) {
          who.add(o.a.id);
          if (!o.a.seated && Math.hypot(st.x - o.a.position.x, st.z - o.a.position.z) > 90) worst = Math.max(worst, T.turn(o.a.heading, Math.atan2(st.x - o.a.position.x, st.z - o.a.position.z)));
        }
        seen = Math.max(seen, w.length);
        films = Math.max(films, w.filter((o) => o.films).length);
        phones = Math.max(phones, T.P.props.count);
      }
      T.cam(null);
      await T.ff(14, () => !W.watchers.size);
      return { out: out.length, under: under.length, seen, all: who.size, films, roofed, worst, phones, left: W.watchers.size, stuck: near.filter((a) => a.watch > 0).length };
    }, [x, z]);
    check(r.seen >= 2 && r.films >= 1 && r.phones >= 1 && r.all < r.out, `${name}: ${r.all} of about ${r.out} people outdoors looked up, ${r.films} to film it (${r.phones} phones drawn)`);
    check(r.worst < 0.8, `${name}: those standing turn to it (at worst ${((r.worst * 180) / Math.PI).toFixed(0)} deg behind it as it goes over)`);
    check(r.roofed === 0 && (name === 'lawns' || r.under > 0), `${name}: ${r.roofed} of ${r.under} people under a roof did`);
    check(r.left === 0 && r.stuck === 0, `${name}: everybody goes on when it has passed`);
  }
}

async function player() {
  console.log("\nthe player's pictures");
  const shoot = () => page.evaluate(async () => {
    document.querySelector('.bu-photo [data-shoot]').click();
    const end = performance.now() + 6000;
    while (document.querySelector('.bu-ph-shot').hidden && performance.now() < end) await new Promise(requestAnimationFrame);
    await window.T.frames(3);
    const card = document.querySelector('.toasts .md-found b');
    return { card: card?.textContent ?? null, taken: window.T.P.memories().filter((m) => m.thumb).map((m) => m.id) };
  });
  const go = (id, h) => page.evaluate(async ([id, h]) => {
    const g = window.__game, T = window.T;
    g.service('ui').close();
    document.querySelectorAll('.toasts .toast').forEach((t) => t.remove());
    g.env.setTime(h);
    g.service('ambient').passPlane(4290); // (one that is on its way of its own accord would answer for ours)
    const s = T.P.player.spots.find((q) => q.id === id);
    g.bot.teleport(s.at.x, s.at.z);
    await T.ff(3, () => s.ready);
    g.bot.teleport(s.at.x, s.at.z);
    await T.ff(1.2);
    await T.frames(3);
    return { ready: s.ready, prompt: g.interact.current?.id, label: document.querySelector('[class*=hint]')?.textContent ?? '', at: [s.at.x, s.at.y, s.at.z].map((v) => +v.toFixed(2)) };
  }, [id, h]);
  // first a picture that has nothing in it: the ground
  await go('dome', 17.5);
  await page.evaluate(async () => {
    const g = window.__game, ui = g.service('ui');
    ui.open('photo');
    ui.photo.aim(g.camera.position.clone(), 0, -1.3, 50);
    await window.T.frames(3);
  });
  let r = await shoot();
  check(r.taken.length === 0 && !r.card, 'a picture of the ground at the Dome spot adds nothing');
  const list = ['dome', 'gate', 'sunset', 'spine', 'library', 'plane'];
  for (const id of list) {
    const p = await go(id, id === 'sunset' ? 18 : id === 'spine' ? 19 : 17.2);
    check(p.ready && p.prompt === `photo:${id}`, `${id}: the prompt is there at ${p.at.join(', ')}`);
    if (id === 'plane') {
      // the first press waits for it, the second takes the picture
      await page.keyboard.press('e');
      const came = await page.evaluate(async () => {
        const T = window.T;
        await T.frames(3);
        const t = await T.ff(30, () => T.P.player.planeIn() && T.P.player.along > -330);
        await T.frames(3);
        return t;
      });
      console.log(`       the plane is there after ${came.toFixed(1)} s`);
    }
    await page.keyboard.press('e');
    await page.waitForFunction(() => document.body.classList.contains('bu-shooting'), null, { timeout: 5000 }).catch(() => {});
    await page.evaluate(() => window.T.frames(4));
    r = await shoot();
    check(r.taken.includes(id) && !!r.card, `${id}: the picture is in the album, the card says "${r.card}"`);
    if (id === 'dome' || process.env.ALL) await snap(id === 'dome' ? 'player_card' : `wip_${id}`);
  }
  const a = await page.evaluate(async () => {
    const g = window.__game, ui = g.service('ui');
    ui.close();
    await window.T.frames(2);
    ui.open('album');
    document.querySelector('.bu-album [data-cat="photos"]').click();
    await window.T.frames(4);
    const seen = document.querySelectorAll('.bu-grid .bu-mem.seen[data-photo]').length;
    const imgs = [...document.querySelectorAll('.bu-grid img')].filter((i) => i.naturalWidth > 0).length;
    const kept = (JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('.modes')) ?? '') ?? '{}').keepsakes ?? []).filter((k) => k.id.startsWith('photo:')).length;
    return { seen, imgs, kept };
  });
  check(a.seen === list.length && a.imgs === list.length, `the album's Photos page shows ${a.seen} with ${a.imgs} pictures`);
  check(a.kept === list.length, `${a.kept} of them are kept with the other moments`);
  await snap('album');
  await page.evaluate(() => window.__game.service('ui').close());
}

async function night() {
  console.log('\n03:00');
  const r = await page.evaluate(async () => {
    const g = window.__game, T = window.T, G = T.P.groups;
    G.forced.clear();
    g.env.setTime(3);
    g.bot.teleport(196, -136);
    await T.noPlane();
    await T.ff(3);
    const { groupsAt, busySpots } = await import('/src/plugins/life/photo_spots.ts');
    const day = [];
    for (let h = 0; h < 24; h++) day.push(busySpots(h, 0).size);
    return { live: G.live.size, wanted: G.wanted.size, phones: T.P.props.count, at3: groupsAt(3), day };
  });
  check(r.live === 0 && r.wanted === 0 && r.phones === 0, `${r.live} groups, ${r.phones} phones`);
  console.log(`       groups on the campus from 0 to 23 h: ${r.day.join(' ')}`);
}

async function fps() {
  console.log('\nthe forecourt with two groups in view');
  const r = await page.evaluate(async () => {
    const g = window.__game, T = window.T, G = T.P.groups;
    g.env.setTime(17.5);
    G.forced.add('dome').add('dome2');
    g.bot.teleport(188, -138);
    G.clear();
    await T.ff(8, () => G.live.get('dome')?.phase === 'pose' && G.live.get('dome2')?.phase === 'pose');
    T.cam([189, 68.6, -137.5], [212, 69, -152], 62);
    const info = g.renderer.info;
    const measure = async (n) => {
      const auto = info.autoReset;
      const f = [];
      let calls = 0, tris = 0, last = performance.now();
      for (let i = 0; i < n; i++) {
        info.autoReset = false;
        info.reset();
        await new Promise(requestAnimationFrame);
        const t = performance.now();
        f.push(t - last);
        last = t;
        calls = Math.max(calls, info.render.calls);
        tris = Math.max(tris, info.render.triangles);
      }
      info.autoReset = auto;
      f.shift();
      f.sort((a, b) => a - b);
      return { fps: 1000 / (f.reduce((a, b) => a + b) / f.length), p95: f[Math.floor(f.length * 0.95)], calls, tris };
    };
    await T.frames(60);
    const inView = [...G.live.values()].filter((o) => o.members.some((m) => m.a.figure)).length;
    const res = g.resScale;
    const withThem = await measure(240);
    // our own share of a frame, in milliseconds
    let cost = 0;
    for (let i = 0; i < 300; i++) {
      const t = performance.now();
      T.P.watch.update(1 / 60);
      G.update(1 / 60);
      T.P.player.update(1 / 60);
      T.P.props.begin();
      G.lateUpdate(1 / 60);
      T.P.watch.lateUpdate(1 / 60);
      T.P.props.end();
      cost += performance.now() - t;
    }
    const before = T.P.props.mesh.visible;
    G.forced.clear();
    G.clear();
    G.update = () => {};
    await T.frames(20);
    const without = await measure(120);
    delete G.update;
    return { inView, res, withThem, without, cost: cost / 300, before };
  });
  const a = r.withThem, b = r.without;
  console.log(`       with ${r.inView} groups: ${a.fps.toFixed(1)} fps, slowest 5 % ${a.p95.toFixed(1)} ms, ${a.calls} draw calls, ${(a.tris / 1e6).toFixed(2)} M triangles, picture scale ${r.res.toFixed(2)}`);
  console.log(`       without: ${b.fps.toFixed(1)} fps, ${b.calls} draw calls, ${(b.tris / 1e6).toFixed(2)} M triangles; our own code ${r.cost.toFixed(2)} ms a frame`);
  check(r.inView === 2 && a.fps > 57, 'two groups in view at 60 fps');
}

async function pictures() {
  console.log('\npictures');
  /** stop the world on a good moment, draw it, take the screenshot, go on */
  const still = async (name, fn, arg) => {
    const r = await page.evaluate(fn, arg);
    await sleep(300);
    await page.screenshot({ path: new URL(`../screenshots/photos_${name}.png`, import.meta.url).pathname });
    await page.evaluate(() => {
      window.__game.manual = false;
      window.T.cam(null);
    });
    console.log(`       ${name}: ${JSON.stringify(r)}`);
  };
  const group = async ([id, h, flash, side, back, up, fov]) => {
    const g = window.__game, T = window.T, G = T.P.groups;
    const { GROUP_SPOTS } = await import('/src/plugins/life/photo_spots.ts');
    document.querySelectorAll('.toasts .toast').forEach((t) => t.remove());
    g.env.setTime(h);
    await T.noPlane();
    G.forced.clear();
    G.forced.add(id);
    const s = GROUP_SPOTS.find((q) => q.id === id);
    // the player stands out of the picture, behind the one who takes it
    g.bot.teleport(s.at[0] + s.to[0] * 12, s.at[1] + s.to[1] * 12);
    G.clear();
    await T.ff(12, () => G.live.get(id)?.phase === 'pose');
    const o = G.live.get(id);
    T.frame(o, side, back, up, fov);
    if (flash) {
      // from the side: the flash, and the light that falls on them
      const c = o.lay.slots[0], m = o.lay.middle, l = Math.hypot(m.x - c.x, m.z - c.z), fx = (m.x - c.x) / l, fz = (m.z - c.z) / l;
      T.cam([c.x + fz * 3.4 - fx * 0.7, c.y + 1.6, c.z - fx * 3.4 - fz * 0.7], [c.x + fx * 3.1, c.y + 1.35, c.z + fz * 3.1], 62);
    }
    await T.ff(1.8);
    await T.frames(40);
    if (flash) {
      const n = o.clicks;
      await T.ff(9, () => o.clicks > n); // (theirs, not the other group's)
    }
    g.manual = true;
    g.advance(1 / 60);
    return { people: o.members.length, phase: o.phase, flashing: T.P.props.flashing, night: +g.env.night.toFixed(2) };
  };
  await page.evaluate(() => [...document.querySelectorAll('.md-goal button')].at(-1)?.click()); // (the first-day goal card)
  await still('bdome', group, ['dome', 17.3, false, 1.7, 1.5, 1.7, 52]);
  await still('gate', group, ['gate_w', 17.0, false, 1.5, 1.4, 1.7, 58]);
  await still('flash', group, ['dome', 18.95, true, 1.9, 1.6, 1.7, 52]);
  await still('plane', async () => {
    const g = window.__game, T = window.T, W = T.P.watch;
    T.P.groups.forced.clear();
    g.env.setTime(17.2);
    g.bot.teleport(26, 36);
    await T.noPlane();
    await T.ff(3);
    g.service('ambient').passPlane(-900, 0);
    await T.ff(0.1);
    const st = g.service('ambient').plane;
    await T.ff(20, () => (90 - st.x) / 0.985 > 90 - 26 - 300);
    await T.ff(1.4);
    const up = [...W.watchers.values()].filter((w) => w.on);
    // the one who films with most others round them
    const score = (w) => (w.films && !w.a.seated && !g.physics.raycast(w.a.position.x, w.a.position.y + 1.1, w.a.position.z, -(st.x - w.a.position.x) / 300, 0, -(st.z - w.a.position.z) / 300, 6) ? 4 : -9) + up.filter((q) => q !== w && Math.hypot(q.a.position.x - w.a.position.x, q.a.position.z - w.a.position.z) < 9).length;
    const w = up.sort((a, b) => score(b) - score(a))[0];
    if (!w) return { nobody: true };
    const p = w.a.position;
    const l = Math.hypot(st.x - p.x, st.z - p.z), fx = (st.x - p.x) / l, fz = (st.z - p.z) / l;
    const el = Math.atan2(st.y - p.y, l);
    const c = [p.x - fx * 4.4 + fz * 1.7, p.y + 1.1, p.z - fz * 4.4 - fx * 1.7];
    T.cam(c, [c[0] + fx * 10, c[1] + 10 * Math.tan(el * 0.52), c[2] + fz * 10], 74);
    await T.ff(0.4);
    await T.frames(12);
    g.manual = true;
    g.advance(1 / 60);
    return { looking: up.length, filming: up.filter((q) => q.films).length, phones: T.P.props.count, elevation: Math.round((el * 180) / Math.PI) };
  });
  await page.evaluate(() => window.T.P.groups.forced.clear());
}
