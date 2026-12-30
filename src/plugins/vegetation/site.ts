// Knows what already stands where: exact clearances to roads, paths, buildings, courts and water, plus
// two rasters (blocked ground inside the detailed terrain, natural tree cover for the wider area).
import type { Game } from '../../core/game';
import { pointInPolygon, ringBounds, type Area, type XZ } from '../../world/campus';

const HARD = new Set(['pitch', 'parking', 'plaza', 'water', 'pool', 'solar', 'wastewater', 'construction']);
/** share of ground covered by trees outside the campus, by land use */
const COVER: Record<string, number> = {
  wood: 1, wetland: 0.35, grassland: 0.16, scrub: 0.5, residential: 0.4, industrial: 0.12, commercial: 0.15, religious: 0.4,
  construction: 0.03, farmland: 0.06, military: 0.4, sports_centre: 0.1, parking: 0.05, garden: 0, grass: 0.1, pitch: 0, water: 0, pool: 0, solar: 0, wastewater: 0,
};
const CELL = 16;
const enum K {
  Road,
  Foot,
  Wall,
  Court,
}

export class Site {
  /** ax, az, bx, bz, half width, kind */
  private seg: number[] = [];
  private grid = new Map<number, number[]>();
  /** 1 texel per metre over the detailed terrain: 255 = footprint, court, water */
  solid!: Uint8Array;
  readonly w: number;
  readonly h: number;
  readonly x0: number;
  readonly z0: number;
  /** tree cover raster of the wider area, 1 texel = COVER_CELL metres */
  cover!: Uint8Array;
  readonly coverHalf = 4200;
  readonly coverCell = 6;
  readonly coverN = 1400;
  private keep: { x: number; z: number; r: number }[] = [];

  constructor(private game: Game) {
    const g = game.campus.ground;
    this.x0 = g.x0;
    this.z0 = g.z0;
    this.w = Math.round(g.width);
    this.h = Math.round(g.depth);
  }

  *build(): Generator<void> {
    const j = this.game.campus.json;
    const ground = this.game.campus.ground;
    const near = (x: number, z: number) => x > ground.x0 - 60 && x < ground.x1 + 60 && z > ground.z0 - 60 && z < ground.z1 + 60;
    for (const r of j.roads) {
      const k = r.foot || ['footway', 'path', 'steps', 'pedestrian', 'track'].includes(r.kind) ? K.Foot : K.Road;
      for (let i = 1; i < r.pts.length; i++) if (near(r.pts[i][0], r.pts[i][1]) || near(r.pts[i - 1][0], r.pts[i - 1][1])) this.addSeg(r.pts[i - 1], r.pts[i], r.width / 2, k);
    }
    const ring = (o: XZ[], k: K) => {
      for (let i = 0; i < o.length; i++) this.addSeg(o[i], o[(i + 1) % o.length], 0, k);
    };
    for (const b of j.buildings) if (near(b.cx, b.cz)) for (const o of [b.outer, ...b.holes]) ring(o, K.Wall);
    for (const a of j.areas) if (a.kind === 'water' ? a.outer.some(([x, z]) => near(x, z)) : HARD.has(a.kind) && near(a.cx, a.cz) && a.area < 60000) ring(a.outer, K.Court);
    for (const b of j.barriers) for (let i = 1; i < b.pts.length; i++) this.addSeg(b.pts[i - 1], b.pts[i], 0.2, K.Court);
    ring(j.campus, K.Court);
    yield;

    const cv = document.createElement('canvas');
    cv.width = this.w;
    cv.height = this.h;
    const ctx = cv.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.fillStyle = '#fff';
    const fill = (c: CanvasRenderingContext2D, rings: XZ[][], ox: number, oz: number, s: number, stroke = 0) => {
      c.beginPath();
      for (const o of rings) {
        o.forEach(([x, z], i) => (i ? c.lineTo((x - ox) * s, (z - oz) * s) : c.moveTo((x - ox) * s, (z - oz) * s)));
        c.closePath();
      }
      c.fill('evenodd');
      if (stroke) {
        c.lineWidth = stroke * s;
        c.stroke();
      }
    };
    for (const b of j.buildings) if (near(b.cx, b.cz)) fill(ctx, [b.outer, ...b.holes], this.x0, this.z0, 1);
    for (const a of j.areas) if (HARD.has(a.kind)) fill(ctx, [a.outer, ...a.holes], this.x0, this.z0, 1);
    const px = ctx.getImageData(0, 0, this.w, this.h).data;
    this.solid = new Uint8Array(this.w * this.h);
    for (let i = 0; i < this.solid.length; i++) this.solid[i] = px[i * 4];
    yield;

    // natural cover of the surroundings
    const n = this.coverN;
    const H = this.coverHalf;
    const s = 1 / this.coverCell;
    const c2 = document.createElement('canvas');
    c2.width = c2.height = n;
    const cx = c2.getContext('2d', { willReadFrequently: true })!;
    const grey = (v: number) => `rgb(${Math.round(v * 255)},0,0)`;
    cx.fillStyle = grey(0.62);
    cx.fillRect(0, 0, n, n);
    // forest belt just outside the wall; the highway side in the south stays open
    cx.strokeStyle = grey(0.96);
    cx.lineWidth = 420 * s;
    cx.lineJoin = 'round';
    cx.beginPath();
    j.campus.forEach(([x, z], i) => (i ? cx.lineTo((x + H) * s, (z + H) * s) : cx.moveTo((x + H) * s, (z + H) * s)));
    cx.closePath();
    cx.stroke();
    cx.fillStyle = grey(0.3);
    cx.fillRect(0, (470 + H) * s, n, n);
    const order = (a: Area) => (a.kind === 'grassland' ? 0 : a.kind === 'wood' ? 2 : 1);
    for (const a of [...j.areas].sort((p, q) => order(p) - order(q) || q.area - p.area)) {
      if (!(a.kind in COVER)) continue;
      cx.fillStyle = grey(COVER[a.kind]);
      fill(cx, [a.outer, ...a.holes], -H, -H, s);
    }
    cx.fillStyle = cx.strokeStyle = '#000';
    for (const b of j.buildings) if (!b.inside) fill(cx, [b.outer], -H, -H, s, 9);
    for (const r of j.roads) {
      cx.lineWidth = (r.width + 9) * s;
      cx.beginPath();
      r.pts.forEach(([x, z], i) => (i ? cx.lineTo((x + H) * s, (z + H) * s) : cx.moveTo((x + H) * s, (z + H) * s)));
      cx.stroke();
    }
    // the campus itself is planted from the map, not by density
    fill(cx, [j.campus], -H, -H, s, 5);
    fill(cx, [j.play], -H, -H, s, 5);
    const p2 = cx.getImageData(0, 0, n, n).data;
    this.cover = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) this.cover[i] = p2[i * 4];

