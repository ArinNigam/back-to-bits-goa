// Room numbers and direction boards of the C wing: every MK_board of a model is drawn into one texture and
// one mesh, so forty boards cost one draw call.
import * as THREE from 'three';
import type { Hero, Marker } from '../../world/hero';

const W = 2048;
const PAD = 4;

interface Slot {
  m: Marker;
  px: number;
  w: number;
  h: number;
  x: number;
  y: number;
}

function draw(c: CanvasRenderingContext2D, s: Slot): void {
  const e = s.m.extras;
  const bg = String(e.bg ?? '#f3efe4');
  const fg = String(e.fg ?? '#2b2f2d');
  const lines = String(e.text ?? '').split('|');
  c.fillStyle = bg;
  c.fillRect(s.x - PAD / 2, s.y - PAD / 2, s.w + PAD, s.h + PAD);
  c.strokeStyle = String(e.border ?? '#6b5a4e');
  const lw = Math.max(2, s.h * 0.025);
  c.lineWidth = lw;
  c.strokeRect(s.x + lw * 1.5, s.y + lw * 1.5, s.w - lw * 3, s.h - lw * 3);
  c.fillStyle = fg;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const row = (s.h - lw * 6) / lines.length;
  let size = row * 0.78;
  const font = (px: number) => `600 ${px}px "Helvetica Neue", Arial, sans-serif`;
  c.font = font(size);
  const widest = Math.max(...lines.map((l) => c.measureText(l).width));
  const room = s.w - lw * 10;
  if (widest > room) size *= room / widest;
  c.font = font(size);
  lines.forEach((l, i) => c.fillText(l, s.x + s.w / 2, s.y + lw * 3 + row * (i + 0.54)));
}

export function buildBoards(hero: Hero): THREE.Mesh | null {
  const list = hero.markersOf('board');
  if (!list.length) return null;
  const slots: Slot[] = list.map((m) => {
    const w = Number(m.extras.w);
    const h = Number(m.extras.h);
    const px = Math.min(260, 980 / w);
    return { m, px, w: Math.round(w * px), h: Math.round(h * px), x: 0, y: 0 };
  });
  slots.sort((a, b) => b.h - a.h);
  let x = PAD;
  let y = PAD;
  let row = 0;
  for (const s of slots) {
    if (x + s.w + PAD > W) {
      x = PAD;
      y += row + PAD * 2;
      row = 0;
    }
    s.x = x;
    s.y = y;
    x += s.w + PAD * 2;
    row = Math.max(row, s.h);
  }
  const H = THREE.MathUtils.ceilPowerOfTwo(y + row + PAD);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const s of slots) {
    draw(c, s);
    const nx = Math.sin(s.m.heading);
    const nz = Math.cos(s.m.heading);
    const hw = Number(s.m.extras.w) / 2;
    const hh = Number(s.m.extras.h) / 2;
    const p = s.m.position;
    const k = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      // the reader's right is (nz, -nx)
      pos.push(p.x + nz * hw * a, p.y + hh * b, p.z - nx * hw * a);
      nor.push(nx, 0, nz);
      uv.push((s.x + (s.w * (a + 1)) / 2) / W, 1 - (s.y + (s.h * (1 - b)) / 2) / H);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = `${hero.id}:boards`;
  mesh.receiveShadow = true;
  return mesh;
}
