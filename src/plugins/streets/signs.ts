// All lettering of this plugin on a few 512 px canvases: place-name strips, arrows, hostel boards, notices.
// Plain type only; no crests and no logos. Exact texts are from research/raw/visual_style.md section 7.
import * as THREE from 'three';
import { Geo } from './geo';

export interface Tile {
  page: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

const SIZE = 512;
const FONT = '"Helvetica Neue", Arial, "Liberation Sans", sans-serif';
export const BLUE = '#1c4b96';
export const GREEN = '#0f5a3a';
export const HOSTEL_GREEN = '#35ba88';

export class SignSheet {
  readonly pages: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; x: number; y: number; row: number }[] = [];
  private tiles = new Map<string, Tile>();

  constructor(private anisotropy: number) {
    this.page();
    this.page();
  }

  private page() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#777';
    ctx.fillRect(0, 0, SIZE, SIZE);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.anisotropy;
    tex.name = `streets_signs_${this.pages.length}`;
    const p = { canvas, ctx, tex, x: 0, y: 0, row: 0 };
    this.pages.push(p);
    return p;
  }

  /** Reserve a rectangle and draw it once. `page` keeps strips and pictures apart so rows pack well. */
  tile(key: string, w: number, h: number, draw: Draw, page = 1): Tile {
    const had = this.tiles.get(key);
    if (had) return had;
    let i = page;
    let p = this.pages[i];
    for (;;) {
      if (p.x + w > SIZE) {
        p.x = 0;
        p.y += p.row;
        p.row = 0;
      }
      if (p.y + h <= SIZE) break;
      i = Math.max(2, i + 1);
      p = this.pages[i] ?? this.page();
    }
    const { ctx, x, y } = p;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.translate(x, y);
    draw(ctx, w, h);
    ctx.restore();
    p.x += w;
    p.row = Math.max(p.row, h);
    const e = 0.6; // keep mip levels off the neighbour
    const t = { page: i, u0: (x + e) / SIZE, u1: (x + w - e) / SIZE, v0: 1 - (y + h - e) / SIZE, v1: 1 - (y + e) / SIZE };
    this.tiles.set(key, t);
    return t;
  }

  /** place-name strip, white on the given colour */
  name(text: string, bg = BLUE): Tile {
    return this.tile(`n:${bg}:${text}`, 256, 32, (c, w, h) => {
      fill(c, w, h, bg);
      line(c, text, 8, h / 2 + 1, 21, '#fff', 'left', w - 16);
    }, 0);
  }

  /** arrow on the given colour: angle 0 = up, positive = to the right */
  arrow(deg: number, bg = BLUE): Tile {
    return this.tile(`a:${bg}:${deg}`, 32, 32, (c, w, h) => {
      fill(c, w, h, bg);
      arrow(c, w / 2, h / 2, 11, deg, '#fff');
    }, 0);
  }

  done(): void {
    for (const p of this.pages) p.tex.needsUpdate = true;
  }
}

export function fill(c: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
}

export function line(c: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, color: string, align: CanvasTextAlign = 'center', max = 1e4, weight = 700, font = FONT): void {
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.font = `${weight} ${px}px ${font}`;
  const w = c.measureText(text).width;
  if (w > max) c.font = `${weight} ${(px * max) / w}px ${font}`;
  c.fillText(text, x, y);
}

export function arrow(c: CanvasRenderingContext2D, x: number, y: number, r: number, deg: number, color: string): void {
  c.save();
  c.translate(x, y);
  c.rotate((deg * Math.PI) / 180);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, -r);
  c.lineTo(r * 0.72, -r * 0.1);
  c.lineTo(r * 0.24, -r * 0.1);
  c.lineTo(r * 0.24, r);
  c.lineTo(-r * 0.24, r);
  c.lineTo(-r * 0.24, -r * 0.1);
  c.lineTo(-r * 0.72, -r * 0.1);
  c.closePath();
  c.fill();
  c.restore();
}

export function border(c: CanvasRenderingContext2D, w: number, h: number, color: string, t = 2, inset = 3): void {
  c.strokeStyle = color;
  c.lineWidth = t;
  c.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
}

