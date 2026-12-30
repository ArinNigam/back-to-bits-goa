// Growable geometry with a movable local frame. Local axes: t = along the walkway, y = up (metres above
// sea level), v = to the right of the direction of travel. (t, y, v) is right-handed, like (x, y, z).
import * as THREE from 'three';
import { REPEAT, type Layer } from './material';

export type P3 = [number, number, number]; // t, y, v
export type Fx = [number, number, number]; // warm night light, cool night light, bounced daylight (0..1)

export interface Paint {
  layer: Layer;
  /** sRGB hex, e.g. 0xb5654a */
  color: number;
  fx?: Fx;
}

export const paint = (layer: Layer, color: number, fx?: Fx): Paint => ({ layer, color, fx });

const NO_FX: Fx = [0, 0, 0];

export class Geo {
  private pos: Float32Array;
  private nor: Float32Array;
  private uv: Float32Array;
  private col: Uint8Array;
  private fx: Uint8Array;
  private idx: Uint32Array;
  nv = 0;
  ni = 0;
  // local frame: origin (ox, oz), direction (dx, dz)
  private ox = 0;
  private oz = 0;
  private dx = 1;
  private dz = 0;

  constructor(quads = 2048) {
    this.pos = new Float32Array(quads * 12);
    this.nor = new Float32Array(quads * 12);
    this.uv = new Float32Array(quads * 8);
    this.col = new Uint8Array(quads * 16);
    this.fx = new Uint8Array(quads * 16);
    this.idx = new Uint32Array(quads * 6);
  }

  get tris(): number {
    return this.ni / 3;
  }

  frame(ox: number, oz: number, dx: number, dz: number): void {
    this.ox = ox;
    this.oz = oz;
    this.dx = dx;
    this.dz = dz;
  }

  private grow(): void {
    const f = (a: Float32Array) => {
      const b = new Float32Array(a.length * 2);
      b.set(a);
      return b;
    };
    const u = (a: Uint8Array) => {
      const b = new Uint8Array(a.length * 2);
      b.set(a);
      return b;
    };
    this.pos = f(this.pos);
    this.nor = f(this.nor);
    this.uv = f(this.uv);
    this.col = u(this.col);
    this.fx = u(this.fx);
    const i = new Uint32Array(this.idx.length * 2);
    i.set(this.idx);
    this.idx = i;
  }

  private vert(p: P3, nx: number, ny: number, nz: number, u: number, v: number, m: Paint, fx: Fx): void {
    const i = this.nv++;
    const i3 = i * 3;
    this.pos[i3] = this.ox + p[0] * this.dx - p[2] * this.dz;
    this.pos[i3 + 1] = p[1];
    this.pos[i3 + 2] = this.oz + p[0] * this.dz + p[2] * this.dx;
    this.nor[i3] = nx * this.dx - nz * this.dz;
    this.nor[i3 + 1] = ny;
    this.nor[i3 + 2] = nx * this.dz + nz * this.dx;
    this.uv[i * 2] = u;
    this.uv[i * 2 + 1] = v;
    const i4 = i * 4;
    this.col[i4] = m.color >> 16;
    this.col[i4 + 1] = (m.color >> 8) & 255;
    this.col[i4 + 2] = m.color & 255;
    this.col[i4 + 3] = m.layer;
    this.fx[i4] = Math.min(255, fx[0] * 255);
    this.fx[i4 + 1] = Math.min(255, fx[1] * 255);
    this.fx[i4 + 2] = Math.min(255, fx[2] * 255);
  }

