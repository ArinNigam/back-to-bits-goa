// Generic buildings generated from map footprints: plinth, walls with a window-bay texture per family,
// roofs prepared offline (tools/build_roofs.py: tiled hips, parapets), water tanks and wall colliders.
// Windows light up at night. A landmark model (GLB) replaces its entries: `remove(id)` hides one building
// and drops its colliders at any time, so models can arrive after the game has started.
import * as THREE from 'three';
import type { Game, System } from '../core/game';
import type { Building, Campus, XZ } from './campus';
import { hashString, mulberry32, ringArea } from './campus';
import { makeConcreteTexture } from './textures';
import { detailTexture } from './detail';
import type { Physics } from '../physics/physics';
import { bytes, json } from '../core/net';

type Collider = ReturnType<Physics['addTrimesh']>;

type FacadeKind = 'hostel' | 'academic' | 'hall' | 'house' | 'brick' | 'shed';

/** One building's entry in public/data/roofs.json. */
interface RoofEntry {
  t0: number; // first triangle in roofs.bin
  n: [number, number, number, number]; // triangle counts: tile, flat, soffit, wall-coloured
  wall: string;
  trim: string | null;
  lower: string | null; // colour of a brick ground storey, if any
  tile: string;
  flat: string;
  levels: number;
  lh: number;
  facade: FacadeKind | 'plain';
  lit: number; // share of windows lit in the evening
  extra: number; // parapet: the wall continues this far above the roof slab
  rise: number;
  tanks: [number, number][];
  /** courtyards the map does not show but the photos do (inferred) */
  holes?: XZ[][];
  deck: number;
}

interface RoofData {
  tris: number;
  buildings: Record<string, RoofEntry>;
}

const BAY: Record<FacadeKind, number> = { hostel: 3.3, academic: 3.6, hall: 5.0, house: 3.3, brick: 3.6, shed: 4.0 };

const FALLBACK: RoofEntry = {
  t0: 0,
  n: [0, 0, 0, 0],
  wall: '#EEDFC0',
  trim: null,
  lower: null,
  tile: '#C56A4B',
  flat: '#B5AFA3',
  levels: 2,
  lh: 3.25,
  facade: 'house',
  lit: 0.3,
  extra: 0,
  rise: 0,
  tanks: [],
  deck: 0.12,
};

// ---------------------------------------------------------------------------------------------- textures

