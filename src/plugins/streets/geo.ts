// Small mesh builder: every prop is assembled from boxes, tubes and extrusions into one vertex-coloured
// geometry, so a whole campus of furniture needs a single material. UVs are in metres.
import * as THREE from 'three';

export type P3 = [number, number, number];
export type P2 = [number, number];

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);

export class Geo {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  private c = new THREE.Color(1, 1, 1);
  private mat: THREE.Matrix4 | null = null;

  /** colour of everything added from now on; `k` darkens or lightens it */
  color(hex: THREE.ColorRepresentation, k = 1): this {
    this.c.set(hex).multiplyScalar(k);
    return this;
  }

  /** Everything added inside `fn` is placed by this transform (nests). */
  at(x: number, y: number, z: number, ry: number, fn: () => void, rx = 0, rz = 0): this {
    const prev = this.mat;
    const m = new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _one);
    this.mat = prev ? prev.clone().multiply(m) : m;
    fn();
    this.mat = prev;
    return this;
  }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    if (this.mat) {
      _v.set(x, y, z).applyMatrix4(this.mat);
      _n.set(nx, ny, nz).transformDirection(this.mat);
      this.pos.push(_v.x, _v.y, _v.z);
      this.nor.push(_n.x, _n.y, _n.z);
    } else {
      this.pos.push(x, y, z);
      this.nor.push(nx, ny, nz);
    }
    this.uv.push(u, v);
    this.col.push(this.c.r, this.c.g, this.c.b);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** Flat quad, counter-clockwise seen from the front. `uvs` = [u0, v0, u1, v1], defaults to metres. */
  quad(a: P3, b: P3, c: P3, d: P3, uvs?: [number, number, number, number]): void {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const w = _a.length();
    const h = _b.length();
    const n = _a.cross(_b).normalize();
    const { x, y, z } = n;
    const [u0, v0, u1, v1] = uvs ?? [0, 0, w, h];
    const i = this.vert(a[0], a[1], a[2], x, y, z, u0, v0);
    this.vert(b[0], b[1], b[2], x, y, z, u1, v0);
    this.vert(c[0], c[1], c[2], x, y, z, u1, v1);
    this.vert(d[0], d[1], d[2], x, y, z, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** Box by centre and full size. `skip` leaves out faces: t(op) b(ottom) n(-z) s(+z) e(+x) w(-x). */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, skip = 'b'): this {
    const x0 = cx - sx / 2;
    const x1 = cx + sx / 2;
    const y0 = cy - sy / 2;
    const y1 = cy + sy / 2;
    const z0 = cz - sz / 2;
    const z1 = cz + sz / 2;
    if (!skip.includes('s')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (!skip.includes('n')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (!skip.includes('e')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (!skip.includes('w')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (!skip.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!skip.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    return this;
  }

  /** Upright cone or cylinder standing on y with smooth sides. */
  cyl(x: number, y: number, z: number, h: number, r0: number, r1: number, seg = 8, top = true): this {
    const base = this.pos.length / 3;
    const ny = (r0 - r1) / Math.max(0.001, h);
    const len = Math.hypot(1, ny);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const u = (i / seg) * Math.PI * 2 * Math.max(r0, r1);
      this.vert(x + c * r0, y, z + s * r0, c / len, ny / len, s / len, u, 0);
      this.vert(x + c * r1, y + h, z + s * r1, c / len, ny / len, s / len, u, h);
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      this.idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    if (top && r1 > 0.001) this.disc(x, y + h, z, r1, seg);
    return this;
  }

  /** Horizontal disc facing up. */
  disc(x: number, y: number, z: number, r: number, seg = 10): this {
    const c = this.vert(x, y, z, 0, 1, 0, x, z);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      this.vert(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, 1, 0, x + Math.cos(a) * r, z + Math.sin(a) * r);
    }
    for (let i = 0; i < seg; i++) this.idx.push(c, c + i + 2, c + i + 1);
    return this;
  }

  /** Surface of revolution about the vertical axis at (x, z). Profile = [radius, height] from bottom to top. */
  lathe(x: number, z: number, prof: P2[], seg = 16, smooth = true): this {
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k];
      const [r1, y1] = prof[k + 1];
      const norm = (i: number): P2 => {
        const a = prof[Math.max(0, i - 1)];
        const b = prof[Math.min(prof.length - 1, i + 1)];
        const dr = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dr, dy) || 1;
        return [dy / l, -dr / l];
      };
      const fl = Math.hypot(r1 - r0, y1 - y0) || 1;
      const n0: P2 = smooth ? norm(k) : [(y1 - y0) / fl, -(r1 - r0) / fl];
      const n1: P2 = smooth ? norm(k + 1) : n0;
      const base = this.pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const u = (i / seg) * Math.PI * 2 * Math.max(r0, r1);
        this.vert(x + c * r0, y0, z + s * r0, c * n0[0], n0[1], s * n0[0], u, y0);
        this.vert(x + c * r1, y1, z + s * r1, c * n1[0], n1[1], s * n1[0], u, y1);
      }
      for (let i = 0; i < seg; i++) {
        const j = base + i * 2;
        this.idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
      }
    }
    return this;
  }

  /** Round bar along a list of points. */
  tube(pts: P3[], r: number | number[], seg = 6): this {
    const rad = (i: number) => (typeof r === 'number' ? r : r[i]);
    const base = this.pos.length / 3;
    const t = new THREE.Vector3();
    const u = new THREE.Vector3();
    const w = new THREE.Vector3();
    const ref = new THREE.Vector3();
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (i === 0) {
        ref.set(0, 1, 0);
        if (Math.abs(t.y) > 0.9) ref.set(1, 0, 0);
      } else {
        ref.copy(u);
        run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      }
      w.crossVectors(t, ref).normalize();
      u.crossVectors(w, t).normalize();
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2;
        const c = Math.cos(an);
        const s = Math.sin(an);
        const nx = u.x * c + w.x * s;
        const ny = u.y * c + w.y * s;
        const nz = u.z * c + w.z * s;
        const rr = rad(i);
        this.vert(pts[i][0] + nx * rr, pts[i][1] + ny * rr, pts[i][2] + nz * rr, nx, ny, nz, (k / seg) * 6.28 * rr, run);
      }
    }
    const n = seg + 1;
    for (let i = 0; i < pts.length - 1; i++) {
      for (let k = 0; k < seg; k++) {
        const a = base + i * n + k;
        this.idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
      }
    }
    return this;
  }

  /** Extrude a closed outline [x, y] (counter-clockwise) along z, centred on z = 0. */
  prism(outline: P2[], depth: number, caps = true): this {
    const z1 = depth / 2;
    const n = outline.length;
    let run = 0;
    for (let i = 0; i < n; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.quad([a[0], a[1], z1], [a[0], a[1], -z1], [b[0], b[1], -z1], [b[0], b[1], z1], [0, run, depth, run + l]);
      run += l;
    }
    if (caps) {
      const tris = THREE.ShapeUtils.triangulateShape(outline.map((p) => new THREE.Vector2(p[0], p[1])), []);
      for (const s of [1, -1]) {
        const base = this.pos.length / 3;
        for (const p of outline) this.vert(p[0], p[1], s * z1, 0, 0, s, p[0], p[1]);
        for (const f of tris) {
          if (s > 0) this.idx.push(base + f[0], base + f[1], base + f[2]);
          else this.idx.push(base + f[0], base + f[2], base + f[1]);
        }
      }
    }
    return this;
  }

  /** Low-poly ellipsoid. */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, seg = 8, rings = 5): this {
    const base = this.pos.length / 3;
    for (let j = 0; j <= rings; j++) {
      const p = (j / rings) * Math.PI;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const nx = Math.sin(p) * Math.cos(a);
        const ny = -Math.cos(p);
        const nz = Math.sin(p) * Math.sin(a);
        _n.set(nx / rx, ny / ry, nz / rz).normalize();
        this.vert(x + nx * rx, y + ny * ry, z + nz * rz, _n.x, _n.y, _n.z, i / seg, j / rings);
      }
    }
    const n = seg + 1;
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        const a = base + j * n + i;
        if (j > 0) this.idx.push(a, a + n, a + 1);
        if (j < rings - 1) this.idx.push(a + 1, a + n, a + n + 1);
      }
    }
    return this;
  }

  get triangles(): number {
    return this.idx.length / 3;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Closed outline of a thick curve, for extruded shapes such as the S-profile benches. */
export function thicken(line: P2[], t: number): P2[] {
  const left: P2[] = [];
  const right: P2[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    left.push([line[i][0] - (dy / l) * (t / 2), line[i][1] + (dx / l) * (t / 2)]);
    right.push([line[i][0] + (dy / l) * (t / 2), line[i][1] - (dx / l) * (t / 2)]);
  }
  return [...right, ...left.reverse()];
}

