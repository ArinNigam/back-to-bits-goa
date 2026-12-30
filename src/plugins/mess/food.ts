// Food: heaps and gravies in the counter trays, and the steel compartment plate the player carries.
// One vertex-coloured mesh per counter line; it is rebuilt only when the meal changes.
import * as THREE from 'three';
import type { Hero } from '../../world/hero';
import type { Dish, Dishes, Slot } from './menu';

/** Collects coloured triangles. */
export class Paint {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  private c = new THREE.Color();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private n = new THREE.Vector3();
  readonly m = new THREE.Matrix4();
  private v = new THREE.Vector3();

  color(hex: string, shade = 1): this {
    this.c.set(hex).multiplyScalar(shade);
    return this;
  }

  tri(p: number[], q: number[], r: number[]): void {
    const P = this.v.set(p[0], p[1], p[2]).applyMatrix4(this.m).clone();
    const Q = this.a.set(q[0], q[1], q[2]).applyMatrix4(this.m).clone();
    const R = this.b.set(r[0], r[1], r[2]).applyMatrix4(this.m).clone();
    this.n.copy(Q).sub(P).cross(R.clone().sub(P)).normalize();
    for (const w of [P, Q, R]) {
      this.pos.push(w.x, w.y, w.z);
      this.nor.push(this.n.x, this.n.y, this.n.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  quad(p: number[], q: number[], r: number[], s: number[]): void {
    this.tri(p, q, r);
    this.tri(p, r, s);
  }

  /** Upright disc or drum. */
  drum(x: number, y0: number, z: number, r: number, h: number, n = 10, top = r): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      const p = [x + Math.cos(a) * r, y0, z + Math.sin(a) * r];
      const q = [x + Math.cos(b) * r, y0, z + Math.sin(b) * r];
      const P = [x + Math.cos(a) * top, y0 + h, z + Math.sin(a) * top];
      const Q = [x + Math.cos(b) * top, y0 + h, z + Math.sin(b) * top];
      if (h > 0) this.quad(q, p, P, Q);
      this.tri([x, y0 + h, z], Q, P);
    }
  }

  /** Small lump: an octahedron squashed onto its surface. */
  lump(x: number, y: number, z: number, r: number, ry = r * 0.7, turn = 0): void {
    const c = Math.cos(turn) * r;
    const s = Math.sin(turn) * r;
    const e = [[c, s], [-s, c], [-c, -s], [s, -c]].map(([u, w]) => [x + u, y, z + w]);
    for (let i = 0; i < 4; i++) {
      this.tri([x, y + ry, z], e[(i + 1) % 4], e[i]);
    }
  }

  brick(x: number, y: number, z: number, w: number, h: number, d: number, turn = 0): void {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const q = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => [x + (u * c - v * s) / 2, z + (u * s + v * c) / 2]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad([q[j][0], y, q[j][1]], [q[i][0], y, q[i][1]], [q[i][0], y + h, q[i][1]], [q[j][0], y + h, q[j][1]]);
    }
    this.quad([q[0][0], y + h, q[0][1]], [q[3][0], y + h, q[3][1]], [q[2][0], y + h, q[2][1]], [q[1][0], y + h, q[1][1]]);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

function rng(seed: number): () => number {
  let a = (seed * 48271 + 11) % 2147483647;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

/** Food filling a w x d rectangle around the local origin; `depth` is how far below the rim it starts. */
function fill(p: Paint, dish: Dish, w: number, d: number, depth: number, R: () => number): void {
  const bits = dish.bits ?? dish.color;
  const surface = (y: number, bump: number, heap: number, nx = 9, nz = 6) => {
    const H: number[][] = [];
    for (let i = 0; i <= nx; i++) {
      H.push([]);
      for (let k = 0; k <= nz; k++) {
        const u = (i / nx) * 2 - 1;
        const v = (k / nz) * 2 - 1;
        H[i].push(y + heap * (1 - u * u) * (1 - v * v) + (i % nx && k % nz ? (R() - 0.5) * bump : 0));
      }
    }
    for (let i = 0; i < nx; i++)
      for (let k = 0; k < nz; k++) {
        const X = (q: number) => (q / nx - 0.5) * w;
        const Z = (q: number) => (q / nz - 0.5) * d;
        p.color(dish.color, 0.86 + R() * 0.26);
        p.quad([X(i), H[i][k], Z(k)], [X(i), H[i][k + 1], Z(k + 1)], [X(i + 1), H[i + 1][k + 1], Z(k + 1)], [X(i + 1), H[i + 1][k], Z(k)]);
      }
    return (x: number, z: number) => y + heap * (1 - (2 * x / w) ** 2) * (1 - (2 * z / d) ** 2);
  };
  const scatter = (n: number, y: (x: number, z: number) => number, size: number, colors: string[]) => {
    for (let i = 0; i < n; i++) {
      const x = (R() - 0.5) * w * 0.88;
      const z = (R() - 0.5) * d * 0.86;
      p.color(colors[i % colors.length], 0.85 + R() * 0.3);
      p.lump(x, y(x, z) - size * 0.2, z, size * (0.7 + R() * 0.6), size * (0.4 + R() * 0.4), R() * 3);
    }
  };
  const low = -depth * 0.42;
  switch (dish.form) {
    case 'gravy': {
      const y = surface(low, 0.008, 0.008);
      scatter(26, y, 0.026, [bits, bits, dish.color]);
      scatter(10, y, 0.009, ['#4F7A2E']);
      break;
    }
    case 'liquid': {
      const y = surface(low - 0.012, 0.003, 0);
      scatter(dish.bits ? 16 : 0, y, 0.011, [bits, '#4F7A2E']);
      break;
    }
    case 'dry': {
      const y = surface(low, 0.022, 0.05);
      scatter(46, y, 0.022, [bits, dish.color, dish.color]);
      break;
    }
    case 'rice': {
      const y = surface(low + 0.01, 0.016, 0.085, 13, 9);
      scatter(70, y, 0.009, ['#FFFFFF', dish.color, bits]);
      break;
    }
    case 'salad': {
      const y = surface(low, 0.02, 0.03);
      scatter(70, y, 0.02, ['#8DB357', bits, '#F1EAD6', '#6E9A3C', '#D8573C', '#B9586E']);
      break;
    }
    case 'noodle': {
      const y = surface(low, 0.02, 0.05);
      for (let i = 0; i < 90; i++) {
        const x = (R() - 0.5) * w * 0.8;
        const z = (R() - 0.5) * d * 0.78;
        p.color(i % 6 ? dish.color : bits, 0.85 + R() * 0.35);
        p.brick(x, y(x, z), z, 0.09, 0.008, 0.008, R() * 6);
      }
      break;
    }
    case 'flat': {
      const r = Math.min(d * 0.42, 0.115);
      const n = Math.max(1, Math.floor(w / (r * 2.15)));
      for (let k = 0; k < n; k++) {
        const x = (k - (n - 1) / 2) * r * 2.12;
        const layers = 6 + Math.floor(R() * 5);
        for (let i = 0; i < layers; i++) {
          p.color(i % 3 === 2 ? bits : dish.color, 0.88 + R() * 0.2);
          p.drum(x + (R() - 0.5) * 0.02, -depth * 0.7 + i * 0.012, (R() - 0.5) * 0.02, r * (0.96 + R() * 0.07), 0.01, 11);
        }
        for (let i = 0; i < 7; i++) {
          const a = R() * 6.3;
          const q = R() * r * 0.8;
          p.color(bits, 0.7 + R() * 0.3);
          p.drum(x + Math.cos(a) * q, -depth * 0.7 + layers * 0.012, Math.sin(a) * q, 0.008 + R() * 0.01, 0.0012, 5);
        }
      }
      break;
    }
    case 'ball': {
      const s = 0.034;
      const nx = Math.floor((w * 0.94) / (s * 2.1));
      const nz = Math.floor((d * 0.9) / (s * 2.1));
      surface(-depth * 0.75, 0.002, 0, 2, 2);
      for (let l = 0; l < 2; l++)
        for (let i = 0; i < nx - l; i++)
          for (let k = 0; k < nz - l; k++) {
            if (l && R() < 0.35) continue;
            const x = (i - (nx - l - 1) / 2) * s * 2.1 + (R() - 0.5) * 0.01;
            const z = (k - (nz - l - 1) / 2) * s * 2.1 + (R() - 0.5) * 0.01;
            const y = -depth * 0.6 + l * s * 1.1;
            p.color(R() < 0.25 ? bits : dish.color, 0.85 + R() * 0.25);
            p.drum(x, y, z, s * 0.8, s * 0.5, 6, s);
            p.drum(x, y + s * 0.5, z, s, s * 0.45, 6, s * 0.45);
          }
      break;
    }
    case 'crisp': {
      surface(-depth * 0.75, 0.004, 0.01, 4, 3);
      for (let i = 0; i < 60; i++) {
        const x = (R() - 0.5) * w * 0.8;
        const z = (R() - 0.5) * d * 0.76;
        p.color(R() < 0.3 ? bits : dish.color, 0.85 + R() * 0.3);
        p.lump(x, -depth * 0.55 + R() * depth * 0.7 * (1 - Math.abs(x / w) * 1.6), z, 0.045 + R() * 0.02, 0.008 + R() * 0.012, R() * 3);
      }
      break;
    }
    case 'bread': {
      const nx = Math.floor(w / 0.12);
      for (let i = 0; i < nx; i++)
        for (let k = -1; k <= 1; k++)
          for (let l = 0; l < 3; l++) {
            const x = (i - (nx - 1) / 2) * 0.12;
            p.color(l === 1 ? bits : dish.color, 0.9 + R() * 0.15);
            p.brick(x + (R() - 0.5) * 0.008, -depth * 0.7 + l * 0.018, k * 0.13, 0.1, 0.016, 0.11, (R() - 0.5) * 0.1);
          }
      break;
    }
    case 'urn':
      break;
  }
}

/** Ladle standing in a tray. */
function ladle(p: Paint, w: number, R: () => number): void {
  p.color('#C9CED1');
  const x = w * 0.28;
  const a = 0.25 + R() * 0.25;
  p.brick(x, -0.03, 0.02, 0.012, 0.012, 0.012);
  const top = [x + a * 0.25, 0.2, 0.2];
  const s = 0.006;
  p.quad([x - s, -0.03, 0.03], [x + s, -0.03, 0.03], [top[0] + s, top[1], top[2]], [top[0] - s, top[1], top[2]]);
  p.quad([x + s, -0.03, 0.03], [x - s, -0.03, 0.03], [top[0] - s, top[1], top[2]], [top[0] + s, top[1], top[2]]);
}

/** Domed steel lid with a grip, for trays that are closed. */
function lid(p: Paint, w: number, d: number): void {
  const e = 0.018;
  const [x, z] = [w / 2 + e, d / 2 + e];
  const [xi, zi] = [w / 2 - 0.05, d / 2 - 0.05];
  const y = 0.016;
  const Y = 0.05;
  p.color('#C4C9CC');
  p.quad([-x, y, z], [x, y, z], [xi, Y, zi], [-xi, Y, zi]);
  p.quad([x, y, -z], [-x, y, -z], [-xi, Y, -zi], [xi, Y, -zi]);
  p.quad([x, y, z], [x, y, -z], [xi, Y, -zi], [xi, Y, zi]);
  p.quad([-x, y, -z], [-x, y, z], [-xi, Y, zi], [-xi, Y, -zi]);
  p.color('#D6DADC');
  p.quad([-xi, Y, zi], [xi, Y, zi], [xi, Y, -zi], [-xi, Y, -zi]);
  p.color('#3A3D40');
  p.brick(0, Y, 0, 0.14, 0.028, 0.022);
}

/** Rebuild what stands in the trays of one hall. Null dishes = everything covered. */
export function counterFood(hero: Hero, dishes: Dishes | null): { food: THREE.BufferGeometry; lids: THREE.BufferGeometry } {
  const food = new Paint();
  const lids = new Paint();
  const c = hero.centre;
  const inv = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z);
  let k = 3;
  for (const m of hero.markersOf('well')) {
    const e = m.extras;
    const w = Number(e.w);
    const d = Number(e.d);
    const depth = Number(e.depth);
    if (depth < 0) continue; // the urns are always there
    const dish = dishes?.[e.slot as Slot];
    const R = rng(++k * 131);
    const M = new THREE.Matrix4().compose(m.position, m.quaternion, new THREE.Vector3(1, 1, 1));
    M.premultiply(inv);
    if (dish) {
      food.m.copy(M);
      fill(food, dish, w, d, depth || 0.05, R);
      if (dish.form !== 'flat' && dish.form !== 'ball' && dish.form !== 'bread' && dish.form !== 'crisp') {
        lids.m.copy(M);
        ladle(lids, w, R);
      }
    } else if (depth > 0) {
      lids.m.copy(M);
      lid(lids, w, d);
    }
  }
  return { food: food.geometry(), lids: lids.geometry() };
}

// ------------------------------------------------------------------------------------------------ the thali

type P2 = [number, number];

/** Rounded polygon through control points. */
function blob(pts: P2[], round: number, n = 5): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const ua = Math.min(round, Math.hypot(a[0] - p[0], a[1] - p[1]) * 0.45) / Math.hypot(a[0] - p[0], a[1] - p[1]);
    const ub = Math.min(round, Math.hypot(b[0] - p[0], b[1] - p[1]) * 0.45) / Math.hypot(b[0] - p[0], b[1] - p[1]);
    const s: P2 = [p[0] + (a[0] - p[0]) * ua, p[1] + (a[1] - p[1]) * ua];
    const e: P2 = [p[0] + (b[0] - p[0]) * ub, p[1] + (b[1] - p[1]) * ub];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      out.push([(1 - t) ** 2 * s[0] + 2 * t * (1 - t) * p[0] + t * t * e[0], (1 - t) ** 2 * s[1] + 2 * t * (1 - t) * p[1] + t * t * e[1]]);
    }
  }
  return out;
}

