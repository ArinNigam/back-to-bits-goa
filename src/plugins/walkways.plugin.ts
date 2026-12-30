// The covered walkways that tie the campus together: the tiled, teal-beamed corridors of the A and C sides
// and the Grand Spine (D-Spine) with its brick piers, lanterns and benches. Everything is generated from the
// `covered` ways of the map; see src/plugins/walkways/ for the parts.
import * as THREE from 'three';
import type { Game } from '../core/game';
import { Builder, profile, type Bench, type Chunk, type Lamp, type Pier } from './walkways/build';
import { makeMaterials } from './walkways/material';
import { GATE, buildNetwork, overRoad, world, type Edge, type Network } from './walkways/network';
import { Seats } from './walkways/seats';
import { Signs, signMaterial } from './walkways/signs';

// early, so that streets, plants and people can ask where the walkways are
export const order = 20;

export interface WalkwaySegment {
  id: string;
  /** OSM way it was generated from */
  way: string;
  name: string;
  family: string;
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
  length: number;
  /** half width of the floor and of the roof, metres */
  floorHalf: number;
  roofHalf: number;
}

export interface WalkwaysService {
  segments: WalkwaySegment[];
  benches: Bench[];
  lamps: Lamp[];
  /** every brick pier (centre and half width): nobody may stand inside one */
  piers: Pier[];
  /** the gabled gateways of the D side, where the covered way crosses the open lane */
  gates: { x: number; z: number }[];
  /** height of the paved floor at (x, z), or null when no walkway covers that point */
  floorAt(x: number, z: number): number | null;
  /** true when (x, z) lies under or within `pad` metres of a walkway roof: keep trees and props out */
  blocks(x: number, z: number, pad?: number): boolean;
  stats: Record<string, number>;
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export default async function install(game: Game): Promise<void> {
  const t0 = performance.now();
  const net = buildNetwork(game.campus);
  const signs = { ac: new Signs(), d: new Signs(), h: new Signs() };
  const builder = new Builder(game, net, signs);
  const root = new THREE.Group();
  root.name = 'walkways';

  // a few milliseconds of work per frame, so the loading screen keeps moving
  let slice = performance.now();
  let longest = 0;
  for (const _ of builder.run()) {
    const d = performance.now() - slice;
    if (d > 10) {
      longest = Math.max(longest, d);
      await frame();
      slice = performance.now();
    }
  }
  const { chunks, benches, lamps, boards, piers } = builder.out;

  const mats = makeMaterials(game.quality.anisotropy);
  const signMat = signMaterial(game.quality.anisotropy);
  const lods: Lod[] = [];
  let tris = 0;
  for (const c of chunks.values()) {
    const s = performance.now();
    lods.push(makeLod(c, mats.solid, mats.thin, root));
    tris += c.near.tris + c.detail.tris;
    if (c.roof.i.length) game.physics.addTrimesh(new Float32Array(c.roof.v), new Uint32Array(c.roof.i));
    longest = Math.max(longest, performance.now() - s);
    await frame();
  }
  const signMeshes: { mesh: THREE.Mesh; sphere: THREE.Sphere }[] = [];
  for (const s of [signs.ac, signs.d, signs.h]) {
    if (!s.count) continue;
    const mesh = s.build(signMat);
    root.add(mesh);
    signMeshes.push({ mesh, sphere: mesh.geometry.boundingSphere! });
  }
  root.matrixAutoUpdate = false;
  game.scene.add(root);

  shelter(game, net);
  void game.heroes.whenLoaded('mess_d').then((hero) => {
    if (hero) verandahRoof(game, hero.root);
  });
  for (const l of lamps) {
    if (l.kind === 'uplight') continue;
    game.heroes.addLight(new THREE.Vector3(l.x, l.y, l.z), l.kind === 'lantern' ? '#fff0d8' : '#e9f1ff', l.kind === 'lantern' ? 16 : 9, l.kind === 'lantern' ? 12 : 9);
  }
  for (const b of boards) {
    game.interact.add({
      id: `walkways:board:${b.id}`,
      position: { x: b.x, y: b.y, z: b.z },
      radius: 1.7,
      label: 'Read notice',
      onUse: () => game.events.emitAny('card', b.variant ? NOTICE_B : NOTICE_A),
    });
  }

  const seats = new Seats(game, benches);
  game.add(seats);

  game.add({ update: pierKeeper(game, piers) });

  const floors = floorLookup(net);
  const surface = game.player.surface;
  game.player.surface = () => {
    const p = game.player.body.position;
    const y = floors(p.x, p.z);
    return y !== null && Math.abs(p.y - y) < 0.35 ? 'paver' : surface();
  };

  const stats = {
    edges: net.edges.length,
    chunks: chunks.size,
    triangles: tris,
    farTriangles: [...chunks.values()].reduce((a, c) => a + c.far.tris, 0),
    benches: benches.length,
    lamps: lamps.length,
    signs: signs.ac.count + signs.d.count + signs.h.count,
    installMs: Math.round(performance.now() - t0),
    longestSliceMs: Math.round(longest),
  };
  const service: WalkwaysService = {
    segments: net.edges.map((e) => ({
      id: e.id,
      way: e.way,
      name: e.name,
      family: e.style.family,
      from: { x: e.a.x, y: e.bays[0]?.f0 ?? e.a.level.y, z: e.a.z },
      to: { x: e.b.x, y: e.bays[e.bays.length - 1]?.f1 ?? e.b.level.y, z: e.b.z },
      length: e.len,
      floorHalf: e.style.floor,
      roofHalf: e.style.eave,
    })),
    benches,
    lamps,
    piers,
    gates: net.nodes.filter((n) => n.kind === 'gate').map((n) => ({ x: n.x, z: n.z })),
    floorAt: floors,
    blocks: (x, z, pad = 0) => net.edges.some((e) => hit(e, x, z, e.style.eave + pad, pad, e.over?.reach) !== null),
    stats,
  };
  game.services.set('walkways', service);

  // level of detail and night, a few times a second
  const reach = game.quality.propDistance;
  const signReach = Math.min(reach, 110);
  let wait = 0;
  const tick = (dt: number) => {
    const night = THREE.MathUtils.smoothstep(game.env.night, 0.25, 0.6);
    mats.uniforms.uNight.value = night;
    mats.uniforms.uDay.value = 1 - game.env.night;
    mats.uniforms.uWet.value = game.env.wetness;
    wait -= dt;
    if (wait > 0) return;
    wait = 0.2;
    const c = game.camera.position;
    for (const l of lods) {
      const d = l.box.distanceToPoint(c);
      const isNear = d < (l.near.visible ? reach + 8 : reach);
      if (isNear !== l.near.visible) {
        l.near.visible = isNear;
        l.detail.visible = isNear;
        l.far.visible = !isNear;
      }
    }
    for (const s of signMeshes) s.mesh.visible = s.sphere.distanceToPoint(c) < signReach;
  };
  tick(1);
  game.add({ update: tick, pausedUpdate: tick });
}

interface Lod {
  box: THREE.Box3;
  near: THREE.Mesh;
  detail: THREE.Mesh;
  far: THREE.Mesh;
}

function makeLod(c: Chunk, solid: THREE.Material, thin: THREE.Material, root: THREE.Group): Lod {
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast: boolean) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = `walkway_${c.id}_${name}`;
    m.castShadow = cast;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    root.add(m);
    return m;
  };
  const near = mesh(c.near.build(), solid, 'near', true);
  const detail = mesh(c.detail.build(), thin, 'detail', false);
  const far = mesh(c.far.build(), solid, 'far', false);
  far.visible = false;
  return { box: near.geometry.boundingBox!.clone(), near, detail, far };
}

