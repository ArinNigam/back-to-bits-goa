// Every small sign, notice and painting of the Library in one canvas texture and one merged mesh:
// one draw call for all of them. The spots come from the model's MK_decal_* markers.
// All pictures are drawn here from scratch; they only echo the mood of what hangs in the real building.
import * as THREE from 'three';
import type { Hero, Marker } from '../../world/hero';

const SIZE = 1024;
const PAD = 3;
type Ctx = CanvasRenderingContext2D;
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** pixels per metre: small lettering needs more than a big painting */
const DENSITY: Record<string, number> = { sign: 150, section: 170, rules: 190, clock: 170, emblem: 150, posters: 100, inkart: 100, voxpop: 135, slats: 78, ocean: 80, jungle: 76, bigface: 84 };

function fitText(c: Ctx, lines: string[], r: Rect, color: string, font: string, weight = 700, fill = 0.9): void {
  let size = r.h / (lines.length * 1.22);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < 40; i++) {
    c.font = `${weight} ${size}px ${font}`;
    if (Math.max(...lines.map((l) => c.measureText(l).width)) <= r.w * fill) break;
    size *= 0.94;
  }
  c.fillStyle = color;
  lines.forEach((l, i) => c.fillText(l, r.x + r.w / 2, r.y + r.h / 2 + (i - (lines.length - 1) / 2) * size * 1.18));
}

const SANS = '"Helvetica Neue", Arial, sans-serif';
const HAND = '"Marker Felt", "Comic Sans MS", cursive';

function drawClock(c: Ctx, r: Rect, hours: number): void {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const q = r.w / 2;
  c.fillStyle = '#EFE8D6';
  c.fillRect(r.x, r.y, r.w, r.h);
  c.fillStyle = '#6B3F22';
  c.beginPath();
  c.arc(cx, cy, q * 0.98, 0, 7);
  c.fill();
  c.fillStyle = '#F7F3E6';
  c.beginPath();
  c.arc(cx, cy, q * 0.8, 0, 7);
  c.fill();
  c.strokeStyle = '#222';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    c.lineWidth = i % 3 ? 1.5 : 3;
    c.beginPath();
    c.moveTo(cx + Math.sin(a) * q * 0.74, cy - Math.cos(a) * q * 0.74);
    c.lineTo(cx + Math.sin(a) * q * 0.62, cy - Math.cos(a) * q * 0.62);
    c.stroke();
  }
  const hand = (turn: number, len: number, w: number) => {
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.sin(turn * Math.PI * 2) * q * len, cy - Math.cos(turn * Math.PI * 2) * q * len);
    c.stroke();
  };
  hand((hours % 12) / 12, 0.42, 4);
  hand(hours % 1, 0.62, 2.5);
}