/** Plate-local layout, x to the right, y away from the eater, metres. */
const WELLS: P2[][] = [
  blob([[-0.15, -0.115], [0.15, -0.115], [0.165, 0.0], [-0.165, 0.0]], 0.06),
  blob([[-0.155, 0.02], [-0.06, 0.02], [-0.055, 0.112], [-0.12, 0.112]], 0.03),
  blob([[-0.04, 0.02], [0.04, 0.02], [0.038, 0.122], [-0.038, 0.122]], 0.03),
  blob([[0.06, 0.02], [0.155, 0.02], [0.12, 0.112], [0.055, 0.112]], 0.03),
];
const OUTLINE: Record<string, P2[]> = {
  round: blob([[-0.16, -0.14], [0.16, -0.14], [0.2, 0.0], [0.12, 0.14], [-0.12, 0.14], [-0.2, 0.0]], 0.09, 6),
  square: blob([[-0.185, -0.135], [0.185, -0.135], [0.185, 0.14], [-0.185, 0.14]], 0.035, 5),
};

export function plateGeometry(shape: 'round' | 'square'): THREE.BufferGeometry {
  const p = new Paint();
  p.color('#D3D7D9');
  const s = new THREE.Shape(OUTLINE[shape].map((q) => new THREE.Vector2(q[0], q[1])));
  for (const w of WELLS) s.holes.push(new THREE.Path(w.map((q) => new THREE.Vector2(q[0], q[1])).reverse()));
  const g = new THREE.ShapeGeometry(s, 1).toNonIndexed();
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i += 3) p.tri([a.getX(i), 0, -a.getY(i)], [a.getX(i + 1), 0, -a.getY(i + 1)], [a.getX(i + 2), 0, -a.getY(i + 2)]);
  g.dispose();
  const O = OUTLINE[shape];
  for (let i = 0; i < O.length; i++) {
    const [q, r] = [O[i], O[(i + 1) % O.length]];
    p.color('#EEF1F2');
    p.quad([q[0], -0.007, -q[1]], [r[0], -0.007, -r[1]], [r[0], 0.004, -r[1]], [q[0], 0.004, -q[1]]);
    p.color('#9BA1A5');
    p.tri([0, -0.024, 0], [r[0] * 0.95, -0.007, -r[1] * 0.95], [q[0] * 0.95, -0.007, -q[1] * 0.95]);
  }
  for (const w of WELLS) {
    const cx = w.reduce((t, q) => t + q[0], 0) / w.length;
    const cy = w.reduce((t, q) => t + q[1], 0) / w.length;
    const inner = w.map((q) => [cx + (q[0] - cx) * 0.86, cy + (q[1] - cy) * 0.86] as P2);
    for (let i = 0; i < w.length; i++) {
      const j = (i + 1) % w.length;
      p.color('#A9AFB3');
      p.quad([w[i][0], 0, -w[i][1]], [w[j][0], 0, -w[j][1]], [inner[j][0], -0.018, -inner[j][1]], [inner[i][0], -0.018, -inner[i][1]]);
      p.color('#C2C7CA');
      p.tri([cx, -0.018, -cy], [inner[i][0], -0.018, -inner[i][1]], [inner[j][0], -0.018, -inner[j][1]]);
    }
  }
  return p.geometry();
}