/** A window-bay tile (one bay wide, one storey tall) and the matching mask of its glass. Tinted by vertex colour. */
function makeFacade(kind: FacadeKind, aniso: number): { map: THREE.Texture; mask: THREE.Texture } {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const mc = document.createElement('canvas');
  mc.width = mc.height = 64;
  const mx = mc.getContext('2d')!;
  mx.fillStyle = '#000';
  mx.fillRect(0, 0, 64, 64);
  const k = 64 / S;
  const rnd = mulberry32(hashString(kind) ^ 0x9e37);
  const glass = (x: number, y: number, w: number, h: number) => {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#3b4f5c');
    g.addColorStop(1, '#202d36');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(x + 2, y + 2, w * 0.3, h - 4);
    mx.fillStyle = '#fff';
    mx.fillRect(x * k, y * k, w * k, h * k);
  };

  ctx.fillStyle = kind === 'brick' ? '#d8d8d8' : '#f5f5f5';
  ctx.fillRect(0, 0, S, S);

  if (kind === 'shed') {
    // corrugated cladding: vertical ribs, a rust-stained skirt
    for (let x = 0; x < S; x += 8) {
      const g = ctx.createLinearGradient(x, 0, x + 8, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.16)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.10)');
      g.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 8, S);
    }
    ctx.fillStyle = 'rgba(90,60,40,0.10)';
    ctx.fillRect(0, S * 0.8, S, S * 0.2);
  } else {
    if (kind === 'brick') {
      // brick courses
      const rows = 20;
      const bh = S / rows;
      for (let j = 0; j < rows; j++) {
        for (let i = -1; i < 6; i++) {
          const bw = S / 5;
          const x = i * bw + (j % 2 ? bw / 2 : 0);
          const t = 0.78 + rnd() * 0.2;
          ctx.fillStyle = `rgb(${Math.round(255 * t)},${Math.round(255 * t)},${Math.round(255 * t)})`;
          ctx.fillRect(x + 1, j * bh + 1, bw - 2, bh - 2);
        }
      }
    }
    // weather streaks from the monsoon
    for (let i = 0; i < 240; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      ctx.fillStyle = `rgba(95,88,80,${0.012 + rnd() * 0.03})`;
      ctx.fillRect(x, y, 1 + rnd() * 2, 10 + rnd() * 46);
    }
    // slab line at the foot of each storey
    ctx.fillStyle = 'rgba(0,0,0,0.11)';
    ctx.fillRect(0, S - 9, S, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, S - 11, S, 2);

    const frame = (x: number, y: number, w: number, h: number, shade: boolean, col = '#5b4a40') => {
      if (shade) {
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(x - 8, y - 3, w + 16, 14);
        ctx.fillStyle = '#dcdcdc';
        ctx.fillRect(x - 11, y - 14, w + 22, 11);
      }
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#d2d2d2';
      ctx.fillRect(x - 5, y + h, w + 10, 6);
      ctx.fillStyle = 'rgba(0,0,0,0.13)';
      ctx.fillRect(x - 5, y + h + 6, w + 10, 5);
      // mildew under the sill
      const g = ctx.createLinearGradient(0, y + h + 8, 0, y + h + 60);
      g.addColorStop(0, 'rgba(70,70,60,0.10)');
      g.addColorStop(1, 'rgba(70,70,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 2, y + h + 8, w + 4, 52);
    };

    if (kind === 'hostel') {
      // small window in a projecting box frame, with a ventilator slot above the next bay's door line
      const x = S * 0.3;
      const y = S * 0.26;
      const w = S * 0.4;
      const h = S * 0.36;
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x - 6, y + 4, w + 18, h + 10); // cast shadow of the box
      ctx.fillStyle = '#e9e9e9';
      ctx.fillRect(x - 10, y - 10, w + 20, h + 20); // the box
      frame(x, y, w, h, false);
      const pane = (w - 12) / 2;
      glass(x + 4, y + 4, pane, h - 8);
      glass(x + 8 + pane, y + 4, pane, h - 8);
      // grille bars
      ctx.fillStyle = 'rgba(210,210,210,0.55)';
      for (let i = 1; i < 4; i++) ctx.fillRect(x + 4, y + 4 + ((h - 8) * i) / 4, w - 8, 1.5);
    } else if (kind === 'academic') {
      // paired narrow windows and a thin band at sill height
      ctx.fillStyle = '#b9a595';
      ctx.fillRect(0, S * 0.69, S, 7);
      for (const x0 of [0.2, 0.56]) {
        const x = S * x0;
        const y = S * 0.2;
        const w = S * 0.24;
        const h = S * 0.46;
        frame(x, y, w, h, true);
        glass(x + 4, y + 4, w - 8, h - 8);
        ctx.fillStyle = '#5b4a40';
        ctx.fillRect(x + 4, y + h * 0.45, w - 8, 3);
      }
    } else if (kind === 'hall') {
      // tall gridded window of a hall
      const x = S * 0.2;
      const y = S * 0.14;
      const w = S * 0.6;
      const h = S * 0.6;
      frame(x, y, w, h, true);
      glass(x + 4, y + 4, w - 8, h - 8);
      ctx.fillStyle = '#5b4a40';
      for (let i = 1; i < 4; i++) ctx.fillRect(x + (w * i) / 4 - 1.5, y + 4, 3, h - 8);
      for (let i = 1; i < 3; i++) ctx.fillRect(x + 4, y + (h * i) / 3 - 1.5, w - 8, 3);
    } else if (kind === 'brick') {
      // arched opening with a pale edge
      const x = S * 0.24;
      const w = S * 0.52;
      const top = S * 0.2;
      const bottom = S * 0.8;
      const r = w / 2;
      ctx.fillStyle = '#f7f7f7';
      ctx.beginPath();
      ctx.moveTo(x - 9, bottom);
      ctx.lineTo(x - 9, top + r);
      ctx.arc(x + r, top + r, r + 9, Math.PI, 0);
      ctx.lineTo(x + w + 9, bottom);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, bottom);
      ctx.lineTo(x, top + r);
      ctx.arc(x + r, top + r, r, Math.PI, 0);
      ctx.lineTo(x + w, bottom);
      ctx.closePath();
      ctx.clip();
      glass(x, top, w, bottom - top);
      ctx.fillStyle = '#4a3a33';
      ctx.fillRect(x + r - 2, top, 4, bottom - top);
      ctx.fillRect(x, top + r, w, 4);
      ctx.restore();
      // mask: the clip above does not apply to the mask canvas, so cut its corners back to the arch
      mx.fillStyle = '#000';
      mx.fillRect(x * k, top * k, r * 0.3 * k, r * 0.3 * k);
      mx.fillRect((x + w - r * 0.3) * k, top * k, r * 0.3 * k, r * 0.3 * k);
    } else {
      // house: plain two-leaf window with a grille
      const x = S * 0.27;
      const y = S * 0.26;
      const w = S * 0.46;
      const h = S * 0.4;
      frame(x, y, w, h, true);
      const pane = (w - 12) / 2;
      glass(x + 4, y + 4, pane, h - 8);
      glass(x + 8 + pane, y + 4, pane, h - 8);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  const mask = new THREE.CanvasTexture(mc);
  mask.wrapS = mask.wrapT = THREE.RepeatWrapping;
  mask.colorSpace = THREE.NoColorSpace;
  return { map, mask };
}

