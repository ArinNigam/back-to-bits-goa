// Everything printed or written in a mess, drawn on two shared canvases:
//   fixed   posters, food photographs, notices, bin labels, fridge heads (one picture for all three halls)
//   today   the marker board, the dish labels on the counters and the hanging screen (redrawn when the meal changes)
// The panels of one hall are two merged meshes, so thirty signs cost two draw calls.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';
import { dishList, MEALS, SLOT_ORDER, type Dishes, type MealId, type Slot } from './menu';
import { roomEnvironment } from './look';

const SIZE = 1024;
type Rect = [number, number, number, number];

const FIXED: Record<string, Rect> = {
  mural0: [0, 0, 512, 214],
  mural1: [512, 0, 512, 214],
  timings: [0, 216, 192, 256],
  rules: [194, 216, 192, 256],
  duty: [388, 216, 192, 252],
  nosmoke: [582, 216, 188, 256],
  notice: [772, 216, 252, 256],
  icecream: [0, 476, 300, 130],
  icecream2: [302, 476, 300, 130],
  return: [604, 476, 420, 74],
  wash: [604, 554, 230, 74],
  water: [838, 554, 186, 58],
  dry: [0, 610, 180, 120],
  wet: [184, 610, 180, 120],
  cola_a: [368, 632, 220, 60],
  cola_b: [592, 632, 220, 60],
  cold: [816, 632, 208, 60],
  exit: [368, 696, 210, 60],
  waste: [582, 696, 442, 120],
  canteen: [0, 734, 364, 120],
  jain: [368, 760, 210, 60],
  mural2: [0, 858, 512, 166],
  mural3: [512, 858, 512, 166],
};

const LABEL_W = 252;
const LABEL_H = 78;
const TODAY: Record<string, Rect> = { menu: [0, 0, 1024, 500], screen: [0, 760, 512, 244] };
SLOT_ORDER.forEach((s, i) => (TODAY[`label:${s}`] = [(i % 4) * 256 + 2, 504 + Math.floor(i / 4) * 82, LABEL_W, LABEL_H]));

function rnd(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

const SANS = '"Helvetica Neue", Arial, sans-serif';
const HAND = '"Marker Felt", "Comic Sans MS", "Segoe Print", cursive';

/** One line of text that never leaves its box. */
function fit(x: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, size: number, font: string, weight = 700): void {
  x.font = `${weight} ${size}px ${font}`;
  const w = x.measureText(text).width;
  if (w > maxW) x.font = `${weight} ${(size * maxW) / w}px ${font}`;
  x.fillText(text, cx, cy);
}

/** A painted plate of food seen from above: the walls behind the counters are covered in such pictures. */
function plate(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, kind: number, R: () => number): void {
  x.save();
  x.translate(cx, cy);
  x.fillStyle = 'rgba(0,0,0,.35)';
  x.beginPath();
  x.ellipse(r * 0.06, r * 0.1, r * 1.04, r * 1.02, 0, 0, 7);
  x.fill();
  const rim = x.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
  rim.addColorStop(0, '#ffffff');
  rim.addColorStop(1, '#d6d0c2');
  x.fillStyle = kind === 2 ? '#3a2a20' : rim;
  x.beginPath();
  x.arc(0, 0, r, 0, 7);
  x.fill();
  const inner = r * 0.76;
  x.beginPath();
  x.arc(0, 0, inner, 0, 7);
  x.clip();
  const base = ['#b8501f', '#f0e2b8', '#c98a2b', '#5f7f33', '#d9a24a'][kind];
  const g = x.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.05, 0, 0, inner);
  g.addColorStop(0, base);
  g.addColorStop(1, ['#6e2a10', '#c9a45c', '#8a4f16', '#2f4a1c', '#9a5e2a'][kind]);
  x.fillStyle = g;
  x.fillRect(-r, -r, r * 2, r * 2);
  const bits = [
    ['#f3e6cc', '#e8d3ac', '#4f7a2e', '#d8661f'],
    ['#fff7e0', '#e8b84a', '#5f8f33', '#c23a1e'],
    ['#e9b04a', '#f3d58a', '#7a3418', '#4f7a2e'],
    ['#c23a1e', '#e9e2c8', '#8db357', '#e07a3f'],
    ['#b97f35', '#e8c27a', '#7a4a1e', '#5f8f33'],
  ][kind];
  for (let i = 0; i < 70; i++) {
    const a = R() * 6.3;
    const d = Math.sqrt(R()) * inner;
    const s = r * (0.05 + R() * 0.1);
    x.save();
    x.translate(Math.cos(a) * d, Math.sin(a) * d);
    x.rotate(R() * 6.3);
    x.fillStyle = 'rgba(0,0,0,.25)';
    x.fillRect(-s * 0.9, -s * 0.5, s * 2, s * 1.2);
    x.fillStyle = bits[Math.floor(R() * 4)];
    if (kind === 1) x.fillRect(-s, -s * 0.2, s * 1.7, s * 0.42);
    else {
      x.beginPath();
      x.ellipse(0, 0, s, s * (0.55 + R() * 0.4), 0, 0, 7);
      x.fill();
    }
    x.fillStyle = 'rgba(255,255,255,.35)';
    x.fillRect(-s * 0.4, -s * 0.35, s * 0.5, s * 0.16);
    x.restore();
  }
  x.restore();
}