/** Out of the rain, and a camera that stays under the roof. */
function shelter(game: Game, net: Network): void {
  for (const e of net.edges) {
    const n = Math.max(1, Math.ceil(e.len / 14));
    for (let i = 0; i < n; i++) {
      const a = (e.len * i) / n - 0.3;
      const b = (e.len * (i + 1)) / n + 0.3;
      let lo = Infinity;
      let hi = -Infinity;
      for (const bay of e.bays) {
        if (bay.t1 < a || bay.t0 > b) continue;
        lo = Math.min(lo, bay.f0, bay.f1);
        hi = Math.max(hi, bay.g0, bay.g1);
      }
      if (hi === -Infinity) {
        lo = e.a.level.y;
        hi = e.a.level.g;
      }
      const y0 = lo - 0.3;
      const y1 = hi + e.style.plate + e.style.pitch * e.style.post;
      const [x, z] = world(e, (a + b) / 2, 0);
      game.heroes.addZone(
        `walkway:${e.id}:${i}`,
        new THREE.Vector3(x, (y0 + y1) / 2, z),
        new THREE.Vector3((b - a) / 2, (y1 - y0) / 2, e.style.floor),
        Math.atan2(-e.dz, e.dx),
        { indoor: 0.6, cam: 5 },
      );
    }
  }
  // the Spine's roof over the road to the hostels: as open as a gateway, a cycle may be mounted there
  for (const e of net.edges) {
    if (!e.over) continue;
    const b = e.bays[e.bays.length - 1];
    const half = (e.over.bearing - GATE.ends + GATE.along - b.t1) / 2;
    const h = (e.style.plate + e.style.pitch * e.style.post) / 2;
    const [x, z] = world(e, b.t1 + half, 0);
    game.heroes.addZone(`walkway:${e.id}:road`, new THREE.Vector3(x, b.g1 + h - 0.3, z), new THREE.Vector3(half, h, e.style.floor), Math.atan2(-e.dz, e.dx), { indoor: 0.4, cam: 6 });
  }
  // the gateways of the D side
  for (const n of net.nodes) {
    if (n.kind !== 'gate') continue;
    const y = game.campus.heightAt(n.x, n.z);
    const h = (GATE.height + GATE.pitch * GATE.eave) / 2;
    game.heroes.addZone(`walkway:gate:${Math.round(n.x)}:${Math.round(n.z)}`, new THREE.Vector3(n.x, y + h - 0.15, n.z), new THREE.Vector3(GATE.across + 0.5, h + 0.15, GATE.ends), -n.arms[0].ang, { indoor: 0.4, cam: 6 });
  }
}