const PAINT: Record<string, (c: Ctx, r: Rect, e: Record<string, any>) => void> = {
  sign(c, r, e) {
    c.fillStyle = e.bg ?? '#1E7A5C';
    c.fillRect(r.x, r.y, r.w, r.h);
    fitText(c, String(e.text).split('|'), r, e.fg ?? '#fff', SANS);
  },
  // the green pointed boards that hang over the stacks
  section(c, r, e) {
    c.fillStyle = '#EFE9DA';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.fillStyle = '#0F6B50';
    c.beginPath();
    c.moveTo(r.x, r.y);
    c.lineTo(r.x + r.w, r.y);
    c.lineTo(r.x + r.w, r.y + r.h * 0.84);
    c.lineTo(r.x + r.w / 2, r.y + r.h);
    c.lineTo(r.x, r.y + r.h * 0.84);
    c.fill();
    fitText(c, String(e.text).split('|'), { x: r.x, y: r.y + r.h * 0.03, w: r.w, h: r.h * 0.84 }, '#fff', SANS);
  },
  clock(c, r) {
    drawClock(c, r, 10.15);
  },
  // a plain ring with an open book: deliberately not the institute's emblem
  emblem(c, r) {
    c.fillStyle = '#24262C';
    c.fillRect(r.x, r.y, r.w, r.h);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const q = r.w / 2;
    c.strokeStyle = '#C9CDD2';
    c.lineWidth = 2.5;
    for (const k of [0.92, 0.74]) {
      c.beginPath();
      c.arc(cx, cy, q * k, 0, 7);
      c.stroke();
    }
    c.fillStyle = '#C9CDD2';
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(cx + s * 2, cy - q * 0.22);
      c.quadraticCurveTo(cx + s * q * 0.3, cy - q * 0.4, cx + s * q * 0.52, cy - q * 0.24);
      c.lineTo(cx + s * q * 0.52, cy + q * 0.26);
      c.quadraticCurveTo(cx + s * q * 0.3, cy + q * 0.12, cx + s * 2, cy + q * 0.3);
      c.fill();
    }
  },
  rules(c, r) {
    c.fillStyle = '#F6F2E6';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.fillStyle = '#1E7A5C';
    c.fillRect(r.x, r.y, r.w, r.h * 0.14);
    fitText(c, ['LIBRARY HOURS'], { x: r.x, y: r.y, w: r.w, h: r.h * 0.14 }, '#fff', SANS, 800);
    const rows: [string, string][] = [
      ['Mon - Fri', '9 am - 12 midnight'],
      ['Saturday', '9 am - 8 pm'],
      ['Sun, holidays', '10 am - 8 pm'],
      ['Exam period', '9 am - 2 am'],
      ['Reading hall, 1st floor', '24 x 7'],
    ];
    const fs = r.h * 0.052;
    c.textBaseline = 'middle';
    rows.forEach(([a, b], i) => {
      const y = r.y + r.h * (0.22 + i * 0.078);
      c.font = `600 ${fs}px ${SANS}`;
      c.fillStyle = '#2A2A2A';
      c.textAlign = 'left';
      c.fillText(a, r.x + r.w * 0.05, y);
      c.textAlign = 'right';
      c.fillStyle = i === 4 ? '#A3262A' : '#2A2A2A';
      c.fillText(b, r.x + r.w * 0.95, y);
    });
    c.fillStyle = '#1E7A5C';
    c.fillRect(r.x + r.w * 0.05, r.y + r.h * 0.61, r.w * 0.9, 1.5);
    c.textAlign = 'left';
    c.fillStyle = '#2A2A2A';
    ['No food, drinks or phones', 'Bags in the cloak room', 'Staff will re-shelve books', 'Reserve at the issue counter'].forEach((t, i) => {
      c.font = `500 ${fs}px ${SANS}`;
      c.fillText('- ' + t, r.x + r.w * 0.05, r.y + r.h * (0.665 + i * 0.068));
    });
    fitText(c, ['Late fine: Rs 5 / day / book'], { x: r.x, y: r.y + r.h * 0.915, w: r.w, h: r.h * 0.075 }, '#A3262A', SANS, 800);
  },
  voxpop(c, r) {
    const R = rng(7);
    c.fillStyle = '#B9BCBF';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.fillStyle = '#F7F8F6';
    c.fillRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
    c.save();
    c.beginPath();
    c.rect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
    c.clip();
    fitText(c, ['VOX POP'], { x: r.x, y: r.y + 4, w: r.w * 0.5, h: r.h * 0.2 }, '#B3202C', HAND);
    fitText(c, ['compre se pehle aakhri raat?'], { x: r.x + r.w * 0.45, y: r.y + 6, w: r.w * 0.53, h: r.h * 0.13 }, '#24408E', HAND, 500);
    const notes: [string, number, number, string, number][] = [
      ['Ek chapter aur, phir CNC', 0.27, 0.34, '#1F6B3A', -4],
      ['PYQ bhej do koi pls', 0.74, 0.32, '#22242A', 3],
      ['slides hi final hai', 0.24, 0.53, '#B3202C', 5],
      ['AC > hostel fan', 0.66, 0.5, '#24408E', -3],
      ['so jaao yaar :)', 0.82, 0.67, '#1F6B3A', 7],
      ['tut sheet = compre (sach!)', 0.34, 0.71, '#22242A', -2],
      ['GPA is a social construct', 0.62, 0.87, '#B3202C', 2],
      ['lite lo', 0.13, 0.88, '#24408E', -9],
    ];
    c.textAlign = 'center';
    for (const [t, x, y, col, rot] of notes) {
      c.save();
      c.translate(r.x + r.w * x, r.y + r.h * y);
      c.rotate((rot * Math.PI) / 180);
      c.font = `500 ${r.h * 0.105}px ${HAND}`;
      c.fillStyle = col;
      c.fillText(t, 0, 0);
      c.restore();
    }
    c.strokeStyle = '#B3202C';
    c.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const x = r.x + r.w * (0.1 + R() * 0.8);
      const y = r.y + r.h * (0.4 + R() * 0.5);
      c.beginPath();
      c.arc(x, y, 5 + R() * 5, 0, 7);
      c.stroke();
    }
    c.restore();
  },
  posters(c, r) {
    const R = rng(21);
    c.fillStyle = '#E4E2DA';
    c.fillRect(r.x, r.y, r.w, r.h);
    const cols = ['#F2EFE6', '#D9DDE2', '#C94F2D', '#E9D9A8', '#2F5C8A', '#F2EFE6', '#222428', '#E8E4DA'];
    const n = 5;
    const m = 3;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const w = r.w / n - 5;
        const h = r.h / m - 5;
        const x = r.x + 3 + (i * r.w) / n + R() * 2;
        const y = r.y + 3 + (j * r.h) / m + R() * 2;
        const col = cols[Math.floor(R() * cols.length)];
        const dark = col === '#222428' || col === '#2F5C8A' || col === '#C94F2D';
        c.fillStyle = col;
        c.fillRect(x, y, w, h);
        c.fillStyle = dark ? '#F2E9D0' : '#3A3A3E';
        c.fillRect(x + 3, y + 4, w * (0.4 + R() * 0.45), 4);
        c.globalAlpha = 0.55;
        for (let k = 0; k < 6; k++) c.fillRect(x + 3, y + h * 0.45 + k * 4, w * (0.5 + R() * 0.35), 1.5);
        c.globalAlpha = 1;
        c.fillStyle = ['#7FA8B8', '#D9A94A', '#A8635A', '#8AA06A'][Math.floor(R() * 4)];
        c.fillRect(x + 3, y + 11, w - 6, h * 0.24);
      }
  },
  // deep blue sea with a big curling creature and jellyfish lights
  ocean(c, r) {
    const R = rng(3);
    const g = c.createLinearGradient(r.x, r.y, r.x + r.w * 0.4, r.y + r.h);
    g.addColorStop(0, '#0B2F66');
    g.addColorStop(0.5, '#1467A8');
    g.addColorStop(1, '#071C40');
    c.fillStyle = g;
    c.fillRect(r.x, r.y, r.w, r.h);
    c.save();
    c.beginPath();
    c.rect(r.x, r.y, r.w, r.h);
    c.clip();
    for (let i = 0; i < 46; i++) {
      c.strokeStyle = ['rgba(120,200,235,.35)', 'rgba(30,110,175,.6)', 'rgba(8,34,80,.55)', 'rgba(190,232,245,.28)'][i % 4];
      c.lineWidth = 1 + R() * 6;
      const cx = r.x + r.w * 0.52;
      const cy = r.y + r.h * 0.55;
      const q = r.w * (0.08 + R() * 0.62);
      const a = R() * 6.3;
      c.beginPath();
      c.ellipse(cx, cy, q, q * 0.72, 0.5, a, a + 0.8 + R() * 1.6);
      c.stroke();
    }
    c.fillStyle = '#0A2450';
    c.beginPath();
    c.ellipse(r.x + r.w * 0.5, r.y + r.h * 0.56, r.w * 0.24, r.h * 0.13, -0.5, 0, 7);
    c.fill();
    c.fillStyle = '#8FD0E6';
    c.beginPath();
    c.ellipse(r.x + r.w * 0.54, r.y + r.h * 0.62, r.w * 0.17, r.h * 0.06, -0.5, 0, 7);
    c.fill();
    for (let i = 0; i < 70; i++) {
      c.fillStyle = `rgba(215,242,250,${0.3 + R() * 0.6})`;
      c.fillRect(r.x + R() * r.w, r.y + R() * r.h, 1 + R() * 2, 1 + R() * 2);
    }
    c.restore();
  },
  // loud swirls cut into vertical slats, with a hint of a face
  slats(c, r) {
    const R = rng(11);
    const cols = ['#D9306B', '#2F6FC0', '#F0B030', '#7A3FA0', '#EFE7DC', '#1E9FB8', '#E8622A', '#24284E', '#F3A0B8'];
    c.save();
    c.beginPath();
    c.rect(r.x, r.y, r.w, r.h);
    c.clip();
    c.fillStyle = '#C93A78';
    c.fillRect(r.x, r.y, r.w, r.h);
    for (let i = 0; i < 90; i++) {
      c.strokeStyle = cols[Math.floor(R() * cols.length)];
      c.lineWidth = 3 + R() * 10;
      const a = R() * 6.3;
      const q = r.h * (0.18 + R() * 0.75);
      c.beginPath();
      c.ellipse(r.x + r.w * 0.52, r.y + r.h * 0.5, q * 1.25, q, 0.3, a, a + 0.5 + R());
      c.stroke();
    }
    // the face is only suggested: a warm oval, brows, closed eyes, a mouth, all broken up by more colour
    c.globalAlpha = 0.8;
    c.fillStyle = '#E2A877';
    c.beginPath();
    c.ellipse(r.x + r.w * 0.5, r.y + r.h * 0.52, r.w * 0.15, r.h * 0.36, 0.22, 0, 7);
    c.fill();
    c.globalAlpha = 0.75;
    for (let i = 0; i < 34; i++) {
      c.strokeStyle = ['#D9306B', '#7A3FA0', '#F0B030', '#1E9FB8', '#F6D9B8', '#24284E'][Math.floor(R() * 6)];
      c.lineWidth = 2 + R() * 6;
      const x = r.x + r.w * (0.34 + R() * 0.32);
      const y = r.y + r.h * (0.12 + R() * 0.76);
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + 14, y - 16, x + 26 * R(), y + 20, x + 34 - R() * 60, y + 10 + R() * 22);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.strokeStyle = '#1B1C38';
    c.lineCap = 'round';
    for (const s of [-1, 1]) {
      const ex = r.x + r.w * (0.5 + s * 0.06);
      const ey = r.y + r.h * (0.45 + s * 0.02);
      c.lineWidth = 3;
      c.beginPath();
      c.arc(ex, ey - 4, r.h * 0.05, 0.35, 2.8);
      c.stroke();
      c.lineWidth = 4;
      c.beginPath();
      c.arc(ex, ey + 2, r.h * 0.09, 3.7, 5.6);
      c.stroke();
    }
    c.strokeStyle = '#A8323C';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(r.x + r.w * 0.49, r.y + r.h * 0.63, r.h * 0.07, 0.5, 2.5);
    c.stroke();
    const n = 26;
    for (let i = 0; i < n; i++) {
      const g = c.createLinearGradient(r.x + (i * r.w) / n, 0, r.x + ((i + 1) * r.w) / n, 0);
      g.addColorStop(0, 'rgba(255,255,255,.34)');
      g.addColorStop(0.45, 'rgba(255,255,255,0)');
      g.addColorStop(0.86, 'rgba(10,8,30,.28)');
      g.addColorStop(1, 'rgba(10,8,30,.7)');
      c.fillStyle = g;
      c.fillRect(r.x + (i * r.w) / n, r.y, r.w / n + 0.5, r.h);
    }
    c.restore();
  },
  // forest at night: a big cat above, a boy reading below
  jungle(c, r) {
    const R = rng(5);
    c.save();
    c.beginPath();
    c.rect(r.x, r.y, r.w, r.h);
    c.clip();
    const g = c.createLinearGradient(r.x, r.y, r.x + r.w, r.y);
    g.addColorStop(0, '#06281F');
    g.addColorStop(0.55, '#0F5A46');
    g.addColorStop(0.8, '#A79A2C');
    g.addColorStop(1, '#2C5A22');
    c.fillStyle = g;
    c.fillRect(r.x, r.y, r.w, r.h);
    for (let i = 0; i < 130; i++) {
      c.strokeStyle = ['#0A3B2E', '#1C7A52', '#2FA06A', '#5A7A1E', '#0B2A3E', '#12586A', '#C2B23A'][Math.floor(R() * (i > 90 ? 7 : 6))];
      c.globalAlpha = 0.5 + R() * 0.4;
      c.lineWidth = 1 + R() * 5;
      const x = r.x + R() * r.w;
      const y = r.y + R() * r.h;
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + (R() - 0.5) * 50, y + R() * 30, x + (R() - 0.5) * 60, y + 30 + R() * 30, x + (R() - 0.5) * 40, y + 50 + R() * 50);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.fillStyle = '#101C3A';
    c.beginPath();
    c.ellipse(r.x + r.w * 0.44, r.y + r.h * 0.22, r.w * 0.19, r.h * 0.12, 0.12, 0, 7);
    c.fill();
    c.beginPath();
    c.arc(r.x + r.w * 0.27, r.y + r.h * 0.2, r.h * 0.1, 0, 7);
    c.fill();
    for (const lx of [0.33, 0.38, 0.52, 0.57]) c.fillRect(r.x + r.w * lx, r.y + r.h * 0.26, r.w * 0.026, r.h * 0.2);
    c.fillStyle = '#E8D24A';
    c.fillRect(r.x + r.w * 0.245, r.y + r.h * 0.185, 3, 2);
    c.fillRect(r.x + r.w * 0.275, r.y + r.h * 0.185, 3, 2);
    c.fillStyle = 'rgba(214,236,228,.75)';
    c.fillRect(r.x + r.w * 0.68, r.y + r.h * 0.2, r.w * 0.045, r.h * 0.55);
    c.fillStyle = '#A8683C';
    c.beginPath();
    c.ellipse(r.x + r.w * 0.79, r.y + r.h * 0.75, r.w * 0.035, r.h * 0.13, 0.3, 0, 7);
    c.fill();
    c.beginPath();
    c.arc(r.x + r.w * 0.765, r.y + r.h * 0.57, r.h * 0.06, 0, 7);
    c.fill();
    c.fillStyle = '#F2EAD0';
    c.fillRect(r.x + r.w * 0.725, r.y + r.h * 0.7, r.w * 0.04, r.h * 0.05);
    c.restore();
  },
  // black board with a laughing face in white strokes (nobody in particular)
  // the big framed portrait at the end of the hall: Dr A P J Abdul Kalam, drawn as a black-and-white mosaic
  bigface(c, r) {
    const R = rng(9);
    c.save();
    c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
    c.fillStyle = '#14161D'; c.fillRect(r.x, r.y, r.w, r.h);
    const h = r.h, cx = r.x + r.w * 0.5, cy = r.y + h * 0.5;
    const P = (x: number, y: number): [number, number] => [cx + x * h, cy + y * h];
    // shape: list of points joined by smooth curves
    const blob = (pts: number[][], fill: string) => {
      c.beginPath();
      const q = pts.map((p) => P(p[0], p[1])), n = q.length;
      c.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
      for (let i = 0; i < n; i++) { const b = q[(i + 1) % n]; c.quadraticCurveTo(q[i][0], q[i][1], (q[i][0] + b[0]) / 2, (q[i][1] + b[1]) / 2); }
      c.closePath(); c.fillStyle = fill; c.fill();
    };
    const line = (pts: number[][], w: number, col: string) => {
      c.beginPath(); c.lineCap = 'round'; c.lineWidth = w * h; c.strokeStyle = col;
      const q = pts.map((p) => P(p[0], p[1])); c.moveTo(...q[0]);
      for (let i = 1; i < q.length - 1; i++) c.quadraticCurveTo(...q[i], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2);
      c.lineTo(...q[q.length - 1]); c.stroke();
    };
    // jacket and collar
    blob([[-0.62, 0.62], [-0.5, 0.36], [-0.2, 0.27], [0.1, 0.33], [0.4, 0.3], [0.62, 0.42], [0.72, 0.62]], '#3E414A');
    // the long silver hair, behind the face: full on both sides, curling out at the jaw
    blob([[-0.02, -0.47], [-0.22, -0.44], [-0.34, -0.28], [-0.37, -0.05], [-0.42, 0.12], [-0.3, 0.2], [-0.1, 0.15], [0.14, 0.16], [0.32, 0.22], [0.43, 0.12], [0.37, -0.06], [0.36, -0.28], [0.22, -0.45]], '#A9A8A6');
    // face
    blob([[0, -0.33], [-0.17, -0.3], [-0.235, -0.12], [-0.235, 0.06], [-0.17, 0.24], [-0.06, 0.345], [0.06, 0.345], [0.17, 0.24], [0.235, 0.06], [0.235, -0.12], [0.17, -0.3]], '#B9B2A8');
    blob([[0.05, -0.3], [0.2, -0.26], [0.235, -0.05], [0.22, 0.1], [0.14, 0.27], [0.04, 0.34], [0.1, 0.15], [0.12, -0.05]], '#8F8981');
    // hair in front: the middle parting, two heavy waves over the forehead
    blob([[0.0, -0.44], [-0.2, -0.42], [-0.31, -0.26], [-0.34, 0.0], [-0.4, 0.14], [-0.27, 0.13], [-0.235, -0.06], [-0.2, -0.17], [-0.1, -0.23], [-0.01, -0.35]], '#DAD9D6');
    blob([[0.0, -0.44], [0.2, -0.42], [0.31, -0.26], [0.34, 0.0], [0.41, 0.14], [0.27, 0.13], [0.235, -0.06], [0.2, -0.17], [0.1, -0.23], [0.01, -0.35]], '#C4C3C1');
    for (let i = 0; i < 15; i++) for (const s of [-1, 1]) {
      const t = i / 14;
      line([[s * 0.012, -0.425 + t * 0.06], [s * (0.13 + 0.06 * (1 - t)), -0.42 + t * 0.17], [s * (0.33 - t * 0.1), -0.22 + t * 0.08], [s * (0.35 - t * 0.09), 0.0 + t * 0.03], [s * (0.41 - t * 0.12), 0.15 - t * 0.02]], 0.004 + 0.004 * R(), i % 3 ? 'rgba(245,244,240,.55)' : 'rgba(50,50,56,.6)');
    }
    // brows, eyes, nose, moustache-less wide smile, cheeks
    const ink = '#23232A';
    for (const s of [-1, 1]) {
      line([[s * 0.045, -0.085], [s * 0.1, -0.125], [s * 0.175, -0.085]], 0.02, '#5B5855');
      blob([[s * 0.05, -0.035], [s * 0.1, -0.062], [s * 0.155, -0.035], [s * 0.1, -0.012]], '#E9E5DC');
      c.fillStyle = ink; c.beginPath(); c.arc(...P(s * 0.1, -0.037), 0.021 * h, 0, 7); c.fill();
      line([[s * 0.045, -0.035], [s * 0.1, -0.068], [s * 0.165, -0.032]], 0.011, ink);
      line([[s * 0.06, 0.012], [s * 0.11, 0.024], [s * 0.16, 0.002]], 0.007, '#77706A');
      line([[s * 0.052, 0.085], [s * 0.1, 0.12], [s * 0.122, 0.18]], 0.009, '#6F6861');
    }
    line([[-0.03, -0.05], [-0.036, 0.04], [-0.056, 0.085]], 0.008, '#8A837B');
    blob([[-0.06, 0.085], [-0.03, 0.06], [0.03, 0.06], [0.06, 0.085], [0.03, 0.112], [-0.03, 0.112]], '#A39B91');
    line([[-0.05, 0.1], [-0.02, 0.112], [0.02, 0.112], [0.05, 0.1]], 0.01, '#4B4642');
    line([[-0.1, 0.17], [-0.04, 0.188], [0.04, 0.188], [0.1, 0.168]], 0.013, ink);
    line([[-0.06, 0.212], [0, 0.226], [0.06, 0.21]], 0.012, '#8A7F77');
    line([[-0.07, -0.2], [0, -0.212], [0.07, -0.2]], 0.005, '#8A837B');
    line([[-0.08, -0.165], [0, -0.177], [0.08, -0.165]], 0.005, '#8A837B');
    // the hand under the cheek
    blob([[-0.6, 0.62], [-0.44, 0.34], [-0.33, 0.24], [-0.22, 0.3], [-0.24, 0.42], [-0.36, 0.62]], '#9C958B');
    for (let i = 0; i < 4; i++) line([[-0.35 + i * 0.03, 0.36 + i * 0.022], [-0.27 + i * 0.02, 0.22 + i * 0.042], [-0.2 + i * 0.022, 0.15 + i * 0.05]], 0.042, i % 2 ? '#ABA49A' : '#BBB4A9');
    for (let i = 0; i < 3; i++) line([[-0.325 + i * 0.03, 0.365 + i * 0.022], [-0.245 + i * 0.02, 0.24 + i * 0.045], [-0.185 + i * 0.022, 0.175 + i * 0.05]], 0.006, '#57524D');
    // mosaic: dark grout over everything, tiles slightly uneven
    const g = h / 62;
    c.lineWidth = Math.max(0.6, g * 0.16); c.strokeStyle = 'rgba(14,16,22,.5)';
    for (let y = r.y; y < r.y + h; y += g) { c.beginPath(); c.moveTo(r.x, y); c.lineTo(r.x + r.w, y); c.stroke(); }
    for (let x = r.x; x < r.x + r.w; x += g) { c.beginPath(); c.moveTo(x, r.y); c.lineTo(x, r.y + h); c.stroke(); }
    for (let i = 0; i < 900; i++) { c.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.16)'; c.fillRect(r.x + Math.floor(R() * r.w / g) * g, r.y + Math.floor(R() * 62) * g, g, g); }
    c.restore();
  },
  // pen drawing: courtyard steps, arches and trees
  inkart(c, r) {
    const R = rng(13);
    c.fillStyle = '#1B1B1D';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.fillStyle = '#F5F3EC';
    c.fillRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8);
    c.save();
    c.beginPath();
    c.rect(r.x + 5, r.y + 5, r.w - 10, r.h - 10);
    c.clip();
    c.strokeStyle = '#1A1A1C';
    c.lineWidth = 1.4;
    for (let i = 0; i < 9; i++) {
      const y = r.y + r.h * (0.62 + i * 0.04);
      c.beginPath();
      c.moveTo(r.x + r.w * (0.3 - i * 0.025), y);
      c.lineTo(r.x + r.w * (0.72 + i * 0.03), y + 2);
      c.stroke();
    }
    c.fillStyle = '#1A1A1C';
    for (let i = 0; i < 3; i++) {
      const x = r.x + r.w * (0.34 + i * 0.13);
      c.beginPath();
      c.arc(x + 6, r.y + r.h * 0.4, 6, Math.PI, 0);
      c.lineTo(x + 12, r.y + r.h * 0.6);
      c.lineTo(x, r.y + r.h * 0.6);
      c.fill();
    }
    c.strokeRect(r.x + r.w * 0.28, r.y + r.h * 0.3, r.w * 0.48, r.h * 0.31);
    for (let i = 0; i < 420; i++) {
      const side = R() < 0.5 ? 0.17 : 0.83;
      const x = r.x + r.w * (side + (R() - 0.5) * 0.36);
      const y = r.y + r.h * (0.08 + R() * (R() < 0.75 ? 0.34 : 0.88));
      c.beginPath();
      c.arc(x, y, 1 + R() * 3.4, R() * 6, R() * 6 + 3);
      c.stroke();
    }
    c.restore();
  },
};

