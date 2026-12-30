// Leaf, frond, blossom and bark images, drawn once on small canvases and packed into one array texture,
// so every plant shares a single material. Images are near-neutral: the colour comes from the geometry.
import * as THREE from 'three';
import { mulberry32 } from '../../world/campus';

export const L = { broad: 0, fine: 1, frond: 2, bamboo: 3, blossom: 4, hedge: 5, bark: 6, blades: 7, conifer: 8, meadow: 9, plain: 10 } as const;
const COUNT = 11;
const S = 256;
type Ctx = CanvasRenderingContext2D;

function shade(v: number, warm = 0): string {
  const c = (k: number) => Math.max(0, Math.min(255, Math.round(v * k * 255)));
  return `rgb(${c(0.93 + warm)},${c(1)},${c(0.74 - warm)})`;
}

function leaf(ctx: Ctx, x: number, y: number, len: number, wid: number, ang: number, v: number, warm = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = shade(v, warm);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.4, -wid, len, 0);
  ctx.quadraticCurveTo(len * 0.4, wid, 0, 0);
  ctx.fill();
  ctx.strokeStyle = shade(v * 1.22, warm);
  ctx.lineWidth = Math.max(0.6, wid * 0.12);
  ctx.beginPath();
  ctx.moveTo(len * 0.05, 0);
  ctx.lineTo(len * 0.9, 0);
  ctx.stroke();
  ctx.restore();
}

/** A roundish bunch of leaves on twigs, dense in the middle and ragged at the rim. */
function cluster(ctx: Ctx, r: () => number, n: number, len: number, wid: number): void {
  const c = S / 2;
  ctx.strokeStyle = 'rgb(120,105,80)';
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.283;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + Math.cos(a) * 92, c + Math.sin(a) * 92);
    ctx.stroke();
  }
  // sprays of leaves along short twigs: an irregular outline with gaps, no centre
  const sprays = 26;
  for (let q = 0; q < sprays; q++) {
    const a = r() * 6.283;
    const d = S * 0.36 * Math.sqrt(r());
    const x0 = c + Math.cos(a) * d;
    const y0 = c + Math.sin(a) * d;
    const dir = r() * 6.283;
    const tone = 0.55 + 0.4 * r();
    const run = 34 + 26 * r();
    const m = Math.ceil(n / sprays);
    for (let i = 0; i < m; i++) {
      const t = i / m - 0.4;
      const x = x0 + Math.cos(dir) * run * t;
      const y = y0 + Math.sin(dir) * run * t;
      const side = i % 2 ? 1 : -1;
      const l = len * (0.75 + 0.5 * r());
      const far = Math.hypot(x - c, y - c) + l;
      if (far > S * 0.49) continue;
      leaf(ctx, x, y, l, wid * (0.8 + 0.5 * r()), dir + side * (0.7 + 0.5 * r()), Math.min(1, tone * (0.86 + 0.28 * r())), (r() - 0.5) * 0.12);
    }
  }
}

