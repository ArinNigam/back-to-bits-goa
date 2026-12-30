// Procedural, tileable detail textures drawn on canvases at load time. No downloads.
import * as THREE from 'three';
import { mulberry32 } from './campus';

function makeCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

/** Tileable value noise field in [0,1], `period` lattice cells across the image. */
function valueNoise(size: number, period: number, seed: number): Float32Array {
  const rnd = mulberry32(seed);
  const lat = new Float32Array(period * period);
  for (let i = 0; i < lat.length; i++) lat[i] = rnd();
  const out = new Float32Array(size * size);
  const s = period / size;
  for (let y = 0; y < size; y++) {
    const fy = y * s;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    const ya = (y0 % period) * period;
    const yb = ((y0 + 1) % period) * period;
    for (let x = 0; x < size; x++) {
      const fx = x * s;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const xa = x0 % period;
      const xb = (x0 + 1) % period;
      const a = lat[ya + xa] + (lat[ya + xb] - lat[ya + xa]) * sx;
      const b = lat[yb + xa] + (lat[yb + xb] - lat[yb + xa]) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}

/** Fractal sum of tileable value noise. */
export function fbm(size: number, basePeriod: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise(size, Math.min(period, size), seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp;
    amp *= gain;
    period *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

type RGB = [number, number, number];

function hex(c: string): RGB {
  const v = parseInt(c.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function lerp3(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function finish(c: HTMLCanvasElement, aniso: number, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

function paint(size: number, fn: (x: number, y: number, i: number) => RGB): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const [r, g, b] = fn(x, y, i);
      d[i * 4] = r < 0 ? 0 : r > 255 ? 255 : r;
      d[i * 4 + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      d[i * 4 + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      d[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export interface GroundTextures {
  soil: THREE.Texture;
  grass: THREE.Texture;
  asphalt: THREE.Texture;
  paver: THREE.Texture;
  noise: THREE.Texture;
}

export function makeGroundTextures(aniso: number, size = 512): GroundTextures {
  // laterite soil: warm red-brown with darker blotches and pale gravel
  const sA = fbm(size, 4, 5, 11);
  const sB = fbm(size, 32, 3, 12);
  const sC = valueNoise(size, size / 2, 13);
  const soilDark = hex('#6c4632');
  const soilMid = hex('#96613f');
  const soilLight = hex('#bb8a5e');
  const soil = paint(size, (_x, _y, i) => {
    let c = lerp3(soilDark, soilMid, Math.min(1, sA[i] * 1.5));
    c = lerp3(c, soilLight, Math.max(0, sB[i] - 0.45) * 1.6);
    const grit = sC[i];
    if (grit > 0.9) c = lerp3(c, [205, 170, 140], (grit - 0.9) * 6);
    else if (grit < 0.08) c = lerp3(c, [70, 40, 30], (0.08 - grit) * 6);
    return c;
  });

  // grass: mid greens, streaky
  const gA = fbm(size, 6, 4, 21);
  const gB = valueNoise(size, size / 2, 22);
  const gC = fbm(size, 48, 2, 23);
  const g1 = hex('#3a5626');
  const g2 = hex('#557431');
  const g3 = hex('#7c9146');
  const grass = paint(size, (_x, _y, i) => {
    let c = lerp3(g1, g2, gA[i]);
    c = lerp3(c, g3, Math.max(0, gC[i] - 0.5) * 1.5);
    const blade = gB[i];
    const k = 0.86 + blade * 0.28;
    return [c[0] * k, c[1] * k, c[2] * k];
  });

  // asphalt: dark grey, fine speckle, a few light chips
  const aA = fbm(size, 8, 3, 31);
  const aB = valueNoise(size, size / 2, 32);
  const aC = valueNoise(size, size / 4, 33);
  const asphalt = paint(size, (_x, _y, i) => {
    let v = 62 + aA[i] * 22 + (aB[i] - 0.5) * 26;
    if (aC[i] > 0.93) v += 38;
    return [v * 1.0, v * 0.95, v * 0.9];
  });

  // interlocking pavers / cement tiles
  const pA = fbm(size, 16, 3, 41);
  const pB = valueNoise(size, size / 2, 42);
  const rnd = mulberry32(43);
  const blocks = 8;
  const tint: number[] = [];
  for (let i = 0; i < blocks * blocks * 2; i++) tint.push(0.9 + rnd() * 0.2);
  const paver = paint(size, (x, y, i) => {
    const bs = size / blocks;
    const row = Math.floor(y / bs);
    const xo = row % 2 === 0 ? 0 : bs / 2;
    const col = Math.floor(((x + xo) % size) / (bs * 2));
    const lx = (x + xo) % (bs * 2);
    const ly = y % bs;
    const edge = Math.min(lx, bs * 2 - lx, ly, bs - ly);
    const t = tint[(row * blocks + col) % tint.length];
    let v = (168 + pA[i] * 26 + (pB[i] - 0.5) * 16) * t;
    if (edge < 1.6) v *= 0.62;
    return [v * 1.0, v * 0.87, v * 0.79];
  });

  // general purpose noise: r = large blotches, g = medium, b = fine
  const nA = fbm(size, 4, 5, 51);
  const nB = fbm(size, 16, 4, 52);
  const nC = valueNoise(size, size / 2, 53);
  const noise = paint(size, (_x, _y, i) => [nA[i] * 255, nB[i] * 255, nC[i] * 255]);

  return {
    soil: finish(soil, aniso),
    grass: finish(grass, aniso),
    asphalt: finish(asphalt, aniso),
    paver: finish(paver, aniso),
    noise: finish(noise, 1, false),
  };
}

/** Plaster wall texture: nearly white with faint stains, multiplied by the wall colour. */
export function makePlasterTexture(aniso: number, size = 256): THREE.Texture {
  const a = fbm(size, 4, 4, 61);
  const b = valueNoise(size, size / 2, 62);
  const c = paint(size, (_x, _y, i) => {
    const v = 226 + a[i] * 26 + (b[i] - 0.5) * 8;
    return [v, v, v];
  });
  return finish(c, aniso);
}

/** Mangalore-tile style roof: rows of half-round tiles, multiplied by the roof colour. */
export function makeRoofTileTexture(aniso: number, size = 256): THREE.Texture {
  const a = fbm(size, 8, 3, 71);
  const rows = 8;
  const cols = 8;
  const c = paint(size, (x, y, i) => {
    const rh = size / rows;
    const cw = size / cols;
    const ly = (y % rh) / rh;
    const lx = (x % cw) / cw;
    const round = Math.sin(lx * Math.PI); // half-round profile across the tile
    let v = 150 + round * 70 + a[i] * 30;
    v *= 0.78 + ly * 0.3; // each row is shadowed at its top by the row above
    if (ly < 0.08) v *= 0.6;
    return [v, v, v];
  });
  return finish(c, aniso);
}

export function makeConcreteTexture(aniso: number, size = 256): THREE.Texture {
  const a = fbm(size, 4, 5, 81);
  const b = valueNoise(size, size / 2, 82);
  const c = paint(size, (_x, _y, i) => {
    const v = 200 + a[i] * 40 + (b[i] - 0.5) * 14;
    return [v, v, v];
  });
  return finish(c, aniso);
}
