// Shared, tileable, near-white detail textures. They multiply a material's base colour, so one small
// texture serves every tint, and hero models (GLB) need no image files at all: the loader picks a
// texture from the material's name (see applyMaterialConvention). UVs are expected in metres.
import * as THREE from 'three';

export type DetailKind =
  | 'plaster'
  | 'rooftile'
  | 'paver'
  | 'brick'
  | 'wood'
  | 'stone'
  | 'concrete'
  | 'tile'
  | 'corrugated'
  | 'laterite'
  | 'fabric'
  | 'asphalt'
  | 'grass'
  | 'checker';

/** how many metres one repeat of the texture covers */
const METRES: Record<DetailKind, number> = {
  plaster: 3.2,
  rooftile: 1.2,
  paver: 1.6,
  brick: 1.2,
  wood: 1.6,
  stone: 2.4,
  concrete: 3.2,
  tile: 1.2,
  corrugated: 0.8,
  laterite: 2.0,
  fabric: 0.4,
  asphalt: 3.0,
  grass: 2.4,
  checker: 1.2,
};

/** relief strength when the texture doubles as a bump map (0 = none) */
const BUMP: Partial<Record<DetailKind, number>> = { rooftile: 2.2, brick: 1.1, paver: 0.8, corrugated: 2.0, laterite: 1.0, stone: 0.5, tile: 0.35 };

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grey(v: number): string {
  const c = Math.max(0, Math.min(255, Math.round(v * 255)));
  return `rgb(${c},${c},${c})`;
}