// ---------------------------------------------------------------------------------------------- geometry

class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  seed: number[] = [];
  idx: number[] = [];
  constructor(readonly withSeed = false) {}
  quad(
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    n: [number, number, number],
    uvs: [number, number, number, number],
    color: THREE.Color,
    seed = 0,
    lit = 0,
  ): void {
    const base = this.pos.length / 3;
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    for (let i = 0; i < 4; i++) {
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(color.r, color.g, color.b);
      if (this.withSeed) this.seed.push(seed, lit);
    }
    const [u0, v0, u1, v1] = uvs;
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.withSeed) g.setAttribute('aSeed', new THREE.Float32BufferAttribute(this.seed, 2));
    g.setIndex(new THREE.Uint32BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Offset a ring outward (positive) or inward by `d` metres with mitred corners. Ring must wind so that (-dz, dx) is outward. */
export function offsetRing(ring: XZ[], d: number): XZ[] {
  const n = ring.length;
  const out: XZ[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = ring[(i + n - 1) % n];
    const p1 = ring[i];
    const p2 = ring[(i + 1) % n];
    let ax = p1[0] - p0[0];
    let az = p1[1] - p0[1];
    let bx = p2[0] - p1[0];
    let bz = p2[1] - p1[1];
    const al = Math.hypot(ax, az) || 1;
    const bl = Math.hypot(bx, bz) || 1;
    ax /= al;
    az /= al;
    bx /= bl;
    bz /= bl;
    const n1x = -az;
    const n1z = ax;
    const n2x = -bz;
    const n2z = bx;
    let mx = n1x + n2x;
    let mz = n1z + n2z;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-4) {
      out.push([p1[0] + n1x * d, p1[1] + n1z * d]);
      continue;
    }
    mx /= ml;
    mz /= ml;
    const cos = mx * n1x + mz * n1z;
    const k = Math.min(3, 1 / Math.max(0.2, cos));
    out.push([p1[0] + mx * d * k, p1[1] + mz * d * k]);
  }
  return out;
}

/** Make sure rings wind so that (-dz, dx) points away from the building mass. */
export function normaliseRings(b: { outer: XZ[]; holes: XZ[][] }): { outer: XZ[]; holes: XZ[][] } {
  const outer = ringArea(b.outer) > 0 ? b.outer.slice().reverse() : b.outer;
  const holes = b.holes.map((h) => (ringArea(h) < 0 ? h.slice().reverse() : h));
  return { outer, holes };
}

/** Where one building's triangles sit inside a merged mesh. */
interface Span {
  geo: THREE.BufferGeometry;
  start: number;
  count: number;
}

interface Record_ {
  spans: Span[];
  colliders: Collider[];
  tanks: number[]; // instance indices
}

// ---------------------------------------------------------------------------------------------- the system

export class Buildings implements System {
  readonly group = new THREE.Group();
  /** building id -> roof height above sea level (for labels, NPC logic) */
  readonly topOf = new Map<string, number>();
  private records = new Map<string, Record_>();
  private removed = new Set<string>();
  private uNight = { value: 0 };
  private uLitScale = { value: 1 };
  private tanks: THREE.InstancedMesh | null = null;
  private dirty = new Set<THREE.BufferGeometry>();

