// The street furniture itself. Every function returns one geometry standing on the ground at its origin.
// Local frame: +z is the front (a lamp's arm, a bench's sitter and a sign's reader face +z).
// Shapes and colours follow research/raw/visual_style.md section 5 and the frames it cites.
import * as THREE from 'three';
import { Geo, thicken, type P2, type P3 } from './geo';

const BLACK = '#17191b';
const STEEL = '#8f9799';
const CONCRETE = '#a9a296';
const STONE = '#6f6257';
const WOOD = '#6d4a30';

/** where the light sits, per lamp model: offsets in the lamp's own frame */
export const LAMP_HEADS = {
  curl: [[0, 4.98, 0.92]] as P3[],
  twin: [[-1.32, 6.3, 0], [1.32, 6.3, 0]] as P3[],
  steel: [[0, 8.12, 1.72]] as P3[],
  solar: [[0, 4.42, 1.02]] as P3[],
  bollard: [[0, 0.82, 0]] as P3[],
};
export type LampKind = keyof typeof LAMP_HEADS;

function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number): [number, number][] {
  const o: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return o;
}

/** Black post with one arm curling over the footpath: the lawns and the A side. */
export function lampCurl(far = false): THREE.BufferGeometry {
  const g = new Geo();
  const s = far ? 4 : 8;
  g.color(BLACK);
  g.box(0, 0.11, 0, 0.4, 0.22, 0.4);
  if (!far) g.box(0, 0.3, 0, 0.27, 0.18, 0.27);
  g.cyl(0, 0.2, 0, 4.4, 0.062, 0.045, s, false);
  const bend = arc(0.42, 4.6, 0.42, Math.PI, Math.PI * 0.42, far ? 2 : 6).map(([z, y]) => [0, y, z] as P3);
  g.tube([...bend, [0, 5.05, 0.72]], 0.036, far ? 3 : 6);
  g.box(0, 5.04, 0.92, 0.2, 0.08, 0.46, '');
  if (!far) g.cyl(0, 4.5, 0, 0.12, 0.066, 0.066, s, false);
  return g.build();
}

/** Black post with two curled arms, like a lyre: the avenue median near the gate. */
export function lampTwin(far = false): THREE.BufferGeometry {
  const g = new Geo();
  const s = far ? 4 : 10;
  g.color('#75706a').cyl(0, 0, 0, 0.16, 0.36, 0.34, far ? 6 : 14);
  g.color(BLACK);
  g.cyl(0, 0.14, 0, 0.5, 0.17, 0.085, s, false);
  g.cyl(0, 0.6, 0, 5.6, 0.075, 0.05, s, false);
  if (!far) {
    g.cyl(0, 6.2, 0, 0.18, 0.045, 0.0, 6, false);
    g.cyl(0, 5.1, 0, 0.14, 0.085, 0.085, s, false);
    g.color('#8d918f').box(0, 1.3, 0.12, 0.22, 0.34, 0.12, '');
    g.color(BLACK);
  }
  for (const k of [-1, 1]) {
    const p: P3[] = [[0, 5.55, 0], [k * 0.22, 5.2, 0], [k * 0.55, 5.02, 0], [k * 0.88, 5.12, 0], [k * 1.06, 5.45, 0], [k * 1.1, 5.9, 0], [k * 1.14, 6.32, 0]];
    g.tube(far ? [p[0], p[2], p[4], p[6]] : p, 0.036, far ? 3 : 6);
    g.at(k * 1.32, 6.38, 0, 0, () => g.box(0, 0, 0, 0.5, 0.08, 0.2, ''), 0, k * 0.16);
  }
  return g.build();
}

