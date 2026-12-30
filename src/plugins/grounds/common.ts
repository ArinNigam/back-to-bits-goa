// Shared building blocks for the grounds: districts (one mesh per material), colliders written in
// the same local frame as the geometry, and the fixtures that repeat (pads, fences, masts, benches).
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { RAPIER, WORLD_GROUPS, groups, G_BOUNDARY, G_DYNAMIC, G_NPC, G_PLAYER } from '../../physics/physics';
import { mulberry32, pointInPolygon } from '../../world/campus';
import { Geo, lin, shade, type Frame, type V3 } from './geo';

/** see-through things (chain link, nets): solid for the player, NPCs and balls, ignored by the camera arm */
export const MESH_GROUPS = groups(G_BOUNDARY, G_PLAYER | G_DYNAMIC | G_NPC);
/** nets the player may duck under: only loose objects collide */
export const BALLS_ONLY_GROUPS = groups(G_BOUNDARY, G_DYNAMIC);

export const C = {
  white: lin('#f1f1ec'),
  offWhite: lin('#d7ded5'),
  line: lin('#f4f4ee'),
  fadedLine: lin('#cfc8a2'),
  steel: lin('#8e9499'),
  galv: lin('#a3a8aa'),
  darkSteel: lin('#4a4f55'),
  black: lin('#1c1d20'),
  fenceGreen: lin('#2f7355'),
  netGreen: lin('#2c6b3c'),
  courtBlue: lin('#2d5596'),
  courtBlueLight: lin('#3b6fb5'),
  key: lin('#cf5a40'),
  apronGreen: lin('#3f8568'),
  wallBlue: lin('#5b86c0'),
  concrete: lin('#a39f95'),
  concreteDark: lin('#8c887f'),
  fadedRed: lin('#a8705f'),
  earth: lin('#b97a41'),
  earthDark: lin('#966449'),
  clay: lin('#b18a5c'),
  claySquare: lin('#9c8a52'),
  bank: lin('#8a6a45'),
  track: lin('#a5553f'),
  kabaddi: lin('#2f6fd0'),
  orange: lin('#e8642a'),
  rim: lin('#e2531f'),
  red: lin('#c8322c'),
  yellow: lin('#e6c02a'),
  wood: lin('#8a5a34'),
  stump: lin('#e2c58a'),
  seatBlue: lin('#3f73b8'),
  roofDark: lin('#4b4441'),
  mat: lin('#2f7a4a'),
  grassLit: lin('#86b04c'),
  bagBlue: lin('#27467e'),
  bagRed: lin('#9a2a2a'),
  bagBlack: lin('#232326'),
};

export interface ColOpts {
  restitution?: number;
  friction?: number;
  /** take the lower restitution of the pair (nets and fences deaden a ball) */
  dead?: boolean;
  groups?: number;
}

/** Colliders in the same local frame as Geo. */
export class Col {
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private ux = 1;
  private uz = 0;
  private vx = 0;
  private vz = 1;
  private rotY = 0;
  private q = new THREE.Quaternion();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private cdir = new THREE.Vector3();
  count = 0;

  constructor(private game: Game) {}

  frame(ox: number, oy: number, oz: number, ux = 1, uz = 0): void {
    this.ox = ox;
    this.oy = oy;
    this.oz = oz;
    this.ux = ux;
    this.uz = uz;
    this.vx = -uz;
    this.vz = ux;
    this.rotY = Math.atan2(-uz, ux);
  }

