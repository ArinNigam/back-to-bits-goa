// The merged landmarks (src/world/merged.ts): every mesh is drawn exactly once, and what plugins do to a real mesh
// (open a door, hide it, give it another material, recolour it) still shows.
//   node tests/merged_check.mjs [heroes=a,b]
import { launch, openGame, sleep } from './lib.mjs';

const heroes = (process.argv.find((a) => a.startsWith('heroes=')) ?? 'heroes=ah_hostel,lt_a,main_gate,food_ins').slice(7);
let fails = 0;
const ok = (c, what, detail = '') => {
  if (!c) fails++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${what}${detail ? '  ' + detail : ''}`);
};
const { browser, page, logs } = await launch({ width: 1000, height: 600 });
try {
  await openGame(page, { heroes, merge: '1', freeze: '1', t: '10', w: 'clear', only: 'nav' });
  await page.waitForFunction(() => window.__game.heroes.merged.settled, null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    const m = g.heroes.merged;
    g.manual = true;
    window.M = {
      step: (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) g.advance(dt); },
      /** real and merged: indices drawn for a bundle, and parts drawn twice or not at all */
      count: () => {
        let twice = 0, never = 0, parts = 0;
        for (const b of m.bundles) for (const p of b.packs) for (const q of p.parts) {
          parts++;
          let vis = q.mesh.visible;
          for (let n = q.mesh.parent; n && n !== b.node; n = n.parent) vis &&= n.visible;
          const real = q.mesh.layers.mask !== 0 && vis;
          if (real && q.on) twice++;
          if (vis && !real && !q.on) never++;
        }
        return { twice, never, parts };
      },
      part: (re, hero) => { for (const b of m.bundles) for (const p of b.packs) for (const q of p.parts) if ((!hero || b.hero.id === hero) && re.test(q.mesh.name)) return { b, p, q }; },
    };
    const d = g.heroes.marker('ah_hostel', 'spawn', 'player');
    if (d) g.bot.teleport(d.position.x, d.position.z, d.position.y);
    window.M.step(30);
    g.manual = false;
  });
  await sleep(1500);
  await page.waitForFunction(() => window.__game.heroes.merged.settled, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const g = window.__game;
    const M = window.M;
    const m = g.heroes.merged;
    g.manual = true;
    M.step(5);
    const out = { stats: m.stats(), start: M.count(), names: m.bundles.map((b) => `${b.node.name}:${b.packs.length}`) };
    // the merged corners are where the real ones are
    let worst = 0;
    let compared = 0;
    const v = g.camera.position.clone(), w = v.clone();
    for (const b of m.bundles) for (const p of b.packs) for (const q of p.parts) {
      const P = q.mesh.geometry.attributes.position;
      const I = q.mesh.geometry.index;
      for (let i = 0; i < Math.min(q.count[0], I ? I.count : P.count); i += 97) {
        v.fromBufferAttribute(P, I ? I.getX(i - (i % 3)) : i - (i % 3)).applyMatrix4(q.mesh.matrixWorld);
        w.fromBufferAttribute(p.mesh.geometry.attributes.position, p.full[q.from[0] + i - (i % 3)]).applyMatrix4(p.mesh.matrixWorld);
        worst = Math.max(worst, v.distanceTo(w));
        compared++;
      }
    }
    out.worst = worst;
    out.compared = compared;
    // the simpler lists for far away: never longer, much shorter at the end, all within the part's own corners
    const lv = (out.levels = { sums: [0, 0, 0, 0, 0], longer: 0, stray: 0 });
    for (const b of m.bundles) for (const p of b.packs) for (const q of p.parts) {
      const range = (l) => { let a = Infinity, z = -1; for (let i = q.from[l]; i < q.from[l] + q.count[l]; i++) { a = Math.min(a, p.full[i]); z = Math.max(z, p.full[i]); } return [a, z]; };
      const [a0, z0] = range(0);
      q.count.forEach((c, l) => {
        lv.sums[l] += c / 3;
        if (c > q.count[0]) lv.longer++;
        const [a, z] = range(l);
        if (c && (a < a0 || z > z0)) lv.stray++;
      });
    }
    // a door
    const d = g.heroes.doors.find((x) => m.bundles.some((b) => b.packs.some((p) => p.parts.some((q) => { for (let n = q.mesh; n; n = n.parent) if (n === x.node) return true; return false; }))));
    if (d) {
      let q0;
      for (const b of m.bundles) for (const p of b.packs) for (const q of p.parts) for (let n = q.mesh; n; n = n.parent) if (n === d.node) q0 = q;
      out.door = { id: d.id, before: q0.on };
      const auto = d.auto;
      d.auto = false; // (it would shut by itself with nobody near)
      g.heroes.setDoor(d, true);
      M.step(1);
      out.door.open = q0.on || q0.mesh.layers.mask === 0;
      M.step(60);
      out.door.swung = Math.abs(d.angle);
      g.heroes.setDoor(d, false);
      M.step(60);
      out.door.stillReal = q0.mesh.layers.mask !== 0 && !q0.on;
      M.step(120);
      out.door.after = q0.on && q0.mesh.layers.mask === 0;
      d.auto = auto;
    }
    // hide, recolour, replace
    const { p, q } = M.part(/./, 'ah_hostel');
    const n0 = p.total;
    q.mesh.visible = false;
    M.step(3);
    out.hidden = q.count[q.level] > 0 && n0 - p.total === q.count[q.level];
    q.mesh.visible = true;
    M.step(3);
    out.shown = p.total === n0;
    const c0 = q.mat.color.clone();
    q.mat.color.set(0xff0000);
    p.mat.refresh();
    const slot = p.mat.slots.indexOf(q.mat);
    out.red = [...p.mat.table.slice(slot * 12, slot * 12 + 3)];
    q.mat.color.copy(c0);
    const old = q.mesh.material;
    q.mesh.material = old.clone();
    M.step(3);
    out.replaced = !q.on && q.mesh.layers.mask !== 0;
    out.end = M.count();
    m.enabled = false;
    M.step(2);
    out.off = m.bundles.every((b) => b.packs.every((x) => !x.mesh.visible && x.parts.every((y) => y.mesh.layers.mask === 1)));
    m.enabled = true;
    M.step(2);
    // an interior nobody is near gives its memory back
    out.inside = m.bundles.filter((b) => b.interior).length;
    g.bot.teleport(-240, 380);
    M.step(20, 0.05);
    M.step(600, 0.1);
    out.insideFar = m.bundles.filter((b) => b.interior && !b.hero.interiorVisible).length;
    out.far = M.count();
    return out;
  });
  console.log(JSON.stringify(r.stats), r.names.join(' '));
  ok(r.start.parts > 20 && !r.start.twice && !r.start.never, 'every merged mesh is drawn exactly once', JSON.stringify(r.start));
  ok(r.compared > 500 && r.worst < 0.002, 'the merged corners lie on the real ones', `${(r.worst * 1000).toFixed(2)} mm at worst, ${r.compared} compared`);
  ok(!r.levels.longer && !r.levels.stray && r.levels.sums[4] < r.levels.sums[0] * 0.3 && r.levels.sums[4] > 0, 'far away: simpler lists of the same corners', JSON.stringify(r.levels));
  ok(r.door?.before && !r.door.open && r.door.swung > 0.5 && r.door.stillReal && r.door.after, 'a door is drawn on its own while it moves and joins again when shut', JSON.stringify(r.door));
  ok(r.hidden && r.shown, 'a hidden mesh disappears and comes back');
  ok(r.red[0] === 1 && r.red[1] === 0, 'a recoloured material shows', r.red.join(' '));
  ok(r.replaced, 'a mesh that gets another material is drawn on its own');
  ok(!r.end.twice && !r.end.never && !r.far.twice && !r.far.never, 'still every mesh exactly once', JSON.stringify([r.end, r.far]));
  ok(r.off, 'switched off, the real meshes are back');
  ok(r.inside > 0 && r.insideFar === 0, 'interiors left behind give their memory back', `${r.inside} merged near, ${r.insideFar} far away`);
  const errs = logs.filter((l) => /error|WebGL|shader/i.test(l));
  ok(!errs.length, 'no shader or script errors', errs.slice(0, 6).join('\n'));
} finally {
  await browser.close();
}
console.log(fails ? `${fails} FAILED` : 'all good');
process.exitCode = fails ? 1 : 0;
