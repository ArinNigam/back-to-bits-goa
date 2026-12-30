// The plant library: every species is one small geometry (trunk and leaves together) per level of detail.
// Vertex data: position, soft "puffy" normal, aUvl (u, v, texture layer), colour with baked shade,
// aSway (how far the wind moves it in metres at full storm, how much of the instance tint it takes).
import * as THREE from 'three';
import { mulberry32 } from '../../world/campus';
import { L } from './textures';

type V3 = [number, number, number];
type Rand = () => number;

const lin = (hex: string): V3 => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const mul = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

interface Lobe {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
}

class Builder {
  p: number[] = [];
  n: number[] = [];
  t: number[] = [];
  c: number[] = [];
  s: number[] = [];
  i: number[] = [];

  vert(p: V3, n: V3, u: number, v: number, layer: number, c: V3, sway: number, tint: number): number {
    this.p.push(...p);
    this.n.push(...n);
    this.t.push(u, v, layer);
    this.c.push(...c);
    this.s.push(sway, tint);
    return this.p.length / 3 - 1;
  }

  /** Tapered bent tube through the points. */
  tube(pts: V3[], radii: number[], sides: number, layer: number, col: V3 | V3[], swayTop = 0, tint = 0): void {
    let prev = -1;
    const H = Math.max(0.01, pts[pts.length - 1][1]);
    let len = 0;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)];
      const b = pts[Math.min(pts.length - 1, k + 1)];
      const d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const rx = norm(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
      const ry = cross(d, rx);
      if (k > 0) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
      const c = Array.isArray(col[0]) ? (col as V3[])[k] : (col as V3);
      const first = this.p.length / 3;
      for (let j = 0; j <= sides; j++) {
        const ang = (j / sides) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nn: V3 = [rx[0] * ca + ry[0] * sa, rx[1] * ca + ry[1] * sa, rx[2] * ca + ry[2] * sa];
        const r = radii[k];
        this.vert([pts[k][0] + nn[0] * r, pts[k][1] + nn[1] * r, pts[k][2] + nn[2] * r], nn, (j / sides) * 2, len * 0.4, layer, c, swayTop * Math.pow(Math.max(0, pts[k][1]) / H, 2), tint);
      }
      if (prev >= 0) for (let j = 0; j < sides; j++) this.i.push(prev + j, first + j, prev + j + 1, prev + j + 1, first + j, first + j + 1);
      prev = first;
    }
  }

  /** One leaf-cluster card. `puff` is the point its normals radiate from. */
  card(c: V3, right: V3, up: V3, layer: number, col: V3, puff: V3, sway: number, tint: number, colLow = col, lift = 0.25): void {
    const b = this.p.length / 3;
    for (let k = 0; k < 4; k++) {
      const u = k === 1 || k === 2 ? 1 : 0;
      const v = k > 1 ? 1 : 0;
      const p: V3 = [0, 1, 2].map((a) => c[a] + right[a] * (u * 2 - 1) + up[a] * (v * 2 - 1)) as V3;
      const n = norm([p[0] - puff[0], p[1] - puff[1], p[2] - puff[2]]);
      this.vert(p, norm([n[0], n[1] + lift, n[2]]), u, v, layer, v ? col : colLow, sway, tint);
    }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  /** Leaf cards scattered over the shells of a few ellipsoids, darker towards the inside and below. */
  canopy(r: Rand, lobes: Lobe[], cards: number, size: number, layer: number, col: V3, o: { tint?: number; sway?: number; blossom?: number; blossomCol?: V3; core?: V3 | null; under?: number; inner?: number } = {}): void {
    const tint = o.tint ?? 1;
    const sway = o.sway ?? 0.3;
    let lo = Infinity;
    let hi = -Infinity;
    let area = 0;
    const cc: V3 = [0, 0, 0];
    for (const l of lobes) {
      lo = Math.min(lo, l.y - l.ry);
      hi = Math.max(hi, l.y + l.ry);
      const a = l.rx * (l.rx + l.ry);
      area += a;
      cc[0] += l.x * a;
      cc[1] += (l.y - l.ry * 0.4) * a;
      cc[2] += l.z * a;
    }
    cc[0] /= area;
    cc[1] /= area;
    cc[2] /= area;
    if (o.core !== null) for (const l of lobes) this.blob(l, 0.52, L.hedge, o.core ?? mul(col, 1.05), sway * 0.8, tint, 0, 0.36);
    for (const l of lobes) {
      const n = Math.max(1, Math.round((cards * l.rx * (l.rx + l.ry)) / area));
      for (let k = 0; k < n; k++) {
        // spread evenly over the sphere (golden spiral) with jitter, few on the underside
        const yy = 1 - ((k + 0.5) / n) * 1.84;
        const ph = k * 2.39996 + r() * 0.9;
        const s = Math.sqrt(Math.max(0, 1 - yy * yy));
        const d: V3 = [Math.cos(ph) * s, yy, Math.sin(ph) * s];
        const q = (o.inner ?? 0.8) + 0.24 * r();
        const p: V3 = [l.x + d[0] * l.rx * q, l.y + d[1] * l.ry * q, l.z + d[2] * l.rx * q];
        const ax = norm([d[0] + (r() - 0.5) * 1.3, d[1] + (r() - 0.5) * 1.1, d[2] + (r() - 0.5) * 1.3]);
        const e = norm([r() - 0.5, r() - 0.5, r() - 0.5]);
        const sz = size * (0.75 + 0.5 * r());
        const right = norm(cross(ax, e));
        const up = norm(cross(right, ax));
        const h = Math.min(1, Math.max(0, (p[1] - lo) / (hi - lo)));
        const ao = (0.58 + 0.42 * Math.pow(h, 0.8)) * (0.84 + 0.3 * r());
        const flower = r() < (o.blossom ?? 0) * (0.45 + 0.75 * h);
        const base = flower ? (o.blossomCol ?? [1, 1, 1]) : col;
        const cHi: V3 = [base[0] * ao * (0.94 + 0.16 * r()), base[1] * ao, base[2] * ao];
        const puff: V3 = [l.x * 0.55 + cc[0] * 0.45, l.y * 0.55 + cc[1] * 0.45, l.z * 0.55 + cc[2] * 0.45];
        const isTint = o.blossom ? (flower ? 1 : 0) : tint;
        this.card(p, mul(right, sz), mul(up, sz), flower ? L.blossom : layer, cHi, puff, sway * (0.6 + 0.6 * h), isTint, mul(cHi, 0.86));
      }
    }
  }

  /** Low-poly ellipsoid. */
  blob(l: Lobe, k: number, layer: number, col: V3, sway: number, tint: number, detail = 0, uv = 0.8): void {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const a = g.attributes.position;
    const b = this.p.length / 3;
    for (let i = 0; i < a.count; i++) {
      const n: V3 = [a.getX(i), a.getY(i), a.getZ(i)];
      const sh = 0.8 + 0.2 * (n[1] * 0.5 + 0.5);
      // project the leaf picture along each face's main axis, so it never stretches
      const f = i - (i % 3);
      const ax = Math.abs(a.getX(f) + a.getX(f + 1) + a.getX(f + 2));
      const ay = Math.abs(a.getY(f) + a.getY(f + 1) + a.getY(f + 2));
      const az = Math.abs(a.getZ(f) + a.getZ(f + 1) + a.getZ(f + 2));
      const px = n[0] * l.rx * k;
      const py = n[1] * l.ry * k;
      const pz = n[2] * l.rx * k;
      const [u, v] = ay > ax && ay > az ? [px, pz] : ax > az ? [pz, py] : [px, py];
      this.vert([l.x + px, l.y + py, l.z + pz], n, u * uv, v * uv, layer, mul(col, sh), sway, tint);
      this.i.push(b + i);
    }
    g.dispose();
  }

  /** Feather leaf: an arched strip folded along the rib. */
  frond(base: V3, yaw: number, rise: number, len: number, wid: number, droop: number, segs: number, col: V3, sway: number, fold: number): void {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    let x = 0;
    let y = 0;
    let ang = rise;
    let prev = -1;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const f = this.p.length / 3;
      const w = wid * (t < 0.12 ? 0.45 + t * 4.5 : 1 - 0.35 * t * t);
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      const c = mul(col, 0.72 + 0.42 * t);
      const row = fold > 0 ? [-1, 0, 1] : [-1, 1];
      for (const s of row) {
        const dip = s === 0 ? 0 : -fold * w;
        const px = x + nx * dip;
        const py = y + ny * dip;
        const p: V3 = [base[0] + cy * px - sy * s * w, base[1] + py, base[2] + sy * px + cy * s * w];
        const n = norm([cy * nx - sy * s * 0.45, ny + 0.35, sy * nx + cy * s * 0.45]);
        this.vert(p, n, s * 0.5 + 0.5, t * 0.98 + 0.01, L.frond, c, sway * (0.35 + t * t), 1);
      }
      if (prev >= 0) for (let j = 0; j < row.length - 1; j++) this.i.push(prev + j, f + j, prev + j + 1, prev + j + 1, f + j, f + j + 1);
      prev = f;
      const step = len / segs;
      x += Math.cos(ang) * step;
      y += Math.sin(ang) * step;
      ang -= (droop / segs) * (0.6 + 0.9 * t);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aUvl', new THREE.Float32BufferAttribute(this.t, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 2));
    g.setIndex(this.i);
    return g;
  }
}

