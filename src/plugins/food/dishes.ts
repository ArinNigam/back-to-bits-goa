// The food itself, twice: a small vertex-coloured model to hold in the hand, and a flat drawing for
// the order sheet and the menu boards. Everything is made from primitives, no assets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type DishKind =
  | 'pav' | 'omelette' | 'bhurji' | 'toast' | 'samosa' | 'chai' | 'roll' | 'maggi' | 'shake' | 'coldcoffee' | 'momos'
  | 'fries' | 'burger' | 'sandwich' | 'puff' | 'icedtea' | 'dosa' | 'paratha' | 'sub' | 'cone' | 'conechoco' | 'conemango'
  | 'pizza' | 'lava' | 'cola';

const BUN = '#d9984e';
const BUN_D = '#b8742f';
const EGG = '#f2c23c';
const STEEL = '#c3c8cc';

class Kit {
  private parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    const s = g.index ? g.toNonIndexed() : g;
    s.deleteAttribute('uv');
    s.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    const c = new THREE.Color(color);
    const n = s.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    s.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.parts.push(s);
    return this;
  }
  cyl(c: string, r0: number, r1: number, h: number, x = 0, y = 0, z = 0, seg = 14, rx = 0, ry = 0, rz = 0): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), c, x, y + (rx || rz ? 0 : h / 2), z, rx, ry, rz);
  }
  box(c: string, w: number, h: number, d: number, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0): this {
    return this.add(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, rx, ry, rz);
  }
  dome(c: string, r: number, sy: number, x = 0, y = 0, z = 0, sx = 1): this {
    const g = new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    g.scale(sx, sy, 1);
    return this.add(g, c, x, y, z);
  }
  plate(r = 0.12): this {
    return this.cyl(STEEL, r * 0.8, r, 0.014, 0, 0, 0, 20).cyl('#aab0b5', r * 0.78, r * 0.78, 0.002, 0, 0.0135, 0, 20);
  }
  glass(fill: string, top = fill, straw = '#d8343a', h = 0.15): this {
    this.cyl(fill, 0.03, 0.041, h, 0, 0, 0, 14).cyl(top, 0.041, 0.042, 0.012, 0, h, 0, 14);
    return straw ? this.cyl(straw, 0.004, 0.004, 0.13, 0.012, h + 0.03, 0, 5, 0, 0, -0.18) : this;
  }
  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts)!;
    g.computeBoundingSphere();
    return g;
  }
}

function pav(k: Kit, x: number, z: number, fill: string, y = 0.015): void {
  k.box(BUN, 0.085, 0.024, 0.085, x, y, z).box(fill, 0.09, 0.016, 0.09, x, y + 0.024, z).box(BUN_D, 0.084, 0.022, 0.084, x, y + 0.04, z).dome(BUN_D, 0.042, 0.4, x, y + 0.062, z);
}

