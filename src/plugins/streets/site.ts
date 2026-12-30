// What already stands where: distances to road edges, footpaths, covered walkways, walls, courts and the
// campus edge, plus everything this plugin has put down so far. Every prop position goes through `free`.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { pointInPolygon, ringBounds, type Building, type Road, type XZ } from '../../world/campus';
import { RAPIER, RAY_WORLD } from '../../physics/physics';

export const VEHICLE = new Set(['trunk', 'trunk_link', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);
const CELL = 16;
const FAR = 14;

const enum K {
  Road,
  Foot,
  Covered,
  Wall,
  Court,
  Edge,
}

export interface Near {
  road: number;
  foot: number;
  covered: number;
  wall: number;
  court: number;
  edge: number;
}

export interface Need {
  road?: number;
  foot?: number;
  wall?: number;
  covered?: number;
  court?: number;
  prop?: number;
  /** clearance to anything solid that other systems built (default 0.8) */
  solid?: number;
}

export class Site {
  private seg: number[] = [];
  private segRoad: (string | null)[] = [];
  private grid = new Map<number, number[]>();
  private boxes: { b: Building; x0: number; x1: number; z0: number; z1: number }[] = [];
  private courts: { ring: XZ[]; x0: number; x1: number; z0: number; z1: number }[] = [];
  private placed = new Map<number, { x: number; z: number; r: number }[]>();
  private doors: { x: number; z: number; r: number }[] = [];
  readonly near: Near = { road: 0, foot: 0, covered: 0, wall: 0, court: 0, edge: 0 };
  private shape = new RAPIER.Cylinder(0.55, 1);
  private hf = -1;

  constructor(readonly game: Game) {
    const j = game.campus.json;
    for (const r of j.roads) {
      const k = r.covered ? K.Covered : VEHICLE.has(r.kind) ? K.Road : K.Foot;
      // the D Spine is not tagged as covered in the map data but it is a roofed walkway
      const kind = r.name === 'D Spine' ? K.Covered : k;
      for (let i = 1; i < r.pts.length; i++) this.addSeg(r.pts[i - 1], r.pts[i], kind === K.Covered ? 1.6 : r.width / 2, kind, r.id);
    }
    const ring = (o: XZ[], k: K) => o.forEach((p, i) => this.addSeg(p, o[(i + 1) % o.length], 0, k, null));
    for (const b of j.buildings) {
      if (!b.inside) continue;
      ring(b.outer, K.Wall);
      const q = ringBounds(b.outer);
      this.boxes.push({ b, x0: q.minX, x1: q.maxX, z0: q.minZ, z1: q.maxZ });
    }
    for (const a of j.areas) {
      if (!['pitch', 'pool', 'solar'].includes(a.kind) || a.area > 40000) continue;
      ring(a.outer, K.Court);
      const q = ringBounds(a.outer);
      this.courts.push({ ring: a.outer, x0: q.minX, x1: q.maxX, z0: q.minZ, z1: q.maxZ });
    }
    ring(j.play, K.Edge);
    for (const h of j.playHoles) ring(h, K.Edge);
    for (const b of j.barriers) for (let i = 1; i < b.pts.length; i++) this.addSeg(b.pts[i - 1], b.pts[i], 0.2, K.Wall, null);
    for (const t of ['entrance', 'spawn', 'door']) for (const m of game.heroes.markers(t, true)) this.doors.push({ x: m.position.x, z: m.position.z, r: t === 'entrance' ? 3 : 1.6 });
    for (const g of j.gates) this.doors.push({ x: g.x, z: g.z, r: 5 });
    // lettering that asks for a clear view (clear = metres in front of it kept free): no lamp post, bench or bin
    // may stand between the readers and the name walls at the gate
    for (const m of game.heroes.markers('sign', true)) {
      const depth = Number(m.extras.clear ?? 0);
      if (!(depth > 0)) continue;
      const w = Number(m.extras.w ?? 2);
      const nx = Math.sin(m.heading);
      const nz = Math.cos(m.heading);
      const r = depth / 2 + 0.2;
      for (let t = -w / 2; t <= w / 2 + 0.01; t += Math.min(1.5, r)) {
        this.doors.push({ x: m.position.x + nz * t + nx * (r - 0.2), z: m.position.z - nx * t + nz * (r - 0.2), r });
      }
    }
    game.physics.world.forEachCollider((c) => {
      if (c.shapeType() === RAPIER.ShapeType.HeightField) this.hf = c.handle;
    });
  }

  private key(x: number, z: number): number {
    return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  }

  private addSeg(a: XZ, b: XZ, half: number, kind: K, road: string | null): void {
    const id = this.seg.length;
    this.seg.push(a[0], a[1], b[0], b[1], half, kind);
    this.segRoad.push(road);
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.5)));
    for (let i = 0; i <= n; i++) {
      const k = this.key(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
      const l = this.grid.get(k);
      if (!l) this.grid.set(k, [id]);
      else if (l[l.length - 1] !== id) l.push(id);
    }
  }

  /** Free distance to the nearest edge of each kind of thing, capped at about 14 m. `skipRoad` ignores one road. */
  measure(x: number, z: number, skipRoad: string | null = null): Near {
    const o = this.near;
    o.road = o.foot = o.covered = o.wall = o.court = o.edge = FAR;
    const base = this.key(x, z);
    const s = this.seg;
    for (let i = -1; i <= 1; i++) {
      for (let k = -1; k <= 1; k++) {
        const l = this.grid.get(base + i * 8192 + k);
        if (!l) continue;
        for (const id of l) {
          if (skipRoad && this.segRoad[id / 6] === skipRoad) continue;
          const ax = s[id];
          const az = s[id + 1];
          const dx = s[id + 2] - ax;
          const dz = s[id + 3] - az;
          const q = dx * dx + dz * dz;
          let t = q > 0 ? ((x - ax) * dx + (z - az) * dz) / q : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(x - ax - t * dx, z - az - t * dz) - s[id + 4];
          switch (s[id + 5] as K) {
            case K.Road:
              if (d < o.road) o.road = d;
              break;
            case K.Foot:
              if (d < o.foot) o.foot = d;
              break;
            case K.Covered:
              if (d < o.covered) o.covered = d;
              break;
            case K.Wall:
              if (d < o.wall) o.wall = d;
              break;
            case K.Court:
              if (d < o.court) o.court = d;
              break;
            default:
              if (d < o.edge) o.edge = d;
          }
        }
      }
    }
    return o;
  }

  building(x: number, z: number): Building | null {
    for (const q of this.boxes) {
      if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue;
      if (pointInPolygon(x, z, q.b.outer)) return q.b;
    }
    return null;
  }

  private inCourt(x: number, z: number): boolean {
    for (const q of this.courts) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && pointInPolygon(x, z, q.ring)) return true;
    return false;
  }

  /** Room for something of radius r? Checks the map, earlier props and whatever is already solid there. */
  free(x: number, z: number, r: number, need: Need = {}): boolean {
    if (!this.game.boundary.contains(x, z)) return false;
    const m = this.measure(x, z);
    if (m.edge < r + 1.4) return false;
    if (m.road < r + (need.road ?? 0.25)) return false;
    if (m.foot < r + (need.foot ?? 0.15)) return false;
    if (m.covered < r + (need.covered ?? 1.2)) return false;
    if (m.wall < r + (need.wall ?? 0.9)) return false;
    if (m.court < r + (need.court ?? 1)) return false;
    if (this.building(x, z) || this.inCourt(x, z)) return false;
    for (const d of this.doors) if ((d.x - x) ** 2 + (d.z - z) ** 2 < (d.r + r) ** 2) return false;
    if (this.crowded(x, z, r + (need.prop ?? 1.5))) return false;
    return !this.solidAt(x, z, r + (need.solid ?? 0.8));
  }

  private crowded(x: number, z: number, r: number): boolean {
    const base = this.key(x, z);
    for (let i = -1; i <= 1; i++) {
      for (let k = -1; k <= 1; k++) {
        const l = this.placed.get(base + i * 8192 + k);
        if (l) for (const p of l) if ((p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + r) ** 2) return true;
      }
    }
    return false;
  }

  /** Anything solid other than the ground between knee and head height within r? */
  solidAt(x: number, z: number, r: number): boolean {
    this.shape.radius = r;
    const y = this.game.campus.heightAt(x, z);
    const hit = this.game.physics.world.intersectionWithShape(
      { x, y: y + 1.05, z },
      { x: 0, y: 0, z: 0, w: 1 },
      this.shape,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
      RAY_WORLD,
      undefined,
      undefined,
      (c) => c.handle !== this.hf,
    );
    return hit !== null;
  }

  add(x: number, z: number, r: number): void {
    const k = this.key(x, z);
    const l = this.placed.get(k);
    if (l) l.push({ x, z, r });
    else this.placed.set(k, [{ x, z, r }]);
  }

  /** free + add in one go */
  take(x: number, z: number, r: number, need?: Need): boolean {
    if (!this.free(x, z, r, need)) return false;
    this.add(x, z, r);
    return true;
  }

  h(x: number, z: number): number {
    return this.game.campus.heightAt(x, z);
  }
}