/** Tall galvanised pole with a short arm: outer roads and the sports grounds. */
export function lampSteel(far = false): THREE.BufferGeometry {
  const g = new Geo();
  const s = far ? 4 : 8;
  g.color(CONCRETE).box(0, 0.09, 0, 0.5, 0.18, 0.5);
  g.color(STEEL);
  g.cyl(0, 0.15, 0, 7.85, 0.095, 0.05, s, false);
  g.tube([[0, 7.95, 0], [0, 8.12, 0.7], [0, 8.2, 1.4]], 0.032, far ? 3 : 6);
  g.color('#a6adae').box(0, 8.18, 1.72, 0.26, 0.09, 0.66, '');
  if (!far) g.color('#767d7f').box(0, 1.15, 0.13, 0.2, 0.36, 0.12, '');
  return g.build();
}

/** Solar street light of the children's park: a tilted panel over a small LED arm. */
export function lampSolar(far = false): THREE.BufferGeometry {
  const g = new Geo();
  g.color(CONCRETE).box(0, 0.12, 0, 0.42, 0.24, 0.42);
  g.color(STEEL).cyl(0, 0.2, 0, 4.7, 0.06, 0.05, far ? 4 : 8, false);
  g.tube([[0, 4.3, 0], [0, 4.46, 0.8]], 0.026, far ? 3 : 5);
  g.color('#cfd3d2').box(0, 4.47, 1.02, 0.2, 0.07, 0.46, '');
  g.at(0, 5.02, 0, 0, () => {
    g.color('#4d5357').box(0, -0.02, 0, 1.2, 0.04, 0.84, '');
    g.color('#1b2a4a').box(0, 0.012, 0, 1.12, 0.03, 0.76);
  }, 0.3);
  if (!far) g.color('#3b3f41').box(0, 3.7, -0.14, 0.34, 0.4, 0.2, '');
  return g.build();
}

/** Knee-high bollard light of the newer blocks. */
export function lampBollard(): THREE.BufferGeometry {
  const g = new Geo();
  g.color('#3a3632').cyl(0, 0, 0, 0.7, 0.075, 0.075, 8, false);
  g.cyl(0, 0.9, 0, 0.07, 0.095, 0.08, 8);
  return g.build();
}

/** Glowing parts, drawn with the night material. */
export function lampGlow(kind: LampKind): THREE.BufferGeometry {
  const g = new Geo();
  const warm = '#ffd9a0';
  const cool = '#fff0d8';
  if (kind === 'curl') g.color(warm).box(0, 4.985, 0.92, 0.15, 0.04, 0.38, 't');
  else if (kind === 'steel') g.color(cool).box(0, 8.12, 1.75, 0.2, 0.04, 0.52, 't');
  else if (kind === 'solar') g.color(cool).box(0, 4.42, 1.02, 0.15, 0.04, 0.38, 't');
  else if (kind === 'bollard') g.color(warm).cyl(0, 0.7, 0, 0.2, 0.066, 0.066, 8, false);
  else for (const k of [-1, 1]) g.color(warm).at(k * 1.32, 6.33, 0, 0, () => g.box(0, 0, 0, 0.42, 0.04, 0.15, 't'), 0, k * 0.16);
  return g.build();
}

// ------------------------------------------------------------------ seats

/** S-profile concrete bench from the bench road by the sports ground. */
export function benchS(): THREE.BufferGeometry {
  const g = new Geo();
  const line: P2[] = [[0.2, 0.05], [0.08, 0.09], [0.0, 0.2], [0.06, 0.33], [0.2, 0.42], [0.3, 0.445], [0.12, 0.425], [-0.06, 0.41], [-0.19, 0.46], [-0.27, 0.6], [-0.33, 0.78], [-0.41, 0.86]];
  // one curved foot under the seat, one sweep for seat and back
  const seat: P2[] = line.slice(5).map(([x, y]) => [x, y]);
  const foot: P2[] = [[0.22, 0.05], [0.02, 0.07], [-0.08, 0.17], [-0.04, 0.3], [0.08, 0.4]];
  g.color('#b3aa9b');
  g.at(0, 0, 0, -Math.PI / 2, () => {
    g.prism(thicken(seat, 0.075), 1.6);
    g.prism(thicken(foot, 0.09), 1.6);
  });
  g.color('#8d857a').box(0, 0.025, 0.02, 1.7, 0.05, 0.66);
  return g.build();
}