const GREEN = lin('#86a550');
const DEEP = lin('#6d8c48');
const OLIVE = lin('#93a650');
const FEATHER = lin('#8da657');
const PALM = lin('#64843f');
const BAMBOO = lin('#94a94a');
const BARK = lin('#7d6a55');
const PALE = lin('#b3a48e');
const WHITE: V3 = [1, 1, 1];

function branches(b: Builder, r: Rand, y0: number, lobes: Lobe[], rad: number, sides: number, col: V3, sway: number): void {
  for (const l of lobes) {
    const m: V3 = [l.x * 0.45 + (r() - 0.5) * 0.3, y0 + (l.y - y0) * 0.55, l.z * 0.45 + (r() - 0.5) * 0.3];
    b.tube([[l.x * 0.012, y0 - 0.85, l.z * 0.012], m, [l.x * 0.9, l.y, l.z * 0.9]], [rad, rad * 0.62, rad * 0.25], sides, L.bark, col, sway);
  }
}

/** level 0 = close, 1 = middle distance */
type Make = (b: Builder, r: Rand, lod: number) => void;

function royalPalm(b: Builder, r: Rand, lod: number): void {
  const n = lod ? 5 : 9;
  const smooth = lin('#c2b6a4');
  const base = lin('#9a8c78');
  const pts: V3[] = lod ? [[0, -0.4, 0], [0, 4, 0], [0, 8.6, 0]] : [[0, -0.4, 0], [0, 0.5, 0], [0, 3.2, 0], [0, 6, 0], [0, 8.6, 0]];
  b.tube(pts, lod ? [0.32, 0.29, 0.2] : [0.4, 0.31, 0.27, 0.3, 0.2], n, L.bark, lod ? [base, smooth, smooth] : [base, base, smooth, smooth, smooth], 0.22);
  const shaft = lin('#7fa04a');
  b.tube([[0, 8.55, 0], [0, 9.2, 0], [0, 10.1, 0]], [0.22, 0.24, 0.1], n, L.plain, shaft, 0.24);
  const fr = lod ? 13 : 20;
  for (let k = 0; k < fr; k++) {
    const t = k / fr;
    b.frond([0, 10, 0], k * 2.39996, 1.3 - t * 1.55, 3.7 + 0.5 * r(), 0.8, 1.9 + 0.5 * r(), lod ? 3 : 6, mul(PALM, 0.78 + 0.35 * r()), 0.5, lod ? 0 : 0.28);
  }
}

