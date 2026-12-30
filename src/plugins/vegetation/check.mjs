// Acceptance checks for the vegetation plugin (needs the dev server):
//   node src/plugins/vegetation/check.mjs "<query>" place|walk1|walk2|walk3     (independent parts: run them side by side)
// Placement is tested here from scratch with public/data/campus.json, not with the plugin's own rules.
import { readFileSync } from 'node:fs';
import { launch, openGame, sleep } from '../../../tests/lib.mjs';

const j = JSON.parse(readFileSync(new URL('../../../public/data/campus.json', import.meta.url)));
const inRing = (x, z, r) => {
  let c = false;
  for (let i = 0, k = r.length - 1; i < r.length; k = i++) if (r[i][1] > z !== r[k][1] > z && x < ((r[k][0] - r[i][0]) * (z - r[i][1])) / (r[k][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};
const box = (r) => [Math.min(...r.map((p) => p[0])), Math.max(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[1]))];
const polys = [
  ...j.buildings.map((b) => ({ what: 'building', o: b.outer, h: b.holes, b: box(b.outer) })),
  ...j.areas.filter((a) => ['pitch', 'parking', 'water', 'pool', 'plaza'].includes(a.kind)).map((a) => ({ what: a.kind, o: a.outer, h: a.holes, b: box(a.outer) })),
];
const segs = j.roads.flatMap((r) => r.pts.slice(1).map((p, i) => ({ what: r.foot ? 'footpath' : 'road', a: r.pts[i], b: p, w: r.width / 2 })));
const hits = (x, z) => {
  const out = [];
  for (const p of polys) if (x > p.b[0] && x < p.b[1] && z > p.b[2] && z < p.b[3] && inRing(x, z, p.o) && !p.h.some((h) => inRing(x, z, h))) out.push(p.what);
  for (const s of segs) {
    const dx = s.b[0] - s.a[0];
    const dz = s.b[1] - s.a[1];
    if (Math.abs(x - s.a[0]) > Math.abs(dx) + 12 || Math.abs(z - s.a[1]) > Math.abs(dz) + 12) continue;
    const t = Math.min(1, Math.max(0, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - s.a[0] - t * dx, z - s.a[1] - t * dz) < s.w) out.push(s.what);
  }
  return out;
};

const part = process.argv[3] ?? 'all';
const { browser, page, logs } = await launch({ width: 640, height: 360 });
let bad = 0;
try {
  const ready = () => page.waitForFunction(() => window.__ready && window.__game?.service('vegetation')?.stats().ready, null, { timeout: 40000 });
  // other people's edits reload the dev page at any moment: try again
  for (let t = 0; ; t++) {
    try {
      await openGame(page, { freeze: '1', q: 'high', ...Object.fromEntries(new URLSearchParams(process.argv[2] ?? 'only=vegetation&heroes=none')) });
      await ready();
      break;
    } catch (e) {
      if (t > 3) throw e;
      await sleep(800);
    }
  }
  if (part === 'all' || part === 'place') {
  const d = await page.evaluate(() => { const v = window.__game.service('vegetation'); return { plants: v.plants(), blocks: v.blocks(), stats: v.stats(), dropped: v.dropped }; });
  const count = {};
  const tally = (x, z, name) => { for (const h of hits(x, z)) { count[h] = (count[h] ?? 0) + 1; bad++; if (bad < 8) console.log('  BAD', name, 'on', h, x.toFixed(1), z.toFixed(1)); } };
  for (const [name, x, z, s] of d.plants) if (s > 0) tally(x, z, name);
  for (const b of d.blocks) { // corners, edges and middle of every hedge block
    const l = Math.hypot(b.hx, b.hz) || 1;
    for (const u of [-1, 0, 1]) for (const v of [-0.5, 0, 0.5]) tally(b.x + b.hx * u - (b.hz / l) * b.w * v, b.z + b.hz * u + (b.hx / l) * b.w * v, b.bed ? 'bed' : 'hedge');
  }
  console.log(`placement: ${d.plants.length} plants, ${d.blocks.length} hedge blocks and beds, misplaced: ${bad}`, JSON.stringify(count));
  console.log('removed because something solid stood there:', JSON.stringify(d.dropped.slice(0, 20)));
  }

  const road = (id) => j.roads.find((r) => r.id === id).pts;
  const walks = {
    'gate -> central lawns (main road)': road('w274058595'),
    'other carriageway, lawns -> gate': road('w359871143'),
    'A-side hostel road': road('w359871145'),
    'C-side hostel road': road('w274058596'),
    'A-side footpath': road('w362800561'),
    'lawn footpath': road('w362800531'),
    'path across the lawn': road('w362800526'),
    'Lovers Lane': road('w346559957').slice(0, -2),
    'Smokers Lane': road('w362814378'),
    'hostel back road': road('w362800555').slice(0, 14),
  };
  const list = Object.entries(walks).filter((_, i) => part === 'all' || part === `walk${(i % 3) + 1}`);
  for (let n = 0, tries = 0; n < list.length; n++) {
    const [name, pts] = list[n];
    const r = await page.evaluate((p) => {
      const g = window.__game;
      g.setPaused(true);
      g.bot.teleport(p[0][0], p[0][1]);
      g.stepFixed(5);
      return g.bot.simPath(p.slice(1), { run: true, tol: 0.8, hop: false });
    }, pts).catch(async (e) => { if (++tries > 4) throw e; await sleep(800); await ready(); return null; }); // the dev server reloaded the page
    if (!r) { n--; continue; }
    console.log(r.reached ? 'ok  ' : 'FAIL', name, `${pts.length} points, ${(r.steps / 60).toFixed(0)} s of walking`, r.reached ? '' : JSON.stringify({ r, target: pts[r.failedAt + 1] }));
    if (!r.reached) bad++;
  }
} finally {
  if (logs.length) console.log([...new Set(logs)].slice(0, 10).join('\n'));
  await browser.close();
}
process.exit(bad ? 1 : 0);