/**
 * The covered way ends at the verandah of the D-Mess. Its lean-to roof is drawn by the model (blender/mess_d.py)
 * without a collider, so the rain and the camera went through it: the underside gets one here, in the model's metres.
 */
function verandahRoof(game: Game, root: THREE.Object3D): void {
  root.updateWorldMatrix(true, false);
  const v: number[] = [];
  const p = new THREE.Vector3();
  // the mess scripts write their models turned half round: x and y change sign on the way to the game
  for (const [x, y, z] of [[-31.25, -26.7, 3.24], [31.25, -26.7, 3.24], [31.25, -23.4, 4.1], [-31.25, -23.4, 4.1]]) {
    root.localToWorld(p.set(-x, z, y));
    v.push(p.x, p.y, p.z);
  }
  game.physics.addTrimesh(new Float32Array(v), new Uint32Array([0, 1, 2, 0, 2, 3]));
}

interface Walker {
  alive: boolean;
  seated: number;
  position: THREE.Vector3;
}

/**
 * Friends of the crowd walk side by side, and beside a leader on a narrow way one of them walked through the
 * piers (the crowd's map knows walls, not posts). Whoever comes into a pier is slid round it, a little each frame.
 */
function pierKeeper(game: Game, piers: Pier[]): () => void {
  const CELL = 4;
  const key = (i: number, k: number) => i * 4096 + k;
  const cells = new Map<number, Pier[]>();
  for (const p of piers) {
    // in every cell its reach touches, so one look-up per person is enough
    const r = p.r + BODY;
    for (let i = Math.floor((p.x - r) / CELL); i <= Math.floor((p.x + r) / CELL); i++) {
      for (let k = Math.floor((p.z - r) / CELL); k <= Math.floor((p.z + r) / CELL); k++) {
        const list = cells.get(key(i, k));
        if (list) list.push(p);
        else cells.set(key(i, k), [p]);
      }
    }
  }
  return () => {
    const agents = game.service<{ crowd?: { agents?: readonly Walker[] } }>('npc')?.crowd?.agents;
    if (!agents) return;
    for (const a of agents) {
      if (!a.alive || a.seated) continue;
      const list = cells.get(key(Math.floor(a.position.x / CELL), Math.floor(a.position.z / CELL)));
      if (!list) continue;
      for (const p of list) {
        const dx = a.position.x - p.x;
        const dz = a.position.z - p.z;
        const d = Math.hypot(dx, dz);
        const r = p.r + BODY;
        if (d >= r || d < 1e-3) continue;
        a.position.x = p.x + (dx / d) * r;
        a.position.z = p.z + (dz / d) * r;
      }
    }
  };
}
/** half a person, as far as brick is concerned */
const BODY = 0.18;

