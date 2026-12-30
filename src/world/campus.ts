// Campus data: types, loader and the height grid. Produced by tools/build_campus.py.
// World frame: +x east, +z south (north is -z), +y up in metres above sea level.

import { Vector3 } from 'three';
import { bytes, json as fetchJson } from '../core/net';

export type XZ = [number, number];

export interface Building {
  id: string;
  name: string | null;
  kind: string; // hostel | mess | lecture | library | dome | sports | guest | academic | food | generic | outside | ...
  inside: boolean;
  osmLevels: number | null;
  osmHeight: number | null;
  btype: string | null;
  amenity: string | null;
  outer: XZ[];
  holes: XZ[][];
  cx: number;
  cz: number;
  area: number;
  base: number | null;
  // optional overrides (tools/overrides.json "patch")
  levels?: number;
  height?: number;
  roof?: string;
  wall?: string;
  style?: string;
  hero?: string;
  label?: string;
}

export interface Road {
  id: string;
  kind: string;
  name: string | null;
  ref: string | null;
  width: number;
  oneway: boolean;
  surface: string | null;
  access: string | null;
  covered: boolean;
  bridge: boolean;
  layer: string | null;
  foot: boolean;
  inside: boolean;
  nodes: number[];
  pts: XZ[];
}

export interface Area {
  id: string;
  kind: string; // pitch | garden | grass | wood | grassland | scrub | water | residential | industrial | parking | ...
  name: string | null;
  sport: string | null;
  surface: string | null;
  inside: boolean;
  outer: XZ[];
  holes: XZ[][];
  cx: number;
  cz: number;
  area: number;
  base?: number;
}

export interface Poi {
  id: string;
  name: string | null;
  kind: string;
  sport: string | null;
  x: number;
  z: number;
  inside: boolean;
}

export interface GridMeta {
  file: string;
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  min: number;
  scale: number;
  /** 1 when the file holds the error of the left + up - upleft predictor instead of heights (production builds) */
  pred?: number;
}

export interface CampusJson {
  meta: { lat0: number; lon0: number; osmBase: string; attribution: string; generated: string };
  campus: XZ[];
  play: XZ[];
  playHoles: XZ[][];
  buildings: Building[];
  roads: Road[];
  areas: Area[];
  pois: Poi[];
  trees: { x: number; z: number; inside: boolean }[];
  gates: { id: string; x: number; z: number; kind: string; access: string | null }[];
  barriers: { id: string; kind: string; height: string | null; pts: XZ[]; inside: boolean }[];
  terrain: GridMeta;
  far: GridMeta;
  extra: Record<string, unknown>;
}

/** Regular height grid. Triangulation matches Rapier's heightfield (diagonal from (ix, iz+1) to (ix+1, iz)). */
export class HeightGrid {
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly nx: number;
  readonly nz: number;
  readonly h: Float32Array;
  readonly minH: number;
  readonly maxH: number;