/** Where each slot lands on the plate: x, y (away from the eater), size. */
const SPOT: Record<Slot, [number, number, number]> = {
  rice: [-0.075, -0.062, 0.062],
  roti: [0.075, -0.055, 0.07],
  extra: [0.012, -0.072, 0.036],
  sabzi1: [-0.1, 0.064, 0.037],
  dal: [0.0, 0.07, 0.037],
  sabzi2: [0.1, 0.064, 0.037],
  curd: [-0.2, 0.09, 0.036],
  sweet: [0.2, 0.09, 0.036],
  salad: [-0.028, -0.088, 0.024],
  pickle: [0.012, 0.012, 0.014],
  crisp: [0.115, -0.02, 0.055],
  drink: [0.22, -0.03, 0.032],
};
const BOWL = new Set<Slot>(['curd', 'sweet', 'drink']);

/** The portions on the plate. `left` 0..1 = how much has not been eaten yet. */
export function portions(taken: [Slot, Dish, number][], left: number): THREE.BufferGeometry {
  const p = new Paint();
  let seed = 5;
  for (const [slot, dish, count] of taken) {
    const [x, y, r] = SPOT[slot];
    const R = rng(++seed * 77);
    const bits = dish.bits ?? dish.color;
    p.m.makeTranslation(x, 0, -y);
    if (BOWL.has(slot)) {
      const tall = slot === 'drink';
      const h = tall ? 0.085 : 0.035;
      p.color('#C9CED1');
      const r0 = tall ? r * 0.8 : r * 0.72;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const b = ((i + 1) / 12) * Math.PI * 2;
        const f = (q: number, rr: number, yy: number) => [Math.cos(q) * rr, yy, Math.sin(q) * rr];
        p.quad(f(b, r0, -0.018), f(a, r0, -0.018), f(a, r, h - 0.018), f(b, r, h - 0.018));
        p.quad(f(a, r0 * 0.96, -0.016), f(b, r0 * 0.96, -0.016), f(b, r * 0.95, h - 0.018), f(a, r * 0.95, h - 0.018));
      }
      if (left > 0.03) {
        p.color(dish.color);
        const lv = -0.015 + (h - 0.008) * left;
        p.drum(0, lv, 0, r * 0.88, 0, 12);
        if (dish.form === 'ball') for (let i = 0; i < 2; i++) p.color(dish.color, 0.95).lump((i - 0.5) * 0.028, lv, 0, 0.022, 0.024, i);
        else if (dish.bits) for (let i = 0; i < 6; i++) p.color(bits).lump((R() - 0.5) * r, lv, (R() - 0.5) * r, 0.006, 0.004, R());
      }
      continue;
    }
    if (left <= 0.03) {
      // the smear that is left behind
      p.color(dish.color, 0.75);
      if (dish.form === 'gravy' || dish.form === 'liquid') p.drum(0, -0.0172, 0, r * 0.6, 0, 9);
      continue;
    }
    const k = 0.35 + 0.65 * left;
    if (dish.form === 'flat') {
      const n = Math.max(1, Math.round(count * left));
      for (let i = 0; i < n; i++) {
        p.color(dish.color, 0.9 + R() * 0.15);
        p.drum(0.006 * (i % 2), -0.014 + i * 0.007, 0.004 * i, r * (left > 0.5 || i < n - 1 ? 1 : 0.72), 0.006, 14);
        for (let q = 0; q < 6; q++) {
          const a = R() * 6.3;
          p.color(bits, 0.8).drum(Math.cos(a) * r * 0.55 * R(), -0.008 + i * 0.007, Math.sin(a) * r * 0.55 * R(), 0.006 + R() * 0.005, 0.0008, 5);
        }
      }
    } else if (dish.form === 'rice' || dish.form === 'dry' || dish.form === 'noodle' || dish.form === 'salad') {
      p.color(dish.color);
      p.drum(0, -0.018, 0, r * k, 0.02 * k, 12, r * 0.72 * k);
      p.drum(0, -0.018 + 0.02 * k, 0, r * 0.72 * k, 0.012 * k, 10, r * 0.25 * k);
      for (let i = 0; i < 26; i++) {
        const a = R() * 6.3;
        const q = Math.sqrt(R()) * r * 0.82 * k;
        const y0 = -0.016 + 0.03 * k * (1 - q / (r * k));
        p.color(i % 3 ? dish.color : bits, 0.85 + R() * 0.3);
        if (dish.form === 'rice') p.brick(Math.cos(a) * q, y0, Math.sin(a) * q, 0.012, 0.004, 0.004, R() * 6);
        else if (dish.form === 'noodle') p.brick(Math.cos(a) * q, y0, Math.sin(a) * q, 0.04, 0.004, 0.004, R() * 6);
        else p.lump(Math.cos(a) * q, y0, Math.sin(a) * q, 0.009, 0.007, R() * 3);
      }
    } else if (dish.form === 'ball') {
      for (let i = 0; i < Math.ceil(3 * left); i++) {
        const a = i * 2.1;
        p.color(dish.color, 0.95);
        p.drum(Math.cos(a) * r * 0.5, -0.018, Math.sin(a) * r * 0.5, 0.017, 0.012, 8, 0.02);
        p.color(bits);
        p.drum(Math.cos(a) * r * 0.5, -0.006, Math.sin(a) * r * 0.5, 0.02, 0.009, 8, 0.009);
      }
    } else if (dish.form === 'crisp') {
      p.color(dish.color);
      if (/papad/i.test(dish.name)) p.drum(0, 0.012, 0, r * k, 0.002, 14);
      else for (let i = 0; i < 14 * left; i++) p.color(R() < 0.3 ? bits : dish.color).lump((R() - 0.5) * r * 1.3, 0.002 + R() * 0.01, (R() - 0.5) * r * 1.3, 0.012, 0.006, R());
    } else if (dish.form === 'bread') {
      for (let i = 0; i < Math.ceil(2 * left); i++) p.color(i ? bits : dish.color).brick(0, -0.012 + i * 0.013, 0, r * 1.5, 0.012, r * 1.4, 0.2 + i * 0.12);
    } else {
      p.color(dish.color);
      p.drum(0, -0.0178, 0, r * (0.7 + 0.3 * k), 0.012 * k, 14, r * 0.95 * (0.7 + 0.3 * k));
      for (let i = 0; i < 9; i++) p.color(i % 3 ? bits : '#4F7A2E').lump((R() - 0.5) * r * 1.2, -0.0178 + 0.011 * k, (R() - 0.5) * r * 1.2, i % 3 ? 0.009 : 0.004, 0.005, R() * 3);
    }
  }
  return p.geometry();
}