    for (const t of ['entrance', 'spawn', 'door', 'seat', 'npc']) for (const m of this.game.heroes.markers(t, true)) this.keepClear(m.position.x, m.position.z, t === 'entrance' ? 4.5 : 1.6);
    for (const g of j.gates) this.keepClear(g.x, g.z, 6);
  }

  keepClear(x: number, z: number, r: number): void {
    this.keep.push({ x, z, r });
  }

  private addSeg(a: XZ, b: XZ, half: number, kind: K): void {
    const id = this.seg.length;
    this.seg.push(a[0], a[1], b[0], b[1], half, kind);
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.5)));
    let last = NaN;
    for (let i = 0; i <= steps; i++) {
      const k = this.key(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps);
      if (k === last) continue;
      last = k;
      const l = this.grid.get(k);
      if (!l) this.grid.set(k, [id]);
      else if (l[l.length - 1] !== id) l.push(id);
    }
  }

  private key(x: number, z: number): number {
    return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  }

  /** Free distance (metres, capped at about 12) from a point to the nearest edge of each kind of thing. */
  readonly near = { road: 0, foot: 0, wall: 0, court: 0 };
  measure(x: number, z: number): { road: number; foot: number; wall: number; court: number } {
    const best = [12, 12, 12, 12];
    const base = this.key(x, z);
    for (let i = -1; i <= 1; i++) {
      for (let k = -1; k <= 1; k++) {
        const l = this.grid.get(base + i * 8192 + k);
        if (!l) continue;
        for (const id of l) {
          const s = this.seg;
          const ax = s[id];
          const az = s[id + 1];
          const dx = s[id + 2] - ax;
          const dz = s[id + 3] - az;
          const q = dx * dx + dz * dz;
          let t = q > 0 ? ((x - ax) * dx + (z - az) * dz) / q : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(x - ax - t * dx, z - az - t * dz) - s[id + 4];
          const kind = s[id + 5];
          if (d < best[kind]) best[kind] = d;
        }
      }
    }
    const o = this.near;
    o.road = best[K.Road];
    o.foot = best[K.Foot];
    o.wall = best[K.Wall];
    o.court = best[K.Court];
    return o;
  }

  blocked(x: number, z: number): boolean {
    const px = Math.floor(x - this.x0);
    const pz = Math.floor(z - this.z0);
    if (px < 0 || pz < 0 || px >= this.w || pz >= this.h) return false;
    return this.solid[pz * this.w + px] > 60;
  }

  /** Room for a trunk of this radius? */
  free(x: number, z: number, r: number, wall = 2): boolean {
    if (this.blocked(x, z)) return false;
    const m = this.measure(x, z);
    if (m.road < r + 0.7 || m.foot < r + 0.45 || m.wall < r + wall || m.court < r + 1) return false;
    for (const k of this.keep) if ((k.x - x) ** 2 + (k.z - z) ** 2 < (k.r + r) ** 2) return false;
    return true;
  }

  coverAt(x: number, z: number): number {
    const i = Math.floor((x + this.coverHalf) / this.coverCell);
    const k = Math.floor((z + this.coverHalf) / this.coverCell);
    if (i < 0 || k < 0 || i >= this.coverN || k >= this.coverN) return 0.5;
    return this.cover[k * this.coverN + i] / 255;
  }
}

export function inArea(a: Area, x: number, z: number): boolean {
  return pointInPolygon(x, z, a.outer, a.holes);
}
export { ringBounds };