/** Iron frame with timber slats, as under the gateway and on the lawns. */
export function benchSlat(): THREE.BufferGeometry {
  const g = new Geo();
  g.color('#24211f');
  for (const x of [-0.68, 0.68]) {
    g.tube([[x, 0, 0.24], [x, 0.4, 0.2], [x, 0.42, -0.2], [x, 0.86, -0.34]], 0.022, 5);
    g.tube([[x, 0, -0.3], [x, 0.42, -0.18]], 0.022, 5);
    g.tube([[x, 0.42, 0.2], [x, 0.63, 0.18], [x, 0.63, -0.26]], 0.018, 5);
  }
  g.color(WOOD);
  for (let i = 0; i < 5; i++) g.box(0, 0.445, 0.2 - i * 0.1, 1.6, 0.03, 0.075, '');
  for (let i = 0; i < 4; i++) g.at(0, 0.54 + i * 0.1, -0.245 - i * 0.031, 0, () => g.box(0, 0, 0, 1.6, 0.075, 0.03, ''), -0.3);
  return g.build();
}

/** Flat stone slab on two rubble piers. */
export function benchStone(): THREE.BufferGeometry {
  const g = new Geo();
  g.color('#8a6a55').box(-0.6, 0.2, 0, 0.32, 0.4, 0.42).box(0.6, 0.2, 0, 0.32, 0.4, 0.42);
  g.color('#a49a8c').box(0, 0.43, 0, 1.8, 0.09, 0.5, '');
  return g.build();
}

// ------------------------------------------------------------------ bins, water, boards

export function wheelieBin(body: string): THREE.BufferGeometry {
  const g = new Geo();
  g.color(body);
  const w0 = 0.21;
  const w1 = 0.28;
  const d0 = 0.24;
  const d1 = 0.34;
  const h0 = 0.1;
  const h1 = 0.94;
  const a: P3[] = [[-w0, h0, d0], [w0, h0, d0], [w0, h0, -d0], [-w0, h0, -d0]];
  const b: P3[] = [[-w1, h1, d1], [w1, h1, d1], [w1, h1, -d1], [-w1, h1, -d1]];
  for (let i = 0; i < 4; i++) g.quad(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]);
  g.color(body, 0.82).box(0, 0.965, 0, 0.62, 0.05, 0.76, '');
  g.box(0, 0.93, -0.38, 0.5, 0.05, 0.06, '');
  g.color('#151515');
  for (const x of [-0.24, 0.24]) g.at(x, 0.11, -0.26, 0, () => g.cyl(0, -0.03, 0, 0.06, 0.11, 0.11, 8), 0, Math.PI / 2);
  g.color('#e8e4d8').quad([-0.1, 0.55, 0.305], [0.1, 0.55, 0.305], [0.1, 0.72, 0.325], [-0.1, 0.72, 0.325]);
  return g.build();
}

/** Drinking-water point: steel cooler on a tiled plinth with a small roof. */
export function waterPoint(): THREE.BufferGeometry {
  const g = new Geo();
  g.color('#d9cdb4').box(0, 0.3, 0, 1.3, 0.6, 0.7);
  g.color('#7f4a3c').box(0, 0.63, 0, 1.36, 0.06, 0.76, '');
  g.color('#b9c0c2').box(0, 1.15, -0.08, 1.1, 0.98, 0.5, 'b');
  g.color('#8c9496').box(0, 0.78, 0.24, 1.1, 0.05, 0.2, '');
  g.color('#d8dcdd');
  for (const x of [-0.3, 0, 0.3]) g.box(x, 1.02, 0.2, 0.05, 0.06, 0.1, '').box(x, 0.97, 0.24, 0.03, 0.08, 0.03, '');
  g.color('#d9cdb4').box(-0.72, 1.15, -0.05, 0.12, 2.3, 0.6).box(0.72, 1.15, -0.05, 0.12, 2.3, 0.6).box(0, 1.15, -0.38, 1.56, 2.3, 0.08);
  g.color('#a5523f').at(0, 2.42, 0, 0, () => g.box(0, 0, 0, 1.9, 0.08, 1.3, ''), 0.14);
  return g.build();
}