  constructor(meta: GridMeta, raw: Uint16Array) {
    this.x0 = meta.x0;
    this.z0 = meta.z0;
    this.cell = meta.cell;
    this.nx = meta.nx;
    this.nz = meta.nz;
    this.h = new Float32Array(raw.length);
    let mn = Infinity;
    let mx = -Infinity;
    for (let i = 0; i < raw.length; i++) {
      const v = meta.min + raw[i] * meta.scale;
      this.h[i] = v;
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    this.minH = mn;
    this.maxH = mx;
  }

  get width(): number {
    return (this.nx - 1) * this.cell;
  }
  get depth(): number {
    return (this.nz - 1) * this.cell;
  }
  get x1(): number {
    return this.x0 + this.width;
  }
  get z1(): number {
    return this.z0 + this.depth;
  }

  contains(x: number, z: number): boolean {
    return x >= this.x0 && x <= this.x1 && z >= this.z0 && z <= this.z1;
  }

  at(ix: number, iz: number): number {
    return this.h[iz * this.nx + ix];
  }

  heightAt(x: number, z: number): number {
    let fx = (x - this.x0) / this.cell;
    let fz = (z - this.z0) / this.cell;
    if (fx < 0) fx = 0;
    else if (fx > this.nx - 1.0001) fx = this.nx - 1.0001;
    if (fz < 0) fz = 0;
    else if (fz > this.nz - 1.0001) fz = this.nz - 1.0001;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const ax = fx - ix;
    const az = fz - iz;
    const i = iz * this.nx + ix;
    const h00 = this.h[i];
    const h01 = this.h[i + 1]; // x+1
    const h10 = this.h[i + this.nx]; // z+1
    const h11 = this.h[i + this.nx + 1];
    if (ax + az <= 1) return h00 + ax * (h01 - h00) + az * (h10 - h00);
    return h11 + (1 - ax) * (h10 - h11) + (1 - az) * (h01 - h11);
  }

  normalAt(x: number, z: number, out: Vector3): Vector3 {
    const e = this.cell * 0.5;
    const hx0 = this.heightAt(x - e, z);
    const hx1 = this.heightAt(x + e, z);
    const hz0 = this.heightAt(x, z - e);
    const hz1 = this.heightAt(x, z + e);
    return out.set(hx0 - hx1, 2 * e, hz0 - hz1).normalize();
  }
}

export interface Campus {
  json: CampusJson;
  ground: HeightGrid;
  far: HeightGrid;
  /** terrain height with a safe fallback outside the near grid */
  heightAt(x: number, z: number): number;
  buildingsById: Map<string, Building>;
}

async function fetchBin(url: string, meta: GridMeta): Promise<Uint16Array> {
  const a = new Uint16Array(await bytes(url));
  if (meta.pred) {
    // undo the predictor the build applied (see packAssets in vite.config.ts): smooth ground packs to a third
    const nx = meta.nx;
    for (let i = 0; i < a.length; i++) {
      const x = i % nx;
      const left = x ? a[i - 1] : 0;
      const up = i >= nx ? a[i - nx] : 0;
      const upLeft = x && i >= nx ? a[i - nx - 1] : 0;
      a[i] = (a[i] + left + up - upLeft) & 0xffff;
    }
  }
  return a;
}

export async function loadCampus(base = 'data/'): Promise<Campus> {
  const json = await fetchJson<CampusJson>(base + 'campus.json');
  const [g, f] = await Promise.all([fetchBin(base + json.terrain.file, json.terrain), fetchBin(base + json.far.file, json.far)]);
  const ground = new HeightGrid(json.terrain, g);
  const far = new HeightGrid(json.far, f);
  const buildingsById = new Map<string, Building>();
  for (const b of json.buildings) buildingsById.set(b.id, b);
  return {
    json,
    ground,
    far,
    heightAt(x: number, z: number) {
      return ground.contains(x, z) ? ground.heightAt(x, z) : far.heightAt(x, z);
    },
    buildingsById,
  };
}

// ---------------------------------------------------------------- polygon helpers (shared by many systems)

export function pointInRing(x: number, z: number, ring: XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(x: number, z: number, outer: XZ[], holes: XZ[][] = []): boolean {
  if (!pointInRing(x, z, outer)) return false;
  for (const h of holes) if (pointInRing(x, z, h)) return false;
  return true;
}

/** Distance from a point to a ring's edges, plus the closest point. */
export function distanceToRing(x: number, z: number, ring: XZ[], out?: { x: number; z: number; i: number }): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0];
    const az = ring[j][1];
    const bx = ring[i][0];
    const bz = ring[i][1];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + t * dx;
    const pz = az + t * dz;
    const d = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d < best) {
      best = d;
      if (out) {
        out.x = px;
        out.z = pz;
        out.i = j;
      }
    }
  }
  return Math.sqrt(best);
}

export function ringArea(ring: XZ[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a / 2;
}

export function ringBounds(ring: XZ[]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

/** Deterministic PRNG so the campus looks the same on every load. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