  /**
   * Quad a-b-c-d, counter-clockwise seen from its front. UVs are metres: by default projected along the
   * dominant axis of the normal; pass `uvs` to set them. `fxs` gives each corner its own lamp light.
   */
  quad(a: P3, b: P3, c: P3, d: P3, m: Paint, uvs?: [number, number][] | null, fxs?: [Fx, Fx, Fx, Fx]): void {
    if ((this.nv + 4) * 3 > this.pos.length || this.ni + 6 > this.idx.length) this.grow();
    // the diagonals give a stable normal even when one side has collapsed to a point
    const e0 = c[0] - a[0];
    const e1 = c[1] - a[1];
    const e2 = c[2] - a[2];
    const f0 = d[0] - b[0];
    const f1 = d[1] - b[1];
    const f2 = d[2] - b[2];
    let nx = e1 * f2 - e2 * f1;
    let ny = e2 * f0 - e0 * f2;
    let nz = e0 * f1 - e1 * f0;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-7) return;
    nx /= len;
    ny /= len;
    nz /= len;
    const k = 1 / REPEAT[m.layer];
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    const base = this.nv;
    const ps = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      const p = ps[i];
      let u: number;
      let v: number;
      if (uvs) {
        u = uvs[i][0];
        v = uvs[i][1];
      } else if (ay >= ax && ay >= az) {
        u = p[0];
        v = p[2];
      } else if (ax >= az) {
        u = p[2];
        v = p[1];
      } else {
        u = p[0];
        v = p[1];
      }
      this.vert(p, nx, ny, nz, u * k, v * k, m, fxs ? fxs[i] : (m.fx ?? NO_FX));
    }
    const q = this.idx;
    q[this.ni++] = base;
    q[this.ni++] = base + 1;
    q[this.ni++] = base + 2;
    q[this.ni++] = base;
    q[this.ni++] = base + 2;
    q[this.ni++] = base + 3;
  }

  tri(a: P3, b: P3, c: P3, m: Paint, fx?: Fx): void {
    const f = fx ?? m.fx ?? NO_FX;
    this.quad(a, b, c, c, m, null, [f, f, f, f]);
  }

  /** Axis-aligned box in the local frame. `skip` leaves faces out: b(ottom) t(op) l(eft, -v) r(ight, +v) s(tart) e(nd). */
  box(t0: number, t1: number, y0: number, y1: number, v0: number, v1: number, m: Paint, skip = 'b', top?: Paint): void {
    this.taper(t0, t1, v0, v1, y0, t0, t1, v0, v1, y1, m, skip, top);
  }

  /** Box whose top rectangle may differ from its bottom one: tapered piers. */
  taper(
    t0: number, t1: number, v0: number, v1: number, y0: number,
    T0: number, T1: number, V0: number, V1: number, y1: number,
    m: Paint, skip = 'b', top?: Paint, fxLow?: Fx, fxHigh?: Fx,
  ): void {
    const a: P3 = [t0, y0, v0];
    const b: P3 = [t1, y0, v0];
    const c: P3 = [t1, y0, v1];
    const d: P3 = [t0, y0, v1];
    const A: P3 = [T0, y1, V0];
    const B: P3 = [T1, y1, V0];
    const C: P3 = [T1, y1, V1];
    const D: P3 = [T0, y1, V1];
    const f: [Fx, Fx, Fx, Fx] | undefined = fxLow && fxHigh ? [fxLow, fxLow, fxHigh, fxHigh] : undefined;
    if (!skip.includes('r')) this.quad(d, c, C, D, m, null, f);
    if (!skip.includes('l')) this.quad(b, a, A, B, m, null, f);
    if (!skip.includes('e')) this.quad(c, b, B, C, m, null, f);
    if (!skip.includes('s')) this.quad(a, d, D, A, m, null, f);
    if (!skip.includes('t')) this.quad(D, C, B, A, top ?? m);
    if (!skip.includes('b')) this.quad(a, b, c, d, m);
  }

  /** Straight timber from a to b: `w` wide (horizontal), `h` deep, its top edge on the line. `caps` closes the ends. */
  beam(a: P3, b: P3, w: number, h: number, m: Paint, caps = false): void {
    const d0 = b[0] - a[0];
    const d1 = b[1] - a[1];
    const d2 = b[2] - a[2];
    const len = Math.hypot(d0, d1, d2);
    if (len < 0.01) return;
    // side = direction x up, kept horizontal; for a vertical member any horizontal axis will do
    let s0 = -d2;
    let s2 = d0;
    const sl = Math.hypot(s0, s2);
    if (sl < 1e-4) {
      s0 = 0;
      s2 = 1;
    } else {
      s0 /= sl;
      s2 /= sl;
    }
    // depth direction: perpendicular to the beam, pointing down
    const u0 = (d1 * s2) / len;
    const u1 = (d2 * s0 - d0 * s2) / len;
    const u2 = (-d1 * s0) / len;
    const hw = w / 2;
    const at = (p: P3, side: number, down: number): P3 => [p[0] + s0 * side * hw + u0 * down * h, p[1] + u1 * down * h, p[2] + s2 * side * hw + u2 * down * h];
    const a1 = at(a, -1, 0);
    const a2 = at(a, 1, 0);
    const a3 = at(a, 1, 1);
    const a4 = at(a, -1, 1);
    const b1 = at(b, -1, 0);
    const b2 = at(b, 1, 0);
    const b3 = at(b, 1, 1);
    const b4 = at(b, -1, 1);
    const uv: [number, number][] = [[0, 0], [len, 0], [len, h], [0, h]];
    this.quad(b4, a4, a1, b1, m, uv);
    this.quad(a3, b3, b2, a2, m, uv);
    this.quad(a2, b2, b1, a1, m, uv);
    this.quad(a4, b4, b3, a3, m, uv);
    if (caps) {
      this.quad(a4, a3, a2, a1, m);
      this.quad(b3, b4, b1, b2, m);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.nv * 3), 3));
    const n8 = new Int8Array(this.nv * 4);
    for (let i = 0; i < this.nv; i++) {
      n8[i * 4] = Math.round(this.nor[i * 3] * 127);
      n8[i * 4 + 1] = Math.round(this.nor[i * 3 + 1] * 127);
      n8[i * 4 + 2] = Math.round(this.nor[i * 3 + 2] * 127);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(n8, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, this.nv * 2), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col.slice(0, this.nv * 4), 4, true));
    g.setAttribute('aFx', new THREE.BufferAttribute(this.fx.slice(0, this.nv * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(this.nv < 65536 ? Uint16Array.from(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Positions and indices for a triangle-mesh collider, in world space. */
export class Soup {
  readonly v: number[] = [];
  readonly i: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[]): void {
    const k = this.v.length / 3;
    this.v.push(...a, ...b, ...c, ...d);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
}