function coconut(b: Builder, r: Rand, lod: number): void {
  const n = lod ? 5 : 8;
  const top: V3 = [1.7, 10.4, 0.2];
  const pts: V3[] = lod ? [[0, -0.4, 0], [0.55, 5, 0.1], top] : [[0, -0.4, 0], [0.12, 0.7, 0], [0.5, 4, 0.05], [1.05, 7.4, 0.1], top];
  b.tube(pts, lod ? [0.24, 0.17, 0.13] : [0.34, 0.2, 0.17, 0.15, 0.13], n, L.bark, lin('#a08d75'), 0.55);
  const fr = lod ? 12 : 21;
  for (let k = 0; k < fr; k++) {
    const t = k / fr;
    b.frond(top, k * 2.39996, 1.2 - t * 1.75, 4.1 + 0.6 * r(), 0.76, 1.6 + 0.7 * r(), lod ? 3 : 6, mul(OLIVE, 0.68 + 0.35 * r()), 0.75, lod ? 0 : 0.3);
  }
  if (!lod) for (let k = 0; k < 6; k++) b.blob({ x: top[0] + Math.cos(k * 1.05) * 0.3, y: top[1] - 0.25 - 0.12 * (k % 2), z: top[2] + Math.sin(k * 1.05) * 0.3, rx: 0.16, ry: 0.19 }, 1, L.plain, lin('#8a8a3c'), 0.55, 0);
}

