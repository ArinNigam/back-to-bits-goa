// A coarse raster of the campus (0.5 m cells) that says where people can be.
// OPEN = unknown ground (not a wall, but nobody is routed straight across it), WALK = road, path or
// lawn, BLOCKED = building footprint, water or outside the play polygon.
import type { XZ } from '../../world/campus';

export const OPEN = 0;
export const WALK = 1;
export const BLOCKED = 2;

const ANY = 7;

export class Mask {
  readonly cell = 0.5;
  readonly inv = 2;
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array;
  private xs: number[] = [];

  constructor(
    readonly x0: number,
    readonly z0: number,
    x1: number,
    z1: number,
  ) {
    this.w = Math.ceil((x1 - x0) * this.inv) + 1;
    this.h = Math.ceil((z1 - z0) * this.inv) + 1;
    this.data = new Uint8Array(this.w * this.h).fill(BLOCKED);
  }

  at(x: number, z: number): number {
    const i = Math.floor((x - this.x0) * this.inv);
    const j = Math.floor((z - this.z0) * this.inv);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return BLOCKED;
    return this.data[j * this.w + i];
  }

  /** Even-odd scanline fill of a polygon given as rings (outer first, then holes). `over` = bit mask of the values that may be replaced. */
  fill(rings: XZ[][], value: number, over = ANY): void {
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const r of rings) {
      for (const p of r) {
        if (p[1] < minZ) minZ = p[1];
        if (p[1] > maxZ) maxZ = p[1];
      }
    }
    const j0 = Math.max(0, Math.floor((minZ - this.z0) * this.inv));
    const j1 = Math.min(this.h - 1, Math.ceil((maxZ - this.z0) * this.inv));
    const xs = this.xs;
    const d = this.data;
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * this.cell;
      xs.length = 0;
      for (const r of rings) {
        for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
          const za = r[a][1];
          const zb = r[b][1];
          if (za > z !== zb > z) xs.push(r[a][0] + ((z - za) / (zb - za)) * (r[b][0] - r[a][0]));
        }
      }
      if (xs.length < 2) continue;
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        // cells whose centre lies between the two crossings
        let i0 = Math.ceil((xs[k] - this.x0) * this.inv - 0.5);
        let i1 = Math.floor((xs[k + 1] - this.x0) * this.inv - 0.5);
        if (i0 < 0) i0 = 0;
        if (i1 >= this.w) i1 = this.w - 1;
        const row = j * this.w;
        for (let i = i0; i <= i1; i++) if ((over >> d[row + i]) & 1) d[row + i] = value;
      }
    }
  }

  /** Paint every cell whose centre is within `r` of the segment. */
  stamp(ax: number, az: number, bx: number, bz: number, r: number, value: number, over = ANY): void {
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - this.x0) * this.inv));
    const i1 = Math.min(this.w - 1, Math.ceil((Math.max(ax, bx) + r - this.x0) * this.inv));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - this.z0) * this.inv));
    const j1 = Math.min(this.h - 1, Math.ceil((Math.max(az, bz) + r - this.z0) * this.inv));
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const r2 = r * r;
    const d = this.data;
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * this.cell;
      const row = j * this.w;
      for (let i = i0; i <= i1; i++) {
        const x = this.x0 + (i + 0.5) * this.cell;
        let t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = ax + t * dx - x;
        const ez = az + t * dz - z;
        if (ex * ex + ez * ez <= r2 && (over >> d[row + i]) & 1) d[row + i] = value;
      }
    }
  }

  stampRing(ring: XZ[], r: number, value: number, over = ANY, closed = true): void {
    const n = ring.length;
    for (let a = closed ? 0 : 1, b = closed ? n - 1 : 0; a < n; b = a++) this.stamp(ring[b][0], ring[b][1], ring[a][0], ring[a][1], r, value, over);
  }

  /**
   * Walk the grid along a segment. False as soon as a BLOCKED cell is met, or when more than
   * `maxOpen` cells of unknown ground are crossed (pass Infinity to test walls only).
   */
  los(ax: number, az: number, bx: number, bz: number, maxOpen: number): boolean {
    const gx = (ax - this.x0) * this.inv;
    const gz = (az - this.z0) * this.inv;
    const ex = (bx - this.x0) * this.inv;
    const ez = (bz - this.z0) * this.inv;
    let i = Math.floor(gx);
    let j = Math.floor(gz);
    const ie = Math.floor(ex);
    const je = Math.floor(ez);
    const dx = ex - gx;
    const dz = ez - gz;
    const sx = dx > 0 ? 1 : -1;
    const sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tmx = dx !== 0 ? (dx > 0 ? i + 1 - gx : gx - i) * tdx : Infinity;
    let tmz = dz !== 0 ? (dz > 0 ? j + 1 - gz : gz - j) * tdz : Infinity;
    let n = Math.abs(ie - i) + Math.abs(je - j);
    let open = 0;
    const w = this.w;
    const h = this.h;
    const d = this.data;
    for (;;) {
      if (i < 0 || j < 0 || i >= w || j >= h) return false;
      const v = d[j * w + i];
      if (v === BLOCKED) return false;
      if (v === OPEN && ++open > maxOpen) return false;
      if (n-- <= 0) return true;
      if (tmx < tmz) {
        tmx += tdx;
        i += sx;
      } else {
        tmz += tdz;
        j += sz;
      }
    }
  }
}
