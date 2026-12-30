// Menu boards, hoardings, posters and notices. The model only says where a board hangs and what is on
// it (MK_board_* markers); here every board of one shop is painted into a single texture, so a shop
// with a dozen boards costs two draw calls: one mesh for painted boards, one for backlit ones.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Marker } from '../../world/hero';
import { drawDish, type DishKind } from './dishes';

type Ctx = CanvasRenderingContext2D;
const SANS = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
const HAND = '"Comic Sans MS", "Marker Felt", "Chalkboard SE", cursive';
const SIZE = 1024;
const PAD = 3;

/** Largest font size (px) at which every line fits w and the block fits h. */
function fit(c: Ctx, lines: string[], w: number, h: number, weight: number | string, family: string, lead = 1.12): number {
  c.font = `${weight} 100px ${family}`;
  const widest = Math.max(1, ...lines.map((l) => c.measureText(l).width));
  return Math.min((w / widest) * 100, h / (lines.length * lead));
}

function block(c: Ctx, text: string, x: number, y: number, w: number, h: number, col: string, o: { weight?: number; family?: string; align?: CanvasTextAlign; max?: number; stroke?: string } = {}): number {
  const lines = text.split('|');
  const { weight = 800, family = SANS, align = 'center' } = o;
  const s = Math.min(fit(c, lines, w, h, weight, family), o.max ?? 1e9);
  c.font = `${weight} ${s}px ${family}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = col;
  const ax = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;
  lines.forEach((l, i) => {
    const ly = y + h / 2 + (i - (lines.length - 1) / 2) * s * 1.12 + s * 0.04;
    if (o.stroke) {
      c.strokeStyle = o.stroke;
      c.lineWidth = s * 0.12;
      c.lineJoin = 'round';
      c.strokeText(l, ax, ly);
    }
    c.fillText(l, ax, ly);
  });
  return s;
}

const PAINT: Record<string, (c: Ctx, w: number, h: number, e: Record<string, any>) => void> = {
  /** plain lettering on a plain ground */
  text(c, w, h, e) {
    c.fillStyle = e.bg ?? '#ffffff';
    c.fillRect(0, 0, w, h);
    if (e.edge) {
      c.strokeStyle = e.edge;
      c.lineWidth = Math.max(2, h * 0.05);
      c.strokeRect(c.lineWidth * 0.9, c.lineWidth * 0.9, w - c.lineWidth * 1.8, h - c.lineWidth * 1.8);
    }
    const family = e.font === 'hand' ? HAND : SANS;
    if (e.sub) {
      block(c, e.text, w * 0.05, h * 0.08, w * 0.9, h * 0.56, e.fg ?? '#111', { family });
      block(c, e.sub, w * 0.08, h * 0.66, w * 0.84, h * 0.24, e.subcol ?? e.fg ?? '#111', { family, weight: 600 });
    } else block(c, e.text, w * 0.05, h * 0.08, w * 0.9, h * 0.84, e.fg ?? '#111', { family });
  },

  /** the red cold-drink hoarding: plain block letters, no logo */
  hoard(c, w, h, e) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#d1202a');
    g.addColorStop(1, '#a5131c');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,.9)';
    const t = Math.max(1.5, Math.min(w, h) * 0.018);
    c.fillRect(0, h * 0.05, w, t);
    c.fillRect(0, h * 0.95 - t, w, t);
    if (e.sub) {
      block(c, e.text, w * 0.07, h * 0.14, w * 0.86, h * 0.46, '#fff');
      block(c, e.sub, w * 0.07, h * 0.66, w * 0.86, h * 0.2, '#ffe08a', { weight: 700 });
    } else block(c, e.text, w * 0.07, h * 0.14, w * 0.86, h * 0.72, '#fff');
  },

  /** items in columns: cols = "HEAD:item=price,item;HEAD:..." */
  menu(c, w, h, e) {
    c.fillStyle = e.bg ?? '#8f1620';
    c.fillRect(0, 0, w, h);
    const headH = e.head ? h * 0.13 : h * 0.03;
    if (e.head) {
      c.fillStyle = e.headbg ?? 'rgba(0,0,0,.22)';
      c.fillRect(0, 0, w, headH);
      block(c, e.head, w * 0.04, headH * 0.14, w * 0.92, headH * 0.74, e.headcol ?? '#fff');
    }
    const footH = e.foot ? h * 0.08 : h * 0.02;
    if (e.foot) block(c, e.foot, w * 0.05, h - footH, w * 0.9, footH * 0.8, e.colhead ?? '#ffd23a');
    const cols = String(e.cols).split(';').map((q) => {
      const [head, list] = q.includes(':') ? q.split(':') : ['', q];
      return { head, items: list.split(',').map((i) => i.split('=')) };
    });
    const cw = w / cols.length;
    const top = headH + h * 0.015;
    const bodyH = h - top - footH;
    const rows = Math.max(...cols.map((q) => q.items.length));
    const withHead = cols.some((q) => q.head);
    const rowH = bodyH / (rows + (withHead ? 1.35 : 0.2));
    const priced = cols.some((q) => q.items.some((i) => i[1]));
    let size = rowH * 0.78;
    for (const q of cols) size = Math.min(size, fit(c, q.items.map((i) => i[0]), cw * (priced ? 0.68 : 0.86), 1e9, 600, SANS));
    cols.forEach((q, i) => {
      const x = i * cw + cw * 0.07;
      if (i) {
        c.fillStyle = 'rgba(255,255,255,.35)';
        c.fillRect(i * cw - 1, top + rowH * 0.3, Math.max(1, w * 0.004), bodyH - rowH * 0.5);
      }
      let y = top;
      if (withHead) {
        if (q.head) block(c, q.head, x, y + rowH * 0.12, cw * 0.86, rowH * 1.0, e.colhead ?? '#ffd23a', { align: 'left' });
        y += rowH * 1.3;
      }
      c.textBaseline = 'middle';
      for (const [name, price] of q.items) {
        c.font = `600 ${size}px ${SANS}`;
        c.textAlign = 'left';
        c.fillStyle = e.fg ?? '#fff6e0';
        c.fillText(name, x, y + rowH / 2);
        if (price) {
          c.textAlign = 'right';
          c.fillStyle = e.colhead ?? '#ffd23a';
          c.fillText(price, i * cw + cw * 0.94, y + rowH / 2);
        }
        y += rowH;
      }
    });
  },

  /** backlit picture menu: cells = "dish/Name/price,..." */
  tiles(c, w, h, e) {
    c.fillStyle = e.bg ?? '#1f1a17';
    c.fillRect(0, 0, w, h);
    const headH = e.head ? h * 0.17 : 0;
    if (e.head) {
      c.fillStyle = e.headbg ?? '#2d6b35';
      c.fillRect(0, 0, w, headH);
      block(c, e.head, w * 0.04, headH * 0.12, w * 0.92, headH * 0.76, e.headcol ?? '#ffe27a');
    }
    const cells = String(e.cells).split(',').map((q) => q.split('/'));
    const nx = Number(e.nx ?? 3);
    const ny = Math.ceil(cells.length / nx);
    const cw = w / nx;
    const ch = (h - headH) / ny;
    const m = Math.min(cw, ch) * 0.04;
    cells.forEach(([dish, name, price], i) => {
      const x = (i % nx) * cw + m;
      const y = headH + Math.floor(i / nx) * ch + m;
      const iw = cw - 2 * m;
      const ih = ch - 2 * m;
      const g = c.createRadialGradient(x + iw / 2, y + ih * 0.38, 0, x + iw / 2, y + ih * 0.38, iw * 0.7);
      g.addColorStop(0, e.glow ?? '#fff3d6');
      g.addColorStop(1, e.cell ?? '#e9b04a');
      c.fillStyle = g;
      c.fillRect(x, y, iw, ih);
      drawDish(c, dish as DishKind, x + iw / 2, y + ih * 0.38, Math.min(iw * 0.4, ih * 0.32));
      c.fillStyle = e.strip ?? '#7a1a16';
      c.fillRect(x, y + ih * 0.76, iw, ih * 0.24);
      block(c, name, x + iw * 0.04, y + ih * 0.78, iw * (price ? 0.66 : 0.92), ih * 0.2, '#fff', { weight: 700, align: price ? 'left' : 'center' });
      if (price) block(c, price, x + iw * 0.72, y + ih * 0.78, iw * 0.24, ih * 0.2, '#ffd23a', { align: 'right' });
    });
  },

  /** the green hexagon badge on the sub stall */
  hex(c, w, h, e) {
    const path = (k: number) => {
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        c.lineTo(w / 2 + (Math.cos(a) * w * k) / 2, h / 2 + (Math.sin(a) * h * k * 1.1547) / 2);
      }
      c.closePath();
    };
    path(1);
    c.fillStyle = '#f6efd8';
    c.fill();
    path(0.92);
    c.fillStyle = e.bg ?? '#2d6b35';
    c.fill();
    block(c, e.text, w * 0.17, h * 0.2, w * 0.66, h * 0.6, e.fg ?? '#ffe27a', { weight: 900 });
  },

  /** blue parlour fascia with cones at both ends */
  parlour(c, w, h, e) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2a6cc4');
    g.addColorStop(1, '#174a96');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#f7d14a';
    c.fillRect(0, h * 0.93, w, h * 0.07);
    const k = h * 0.34;
    drawDish(c, 'cone', k * 0.9, h * 0.47, k);
    drawDish(c, 'conechoco', k * 1.9, h * 0.5, k * 0.9);
    drawDish(c, 'conemango', w - k * 0.9, h * 0.47, k);
    block(c, e.text, k * 2.8, h * 0.08, w - k * 4.8, h * 0.48, '#fff', { weight: 900 });
    if (e.sub) block(c, e.sub, k * 2.8, h * 0.6, w - k * 4.8, h * 0.26, '#ffe9a0', { weight: 700 });
  },

  /** big words over one big dish */
  poster(c, w, h, e) {
    const g = c.createLinearGradient(0, 0, w * 0.4, h);
    g.addColorStop(0, e.bg ?? '#d3222b');
    g.addColorStop(1, e.bg2 ?? '#8c0f18');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,210,70,.16)';
    for (let i = 0; i < 12; i++) {
      c.beginPath();
      c.moveTo(w / 2, h * 0.74);
      c.arc(w / 2, h * 0.74, h, (i * Math.PI) / 6, (i * Math.PI) / 6 + 0.24);
      c.fill();
    }
    block(c, e.text, w * 0.08, h * 0.05, w * 0.84, h * 0.46, e.fg ?? '#fff', { weight: 900 });
    drawDish(c, (e.dish ?? 'pav') as DishKind, w / 2, h * 0.73, Math.min(w * 0.42, h * 0.24));
  },

  /** cork board with pinned papers */
  notice(c, w, h, e) {
    c.fillStyle = '#6a4527';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#b98a55';
    c.fillRect(w * 0.025, h * 0.15, w * 0.95, h * 0.81);
    for (let i = 0; i < 160; i++) {
      c.fillStyle = i % 2 ? 'rgba(90,55,25,.25)' : 'rgba(240,205,150,.25)';
      c.fillRect(w * (0.03 + 0.93 * ((i * 0.618) % 1)), h * (0.16 + 0.78 * ((i * 0.383) % 1)), 2, 2);
    }
    block(c, e.text ?? 'NOTICE BOARD', w * 0.05, h * 0.015, w * 0.9, h * 0.12, '#fff6e0');
    const notes = String(e.notes ?? '').split(',').filter(Boolean);
    const nx = Math.ceil(notes.length / 2);
    notes.forEach((n, i) => {
      const cw = (w * 0.92) / nx;
      const ch = h * 0.38;
      c.save();
      c.translate(w * 0.04 + cw * ((i % nx) + 0.5), h * 0.17 + ch * (Math.floor(i / nx) + 0.5) + (i % 2) * h * 0.01);
      c.rotate((((i * 7) % 5) - 2) * 0.018);
      const pw = cw * 0.86;
      const ph = ch * 0.9;
      c.fillStyle = 'rgba(0,0,0,.25)';
      c.fillRect(-pw / 2 + 2, -ph / 2 + 3, pw, ph);
      c.fillStyle = ['#fffdf5', '#fff3b0', '#dff0ff', '#ffe0e0', '#e4f7dc'][i % 5];
      c.fillRect(-pw / 2, -ph / 2, pw, ph);
      const [head, ...rest] = n.split('|');
      block(c, head, -pw * 0.43, -ph * 0.4, pw * 0.86, ph * 0.3, '#a11c1c');
      block(c, rest.join('|'), -pw * 0.43, -ph * 0.06, pw * 0.86, ph * 0.46, '#2b2b33', { weight: 600 });
      c.fillStyle = '#d02828';
      c.beginPath();
      c.arc(0, -ph * 0.45, Math.max(1.5, ph * 0.04), 0, 7);
      c.fill();
      c.restore();
    });
  },
};

interface Slot {
  key: string;
  w: number;
  h: number;
  px: number;
  py: number;
  pw: number;
  ph: number;
  e: Record<string, any>;
}

/** Shelf packing at a given scale; false when it does not fit. */
function pack(slots: Slot[], ppm: number): boolean {
  let x = 0;
  let y = 0;
  let row = 0;
  for (const s of slots) {
    const k = ppm * Number(s.e.res ?? 1);
    s.pw = Math.min(SIZE - 2 * PAD, Math.max(8, Math.round(s.w * k)));
    s.ph = Math.max(8, Math.round((s.pw * s.h) / s.w));
    if (x + s.pw + 2 * PAD > SIZE) {
      x = 0;
      y += row;
      row = 0;
    }
    if (y + s.ph + 2 * PAD > SIZE) return false;
    s.px = x + PAD;
    s.py = y + PAD;
    x += s.pw + 2 * PAD;
    row = Math.max(row, s.ph + 2 * PAD);
  }
  return true;
}

export interface Boards {
  group: THREE.Group;
  /** 0 = switched off, 1 = full */
  setGlow(v: number): void;
  centre: THREE.Vector3;
}

export function buildBoards(game: Game, markers: Marker[]): Boards | null {
  if (!markers.length) return null;
  const slots = new Map<string, Slot>();
  const use = markers.map((m) => {
    const e = m.extras;
    const key = JSON.stringify([e.kind, e.w, e.h, e.text, e.sub, e.cols, e.cells, e.bg, e.fg, e.head]);
    let s = slots.get(key);
    if (!s) {
      s = { key, w: Number(e.w), h: Number(e.h), px: 0, py: 0, pw: 0, ph: 0, e };
      slots.set(key, s);
    }
    return { m, s };
  });
  const list = [...slots.values()].sort((a, b) => b.h * Number(b.e.res ?? 1) - a.h * Number(a.e.res ?? 1));
  let ppm = 420;
  while (!pack(list, ppm) && ppm > 20) ppm *= 0.95;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d')!;
  for (const s of list) {
    const paint = PAINT[s.e.kind];
    if (!paint) {
      console.warn(`[food] unknown board kind ${s.e.kind}`);
      continue;
    }
    c.save();
    c.beginPath();
    c.rect(s.px - 1, s.py - 1, s.pw + 2, s.ph + 2);
    c.clip();
    c.translate(s.px, s.py);
    paint(c, s.pw, s.ph, s.e);
    c.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = game.quality.anisotropy;

  const group = new THREE.Group();
  group.name = 'food:boards';
  const centre = new THREE.Vector3();
  for (const { m } of use) centre.addScaledVector(m.position, 1 / use.length);
  let litMat: THREE.MeshStandardMaterial | null = null;
  const v = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  for (const lit of [false, true]) {
    const some = use.filter((u) => !!u.m.extras.lit === lit);
    if (!some.length) continue;
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (const { m, s } of some) {
      const b = pos.length / 3;
      nrm.set(0, 0, 1).applyQuaternion(m.quaternion);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        v.set((sx * s.w) / 2, (sy * s.h) / 2, 0).applyQuaternion(m.quaternion).add(m.position).sub(centre);
        pos.push(v.x, v.y, v.z);
        nor.push(nrm.x, nrm.y, nrm.z);
        uv.push((s.px + (sx > 0 ? s.pw : 0)) / SIZE, 1 - (s.py + (sy > 0 ? 0 : s.ph)) / SIZE);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    if (lit) {
      mat.emissive.set(0xffffff);
      mat.emissiveMap = tex;
      mat.emissiveIntensity = 0;
      litMat = mat;
    }
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = `food:boards:${lit ? 'lit' : 'painted'}`;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.position.copy(centre);
  group.updateMatrixWorld(true);
  group.traverse((o) => (o.matrixAutoUpdate = false));
  game.scene.add(group);
  return { group, centre, setGlow: (g) => void (litMat && (litMat.emissiveIntensity = g)) };
}