function mural(x: CanvasRenderingContext2D, [px, py, w, h]: Rect, seed: number): void {
  const R = rnd(seed);
  x.save();
  x.beginPath();
  x.rect(px, py, w, h);
  x.clip();
  const cols = 4;
  for (let i = 0; i < cols; i++) {
    const cw = w / cols;
    x.fillStyle = [['#f4efe4', '#a63a1c', '#e9e0cc', '#4c2a1a'], ['#33241c', '#f1e6cf', '#8b5a2b', '#f4efe4'], ['#e7dcc4', '#5c2417', '#f4efe4', '#b9772c'], ['#7a2a18', '#efe6d2', '#31402a', '#ead9b6']][seed % 4][i];
    x.fillRect(px + i * cw, py, cw, h);
    const k = (seed + i * 2) % 5;
    plate(x, px + (i + 0.5) * cw + (R() - 0.5) * 18, py + h * (0.44 + R() * 0.14), Math.min(cw, h) * (0.4 + R() * 0.12), k, R);
    if (i % 2) plate(x, px + (i + 0.18) * cw, py + h * 0.86, h * 0.17, (k + 2) % 5, R);
  }
  x.strokeStyle = 'rgba(255,255,255,.75)';
  x.lineWidth = 3;
  for (let i = 1; i < cols; i++) {
    x.beginPath();
    x.moveTo(px + (i * w) / cols, py);
    x.lineTo(px + (i * w) / cols, py + h);
    x.stroke();
  }
  x.restore();
}