  static async create(game: Game, campus: Campus, skip: Set<string> = new Set()): Promise<Buildings> {
    let data: RoofData = { tris: 0, buildings: {} };
    let soup = new Float32Array(0);
    try {
      const [j, b] = await Promise.all([json<RoofData>('data/roofs.json'), bytes('data/roofs.bin')]);
      data = j;
      soup = new Float32Array(b);
    } catch (err) {
      console.warn('[buildings] roofs missing, falling back to flat lids', err);
    }
    return new Buildings(game, campus, skip, data, soup);
  }

  private constructor(
    private game: Game,
    campus: Campus,
    skip: Set<string>,
    data: RoofData,
    soup: Float32Array,
  ) {
    const q = game.quality;
    const kinds: FacadeKind[] = ['hostel', 'academic', 'hall', 'house', 'brick', 'shed'];
    const wallB = new Map<FacadeKind, GeoBuilder>();
    const farB = new Map<FacadeKind, GeoBuilder>();
    for (const k of kinds) {
      wallB.set(k, new GeoBuilder(true));
      farB.set(k, new GeoBuilder(true));
    }
    const blank = new GeoBuilder();
    const farBlank = new GeoBuilder();
    const tile = new GeoBuilder();
    const flat = new GeoBuilder();
    const farTile = new GeoBuilder();
    const farFlat = new GeoBuilder();
    const cWall = new THREE.Color();
    const cLower = new THREE.Color();
    const cTrim = new THREE.Color();
    const cTile = new THREE.Color();
    const cFlat = new THREE.Color();
    const cSoffit = new THREE.Color();
    const cPlinth = new THREE.Color();
    const tankAt: { x: number; y: number; z: number; id: string }[] = [];

    const all: GeoBuilder[] = [...wallB.values(), ...farB.values(), blank, farBlank, tile, flat, farTile, farFlat];
    const marks = new Map<GeoBuilder, number>();
    const pending = new Map<string, { gb: GeoBuilder; start: number; count: number }[]>();

    for (const b of campus.json.buildings) {
      if (skip.has(b.id)) continue;
      const e = data.buildings[b.id] ?? FALLBACK;
      const hasRoof = e !== FALLBACK && e.n[0] + e.n[1] + e.n[2] + e.n[3] > 0;
      const levels = b.levels ?? e.levels;
      const h = b.height ?? levels * e.lh + 0.5;
      const base = b.base ?? campus.heightAt(b.cx, b.cz);
      const top = base + h;
      this.topOf.set(b.id, top + e.rise);
      const rings = normaliseRings(e.holes?.length ? { outer: b.outer, holes: [...b.holes, ...e.holes] } : b);
      const isFar = !b.inside;
      const rnd = mulberry32(hashString(b.id) ^ 0x51);
      const shade = 0.96 + rnd() * 0.08;
      cWall.set(b.wall ?? e.wall).multiplyScalar(shade);
      if (e.lower) cLower.set(e.lower).multiplyScalar(shade);
      if (e.trim) cTrim.set(e.trim);
      cTile.set(b.roof ?? e.tile).multiplyScalar(0.94 + rnd() * 0.12);
      cFlat.set(e.flat).multiplyScalar(0.92 + rnd() * 0.12);
      cSoffit.copy(cWall).multiplyScalar(0.8);
      cPlinth.copy(cWall).multiplyScalar(0.7);
      const seed = (hashString(b.id) % 9973) * 0.37;
      const facade: FacadeKind | 'plain' = e.facade;
      const main = facade === 'plain' ? null : (isFar ? farB : wallB).get(facade)!;
      const brick = (isFar ? farB : wallB).get('brick')!;
      const plain = isFar ? farBlank : blank;
      const plinthTop = isFar ? base : base + 0.45;
      const foot = base - 4; // walls continue below ground so slopes never show a gap
      const rec: Record_ = { spans: [], colliders: [], tanks: [] };
      for (const g of all) marks.set(g, g.idx.length);
      const mine: { gb: GeoBuilder; start: number; count: number }[] = [];
      pending.set(b.id, mine);

      for (const ring of [rings.outer, ...rings.holes]) {
        const n = ring.length;
        for (let i = 0; i < n; i++) {
          const a = ring[i];
          const c = ring[(i + 1) % n];
          const dx = c[0] - a[0];
          const dz = c[1] - a[1];
          const len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const nx = -dz / len;
          const nz = dx / len;
          const nrm: [number, number, number] = [nx, 0, nz];
          if (!isFar) plain.quad([a[0], foot, a[1]], [c[0], foot, c[1]], [c[0], plinthTop, c[1]], [a[0], plinthTop, a[1]], nrm, [0, 0, len / 3, 1.2], cPlinth);
          const y0 = isFar ? foot : plinthTop;
          const bayW = main ? BAY[facade as FacadeKind] : 3.3;
          const bays = Math.max(1, Math.round(len / bayW));
          const windows = !!main && len > bayW * 0.75;
          if (!windows) {
            plain.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], top, c[1]], [a[0], top, a[1]], nrm, [0, 0, len / 3, (top - y0) / 3], cWall);
          } else if (e.lower && levels >= 2 && !isFar) {
            // brick ground storey with arched openings, plaster above
            const y1 = plinthTop + e.lh;
            brick.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], nrm, [0, 0, bays, 1], cLower, seed, e.lit);
            main!.quad([a[0], y1, a[1]], [c[0], y1, c[1]], [c[0], top, c[1]], [a[0], top, a[1]], nrm, [0, 0, bays, levels - 1], cWall, seed + 3.1, e.lit);
          } else {
            main!.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], top, c[1]], [a[0], top, a[1]], nrm, [0, 0, bays, levels], cWall, seed, e.lit);
          }
          if (!isFar) {
            const o = 0.03;
            if (e.trim) {
              plain.quad(
                [a[0] + nx * o, top - 0.46, a[1] + nz * o],
                [c[0] + nx * o, top - 0.46, c[1] + nz * o],
                [c[0] + nx * o, top - 0.1, c[1] + nz * o],
                [a[0] + nx * o, top - 0.1, a[1] + nz * o],
                nrm,
                [0, 0, len / 3, 0.2],
                cTrim,
              );
            }
            if (e.extra > 0) {
              plain.quad([a[0], top, a[1]], [c[0], top, c[1]], [c[0], top + e.extra, c[1]], [a[0], top + e.extra, a[1]], nrm, [0, 0, len / 3, e.extra / 3], cWall);
            }
          }
          if (b.inside) {
            const t = 0.5;
            const ox = -nx * (t / 2 - 0.02);
            const oz = -nz * (t / 2 - 0.02);
            const col = game.physics.addWall(a[0] + ox, a[1] + oz, c[0] + ox, c[1] + oz, foot, top + e.extra, t);
            if (col) rec.colliders.push(col);
          }
        }
      }

      // roof
      const tileB = isFar ? farTile : tile;
      const flatB = isFar ? farFlat : flat;
      if (hasRoof) {
        let t = e.t0 * 9;
        const groups: [GeoBuilder, THREE.Color, boolean][] = [
          [tileB, cTile, true],
          [flatB, cFlat, false],
          [flatB, cSoffit, false],
          [flatB, cWall, false],
        ];
        for (let gi = 0; gi < 4; gi++) {
          const [gb, colr, sloped] = groups[gi];
          for (let k = 0; k < e.n[gi]; k++, t += 9) pushTri(gb, soup, t, top, colr, sloped);
        }
        if (b.inside) {
          // collider: the roof triangles themselves, so nothing can drop into a building and balls roll off the tiles
          const count = e.n[0] + e.n[1] + e.n[3];
          if (count > 0) {
            const v = new Float32Array(count * 9);
            let w = 0;
            let s = e.t0 * 9;
            for (let gi = 0; gi < 4; gi++) {
              for (let k = 0; k < e.n[gi]; k++, s += 9) {
                if (gi === 2) continue;
                for (let m = 0; m < 9; m += 3) {
                  v[w++] = soup[s + m];
                  v[w++] = soup[s + m + 1] + top;
                  v[w++] = soup[s + m + 2];
                }
              }
            }
            const ind = new Uint32Array(count * 3);
            for (let k = 0; k < ind.length; k++) ind[k] = k;
            rec.colliders.push(game.physics.addTrimesh(v, ind));
          }
        }
      } else {
        // no prepared roof: a flat lid
        const contour = rings.outer.map(([x, z]) => new THREE.Vector2(x, z));
        const hs = rings.holes.map((hr) => hr.map(([x, z]) => new THREE.Vector2(x, z)));
        const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
        const verts: XZ[] = [...rings.outer];
        for (const hr of rings.holes) verts.push(...hr);
        const tmp = new Float32Array(9);
        for (const f of faces) {
          for (let m = 0; m < 3; m++) {
            tmp[m * 3] = verts[f[m]][0];
            tmp[m * 3 + 1] = 0.05;
            tmp[m * 3 + 2] = verts[f[m]][1];
          }
          pushTri(flatB, tmp, 0, top, cFlat, false, true);
        }
      }
      for (const [tx, tz] of e.tanks) tankAt.push({ x: tx, y: top + e.deck, z: tz, id: b.id });

      for (const g of all) {
        const start = marks.get(g)!;
        if (g.idx.length > start) mine.push({ gb: g, start, count: g.idx.length - start });
      }
      this.records.set(b.id, rec);
    }

    // materials
    const concrete = makeConcreteTexture(q.anisotropy);
    const blankMat = new THREE.MeshStandardMaterial({ map: concrete, vertexColors: true, roughness: 0.92, metalness: 0 });
    const tileTex = detailTexture('rooftile');
    const tileMat = new THREE.MeshStandardMaterial({ map: tileTex, vertexColors: true, roughness: 0.84, metalness: 0 });
    if (q.tier !== 'low') {
      tileMat.bumpMap = tileTex;
      tileMat.bumpScale = 1.6;
    }
    const flatMat = new THREE.MeshStandardMaterial({ map: concrete, vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    const built = new Map<GeoBuilder, THREE.BufferGeometry>();
    const add = (gb: GeoBuilder, mat: THREE.Material, name: string, shadows: boolean) => {
      if (!gb.idx.length) return;
      const geo = gb.build();
      built.set(gb, geo);
      const m = new THREE.Mesh(geo, mat);
      m.name = name;
      m.castShadow = shadows;
      m.receiveShadow = shadows;
      m.matrixAutoUpdate = false;
      this.group.add(m);
    };
    for (const k of kinds) {
      const { map, mask } = makeFacade(k, q.anisotropy);
      const mat = this.facadeMaterial(map, mask, k);
      add(wallB.get(k)!, mat, `walls_${k}`, true);
      add(farB.get(k)!, mat, `far_walls_${k}`, false);
    }
    add(blank, blankMat, 'walls_plain', true);
    add(farBlank, blankMat, 'far_walls_plain', false);
    add(tile, tileMat, 'roofs_tile', true);
    add(flat, flatMat, 'roofs_flat', true);
    add(farTile, tileMat, 'far_roofs_tile', false);
    add(farFlat, flatMat, 'far_roofs_flat', false);
    // spans were recorded against the builders: point them at the real geometries
    for (const [id, list] of pending) {
      const rec = this.records.get(id)!;
      for (const s of list) {
        const geo = built.get(s.gb);
        if (geo) rec.spans.push({ geo, start: s.start, count: s.count });
      }
    }

    // black water tanks on the flat decks
    if (tankAt.length) {
      const geo = new THREE.CylinderGeometry(0.72, 0.78, 1.25, 10);
      geo.translate(0, 0.625, 0);
      const mat = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.55 });
      const im = new THREE.InstancedMesh(geo, mat, tankAt.length);
      const m4 = new THREE.Matrix4();
      tankAt.forEach((t, i) => {
        m4.makeTranslation(t.x, t.y, t.z);
        im.setMatrixAt(i, m4);
        this.records.get(t.id)?.tanks.push(i);
      });
      im.castShadow = true;
      im.name = 'water_tanks';
      im.matrixAutoUpdate = false;
      im.computeBoundingSphere();
      this.tanks = im;
      this.group.add(im);
    }
    game.scene.add(this.group);
  }

  /** Plaster wall with one window per bay; the windows glow at night, each on its own schedule. */
  private facadeMaterial(map: THREE.Texture, mask: THREE.Texture, kind: FacadeKind): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: kind === 'shed' ? 0.6 : 0.9, metalness: kind === 'shed' ? 0.25 : 0 });
    const uNight = this.uNight;
    const uLitScale = this.uLitScale;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWinMask = { value: mask };
      shader.uniforms.uNight = uNight;
      shader.uniforms.uLitScale = uLitScale;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aSeed;\nvarying vec2 vSeed;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = aSeed;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uWinMask;\nuniform float uNight;\nuniform float uLitScale;\nvarying vec2 vSeed;')
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
          #ifdef USE_MAP
          if (uNight > 0.01) {
            vec2 cell = floor(vMapUv) + vSeed.x;
            float rnd = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
            float win = texture2D(uWinMask, vMapUv).r;
            float on = step(rnd, vSeed.y * uLitScale) * uNight;
            vec3 lamp = mix(vec3(1.0, 0.74, 0.42), vec3(0.86, 0.94, 1.0), step(0.55, fract(rnd * 7.31)));
            totalEmissiveRadiance += lamp * win * on * (0.9 + 0.5 * fract(rnd * 3.7));
          }
          #endif`,
        );
    };
    mat.customProgramCacheKey = () => 'facade-v2';
    return mat;
  }

  /** Hide one generic building and drop its colliders (its landmark model has arrived). Safe to call twice. */
  remove(id: string): void {
    const rec = this.records.get(id);
    if (!rec || this.removed.has(id)) return;
    this.removed.add(id);
    for (const s of rec.spans) {
      const index = s.geo.index!;
      (index.array as Uint32Array).fill(0, s.start, s.start + s.count);
      index.addUpdateRange(s.start, s.count);
      index.needsUpdate = true;
      this.dirty.add(s.geo);
    }
    for (const c of rec.colliders) this.game.physics.remove(c);
    rec.colliders.length = 0;
    if (this.tanks && rec.tanks.length) {
      const m4 = new THREE.Matrix4().makeScale(0, 0, 0);
      for (const i of rec.tanks) this.tanks.setMatrixAt(i, m4);
      this.tanks.instanceMatrix.needsUpdate = true;
    }
  }

  has(id: string): boolean {
    return this.records.has(id) && !this.removed.has(id);
  }

  update(): void {
    const env = this.game.env;
    if (!env) return;
    // lights come on at dusk; most are off by two in the morning
    this.uNight.value = THREE.MathUtils.smoothstep(env.night, 0.2, 0.6);
    const h = env.hours;
    const late = h < 12 ? h : h - 24; // hours after midnight, negative in the evening
    this.uLitScale.value = late < -0.5 ? 1 : late < 1.5 ? THREE.MathUtils.lerp(1, 0.5, (late + 0.5) / 2) : late < 5 ? THREE.MathUtils.lerp(0.5, 0.12, Math.min(1, (late - 1.5) / 1.5)) : 0.3;
    if (this.dirty.size) {
      for (const g of this.dirty) g.index!.clearUpdateRanges();
      this.dirty.clear();
    }
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _s = new THREE.Vector3();
const _u = new THREE.Vector3();

/** Append one roof triangle (9 floats at `t`, y relative to `top`) with a flat normal and UVs in metres. */
function pushTri(gb: GeoBuilder, src: ArrayLike<number>, t: number, top: number, color: THREE.Color, sloped: boolean, faceUp = false): void {
  _a.set(src[t], src[t + 1] + top, src[t + 2]);
  _b.set(src[t + 3], src[t + 4] + top, src[t + 5]);
  _c.set(src[t + 6], src[t + 7] + top, src[t + 8]);
  _n.subVectors(_b, _a).cross(_u.subVectors(_c, _a));
  if (_n.lengthSq() < 1e-10) return;
  _n.normalize();
  if (faceUp && _n.y < 0) {
    _u.copy(_b);
    _b.copy(_c);
    _c.copy(_u);
    _n.negate();
  }
  const base = gb.pos.length / 3;
  gb.pos.push(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _c.x, _c.y, _c.z);
  if (sloped && Math.abs(_n.y) < 0.985) {
    // tile rows run along the eave: u is horizontal on the slope, v climbs it
    _s.set(-_n.x * _n.y, 1 - _n.y * _n.y, -_n.z * _n.y).normalize();
    _u.crossVectors(_s, _n).normalize();
    gb.uv.push(_a.dot(_u), _a.dot(_s), _b.dot(_u), _b.dot(_s), _c.dot(_u), _c.dot(_s));
  } else if (Math.abs(_n.y) > 0.5) {
    gb.uv.push(_a.x / 3, _a.z / 3, _b.x / 3, _b.z / 3, _c.x / 3, _c.z / 3);
  } else {
    // vertical face (parapet): u along the wall, v up
    const ux = -_n.z;
    const uz = _n.x;
    gb.uv.push((_a.x * ux + _a.z * uz) / 3, _a.y / 3, (_b.x * ux + _b.z * uz) / 3, _b.y / 3, (_c.x * ux + _c.z * uz) / 3, _c.y / 3);
  }
  for (let i = 0; i < 3; i++) {
    gb.nor.push(_n.x, _n.y, _n.z);
    gb.col.push(color.r, color.g, color.b);
  }
  gb.idx.push(base, base + 1, base + 2);
}

export type { Building };