/** Roadside notice board: two posts, a cork board under a little tiled roof. The papers come from the sign atlas. */
export function noticeBoard(): THREE.BufferGeometry {
  const g = new Geo();
  g.color('#4b3527').box(-0.88, 1.05, 0, 0.1, 2.1, 0.1).box(0.88, 1.05, 0, 0.1, 2.1, 0.1);
  g.color('#5f4431').box(0, 1.4, 0, 1.7, 1.1, 0.07, '');
  g.color('#a5523f');
  g.at(0, 2.16, 0.16, 0, () => g.box(0, 0, 0, 2.2, 0.05, 0.42, ''), 0.42);
  g.at(0, 2.16, -0.16, 0, () => g.box(0, 0, 0, 2.2, 0.05, 0.42, ''), -0.42);
  return g.build();
}

export function bollard(): THREE.BufferGeometry {
  const g = new Geo();
  g.color('#c9bfab').cyl(0, 0, 0, 0.72, 0.11, 0.1, 10, false);
  g.lathe(0, 0, [[0.1, 0.72], [0.075, 0.79], [0, 0.82]], 10);
  g.color('#7f4a3c').cyl(0, 0.5, 0, 0.09, 0.113, 0.111, 10, false);
  return g.build();
}

/** Water-filled plastic road barrier. */
export function barrier(body: string): THREE.BufferGeometry {
  const g = new Geo();
  g.color(body);
  const prof: P2[] = [[-0.24, 0], [0.24, 0], [0.24, 0.22], [0.13, 0.42], [0.1, 0.92], [-0.1, 0.92], [-0.13, 0.42], [-0.24, 0.22]];
  g.at(0, 0, 0, Math.PI / 2, () => g.prism(prof, 1.3));
  g.color(body, 0.35);
  for (const x of [-0.36, 0.36]) for (const s of [-1, 1]) g.at(x, 0.12, s * 0.242, s > 0 ? 0 : Math.PI, () => g.quad([-0.17, -0.09, 0], [0.17, -0.09, 0], [0.17, 0.07, 0], [-0.17, 0.07, 0]));
  g.color('#f1ece0');
  for (const s of [-1, 1]) g.at(0, 0.7, s * 0.122, s > 0 ? 0 : Math.PI, () => g.quad([-0.55, -0.07, 0], [0.55, -0.07, 0], [0.55, 0.07, 0], [-0.55, 0.07, 0]), -0.06);
  return g.build();
}

/** One or two posts for a sign. Heights and spacing vary per sign, so this is generated on demand. */
export function posts(h: number, gap: number, color = '#7d8486', r = 0.035): THREE.BufferGeometry {
  const g = new Geo();
  g.color(color);
  for (const x of gap > 0 ? [-gap / 2, gap / 2] : [0]) g.cyl(x, 0, 0, h, r, r, 6);
  return g.build();
}

/** White milestone with a yellow top. */
export function milestone(): THREE.BufferGeometry {
  const g = new Geo();
  const side = (w: number, y0: number, y1: number, round: boolean): P2[] => (round ? [[-w, y0], [w, y0], ...arc(0, y1, w, 0, Math.PI, 8)] : [[-w, y0], [w, y0], [w, y1], [-w, y1]]) as P2[];
  g.color('#ece8dc').prism(side(0.24, 0, 0.55, false), 0.18);
  g.color('#d9a514').prism(side(0.24, 0.55, 0.6, true), 0.18);
  return g.build();
}

// ------------------------------------------------------------------ parked vehicles