export interface Atlas {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  setClock(hours: number): void;
  dispose(): void;
}

export function buildAtlas(hero: Hero, anisotropy: number): Atlas | null {
  const items = hero.markersOf('decal');
  if (!items.length) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#8a8a84';
  c.fillRect(0, 0, SIZE, SIZE);

  // shelf packing, tallest first
  const px = items
    .map((m) => {
      const d = DENSITY[String(m.extras.kind)] ?? 100;
      return { m, w: Math.min(SIZE - 8, Math.ceil(Number(m.extras.w) * d)), h: Math.ceil(Number(m.extras.h) * d) };
    })
    .sort((a, b) => b.h - a.h);
  const rects = new Map<Marker, Rect>();
  const clocks: Rect[] = [];
  let x = PAD;
  let y = PAD;
  let row = 0;
  for (const p of px) {
    if (x + p.w + PAD > SIZE) {
      x = PAD;
      y += row + PAD * 2;
      row = 0;
    }
    if (y + p.h + PAD > SIZE) {
      console.warn(`[library] sign atlas is full, "${p.m.name}" left out`);
      continue;
    }
    const r = { x, y, w: p.w, h: p.h };
    rects.set(p.m, r);
    row = Math.max(row, p.h);
    x += p.w + PAD * 2;
    const kind = String(p.m.extras.kind);
    if (kind === 'clock') clocks.push(r);
    c.save();
    (PAINT[kind] ?? PAINT.sign)(c, r, p.m.extras);
    c.restore();
  }

  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const [m, r] of rects) {
    const w = Number(m.extras.w) / 2;
    const h = Number(m.extras.h) / 2;
    const u0 = r.x / SIZE;
    const u1 = (r.x + r.w) / SIZE;
    const v0 = 1 - (r.y + r.h) / SIZE;
    const v1 = 1 - r.y / SIZE;
    for (const side of m.extras.double ? [1, -1] : [1]) {
      const base = pos.length / 3;
      n.set(0, 0, side).applyQuaternion(m.quaternion);
      for (const [sx, sy, uu, vv] of [
        [-1, -1, u0, v0],
        [1, -1, u1, v0],
        [1, 1, u1, v1],
        [-1, 1, u0, v1],
      ] as const) {
        v.set(sx * w * side, sy * h, 0.004 * side).applyQuaternion(m.quaternion).add(m.position);
        pos.push(v.x, v.y, v.z);
        nor.push(n.x, n.y, n.z);
        uv.push(uu, vv);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  const material = new THREE.MeshStandardMaterial({ name: 'flat_in_atlas', map: tex, roughness: 0.7 });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'library:signs';
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  let shown = -1;
  return {
    mesh,
    material,
    setClock(hours) {
      const t = Math.floor(hours * 12);
      if (t === shown) return;
      shown = t;
      for (const r of clocks) drawClock(c, r, hours);
      tex.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      material.dispose();
      tex.dispose();
    },
  };
}