  w(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.ox + this.ux * x + this.vx * z, this.oy + y, this.oz + this.uz * x + this.vz * z);
  }

  private finish(desc: RAPIER.ColliderDesc, o: ColOpts): RAPIER.Collider {
    desc.setCollisionGroups(o.groups ?? WORLD_GROUPS);
    desc.setFriction(o.friction ?? 0.8);
    desc.setRestitution(o.restitution ?? 0);
    if (o.dead) desc.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);
    this.count++;
    return this.game.physics.world.createCollider(desc, this.game.physics.fixed);
  }

  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, rot = 0, o: ColOpts = {}): RAPIER.Collider {
    const p = this.w(cx, cy, cz, this.a);
    const r = this.rotY - rot;
    const desc = RAPIER.ColliderDesc.cuboid(Math.max(hx, 0.005), Math.max(hy, 0.005), Math.max(hz, 0.005))
      .setTranslation(p.x, p.y, p.z)
      .setRotation({ x: 0, y: Math.sin(r / 2), z: 0, w: Math.cos(r / 2) });
    return this.finish(desc, o);
  }

  /** Vertical wall between two local points. */
  wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, t = 0.1, o: ColOpts = {}): RAPIER.Collider | null {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.02) return null;
    const rot = Math.atan2(z1 - z0, x1 - x0);
    return this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, len / 2, (y1 - y0) / 2, t / 2, rot, o);
  }

  cyl(x: number, z: number, y0: number, y1: number, r: number, o: ColOpts = {}): RAPIER.Collider {
    const p = this.w(x, (y0 + y1) / 2, z, this.a);
    return this.finish(RAPIER.ColliderDesc.cylinder((y1 - y0) / 2, r).setTranslation(p.x, p.y, p.z), o);
  }

  /** Capsule between two local points (bars, rim segments). */
  seg(p0: V3, p1: V3, r: number, o: ColOpts = {}): RAPIER.Collider | null {
    const A = this.w(p0[0], p0[1], p0[2], this.a);
    const B = this.w(p1[0], p1[1], p1[2], this.b);
    const len = A.distanceTo(B);
    if (len < 1e-4) return null;
    this.cdir.subVectors(B, A).divideScalar(len);
    this.q.setFromUnitVectors(UP, this.cdir);
    const desc = RAPIER.ColliderDesc.capsule(len / 2, r)
      .setTranslation((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2)
      .setRotation({ x: this.q.x, y: this.q.y, z: this.q.z, w: this.q.w });
    return this.finish(desc, o);
  }

  /** Convex solid from local points. */
  hull(points: V3[], o: ColOpts = {}): RAPIER.Collider | null {
    const arr = new Float32Array(points.length * 3);
    points.forEach((p, i) => this.w(p[0], p[1], p[2], this.a).toArray(arr, i * 3));
    const desc = RAPIER.ColliderDesc.convexHull(arr);
    if (!desc) return null;
    return this.finish(desc, o);
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** One merged mesh per material for an area of the sports belt. */
export class District {
  readonly surface = new Geo();
  readonly line = new Geo();
  readonly metal = new Geo();
  readonly net = new Geo();
  /** small things, hidden beyond quality.propDistance */
  readonly detail = new Geo();
  readonly centre = new THREE.Vector3();
  radius = 60;

  constructor(
    readonly name: string,
    /** floodlit at night */
    readonly lit: boolean,
  ) {}

  get all(): Geo[] {
    return [this.surface, this.line, this.metal, this.net, this.detail];
  }
}

export interface Hoop {
  id: string;
  /** rim centre */
  x: number;
  y: number;
  z: number;
  /** unit direction from the backboard towards the court */
  nx: number;
  nz: number;
  /** inner radius of the rim */
  r: number;
  chain: boolean;
}

export interface GoalInfo {
  id: string;
  /** centre of the goal line on the ground */
  x: number;
  y: number;
  z: number;
  /** unit direction pointing out of the pitch, into the goal */
  ox: number;
  oz: number;
  halfW: number;
  height: number;
  depth: number;
  /** where the ball is put back */
  spot: { x: number; y: number; z: number };
}

export interface Placement {
  kind: string;
  x: number;
  y: number;
  z: number;
  heading?: number;
}

export interface StumpsInfo {
  x: number;
  y: number;
  z: number;
  /** direction the ball arrives from (unit, towards the bowler) */
  bx: number;
  bz: number;
}

export interface Pad {
  frame: Frame;
  /** half sizes including nothing but the flat top */
  kind: 'court' | 'earth' | 'clay' | 'turf';
}

export interface FloodLight {
  x: number;
  y: number;
  z: number;
}

/** Everything the per-ground builders write into. */
export class Ctx {
  readonly col: Col;
  readonly lamp = new Geo();
  readonly glow = new Geo();
  /** faint dark bands over mown grass (vertex alpha) */
  readonly stripes = new Geo();
  readonly halos: number[] = [];
  readonly hoops: Hoop[] = [];
  readonly goals: GoalInfo[] = [];
  readonly placements: Placement[] = [];
  readonly stumps: StumpsInfo[] = [];
  readonly pads: Pad[] = [];
  readonly districts: District[] = [];
  /** point lights registered with game.heroes */
  readonly lights: { pos: THREE.Vector3; color: string; power: number; range: number }[] = [];
  d!: District;
  /** height of the drawn terrain (differs from the physics height on the low tier) */
  readonly ground: (x: number, z: number) => number;
  private fx = { ox: 0, oy: 0, oz: 0, ux: 1, uz: 0 };

  constructor(readonly game: Game) {
    this.col = new Col(game);
    this.ground = renderHeight(game);
  }

  district(name: string, lit: boolean): District {
    const d = new District(name, lit);
    this.districts.push(d);
    this.d = d;
    return d;
  }

  /** Set the local frame for geometry and colliders alike. */
  frame(ox: number, oy: number, oz: number, ux = 1, uz = 0): void {
    this.fx = { ox, oy, oz, ux, uz };
    for (const g of this.d.all) g.frame(ox, oy, oz, ux, uz);
    this.lamp.frame(ox, oy, oz, ux, uz);
    this.glow.frame(ox, oy, oz, ux, uz);
    this.col.frame(ox, oy, oz, ux, uz);
  }

  useFrame(f: Frame, y = f.y): void {
    this.frame(f.cx, y, f.cz, f.ux, f.uz);
  }

  /** Local point of the current frame -> world. */
  world(x: number, y: number, z: number): V3 {
    const f = this.fx;
    return [f.ox + f.ux * x - f.uz * z, f.oy + y, f.oz + f.uz * x + f.ux * z];
  }

  /** Terrain height under a local point, measured from the current frame's plane. */
  gy(x: number, z: number): number {
    const p = this.world(x, 0, z);
    return this.game.campus.heightAt(p[0], p[2]) - this.fx.oy;
  }

  /** World direction of a local horizontal direction. */
  dir(x: number, z: number): [number, number] {
    const f = this.fx;
    return [f.ux * x - f.uz * z, f.uz * x + f.ux * z];
  }

  /** True when a world point is inside the play area, off every road and outside every building. */
  clear(x: number, z: number, r = 1): boolean {
    const j = this.game.campus.json;
    if (!pointInPolygon(x, z, j.play, j.playHoles)) return false;
    for (const b of j.buildings) {
      if (Math.abs(x - b.cx) > 120 || Math.abs(z - b.cz) > 120) continue;
      if (pointInPolygon(x, z, b.outer)) return false;
    }
    for (const road of j.roads) {
      const lim = road.width / 2 + r;
      for (let i = 0; i < road.pts.length - 1; i++) {
        const a = road.pts[i];
        const b = road.pts[i + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const l2 = dx * dx + dz * dz;
        let t = l2 > 0 ? ((x - a[0]) * dx + (z - a[1]) * dz) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < lim) return false;
      }
    }
    return true;
  }

  /** Geometry that follows the terrain: y is then measured from the ground. */
  drape(on: boolean): void {
    const fn = on ? this.ground : null;
    for (const g of this.d.all) g.drape = fn;
    this.glow.drape = fn;
  }

  light(x: number, y: number, z: number, color = '#eef3ff', power = 60, range = 32): void {
    const p = this.world(x, y, z);
    this.lights.push({ pos: new THREE.Vector3(p[0], p[1], p[2]), color, power, range });
  }

  place(kind: string, x: number, y: number, z: number, heading = 0): void {
    const p = this.world(x, y, z);
    this.placements.push({ kind, x: p[0], y: p[1], z: p[2], heading });
  }
}

/** Height of the terrain as it is drawn: the low tier skips every other sample. */
export function renderHeight(game: Game): (x: number, z: number) => number {
  const stride = game.quality.terrainStride;
  const g = game.campus.ground;
  if (stride <= 1) return (x, z) => game.campus.heightAt(x, z);
  const cell = g.cell * stride;
  const nx = Math.floor((g.nx - 1) / stride);
  const nz = Math.floor((g.nz - 1) / stride);
  return (x, z) => {
    let fx = (x - g.x0) / cell;
    let fz = (z - g.z0) / cell;
    if (fx < 0 || fz < 0 || fx >= nx || fz >= nz) return game.campus.heightAt(x, z);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    fx -= ix;
    fz -= iz;
    const h00 = g.at(ix * stride, iz * stride);
    const h01 = g.at((ix + 1) * stride, iz * stride);
    const h10 = g.at(ix * stride, (iz + 1) * stride);
    const h11 = g.at((ix + 1) * stride, (iz + 1) * stride);
    if (fx + fz <= 1) return h00 + fx * (h01 - h00) + fz * (h10 - h00);
    return h11 + (1 - fx) * (h10 - h11) + (1 - fz) * (h01 - h11);
  };
}

/** Highest terrain under a rectangle of a frame (so a flat pad never sinks into the ground). */
export function topOver(game: Game, f: Frame, hl = f.hl, hw = f.hw): number {
  let top = -Infinity;
  const ground = renderHeight(game);
  for (let a = -hl; a <= hl + 0.01; a += 1) {
    for (let b = -hw; b <= hw + 0.01; b += 1) {
      const x = f.cx + f.ux * a + f.vx * b;
      const z = f.cz + f.uz * a + f.vz * b;
      top = Math.max(top, ground(x, z), game.campus.heightAt(x, z));
    }
  }
  return top;
}

// ------------------------------------------------------------------------------------------ fixtures

const BANK_W = 4.4;
const BANK_DROP = 2.4;

/** A flat raised pad with an earth bank down to the terrain. The current frame must be the pad's (y = top). */
export function pad(ctx: Ctx, f: Frame, color: V3, kind: Pad['kind'], bank: V3 = C.bank, panels = 0, seed = 1): void {
  const s = ctx.d.surface;
  const { hl, hw } = f;
  if (panels > 0) {
    // cast slabs: each panel a slightly different tone, as old concrete weathers
    const rnd = mulberry32(seed);
    const nx = Math.max(1, Math.round((hl * 2) / panels));
    const nz = Math.max(1, Math.round((hw * 2) / panels));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const k = 0.9 + rnd() * 0.2;
        const g = 0.03;
        s.rect(-hl + (i * 2 * hl) / nx + g, -hw + (j * 2 * hw) / nz + g, -hl + ((i + 1) * 2 * hl) / nx - g, -hw + ((j + 1) * 2 * hw) / nz - g, 0, shade(color, k));
      }
    }
    s.rect(-hl, -hw, hl, hw, -0.012, shade(color, 0.62));
  } else s.rect(-hl, -hw, hl, hw, 0, color);
  const o = BANK_W;
  const y = -BANK_DROP;
  const dark = shade(bank, 0.9);
  s.quadFacing([hl, 0, -hw], [hl, 0, hw], [hl + o, y, hw + o], [hl + o, y, -hw - o], bank, 1, 1, 0);
  s.quadFacing([-hl, 0, hw], [-hl, 0, -hw], [-hl - o, y, -hw - o], [-hl - o, y, hw + o], bank, -1, 1, 0);
  s.quadFacing([hl, 0, hw], [-hl, 0, hw], [-hl - o, y, hw + o], [hl + o, y, hw + o], dark, 0, 1, 1);
  s.quadFacing([-hl, 0, -hw], [hl, 0, -hw], [hl + o, y, -hw - o], [-hl - o, y, -hw - o], dark, 0, 1, -1);
  ctx.col.hull(
    [
      [-hl, 0, -hw],
      [hl, 0, -hw],
      [hl, 0, hw],
      [-hl, 0, hw],
      [-hl - o, y, -hw - o],
      [hl + o, y, -hw - o],
      [hl + o, y, hw + o],
      [-hl - o, y, hw + o],
    ],
    { friction: 0.9 },
  );
  ctx.pads.push({ frame: { ...f }, kind });
}