function rainTree(b: Builder, r: Rand, lod: number): void {
  const lobes: Lobe[] = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * 6.283 + r() * 0.4;
    lobes.push({ x: Math.cos(a) * (4.9 + r()), y: 7.2 + r() * 0.8, z: Math.sin(a) * (4.9 + r()), rx: 3.1 + 0.5 * r(), ry: 1.55 });
  }
  lobes.push({ x: 0.4, y: 8.9, z: 0, rx: 4.2, ry: 1.9 });
  b.tube([[0, -0.4, 0], [0, 0.5, 0], [0.02, 2.4, 0], [0.02, 3.1, 0]], [0.85, 0.56, 0.52, 0.2], lod ? 6 : 10, L.bark, lin('#6a5a4a'), 0);
  branches(b, r, 2.9, lod ? lobes.slice(0, 5) : lobes, 0.32, lod ? 3 : 5, lin('#6a5a4a'), 0.12);
  b.canopy(r, lobes, lod ? 110 : 330, lod ? 1.75 : 1.12, L.fine, FEATHER, { sway: 0.28 });
}

function roundTree(b: Builder, r: Rand, lod: number): void {
  const lobes: Lobe[] = [{ x: 0, y: 6.4, z: 0, rx: 2.5, ry: 2.2 }];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * 6.283 + r() * 0.5;
    lobes.push({ x: Math.cos(a) * 1.9, y: 4.3 + r() * 1.3, z: Math.sin(a) * 1.9, rx: 1.75 + 0.45 * r(), ry: 1.6 });
  }
  b.tube([[0, -0.4, 0], [0, 0.4, 0], [0, 2.1, 0], [0, 2.7, 0]], [0.42, 0.27, 0.24, 0.08], lod ? 5 : 8, L.bark, BARK, 0);
  branches(b, r, 2.6, lod ? lobes.slice(1, 4) : lobes, 0.15, lod ? 3 : 4, BARK, 0.1);
  b.canopy(r, lobes, lod ? 64 : 210, lod ? 1.3 : 0.82, L.broad, DEEP, { sway: 0.24 });
}

/** Light, see-through roadside tree: several thin stems and separate tufts. */
function airyTree(b: Builder, r: Rand, lod: number): void {
  const lobes: Lobe[] = [];
  for (let k = 0; k < 8; k++) {
    const a = k * 2.39996;
    const d = 1.2 + 1.9 * (k / 8);
    lobes.push({ x: Math.cos(a) * d, y: 7.6 - (k / 8) * 3 + r() * 0.8, z: Math.sin(a) * d, rx: 1.25 + 0.4 * r(), ry: 0.85 });
  }
  b.tube([[0, -0.4, 0], [0, 1, 0], [0, 2.1, 0], [0, 2.7, 0]], [0.3, 0.19, 0.17, 0.06], lod ? 5 : 7, L.bark, lin('#8b7a66'), 0);
  branches(b, r, 2.6, lod ? lobes.slice(0, 5) : lobes, 0.11, lod ? 3 : 4, lin('#8b7a66'), 0.18);
  b.canopy(r, lobes, lod ? 56 : 170, lod ? 1.15 : 0.74, L.fine, GREEN, { sway: 0.4, inner: 0.62, core: null });
}