function wheel(g: Geo, x: number, y: number, z: number, r: number, w: number, seg: number): void {
  g.at(x, y, z, 0, () => {
    g.color('#141414').cyl(0, -w / 2, 0, w, r, r, seg);
    g.color('#9a9d9f').cyl(0, w / 2, 0, 0.012, r * 0.58, r * 0.5, seg);
  }, 0, x > 0 ? -Math.PI / 2 : Math.PI / 2);
}

/** Small hatchback, front towards +z. Body panels are white so the instance colour paints them. */
export function car(far = false): THREE.BufferGeometry {
  const g = new Geo();
  const side: P2[] = far
    ? [[-1.85, 0.3], [1.85, 0.3], [1.85, 0.72], [0.85, 0.92], [-1.75, 0.95]]
    : [[-1.84, 0.34], [-1.7, 0.24], [1.72, 0.24], [1.88, 0.36], [1.86, 0.62], [1.68, 0.78], [0.86, 0.93], [-1.72, 0.97], [-1.86, 0.72]];
  g.color('#f4f4f4');
  g.at(0, 0, 0, -Math.PI / 2, () => g.prism(side, 1.62));
  // cabin: glass box with a painted roof
  const b = [0.78, -1.62, 0.92]; // front, rear, sill height
  const t = [0.12, -1.3, 1.45];
  const wb = 0.76;
  const wt = 0.6;
  const A: P3[] = [[-wb, b[2], b[0]], [wb, b[2], b[0]], [wb, b[2] + 0.03, b[1]], [-wb, b[2] + 0.03, b[1]]];
  const B: P3[] = [[-wt, t[2], t[0]], [wt, t[2], t[0]], [wt, t[2], t[1]], [-wt, t[2], t[1]]];
  g.color('#15191d');
  for (let i = 0; i < 4; i++) g.quad(A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i]);
  g.color('#f4f4f4').box(0, 1.47, (t[0] + t[1]) / 2, 1.24, 0.05, 1.46);
  if (far) {
    g.color('#141414').box(0, 0.24, 1.15, 1.6, 0.44, 0.56).box(0, 0.24, -1.15, 1.6, 0.44, 0.56);
    return g.build();
  }
  // pillars between the side windows
  for (const s of [-1, 1]) {
    for (const z of [-0.42, -1.24]) g.tube([[s * wb * 1.005, 0.93, z], [s * wt * 1.02, 1.46, z + (z < -1 ? 0.05 : 0)]], 0.032, 4);
    g.color('#2b2e30').box(s * 0.82, 0.5, 0, 0.012, 0.03, 2.1, '').color('#f4f4f4');
    g.box(s * 0.86, 0.98, 0.52, 0.16, 0.1, 0.08, '');
  }
  g.color('#1c1e20').box(0, 0.44, 1.885, 1.0, 0.16, 0.02, '').box(0, 0.4, -1.87, 1.3, 0.1, 0.02, '');
  g.color('#e6ebee');
  for (const s of [-1, 1]) g.box(s * 0.62, 0.66, 1.8, 0.3, 0.13, 0.14, '');
  g.color('#a3181a');
  for (const s of [-1, 1]) g.box(s * 0.68, 0.76, -1.81, 0.16, 0.24, 0.08, '');
  g.color('#eeeeea').box(0, 0.42, 1.9, 0.44, 0.1, 0.01, '').box(0, 0.58, -1.87, 0.44, 0.1, 0.02, '');
  for (const s of [-1, 1]) for (const z of [1.16, -1.16]) wheel(g, s * 0.73, 0.29, z, 0.29, 0.19, 12);
  return g.build();
}

