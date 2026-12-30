// Quality tiers. Chosen from the URL (?q=low|medium|high|ultra), saved settings, or a quick device guess.

export type Tier = 'low' | 'medium' | 'high' | 'ultra';

export interface QualitySettings {
  tier: Tier;
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  shadowRange: number;
  /** take every Nth terrain sample for the render mesh */
  terrainStride: number;
  /** ground mask texels per metre */
  maskScale: number;
  viewDistance: number;
  treeDensity: number;
  grass: boolean;
  npcCount: number;
  antialias: boolean;
  postfx: boolean;
  anisotropy: number;
  windowDetail: boolean;
  propDistance: number;
  /** interiors and small detail of the landmarks are shown from this share of their usual distance */
  nearScale: number;
  /** a phone or tablet: the pixel ratio and the effects are chosen for a small, dense screen limited by fill rate */
  phone: boolean;
}

const TIERS: Record<Tier, Omit<QualitySettings, 'phone' | 'nearScale'>> = {
  low: {
    tier: 'low',
    pixelRatio: 1,
    shadows: false,
    shadowMapSize: 1024,
    shadowRange: 50,
    terrainStride: 2,
    maskScale: 1,
    viewDistance: 900,
    treeDensity: 0.45,
    grass: false,
    npcCount: 14,
    antialias: false,
    postfx: false,
    anisotropy: 2,
    windowDetail: false,
    propDistance: 90,
  },
  medium: {
    tier: 'medium',
    pixelRatio: 1.25,
    shadows: true,
    shadowMapSize: 2048,
    shadowRange: 70,
    terrainStride: 1,
    maskScale: 1,
    viewDistance: 1500,
    treeDensity: 0.7,
    grass: false,
    npcCount: 26,
    antialias: true,
    postfx: false,
    anisotropy: 4,
    windowDetail: true,
    propDistance: 140,
  },
  high: {
    tier: 'high',
    pixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 4096,
    shadowRange: 95,
    terrainStride: 1,
    maskScale: 2,
    viewDistance: 2600,
    treeDensity: 1,
    grass: true,
    npcCount: 40,
    antialias: true,
    postfx: true,
    anisotropy: 8,
    windowDetail: true,
    propDistance: 200,
  },
  ultra: {
    tier: 'ultra',
    pixelRatio: 2,
    shadows: true,
    shadowMapSize: 4096,
    shadowRange: 120,
    terrainStride: 1,
    maskScale: 2,
    viewDistance: 4000,
    treeDensity: 1.25,
    grass: true,
    npcCount: 60,
    antialias: true,
    postfx: true,
    anisotropy: 16,
    windowDetail: true,
    propDistance: 280,
  },
};

/**
 * What a phone changes in a tier. A phone screen packs three device pixels into a CSS pixel, so the picture
 * must be drawn at about two of them to look sharp, and what a phone's graphics chip runs out of first is the
 * number of pixels it can shade. So the pixels are bought with cheaper effects: a smaller sun shadow over a
 * shorter range, no multisampling (at this density the edges are fine without it), fewer trees and people and
 * a shorter view. `pixelRatio` here is an upper limit: see `phonePixelRatio`.
 */
const PHONE: Record<Tier, Partial<QualitySettings>> = {
  low: { pixelRatio: 1.5, viewDistance: 600, treeDensity: 0.28, npcCount: 7, propDistance: 50, nearScale: 0.5 },
  medium: { pixelRatio: 2, shadowMapSize: 1024, shadowRange: 40, antialias: false, viewDistance: 1000, treeDensity: 0.5, npcCount: 14, anisotropy: 2, propDistance: 90, nearScale: 0.75 },
  high: { pixelRatio: 2, shadowMapSize: 2048, shadowRange: 70, antialias: false, maskScale: 1, viewDistance: 1800, treeDensity: 0.8, grass: false, npcCount: 30, postfx: false, anisotropy: 4, propDistance: 150 },
  ultra: {},
};
/** Most pixels a phone tier draws, in millions (a 390 x 844 phone at two device pixels per CSS pixel is 1.3). */
const PHONE_PIXELS: Record<Tier, number> = { low: 0.9, medium: 1.6, high: 2.2, ultra: 2.2 };

/** A phone or a tablet, going by what the browser says it is (an iPad calls itself a Mac with a touch screen). */
export function isPhone(): boolean {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
}