function drawFixed(c: HTMLCanvasElement): void {
  const x = c.getContext('2d')!;
  x.fillStyle = '#f3f1ea';
  x.fillRect(0, 0, SIZE, SIZE);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  mural(x, FIXED.mural0, 4);
  mural(x, FIXED.mural1, 9);
  mural(x, FIXED.mural2, 14);
  mural(x, FIXED.mural3, 7);
  const sheet = (r: Rect, bg: string, edge?: string) => {
    x.fillStyle = bg;
    x.fillRect(...r);
    if (edge) {
      x.strokeStyle = edge;
      x.lineWidth = 4;
      x.strokeRect(r[0] + 3, r[1] + 3, r[2] - 6, r[3] - 6);
    }
  };
  const word = (k: string, lines: string[], bg: string, fg: string, edge?: string, weight = 800) => {
    const r = FIXED[k];
    sheet(r, bg, edge);
    x.fillStyle = fg;
    const lh = (r[3] * 0.84) / lines.length;
    lines.forEach((l, i) => fit(x, l, r[0] + r[2] / 2, r[1] + r[3] * 0.08 + lh * (i + 0.53), r[2] * 0.86, lh * 0.72, SANS, weight));
  };

  { // the timings sheet
    const [px, py, w] = FIXED.timings;
    sheet(FIXED.timings, '#fdfcf6', '#1f634a');
    x.fillStyle = '#1f634a';
    fit(x, 'MESS TIMINGS', px + w / 2, py + 26, w * 0.86, 22, SANS, 800);
    MEALS.forEach((m, i) => {
      x.fillStyle = '#7a2a18';
      fit(x, m.title.toUpperCase(), px + w / 2, py + 58 + i * 40, w * 0.84, 14, SANS, 800);
      x.fillStyle = '#22242a';
      fit(x, m.text, px + w / 2, py + 75 + i * 40, w * 0.84, 14, SANS, 600);
    });
  }
  { // house rules
    const [px, py, w] = FIXED.rules;
    sheet(FIXED.rules, '#fdfcf6', '#a3271f');
    x.fillStyle = '#a3271f';
    fit(x, 'PLEASE NOTE', px + w / 2, py + 26, w * 0.86, 22, SANS, 800);
    x.fillStyle = '#22242a';
    ['Line mein aayein', 'Utna hi lein', 'jitna khana ho', 'Plate khud wapas', 'rakhein', 'Bartan bahar', 'na le jayein'].forEach((l, i) => fit(x, l, px + w / 2, py + 62 + i * 26, w * 0.86, 17, SANS, 600));
  }
  { // the staff's own whiteboard next to the kitchen door
    const [px, py, w, h] = FIXED.duty;
    sheet(FIXED.duty, '#fbfcfc', '#b9bec1');
    x.strokeStyle = '#33506e';
    x.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      x.beginPath();
      x.moveTo(px + 12, py + 44 + i * 23);
      x.lineTo(px + w - 12, py + 44 + i * 23);
      x.stroke();
    }
    x.beginPath();
    x.moveTo(px + w * 0.55, py + 44);
    x.lineTo(px + w * 0.55, py + h - 24);
    x.stroke();
    x.fillStyle = '#1c3f8f';
    fit(x, 'STOCK / DUTY', px + w / 2, py + 25, w * 0.8, 20, HAND, 400);
    x.textAlign = 'left';
    ['Atta', 'Doodh', 'Dahi', 'Aloo', 'Pyaaz', 'Tamatar', 'Paneer', 'Tel'].forEach((l, i) => {
      x.font = `400 16px ${HAND}`;
      x.fillText(l, px + 18, py + 56 + i * 23);
      x.fillText(['12 bori', '80 L', '40 kg', '6 bori', '5 bori', '4 crate', '30 kg', '3 tin'][i], px + w * 0.6, py + 56 + i * 23);
    });
    x.textAlign = 'center';
  }
  { // no smoking, as on the yellow columns of D-Mess
    const [px, py, w, h] = FIXED.nosmoke;
    sheet(FIXED.nosmoke, '#ffffff', '#d5d5d0');
    x.strokeStyle = '#c4201c';
    x.lineWidth = 9;
    x.beginPath();
    x.arc(px + w / 2, py + 76, 46, 0, 7);
    x.moveTo(px + w / 2 - 33, py + 43);
    x.lineTo(px + w / 2 + 33, py + 109);
    x.stroke();
    x.fillStyle = '#22242a';
    x.fillRect(px + w / 2 - 28, py + 71, 46, 10);
    x.fillStyle = '#d8661f';
    x.fillRect(px + w / 2 + 18, py + 71, 9, 10);
    x.fillStyle = '#22242a';
    fit(x, 'No Smoking Area', px + w / 2, py + 152, w * 0.86, 22, SANS, 800);
    fit(x, 'Smoking Here is an Offence', px + w / 2, py + 180, w * 0.88, 17, SANS, 700);
    x.fillStyle = '#8b8b86';
    for (let i = 0; i < 3; i++) x.fillRect(px + 22, py + 204 + i * 13, w - 44 - i * 20, 3);
    void h;
  }
  { // a cork board of cuttings
    const [px, py, w, h] = FIXED.notice;
    x.fillStyle = '#8b6a3e';
    x.fillRect(px, py, w, h);
    x.fillStyle = '#a9834f';
    x.fillRect(px + 7, py + 7, w - 14, h - 14);
    const R = rnd(77);
    const items: [string[], string, string][] = [
      [['MESS', 'REGISTRATION', 'monthly, portal pe'], '#fdfcf6', '#1f3f7a'],
      [['LOST', 'blue bottle', 'C-side wash'], '#fff2a8', '#22242a'],
      [['MOVIE NIGHT', 'Audi, 9 PM'], '#2b2440', '#ffd35c'],
      [['BIRTHDAY CAKE', 'ek din pehle batao'], '#fbe0e4', '#8e2145'],
      [['GRUB', 'Saturday dinner'], '#d9ecd9', '#1f634a'],
      [['CYCLE', 'for sale'], '#ffffff', '#22242a'],
    ];
    items.forEach(([lines, bg, fg], i) => {
      x.save();
      x.translate(px + 48 + (i % 3) * 78, py + 70 + Math.floor(i / 3) * 112);
      x.rotate((R() - 0.5) * 0.14);
      x.fillStyle = 'rgba(0,0,0,.25)';
      x.fillRect(-33, -44, 70, 94);
      x.fillStyle = bg;
      x.fillRect(-35, -47, 70, 94);
      x.fillStyle = fg;
      lines.forEach((l, k) => fit(x, l, 0, -24 + k * 21, 62, 15, SANS, k ? 500 : 800));
      x.fillStyle = '#c4201c';
      x.beginPath();
      x.arc(0, -42, 3.5, 0, 7);
      x.fill();
      x.restore();
    });
  }
  const cone = (px: number, py: number, s: number, a: string, b2: string) => {
    x.fillStyle = '#d9a45a';
    x.beginPath();
    x.moveTo(px - s * 0.42, py);
    x.lineTo(px + s * 0.42, py);
    x.lineTo(px, py + s * 1.2);
    x.fill();
    x.fillStyle = a;
    x.beginPath();
    x.arc(px, py - s * 0.18, s * 0.46, 0, 7);
    x.fill();
    x.fillStyle = b2;
    x.beginPath();
    x.arc(px, py - s * 0.62, s * 0.34, 0, 7);
    x.fill();
  };
  {
    const [px, py, w, h] = FIXED.icecream; // purple chest freezer
    sheet(FIXED.icecream, '#3c1f6b');
    x.fillStyle = '#ffffff';
    fit(x, 'ICE CREAM', px + w * 0.36, py + h * 0.4, w * 0.58, 40, SANS, 800);
    fit(x, 'cup  cone  kulfi', px + w * 0.36, py + h * 0.68, w * 0.5, 20, SANS, 500);
    cone(px + w * 0.76, py + h * 0.5, 38, '#f3c8d4', '#7a4326');
    cone(px + w * 0.91, py + h * 0.56, 32, '#f6e6b8', '#c8344e');
  }
  {
    const [px, py, w, h] = FIXED.icecream2; // mint freezer with the red, dripping top
    sheet(FIXED.icecream2, '#8fd6c4');
    x.fillStyle = '#a8203a';
    x.fillRect(px, py, w, h * 0.2);
    for (let i = 0; i < 12; i++) {
      x.beginPath();
      x.ellipse(px + (i + 0.5) * (w / 12), py + h * 0.2, w / 26, h * (0.05 + ((i * 7) % 5) * 0.035), 0, 0, 7);
      x.fill();
    }
    cone(px + w * 0.36, py + h * 0.56, 44, '#5a2e1b', '#f6e6b8');
    cone(px + w * 0.52, py + h * 0.62, 38, '#f3c8d4', '#f7f1e2');
    x.fillStyle = '#5a2436';
    fit(x, 'thanda khao', px + w * 0.8, py + h * 0.66, w * 0.3, 24, HAND, 400);
  }
  word('return', ['PLATE YAHAN RAKHEIN'], '#1f4f9a', '#ffffff');
  word('wash', ['HAND WASH ONLY'], '#fdfcf6', '#1f4f9a', '#1f4f9a');
  word('water', ['DRINKING WATER'], '#1f4f9a', '#ffffff');
  word('dry', ['DRY', 'GARBAGE'], '#fdfcf6', '#2a2c30');
  word('wet', ['WET', 'GARBAGE'], '#fdfcf6', '#1f634a');
  word('cola_a', ['COCA-COLA'], '#c81e25', '#ffffff');
  word('cola_b', ['PEPSI'], '#1448a8', '#ffffff');
  word('cold', ['COLD DRINKS'], '#e8eaea', '#1f4f9a');
  word('exit', ['EXIT'], '#1c8a4e', '#ffffff');
  word('waste', ['KHANA WASTE NA KAREIN', 'thoda lo, dobara lo'], '#fdfcf6', '#1f634a', '#1f634a');
  word('canteen', ['NIGHT CANTEEN', '11 PM - 2 AM'], '#22242a', '#ffd35c', '#ffd35c');
  word('jain', ['JAIN COUNTER'], '#1f634a', '#ffffff');
}