/** Parked scooter on its stand, front towards +z. */
export function scooter(far = false): THREE.BufferGeometry {
  const g = new Geo();
  const k = far ? 5 : 10;
  g.color('#f2f2f2');
  const rear: P2[] = [[-0.78, 0.44], [-0.55, 0.3], [-0.16, 0.3], [-0.08, 0.62], [-0.78, 0.7]];
  g.at(0, 0, 0, -Math.PI / 2, () => {
    g.prism(rear, 0.3);
    if (!far) g.prism([[-0.1, 0.24], [0.42, 0.24], [0.42, 0.31], [-0.1, 0.31]], 0.32);
    g.prism([[0.36, 0.28], [0.5, 0.28], [0.44, 0.92], [0.34, 0.92]], 0.36);
  });
  g.color('#1a1a1c').box(0, 0.74, -0.42, 0.27, 0.1, 0.7, '');
  g.color('#17181a');
  g.tube([[0, 0.9, 0.4], [0, 1.04, 0.34]], 0.03, 5);
  g.tube([[-0.33, 1.05, 0.26], [-0.12, 1.04, 0.35], [0.12, 1.04, 0.35], [0.33, 1.05, 0.26]], 0.017, 4);
  if (!far) {
    g.color('#f2f2f2').box(0, 1.0, 0.42, 0.22, 0.17, 0.12, '');
    g.color('#eef2f2').box(0, 1.0, 0.485, 0.14, 0.09, 0.02, '');
    g.color('#a3181a').box(0, 0.6, -0.79, 0.18, 0.08, 0.03, '');
    g.color('#8d9294').tube([[0.12, 0.3, 0.52], [0.07, 0.62, 0.44]], 0.018, 4);
    for (const s of [-1, 1]) g.color('#1a1a1c').tube([[s * 0.3, 1.05, 0.28], [s * 0.36, 1.25, 0.3]], 0.007, 3).ball(s * 0.36, 1.28, 0.3, 0.055, 0.04, 0.012, 6, 4);
  }
  for (const z of [0.55, -0.55]) {
    g.at(0, 0.23, z, 0, () => {
      g.color('#141414').cyl(0, -0.045, 0, 0.09, 0.23, 0.23, k);
      g.at(0, 0, 0, 0, () => g.disc(0, 0.045, 0, 0.23, k), Math.PI);
      g.color('#8d9294').cyl(0, -0.06, 0, 0.12, 0.09, 0.09, 6);
    }, 0, Math.PI / 2);
  }
  return g.build();
}

/** Broad-leaved clump for Shanti Kunj. */
export function leafyClump(seed: number): THREE.BufferGeometry {
  const g = new Geo();
  let a = seed * 1.7;
  const greens = ['#3f6b2c', '#4f7d33', '#35602b', '#5e8a3a'];
  for (let i = 0; i < 9; i++) {
    a += 2.4;
    const l = 0.75 + ((i * 37 + seed * 13) % 10) * 0.05;
    const w = 0.15 + ((i * 17 + seed) % 5) * 0.018;
    const up = 0.95 - i * 0.055;
    g.color(greens[(i + seed) % 4]);
    g.at(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06, a, () => {
      const p: P3[] = [[0, 0, 0.02], [0, up * 0.75, l * 0.3], [0, up, l * 0.66], [0, up * 0.8, l]];
      const ww = [0.02, w, w * 0.95, 0.01];
      for (let k = 0; k < 3; k++) {
        const [A, B] = [p[k], p[k + 1]];
        g.quad([-ww[k], A[1], A[2]], [ww[k], A[1], A[2]], [ww[k + 1], B[1], B[2]], [-ww[k + 1], B[1], B[2]]);
        g.quad([ww[k], A[1], A[2]], [-ww[k], A[1], A[2]], [-ww[k + 1], B[1], B[2]], [ww[k + 1], B[1], B[2]]);
      }
    });
  }
  return g.build();
}

export function rock(seed: number): THREE.BufferGeometry {
  const g = new Geo();
  g.color(seed % 2 ? '#7d6a58' : STONE).ball(0, 0.16, 0, 0.42, 0.27, 0.32, 7, 4);
  for (let i = 0; i < g.pos.length; i += 3) {
    const n = Math.sin(g.pos[i] * 9 + seed) * Math.cos(g.pos[i + 2] * 8 + seed * 2);
    g.pos[i] *= 1 + n * 0.12;
    g.pos[i + 1] = Math.max(-0.1, g.pos[i + 1] * (1 + n * 0.2));
  }
  return g.build();
}