/** Gulmohar and golden shower: wide flat crown, blossom cards take the instance tint. */
function floweringTree(b: Builder, r: Rand, lod: number): void {
  const lobes: Lobe[] = [{ x: 0, y: 6.3, z: 0, rx: 2.4, ry: 1.1 }];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * 6.283 + r() * 0.4;
    lobes.push({ x: Math.cos(a) * 2.9, y: 5.2 + r() * 0.7, z: Math.sin(a) * 2.9, rx: 1.8, ry: 0.95 });
  }
  b.tube([[0, -0.4, 0], [0, 0.4, 0], [0, 1.8, 0], [0, 2.4, 0]], [0.4, 0.27, 0.24, 0.08], lod ? 5 : 7, L.bark, lin('#8d7c69'), 0);
  branches(b, r, 2.3, lod ? lobes.slice(0, 4) : lobes, 0.15, lod ? 3 : 4, lin('#8d7c69'), 0.12);
  b.canopy(r, lobes, lod ? 70 : 210, lod ? 1.2 : 0.76, L.fine, FEATHER, { sway: 0.3, blossom: 0.62, core: null, inner: 0.55 });
}

function frangipani(b: Builder, r: Rand): void {
  const col = lin('#a39a8b');
  const lobes: Lobe[] = [];
  b.tube([[0, -0.2, 0], [0, 0.9, 0]], [0.17, 0.12], 6, L.bark, col, 0);
  for (let k = 0; k < 7; k++) {
    const a = k * 2.39996;
    const d = 0.55 + 0.75 * (k / 7);
    const l: Lobe = { x: Math.cos(a) * d, y: 2.7 - 0.6 * (k / 7) + r() * 0.2, z: Math.sin(a) * d, rx: 0.42, ry: 0.28 };
    lobes.push(l);
    b.tube([[0, 0.8, 0], [l.x * 0.7, 1.45, l.z * 0.7], [l.x, l.y, l.z]], [0.1, 0.075, 0.05], 4, L.bark, col, 0.05);
  }
  b.canopy(r, lobes, 64, 0.36, L.broad, lin('#6d9a3e'), { sway: 0.1, core: null, blossom: 0.2, blossomCol: WHITE });
}

function bamboo(b: Builder, r: Rand, lod: number): void {
  const n = lod ? 9 : 24;
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996;
    const d = 0.75 * Math.sqrt(k / n);
    const out = 0.8 + 2.1 * Math.sqrt(k / n);
    const h = 5.2 + 2.3 * r();
    const x = Math.cos(a);
    const z = Math.sin(a);
    b.tube([[x * d, -0.2, z * d], [x * (d + out * 0.25), h * 0.55, z * (d + out * 0.25)], [x * (d + out), h, z * (d + out)]], [0.055, 0.045, 0.02], 3, L.plain, mul(lin('#b7b04f'), 0.75 + 0.4 * r()), 0.7);
  }
  const lobes: Lobe[] = [{ x: 0, y: 6.2, z: 0, rx: 2, ry: 1.7 }];
  for (let k = 0; k < 6; k++) lobes.push({ x: Math.cos(k * 1.047) * 2.1, y: 4.5 + r() * 1.2, z: Math.sin(k * 1.047) * 2.1, rx: 1.45, ry: 1.5 });
  b.canopy(r, lobes, lod ? 70 : 230, lod ? 1.15 : 0.72, L.bamboo, BAMBOO, { sway: 0.75, inner: 0.5, core: null });
}

/** Clipped tree on a bare stem: an upright cylinder with a domed top. */
function column(b: Builder, r: Rand, lod: number): void {
  b.tube([[0, -0.2, 0], [0, 1.1, 0]], [0.13, 0.11], 5, L.bark, BARK, 0);
  const l: Lobe = { x: 0, y: 2.25, z: 0, rx: 0.98, ry: 1.6 };
  b.blob(l, 0.94, L.hedge, lin('#5d8a3a'), 0.04, 1, lod ? 1 : 2);
  if (!lod) b.canopy(r, [l], 90, 0.24, L.broad, lin('#64903c'), { sway: 0.05, core: null, inner: 0.88 });
}