/** A road as a measured line: position and direction at any distance along it. */
export class Line {
  readonly len: number;
  private acc: number[] = [0];
  readonly half: number;
  constructor(
    readonly road: Road,
    readonly pts: XZ[] = road.pts,
  ) {
    for (let i = 1; i < pts.length; i++) this.acc.push(this.acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = this.acc[this.acc.length - 1];
    this.half = road.width / 2;
  }
  /** x, z = point; dx, dz = unit direction; the left normal is (dz, -dx), the right one (-dz, dx) */
  at(s: number, out: { x: number; z: number; dx: number; dz: number }): void {
    const p = this.pts;
    let i = 1;
    while (i < p.length - 1 && this.acc[i] < s) i++;
    const l = this.acc[i] - this.acc[i - 1] || 1;
    const t = (s - this.acc[i - 1]) / l;
    out.dx = (p[i][0] - p[i - 1][0]) / l;
    out.dz = (p[i][1] - p[i - 1][1]) / l;
    out.x = p[i - 1][0] + out.dx * l * t;
    out.z = p[i - 1][1] + out.dz * l * t;
  }
  /** distance along the line of the point closest to (x, z) */
  project(x: number, z: number): { s: number; d: number } {
    let best = { s: 0, d: Infinity };
    for (let i = 1; i < this.pts.length; i++) {
      const [ax, az] = this.pts[i - 1];
      const dx = this.pts[i][0] - ax;
      const dz = this.pts[i][1] - az;
      const q = dx * dx + dz * dz || 1;
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / q, 0, 1);
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best.d) best = { s: this.acc[i - 1] + Math.sqrt(q) * t, d };
    }
    return best;
  }
  /** distances along the line where it bends */
  get corners(): number[] {
    return this.acc;
  }
}