const MODEL: Record<DishKind, (k: Kit) => void> = {
  pav: (k) => {
    k.plate();
    pav(k, -0.035, 0, '#c98a22');
    k.cyl('#3f7f2c', 0.022, 0.022, 0.012, 0.055, 0.015, 0.04, 10).cyl('#4c8a34', 0.008, 0.002, 0.07, 0.06, 0.024, -0.03, 6, 1.4, 0.5);
  },
  omelette: (k) => {
    k.plate(0.13);
    k.box(EGG, 0.12, 0.012, 0.1, 0.02, 0.015, 0, 0.2).box('#e3a92f', 0.09, 0.012, 0.09, 0.025, 0.027, 0.005, -0.1).box('#fff0b0', 0.05, 0.006, 0.05, 0.03, 0.039, 0, 0.6);
    pav(k, -0.062, 0.03, EGG);
    for (let i = 0; i < 6; i++) k.box(i % 2 ? '#4f8a35' : '#c23a2a', 0.01, 0.004, 0.008, 0.0 + (i % 3) * 0.028, 0.04, -0.03 + i * 0.012, i);
  },
  bhurji: (k) => {
    k.plate(0.13);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const r = 0.012 * Math.sqrt(i);
      k.box(['#f0bd3a', '#e2a02c', '#f6d05e', '#c8452b'][i % 4], 0.022, 0.016, 0.018, 0.035 + Math.cos(a) * r, 0.015 + 0.018 * (1 - r / 0.06), Math.sin(a) * r, a);
    }
    pav(k, -0.07, 0.0, '#e8c58c');
  },
  toast: (k) => {
    k.plate(0.12);
    k.box('#d99a3c', 0.1, 0.018, 0.045, 0, 0.015, -0.03, 0.1).box('#e2a94a', 0.1, 0.018, 0.045, 0.005, 0.015, 0.03, -0.08).box('#c9832c', 0.1, 0.018, 0.045, 0, 0.033, 0, 0.5);
    k.cyl('#c22a22', 0.018, 0.018, 0.008, 0.075, 0.015, 0.05, 10);
  },
  samosa: (k) => {
    k.plate(0.11);
    for (const [x, z, r] of [[-0.03, 0, 0.3], [0.04, -0.02, 1.5]]) k.add(new THREE.ConeGeometry(0.042, 0.065, 3), '#cf8f3e', x, 0.047, z, 0, r, 0);
    k.cyl('#3f7f2c', 0.018, 0.018, 0.008, 0.02, 0.015, 0.06, 10);
  },
  chai: (k) => {
    k.cyl('#e7ded0', 0.024, 0.032, 0.075, 0, 0, 0, 14).cyl('#b0713d', 0.03, 0.03, 0.003, 0, 0.0745, 0, 14);
  },
  roll: (k) => {
    k.cyl('#e4c48b', 0.026, 0.03, 0.17, 0, 0, 0, 10).cyl('#f4f1ea', 0.029, 0.033, 0.1, 0, -0.004, 0, 10).cyl('#c0352a', 0.0335, 0.0335, 0.012, 0, 0.06, 0, 10);
    for (let i = 0; i < 7; i++) k.box(['#a45a2c', '#5e9a3a', '#d64a32'][i % 3], 0.014, 0.014, 0.012, Math.cos(i * 1.8) * 0.014, 0.166, Math.sin(i * 1.8) * 0.014, i);
  },
  maggi: (k) => {
    k.cyl('#f3efe6', 0.05, 0.085, 0.045, 0, 0, 0, 18).cyl('#e6b13a', 0.078, 0.078, 0.004, 0, 0.042, 0, 18);
    for (let i = 0; i < 14; i++) k.add(new THREE.TorusGeometry(0.016 + (i % 3) * 0.006, 0.0035, 4, 9, 4.4), i % 3 ? '#f0c04a' : '#dea22e', Math.cos(i * 2.4) * 0.01 * Math.sqrt(i) * 1.5, 0.05 + (i % 2) * 0.004, Math.sin(i * 2.4) * 0.01 * Math.sqrt(i) * 1.5, Math.PI / 2 + (i % 5) * 0.12, 0, i);
    for (let i = 0; i < 5; i++) k.box(i % 2 ? '#4f8a35' : '#d8552f', 0.01, 0.006, 0.01, Math.cos(i * 1.4) * 0.04, 0.056, Math.sin(i * 1.4) * 0.04, i);
    k.cyl(STEEL, 0.003, 0.003, 0.12, 0.07, 0.075, 0.02, 5, 0, 0, -0.9);
  },
  shake: (k) => {
    k.glass('#8a6a58', '#f4ece2', '#2b2b2e', 0.16);
    k.cyl('#241d1b', 0.022, 0.022, 0.008, -0.01, 0.17, 0.006, 12, 0.4).dome('#f7f0e6', 0.03, 0.6, 0, 0.168, 0);
  },
  coldcoffee: (k) => void k.glass('#b98a5c', '#e9d7bd', '#d8343a', 0.15),
  icedtea: (k) => void k.glass('#c9762a', '#d98f3c', '#f4f1ea', 0.15).cyl('#f0d23c', 0.02, 0.02, 0.005, 0.034, 0.158, 0, 12, 0, 0, 1.3),
  cola: (k) => void k.cyl('#c4212a', 0.034, 0.042, 0.13, 0, 0, 0, 14).cyl('#f4f1ea', 0.044, 0.044, 0.008, 0, 0.13, 0, 14).cyl('#f4f1ea', 0.004, 0.004, 0.1, 0.01, 0.17, 0, 5, 0, 0, -0.15),
  momos: (k) => {
    k.plate(0.12);
    for (let i = 0; i < 6; i++) k.dome('#f1e8d8', 0.028, 0.95, Math.cos((i * Math.PI) / 3) * 0.058, 0.015, Math.sin((i * Math.PI) / 3) * 0.058);
    k.cyl('#c8321f', 0.022, 0.025, 0.016, 0, 0.015, 0, 12);
  },
  fries: (k) => {
    k.box('#c4212a', 0.085, 0.07, 0.045, 0, 0, 0);
    for (let i = 0; i < 16; i++) k.box(i % 3 ? '#efc04a' : '#e0a636', 0.009, 0.075, 0.009, -0.034 + (i % 8) * 0.0097, 0.04 + (i % 5) * 0.007, i < 8 ? -0.01 : 0.01, i, (i % 3) * 0.05, ((i % 4) - 1.5) * 0.07);
    k.box('#f6d96a', 0.06, 0.006, 0.03, 0, 0.1, 0);
  },
  burger: (k) => {
    k.plate(0.1);
    k.cyl(BUN, 0.05, 0.052, 0.02, 0, 0.015, 0, 16).cyl('#5f9a3a', 0.058, 0.058, 0.006, 0, 0.035, 0, 9).cyl('#7a4424', 0.052, 0.052, 0.018, 0, 0.041, 0, 16).box('#f3c33a', 0.082, 0.004, 0.082, 0, 0.059, 0, 0.4).dome(BUN_D, 0.054, 0.75, 0, 0.063, 0);
  },
  sandwich: (k) => {
    k.plate(0.12);
    for (const s of [-1, 1]) {
      k.box('#d8a558', 0.09, 0.014, 0.05, 0, 0.015, s * 0.03, s * 0.08).box('#5f9a3a', 0.092, 0.006, 0.052, 0, 0.029, s * 0.03, s * 0.08).box('#f3c33a', 0.09, 0.005, 0.05, 0, 0.035, s * 0.03, s * 0.08).box('#c98f42', 0.09, 0.014, 0.05, 0, 0.04, s * 0.03, s * 0.08);
      for (let i = -1; i < 2; i++) k.box('#7d4c1e', 0.006, 0.002, 0.05, i * 0.025, 0.054, s * 0.03, s * 0.08);
    }
  },
  puff: (k) => void k.box('#f1ece0', 0.13, 0.002, 0.11, 0, 0, 0, 0.1).box('#d39a4a', 0.1, 0.018, 0.07, 0, 0.002, 0).box('#c4822f', 0.096, 0.012, 0.066, 0, 0.02, 0).box('#a9651f', 0.088, 0.008, 0.058, 0, 0.032, 0),
  dosa: (k) => {
    k.box('#e7b32c', 0.3, 0.012, 0.17, 0, 0, 0).cyl('#cf8f38', 0.026, 0.026, 0.33, 0, 0.038, -0.015, 12, 0, 0, Math.PI / 2).cyl('#b9742a', 0.0265, 0.0265, 0.05, 0.06, 0.038, -0.015, 12, 0, 0, Math.PI / 2);
    k.cyl(STEEL, 0.024, 0.028, 0.022, -0.09, 0.012, 0.055, 12).cyl('#c4622a', 0.025, 0.025, 0.002, -0.09, 0.032, 0.055, 12).cyl(STEEL, 0.024, 0.028, 0.022, -0.03, 0.012, 0.055, 12).cyl('#efeadb', 0.025, 0.025, 0.002, -0.03, 0.032, 0.055, 12);
  },
  paratha: (k) => {
    k.plate(0.13);
    k.cyl('#d2a055', 0.092, 0.092, 0.008, 0, 0.015, 0, 20).cyl('#dcae66', 0.088, 0.088, 0.006, 0.006, 0.023, 0.004, 20);
    for (let i = 0; i < 7; i++) k.cyl('#94591f', 0.011, 0.011, 0.002, Math.cos(i * 2.4) * 0.05, 0.029, Math.sin(i * 2.4) * 0.05, 7);
    k.box('#fff2b8', 0.022, 0.012, 0.022, 0, 0.03, 0, 0.4);
  },
  sub: (k) => {
    k.box('#f3efe6', 0.2, 0.003, 0.11, 0, 0, 0).cyl(BUN, 0.032, 0.032, 0.19, 0, 0.026, 0, 10, 0, 0, Math.PI / 2).box('#5f9a3a', 0.185, 0.008, 0.078, 0, 0.032, 0).box('#c8402c', 0.17, 0.007, 0.07, 0, 0.04, 0).box('#f3e3b2', 0.175, 0.005, 0.072, 0, 0.047, 0).cyl(BUN_D, 0.033, 0.033, 0.19, 0, 0.058, 0, 10, 0, 0, Math.PI / 2);
  },
  cone: (k) => cone(k, '#e8b45c'),
  conechoco: (k) => cone(k, '#5a3524'),
  conemango: (k) => cone(k, '#f3a81f'),
  pizza: (k) => {
    k.box('#e9e4da', 0.3, 0.02, 0.3, 0, 0, 0).box('#1d5f9c', 0.3, 0.004, 0.3, 0, -0.004, 0).box('#e9e4da', 0.3, 0.3, 0.006, 0, 0.0, -0.17, 0, -0.35).box('#c4212a', 0.2, 0.05, 0.004, 0, 0.13, -0.168, 0, -0.35);
    k.cyl('#c98c42', 0.135, 0.135, 0.016, 0, 0.02, 0, 24).cyl('#f0c24c', 0.12, 0.12, 0.004, 0, 0.036, 0, 24);
    for (let i = 0; i < 14; i++) k.cyl(['#b5321f', '#4c8a34', '#f5efe0'][i % 3], 0.014, 0.014, 0.004, Math.cos(i * 2.4) * 0.028 * Math.sqrt(i), 0.039, Math.sin(i * 2.4) * 0.028 * Math.sqrt(i), 9);
  },
  lava: (k) => void k.plate(0.09).cyl('#4a2a1c', 0.042, 0.034, 0.045, 0, 0.015, 0, 14).cyl('#7a3c1c', 0.018, 0.018, 0.003, 0, 0.059, 0, 10).box('#7a3c1c', 0.012, 0.03, 0.006, 0.036, 0.03, 0, 0, 0, 0.2),
};