function ball(b: Builder, r: Rand, lod: number): void {
  b.tube([[0, -0.2, 0], [0, 1.5, 0]], [0.15, 0.12], 5, L.bark, BARK, 0);
  const l: Lobe = { x: 0, y: 2.45, z: 0, rx: 1.4, ry: 1.18 };
  b.blob(l, 0.95, L.hedge, lin('#4d7a34'), 0.04, 1, lod ? 1 : 2);
  if (!lod) b.canopy(r, [l], 100, 0.27, L.broad, lin('#568337'), { sway: 0.05, core: null, inner: 0.88 });
}

/** Norfolk-pine-like conifer: flat tiers of sprays. */
function araucaria(b: Builder, r: Rand, lod: number): void {
  b.tube([[0, -0.3, 0], [0, 9.8, 0]], [0.2, 0.03], lod ? 4 : 7, L.bark, lin('#6c5e4e'), 0.2);
  const tiers = lod ? 7 : 12;
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers;
    const y = 1.3 + t * 8.2;
    const len = 2.5 * (1 - t) + 0.35;
    const n = lod ? 6 : 9;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.283 + k * 0.7 + r() * 0.2;
      const d: V3 = [Math.cos(a), 0.12, Math.sin(a)];
      const c: V3 = [d[0] * len * 0.5, y + 0.1 * len, d[2] * len * 0.5];
      // sprays alternate between lying flat and standing on edge, so the tree is full from every side
      const roll = j % 2 ? 1.15 : 0.35;
      const w = len * 0.3 + 0.12;
      const s: V3 = [-Math.sin(a) * w * Math.cos(roll), w * Math.sin(roll), Math.cos(a) * w * Math.cos(roll)];
      b.card(c, s, mul(d, len * 0.5), L.conifer, mul(lin('#4c7044'), 0.75 + 0.4 * r()), [0, y - 1.5, 0], 0.2 * t, 1);
    }
  }
}

function shrub(b: Builder, r: Rand): void {
  const lobes: Lobe[] = [{ x: 0, y: 0.62, z: 0, rx: 0.72, ry: 0.55 }, { x: 0.55, y: 0.42, z: 0.2, rx: 0.5, ry: 0.4 }, { x: -0.4, y: 0.42, z: -0.4, rx: 0.52, ry: 0.42 }];
  b.canopy(r, lobes, 34, 0.42, L.broad, GREEN, { sway: 0.1 });
}

function bougainvillea(b: Builder, r: Rand): void {
  const lobes: Lobe[] = [{ x: 0, y: 1.15, z: 0, rx: 0.95, ry: 0.8 }, { x: 0.8, y: 0.8, z: 0.3, rx: 0.75, ry: 0.6 }, { x: -0.6, y: 0.8, z: -0.6, rx: 0.8, ry: 0.65 }, { x: -0.3, y: 0.75, z: 0.8, rx: 0.7, ry: 0.55 }];
  b.canopy(r, lobes, 84, 0.42, L.broad, DEEP, { sway: 0.12, blossom: 0.95, blossomCol: WHITE });
}

/** Spider-lily / pandanus-like fountain of strap leaves. */
function strap(b: Builder, r: Rand): void {
  for (let k = 0; k < 11; k++) {
    const a = k * 2.39996;
    const lean = 0.25 + 0.5 * (k / 11);
    const up: V3 = [Math.cos(a) * lean * 0.5, 0.52, Math.sin(a) * lean * 0.5];
    b.card([up[0] * 1.1, up[1], up[2] * 1.1], [-Math.sin(a) * 0.72, 0, Math.cos(a) * 0.72], up, L.blades, mul(lin('#a9b452'), 0.8 + 0.3 * r()), [0, -0.6, 0], 0.1, 1, mul(lin('#6b8436'), 0.6));
  }
}

