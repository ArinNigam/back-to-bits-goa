// The sports belt: cricket ground and nets, football ground, old and new basketball courts, tennis,
// volleyball, kabaddi and the athletics strip. All procedural, merged per district and frozen.
//
// Offered to other plugins:
//   service 'grounds'  GroundsApi (below): hoops, goals, stumps, where loose toys start, and the
//                      flat court pads (so a ball can know what it is rolling on).
import * as THREE from 'three';
import type { Game } from '../core/game';
import { Ctx, type District, type GoalInfo, type Hoop, type Pad, type Placement, type StumpsInfo } from './grounds/common';
import { buildKabaddi, buildNewCourts, buildOldCourts, buildTennis, buildTrack, buildVolleyball } from './grounds/courts';
import { buildCricket, buildNets } from './grounds/cricket';
import { buildFootball } from './grounds/football';
import { computeLayout } from './grounds/layout';
import { makeGroundMaterials } from './grounds/materials';

export const order = 60;

export interface GroundsApi {
  hoops: Hoop[];
  goals: GoalInfo[];
  stumps: StumpsInfo[];
  placements: Placement[];
  pads: Pad[];
  /** 'court' | 'earth' | 'clay' | 'turf' when (x, z) is on one of the made surfaces, else null */
  surfaceAt(x: number, z: number): Pad['kind'] | null;
  /** top of the flat pad under (x, z), or NaN where there is none */
  padHeight(x: number, z: number): number;
  /** make a hoop's net jump (a basket went in) */
  twitchNet(id: string, strength?: number): void;
  /** draw calls and triangles this plugin adds when everything is in view */
  stats: { meshes: number; triangles: number; colliders: number };
}

const NET_H = 0.42;

function hoopNetGeometry(): THREE.BufferGeometry {
  // a tapering sleeve below the rim; UVs repeat the lattice
  const seg = 12;
  const rows = 3;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const r = 0.225 - 0.1 * Math.sin((t * Math.PI) / 2);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, -t * NET_H, Math.sin(a) * r);
      nor.push(Math.cos(a), 0.2, Math.sin(a));
      col.push(1, 1, 1);
      uv.push((i / seg) * 6, t * 2.5);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i;
      const b = a + 1;
      const c = a + seg + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