/** Distance along the edge when (x, z) is within `half` of its line, else null. */
function hit(e: Edge, x: number, z: number, half: number, pad = 0, beyond = 0): number | null {
  const rx = x - e.a.x;
  const rz = z - e.a.z;
  const t = rx * e.dx + rz * e.dz;
  if (t < -pad || t > e.len + beyond + pad) return null;
  return Math.abs(-rx * e.dz + rz * e.dx) <= half ? t : null;
}

function floorLookup(net: Network): (x: number, z: number) => number | null {
  const lines = net.edges.map((e) => {
    const pts: [number, number][] = [];
    if (e.capA.joint) pts.push([0, e.a.level.y]);
    for (const b of e.bays) pts.push(...profile(b));
    if (e.capB.joint) pts.push([e.len, e.b.level.y]);
    return pts;
  });
  return (x, z) => {
    for (let i = 0; i < net.edges.length; i++) {
      const e = net.edges[i];
      const t = hit(e, x, z, e.style.floor);
      if (t === null) continue;
      // no floor of its own where a road passes under the roof
      if (e.roadGaps.length && e.bays.some((b) => t >= b.t0 && t <= b.t1 && overRoad(e, b.t0, b.t1))) continue;
      const p = lines[i];
      if (!p.length || t < p[0][0] || t > p[p.length - 1][0]) continue;
      for (let k = 0; k < p.length - 1; k++) {
        if (t > p[k + 1][0]) continue;
        const u = (t - p[k][0]) / Math.max(1e-4, p[k + 1][0] - p[k][0]);
        return p[k][1] + (p[k + 1][1] - p[k][1]) * Math.max(0, u);
      }
    }
    return null;
  };
}

const NOTICE_A = {
  title: 'Notice Board',
  kind: 'notice',
  text: 'Walkway pe laga hua board. Aadhe notice pichhle sem ke hain.',
  lines: ['Mess menu change: Thursday ko paneer', 'Lost: blue water bottle, LT ke paas', 'Cycle for sale, brakes included', 'Jam session: Saturday, 9 baje'],
};
const NOTICE_B = {
  title: 'Notice Board',
  kind: 'notice',
  text: 'Naye posters ke neeche purane posters, unke neeche aur purane.',
  lines: ['Quiz night: teams of three', 'Football trials: subah 6 baje, sach mein', 'Library: books time pe lautao', 'Found: ek chappal (left)'],
};