/** soft blobs that wrap around the edges, for large-scale mottling */
function mottle(ctx: CanvasRenderingContext2D, s: number, r: () => number, n: number, rad: number, amp: number): void {
  for (let i = 0; i < n; i++) {
    const x = r() * s;
    const y = r() * s;
    const rr = rad * (0.5 + r());
    const dark = r() < 0.5;
    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rr);
        g.addColorStop(0, dark ? `rgba(0,0,0,${amp})` : `rgba(255,255,255,${amp})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - rr, y + oy - rr, rr * 2, rr * 2);
      }
    }
  }
}

function speckle(ctx: CanvasRenderingContext2D, s: number, r: () => number, n: number, amp: number, size = 1): void {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = r() < 0.5 ? `rgba(0,0,0,${amp * r()})` : `rgba(255,255,255,${amp * r()})`;
    ctx.fillRect(r() * s, r() * s, size, size);
  }
}

function draw(kind: DetailKind, s: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const r = rng(kind.length * 7919 + kind.charCodeAt(0) * 131 + kind.charCodeAt(kind.length - 1));
  ctx.fillStyle = grey(0.93);
  ctx.fillRect(0, 0, s, s);
  switch (kind) {
    case 'plaster':
    case 'concrete': {
      mottle(ctx, s, r, 26, s * 0.22, kind === 'plaster' ? 0.022 : 0.07);
      speckle(ctx, s, r, s * s * 0.25, kind === 'plaster' ? 0.035 : 0.1);
      break;
    }
    case 'asphalt': {
      mottle(ctx, s, r, 30, s * 0.2, 0.08);
      speckle(ctx, s, r, s * s * 0.5, 0.22);
      break;
    }
    case 'grass': {
      mottle(ctx, s, r, 40, s * 0.16, 0.1);
      for (let i = 0; i < s * 6; i++) {
        ctx.strokeStyle = r() < 0.5 ? `rgba(0,0,0,${0.12 * r()})` : `rgba(255,255,255,${0.14 * r()})`;
        const x = r() * s;
        const y = r() * s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (r() - 0.5) * 3, y - 2 - r() * 4);
        ctx.stroke();
      }
      break;
    }
    case 'laterite': {
      // rough cut laterite blocks: big courses, pitted
      const rows = 5;
      const h = s / rows;
      for (let j = 0; j < rows; j++) {
        const cols = 3;
        const w = s / cols;
        for (let i = 0; i < cols; i++) {
          const x = i * w + (j % 2 ? w / 2 : 0);
          ctx.fillStyle = grey(0.8 + r() * 0.16);
          for (const ox of [0, -s]) ctx.fillRect(x + ox + 1, j * h + 1, w - 2, h - 2);
        }
      }
      ctx.fillStyle = 'rgba(0,0,0,0.0)';
      speckle(ctx, s, r, s * s * 0.3, 0.2, 2);
      mottle(ctx, s, r, 24, s * 0.12, 0.08);
      break;
    }
    case 'rooftile': {
      // Mangalore-style tiles: rows run across u, each row shaded dark (under the overlap) to light (the lip)
      const rows = 4;
      const cols = 5;
      const h = s / rows;
      const w = s / cols;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const tone = 0.8 + r() * 0.18;
          const x0 = i * w;
          const y0 = j * h;
          const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
          g.addColorStop(0, grey(tone * 0.62));
          g.addColorStop(0.18, grey(tone * 0.86));
          g.addColorStop(0.86, grey(tone));
          g.addColorStop(1, grey(Math.min(1, tone * 1.08)));
          ctx.fillStyle = g;
          ctx.fillRect(x0, y0, w, h);
          // the rounded pan: darker at both sides of each tile
          const gx = ctx.createLinearGradient(x0, 0, x0 + w, 0);
          gx.addColorStop(0, 'rgba(0,0,0,0.34)');
          gx.addColorStop(0.22, 'rgba(0,0,0,0)');
          gx.addColorStop(0.7, 'rgba(255,255,255,0.06)');
          gx.addColorStop(1, 'rgba(0,0,0,0.3)');
          ctx.fillStyle = gx;
          ctx.fillRect(x0, y0, w, h);
        }
      }
      speckle(ctx, s, r, s * s * 0.12, 0.1);
      break;
    }
    case 'paver': {
      // interlocking rectangular pavers in a herringbone-ish stagger
      const rows = 8;
      const h = s / rows;
      const w = s / 4;
      for (let j = 0; j < rows; j++) {
        for (let i = -1; i < 4; i++) {
          const x = i * w + (j % 2 ? w / 2 : 0);
          ctx.fillStyle = grey(0.8 + r() * 0.17);
          ctx.fillRect(x + 1, j * h + 1, w - 2, h - 2);
        }
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.0)';
      speckle(ctx, s, r, s * s * 0.15, 0.12);
      break;
    }
    case 'brick': {
      const rows = 12;
      const h = s / rows;
      const w = s / 4;
      ctx.fillStyle = grey(0.7);
      ctx.fillRect(0, 0, s, s);
      for (let j = 0; j < rows; j++) {
        for (let i = -1; i < 4; i++) {
          const x = i * w + (j % 2 ? w / 2 : 0);
          ctx.fillStyle = grey(0.82 + r() * 0.16);
          ctx.fillRect(x + 1.5, j * h + 1.5, w - 3, h - 3);
        }
      }
      speckle(ctx, s, r, s * s * 0.12, 0.1);
      break;
    }
    case 'wood': {
      // planks along v with grain
      const planks = 6;
      const w = s / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = grey(0.82 + r() * 0.14);
        ctx.fillRect(i * w, 0, w, s);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(i * w, 0, 1, s);
      }
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.07})`;
        ctx.fillRect(r() * s, 0, 1, s);
      }
      break;
    }
    case 'stone': {
      // large polished slabs with thin joints
      const n = 4;
      const w = s / n;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = grey(0.86 + r() * 0.1);
          ctx.fillRect(i * w, j * w, w, w);
        }
      }
      mottle(ctx, s, r, 30, s * 0.14, 0.05);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      for (let i = 0; i < n; i++) {
        ctx.fillRect(i * w, 0, 1, s);
        ctx.fillRect(0, i * w, s, 1);
      }
      break;
    }
    case 'tile':
    case 'checker': {
      const n = 4;
      const w = s / n;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const alt = kind === 'checker' && (i + j) % 2 === 1;
          ctx.fillStyle = grey((alt ? 0.62 : 0.9) + r() * 0.06);
          ctx.fillRect(i * w, j * w, w, w);
        }
      }
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      for (let i = 0; i < n; i++) {
        ctx.fillRect(i * w, 0, 1.5, s);
        ctx.fillRect(0, i * w, s, 1.5);
      }
      break;
    }
    case 'corrugated': {
      const ridges = 10;
      const w = s / ridges;
      for (let i = 0; i < ridges; i++) {
        const g = ctx.createLinearGradient(i * w, 0, (i + 1) * w, 0);
        g.addColorStop(0, grey(0.62));
        g.addColorStop(0.5, grey(1));
        g.addColorStop(1, grey(0.62));
        ctx.fillStyle = g;
        ctx.fillRect(i * w, 0, w + 1, s);
      }
      mottle(ctx, s, r, 12, s * 0.2, 0.06);
      break;
    }
    case 'fabric': {
      for (let i = 0; i < s; i += 2) {
        ctx.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.05})`;
        ctx.fillRect(i, 0, 1, s);
        ctx.fillRect(0, i, s, 1);
      }
      break;
    }
  }
  return c;
}

const cache = new Map<DetailKind, THREE.Texture>();
let anisotropy = 4;

export function setDetailAnisotropy(a: number): void {
  anisotropy = a;
}

/** The shared texture for a kind. Its `repeat` already converts UVs in metres to texture space. */
export function detailTexture(kind: DetailKind): THREE.Texture {
  let t = cache.get(kind);
  if (!t) {
    t = new THREE.CanvasTexture(draw(kind, 256));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    t.repeat.setScalar(1 / METRES[kind]);
    t.name = `detail_${kind}`;
    cache.set(kind, t);
  }
  return t;
}

const KINDS = new Set<string>(Object.keys(METRES));

/**
 * Material naming convention shared by hero GLBs and procedural props. The first word of the material
 * name (before "_" or ".") chooses the treatment:
 *
 *   plaster_*, rooftile_*, paver_*, brick_*, wood_*, stone_*, concrete_*, tile_*, checker_*, corrugated_*,
 *   laterite_*, fabric_*, asphalt_*, grass_*   -> shared detail texture x base colour (UVs in metres)
 *   glass_*      -> see-through glass
 *   emit_*       -> always glowing (tube lights, screens, LED signs)
 *   night_*      -> glows only at night (lit windows, street lamps); the Heroes system drives it
 *   metal_*      -> painted metal (a little sheen)
 *   anything else -> left as authored
 */
export function applyMaterialConvention(mat: THREE.Material, nightList?: THREE.MeshStandardMaterial[]): void {
  const m = mat as THREE.MeshStandardMaterial;
  if (!m.isMeshStandardMaterial || m.userData.conventionApplied) return;
  m.userData.conventionApplied = true;
  const key = (m.name || '').toLowerCase().split(/[_.\s]/)[0];
  if (KINDS.has(key)) {
    const kind = key as DetailKind;
    if (!m.map) m.map = detailTexture(kind);
    const bump = BUMP[kind];
    if (bump && !m.normalMap) {
      m.bumpMap = detailTexture(kind);
      m.bumpScale = bump;
    }
    m.roughness = Math.max(m.roughness, kind === 'stone' || kind === 'tile' || kind === 'checker' ? 0.35 : 0.78);
    m.metalness = 0;
  } else if (key === 'glass') {
    m.transparent = true;
    m.opacity = Math.min(m.opacity, 0.32);
    m.roughness = 0.06;
    m.metalness = 0;
    m.depthWrite = false;
    m.side = THREE.DoubleSide;
    m.forceSinglePass = true;
  } else if (key === 'emit') {
    m.emissive.copy(m.color);
    m.emissiveIntensity = m.userData.emit ?? 1.4;
    m.toneMapped = true;
  } else if (key === 'night') {
    m.emissive.copy(m.color);
    m.userData.nightEmit = m.userData.emit ?? 1.6;
    m.emissiveIntensity = 0;
    nightList?.push(m);
  } else if (key === 'metal') {
    m.metalness = Math.max(m.metalness, 0.35);
    m.roughness = Math.min(m.roughness, 0.55);
  }
}
