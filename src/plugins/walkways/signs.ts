// All lettering of the walkways on one 512 px canvas: the green direction boards of the D-Spine, notices,
// the clearance warning and the stencil on the gateways. One draw call per group of signs.
import * as THREE from 'three';

export type SignKind = 'ovalD' | 'ovalWest' | 'ovalEast' | 'cc' | 'tlc' | 'adm' | 'nab' | 'dh' | 'dmess' | 'caution' | 'parkR' | 'parkL' | 'board' | 'boardB' | 'poster' | 'posterB' | 'posterC' | 'ovalDL' | 'ovalDR';

const S = 512;
/** height of the canvas: one more band below the first 512 rows, for the boards of the D-side gateway */
const SH = 640;
// x, y, w, h in canvas pixels, and the real width in metres
const RECT: Record<SignKind, [number, number, number, number, number]> = {
  ovalD: [0, 0, 170, 112, 0.62],
  ovalWest: [171, 0, 170, 112, 0.62],
  ovalEast: [342, 0, 170, 112, 0.62],
  cc: [0, 114, 150, 74, 0.34],
  tlc: [0, 190, 150, 54, 0.34],
  adm: [0, 246, 150, 54, 0.34],
  nab: [152, 114, 150, 40, 0.34],
  dh: [152, 156, 150, 40, 0.34],
  dmess: [152, 198, 150, 40, 0.34],
  caution: [304, 114, 208, 72, 0.95],
  parkR: [304, 188, 208, 34, 1.15],
  parkL: [304, 224, 208, 34, 1.15],
  board: [0, 302, 210, 140, 1.5],
  boardB: [212, 302, 210, 140, 1.5],
  poster: [424, 302, 86, 122, 0.3],
  posterB: [152, 240, 42, 60, 0.21],
  posterC: [196, 240, 42, 60, 0.21],
  ovalDL: [0, 448, 250, 164, 0.8],
  ovalDR: [256, 448, 250, 164, 0.8],
};

const SANS = '"Helvetica Neue", Arial, sans-serif';
const GREEN = '#0f6b48';

function arrow(x: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, dir: 1 | -1): void {
  const a = cx - (dir * w) / 2;
  const b = cx + (dir * w) / 2;
  const n = b - dir * h * 0.95;
  x.beginPath();
  x.moveTo(a, cy - h * 0.22);
  x.lineTo(n, cy - h * 0.22);
  x.lineTo(n, cy - h / 2);
  x.lineTo(b, cy);
  x.lineTo(n, cy + h / 2);
  x.lineTo(n, cy + h * 0.22);
  x.lineTo(a, cy + h * 0.22);
  x.fill();
}

function text(x: CanvasRenderingContext2D, t: string, cx: number, cy: number, size: number, max: number, font = SANS, weight = 700): void {
  let s = size;
  do {
    x.font = `${weight} ${s}px ${font}`;
    s *= 0.95;
  } while (x.measureText(t).width > max && s > 4);
  x.fillText(t, cx, cy);
}

function oval(x: CanvasRenderingContext2D, k: SignKind, right: [string, string], left: [string, string]): void {
  const [X, Y, W, H] = RECT[k];
  const cx = X + W / 2;
  const cy = Y + H / 2;
  x.fillStyle = '#f2f4ee';
  x.beginPath();
  x.ellipse(cx, cy, W / 2 - 1, H / 2 - 1, 0, 0, 7);
  x.fill();
  x.fillStyle = GREEN;
  x.beginPath();
  x.ellipse(cx, cy, W / 2 - 5, H / 2 - 5, 0, 0, 7);
  x.fill();
  x.strokeStyle = '#f2f4ee';
  x.lineWidth = 1.5;
  x.strokeRect(cx - 50, cy - 38, 100, 36);
  x.strokeRect(cx - 50, cy + 2, 100, 36);
  x.fillStyle = '#ffffff';
  text(x, right[0], cx - 20, cy - 28, 18, 58);
  text(x, right[1], cx - 20, cy - 11, 18, 58);
  arrow(x, cx + 30, cy - 20, 30, 21, 1);
  text(x, left[0], cx + 20, cy + 12, 18, 58);
  text(x, left[1], cx + 20, cy + 29, 18, 58);
  arrow(x, cx - 30, cy + 20, 30, 21, -1);
}