export interface TodayInfo {
  place: string;
  title: string;
  date: Date;
  menu: Record<MealId, Dishes>;
  meal: MealId | null;
  dishes: Dishes | null;
  screen: string[];
}

export class Boards {
  private fixed: THREE.MeshStandardMaterial;
  private today: THREE.MeshStandardMaterial;
  private canvas: HTMLCanvasElement;
  private tex: THREE.CanvasTexture;
  private meshes = new Map<string, THREE.Mesh[]>();

  constructor(private game: Game) {
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = c.height = SIZE;
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = game.quality.anisotropy;
      const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, envMap: roomEnvironment(game), envMapIntensity: 0.85 });
      return { c, t, m };
    };
    const a = mk();
    drawFixed(a.c);
    this.fixed = a.m;
    const b = mk();
    this.today = b.m;
    this.canvas = b.c;
    this.tex = b.t;
  }

  /** Build the panel meshes of one hall from its MK_panel markers. */
  build(hero: Hero): void {
    const sets: [Marker[], (m: Marker) => Rect | undefined, THREE.Material][] = [
      [[], (m) => FIXED[String(m.extras.kind)], this.fixed],
      [[], (m) => TODAY[m.extras.kind === 'label' ? `label:${m.extras.slot}` : String(m.extras.kind)], this.today],
    ];
    for (const m of hero.markersOf('panel')) {
      if (sets[1][1](m)) sets[1][0].push(m);
      else if (sets[0][1](m)) sets[0][0].push(m);
    }
    const out: THREE.Mesh[] = [];
    const v = new THREE.Vector3();
    for (const [list, rect, mat] of sets) {
      if (!list.length) continue;
      const pos: number[] = [];
      const nor: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (const m of list) {
        const [rx, ry, rw, rh] = rect(m)!;
        const w = Number(m.extras.w) / 2;
        const h = Number(m.extras.h) / 2;
        const base = pos.length / 3;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          v.set(sx * w, sy * h, 0.004).applyQuaternion(m.quaternion).add(m.position);
          pos.push(v.x - hero.centre.x, v.y - hero.centre.y, v.z - hero.centre.z);
          v.set(0, 0, 1).applyQuaternion(m.quaternion);
          nor.push(v.x, v.y, v.z);
          uv.push((rx + (sx > 0 ? rw : 0)) / SIZE, 1 - (ry + (sy > 0 ? 0 : rh)) / SIZE);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = `mess:${hero.id}:panels`;
      mesh.position.copy(hero.centre);
      mesh.receiveShadow = true;
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      this.game.scene.add(mesh);
      out.push(mesh);
    }
    this.meshes.set(hero.id, out);
  }

  show(heroId: string, on: boolean): void {
    for (const m of this.meshes.get(heroId) ?? []) m.visible = on;
  }

  /** Write today's board, counter labels and the hanging screen. */
  write(t: TodayInfo): void {
    const x = this.canvas.getContext('2d')!;
    x.textBaseline = 'middle';
    x.fillStyle = '#f7f9f9';
    x.fillRect(0, 0, SIZE, SIZE);
    // ---- marker board: green headings, blue items, exactly the way it is written every morning
    const R = rnd(t.date.getDate() * 97 + t.place.length * 13 + t.date.getMonth() * 7 + 3);
    x.save();
    x.beginPath();
    x.rect(0, 0, 1024, 500);
    x.clip();
    for (let i = 0; i < 26; i++) { // half-wiped smudges of yesterday
      x.fillStyle = `rgba(70,110,170,${0.012 + R() * 0.018})`;
      x.beginPath();
      x.ellipse(R() * 1024, R() * 500, 40 + R() * 90, 8 + R() * 16, (R() - 0.5) * 0.5, 0, 7);
      x.fill();
    }
    const green = '#1f8f6a';
    const blue = '#22409c';
    x.textAlign = 'center';
    x.fillStyle = green;
    const dd = [t.date.getDate(), t.date.getMonth() + 1].map((n) => String(n).padStart(2, '0'));
    fit(x, `DATE - ${dd[0]}.${dd[1]}.${t.date.getFullYear()}`, 512, 30, 600, 34, HAND, 400);
    const cols: MealId[] = ['breakfast', 'lunch', 'snacks', 'dinner'];
    const W = [250, 272, 236, 266];
    let cx = 0;
    x.strokeStyle = '#2b3f86';
    x.lineWidth = 3;
    cols.forEach((id, i) => {
      const m = MEALS.find((q) => q.id === id)!;
      const w = W[i];
      if (i) {
        x.beginPath();
        x.moveTo(cx + R() * 3, 58);
        x.lineTo(cx + R() * 3, 488);
        x.stroke();
      }
      x.textAlign = 'center';
      x.fillStyle = green;
      fit(x, id === 'snacks' ? 'EVENING SNACKS' : m.title.toUpperCase(), cx + w / 2, 76, w * 0.84, 31, HAND, 400);
      fit(x, m.text.replace(/ /g, '').replace('-', ' - '), cx + w / 2, 112, w * 0.88, 21, HAND, 400);
      x.textAlign = 'left';
      x.fillStyle = blue;
      const list = dishList(t.menu[id]);
      const step = Math.min(44, 350 / list.length);
      list.forEach((l, k) => fit(x, l, cx + 16 + R() * 5, 156 + k * step + (R() - 0.5) * 3, w - 28, Math.min(29, step * 0.8), HAND, 400));
      cx += w;
    });
    x.beginPath();
    x.moveTo(8, 132);
    x.lineTo(1016, 130);
    x.stroke();
    x.restore();
    // ---- labels on the counters
    x.textAlign = 'center';
    for (const s of SLOT_ORDER) {
      const [px, py, w, h] = TODAY[`label:${s as Slot}`];
      const dish = t.dishes?.[s];
      x.fillStyle = dish ? '#fdfcf6' : '#cfd3d5';
      x.fillRect(px, py, w, h);
      if (!dish) continue;
      x.strokeStyle = '#1f634a';
      x.lineWidth = 4;
      x.strokeRect(px + 3, py + 3, w - 6, h - 6);
      x.fillStyle = /chicken|egg|omlette/i.test(dish.name) ? '#a3271f' : '#1f634a';
      fit(x, dish.name.toUpperCase(), px + w / 2, py + h / 2 + 1, w * 0.88, 34, SANS, 800);
    }
    // ---- the hanging screen
    {
      const [px, py, w, h] = TODAY.screen;
      const g = x.createLinearGradient(0, py, 0, py + h);
      g.addColorStop(0, '#0d3b66');
      g.addColorStop(1, '#0a6a7c');
      x.fillStyle = g;
      x.fillRect(px, py, w, h);
      t.screen.forEach((l, i) => {
        x.fillStyle = i === 0 ? '#ffe08a' : '#eaf6ff';
        fit(x, l, px + w / 2, py + 44 + i * 50, w * 0.9, i === 0 ? 44 : 34, SANS, i === 0 ? 800 : 600);
      });
    }
    this.tex.needsUpdate = true;
  }
}