/** the fixed signs: key -> [pixel width, pixel height, painter] */
export const SPECIAL: Record<string, [number, number, Draw]> = {
  shanti: [128, 96, (c, w, h) => {
    fill(c, w, h, '#4a2f1c');
    for (let i = 0; i < 14; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,220,170,0.05)' : 'rgba(0,0,0,0.12)';
      c.fillRect(0, i * 7, w, 3);
    }
    border(c, w, h, '#2c1a0e', 4, 2);
    line(c, 'BITS Pilani', w / 2, 20, 15, '#f3e4c4', 'center', w - 16, 600, 'Georgia, serif');
    line(c, 'K K Birla Goa Campus', w / 2, 39, 12, '#f3e4c4', 'center', w - 14, 400, 'Georgia, serif');
    line(c, 'Shanti Kunj', w / 2, 69, 23, '#ffdf9a', 'center', w - 12, 700, 'Georgia, serif');
  }],
  medical: [128, 32, (c, w, h) => {
    fill(c, w, h, GREEN);
    line(c, 'MEDICAL CENTRE', w / 2, h / 2 + 1, 15, '#fff', 'center', w - 10);
  }],
  guest: [128, 48, (c, w, h) => {
    fill(c, w, h, '#141414');
    line(c, 'GUEST HOUSE', w / 2, 16, 16, '#fff', 'center', w - 12);
    arrow(c, w / 2, 35, 9, 90, '#fff');
  }],
  guestL: [128, 48, (c, w, h) => {
    fill(c, w, h, '#141414');
    line(c, 'GUEST HOUSE', w / 2, 16, 16, '#fff', 'center', w - 12);
    arrow(c, w / 2, 35, 9, -90, '#fff');
  }],
  gate: [128, 80, (c, w, h) => {
    fill(c, w, h, '#b7201f');
    border(c, w, h, '#fff');
    line(c, 'DO NOT BLOCK', w / 2, 16, 14, '#fff', 'center', w - 14);
    line(c, 'THE GATE.', w / 2, 32, 14, '#fff', 'center', w - 14);
    line(c, 'STOP LITTLE AHEAD', w / 2, 48, 12, '#fff', 'center', w - 14);
    arrow(c, w / 2, 66, 9, 0, '#fff');
  }],
  bionest: [128, 96, (c, w, h) => {
    fill(c, w, h, '#e9e4d4');
    border(c, w, h, '#2c4a3a');
    line(c, 'BITS BIRAC BIONEST', w / 2, 18, 13, '#1f3a2c', 'center', w - 14);
    ['BITS Goa Innovation,', 'Incubation &', 'Entrepreneurship', '(BGIIES) Society'].forEach((t, i) => line(c, t, w / 2, 36 + i * 12, 10, '#26302b', 'center', w - 14, 500));
    line(c, '(Registered No. 31/GOA/2020)', w / 2, 86, 8, '#26302b', 'center', w - 12, 400);
  }],
  stop: [64, 64, (c, w, h) => {
    fill(c, w, h, '#c1201c');
    line(c, 'STOP', w / 2, h / 2 + 1, 22, '#fff', 'center', w - 8, 800);
  }],
  thirty: [64, 64, (c, w, h) => {
    fill(c, w, h, '#c1201c');
    c.fillStyle = '#f4f2ea';
    c.beginPath();
    c.arc(w / 2, h / 2, 24, 0, Math.PI * 2);
    c.fill();
    line(c, '30', w / 2, h / 2 + 2, 30, '#151515', 'center', 44, 800);
  }],
  notice: [128, 80, (c, w, h) => {
    fill(c, w, h, '#a98256');
    const sheets: [number, number, number, number, string, string][] = [
      [6, 6, 34, 44, '#f5f1e4', 'NOTICE'],
      [45, 9, 36, 30, '#fbe58a', 'LOST'],
      [86, 5, 36, 46, '#f3f6f8', 'AUDITIONS'],
      [12, 54, 40, 22, '#cfe6f2', 'MESS'],
      [56, 43, 26, 34, '#f7c9b8', 'QUIZ'],
      [87, 55, 34, 21, '#e4f0c8', 'CAB POOL'],
    ];
    for (const [x, y, a, b, col, t] of sheets) {
      c.fillStyle = 'rgba(0,0,0,0.22)';
      c.fillRect(x + 1, y + 2, a, b);
      c.fillStyle = col;
      c.fillRect(x, y, a, b);
      line(c, t, x + a / 2, y + 7, 7, '#222', 'center', a - 4);
      c.fillStyle = 'rgba(30,30,40,0.45)';
      for (let k = y + 14; k < y + b - 3; k += 4) c.fillRect(x + 4, k, a - 8 - ((k * 7) % 9), 1.4);
    }
  }],
  mile: [32, 48, (c, w, h) => {
    fill(c, w, h, '#ece8dc');
    line(c, 'VERNA', w / 2, 14, 9, '#1a1a1a', 'center', w - 4);
    line(c, '7', w / 2, 32, 20, '#1a1a1a');
  }],
};

export function hostelTile(sheet: SignSheet, name: string): Tile {
  return sheet.tile(`h:${name}`, 128, 56, (c, w, h) => {
    fill(c, w, h, HOSTEL_GREEN);
    border(c, w, h, '#eafff5', 2, 3);
    line(c, 'HOSTEL', w / 2, 16, 13, '#fff', 'center', w - 20);
    line(c, name, w / 2, 37, 26, '#fff', 'center', w - 16, 800);
  });
}

export function special(sheet: SignSheet, key: string): Tile {
  const [w, h, d] = SPECIAL[key];
  return sheet.tile(key, w, h, d);
}

/** Flat picture facing +z, centred on (x, y, z), into the geometry of its page. */
export function face(g: Geo, t: Tile, x: number, y: number, z: number, w: number, h: number): void {
  g.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], [t.u0, t.v0, t.u1, t.v1]);
}

/** Regular polygon (octagon, disc) facing +z, textured with a square tile. */
export function roundFace(g: Geo, t: Tile, x: number, y: number, z: number, r: number, seg: number, turn = 0): void {
  const uv = (c: number, s: number): [number, number] => [t.u0 + (t.u1 - t.u0) * (0.5 + c * 0.5), t.v0 + (t.v1 - t.v0) * (0.5 + s * 0.5)];
  const m = uv(0, 0);
  const c = g.vert(x, y, z, 0, 0, 1, m[0], m[1]);
  for (let i = 0; i <= seg; i++) {
    const a = turn + (i / seg) * Math.PI * 2;
    const [u, v] = uv(Math.cos(a), Math.sin(a));
    g.vert(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0, 0, 1, u, v);
  }
  for (let i = 0; i < seg; i++) g.tri(c, c + i + 1, c + i + 2);
}
