// Plates for the Red Chillies table: one mesh with vertex colours per dish, built once.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DishKind } from './data';

const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 });
const cache = new Map<string, THREE.BufferGeometry>();

function part(g: THREE.BufferGeometry, colour: string, x = 0, y = 0, z = 0, ry = 0): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  flat.rotateY(ry).translate(x, y, z);
  const n = flat.getAttribute('position').count;
  const c = new THREE.Color(colour);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return flat;
}
const lathe = (pts: [number, number][], n = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const disc = (r: number, h: number, n = 24) => new THREE.CylinderGeometry(r, r, h, n);
const plate = (r = 0.135) => part(lathe([[0, 0.006], [r * 0.72, 0.006], [r, 0.02], [r + 0.003, 0.017], [r * 0.74, 0], [0, 0]]), '#f3f0e8');
const bowl = (x: number, z: number, r: number, fill: string) => [
  part(lathe([[0, 0], [r * 0.6, 0], [r, r * 0.75], [r * 0.94, r * 0.75], [r * 0.58, 0.008], [0, 0.008]]), '#c9ced2', x, 0.008, z),
  part(disc(r * 0.88, 0.004), fill, x, 0.008 + r * 0.56, z),
];

/** What disappears with every bite. */
function food(kind: DishKind): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  if (kind === 'naan') {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.4;
      const g = new THREE.CylinderGeometry(0.105, 0.108, 0.012, 14, 1, false, a - 0.7, 1.4);
      out.push(part(g, i % 2 ? '#e2b160' : '#ebc27a', Math.sin(a) * 0.012, 0.016 + i * 0.003, Math.cos(a) * 0.012));
    }
    for (let i = 0; i < 16; i++) out.push(part(disc(0.006 + (i % 3) * 0.003, 0.002, 7), i % 3 ? '#8a5a26' : '#4f7f2f', Math.sin(i * 2.4) * (0.02 + i * 0.0045), 0.033, Math.cos(i * 2.4) * (0.02 + i * 0.0045)));
  } else if (kind === 'soup') {
    out.push(part(disc(0.074, 0.006), '#7a3f1c', 0, 0.056, 0));
    for (let i = 0; i < 14; i++) out.push(part(new THREE.BoxGeometry(0.03, 0.003, 0.004), i % 2 ? '#e8c27a' : '#5f8f3a', Math.sin(i * 2.4) * 0.045, 0.061, Math.cos(i * 2.4) * 0.045, i));
  } else if (kind === 'rice') {
    out.push(part(new THREE.SphereGeometry(0.088, 18, 9, 0, 6.2832, 0, Math.PI / 2).scale(1, 0.52, 1), '#efe0b8', 0, 0.01, 0));
    for (let i = 0; i < 26; i++) {
      const r = 0.018 + (i % 7) * 0.009;
      out.push(part(new THREE.BoxGeometry(0.009, 0.007, 0.009), ['#d2522a', '#4f8f36', '#f0a83a'][i % 3], Math.sin(i * 2.4) * r, 0.012 + 0.0458 * Math.sqrt(Math.max(0, 1 - (r / 0.088) ** 2)), Math.cos(i * 2.4) * r, i));
    }
  } else if (kind === 'wrap') {
    for (const s of [-1, 1]) {
      out.push(part(new THREE.CylinderGeometry(0.026, 0.024, 0.15, 14).rotateX(Math.PI / 2), '#e6c08a', s * 0.034, 0.034, 0, s * 0.12));
      out.push(part(new THREE.CylinderGeometry(0.0265, 0.0265, 0.075, 14).rotateX(Math.PI / 2), '#f4f1ea', s * 0.038, 0.034, 0.036, s * 0.12));
      for (let i = 0; i < 4; i++) out.push(part(new THREE.BoxGeometry(0.012, 0.01, 0.01), ['#c0392b', '#4f8f36', '#b8763a', '#f3efe2'][i], s * 0.026 + (i % 2) * 0.014 - 0.007, 0.028 + (i >> 1) * 0.013, -0.076));
    }
  } else {
    const c = kind === 'tikka' ? ['#d9772a', '#c4581d'] : ['#a8451c', '#8f3416'];
    for (let i = 0; i < 8; i++) {
      const r = i ? 0.052 : 0;
      out.push(part(new THREE.IcosahedronGeometry(0.021, 1).scale(1.1, 0.75, 0.9), c[i % 2], Math.sin(i * 0.9) * r, 0.026, Math.cos(i * 0.9) * r, i));
    }
    if (kind === 'tikka') for (let i = 0; i < 6; i++) out.push(part(new THREE.TorusGeometry(0.016, 0.003, 5, 14).rotateX(Math.PI / 2), '#e6c3da', 0.075 * Math.sin(i * 1.05 + 0.5), 0.02, 0.075 * Math.cos(i * 1.05 + 0.5)));
  }
  return out;
}

function base(kind: DishKind): THREE.BufferGeometry[] {
  if (kind === 'soup') return [part(lathe([[0, 0.012], [0.05, 0.014], [0.086, 0.07], [0.09, 0.07], [0.056, 0.004], [0, 0]]), '#f6f3ec'), plate(0.11)];
  if (kind === 'curry') return [plate(0.135), part(lathe([[0, 0.012], [0.07, 0.012], [0.092, 0.034], [0.088, 0.034], [0.066, 0.018], [0, 0.018]]), '#b7bdc2'), part(disc(0.08, 0.003), '#b04a1a', 0, 0.022, 0)];
  if (kind === 'naan') return [plate(0.14), ...bowl(0.19, -0.02, 0.045, '#b9502a')];
  if (kind === 'tikka') return [plate(0.14), ...bowl(0.18, -0.03, 0.034, '#4f8a3c')];
  return [plate(0.14)];
}

function geometry(key: string, make: () => THREE.BufferGeometry[]): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = mergeGeometries(make())!;
    cache.set(key, g);
  }
  return g;
}

export interface Dish {
  group: THREE.Group;
  /** 1 = full, 0 = eaten */
  left(k: number): void;
}

export function makeDish(kind: DishKind): Dish {
  const group = new THREE.Group();
  group.name = `shops_dish_${kind}`;
  const f = new THREE.Mesh(geometry('food:' + kind, () => food(kind)), mat);
  const p = new THREE.Mesh(
    geometry('base:' + kind, () => [
      ...base(kind),
      // steel glass of water and a spoon
      part(lathe([[0, 0.004], [0.024, 0.004], [0.031, 0.1], [0.029, 0.1], [0.022, 0.008], [0, 0.008]], 16), '#c3c9cd', -0.19, 0, 0.07),
      part(new THREE.BoxGeometry(0.012, 0.003, 0.12), '#c3c9cd', 0.165, 0.004, 0.07),
    ]),
    mat,
  );
  f.castShadow = p.castShadow = false;
  group.add(p, f);
  return {
    group,
    left(k) {
      f.visible = k > 0.01;
      f.scale.setScalar(0.45 + 0.55 * k);
    },
  };
}