const PAINT: ((ctx: Ctx, r: () => number) => void)[] = [
  (c, r) => cluster(c, r, 560, 21, 6.2),
  (c, r) => cluster(c, r, 950, 12, 3.8),
  // frond: rib along v (bottom = base), leaflets sweeping towards the tip
  (ctx, r) => {
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 62; i++) {
        const t = i / 62;
        const y = S - 6 - t * (S - 26);
        const len = S * 0.49 * Math.pow(Math.sin(Math.PI * (0.1 + 0.86 * t)), 0.55);
        const a = -Math.PI / 2 + side * (1.12 - 0.72 * t) + (r() - 0.5) * 0.14;
        leaf(ctx, S / 2, y, len, 4.6, a, 0.62 + 0.34 * r(), (r() - 0.5) * 0.1);
      }
    }
    ctx.strokeStyle = 'rgb(214,214,150)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(S / 2, S);
    ctx.lineTo(S / 2, 10);
    ctx.stroke();
  },
  // bamboo: drooping lance leaves in sprays
  (ctx, r) => {
    for (let i = 0; i < 230; i++) {
      const x = S * (0.14 + 0.72 * r());
      const y = S * (0.04 + 0.62 * r());
      leaf(ctx, x, y, 40 + 26 * r(), 4.6, Math.PI / 2 + (r() - 0.5) * 1.9, 0.55 + 0.42 * r(), 0.05);
    }
  },
  // blossom heads
  (ctx, r) => {
    for (let i = 0; i < 120; i++) {
      const a = r() * 6.283;
      const d = S * 0.44 * Math.sqrt(r());
      const x = S / 2 + Math.cos(a) * d;
      const y = S / 2 + Math.sin(a) * d;
      const v = 0.66 + 0.34 * r();
      const size = 6 + 4 * r();
      for (let p = 0; p < 5; p++) {
        const q = a + p * 1.257;
        const w = v * (0.9 + 0.1 * (p % 2));
        ctx.fillStyle = `rgb(${w * 255},${w * 250},${w * 255})`;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(q) * size * 0.75, y + Math.sin(q) * size * 0.75, size * 0.8, size * 0.48, q, 0, 6.283);
        ctx.fill();
      }
    }
  },
  // clipped hedge face: opaque, tight small leaves
  (ctx, r) => {
    ctx.fillStyle = shade(0.42);
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 1500; i++) {
      const x = r() * S;
      const y = r() * S;
      const a = r() * 6.283;
      const v = 0.42 + 0.55 * (i / 1500) * (0.6 + 0.4 * r());
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -20 && x + ox < S + 20 && y + oy > -20 && y + oy < S + 20) leaf(ctx, x + ox, y + oy, 15, 4.6, a, v, (r() - 0.5) * 0.08);
    }
  },
  // bark
  (ctx, r) => {
    ctx.fillStyle = 'rgb(205,205,205)';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) {
      const v = Math.round(130 + 115 * r());
      ctx.fillStyle = `rgba(${v},${v},${v},0.5)`;
      ctx.fillRect(r() * S, r() * S, 1 + 4 * r(), 20 + 90 * r());
    }
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = 'rgba(90,90,90,0.1)';
      ctx.fillRect(0, (i + 0.5 * r()) * (S / 9), S, 2);
    }
  },
  // strap leaves / grass blades rising from the bottom
  (ctx, r) => {
    for (let i = 0; i < 74; i++) {
      const x = S * (0.3 + 0.4 * r());
      const lean = (x / S - 0.5) * 2.1 + (r() - 0.5) * 0.75;
      const h = S * (0.5 + 0.46 * r());
      const v = 0.52 + 0.46 * r();
      ctx.fillStyle = shade(v, r() * 0.08);
      const w = 3.4 + 2.6 * r();
      const tx = x + lean * h * 0.55;
      ctx.beginPath();
      ctx.moveTo(x - w, S);
      ctx.quadraticCurveTo(x - w + lean * h * 0.12, S - h * 0.6, Math.max(3, Math.min(S - 3, tx)), S - h);
      ctx.quadraticCurveTo(x + w + lean * h * 0.12, S - h * 0.55, x + w, S);
      ctx.fill();
    }
  },
  // conifer spray
  (ctx, r) => {
    for (let i = 0; i < 46; i++) {
      const t = i / 46;
      const y = S - 8 - t * (S - 20);
      for (let s = -1; s <= 1; s += 2) leaf(ctx, S / 2, y, S * 0.46 * (1 - t * 0.72), 5.5, -Math.PI / 2 + s * (1.05 - 0.2 * t) + (r() - 0.5) * 0.12, 0.55 + 0.4 * r());
    }
  },
  // meadow: thin stems with small white heads (tinted in the shader)
  (ctx, r) => {
    for (let i = 0; i < 26; i++) {
      const x = S * (0.2 + 0.6 * r());
      leaf(ctx, x, S, 70 + 90 * r(), 4, -Math.PI / 2 + (r() - 0.5) * 0.9, 0.5 + 0.3 * r());
    }
    for (let i = 0; i < 9; i++) {
      const x = S * (0.15 + 0.7 * r());
      const y = S * (0.1 + 0.45 * r());
      ctx.strokeStyle = shade(0.55);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(S / 2 + (x - S / 2) * 0.4, S);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = 'rgb(255,255,255)';
      for (let p = 0; p < 5; p++) {
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(p * 1.257) * 8, y + Math.sin(p * 1.257) * 8, 8, 5, p * 1.257, 0, 6.283);
        ctx.fill();
      }
    }
  },
  (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, S, S);
  },
];

export function* leafTexture(anisotropy: number): Generator<void, THREE.DataArrayTexture> {
  const data = new Uint8Array(S * S * 4 * COUNT);
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  for (let k = 0; k < COUNT; k++) {
    ctx.clearRect(0, 0, S, S);
    PAINT[k](ctx, mulberry32(91 + k * 7));
    const px = ctx.getImageData(0, 0, S, S).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 200) continue;
      r += px[i];
      g += px[i + 1];
      b += px[i + 2];
      n++;
    }
    // transparent texels carry the mean colour, so mipmaps do not bleed black into leaf edges
    const o = k * S * S * 4;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = ((S - 1 - y) * S + x) * 4; // flip: v = 0 is the bottom of the drawing
        const q = o + (y * S + x) * 4;
        const a = px[i + 3];
        const w = a / 255;
        data[q] = px[i] * w + (r / n) * (1 - w);
        data[q + 1] = px[i + 1] * w + (g / n) * (1 - w);
        data[q + 2] = px[i + 2] * w + (b / n) * (1 - w);
        data[q + 3] = a;
      }
    }
    yield;
  }
  const tex = new THREE.DataArrayTexture(data, S, S, COUNT);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(4, anisotropy);
  tex.needsUpdate = true;
  return tex;
}