/** Cream bowl planter with a bougainvillea, as on the avenue median. */
function bowl(b: Builder, r: Rand): void {
  const cream = lin('#e6dcc6');
  b.tube([[0, 0, 0], [0, 0.12, 0], [0, 0.5, 0], [0, 0.56, 0], [0, 0.5, 0]], [0.34, 0.4, 0.78, 0.82, 0.7], 12, L.plain, [mul(cream, 0.7), mul(cream, 0.85), cream, cream, lin('#5a4030')], 0);
  b.tube([[0, 0.5, 0], [0, 0.501, 0]], [0.72, 0.0], 12, L.plain, lin('#5a4030'), 0);
  for (let k = 0; k < 3; k++) b.tube([[0, 0.45, 0], [Math.cos(k * 2.1) * 0.25, 1.1, Math.sin(k * 2.1) * 0.25]], [0.05, 0.03], 4, L.bark, BARK, 0.02);
  const lobes: Lobe[] = [{ x: 0, y: 1.6, z: 0, rx: 0.7, ry: 0.5 }, { x: 0.5, y: 1.35, z: 0.15, rx: 0.5, ry: 0.42 }, { x: -0.45, y: 1.35, z: 0.25, rx: 0.5, ry: 0.4 }, { x: -0.05, y: 1.3, z: -0.5, rx: 0.5, ry: 0.4 }];
  b.canopy(r, lobes, 72, 0.3, L.broad, GREEN, { sway: 0.08, blossom: 0.95, blossomCol: WHITE });
}

/** Unit-length clipped hedge block (x -0.5..0.5, y 0..1, z -0.5..0.5); instances stretch it. */
export function hedgeGeometry(lod: number): THREE.BufferGeometry {
  const b = new Builder();
  const r = mulberry32(5);
  const nx = lod ? 1 : 5;
  const prof: [number, number, number][] = lod
    ? [[-0.5, 0, 0.36], [-0.5, 0.88, 0.6], [-0.44, 0.98, 1], [0.44, 0.98, 1], [0.5, 0.88, 0.6], [0.5, 0, 0.36]]
    : [[-0.47, 0, 0.42], [-0.5, 0.5, 0.75], [-0.46, 0.9, 0.95], [-0.3, 1, 1.04], [0.3, 1, 1.04], [0.46, 0.9, 0.95], [0.5, 0.5, 0.75], [0.47, 0, 0.42]];
  const jig: number[] = [];
  for (let k = 0; k < (nx + 1) * prof.length; k++) jig.push((r() - 0.5) * (lod ? 0 : 0.07));
  const first = b.p.length / 3;
  let len = 0;
  for (let k = 0; k < prof.length; k++) {
    if (k > 0) len += Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]);
    const [z, y, sh] = prof[k];
    for (let i = 0; i <= nx; i++) {
      const j = i === nx ? jig[k * (nx + 1)] : jig[k * (nx + 1) + i];
      b.vert([i / nx - 0.5, y + j * (y > 0.1 ? 1 : 0), z + j], norm([0, y > 0.8 ? 1.3 : 0.35, z * 2.2]), (i / nx) * 1.7, len * 0.8, L.hedge, [sh, sh, sh], 0.02 * y, 1);
    }
  }
  const row = nx + 1;
  for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < nx; i++) {
    const a = first + k * row + i;
    b.i.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  for (const e of [-0.5, 0.5]) {
    const o = b.p.length / 3;
    for (const [z, y, sh] of [prof[0], prof[lod ? 1 : 2], prof[prof.length - (lod ? 2 : 3)], prof[prof.length - 1]]) b.vert([e, y, z], [Math.sign(e), 0.3, 0], z * 0.8, y * 0.8, L.hedge, [sh * 0.9, sh * 0.9, sh * 0.9], 0, 1);
    b.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  if (!lod) {
    for (let k = 0; k < 44; k++) {
      const u = r() - 0.5;
      const side = r();
      const p: V3 = side < 0.55 ? [u, 1, (r() - 0.5) * 0.9] : [u, 0.25 + 0.7 * r(), side < 0.775 ? -0.49 : 0.49];
      const e = norm([r() - 0.5, r() - 0.2, r() - 0.5]);
      const ax = norm(cross(e, [r() - 0.5, 0.2, r() - 0.5]));
      const sh = 0.75 + 0.45 * r();
      b.card(p, mul(e, 0.12), mul(ax, 0.16), L.broad, [sh, sh, sh], [p[0], p[1] - 1, p[2] * 0.4], 0.04, 1);
    }
  }
  return b.build();
}

/** A square metre of bedding plants: green leaves with blossom heads that take the tint. */
export function bedGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  const r = mulberry32(17);
  const leaf = lin('#5f8a34');
  for (let k = 0; k < 30; k++) {
    const flower = k % 2 === 0;
    const x = (r() - 0.5) * 1.05;
    const z = (r() - 0.5) * 1.05;
    const a = r() * 6.283;
    const tilt = flower ? 0.75 : 0.25;
    const right: V3 = [Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27];
    const up: V3 = [-Math.sin(a) * 0.3 * tilt, 0.34 * (1 - tilt * 0.45), Math.cos(a) * 0.3 * tilt];
    const y = flower ? 0.72 + 0.28 * r() : 0.42 + 0.25 * r();
    const sh = 0.75 + 0.4 * r();
    b.card([x, y, z], right, up, flower ? L.blossom : L.broad, flower ? [sh, sh, sh] : mul(leaf, sh), [x, -2, z], 0.05, flower ? 1 : 0);
  }
  b.blob({ x: 0, y: 0.25, z: 0, rx: 0.72, ry: 0.5 }, 1, L.hedge, mul(leaf, 0.6), 0.02, 0);
  return b.build();
}