function cone(k: Kit, c: string): void {
  k.cyl('#d9a458', 0.008, 0.032, 0.11, 0, 0, 0, 12).cyl('#c48c42', 0.034, 0.034, 0.01, 0, 0.1, 0, 12).add(new THREE.SphereGeometry(0.038, 12, 8), c, 0, 0.138, 0);
}

const geoCache = new Map<DishKind, THREE.BufferGeometry>();
let material: THREE.MeshStandardMaterial | null = null;

export function dishMesh(kind: DishKind): THREE.Mesh {
  let g = geoCache.get(kind);
  if (!g) {
    const k = new Kit();
    MODEL[kind](k);
    g = k.done();
    geoCache.set(kind, g);
  }
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, flatShading: false });
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  return m;
}

/** Carried upright on a palm (plates, bowls, boxes) or gripped (cups, rolls, cones)? */
export function gripped(kind: DishKind): boolean {
  return ['chai', 'roll', 'shake', 'coldcoffee', 'icedtea', 'cola', 'cone', 'conechoco', 'conemango', 'fries'].includes(kind);
}

// ------------------------------------------------------------------------------------------ drawings
type Ctx = CanvasRenderingContext2D;

function blob(c: Ctx, col: string, x: number, y: number, rx: number, ry: number, rot = 0): void {
  c.fillStyle = col;
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, 7);
  c.fill();
}
function rect(c: Ctx, col: string, x: number, y: number, w: number, h: number, r = 0): void {
  c.fillStyle = col;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

/** Draws the dish centred on (x, y); s = half size in pixels. */
export function drawDish(c: Ctx, kind: DishKind, x: number, y: number, s: number): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  const plate = () => {
    blob(c, 'rgba(0,0,0,.18)', 0, 0.5, 0.98, 0.3);
    blob(c, '#d5dade', 0, 0.42, 0.95, 0.3);
    blob(c, '#b4babf', 0, 0.4, 0.74, 0.21);
  };
  const bun = (bx: number, by: number, w: number, fill: string) => {
    rect(c, BUN, bx - w, by + 0.1, w * 2, 0.26, 0.08);
    rect(c, fill, bx - w * 1.08, by - 0.03, w * 2.16, 0.17, 0.06);
    c.fillStyle = BUN_D;
    c.beginPath();
    c.ellipse(bx, by, w, 0.42, 0, Math.PI, 0);
    c.fill();
    blob(c, 'rgba(255,240,200,.5)', bx - w * 0.3, by - 0.24, w * 0.3, 0.07, -0.3);
  };
  const cup = (fill: string, top: string, straw: string) => {
    if (straw) {
      c.strokeStyle = straw;
      c.lineWidth = 0.09;
      c.beginPath();
      c.moveTo(0.05, -0.4);
      c.lineTo(0.28, -1);
      c.stroke();
    }
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(-0.42, -0.6);
    c.lineTo(0.42, -0.6);
    c.lineTo(0.3, 0.8);
    c.lineTo(-0.3, 0.8);
    c.fill();
    blob(c, top, 0, -0.6, 0.42, 0.13);
    rect(c, 'rgba(255,255,255,.28)', -0.27, -0.4, 0.09, 1, 0.04);
  };
  const scoop = (col: string) => {
    c.fillStyle = '#d9a458';
    c.beginPath();
    c.moveTo(-0.36, 0);
    c.lineTo(0.36, 0);
    c.lineTo(0, 0.98);
    c.fill();
    c.strokeStyle = '#b57f38';
    c.lineWidth = 0.04;
    c.beginPath();
    for (const q of [-0.18, 0.02, 0.2]) {
      c.moveTo(q - 0.12, 0.05);
      c.lineTo(q + 0.08, 0.5);
      c.moveTo(q + 0.14, 0.05);
      c.lineTo(q - 0.08, 0.5);
    }
    c.stroke();
    blob(c, col, 0, -0.32, 0.46, 0.44);
    blob(c, 'rgba(255,255,255,.35)', -0.16, -0.5, 0.12, 0.09, -0.5);
  };
  switch (kind) {
    case 'pav':
      plate();
      bun(-0.12, 0.02, 0.46, '#e0a129');
      blob(c, '#3f7f2c', 0.6, 0.28, 0.2, 0.09);
      break;
    case 'omelette':
      plate();
      blob(c, EGG, 0.2, 0.22, 0.58, 0.2, -0.1);
      blob(c, '#ffe590', 0.3, 0.14, 0.3, 0.09, -0.1);
      for (let i = 0; i < 5; i++) blob(c, i % 2 ? '#4f8a35' : '#c23a2a', 0.02 + i * 0.14, 0.2 - (i % 2) * 0.1, 0.045, 0.03);
      bun(-0.42, 0.04, 0.34, EGG);
      break;
    case 'bhurji':
      plate();
      for (let i = 0; i < 22; i++) blob(c, ['#f0bd3a', '#e2a02c', '#f6d05e', '#c8452b'][i % 4], 0.25 + Math.cos(i * 2.4) * 0.09 * Math.sqrt(i), 0.16 + Math.sin(i * 2.4) * 0.05 * Math.sqrt(i), 0.11, 0.08, i);
      bun(-0.5, 0.04, 0.32, '#e8c58c');
      break;
    case 'toast':
      plate();
      for (const [a, b, r] of [[-0.25, 0.22, -0.2], [0.25, 0.2, 0.15], [0, -0.02, -0.05]]) {
        c.save();
        c.translate(a, b);
        c.rotate(r);
        rect(c, '#b8742f', -0.42, -0.16, 0.84, 0.34, 0.08);
        rect(c, '#e8b14e', -0.38, -0.16, 0.76, 0.25, 0.07);
        c.restore();
      }
      break;
    case 'samosa':
      plate();
      for (const a of [-0.32, 0.34]) {
        c.fillStyle = a < 0 ? '#cf8f3e' : '#dc9f4c';
        c.beginPath();
        c.moveTo(a, -0.5);
        c.quadraticCurveTo(a + 0.34, 0, a + 0.4, 0.36);
        c.lineTo(a - 0.4, 0.36);
        c.quadraticCurveTo(a - 0.3, 0, a, -0.5);
        c.fill();
      }
      break;
    case 'chai':
      cup('#eee4d4', '#a9683a', '');
      break;
    case 'shake':
      cup('#8a6a58', '#f4ece2', '#2b2b2e');
      blob(c, '#f7f0e6', 0, -0.68, 0.34, 0.2);
      blob(c, '#241d1b', -0.1, -0.78, 0.2, 0.12, -0.3);
      break;
    case 'coldcoffee':
      cup('#b98a5c', '#ecdcc4', '#d8343a');
      break;
    case 'icedtea':
      cup('#c9762a', '#dc9440', '#f4f1ea');
      blob(c, '#f0d23c', 0.4, -0.62, 0.17, 0.2);
      break;
    case 'cola':
      cup('#c4212a', '#f4f1ea', '#f4f1ea');
      break;
    case 'roll':
      c.rotate(0.5);
      rect(c, '#e4c48b', -0.3, -0.9, 0.6, 1.2, 0.2);
      for (let i = 0; i < 7; i++) blob(c, ['#a45a2c', '#5e9a3a', '#d64a32'][i % 3], -0.2 + (i % 4) * 0.13, -0.86 + (i % 2) * 0.09, 0.09, 0.07);
      rect(c, '#f6f2ea', -0.34, -0.25, 0.68, 1.15, 0.1);
      rect(c, '#c0352a', -0.34, 0.1, 0.68, 0.14);
      break;
    case 'maggi':
      blob(c, '#eac046', 0, -0.05, 0.82, 0.32);
      c.lineWidth = 0.055;
      for (let i = 0; i < 12; i++) {
        c.strokeStyle = i % 3 ? '#f7d472' : '#d6982a';
        c.beginPath();
        c.arc(-0.55 + (i % 6) * 0.21, -0.12 + (i > 5 ? 0.14 : 0), 0.12, i, i + 4.2);
        c.stroke();
      }
      for (let i = 0; i < 5; i++) blob(c, i % 2 ? '#4f8a35' : '#d8552f', -0.4 + i * 0.2, -0.12 + (i % 2) * 0.12, 0.05, 0.035);
      c.fillStyle = '#f3efe6';
      c.beginPath();
      c.moveTo(-0.88, 0);
      c.quadraticCurveTo(-0.7, 0.8, -0.35, 0.82);
      c.lineTo(0.35, 0.82);
      c.quadraticCurveTo(0.7, 0.8, 0.88, 0);
      c.quadraticCurveTo(0, 0.52, -0.88, 0);
      c.fill();
      break;
    case 'momos':
      plate();
      for (const [a, b] of [[-0.45, 0.16], [0, 0.05], [0.45, 0.16], [-0.22, 0.32], [0.24, 0.32]]) {
        blob(c, '#f4ecdd', a, b, 0.25, 0.2);
        c.strokeStyle = '#cbbd9f';
        c.lineWidth = 0.025;
        c.beginPath();
        for (let i = -1; i < 2; i++) {
          c.moveTo(a, b - 0.18);
          c.lineTo(a + i * 0.12, b + 0.02);
        }
        c.stroke();
      }
      break;
    case 'fries':
      for (let i = 0; i < 9; i++) {
        c.save();
        c.translate(-0.4 + i * 0.1, 0.1);
        c.rotate((i - 4) * 0.07);
        rect(c, i % 2 ? '#efc04a' : '#dfa331', -0.055, -0.85 + (i % 3) * 0.1, 0.11, 0.9);
        c.restore();
      }
      c.fillStyle = '#c4212a';
      c.beginPath();
      c.moveTo(-0.55, -0.12);
      c.quadraticCurveTo(0, 0.18, 0.55, -0.12);
      c.lineTo(0.42, 0.88);
      c.lineTo(-0.42, 0.88);
      c.fill();
      break;
    case 'burger':
      rect(c, BUN, -0.72, 0.38, 1.44, 0.34, 0.14);
      rect(c, '#7a4424', -0.74, 0.16, 1.48, 0.24, 0.1);
      rect(c, '#f3c33a', -0.7, 0.08, 1.4, 0.11);
      rect(c, '#5f9a3a', -0.8, -0.03, 1.6, 0.13, 0.06);
      c.fillStyle = BUN_D;
      c.beginPath();
      c.ellipse(0, 0, 0.74, 0.62, 0, Math.PI, 0);
      c.fill();
      for (let i = 0; i < 6; i++) blob(c, '#f6e4b8', -0.4 + i * 0.16, -0.36 - (i % 2) * 0.1, 0.045, 0.028);
      break;
    case 'sandwich':
      plate();
      for (const [a, col] of [[0.18, '#c98f42'], [0.06, '#5f9a3a'], [-0.01, '#f3c33a'], [-0.18, '#dba758']] as const) rect(c, col, -0.6, a, 1.2, 0.18, 0.05);
      c.fillStyle = '#7d4c1e';
      for (let i = 0; i < 4; i++) c.fillRect(-0.42 + i * 0.27, -0.17, 0.05, 0.14);
      break;
    case 'puff':
      rect(c, '#f1ece0', -0.85, 0.3, 1.7, 0.3, 0.05);
      ['#d39a4a', '#c4822f', '#d9a352', '#b5702a'].forEach((col, i) => rect(c, col, -0.68 + i * 0.03, 0.24 - i * 0.16, 1.36 - i * 0.06, 0.2, 0.08));
      break;
    case 'dosa':
      rect(c, '#c98f14', -0.98, 0.1, 1.96, 0.48, 0.1);
      rect(c, '#e9b72f', -0.92, 0.08, 1.84, 0.4, 0.08);
      c.save();
      c.rotate(-0.08);
      rect(c, '#b9742a', -0.98, -0.28, 1.96, 0.42, 0.2);
      rect(c, '#d99b45', -0.96, -0.28, 1.92, 0.3, 0.15);
      c.restore();
      blob(c, '#d5dade', -0.5, 0.38, 0.2, 0.1);
      blob(c, '#c4622a', -0.5, 0.36, 0.15, 0.065);
      blob(c, '#d5dade', 0, 0.38, 0.2, 0.1);
      blob(c, '#f1ecdf', 0, 0.36, 0.15, 0.065);
      break;
    case 'paratha':
      plate();
      blob(c, '#b9833a', 0, 0.2, 0.7, 0.24);
      blob(c, '#dcae66', 0, 0.14, 0.68, 0.23);
      for (let i = 0; i < 7; i++) blob(c, '#94591f', Math.cos(i * 2.4) * 0.42, 0.14 + Math.sin(i * 2.4) * 0.13, 0.08, 0.035);
      rect(c, '#fff2b8', -0.1, 0.02, 0.2, 0.13, 0.03);
      break;
    case 'sub':
      c.rotate(-0.12);
      rect(c, '#f3efe6', -0.98, 0.18, 1.96, 0.36, 0.06);
      rect(c, BUN, -0.92, 0.06, 1.84, 0.32, 0.16);
      rect(c, '#5f9a3a', -0.94, -0.03, 1.88, 0.14, 0.06);
      rect(c, '#c8402c', -0.84, -0.1, 1.68, 0.11, 0.05);
      rect(c, '#f3e3b2', -0.88, -0.16, 1.76, 0.09, 0.04);
      rect(c, BUN_D, -0.92, -0.5, 1.84, 0.37, 0.2);
      for (let i = 0; i < 4; i++) rect(c, '#e2ac62', -0.62 + i * 0.36, -0.46, 0.14, 0.13, 0.05);
      break;
    case 'cone':
      scoop('#eab860');
      break;
    case 'conechoco':
      scoop('#5a3524');
      break;
    case 'conemango':
      scoop('#f3a81f');
      break;
    case 'pizza':
      blob(c, '#c98c42', 0, 0, 0.92, 0.92);
      blob(c, '#c5402a', 0, 0, 0.8, 0.8);
      blob(c, '#f2c752', 0, 0, 0.76, 0.76);
      for (let i = 1; i < 14; i++) blob(c, ['#b5321f', '#4c8a34', '#f5efe0'][i % 3], Math.cos(i * 2.4) * 0.18 * Math.sqrt(i), Math.sin(i * 2.4) * 0.18 * Math.sqrt(i), 0.1, 0.1);
      c.strokeStyle = 'rgba(120,60,20,.45)';
      c.lineWidth = 0.03;
      c.beginPath();
      for (let i = 0; i < 4; i++) {
        c.moveTo(Math.cos((i * Math.PI) / 4) * 0.9, Math.sin((i * Math.PI) / 4) * 0.9);
        c.lineTo(-Math.cos((i * Math.PI) / 4) * 0.9, -Math.sin((i * Math.PI) / 4) * 0.9);
      }
      c.stroke();
      break;
    case 'lava':
      plate();
      c.fillStyle = '#4a2a1c';
      c.beginPath();
      c.moveTo(-0.36, -0.42);
      c.lineTo(0.36, -0.42);
      c.lineTo(0.48, 0.32);
      c.lineTo(-0.48, 0.32);
      c.fill();
      blob(c, '#5f3825', 0, -0.42, 0.36, 0.13);
      blob(c, '#9a4a1e', 0.05, -0.4, 0.2, 0.07);
      rect(c, '#9a4a1e', 0.1, -0.4, 0.11, 0.5, 0.05);
      break;
  }
  c.restore();
}