export interface Gate {
  /** index of the edge in the loop */
  edge: number;
  /** position of the gate centre along the edge, 0..1 */
  at: number;
  /** clear width in metres */
  w: number;
}

export interface FenceOpts {
  h: number;
  /** solid wall at the bottom (metres), 0 for none */
  base?: number;
  color: V3;
  postColor?: V3;
  baseColor?: V3;
  gates?: Gate[];
  spacing?: number;
  /** leave the loop open between the last and the first point */
  open?: boolean;
  postR?: number;
  cell?: number;
  topRail?: boolean;
  /** restitution of the mesh for balls */
  bounce?: number;
}

/**
 * A fence along a polyline in the local frame, standing on the plane y0. Gates are real gaps with
 * the leaf drawn swung open, so nothing can be locked in.
 */
export function fence(ctx: Ctx, pts: [number, number][], y0: number, o: FenceOpts): void {
  const metal = ctx.d.metal;
  const net = ctx.d.net;
  const surf = ctx.d.surface;
  const n = pts.length;
  const edges = o.open ? n - 1 : n;
  const spacing = o.spacing ?? 3;
  const postR = o.postR ?? 0.04;
  const postC = o.postColor ?? o.color;
  const base = o.base ?? 0;
  const cell = o.cell ?? 0.16;
  let cxs = 0;
  let czs = 0;
  for (const p of pts) {
    cxs += p[0] / n;
    czs += p[1] / n;
  }
  for (let e = 0; e < edges; e++) {
    const a = pts[e];
    const b = pts[(e + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) continue;
    const dx = (b[0] - a[0]) / len;
    const dz = (b[1] - a[1]) / len;
    // outward normal: away from the loop centre
    let nx = -dz;
    let nz = dx;
    if ((a[0] + b[0]) / 2 - cxs !== 0 || (a[1] + b[1]) / 2 - czs !== 0) {
      if (nx * ((a[0] + b[0]) / 2 - cxs) + nz * ((a[1] + b[1]) / 2 - czs) < 0) {
        nx = -nx;
        nz = -nz;
      }
    }
    const gates = (o.gates ?? []).filter((g) => g.edge === e).sort((g1, g2) => g1.at - g2.at);
    // solid runs between the gates
    const runs: [number, number][] = [];
    let s = 0;
    for (const g of gates) {
      const c = g.at * len;
      const g0 = Math.max(0, c - g.w / 2);
      const g1 = Math.min(len, c + g.w / 2);
      if (g0 - s > 0.05) runs.push([s, g0]);
      s = g1;
      // gate posts and the open leaf, folded back against the fence on the outside
      const hx = a[0] + dx * g0;
      const hz = a[1] + dz * g0;
      metal.post(hx, hz, y0 - 0.3, y0 + o.h + 0.1, postR * 1.4, postC);
      metal.post(a[0] + dx * g1, a[1] + dz * g1, y0 - 0.3, y0 + o.h + 0.1, postR * 1.4, postC);
      const gh = Math.min(o.h, 2.1);
      const ang = 2.75; // radians the leaf has swung, measured from closed
      const lx = hx + (dx * Math.cos(ang) + nx * Math.sin(ang)) * g.w;
      const lz = hz + (dz * Math.cos(ang) + nz * Math.sin(ang)) * g.w;
      net.panel([hx, y0 + 0.08, hz], [lx, y0 + 0.08, lz], [lx, y0 + gh, lz], [hx, y0 + gh, hz], o.color, cell);
      metal.tube([hx, y0 + gh, hz], [lx, y0 + gh, lz], postR * 0.8, postC, 5);
      metal.tube([hx, y0 + 0.08, hz], [lx, y0 + 0.08, lz], postR * 0.8, postC, 5);
      metal.tube([lx, y0 + 0.08, lz], [lx, y0 + gh, lz], postR * 0.8, postC, 5);
      if (o.h > gh + 0.2) {
        // the fence carries on above the gate opening
        net.panel([hx, y0 + gh + 0.1, hz], [a[0] + dx * g1, y0 + gh + 0.1, a[1] + dz * g1], [a[0] + dx * g1, y0 + o.h, a[1] + dz * g1], [hx, y0 + o.h, hz], o.color, cell);
        metal.tube([hx, y0 + gh + 0.1, hz], [a[0] + dx * g1, y0 + gh + 0.1, a[1] + dz * g1], postR * 0.8, postC, 5);
        ctx.col.wall(hx, hz, a[0] + dx * g1, a[1] + dz * g1, y0 + gh + 0.1, y0 + o.h, 0.08, { groups: BALLS_ONLY_GROUPS, dead: true, restitution: o.bounce ?? 0.25 });
      }
    }
    if (len - s > 0.05) runs.push([s, len]);
    for (const [r0, r1] of runs) {
      const x0 = a[0] + dx * r0;
      const z0 = a[1] + dz * r0;
      const x1 = a[0] + dx * r1;
      const z1 = a[1] + dz * r1;
      const rl = r1 - r0;
      const posts = Math.max(1, Math.round(rl / spacing));
      for (let i = 0; i <= posts; i++) {
        const t = i / posts;
        // the first post of a run is drawn by the previous edge's last one, except at gates and open ends
        if (i === 0 && r0 === 0 && (!o.open || e > 0)) continue;
        metal.post(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, y0 - 0.3, y0 + o.h + 0.06, postR, postC, 5);
      }
      net.panel([x0, y0 + base, z0], [x1, y0 + base, z1], [x1, y0 + o.h, z1], [x0, y0 + o.h, z0], o.color, cell);
      if (o.topRail !== false) metal.tube([x0, y0 + o.h, z0], [x1, y0 + o.h, z1], postR * 0.75, postC, 5);
      if (base > 0) {
        const bc = o.baseColor ?? C.white;
        const t = 0.09;
        const A: V3 = [x0 + nx * t, y0 - 0.4, z0 + nz * t];
        const B: V3 = [x1 + nx * t, y0 - 0.4, z1 + nz * t];
        const Ci: V3 = [x1 - nx * t, y0 - 0.4, z1 - nz * t];
        const D: V3 = [x0 - nx * t, y0 - 0.4, z0 - nz * t];
        const up = (p: V3): V3 => [p[0], y0 + base, p[2]];
        surf.quadFacing(A, B, up(B), up(A), bc, nx, 0, nz); // outer face
        surf.quadFacing(D, Ci, up(Ci), up(D), shade(bc, 0.92), -nx, 0, -nz); // inner face
        surf.quadFacing(up(A), up(D), up(Ci), up(B), shade(bc, 1.05), 0, 1, 0); // coping
        surf.quadFacing(A, D, up(D), up(A), bc, -dx, 0, -dz);
        surf.quadFacing(Ci, B, up(B), up(Ci), bc, dx, 0, dz);
      } else {
        metal.tube([x0, y0 + 0.06, z0], [x1, y0 + 0.06, z1], postR * 0.6, postC, 4);
      }
      ctx.col.wall(x0, z0, x1, z1, y0 - 0.5, y0 + o.h, 0.1, { groups: MESH_GROUPS, dead: true, restitution: o.bounce ?? 0.25 });
    }
  }
}

/** Tall floodlight mast with a rack of lamps looking along (ax, az) in the local frame. */
export function mast(ctx: Ctx, x: number, z: number, y0: number, h: number, lamps: number, ax: number, az: number, color: V3 = C.galv): void {
  const m = ctx.d.metal;
  const big = h > 14;
  const r0 = big ? 0.26 : 0.09;
  const r1 = big ? 0.14 : 0.06;
  const mid = y0 + h * 0.5;
  m.tube([x, y0 - 0.5, z], [x, mid, z], r0, color, 8);
  m.tube([x, mid, z], [x, y0 + h, z], (r0 + r1) / 2, color, 8, true);
  ctx.col.cyl(x, z, y0 - 0.5, y0 + Math.min(h, 6), r0 + 0.02);
  const al = Math.hypot(ax, az) || 1;
  const fx = ax / al;
  const fz = az / al;
  const sx = -fz;
  const sz = fx;
  const perRow = big ? Math.ceil(lamps / 2) : lamps;
  const rows = Math.ceil(lamps / perRow);
  const lw = big ? 0.62 : 0.4;
  const lh = big ? 0.5 : 0.3;
  const gap = lw + 0.14;
  const rackW = perRow * gap;
  for (let row = 0; row < rows; row++) {
    const y = y0 + h - 0.2 - row * (lh + 0.25);
    m.tube([x - sx * rackW * 0.5, y, z - sz * rackW * 0.5], [x + sx * rackW * 0.5, y, z + sz * rackW * 0.5], 0.04, color, 5);
    for (let i = 0; i < perRow && row * perRow + i < lamps; i++) {
      const off = (i - (perRow - 1) / 2) * gap;
      const cx = x + sx * off + fx * 0.12;
      const cz = z + sz * off + fz * 0.12;
      const rot = Math.atan2(fz, fx);
      // housing (dark) and the glowing face, tilted down by building the face a little lower in front
      m.box(cx, y - lh * 0.5, cz, 0.09, lh / 2, lw / 2, C.darkSteel, rot);
      const f0: V3 = [cx + fx * 0.1 - sx * lw * 0.46, y - lh * 0.94, cz + fz * 0.1 - sz * lw * 0.46];
      const f1: V3 = [cx + fx * 0.1 + sx * lw * 0.46, y - lh * 0.94, cz + fz * 0.1 + sz * lw * 0.46];
      const f2: V3 = [cx + fx * 0.095 + sx * lw * 0.46, y - lh * 0.06, cz + fz * 0.095 + sz * lw * 0.46];
      const f3: V3 = [cx + fx * 0.095 - sx * lw * 0.46, y - lh * 0.06, cz + fz * 0.095 - sz * lw * 0.46];
      ctx.lamp.quad(f1, f0, f3, f2, C.white);
      ctx.lamp.quad(f0, f1, f2, f3, C.white);
    }
  }
  const hp = ctx.world(x + fx * 0.3, y0 + h - 0.4, z + fz * 0.3);
  ctx.halos.push(hp[0], hp[1], hp[2]);
}

/** Ordinary lamp post with one arm (the tall grey kind seen by the grounds). */
export function lampPost(ctx: Ctx, x: number, z: number, y0: number, ax: number, az: number, h = 7): void {
  const m = ctx.d.metal;
  m.tube([x, y0 - 0.4, z], [x, y0 + h, z], 0.07, C.galv, 6);
  const al = Math.hypot(ax, az) || 1;
  const fx = ax / al;
  const fz = az / al;
  m.tube([x, y0 + h, z], [x + fx * 1.1, y0 + h + 0.25, z + fz * 1.1], 0.04, C.galv, 5);
  m.box(x + fx * 1.25, y0 + h + 0.24, z + fz * 1.25, 0.28, 0.05, 0.12, C.darkSteel, Math.atan2(fz, fx));
  const sx = -fz;
  const sz = fx;
  const ly = y0 + h + 0.18;
  const q = (along: number, side: number): V3 => [x + fx * along + sx * side, ly, z + fz * along + sz * side];
  ctx.lamp.quadFacing(q(1.0, -0.1), q(1.0, 0.1), q(1.5, 0.1), q(1.5, -0.1), C.white, 0, -1, 0);
  ctx.col.cyl(x, z, y0 - 0.4, y0 + 3, 0.09);
  const lp = ctx.world(x + fx * 1.2, y0 + h - 0.3, z + fz * 1.2);
  ctx.lights.push({ pos: new THREE.Vector3(lp[0], lp[1], lp[2]), color: '#ffe2b0', power: 26, range: 18 });
}

/** Concrete bench: a slab on two legs. `rot` turns it in the local frame. */
export function bench(ctx: Ctx, x: number, z: number, y0: number, rot = 0, len = 1.7, back = false, color: V3 = C.concrete): void {
  const g = ctx.d.detail;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  g.box(x, y0 + 0.43, z, len / 2, 0.035, 0.2, color, rot);
  for (const k of [-1, 1]) g.box(x + c * k * (len / 2 - 0.2), y0 + 0.2, z + s * k * (len / 2 - 0.2), 0.05, 0.2, 0.17, shade(color, 0.85), rot);
  if (back) g.box(x - s * -0.2, y0 + 0.72, z + c * -0.2, len / 2, 0.14, 0.025, color, rot);
  ctx.col.box(x, y0 + 0.23, z, len / 2, 0.23, 0.2, rot);
}

/** Steel water cooler on a small plinth. */
export function cooler(ctx: Ctx, x: number, z: number, y0: number, rot = 0): void {
  const g = ctx.d.detail;
  g.box(x, y0 + 0.05, z, 0.42, 0.05, 0.4, C.concreteDark, rot);
  g.box(x, y0 + 0.72, z, 0.33, 0.62, 0.3, lin('#b9bec2'), rot);
  g.box(x, y0 + 1.36, z, 0.35, 0.02, 0.32, C.steel, rot);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  // taps and the drip tray on the front (+z of the cooler)
  for (const k of [-0.16, 0.16]) g.box(x + c * k - s * 0.33, y0 + 0.92, z + s * k + c * 0.33, 0.02, 0.02, 0.04, C.darkSteel, rot);
  g.box(x - s * 0.38, y0 + 0.62, z + c * 0.38, 0.28, 0.015, 0.08, C.steel, rot);
  g.box(x, y0 + 1.15, z, 0.331, 0.1, 0.301, lin('#2c6fb3'), rot, 0b111100);
  ctx.col.box(x, y0 + 0.7, z, 0.36, 0.7, 0.34, rot);
}

/** Kit bag lying on the ground. */
export function kitBag(ctx: Ctx, x: number, z: number, y0: number, rot: number, color: V3): void {
  const g = ctx.d.detail;
  g.box(x, y0 + 0.13, z, 0.34, 0.13, 0.15, color, rot);
  g.box(x, y0 + 0.265, z, 0.3, 0.012, 0.02, C.black, rot);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  g.tube([x - c * 0.12, y0 + 0.26, z - s * 0.12], [x, y0 + 0.36, z], 0.012, C.black, 4);
  g.tube([x + c * 0.12, y0 + 0.26, z + s * 0.12], [x, y0 + 0.36, z], 0.012, C.black, 4);
}

/** The little hopper on wheels that paints the lines. */
export function lineCart(ctx: Ctx, x: number, z: number, y0: number, rot: number): void {
  const g = ctx.d.detail;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const P = (lx: number, ly: number, lz: number): V3 => [x + lx * c - lz * s, y0 + ly, z + lx * s + lz * c];
  g.box(x, y0 + 0.38, z, 0.2, 0.16, 0.16, C.white, rot);
  g.box(x, y0 + 0.2, z, 0.26, 0.03, 0.18, C.darkSteel, rot);
  for (const [lx, lz] of [
    [0.2, 0.2],
    [0.2, -0.2],
    [-0.2, 0.2],
    [-0.2, -0.2],
  ]) {
    g.tube(P(lx, 0.09, lz - 0.02), P(lx, 0.09, lz + 0.02), 0.09, C.black, 8, true);
  }
  g.tube(P(-0.24, 0.3, 0.15), P(-0.62, 0.92, 0.15), 0.014, C.steel, 4);
  g.tube(P(-0.24, 0.3, -0.15), P(-0.62, 0.92, -0.15), 0.014, C.steel, 4);
  g.tube(P(-0.62, 0.92, -0.17), P(-0.62, 0.92, 0.17), 0.016, C.black, 5);
  ctx.col.box(x, y0 + 0.28, z, 0.28, 0.28, 0.2, rot);
}

/** Stepped concrete seating: `tiers` steps rising towards local +z of the block. */
export function tiers(ctx: Ctx, x: number, z: number, y0: number, len: number, n: number, rot: number, tread: V3, riser: V3, both = false): void {
  const g = ctx.d.surface;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const rise = 0.36;
  const run = 0.62;
  const sides = both ? [-1, 1] : [1];
  for (const side of sides) {
    for (let i = 0; i < n; i++) {
      // step i spans depth [i*run, n*run] measured from the front edge
      const d0 = i * run;
      const d1 = n * run;
      const cz0 = both ? side * (n * run - (d0 + d1) / 2) : (d0 + d1) / 2 - (n * run) / 2;
      const hy = ((i + 1) * rise) / 2;
      const bx = x - s * cz0;
      const bz = z + c * cz0;
      g.box(bx, y0 + hy, bz, len / 2, hy, (d1 - d0) / 2, riser, rot, 0b111100);
      g.box(bx, y0 + hy * 2 + 0.001, bz, len / 2, 0.001, (d1 - d0) / 2, tread, rot, 0b000001);
      ctx.col.box(bx, y0 + hy, bz, len / 2, hy, (d1 - d0) / 2, rot);
    }
  }
}

/**
 * Lit-grass overlay for a floodlit field: a grid that shares the terrain mesh's vertices exactly
 * (so it can never dip under the ground), with `mask` giving the opacity at each point.
 */
export function glowGrid(ctx: Ctx, minX: number, minZ: number, maxX: number, maxZ: number, mask: (x: number, z: number) => number): void {
  const game = ctx.game;
  const g = game.campus.ground;
  const stride = Math.max(1, game.quality.terrainStride);
  const cell = g.cell * stride;
  const ix0 = Math.max(0, Math.floor((minX - g.x0) / cell));
  const iz0 = Math.max(0, Math.floor((minZ - g.z0) / cell));
  const ix1 = Math.min(Math.floor((g.nx - 1) / stride), Math.ceil((maxX - g.x0) / cell));
  const iz1 = Math.min(Math.floor((g.nz - 1) / stride), Math.ceil((maxZ - g.z0) / cell));
  const geo = ctx.glow;
  const lift = 0.02;
  for (let iz = iz0; iz < iz1; iz++) {
    for (let ix = ix0; ix < ix1; ix++) {
      const x0 = g.x0 + ix * cell;
      const z0 = g.z0 + iz * cell;
      const a00 = mask(x0, z0);
      const a01 = mask(x0 + cell, z0);
      const a10 = mask(x0, z0 + cell);
      const a11 = mask(x0 + cell, z0 + cell);
      if (a00 + a01 + a10 + a11 <= 0) continue;
      const a = geo.rawVert(x0, g.at(ix * stride, iz * stride) + lift, z0, C.grassLit, a00);
      const b = geo.rawVert(x0 + cell, g.at((ix + 1) * stride, iz * stride) + lift, z0, C.grassLit, a01);
      const c = geo.rawVert(x0, g.at(ix * stride, (iz + 1) * stride) + lift, z0 + cell, C.grassLit, a10);
      const e = geo.rawVert(x0 + cell, g.at((ix + 1) * stride, (iz + 1) * stride) + lift, z0 + cell, C.grassLit, a11);
      geo.rawTri(a, c, b);
      geo.rawTri(c, e, b);
    }
  }
}