/** Several trees baked into one far-distance picture. */
function clump(b: Builder, r: Rand): void {
  const lobes: Lobe[] = [];
  for (let k = 0; k < 17; k++) {
    const a = k * 2.39996;
    const d = 9.2 * Math.sqrt(k / 17);
    lobes.push({ x: Math.cos(a) * d, y: 5.2 + 2.6 * r() - d * 0.12, z: Math.sin(a) * d, rx: 2.4 + 1.3 * r(), ry: 2.2 + 0.8 * r() });
  }
  for (const l of lobes) b.tube([[l.x, -0.3, l.z], [l.x, l.y, l.z]], [0.25, 0.15], 4, L.bark, mul(BARK, 0.6), 0);
  b.canopy(r, lobes, 520, 1.15, L.broad, DEEP, {});
}

export interface Species {
  name: string;
  make: Make;
  /** has a cheaper middle-distance model */
  mid: boolean;
  shadow: boolean;
  /** trunk collider radius (0 = walk through) and height */
  trunk: number;
  trunkH: number;
  /** small plants vanish beyond this distance; trees stay */
  small?: boolean;
  height: number;
  radius: number;
}

const sp = (name: string, make: Make, height: number, radius: number, trunk: number, o: Partial<Species> = {}): Species => ({ name, make, mid: true, shadow: true, trunk, trunkH: 3, height, radius, ...o });

/** order matters: index = species id, also the column in the impostor sheet */
export const SPECIES: Species[] = [
  sp('royal', royalPalm, 13.2, 4, 0.34, { trunkH: 8 }),
  sp('coconut', coconut, 14, 5, 0.26),
  sp('rain', rainTree, 11.2, 9.2, 0.62),
  sp('round', roundTree, 9.2, 4.6, 0.3),
  sp('airy', airyTree, 9.2, 4.6, 0.22),
  sp('flowering', floweringTree, 8.2, 5.4, 0.3),
  sp('frangipani', frangipani, 3.3, 2, 0.17, { mid: false, shadow: false, trunkH: 1.5 }),
  sp('bamboo', bamboo, 8.4, 4.4, 0.9),
  sp('column', column, 4.1, 1.3, 0.55, { trunkH: 3 }),
  sp('ball', ball, 3.9, 1.7, 0.2, { trunkH: 1.5 }),
  sp('araucaria', araucaria, 10.2, 2.9, 0.24),
  sp('shrub', shrub, 1.4, 1.4, 0, { mid: false, shadow: false, small: true }),
  sp('bougainvillea', bougainvillea, 2.3, 1.9, 0.55, { mid: false, shadow: false, small: true, trunkH: 1.4 }),
  sp('strap', strap, 1.5, 1.4, 0, { mid: false, shadow: false, small: true }),
  sp('bowl', bowl, 2.4, 1.4, 0.75, { mid: false, shadow: false, small: true, trunkH: 0.8 }),
  sp('clump', clump, 11, 12.6, 0, { mid: false, shadow: false }),
];
export const SP = Object.fromEntries(SPECIES.map((s, i) => [s.name, i])) as Record<string, number>;

export function speciesGeometry(id: number, lod: number): THREE.BufferGeometry {
  const b = new Builder();
  SPECIES[id].make(b, mulberry32(1000 + id * 31), lod);
  return b.build();
}
