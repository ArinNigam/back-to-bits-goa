// Trees, palms, hedges, flower beds, grass and the forest around the campus. Everything is procedural and
// instanced. The parts near the player are ready before the first frame; the rest grows in small slices.
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Hero } from '../world/hero';
import { Grass } from './vegetation/grass';
import { SPECIES } from './vegetation/geometry';
import { uniforms, updateUniforms } from './vegetation/material';
import { Planter } from './vegetation/placement';
import { Renderer } from './vegetation/render';
import { Site } from './vegetation/site';
import { leafTexture } from './vegetation/textures';
import { ringBounds } from '../world/campus';

export const order = 60;

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
/** hand the thread back without waiting for the next screen refresh */
const breathe = () => new Promise<void>((r) => {
  const c = new MessageChannel();
  c.port1.onmessage = () => {
    c.port1.close();
    r();
  };
  c.port2.postMessage(0);
});

export default async function install(game: Game): Promise<void> {
  const t0 = performance.now();
  let work = 0;
  let slowest = 0;
  /** run a generator, handing the thread back every few milliseconds */
  /** slices that held the thread for longer than half a frame once the game was running: [what, ms] */
  const slow: [string, number][] = [];
  const run = async <T>(g: Generator<void, T>, budget: number, pause = frame, what = ''): Promise<T> => {
    let t = performance.now();
    for (;;) {
      const s = g.next();
      const d = performance.now() - t;
      if (s.done || d > budget) {
        work += d;
        slowest = Math.max(slowest, d);
        if (what && d > 8 && slow.length < 40) slow.push([what, +d.toFixed(1)]);
        if (s.done) return s.value;
        await pause();
        t = performance.now();
      }
    }
  };

  uniforms.uLeaf.value = await run(leafTexture(game.quality.anisotropy), 24, breathe);
  const site = new Site(game);
  await run(site.build(), 24, breathe);
  const planter = new Planter(game, site);
  await run(planter.campus(), 24, breathe);
  let t = performance.now();
  const renderer = new Renderer(game);
  renderer.bake();
  renderer.setPlants(planter.plants);
  renderer.setBlocks(planter.blocks);
  const grass = game.quality.grass ? new Grass(game, site) : null;
  if (grass) renderer.group.add(grass.mesh);
  // the monsoon: patches of green come through on bare soil
  game.terrain.uniforms.uGreen.value = Math.max(game.terrain.uniforms.uGreen.value, 0.66);
  updateUniforms(game);
  game.scene.add(renderer.group);
  work += performance.now() - t;
  const installMs = performance.now() - t0;
  const installWork = work;
  const campusCount = planter.plants.n;

  let cpu = 0;
  let worst = 0;
  let frames = 0;
  let ready = false;
  const measure = () => {
    t = performance.now();
    updateUniforms(game);
    renderer.update(1 / 60);
    grass?.update();
    const d = performance.now() - t;
    if (!ready) return;
    cpu += d;
    worst = Math.max(worst, d);
    frames++;
  };
  game.add({ lateUpdate: measure, pausedUpdate: measure });

  const dropped: string[] = [];
  /** solid trunks and hedges, nearest to the player first; plants inside other solid things are removed */
  function* solids(): Generator<void> {
    const p = planter.plants;
    const o = game.player.body.position;
    const todo: number[] = [];
    for (let i = 0; i < campusCount; i++) if (game.boundary.distance(p.pos[i * 4], p.pos[i * 4 + 2]) < 4 || game.boundary.contains(p.pos[i * 4], p.pos[i * 4 + 2])) todo.push(i);
    const d = (i: number) => (p.pos[i * 4] - o.x) ** 2 + (p.pos[i * 4 + 2] - o.z) ** 2;
    todo.sort((a, b) => d(a) - d(b));
    let n = 0;
    for (const i of todo) {
      const x = p.pos[i * 4];
      const y = p.pos[i * 4 + 1];
      const z = p.pos[i * 4 + 2];
      const s = p.pos[i * 4 + 3];
      const sp = SPECIES[p.sp[i]];
      const hit = game.physics.groundBelow(x, y + 5, z, 7);
      if (hit !== null && hit > y + 0.35) {
        dropped.push(`${sp.name} ${x.toFixed(1)},${z.toFixed(1)}`);
        renderer.kill(x, z);
        p.pos[i * 4 + 3] = 0;
      } else if (sp.trunk > 0) game.physics.addCylinder(x, y + (sp.trunkH * s) / 2, z, (sp.trunkH * s) / 2, sp.trunk * s);
      if (++n % 12 === 0) yield;
    }
    for (const b of planter.blocks) {
      if (!b.solid) continue;
      const len = Math.hypot(b.hx, b.hz);
      const ground = game.campus.heightAt(b.x, b.z);
      game.physics.addBox(b.x, ground + b.solid / 2 - 0.15, b.z, len, b.solid / 2 + 0.15, b.w / 2, Math.atan2(-b.hz, b.hx));
      if (++n % 24 === 0) yield;
    }
  }

  /** grass under what a model only draws flat on the ground (no slab): its own meshes and its instanced copies */
  const scanned = new Set<string>();
  function* underHero(h: Hero): Generator<void> {
    if (!grass || scanned.has(h.id)) return;
    scanned.add(h.id);
    const m = new THREE.Matrix4();
    const list: [THREE.BufferGeometry, THREE.Matrix4][] = [];
    h.root.traverse((o) => {
      const mesh = o as THREE.InstancedMesh;
      if (!mesh.isMesh) return;
      if (!mesh.isInstancedMesh) list.push([mesh.geometry, mesh.matrixWorld]);
      else {
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          list.push([mesh.geometry, new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, m)]);
        }
      }
    });
    h.instanced.forEach((im, k) => {
      for (const cm of h.copyMats) list.push([im.geometry, new THREE.Matrix4().multiplyMatrices(cm, h.copyRel[k])]);
    });
    for (const [g, mat] of list) yield* grass.clearUnderMesh(g, mat);
  }
  /** is one of the model's placements within r metres of (x, z)? */
  const heroNear = (h: Hero, x: number, z: number, r: number) =>
    Math.hypot(h.centre.x - x, h.centre.z - z) < r + h.radius || h.copySpheres.some((sp) => Math.hypot(sp.center.x - x, sp.center.z - z) < r + sp.radius);

  // A model that arrives after the start brings its own paving and steps: the grass under it is cleared as well,
  // once the physics world has stepped (a new collider only answers ray queries after the next step).
  const late: { id: string; frame: number }[] = [];
  let swept = false;
  let draining = false;
  const drain = async (): Promise<void> => {
    if (draining || !grass) return;
    draining = true;
    try {
      while (late.length) {
        const job = late.shift()!;
        const h = game.heroes.get(job.id);
        if (!h) continue;
        while (game.frame < job.frame + 2) await frame();
        const boxes = [{ c: h.centre, r: h.radius + 2 }, ...h.copySpheres.map((sp) => ({ c: sp.center, r: sp.radius + 2 }))];
        for (const { c, r } of boxes) await run(grass.clearBuilt(c.x - r, c.z - r, c.x + r, c.z + r, false), 3, frame, 'late');
        await run(underHero(h), 3, frame, 'under');
      }
    } finally {
      // one upload of the mask for everything that arrived together
      grass.flush();
      draining = false;
    }
  };
  game.events.on('heroLoaded', ({ id }) => {
    if (!grass) return;
    late.push({ id, frame: game.frame });
    if (swept) void drain().catch((err) => console.error('[vegetation]', err));
  });

  void (async () => {
    // wait for the loop to start, so the loading screen is not held up and collider queries work
    while (game.frame < 2) await frame();
    if (grass) {
      await run(grass.paint(), 5, frame, 'paint');
      // nothing grows through paving, steps and floors: round the player first, the rest of the campus below
      const p = game.player.body.position;
      await run(grass.clearBuilt(p.x - 90, p.z - 90, p.x + 90, p.z + 90, false), 4, frame, 'near');
      for (const h of [...game.heroes.loaded.values()]) if (heroNear(h, p.x, p.z, 120)) await run(underHero(h), 4, frame, 'under');
      grass.flush();
    }
    await run(solids(), 4, frame, 'solids');
    await run(planter.forest(), 5, frame, 'forest');
    renderer.setPlants(planter.plants);
    await frame();
    renderer.setHills(await run(planter.hills(), 5, frame, 'hills'));
    await frame();
    ready = true;
    if (grass) {
      const q = ringBounds(game.campus.json.play);
      await run(grass.clearBuilt(q.minX, q.minZ, q.maxX, q.maxZ, false), 3, frame, 'sweep');
      for (const h of [...game.heroes.loaded.values()]) await run(underHero(h), 3, frame, 'under');
      grass.flush();
      swept = true;
      await drain();
    }
  })().catch((err) => console.error('[vegetation]', err));

  game.services.set('vegetation', {
    /** numbers for tests */
    stats: () => ({
      ready, installMs: Math.round(installMs), installWork: Math.round(installWork), work: Math.round(work), slowest: +slowest.toFixed(1),
      cpuAvg: +(cpu / Math.max(1, frames)).toFixed(3), cpuWorst: +worst.toFixed(2), refillMs: +renderer.lastMs.toFixed(2),
      plants: planter.plants.n, campus: campusCount, blocks: planter.blocks.length, dropped: dropped.length, skipped: planter.skipped,
      swept: swept && !draining && !late.length, slow,
    }),
    /** 0 = no grass on this square metre, 1 = lawn, 2 = wild grass (for tests) */
    grassAt: (x: number, z: number) => grass?.at(x, z) ?? 0,
    counts: () => renderer.counts(),
    resetCpu: () => void (cpu = worst = frames = 0),
    /** every plant as [species, x, z, scale] and every hedge block, for the placement check */
    plants: () => Array.from({ length: planter.plants.n }, (_, i) => [SPECIES[planter.plants.sp[i]].name, planter.plants.pos[i * 4], planter.plants.pos[i * 4 + 2], planter.plants.pos[i * 4 + 3]]),
    blocks: () => planter.blocks,
    dropped,
    isVegetation: (o: { name: string }) => o.name.startsWith('veg_'),
  });
}