/** Oval green board with a list of places and one arrow under it (the gateway of the D-side hostels). */
function ovalList(x: CanvasRenderingContext2D, k: SignKind, lines: string[], dir: 1 | -1): void {
  const [X, Y, W, H] = RECT[k];
  const cx = X + W / 2;
  const cy = Y + H / 2;
  x.fillStyle = '#f2f4ee';
  x.beginPath();
  x.ellipse(cx, cy, W / 2 - 1, H / 2 - 1, 0, 0, 7);
  x.fill();
  x.fillStyle = GREEN;
  x.beginPath();
  x.ellipse(cx, cy, W / 2 - 7, H / 2 - 7, 0, 0, 7);
  x.fill();
  x.fillStyle = '#ffffff';
  const lh = 31;
  const top = cy - (lines.length * lh + 26) / 2 + lh / 2 + 2;
  lines.forEach((t, i) => text(x, t, cx, top + i * lh, 29, W * (i === 0 || i === lines.length - 1 ? 0.56 : 0.66)));
  arrow(x, cx, top + lines.length * lh + 1, 78, 22, dir);
}

function plate(x: CanvasRenderingContext2D, k: SignKind): [number, number, number, number] {
  const [X, Y, W, H] = RECT[k];
  x.fillStyle = GREEN;
  x.fillRect(X, Y, W, H);
  x.strokeStyle = '#e8efe6';
  x.lineWidth = 2;
  x.strokeRect(X + 3, Y + 3, W - 6, H - 6);
  x.fillStyle = '#ffffff';
  return [X, Y, W, H];
}

function sheet(x: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number, bg: string, head: string, ink: string, lines: number, seed: number): void {
  x.fillStyle = bg;
  x.fillRect(X, Y, W, H);
  x.fillStyle = ink;
  text(x, head, X + W / 2, Y + H * 0.13, H * 0.15, W * 0.9);
  for (let i = 0; i < lines; i++) {
    const w = W * (0.45 + (((seed * 37 + i * 53) % 100) / 100) * 0.4);
    x.globalAlpha = 0.55;
    x.fillRect(X + W * 0.08, Y + H * (0.27 + (i * 0.66) / lines), w, Math.max(1, H * 0.028));
  }
  x.globalAlpha = 1;
}

function board(x: CanvasRenderingContext2D, k: SignKind, seed: number): void {
  const [X, Y, W, H] = RECT[k];
  x.fillStyle = '#5a3a24';
  x.fillRect(X, Y, W, H);
  x.fillStyle = '#24452b'; // green felt
  x.fillRect(X + 6, Y + 6, W - 12, H - 12);
  x.fillStyle = '#f4e9c8';
  text(x, 'NOTICE BOARD', X + W / 2, Y + 17, 15, W * 0.8);
  const heads = seed ? ['MESS MENU', 'LOST ID CARD', 'AUDITIONS', 'BUS TIMING', 'QUIZ NIGHT', 'ROOM SWAP'] : ['GRAD NOTICE', 'JAM SESSION', 'LOST: UMBRELLA', 'MIDSEM SEATING', 'TREK SIGN-UP', 'MESS REBATE'];
  const bgs = ['#f7f5ec', '#f6e58a', '#f7f5ec', '#bfe0ee', '#f3c2b8', '#f7f5ec'];
  heads.forEach((h, i) => {
    const cx = X + 14 + (i % 3) * 63 + ((i * 7 + seed * 5) % 5);
    const cy = Y + 28 + Math.floor(i / 3) * 52 + ((i * 5 + seed * 3) % 5);
    sheet(x, cx, cy, 52, 46, bgs[(i + seed * 2) % 6], h, '#26231f', 5, i + seed * 6);
    x.fillStyle = '#c0282d';
    x.beginPath();
    x.arc(cx + 26, cy + 1.5, 1.8, 0, 7);
    x.fill();
  });
}

