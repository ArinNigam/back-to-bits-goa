// Small geometry accumulator for the sports grounds: everything is written in a local frame
// (x along the ground's long axis, y up, z across) and baked straight into world space, so one
// mesh per material and district is all that reaches the renderer.
import * as THREE from 'three';

export type V3 = [number, number, number];

/** sRGB hex -> linear r, g, b (vertex colours are stored linear). */
export function lin(hex: number | string): V3 {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

export function shade(c: V3, k: number): V3 {
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** A flat rectangle of ground described by its centre, long axis and half sizes. */
export interface Frame {
  cx: number;
  cz: number;
  /** unit long axis (world x, z); always points north-ish */
  ux: number;
  uz: number;
  /** unit short axis, to the right of u */
  vx: number;
  vz: number;
  /** half length along u and half width along v */
  hl: number;
  hw: number;
  /** height of the playing surface */
  y: number;
}

export function frameWorld(f: Frame, a: number, b: number): [number, number] {
  return [f.cx + f.ux * a + f.vx * b, f.cz + f.uz * a + f.vz * b];
}

export class Geo {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private alp: number[] = [];
  private uv: number[] = [];
  /** alpha written with every following vertex (only used by materials with vertex alpha) */
  alpha = 1;
  private anyAlpha = false;
  private idx: number[] = [];
  // current frame
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private ux = 1;
  private uz = 0;
  private vx = 0;
  private vz = 1;
  /** when set, y is measured from the terrain under each vertex instead of from the frame */
  drape: ((x: number, z: number) => number) | null = null;

  get triangles(): number {
    return this.idx.length / 3;
  }

  get empty(): boolean {
    return this.idx.length === 0;
  }

  /** Local +x maps to (ux, uz) in the world, local +z to its right-hand side. */
  frame(ox: number, oy: number, oz: number, ux = 1, uz = 0): this {
    this.ox = ox;
    this.oy = oy;
    this.oz = oz;
    this.ux = ux;
    this.uz = uz;
    this.vx = -uz;
    this.vz = ux;
    return this;
  }

  useFrame(f: Frame, y = f.y): this {
    return this.frame(f.cx, y, f.cz, f.ux, f.uz);
  }

  /** Local point -> world. */
  w(x: number, y: number, z: number): V3 {
    const wx = this.ox + this.ux * x + this.vx * z;
    const wz = this.oz + this.uz * x + this.vz * z;
    const wy = this.drape ? this.drape(wx, wz) + y : this.oy + y;
    return [wx, wy, wz];
  }

  private dir(x: number, y: number, z: number): V3 {
    return [this.ux * x + this.vx * z, y, this.uz * x + this.vz * z];
  }

  private vert(p: V3, n: V3, c: V3, u: number, v: number): number {
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(c[0], c[1], c[2]);
    this.alp.push(this.alpha);
    if (this.alpha !== 1) this.anyAlpha = true;
    this.uv.push(u, v);
    return i;
  }

  /** A vertex given directly in world space (for grids that must match the terrain mesh exactly). */
  rawVert(x: number, y: number, z: number, color: V3, alpha = 1): number {
    const keep = this.alpha;
    this.alpha = alpha;
    const i = this.vert([x, y, z], [0, 1, 0], color, x, z);
    this.alpha = keep;
    return i;
  }

  rawTri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** Quad from four local points (counter-clockwise seen from the front). UVs default to metres on the quad. */
  quad(a: V3, b: V3, c: V3, d: V3, color: V3, uvs?: number[]): void {
    const A = this.w(a[0], a[1], a[2]);
    const B = this.w(b[0], b[1], b[2]);
    const C = this.w(c[0], c[1], c[2]);
    const D = this.w(d[0], d[1], d[2]);
    const e1x = B[0] - A[0];
    const e1y = B[1] - A[1];
    const e1z = B[2] - A[2];
    const e2x = D[0] - A[0];
    const e2y = D[1] - A[1];
    const e2z = D[2] - A[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const n: V3 = [nx, ny, nz];
    let t = uvs;
    if (!t) {
      const w1 = Math.hypot(e1x, e1y, e1z);
      const h1 = Math.hypot(e2x, e2y, e2z);
      t = [0, 0, w1, 0, w1, h1, 0, h1];
    }
    const i0 = this.vert(A, n, color, t[0], t[1]);
    this.vert(B, n, color, t[2], t[3]);
    this.vert(C, n, color, t[4], t[5]);
    this.vert(D, n, color, t[6], t[7]);
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }

  /** Quad whose front is made to face the given local direction, whatever order the corners come in. */
  quadFacing(a: V3, b: V3, c: V3, d: V3, color: V3, nx: number, ny: number, nz: number): void {
    const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1];
    const cy = e1[2] * e2[0] - e1[0] * e2[2];
    const cz = e1[0] * e2[1] - e1[1] * e2[0];
    if (cx * nx + cy * ny + cz * nz >= 0) this.quad(a, b, c, d, color);
    else this.quad(a, d, c, b, color);
  }

  /** Horizontal rectangle facing up, UVs in world metres. `step` subdivides it (needed when draped). */
  rect(x0: number, z0: number, x1: number, z1: number, y: number, color: V3, step = 0): void {
    const nx = step > 0 ? Math.max(1, Math.ceil(Math.abs(x1 - x0) / step)) : 1;
    const nz = step > 0 ? Math.max(1, Math.ceil(Math.abs(z1 - z0) / step)) : 1;
    const up: V3 = [0, 1, 0];
    const base = this.pos.length / 3;
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const p = this.w(x0 + ((x1 - x0) * i) / nx, y, z0 + ((z1 - z0) * j) / nz);
        this.vert(p, up, color, p[0], p[2]);
      }
    }
    const flip = (x1 - x0) * (z1 - z0) < 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i;
        const b = a + 1;
        const c = a + nx + 1;
        const d = c + 1;
        if (flip) this.idx.push(a, b, c, b, d, c);
        else this.idx.push(a, c, b, b, c, d);
      }
    }
  }

  /** A painted line of the given width between two local points on the plane y. */
  line(x0: number, z0: number, x1: number, z1: number, width: number, y: number, color: V3, step = 0): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-4) return;
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    const px = -dz * (width / 2);
    const pz = dx * (width / 2);
    const n = step > 0 ? Math.max(1, Math.ceil(len / step)) : 1;
    const up: V3 = [0, 1, 0];
    const base = this.pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = (len * i) / n;
      const cx = x0 + dx * t;
      const cz = z0 + dz * t;
      const a = this.w(cx - px, y, cz - pz);
      const b = this.w(cx + px, y, cz + pz);
      this.vert(a, up, color, a[0], a[2]);
      this.vert(b, up, color, b[0], b[2]);
    }
    for (let i = 0; i < n; i++) {
      const a = base + i * 2;
      this.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  /** Painted arc (ring segment) centred on (cx, cz): angles in radians measured from local +x towards +z. */
  arc(cx: number, cz: number, r: number, a0: number, a1: number, width: number, y: number, color: V3, segs = 0): void {
    const n = segs || Math.max(6, Math.ceil((Math.abs(a1 - a0) * r) / 0.35));
    const up: V3 = [0, 1, 0];
    const base = this.pos.length / 3;
    const r0 = Math.max(0, r - width / 2);
    const r1 = r + width / 2;
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const p = this.w(cx + c * r0, y, cz + s * r0);
      const q = this.w(cx + c * r1, y, cz + s * r1);
      this.vert(p, up, color, p[0], p[2]);
      this.vert(q, up, color, q[0], q[2]);
    }
    const ccw = a1 > a0;
    for (let i = 0; i < n; i++) {
      const a = base + i * 2;
      if (ccw) this.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else this.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  /** Filled disc (or sector) facing up. */
  disc(cx: number, cz: number, r: number, y: number, color: V3, a0 = 0, a1 = Math.PI * 2, segs = 0): void {
    const n = segs || Math.max(8, Math.ceil((Math.abs(a1 - a0) * r) / 0.4));
    const up: V3 = [0, 1, 0];
    const c0 = this.w(cx, y, cz);
    const centre = this.vert(c0, up, color, c0[0], c0[2]);
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const p = this.w(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
      this.vert(p, up, color, p[0], p[2]);
    }
    for (let i = 0; i < n; i++) this.idx.push(centre, centre + i + 2, centre + i + 1);
  }

  /** Box centred on a local point, turned by `rot` radians about the up axis (in the local frame). */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, color: V3, rot = 0, faces = 0b111111): void {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const P = (x: number, y: number, z: number): V3 => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
    const dark = shade(color, 0.86);
    // +y, -y, +x, -x, +z, -z
    if (faces & 1) this.quad(P(-hx, hy, -hz), P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), color);
    if (faces & 2) this.quad(P(-hx, -hy, hz), P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), dark);
    if (faces & 4) this.quad(P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), color);
    if (faces & 8) this.quad(P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz), color);
    if (faces & 16) this.quad(P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), color);
    if (faces & 32) this.quad(P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), color);
  }

  /** Round bar between two local points. */
  tube(a: V3, b: V3, r: number, color: V3, sides = 6, caps = false): void {
    const A = this.w(a[0], a[1], a[2]);
    const B = this.w(b[0], b[1], b[2]);
    let dx = B[0] - A[0];
    let dy = B[1] - A[1];
    let dz = B[2] - A[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;
    dx /= len;
    dy /= len;
    dz /= len;
    // any vector not parallel to the axis
    let tx = 0;
    let ty = 1;
    let tz = 0;
    if (Math.abs(dy) > 0.9) {
      tx = 1;
      ty = 0;
    }
    let px = dy * tz - dz * ty;
    let py = dz * tx - dx * tz;
    let pz = dx * ty - dy * tx;
    const pl = Math.hypot(px, py, pz);
    px /= pl;
    py /= pl;
    pz /= pl;
    const qx = dy * pz - dz * py;
    const qy = dz * px - dx * pz;
    const qz = dx * py - dy * px;
    const base = this.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
      const ang = (i / sides) * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const n: V3 = [px * c + qx * s, py * c + qy * s, pz * c + qz * s];
      this.vert([A[0] + n[0] * r, A[1] + n[1] * r, A[2] + n[2] * r], n, color, (i / sides) * r * 6.28, 0);
      this.vert([B[0] + n[0] * r, B[1] + n[1] * r, B[2] + n[2] * r], n, color, (i / sides) * r * 6.28, len);
    }
    for (let i = 0; i < sides; i++) {
      const k = base + i * 2;
      this.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    if (caps) {
      for (const [P, sgn] of [
        [A, -1],
        [B, 1],
      ] as [V3, number][]) {
        const n: V3 = [dx * sgn, dy * sgn, dz * sgn];
        const c0 = this.vert(P, n, color, 0, 0);
        for (let i = 0; i <= sides; i++) {
          const ang = (i / sides) * Math.PI * 2;
          const c = Math.cos(ang);
          const s = Math.sin(ang);
          this.vert([P[0] + (px * c + qx * s) * r, P[1] + (py * c + qy * s) * r, P[2] + (pz * c + qz * s) * r], n, color, 0, 0);
        }
        for (let i = 0; i < sides; i++) {
          if (sgn > 0) this.idx.push(c0, c0 + i + 1, c0 + i + 2);
          else this.idx.push(c0, c0 + i + 2, c0 + i + 1);
        }
      }
    }
  }

  /** Vertical post standing on the local plane y0. */
  post(x: number, z: number, y0: number, y1: number, r: number, color: V3, sides = 6): void {
    this.tube([x, y0, z], [x, y1, z], r, color, sides, true);
  }

  /** Torus lying flat (a basketball rim, a rope ring). */
  ring(cx: number, cy: number, cz: number, R: number, r: number, color: V3, segs = 16, sides = 5): void {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      this.tube([cx + Math.cos(a0) * R, cy, cz + Math.sin(a0) * R], [cx + Math.cos(a1) * R, cy, cz + Math.sin(a1) * R], r, color, sides);
    }
  }

  /** A net or fence panel: quad whose UVs are metres along and up the panel (for the mesh texture). */
  panel(a: V3, b: V3, c: V3, d: V3, color: V3, cell = 1): void {
    const w1 = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / cell;
    const h1 = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / cell;
    this.quad(a, b, c, d, color, [0, 0, w1, 0, w1, h1, 0, h1]);
  }

  /** Direction helper for callers that need a world direction from a local one. */
  worldDir(x: number, y: number, z: number): V3 {
    return this.dir(x, y, z);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.anyAlpha) {
      const n = this.col.length / 3;
      const rgba = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        rgba[i * 4] = this.col[i * 3];
        rgba[i * 4 + 1] = this.col[i * 3 + 1];
        rgba[i * 4 + 2] = this.col[i * 3 + 2];
        rgba[i * 4 + 3] = this.alp[i];
      }
      g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    } else g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
