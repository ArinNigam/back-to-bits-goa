// The walkable graph of the campus: OSM roads and paths, links across lawns and plazas, and the
// entrances of hero buildings. A* over it, then a smoothing pass that cuts corners wherever the
// straight line stays on walkable ground.
import type { Game, Nav } from '../../core/game';
import type { Area, Building, CampusJson, Road, XZ } from '../../world/campus';
import { mulberry32, pointInPolygon, ringArea } from '../../world/campus';
import { RAPIER, RAY_WORLD } from '../../physics/physics';
import { BLOCKED, Mask, OPEN, WALK } from './mask';

export const E_ROAD = 0;
export const E_LAWN = 1;
export const E_LINK = 2;
export const E_ENTRANCE = 3;

const NOT_WALKABLE = new Set(['trunk', 'trunk_link', 'motorway', 'motorway_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'construction', 'proposed', 'raceway']);
const LAWN_KINDS = new Set(['grass', 'garden', 'pitch', 'park', 'meadow', 'village_green', 'recreation_ground', 'grassland']);
const WET_KINDS = new Set(['water', 'pool', 'wastewater', 'wetland', 'basin']);

const STEP = 5; // spacing of nodes along a road, metres
const WELD = 1.0;
const LAWN_GRID = 11;
const COST: number[] = [1, 1.06, 1.12, 1];

export interface Pt {
  x: number;
  z: number;
}

export interface Entrance {
  node: number;
  hero: string;
  place: string | null;
  x: number;
  y: number;
  z: number;
}

export interface NavStats {
  nodes: number;
  mainNodes: number;
  edges: number;
  road: number;
  lawn: number;
  link: number;
  entrance: number;
  components: number;
  buildMs: number;
  removedByPhysics: number;
}

export class NavGraph implements Nav {
  readonly mask: Mask;
  // nodes
  readonly nx: number[] = [];
  readonly nz: number[] = [];
  readonly ny: number[] = [];
  /** 0 road, 1 lawn, 3 entrance */
  readonly nkind: number[] = [];
  private nway: number[] = [];
  // edges
  readonly ea: number[] = [];
  readonly eb: number[] = [];
  readonly etype: number[] = [];
  readonly ecovered: number[] = [];
  private elen: number[] = [];
  private ealive: number[] = [];
  private edgeKeys = new Set<number>();
  // adjacency (rebuilt after every structural change)
  private adjStart = new Int32Array(1);
  private adjTo = new Int32Array(0);
  private adjLen = new Float32Array(0);
  private adjCov = new Uint8Array(0);
  private adjType = new Uint8Array(0);
  /** 1 when the node belongs to the big connected network */
  main = new Uint8Array(0);
  private mainList = new Int32Array(0);
  private dirty = true;
  // spatial grid of nodes
  private gCell = 12;
  private gx0 = 0;
  private gz0 = 0;
  private gw = 1;
  private gh = 1;
  private gStart = new Int32Array(1);
  private gItems = new Int32Array(0);
  // build-time weld hash
  private weld = new Map<number, number[]>();
  // A* scratch
  private gScore = new Float32Array(0);
  private fScore = new Float32Array(0);
  private parent = new Int32Array(0);
  private seen = new Uint32Array(0);
  private closed = new Uint32Array(0);
  private gen = 1;
  private heap = new Int32Array(1024);
  private heapKey = new Float32Array(1024);
  private heapN = 0;
  private pathBuf: number[] = [];
  // buildings (for the "am I inside a footprint" test)
  private bld: { b: Building; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  readonly entrances: Entrance[] = [];
  /** covered ways get cheaper in the rain, so people keep under the roofs */
  rain = 0;
  stats: NavStats = { nodes: 0, mainNodes: 0, edges: 0, road: 0, lawn: 0, link: 0, entrance: 0, components: 0, buildMs: 0, removedByPhysics: 0 };
  private rand = mulberry32(90210);
  private hfHandle = -1;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  private validateQueue: number[] = [];

  constructor(private game: Game) {
    const t0 = performance.now();
    const j = game.campus.json;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of j.play) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    this.mask = new Mask(minX - 4, minZ - 4, maxX + 4, maxZ + 4);
    this.gx0 = minX - 4;
    this.gz0 = minZ - 4;
    this.gw = Math.ceil((maxX - minX + 8) / this.gCell) + 1;
    this.gh = Math.ceil((maxZ - minZ + 8) / this.gCell) + 1;
    this.buildMask(j);
    const roads = j.roads.filter((r) => !NOT_WALKABLE.has(r.kind) && r.pts.length >= 2);
    this.buildRoads(roads);
    this.buildLawns(j.areas);
    this.crossLinks();
    this.rebuild();
    this.bridgeComponents();
    this.rebuild();
    this.stats.buildMs = +(performance.now() - t0).toFixed(1);
  }

  // ------------------------------------------------------------------ construction

  private buildMask(j: CampusJson): void {
    const m = this.mask;
    const all = (1 << OPEN) | (1 << WALK) | (1 << BLOCKED);
    m.fill([j.play, ...j.playHoles], OPEN, all);
    // keep a margin from the invisible campus wall
    m.stampRing(j.play, 1.3, BLOCKED);
    for (const h of j.playHoles) m.stampRing(h, 1.3, BLOCKED);

    for (const a of j.areas) {
      if (LAWN_KINDS.has(a.kind) && (a.inside || a.kind !== 'grassland')) m.fill([a.outer, ...a.holes], WALK, 1 << OPEN);
    }
    // mapped trees and garden walls stop the straight lines across lawns, not the roads painted next
    for (const t of j.trees) m.stamp(t.x, t.z, t.x, t.z, 0.75, OPEN, 1 << WALK);
    for (const b of j.barriers) m.stampRing(b.pts, 0.7, OPEN, 1 << WALK, false);
    for (const r of j.roads) {
      if (NOT_WALKABLE.has(r.kind)) continue;
      const half = Math.max(1.0, r.width / 2);
      for (let i = 1; i < r.pts.length; i++) m.stamp(r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1], half, WALK, (1 << OPEN) | (1 << WALK));
    }
    for (const a of j.areas) {
      if (WET_KINDS.has(a.kind)) {
        m.fill([a.outer, ...a.holes], BLOCKED);
        m.stampRing(a.outer, 0.6, BLOCKED);
      }
    }
    for (const b of j.buildings) {
      if (b.outer.length < 3) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [x, z] of b.outer) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      if (maxX < m.x0 || minX > m.x0 + m.w * m.cell || maxZ < m.z0 || minZ > m.z0 + m.h * m.cell) continue;
      m.fill([b.outer, ...b.holes], BLOCKED);
      m.stampRing(b.outer, 0.6, BLOCKED);
      for (const h of b.holes) m.stampRing(h, 0.6, BLOCKED);
      this.bld.push({ b, minX, maxX, minZ, maxZ });
    }
  }

  private weldKey(x: number, z: number): number {
    return (Math.floor(x / 2) + 4096) * 8192 + (Math.floor(z / 2) + 4096);
  }

  private findNear(x: number, z: number, r: number): number {
    let best = -1;
    let bd = r * r;
    const cx = Math.floor(x / 2);
    const cz = Math.floor(z / 2);
    const span = Math.ceil(r / 2);
    for (let i = cx - span; i <= cx + span; i++) {
      for (let k = cz - span; k <= cz + span; k++) {
        const list = this.weld.get((i + 4096) * 8192 + (k + 4096));
        if (!list) continue;
        for (const n of list) {
          const d = (this.nx[n] - x) ** 2 + (this.nz[n] - z) ** 2;
          if (d <= bd) {
            bd = d;
            best = n;
          }
        }
      }
    }
    return best;
  }

  private addNode(x: number, z: number, kind: number, way: number, y?: number): number {
    const id = this.nx.length;
    this.nx.push(x);
    this.nz.push(z);
    this.ny.push(y ?? this.game.campus.heightAt(x, z));
    this.nkind.push(kind);
    this.nway.push(way);
    const key = this.weldKey(x, z);
    const list = this.weld.get(key);
    if (list) list.push(id);
    else this.weld.set(key, [id]);
    this.dirty = true;
    return id;
  }

  private addEdge(a: number, b: number, type: number, covered = false): boolean {
    if (a === b || a < 0 || b < 0) return false;
    const key = a < b ? a * 65536 + b : b * 65536 + a;
    if (this.edgeKeys.has(key)) return false;
    this.edgeKeys.add(key);
    this.ea.push(a);
    this.eb.push(b);
    this.etype.push(type);
    this.ecovered.push(covered ? 1 : 0);
    this.elen.push(Math.hypot(this.nx[a] - this.nx[b], this.nz[a] - this.nz[b]));
    this.ealive.push(1);
    this.dirty = true;
    return true;
  }

  hasLiveEdge(e: number): boolean {
    return this.ealive[e] === 1;
  }

  private hasEdge(a: number, b: number): boolean {
    return this.edgeKeys.has(a < b ? a * 65536 + b : b * 65536 + a);
  }

  private buildRoads(roads: Road[]): void {
    const m = this.mask;
    // 1. split ways where they cross without sharing an OSM node
    const cuts: number[][][] = roads.map((r) => r.pts.map(() => [] as number[]));
    const cell = 24;
    const buckets = new Map<number, number[]>();
    const segs: number[] = []; // road, index
    for (let ri = 0; ri < roads.length; ri++) {
      const p = roads[ri].pts;
      for (let i = 0; i + 1 < p.length; i++) {
        if (m.at(p[i][0], p[i][1]) === BLOCKED && m.at(p[i + 1][0], p[i + 1][1]) === BLOCKED && Math.hypot(p[i][0] - p[i + 1][0], p[i][1] - p[i + 1][1]) < 30) continue;
        const s = segs.length / 2;
        segs.push(ri, i);
        const i0 = Math.floor(Math.min(p[i][0], p[i + 1][0]) / cell);
        const i1 = Math.floor(Math.max(p[i][0], p[i + 1][0]) / cell);
        const k0 = Math.floor(Math.min(p[i][1], p[i + 1][1]) / cell);
        const k1 = Math.floor(Math.max(p[i][1], p[i + 1][1]) / cell);
        for (let a = i0; a <= i1; a++) {
          for (let b = k0; b <= k1; b++) {
            const key = (a + 512) * 1024 + (b + 512);
            const l = buckets.get(key);
            if (l) l.push(s);
            else buckets.set(key, [s]);
          }
        }
      }
    }
    const done = new Set<number>();
    for (const list of buckets.values()) {
      for (let a = 0; a < list.length; a++) {
        for (let b = a + 1; b < list.length; b++) {
          const s1 = list[a];
          const s2 = list[b];
          const r1 = segs[s1 * 2];
          const r2 = segs[s2 * 2];
          if (r1 === r2) continue;
          const pair = s1 < s2 ? s1 * 100000 + s2 : s2 * 100000 + s1;
          if (done.has(pair)) continue;
          done.add(pair);
          const A = roads[r1];
          const B = roads[r2];
          if (A.bridge !== B.bridge || (A.layer ?? '0') !== (B.layer ?? '0')) continue;
          const i1 = segs[s1 * 2 + 1];
          const i2 = segs[s2 * 2 + 1];
          const p = A.pts[i1];
          const q = A.pts[i1 + 1];
          const u = B.pts[i2];
          const v = B.pts[i2 + 1];
          const d1x = q[0] - p[0];
          const d1z = q[1] - p[1];
          const d2x = v[0] - u[0];
          const d2z = v[1] - u[1];
          const den = d1x * d2z - d1z * d2x;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((u[0] - p[0]) * d2z - (u[1] - p[1]) * d2x) / den;
          const s = ((u[0] - p[0]) * d1z - (u[1] - p[1]) * d1x) / den;
          if (t <= 0.001 || t >= 0.999 || s <= 0.001 || s >= 0.999) continue;
          cuts[r1][i1].push(t);
          cuts[r2][i2].push(s);
        }
      }
    }
    // 2. densify, weld and connect
    for (let ri = 0; ri < roads.length; ri++) {
      const r = roads[ri];
      const pts: XZ[] = [];
      for (let i = 0; i < r.pts.length; i++) {
        pts.push(r.pts[i]);
        const c = cuts[ri][i];
        if (c && c.length && i + 1 < r.pts.length) {
          c.sort((a, b) => a - b);
          for (const t of c) pts.push([r.pts[i][0] + (r.pts[i + 1][0] - r.pts[i][0]) * t, r.pts[i][1] + (r.pts[i + 1][1] - r.pts[i][1]) * t]);
        }
      }
      let prev = -1;
      let px = 0;
      let pz = 0;
      const visit = (x: number, z: number): void => {
        if (m.at(x, z) === BLOCKED) {
          prev = -1;
          return;
        }
        let id = this.findNear(x, z, WELD);
        if (id < 0) id = this.addNode(x, z, 0, ri);
        if (prev >= 0 && id !== prev && m.los(px, pz, this.nx[id], this.nz[id], Infinity)) this.addEdge(prev, id, E_ROAD, r.covered);
        prev = id;
        px = this.nx[id];
        pz = this.nz[id];
      };
      visit(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        const ax = pts[i - 1][0];
        const az = pts[i - 1][1];
        const bx = pts[i][0];
        const bz = pts[i][1];
        const len = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.ceil(len / STEP));
        for (let k = 1; k <= n; k++) visit(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
      }
    }
  }

  /** Grass, gardens and pitches are walkable: a few points inside and along the edge, joined up and tied to the paths around. */
  private buildLawns(areas: Area[]): void {
    const m = this.mask;
    const roadCount = this.nx.length;
    for (let ai = 0; ai < areas.length; ai++) {
      const a = areas[ai];
      if (!LAWN_KINDS.has(a.kind) || !a.inside || a.outer.length < 3) continue;
      if (m.at(a.cx, a.cz) === BLOCKED && a.area < 60) continue;
      const mine: number[] = [];
      const add = (x: number, z: number): void => {
        if (m.at(x, z) !== WALK) return;
        let id = this.findNear(x, z, 3.2);
        if (id < 0) id = this.addNode(x, z, 1, -1 - ai);
        if (!mine.includes(id)) mine.push(id);
      };
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [x, z] of a.outer) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      // perimeter, a metre inside the edge
      const sign = ringArea(a.outer) > 0 ? 1 : -1;
      const n = a.outer.length;
      for (let i = 0, k = n - 1; i < n; k = i++) {
        const ax = a.outer[k][0];
        const az = a.outer[k][1];
        const dx = a.outer[i][0] - ax;
        const dz = a.outer[i][1] - az;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) continue;
        const inx = (-dz / len) * sign;
        const inz = (dx / len) * sign;
        const cnt = Math.max(1, Math.round(len / 10));
        for (let s = 0; s < cnt; s++) {
          const t = (s + 0.5) / cnt;
          const x = ax + dx * t + inx * 1.2;
          const z = az + dz * t + inz * 1.2;
          if (pointInPolygon(x, z, a.outer, a.holes)) add(x, z);
        }
      }
      // interior grid
      const gx = Math.max(1, Math.round((maxX - minX) / LAWN_GRID));
      const gz = Math.max(1, Math.round((maxZ - minZ) / LAWN_GRID));
      if (maxX - minX > 9 && maxZ - minZ > 9) {
        for (let i = 0; i < gx; i++) {
          for (let k = 0; k < gz; k++) {
            const x = minX + ((i + 0.5) * (maxX - minX)) / gx;
            const z = minZ + ((k + 0.5) * (maxZ - minZ)) / gz;
            if (pointInPolygon(x, z, a.outer, a.holes)) add(x, z);
          }
        }
      }
      // join lawn points to each other
      for (let i = 0; i < mine.length; i++) {
        for (let k = i + 1; k < mine.length; k++) {
          const p = mine[i];
          const q = mine[k];
          const d = Math.hypot(this.nx[p] - this.nx[q], this.nz[p] - this.nz[q]);
          if (d > 17 || d < 0.5) continue;
          if (m.los(this.nx[p], this.nz[p], this.nx[q], this.nz[q], 0)) this.addEdge(p, q, E_LAWN);
        }
      }
      // and to the roads and paths around
      for (const p of mine) {
        if (this.nkind[p] !== 1) continue;
        const near = this.collectNear(this.nx[p], this.nz[p], 13, roadCount);
        let made = 0;
        for (const q of near) {
          if (made >= 3) break;
          if (m.los(this.nx[p], this.nz[p], this.nx[q], this.nz[q], 7) && this.addEdge(p, q, E_LINK)) made++;
        }
      }
    }
  }

  /** build-time: nodes with id < limit within r, nearest first */
  private collectNear(x: number, z: number, r: number, limit: number): number[] {
    const out: number[] = [];
    const cx = Math.floor(x / 2);
    const cz = Math.floor(z / 2);
    const span = Math.ceil(r / 2);
    for (let i = cx - span; i <= cx + span; i++) {
      for (let k = cz - span; k <= cz + span; k++) {
        const list = this.weld.get((i + 4096) * 8192 + (k + 4096));
        if (!list) continue;
        for (const n of list) if (n < limit && (this.nx[n] - x) ** 2 + (this.nz[n] - z) ** 2 <= r * r) out.push(n);
      }
    }
    out.sort((p, q) => (this.nx[p] - x) ** 2 + (this.nz[p] - z) ** 2 - ((this.nx[q] - x) ** 2 + (this.nz[q] - z) ** 2));
    return out;
  }

  /** Ways that run side by side or stop a couple of metres short of each other get a short link. */
  private crossLinks(): void {
    const m = this.mask;
    const n = this.nx.length;
    const deg = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (this.nkind[i] !== 0) continue;
      const near = this.collectNear(this.nx[i], this.nz[i], 7.5, n);
      for (const q of near) {
        if (deg[i] >= 2) break;
        if (q <= i || this.nkind[q] !== 0 || this.nway[q] === this.nway[i] || deg[q] >= 2) continue;
        if (this.hasEdge(i, q)) continue;
        if (m.los(this.nx[i], this.nz[i], this.nx[q], this.nz[q], 5) && this.addEdge(i, q, E_LINK)) {
          deg[i]++;
          deg[q]++;
        }
      }
    }
  }

  /** Pieces of path cut off from the rest (a way that ran through a building, say) are tied back in where the ground between is open. */
  private bridgeComponents(): void {
    const m = this.mask;
    for (let pass = 0; pass < 8; pass++) {
      const comp = this.components();
      const size = new Map<number, number>();
      for (let i = 0; i < comp.length; i++) size.set(comp[i], (size.get(comp[i]) ?? 0) + 1);
      let mainId = -1;
      let big = 0;
      for (const [id, s] of size) {
        if (s > big) {
          big = s;
          mainId = id;
        }
      }
      // best link per stray component
      const best = new Map<number, { a: number; b: number; d: number }>();
      for (let i = 0; i < comp.length; i++) {
        const c = comp[i];
        if (c === mainId || (size.get(c) ?? 0) < 2) continue;
        const near = this.collectNear(this.nx[i], this.nz[i], 22, comp.length);
        for (const q of near) {
          if (comp[q] === c) continue;
          const d = Math.hypot(this.nx[i] - this.nx[q], this.nz[i] - this.nz[q]);
          const cur = best.get(c);
          if (cur && cur.d <= d) break;
          if (m.los(this.nx[i], this.nz[i], this.nx[q], this.nz[q], Infinity)) {
            best.set(c, { a: i, b: q, d });
            break;
          }
        }
      }
      if (!best.size) break;
      let added = 0;
      for (const l of best.values()) if (this.addEdge(l.a, l.b, E_LINK)) added++;
      if (!added) break;
      this.rebuild();
    }
  }

  private components(): Int32Array {
    this.rebuild();
    const n = this.nx.length;
    const comp = new Int32Array(n).fill(-1);
    const stack: number[] = [];
    let c = 0;
    for (let s = 0; s < n; s++) {
      if (comp[s] >= 0) continue;
      comp[s] = c;
      stack.push(s);
      while (stack.length) {
        const u = stack.pop()!;
        for (let e = this.adjStart[u]; e < this.adjStart[u + 1]; e++) {
          const v = this.adjTo[e];
          if (comp[v] < 0) {
            comp[v] = c;
            stack.push(v);
          }
        }
      }
      c++;
    }
    this.stats.components = c;
    return comp;
  }

  /** Recompute adjacency, the main component and the spatial grid. Cheap (a few thousand nodes). */
  rebuild(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const n = this.nx.length;
    const m = this.ea.length;
    const start = new Int32Array(n + 1);
    let alive = 0;
    for (let e = 0; e < m; e++) {
      if (!this.ealive[e]) continue;
      start[this.ea[e] + 1]++;
      start[this.eb[e] + 1]++;
      alive++;
    }
    for (let i = 0; i < n; i++) start[i + 1] += start[i];
    const fill = start.slice(0, n);
    const to = new Int32Array(alive * 2);
    const len = new Float32Array(alive * 2);
    const cov = new Uint8Array(alive * 2);
    const typ = new Uint8Array(alive * 2);
    const st = this.stats;
    st.road = st.lawn = st.link = st.entrance = 0;
    for (let e = 0; e < m; e++) {
      if (!this.ealive[e]) continue;
      const a = this.ea[e];
      const b = this.eb[e];
      const t = this.etype[e];
      if (t === E_ROAD) st.road++;
      else if (t === E_LAWN) st.lawn++;
      else if (t === E_LINK) st.link++;
      else st.entrance++;
      let k = fill[a]++;
      to[k] = b;
      len[k] = this.elen[e] * COST[t];
      cov[k] = this.ecovered[e];
      typ[k] = t;
      k = fill[b]++;
      to[k] = a;
      len[k] = this.elen[e] * COST[t];
      cov[k] = this.ecovered[e];
      typ[k] = t;
    }
    this.adjStart = start;
    this.adjTo = to;
    this.adjLen = len;
    this.adjCov = cov;
    this.adjType = typ;
    st.nodes = n;
    st.edges = alive;

    // main component
    const comp = new Int32Array(n).fill(-1);
    const stack: number[] = [];
    let best = -1;
    let bestSize = 0;
    let c = 0;
    for (let s = 0; s < n; s++) {
      if (comp[s] >= 0) continue;
      let size = 0;
      comp[s] = c;
      stack.push(s);
      while (stack.length) {
        const u = stack.pop()!;
        size++;
        for (let e = start[u]; e < start[u + 1]; e++) {
          const v = to[e];
          if (comp[v] < 0) {
            comp[v] = c;
            stack.push(v);
          }
        }
      }
      if (size > bestSize) {
        bestSize = size;
        best = c;
      }
      c++;
    }
    st.components = c;
    this.main = new Uint8Array(n);
    const list: number[] = [];
    for (let i = 0; i < n; i++) {
      if (comp[i] === best) {
        this.main[i] = 1;
        list.push(i);
      }
    }
    this.mainList = Int32Array.from(list);
    st.mainNodes = list.length;

    // grid of main nodes
    const cells = this.gw * this.gh;
    const gs = new Int32Array(cells + 1);
    for (const i of list) gs[this.cellOf(this.nx[i], this.nz[i]) + 1]++;
    for (let i = 0; i < cells; i++) gs[i + 1] += gs[i];
    const gf = gs.slice(0, cells);
    const items = new Int32Array(list.length);
    for (const i of list) items[gf[this.cellOf(this.nx[i], this.nz[i])]++] = i;
    this.gStart = gs;
    this.gItems = items;

    if (this.gScore.length < n) {
      this.gScore = new Float32Array(n + 64);
      this.fScore = new Float32Array(n + 64);
      this.parent = new Int32Array(n + 64);
      this.seen = new Uint32Array(n + 64);
      this.closed = new Uint32Array(n + 64);
    }
  }

  private cellOf(x: number, z: number): number {
    let i = Math.floor((x - this.gx0) / this.gCell);
    let k = Math.floor((z - this.gz0) / this.gCell);
    if (i < 0) i = 0;
    else if (i >= this.gw) i = this.gw - 1;
    if (k < 0) k = 0;
    else if (k >= this.gh) k = this.gh - 1;
    return k * this.gw + i;
  }

  // ------------------------------------------------------------------ hero entrances and physics check

  /** Add the spot outside a door and tie it to the network (line of sight checked against real colliders). */
  addEntrance(x: number, y: number, z: number, hero: string, place: string | null): number {
    this.rebuild();
    for (const e of this.entrances) if (Math.hypot(e.x - x, e.z - z) < 0.6) return e.node;
    const cands = this.nodesWithin(x, z, 0, 34, []);
    cands.sort((p, q) => (this.nx[p] - x) ** 2 + (this.nz[p] - z) ** 2 - ((this.nx[q] - x) ** 2 + (this.nz[q] - z) ** 2));
    const id = this.addNode(x, z, 3, -9999, y);
    let made = 0;
    let fallback = -1;
    for (const q of cands) {
      if (this.nkind[q] === 3) continue;
      if (fallback < 0) fallback = q;
      if (made >= 2) break;
      if (!this.physicsClear(x, y, z, this.nx[q], this.ny[q], this.nz[q])) continue;
      if (this.addEdge(id, q, E_ENTRANCE)) made++;
    }
    if (!made && fallback >= 0) this.addEdge(id, fallback, E_ENTRANCE);
    this.entrances.push({ node: id, hero, place, x, y, z });
    this.rebuild();
    return id;
  }

  private findHeightfield(): void {
    if (this.hfHandle >= 0) return;
    this.game.physics.world.forEachCollider((c) => {
      if (c.shapeType() === RAPIER.ShapeType.HeightField) this.hfHandle = c.handle;
    });
  }

  private rayPredicate = (c: RAPIER.Collider): boolean => c.handle !== this.hfHandle;

  /** True when nothing solid (other than the terrain itself) stands between two points at knee and chest height. */
  physicsClear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    this.findHeightfield();
    const world = this.game.physics.world;
    const dx = bx - ax;
    const dz = bz - az;
    for (const h of [0.45, 1.1]) {
      const dy = by - ay;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.05) return true;
      const r = this.ray;
      r.origin.x = ax;
      r.origin.y = ay + h;
      r.origin.z = az;
      r.dir.x = dx / len;
      r.dir.y = dy / len;
      r.dir.z = dz / len;
      const hit = world.castRay(r, len, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, RAY_WORLD, undefined, undefined, this.rayPredicate);
      if (hit) return false;
    }
    return true;
  }

  /** Queue every off-road link (lawns, shortcuts) within r of a point for a check against the physics world. */
  queueValidation(x = 0, z = 0, r = Infinity): void {
    for (let e = 0; e < this.ea.length; e++) {
      if (!this.ealive[e] || this.etype[e] === E_ROAD) continue;
      if (r !== Infinity && Math.hypot(this.nx[this.ea[e]] - x, this.nz[this.ea[e]] - z) > r) continue;
      this.validateQueue.push(e);
    }
  }

  /** Check up to `budget` queued links. Returns how many are still waiting. */
  validateSome(budget: number): number {
    let removed = 0;
    while (budget-- > 0 && this.validateQueue.length) {
      const e = this.validateQueue.pop()!;
      if (!this.ealive[e]) continue;
      const a = this.ea[e];
      const b = this.eb[e];
      if (this.etype[e] === E_ENTRANCE) continue;
      if (!this.physicsClear(this.nx[a], this.ny[a], this.nz[a], this.nx[b], this.ny[b], this.nz[b])) {
        this.ealive[e] = 0;
        this.edgeKeys.delete(a < b ? a * 65536 + b : b * 65536 + a);
        removed++;
      }
    }
    if (removed) {
      this.stats.removedByPhysics += removed;
      this.dirty = true;
    }
    if (!this.validateQueue.length && this.dirty) this.rebuild();
    return this.validateQueue.length;
  }

  // ------------------------------------------------------------------ queries

  /** Main-network nodes with rmin <= distance <= rmax. Appends to `out`. */
  nodesWithin(x: number, z: number, rmin: number, rmax: number, out: number[]): number[] {
    const i0 = Math.max(0, Math.floor((x - rmax - this.gx0) / this.gCell));
    const i1 = Math.min(this.gw - 1, Math.floor((x + rmax - this.gx0) / this.gCell));
    const k0 = Math.max(0, Math.floor((z - rmax - this.gz0) / this.gCell));
    const k1 = Math.min(this.gh - 1, Math.floor((z + rmax - this.gz0) / this.gCell));
    const r0 = rmin * rmin;
    const r1 = rmax * rmax;
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        const c = k * this.gw + i;
        for (let s = this.gStart[c]; s < this.gStart[c + 1]; s++) {
          const n = this.gItems[s];
          const d = (this.nx[n] - x) ** 2 + (this.nz[n] - z) ** 2;
          if (d >= r0 && d <= r1) out.push(n);
        }
      }
    }
    return out;
  }

  private scratch: number[] = [];

  /** The network node to start from: the nearest one that can be reached in a straight line without crossing a wall. */
  snap(x: number, z: number): number {
    if (this.dirty) this.rebuild();
    const inside = this.buildingAt(x, z);
    if (inside) {
      // inside a building: leave by its own door if it has one
      let best = -1;
      let bd = Infinity;
      for (const e of this.entrances) {
        if (!this.main[e.node]) continue;
        const d = (e.x - x) ** 2 + (e.z - z) ** 2;
        if (d < bd && d < 90 * 90 && this.entranceBelongs(e, inside)) {
          bd = d;
          best = e.node;
        }
      }
      if (best >= 0) return best;
    }
    let best = -1;
    let score = Infinity;
    for (let r = 14; r <= 3000; r *= 2.2) {
      const list = this.scratch;
      list.length = 0;
      this.nodesWithin(x, z, 0, r, list);
      for (const n of list) {
        const d = Math.hypot(this.nx[n] - x, this.nz[n] - z);
        if (d >= score) continue;
        const s = d + (this.mask.los(x, z, this.nx[n], this.nz[n], Infinity) ? 0 : 60);
        if (s < score) {
          score = s;
          best = n;
        }
      }
      if (best >= 0 && score < r) break;
    }
    return best;
  }

  private entranceBelongs(e: Entrance, b: Building): boolean {
    // the door of a building sits on or near its outline
    let minD = Infinity;
    const ring = b.outer;
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
      const ax = ring[k][0];
      const az = ring[k][1];
      const dx = ring[i][0] - ax;
      const dz = ring[i][1] - az;
      const l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((e.x - ax) * dx + (e.z - az) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(ax + t * dx - e.x, az + t * dz - e.z);
      if (d < minD) minD = d;
    }
    return minD < 8 || pointInPolygon(e.x, e.z, b.outer);
  }

  /** The building footprint (walls included, courtyards excluded) that contains the point, or null. */
  buildingAt(x: number, z: number): Building | null {
    for (const e of this.bld) {
      if (x < e.minX || x > e.maxX || z < e.minZ || z > e.maxZ) continue;
      if (pointInPolygon(x, z, e.b.outer, e.b.holes)) return e.b;
    }
    return null;
  }

  /** 0 unknown ground, 1 road / path / lawn, 2 wall or out of bounds */
  ground(x: number, z: number): number {
    return this.mask.at(x, z);
  }

  /** No wall between the two points (the ground in between may be anything). */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    return this.mask.los(ax, az, bx, bz, Infinity);
  }

  nearest(x: number, z: number): Pt | null {
    if (this.dirty) this.rebuild();
    let r = 20;
    const list = this.scratch;
    for (; r < 2000; r *= 2.5) {
      list.length = 0;
      this.nodesWithin(x, z, 0, r, list);
      if (list.length) break;
    }
    if (!list.length) return null;
    let bx = 0;
    let bz = 0;
    let bd = Infinity;
    for (const n of list) {
      const ax = this.nx[n];
      const az = this.nz[n];
      const d0 = (ax - x) ** 2 + (az - z) ** 2;
      if (d0 < bd) {
        bd = d0;
        bx = ax;
        bz = az;
      }
      for (let e = this.adjStart[n]; e < this.adjStart[n + 1]; e++) {
        const q = this.adjTo[e];
        if (q < n) continue;
        const dx = this.nx[q] - ax;
        const dz = this.nz[q] - az;
        const l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        let t = ((x - ax) * dx + (z - az) * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax + t * dx;
        const pz = az + t * dz;
        const d = (px - x) ** 2 + (pz - z) ** 2;
        if (d < bd) {
          bd = d;
          bx = px;
          bz = pz;
        }
      }
    }
    return { x: bx, z: bz };
  }

  randomPoint(rand: () => number = this.rand): Pt {
    if (this.dirty) this.rebuild();
    const list = this.mainList;
    if (!list.length) return { x: 0, z: 0 };
    const n = list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
    return { x: this.nx[n], z: this.nz[n] };
  }

  /** A random network node between rmin and rmax from a point, or -1. */
  randomNodeNear(x: number, z: number, rmin: number, rmax: number, rand: () => number): number {
    const list = this.scratch;
    list.length = 0;
    this.nodesWithin(x, z, rmin, rmax, list);
    if (!list.length) return -1;
    return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  }

  nodeCount(): number {
    return this.nx.length;
  }

  /** The door node of a place, when a hero model declares one. */
  entranceOf(placeId: string): Entrance | null {
    for (const e of this.entrances) if (e.place === placeId) return e;
    return null;
  }

  // ------------------------------------------------------------------ A*

  private push(node: number, key: number): void {
    if (this.heapN >= this.heap.length) {
      const h = new Int32Array(this.heap.length * 2);
      h.set(this.heap);
      this.heap = h;
      const k = new Float32Array(this.heapKey.length * 2);
      k.set(this.heapKey);
      this.heapKey = k;
    }
    let i = this.heapN++;
    const heap = this.heap;
    const keys = this.heapKey;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      heap[i] = heap[p];
      keys[i] = keys[p];
      i = p;
    }
    heap[i] = node;
    keys[i] = key;
  }

  private pop(): number {
    const heap = this.heap;
    const keys = this.heapKey;
    const top = heap[0];
    const n = --this.heapN;
    if (n > 0) {
      const node = heap[n];
      const key = keys[n];
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        heap[i] = heap[c];
        keys[i] = keys[c];
        i = c;
      }
      heap[i] = node;
      keys[i] = key;
    }
    return top;
  }

  /** Node ids from a to b (inclusive) in `this.pathBuf`, or false. */
  private search(a: number, b: number): boolean {
    const gen = ++this.gen;
    const g = this.gScore;
    const seen = this.seen;
    const closed = this.closed;
    const parent = this.parent;
    const nx = this.nx;
    const nz = this.nz;
    const tx = nx[b];
    const tz = nz[b];
    const wet = this.rain > 0.3;
    const hk = wet ? 0.7 : 1;
    this.heapN = 0;
    g[a] = 0;
    seen[a] = gen;
    parent[a] = -1;
    this.push(a, Math.hypot(nx[a] - tx, nz[a] - tz) * hk);
    while (this.heapN > 0) {
      const u = this.pop();
      if (closed[u] === gen) continue;
      closed[u] = gen;
      if (u === b) {
        const out = this.pathBuf;
        out.length = 0;
        for (let n = b; n >= 0; n = parent[n]) out.push(n);
        out.reverse();
        return true;
      }
      const gu = g[u];
      for (let e = this.adjStart[u]; e < this.adjStart[u + 1]; e++) {
        const v = this.adjTo[e];
        if (closed[v] === gen) continue;
        const c = gu + (wet && this.adjCov[e] ? this.adjLen[e] * 0.7 : this.adjLen[e]);
        if (seen[v] !== gen || c < g[v]) {
          seen[v] = gen;
          g[v] = c;
          parent[v] = u;
          this.push(v, c + Math.hypot(nx[v] - tx, nz[v] - tz) * hk);
        }
      }
    }
    return false;
  }

  route(ax: number, az: number, bx: number, bz: number): Pt[] | null {
    if (this.dirty) this.rebuild();
    const a = this.snap(ax, az);
    const b = this.snap(bx, bz);
    if (a < 0 || b < 0) return null;
    if (!this.search(a, b)) return null;
    const p = this.pathBuf;
    const m = this.mask;
    const nx = this.nx;
    const nz = this.nz;
    const out: Pt[] = [];
    // does the walk start and end exactly where asked, or at the network?
    const startOk = m.at(ax, az) !== BLOCKED && m.los(ax, az, nx[a], nz[a], Infinity);
    const endOk = m.at(bx, bz) !== BLOCKED && m.los(nx[b], nz[b], bx, bz, Infinity);
    let cx = startOk ? ax : nx[a];
    let cz = startOk ? az : nz[a];
    out.push({ x: cx, z: cz });
    let i = startOk ? -1 : 0; // index in p of the current anchor (-1 = the start point itself)
    const last = p.length - 1;
    while (i < last) {
      // extend the straight line as far as it stays on walkable ground
      let j = i + 1;
      const maxJ = Math.min(last, i + 14);
      let k = j + 1;
      while (k <= maxJ) {
        if (this.nkind[p[k - 1]] === 3 || !m.los(cx, cz, nx[p[k]], nz[p[k]], 0)) break;
        j = k;
        k++;
      }
      cx = nx[p[j]];
      cz = nz[p[j]];
      out.push({ x: cx, z: cz });
      i = j;
    }
    if (endOk && (Math.abs(bx - cx) > 0.05 || Math.abs(bz - cz) > 0.05)) {
      // drop the last node if the target is in plain sight from the one before
      if (out.length >= 2 && this.nkind[b] !== 3) {
        const q = out[out.length - 2];
        if (m.los(q.x, q.z, bx, bz, 0)) out.pop();
      }
      out.push({ x: bx, z: bz });
    }
    return out;
  }

  /** Length of a polyline returned by route(). */
  static length(path: Pt[]): number {
    let d = 0;
    for (let i = 1; i < path.length; i++) d += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    return d;
  }

  // ------------------------------------------------------------------ self test

  /**
   * Route between random pairs of points inside the campus and check every result: found, fast,
   * inside the play polygon and never inside a building footprint.
   */
  selfTest(pairs = 200, seed = 7): Record<string, unknown> {
    const j = this.game.campus.json;
    const rand = mulberry32(seed);
    const m = this.mask;
    const replaced = this.game.heroes?.replacedIds?.() ?? new Set<string>();
    const pick = (): Pt => {
      for (;;) {
        const x = m.x0 + rand() * m.w * m.cell;
        const z = m.z0 + rand() * m.h * m.cell;
        if (m.at(x, z) !== BLOCKED && pointInPolygon(x, z, j.play, j.playHoles)) return { x, z };
      }
    };
    let found = 0;
    let maxMs = 0;
    let total = 0;
    let inBuilding = 0;
    let outside = 0;
    let longest = 0;
    let points = 0;
    const failures: string[] = [];
    for (let i = 0; i < pairs; i++) {
      const a = pick();
      const b = pick();
      const t0 = performance.now();
      const r = this.route(a.x, a.z, b.x, b.z);
      const ms = performance.now() - t0;
      total += ms;
      if (ms > maxMs) maxMs = ms;
      if (!r || r.length < 1) {
        failures.push(`${a.x.toFixed(0)},${a.z.toFixed(0)} -> ${b.x.toFixed(0)},${b.z.toFixed(0)}`);
        continue;
      }
      found++;
      points += r.length;
      const len = NavGraph.length(r);
      if (len > longest) longest = len;
      let bad = false;
      for (let k = 1; k < r.length && !bad; k++) {
        const dx = r[k].x - r[k - 1].x;
        const dz = r[k].z - r[k - 1].z;
        const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.4));
        for (let s = 0; s <= n; s++) {
          const x = r[k - 1].x + (dx * s) / n;
          const z = r[k - 1].z + (dz * s) / n;
          const hit = this.buildingAt(x, z);
          if (hit && !replaced.has(hit.id)) {
            inBuilding++;
            failures.push(`through ${hit.name ?? hit.id} at ${x.toFixed(1)},${z.toFixed(1)}`);
            bad = true;
            break;
          }
          if (!pointInPolygon(x, z, j.play, j.playHoles)) {
            outside++;
            bad = true;
            break;
          }
        }
      }
    }
    return {
      pairs,
      found,
      inBuilding,
      outside,
      maxMs: +maxMs.toFixed(3),
      avgMs: +(total / pairs).toFixed(3),
      longestM: Math.round(longest),
      avgPoints: +(points / Math.max(1, found)).toFixed(1),
      failures: failures.slice(0, 8),
      stats: this.stats,
    };
  }
}