/**
 * Device pixels drawn per CSS pixel on a phone: the tier's figure, never more than the screen has, and never
 * more pixels in all than the tier's budget (a tablet has four times a phone's area). Not below one.
 */
export function phonePixelRatio(tier: Tier, limit: number, cssWidth: number, cssHeight: number, dpr: number): number {
  const byBudget = Math.sqrt((PHONE_PIXELS[tier] * 1e6) / Math.max(1, cssWidth * cssHeight));
  return Math.max(1, Math.min(limit, dpr, byBudget));
}

/** The graphics chip as the browser names it ("Adreno (TM) 650", "Apple GPU", "ANGLE (Intel, ...)"), or '' when it will not say. */
export function gpuName(): string {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

/**
 * A first guess from what the device says about itself. It only has to be roughly right: the picture's
 * resolution adapts while playing (game.ts) and a device that still struggles is offered the next tier down.
 * A phone starts smooth, not pretty: the low tier, unless its chip is clearly one of the quickest, and never
 * above medium. The player can ask for more in the options.
 */
export function guessTier(gpu = gpuName()): Tier {
  const ua = navigator.userAgent;
  const mobile = isPhone();
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  const g = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return 'low';
  if (mobile) {
    const adreno = /adreno[^0-9]*(\d{3})/.exec(g);
    const mali = /mali-g(\d+)/.exec(g);
    let strong = false;
    if (adreno) {
      // the 8 Gen 1 (730) and its successors; 8xx: the 8 Elite (830) and the 8s line (825), not the 810
      const n = Number(adreno[1]);
      strong = (n >= 730 && n < 800) || n >= 825;
    } else if (mali) strong = [715, 720, 725].includes(Number(mali[1]));
    else if (/immortalis/.test(g)) strong = true;
    else if (/xclipse/.test(g)) strong = Number(/xclipse[^0-9]*(\d{3})/.exec(g)?.[1] ?? 0) >= 940;
    else if (/iPhone/.test(ua)) {
      // an iPhone hides its chip, but the screens (in CSS pixels, upright) of the 14 Pro, the 15 and everything after them are their own
      const w = Math.min(screen.width, screen.height);
      const h = Math.max(screen.width, screen.height);
      strong = ['393x852', '430x932', '402x874', '440x956', '420x912'].includes(`${w}x${h}`);
    }
    return strong ? 'medium' : 'low';
  }
  // laptops with graphics built into an older Intel processor draw the high tier badly
  if (/intel/.test(g) && !/arc|iris\(r\) xe|iris xe/.test(g)) return cores >= 4 && !/hd graphics [2-5]\d{3}\b/.test(g) ? 'medium' : 'low';
  if (cores >= 8 && mem >= 8) return 'high';
  if (cores >= 4) return 'medium';
  return 'low';
}

/** The tier below, for a device that struggles; null from the lowest. */
export function lowerTier(tier: Tier): Tier | null {
  const i = ALL_TIERS.indexOf(tier);
  return i > 0 ? ALL_TIERS[i - 1] : null;
}

export function resolveQuality(): QualitySettings {
  const url = new URLSearchParams(location.search);
  const fromUrl = url.get('q') as Tier | null;
  let saved: Tier | null = null;
  try {
    saved = localStorage.getItem('bgr.quality') as Tier | null;
  } catch {
    /* private mode */
  }
  let tier = fromUrl && fromUrl in TIERS ? fromUrl : saved && saved in TIERS ? saved : guessTier();
  const dpr = window.devicePixelRatio || 1;
  // ?phone=1 / ?phone=0 forces the phone settings on or off (tests)
  const phone = url.has('phone') ? url.get('phone') !== '0' : isPhone();
  if (phone) {
    // a phone never runs the top tier, whatever was saved or asked for
    if (tier === 'ultra') tier = 'high';
    const q: QualitySettings = { nearScale: 1, ...TIERS[tier], ...PHONE[tier], phone: true };
    q.pixelRatio = phonePixelRatio(tier, q.pixelRatio, window.innerWidth, window.innerHeight, dpr);
    return q;
  }
  const q: QualitySettings = { ...TIERS[tier], nearScale: 1, phone: false };
  q.pixelRatio = Math.min(q.pixelRatio, dpr);
  return q;
}

export function saveTier(tier: Tier): void {
  try {
    localStorage.setItem('bgr.quality', tier);
  } catch {
    /* ignore */
  }
}

export const ALL_TIERS: Tier[] = ['low', 'medium', 'high', 'ultra'];