function draw(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = S;
  c.height = SH;
  const x = c.getContext('2d')!;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  // words as read on the reference photo
  oval(x, 'ovalD', ['D 101', 'D 104'], ['DLT 10', 'DLT 9']);
  // same board further along, contents from the map positions of the halls
  oval(x, 'ovalWest', ['DLT 5', 'DLT 6'], ['DLT 8', 'DLT 7']);
  oval(x, 'ovalEast', ['DLT 8', 'DLT 7'], ['DLT 5', 'DLT 6']);

  let [X, Y, W, H] = plate(x, 'cc');
  text(x, 'COMPUTER', X + W / 2, Y + 17, 22, W * 0.86, 'Georgia, serif');
  text(x, 'CENTRE', X + W / 2, Y + 37, 22, W * 0.86, 'Georgia, serif');
  arrow(x, X + W / 2, Y + 58, 96, 16, 1);
  [X, Y, W, H] = plate(x, 'tlc');
  text(x, 'WAY TO TEACHING LEARNING', X + W / 2, Y + 12, 12, W * 0.9);
  text(x, 'CENTER', X + W / 2, Y + 24, 12, W * 0.9);
  text(x, '1st Floor', X + W / 2 - 24, Y + 41, 11, W * 0.5);
  arrow(x, X + W - 34, Y + 41, 44, 13, 1);
  [X, Y, W, H] = plate(x, 'adm');
  text(x, 'ADMISSIONS OFFICE', X + W / 2, Y + 18, 16, W * 0.9);
  text(x, '1st Floor', X + W / 2 - 24, Y + 39, 11, W * 0.5);
  arrow(x, X + W - 34, Y + 39, 44, 13, 1);
  for (const [k, t] of [['nab', 'NAB'], ['dh', 'DH HOSTELS'], ['dmess', 'D-MESS']] as [SignKind, string][]) {
    [X, Y, W, H] = plate(x, k);
    x.textAlign = 'left';
    text(x, t, X + 9, Y + H / 2 + 1, 19, W * 0.66);
    x.textAlign = 'center';
    arrow(x, X + W - 20, Y + H / 2, 24, 19, 1);
  }

  [X, Y, W, H] = RECT.caution;
  x.fillStyle = '#f6f5f1';
  x.fillRect(X, Y, W, H);
  x.fillStyle = '#c3262b';
  x.fillRect(X + 3, Y + 3, W - 6, 27);
  x.fillStyle = '#ffffff';
  text(x, '⚠ CAUTION', X + W / 2, Y + 17, 22, W * 0.9);
  x.fillStyle = '#1c1c1c';
  text(x, 'OVERHEAD CLEARANCE', X + W / 2, Y + 51, 21, W * 0.9);

  for (const [k, d] of [['parkR', 1], ['parkL', -1]] as [SignKind, 1 | -1][]) {
    [X, Y, W, H] = RECT[k];
    x.fillStyle = '#4a3a36';
    text(x, 'NO PARKING', X + W / 2 - d * 24, Y + H / 2, 24, W * 0.7, '"Arial Narrow", Arial, sans-serif', 800);
    arrow(x, X + W / 2 + d * 82, Y + H / 2, 34, 24, d);
  }
  board(x, 'board', 0);
  board(x, 'boardB', 1);
  const po = RECT.poster;
  sheet(x, po[0], po[1], po[2], po[3], '#1d2733', 'OPEN TALK', '#e6d9a8', 8, 3);
  const pb = RECT.posterB;
  sheet(x, pb[0], pb[1], pb[2], pb[3], '#f7f6f0', 'SALE', '#23262b', 6, 4);
  const pc = RECT.posterC;
  sheet(x, pc[0], pc[1], pc[2], pc[3], '#f4dc7a', 'JAM', '#5a1d1d', 6, 5);
  // words as read on the reference video, on the gateway at the end of the Spine
  ovalList(x, 'ovalDL', ['DH-1', 'DH-2', 'D-MESS'], -1);
  ovalList(x, 'ovalDR', ['DH-3  DH-4', 'DH-5  DH-6'], 1);
  return c;
}

export class Signs {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];
  readonly centre = new THREE.Vector3();
  count = 0;

  /** Board centred at (x, y, z) facing the direction (fx, fz), seen from its front. `tilt` leans the top back (tan). */
  add(kind: SignKind, x: number, y: number, z: number, fx: number, fz: number, tilt = 0, scale = 1): void {
    const [X, Y, W, H, m] = RECT[kind];
    const w = (m * scale) / 2;
    const h = (w * H) / W;
    // the viewer's right when looking at the board
    const rx = fz;
    const rz = -fx;
    const base = this.pos.length / 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const back = -tilt * sy * h;
      this.pos.push(x + rx * sx * w + fx * back, y + sy * h, z + rz * sx * w + fz * back);
      this.nor.push(fx, tilt, fz);
      this.uv.push((X + 0.5 + ((sx + 1) / 2) * (W - 1)) / S, 1 - (Y + 0.5 + ((1 - sy) / 2) * (H - 1)) / SH);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.count++;
  }

  build(mat: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    this.centre.copy(g.boundingSphere!.center);
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

export function signMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const t = new THREE.CanvasTexture(draw());
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0, alphaTest: 0.5 });
  m.name = 'walkway_signs';
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  return m;
}