export default async function install(game: Game): Promise<void> {
  const L = computeLayout(game);
  if (!L) {
    console.warn('[grounds] the sports pitches are missing from campus.json; nothing built');
    return;
  }
  const ctx = new Ctx(game);
  const mats = makeGroundMaterials(game.quality.anisotropy);
  const before = game.physics.world.colliders.len();

  // ---- build, a ground at a time so the loading screen keeps moving
  ctx.district('sac_side', false);
  buildOldCourts(ctx, L);
  buildNets(ctx, L);
  await frame();
  ctx.district('cricket', true);
  buildCricket(ctx, L);
  await frame();
  ctx.district('football', true);
  buildFootball(ctx, L);
  buildTrack(ctx, L);
  await frame();
  ctx.district('volley', true);
  buildVolleyball(ctx, L);
  buildKabaddi(ctx, L);
  await frame();
  ctx.district('north', true);
  buildTennis(ctx, L);
  buildNewCourts(ctx, L);
  await frame();

  // ---- meshes
  const root = new THREE.Group();
  root.name = 'grounds';
  root.matrixAutoUpdate = false;
  let triangles = 0;
  let meshes = 0;
  const far: { mesh: THREE.Object3D; centre: THREE.Vector3; radius: number; dist: number }[] = [];
  const freeze = (m: THREE.Object3D): void => {
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    m.matrixWorldAutoUpdate = false;
    m.updateMatrixWorld(true);
  };
  const add = (name: string, geo: import('./grounds/geo').Geo, mat: THREE.Material, opt: { cast?: boolean; receive?: boolean; order?: number; hideAt?: number } = {}): THREE.Mesh | null => {
    if (geo.empty) return null;
    const g = geo.build();
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.castShadow = !!opt.cast && game.quality.shadows;
    mesh.receiveShadow = opt.receive !== false;
    if (opt.order !== undefined) mesh.renderOrder = opt.order;
    root.add(mesh);
    freeze(mesh);
    triangles += geo.triangles;
    meshes++;
    if (opt.hideAt) far.push({ mesh, centre: g.boundingSphere!.center.clone(), radius: g.boundingSphere!.radius, dist: opt.hideAt });
    return mesh;
  };
  const prop = game.quality.propDistance;
  for (const d of ctx.districts as District[]) {
    add(`grounds_${d.name}_surface`, d.surface, d.lit ? mats.surfaceLit : mats.surface);
    add(`grounds_${d.name}_lines`, d.line, d.lit ? mats.lineLit : mats.line);
    add(`grounds_${d.name}_metal`, d.metal, d.lit ? mats.metalLit : mats.metal, { cast: true });
    add(`grounds_${d.name}_nets`, d.net, mats.net, { order: 3, receive: false, hideAt: prop * 3.2 });
    add(`grounds_${d.name}_detail`, d.detail, d.lit ? mats.metalLit : mats.metal, { hideAt: prop });
  }
  add('grounds_lamps', ctx.lamp, mats.lamp, { receive: false });
  add('grounds_stripes', ctx.stripes, mats.overlay, { order: 1, receive: false });
  const glow = add('grounds_glow', ctx.glow, mats.grassGlow, { order: 2, receive: false });
  if (glow) glow.visible = false;

  let halo: THREE.Points | null = null;
  if (ctx.halos.length) {
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(ctx.halos, 3));
    hg.computeBoundingSphere();
    halo = new THREE.Points(hg, mats.halo);
    halo.name = 'grounds_halos';
    halo.renderOrder = 6;
    halo.visible = false;
    root.add(halo);
    freeze(halo);
    meshes++;
  }

  // ---- hoop nets: one instanced mesh, so a basket can make its net jump
  const hoops = ctx.hoops;
  const nets = new THREE.InstancedMesh(hoopNetGeometry(), mats.net, Math.max(1, hoops.length));
  nets.name = 'grounds_hoop_nets';
  nets.count = hoops.length;
  nets.renderOrder = 4;
  nets.frustumCulled = false;
  const twitch = new Float32Array(hoops.length);
  const tm = new THREE.Matrix4();
  const tq = new THREE.Quaternion();
  const tp = new THREE.Vector3();
  const ts = new THREE.Vector3();
  const white = new THREE.Color(0.92, 0.92, 0.9);
  const chain = new THREE.Color(0.42, 0.44, 0.46);
  const setNet = (i: number, k: number, time: number): void => {
    const h = hoops[i];
    // a damped wobble: stretched down, then swinging back
    const wob = k * Math.sin(time * 26) * 0.5;
    tp.set(h.x + h.nx * wob * 0.03, h.y - 0.012, h.z + h.nz * wob * 0.03);
    ts.set(1 - k * 0.12, 1 + k * 0.38 + wob * 0.12, 1 - k * 0.12);
    tq.identity();
    nets.setMatrixAt(i, tm.compose(tp, tq, ts));
  };
  for (let i = 0; i < hoops.length; i++) {
    setNet(i, 0, 0);
    nets.setColorAt(i, hoops[i].chain ? chain : white);
  }
  nets.instanceMatrix.needsUpdate = true;
  if (nets.instanceColor) nets.instanceColor.needsUpdate = true;
  nets.matrixAutoUpdate = false;
  root.add(nets);
  if (hoops.length) {
    meshes++;
    triangles += hoops.length * 72;
  }
  game.scene.add(root);
  freeze(root);

  for (const l of ctx.lights) game.heroes.addLight(l.pos, l.color, l.power, l.range);

  // ---- service
  const pads = ctx.pads;
  const padIndex = (x: number, z: number): number => {
    for (let i = 0; i < pads.length; i++) {
      const f = pads[i].frame;
      const dx = x - f.cx;
      const dz = z - f.cz;
      if (Math.abs(dx * f.ux + dz * f.uz) <= f.hl && Math.abs(dx * f.vx + dz * f.vz) <= f.hw) return i;
    }
    return -1;
  };
  const api: GroundsApi = {
    hoops,
    goals: ctx.goals,
    stumps: ctx.stumps,
    placements: ctx.placements,
    pads,
    surfaceAt(x, z) {
      const i = padIndex(x, z);
      return i < 0 ? null : pads[i].kind;
    },
    padHeight(x, z) {
      const i = padIndex(x, z);
      return i < 0 ? NaN : pads[i].frame.y;
    },
    twitchNet(id, strength = 1) {
      const i = hoops.findIndex((h) => h.id === id);
      if (i >= 0) twitch[i] = Math.max(twitch[i], strength);
    },
    stats: { meshes, triangles, colliders: game.physics.world.colliders.len() - before },
  };
  game.services.set('grounds', api);

  // ---- per frame: night glow, LOD a few times a second, net wobble
  let lodClock = 0;
  let lastNight = -1;
  const sm = (a: number, b: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const tick = (dt: number): void => {
    const k = sm(0.3, 0.62, game.env.night);
    if (Math.abs(k - lastNight) > 0.004) {
      lastNight = k;
      mats.setNight(k);
      const on = k > 0.01;
      if (glow) glow.visible = on;
      if (halo) halo.visible = on;
    }
    lodClock -= dt;
    if (lodClock <= 0) {
      lodClock = 0.3;
      const c = game.camera.position;
      for (const f of far) f.mesh.visible = c.distanceTo(f.centre) - f.radius < f.dist;
    }
    let moved = false;
    for (let i = 0; i < twitch.length; i++) {
      if (twitch[i] <= 0) continue;
      twitch[i] = Math.max(0, twitch[i] - dt * 2.4);
      setNet(i, twitch[i] * twitch[i], game.elapsed);
      moved = true;
    }
    if (moved) nets.instanceMatrix.needsUpdate = true;
  };
  game.add({ update: tick, pausedUpdate: () => tick(0) });
}
