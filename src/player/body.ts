// People v2: the body, face, hair and clothes of everybody in the game, generated when the game loads.
//
// Nothing here is copied from a model file. Every shape is a small loft (rings joined into a tube) placed
// from the bind-pose joint positions of the skeleton (T-pose, metres, facing +z, left arm on +x), and every
// vertex gets its skin weights from where it sits on its limb: one bone along a segment, two bones blended
// in a band around a joint. Limbs are closed shapes that overlap inside the clothes (a sleeve is a tube with
// a round cap centred on the shoulder joint, a trouser leg has one centred on the hip joint), so no pose
// can open a hole or tear a seam.
//
// One mesh holds every garment. Each garment is a named part = a list of index ranges; a person draws the
// parts their look asks for (`partsFor`), so variety costs no extra draw calls, bones or materials.
// Colours are per-vertex regions (R.*) filled from the look. The level of detail is built in: `detail`
// sets ring and segment counts, `tier` switches fingers, face and hair between simple and fine versions.
import type { Look } from './looks';

export type V3 = [number, number, number];
/** flat pairs: bone, weight, bone, weight ... */
type W = number[];
type WF = (p: V3, i: number) => W;

export const R = {
  SKIN: 0, TORSO: 1, SLEEVE: 2, ARM: 3, PANTS: 4, SHIN: 5, FOOT: 6, SOLE: 7, HAIR: 8, CAP: 9, PACK: 10, STRAP: 11,
  UMB: 12, SHAFT: 13, WHITE: 14, IRIS: 15, LASH: 16, BROW: 17, LIP: 18, SHADE: 19, JAW: 20, TRIM: 21, TORSO_IN: 22,
  PANTS_IN: 23, STRIPE: 24, PRINT: 25, BELT: 26, SLIDE: 27, SOCK: 28, GLASS: 29, TIE: 30, METAL: 31, APRON: 32,
  PACK2: 33, UMB_IN: 34, SLEEVE_IN: 35, CAP2: 36, CUFF: 37, SHINE: 38, COUNT: 39,
} as const;

export interface BodyMesh {
  position: Float32Array;
  normal: Float32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  region: Uint8Array;
  index: Uint16Array;
  /** part name -> flat [start, count, start, count ...] ranges into `index` */
  parts: Map<string, number[]>;
}

// ---------------------------------------------------------------------------------------------- small maths

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
/** smoothstep; works with a > b too (then it falls as x rises) */
const ss = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const spow = (x: number, e: number): number => Math.sign(x) * Math.pow(Math.abs(x), e);
const even = (x: number, min: number): number => Math.max(min, 2 * Math.round(x / 2));
const DEG = Math.PI / 180;

function centroid(p: V3[]): V3 {
  const c: V3 = [0, 0, 0];
  for (const q of p) {
    c[0] += q[0];
    c[1] += q[1];
    c[2] += q[2];
  }
  return mul(c, 1 / p.length);
}

/** A smooth curve through rows [t, a, b, ...] (t rising): returns [a, b, ...] at any t (clamped at the ends). */
function curve(keys: number[][]): (t: number) => number[] {
  const n = keys.length;
  const m = keys[0].length - 1;
  // tangents (Catmull-Rom on uneven keys)
  const tan: number[][] = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)];
    const b = keys[Math.min(n - 1, i + 1)];
    const dt = b[0] - a[0] || 1;
    const out: number[] = [];
    for (let c = 1; c <= m; c++) out.push((b[c] - a[c]) / dt);
    return out;
  });
  return (t: number): number[] => {
    if (t <= keys[0][0]) return keys[0].slice(1);
    if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0;
    while (keys[i + 1][0] < t) i++;
    const a = keys[i];
    const b = keys[i + 1];
    const h = b[0] - a[0];
    const u = (t - a[0]) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const out: number[] = [];
    for (let c = 1; c <= m; c++) out.push(h00 * a[c] + h10 * h * tan[i][c - 1] + h01 * b[c] + h11 * h * tan[i + 1][c - 1]);
    return out;
  };
}

/** n values from a to b that include every `must` value in between; the widest gaps are split first. */
function levels(a: number, b: number, n: number, must: number[] = []): number[] {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const xs = [lo, hi];
  for (const m of must) if (m > lo + 1e-5 && m < hi - 1e-5 && !xs.some((x) => Math.abs(x - m) < 1e-5)) xs.push(m);
  xs.sort((p, q) => p - q);
  while (xs.length < n) {
    let k = 0;
    for (let i = 1; i < xs.length - 1; i++) if (xs[i + 1] - xs[i] > xs[k + 1] - xs[k]) k = i;
    xs.splice(k + 1, 0, (xs[k] + xs[k + 1]) / 2);
  }
  return a <= b ? xs : xs.reverse();
}

// ---------------------------------------------------------------------------------------------- mesh builder

interface Ring {
  pts: V3[];
  /** colour region of the band that starts at this ring; an array = one per vertex (soft, blended edge) */
  reg: number | number[];
  w: WF;
}

interface TubeOpt {
  /** an open strip, not a closed ring */
  open?: boolean;
  /** close the first / last ring with a fan; true = to its centre */
  capA?: boolean | V3;
  capB?: boolean | V3;
  capRegA?: number;
  capRegB?: number;
  /** the surface faces inwards (linings) */
  inside?: boolean;
  /** which way "out" is, for flat or open pieces where the ring centre does not tell */
  out?: V3;
  /** also draw the other side, in this region */
  double?: number;
}

class Geo {
  p: number[] = [];
  reg: number[] = [];
  bi: number[] = [];
  bw: number[] = [];
  ix: number[] = [];
  /** vertices at the same place that must share one normal: pairs [a, b] */
  links: number[] = [];
  parts = new Map<string, number[]>();
  private name = '';
  private from = 0;

  /** Everything added from here on belongs to this garment. */
  part(name: string): void {
    this.close();
    this.name = name;
    this.from = this.ix.length;
  }

  close(): void {
    if (this.name && this.ix.length > this.from) {
      let r = this.parts.get(this.name);
      if (!r) this.parts.set(this.name, (r = []));
      r.push(this.from, this.ix.length - this.from);
    }
    this.name = '';
  }

  v(p: V3, reg: number, w: W): number {
    const i = this.reg.length;
    this.p.push(p[0], p[1], p[2]);
    this.reg.push(reg);
    // keep the four strongest bones
    let n = w.length >> 1;
    if (n > 4 || n < 4) {
      const pairs: [number, number][] = [];
      for (let k = 0; k < n; k++) if (w[k * 2 + 1] > 1e-4) pairs.push([w[k * 2], w[k * 2 + 1]]);
      pairs.sort((a, b) => b[1] - a[1]);
      pairs.length = Math.min(4, pairs.length);
      w = [];
      for (const q of pairs) w.push(q[0], q[1]);
      n = pairs.length;
    }
    let sum = 0;
    for (let k = 0; k < n; k++) sum += w[k * 2 + 1];
    for (let k = 0; k < 4; k++) {
      if (k < n && sum > 0) {
        this.bi.push(w[k * 2]);
        this.bw.push(w[k * 2 + 1] / sum);
      } else {
        this.bi.push(0);
        this.bw.push(0);
      }
    }
    return i;
  }

  tri(a: number, b: number, c: number): void {
    const p = this.p;
    // skip triangles that have collapsed to a line
    const same = (i: number, j: number): boolean => p[i * 3] === p[j * 3] && p[i * 3 + 1] === p[j * 3 + 1] && p[i * 3 + 2] === p[j * 3 + 2];
    if (same(a, b) || same(b, c) || same(a, c)) return;
    this.ix.push(a, b, c);
  }

  /**
   * Join rings (all with the same number of points) into a surface. The band between ring k and k+1 takes the
   * colour of ring k; where the colour changes the ring is doubled so the edge is crisp but shades smoothly.
   * Returns the vertex indices of the first and last ring (for linking normals across parts).
   */
  tube(rings: Ring[], o: TubeOpt = {}): { first: number[]; last: number[] } {
    const n = rings[0].pts.length;
    const cnt = o.open ? n - 1 : n;
    const emit = (r: Ring, reg: number | number[]): number[] => r.pts.map((q, i) => this.v(q, Array.isArray(reg) ? reg[i] : reg, r.w(q, i)));
    const soft = (a: number | number[], b: number | number[]): boolean => Array.isArray(a) || Array.isArray(b) || a === b;
    // which way round? compare the surface normal with "away from the middle of the ring"
    let flip = false;
    if (rings.length > 1) {
      const m = (rings.length - 1) >> 1;
      const A = rings[m].pts;
      const Bq = rings[m + 1].pts;
      const cA = o.out ? null : mix(centroid(A), centroid(Bq), 0.5);
      let s = 0;
      for (let i = 0; i < cnt; i++) {
        const j = (i + 1) % n;
        const nq = cross(sub(A[j], A[i]), sub(Bq[i], A[i]));
        const nq2 = cross(sub(Bq[j], A[j]), sub(Bq[i], Bq[j]));
        const ref = o.out ?? sub(mix(mix(A[i], A[j], 0.5), mix(Bq[i], Bq[j], 0.5), 0.5), cA!);
        s += dot(add(nq, nq2), ref);
      }
      flip = s < 0;
      if (o.inside) flip = !flip;
    }
    const band = (a: number[], b: number[], rev: boolean): void => {
      for (let i = 0; i < cnt; i++) {
        const j = (i + 1) % n;
        if (!rev) {
          this.tri(a[i], a[j], b[j]);
          this.tri(a[i], b[j], b[i]);
        } else {
          this.tri(a[i], b[j], a[j]);
          this.tri(a[i], b[i], b[j]);
        }
      }
    };
    const first = emit(rings[0], rings[0].reg);
    let prev = first;
    for (let k = 0; k < rings.length - 1; k++) {
      const cur = rings[k];
      const nx = rings[k + 1];
      const upper = emit(nx, soft(cur.reg, nx.reg) ? nx.reg : cur.reg);
      band(prev, upper, flip);
      if (o.double !== undefined) {
        const a2 = emit(cur, o.double);
        const b2 = emit(nx, o.double);
        band(a2, b2, !flip);
      }
      if (soft(cur.reg, nx.reg)) prev = upper;
      else {
        prev = emit(nx, nx.reg);
        for (let i = 0; i < n; i++) this.links.push(upper[i], prev[i]);
      }
    }
    const cap = (ring: Ring, idx: number[], other: Ring | undefined, at: boolean | V3, reg: number | undefined): void => {
      const c = at === true ? centroid(ring.pts) : (at as V3);
      const r0 = Array.isArray(ring.reg) ? ring.reg[0] : ring.reg;
      const creg = reg ?? r0;
      let rim = idx;
      if (creg !== r0 || Array.isArray(ring.reg)) {
        rim = emit(ring, creg);
        for (let i = 0; i < n; i++) this.links.push(idx[i], rim[i]);
      }
      const ci = this.v(c, creg, ring.w(c, -1));
      // away from the tube
      const away = o.out ?? (other ? sub(centroid(ring.pts), centroid(other.pts)) : sub(c, centroid(ring.pts)));
      let s = 0;
      for (let i = 0; i < cnt; i++) s += dot(cross(sub(ring.pts[i], c), sub(ring.pts[(i + 1) % n], c)), away);
      let rev = s < 0;
      if (o.inside) rev = !rev;
      for (let i = 0; i < cnt; i++) {
        const j = (i + 1) % n;
        if (!rev) this.tri(ci, rim[i], rim[j]);
        else this.tri(ci, rim[j], rim[i]);
      }
    };
    if (o.capA) cap(rings[0], first, rings[1], o.capA, o.capRegA);
    if (o.capB) cap(rings[rings.length - 1], prev, rings[rings.length - 2], o.capB, o.capRegB);
    return { first, last: prev };
  }

  /** Two rings at the same place (built by different tubes) share their normals. */
  link(a: number[], b: number[]): void {
    for (let i = 0; i < Math.min(a.length, b.length); i++) this.links.push(a[i], b[i]);
  }

  finish(): BodyMesh {
    this.close();
    const nv = this.reg.length;
    const p = this.p;
    const nor = new Float32Array(nv * 3);
    const ix = this.ix;
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3;
      const b = ix[t + 1] * 3;
      const c = ix[t + 2] * 3;
      const ux = p[b] - p[a];
      const uy = p[b + 1] - p[a + 1];
      const uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a];
      const vy = p[c + 1] - p[a + 1];
      const vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        nor[k] += nx;
        nor[k + 1] += ny;
        nor[k + 2] += nz;
      }
    }
    // linked vertices share one normal (the later one always points at an earlier one)
    const rep = new Int32Array(nv);
    for (let i = 0; i < nv; i++) rep[i] = i;
    const L = this.links;
    const root = (i: number): number => {
      while (rep[i] !== i) i = rep[i] = rep[rep[i]];
      return i;
    };
    for (let k = 0; k < L.length; k += 2) {
      const a = root(L[k]);
      const b = root(L[k + 1]);
      if (a !== b) rep[Math.max(a, b)] = Math.min(a, b);
    }
    for (let i = 0; i < nv; i++) {
      const r = root(i);
      if (r !== i) {
        nor[r * 3] += nor[i * 3];
        nor[r * 3 + 1] += nor[i * 3 + 1];
        nor[r * 3 + 2] += nor[i * 3 + 2];
      }
    }
    for (let i = 0; i < nv; i++) {
      const r = rep[i];
      const x = nor[r * 3];
      const y = nor[r * 3 + 1];
      const z = nor[r * 3 + 2];
      const l = Math.hypot(x, y, z);
      if (r !== i) {
        nor[i * 3] = x;
        nor[i * 3 + 1] = y;
        nor[i * 3 + 2] = z;
      } else if (l > 0) {
        nor[i * 3] = x / l;
        nor[i * 3 + 1] = y / l;
        nor[i * 3 + 2] = z / l;
      } else nor[i * 3 + 1] = 1;
    }
    return {
      position: Float32Array.from(p),
      normal: nor,
      skinIndex: Uint16Array.from(this.bi),
      skinWeight: Float32Array.from(this.bw),
      region: Uint8Array.from(this.reg),
      index: Uint16Array.from(ix),
      parts: this.parts,
    };
  }
}

// ---------------------------------------------------------------------------------------------- the person

/** Hair styles a look can ask for (`Look.hairStyle`). */
export const HAIR_STYLES = 9;
/** Where the accessory bones sit, relative to the head joint (metres): eye line, root of the ponytail. */
/** The head is a touch larger than life (a stylised figure reads better): everything on the head bone is scaled by this. */
export const HEAD_SCALE = 1.07;
const HEAD_PIVOT: V3 = [0, 0, 0.02];
const headScaled = (p: V3): V3 => [p[0] * HEAD_SCALE, HEAD_PIVOT[1] + (p[1] - HEAD_PIVOT[1]) * HEAD_SCALE, HEAD_PIVOT[2] + (p[2] - HEAD_PIVOT[2]) * HEAD_SCALE];
export const EYE_PIVOT: V3 = headScaled([0, 0.0675, 0.11]);
export const TAIL_PIVOT: V3 = headScaled([0, 0.152, -0.09]);

/**
 * Build the whole wardrobe.
 * @param J bind-pose joint positions by bare bone name (metres)
 * @param bone bone name -> index in the skeleton the mesh will be bound to
 * @param detail about 0.6 (a crowd person far away) to 1.7 (the player in close-up)
 * @param tier 0 simple hands, face and hair; 1 mitten hands and a finer face; 2 fingers and everything
 */
/**
 * How the right arm holds the umbrella: the directions of the upper arm and of the forearm, in the space of
 * the chest. The shaft is built through the palm of exactly this pose, so the hand is always on it.
 */
export const UMB_UPPER: V3 = [-0.1626, -0.9655, 0.2033];
export const UMB_FORE: V3 = [0.2506, 0.5984, 0.7611];

export function buildBody(J: Record<string, V3>, bone: (name: string) => number, detail: number, tier: number): BodyMesh {
  const g = new Geo();
  const d = detail;
  const B = {
    hips: bone('Hips'), sp: bone('Spine'), sp1: bone('Spine1'), sp2: bone('Spine2'), neck: bone('Neck'), head: bone('Head'),
    eyes: bone('acc_eyes'), umb: bone('acc_umb'), tail: bone('acc_tail'),
  };
  const sideName = (s: number): string => (s > 0 ? 'Left' : 'Right');
  const sb = (s: number, n: string): number => bone(sideName(s) + n);
  const rigid = (b: number): WF => () => [b, 1];
  const SIDES = [1, -1];

  // joints (left side; the right is the mirror image)
  const jS = J.LeftArm; // shoulder
  const jE = J.LeftForeArm; // elbow
  const jW = J.LeftHand; // wrist
  const jH = J.LeftUpLeg; // hip
  const jK = J.LeftLeg; // knee
  const jA = J.LeftFoot; // ankle
  const jT = J.LeftToeBase;
  const HY = J.Head[1];
  const HZ = J.Head[2];
  const yS = jS[1];
  const yH = jH[1];
  const ySp = J.Spine[1];
  const ySp1 = J.Spine1[1];
  const ySp2 = J.Spine2[1];

  // segment counts
  const nT = Math.max(12, 4 * Math.round(4 * d)); // torso (a multiple of four: the side slits of a kurta sit on the quarters)
  const nL = even(10 * d, 6); // legs
  const nA = even(8.5 * d, 6); // arms
  const nH = even(16 * d, 10); // head
  const fine = tier >= 2;
  const mid = tier >= 1;

  // ---- skin weights by construction
  const torsoW: WF = (p) => {
    const y = p[1];
    const k1 = ss(ySp - 0.045, ySp + 0.045, y);
    const k2 = ss(ySp1 - 0.045, ySp1 + 0.045, y);
    const k3 = ss(ySp2 - 0.045, ySp2 + 0.045, y);
    // the collar bone carries the top of the shoulder
    const sh = 0.7 * ss(0.07, 0.15, Math.abs(p[0])) * ss(yS - 0.075, yS - 0.01, y);
    return [B.hips, 1 - k1, B.sp, k1 * (1 - k2), B.sp1, k2 * (1 - k3), B.sp2, k3 * (1 - sh), sb(p[0], 'Shoulder'), k3 * sh];
  };
  /** cloth that hangs past the hips also follows the thighs (so a stride pushes the hem, it does not cut through it) */
  const hemW = (front: number, back: number, from: number, to: number, mid = 0.1, m0 = 0.02, m1 = 0.1): WF => (p) => {
    const w = torsoW(p, 0);
    // (least in the middle of the front, which hangs between the legs when they part)
    const t = lerp(back, front, ss(-0.095, 0.0, p[2])) * ss(from, to, p[1]) * (mid + (1 - mid) * ss(m0, m1, Math.abs(p[0])));
    if (t <= 0) return w;
    for (let k = 1; k < w.length; k += 2) w[k] *= 1 - t;
    const l = ss(-0.07, 0.07, p[0]);
    w.push(sb(1, 'UpLeg'), t * l, sb(-1, 'UpLeg'), t * (1 - l));
    return w;
  };
  const legW = (s: number): WF => {
    const up = sb(s, 'UpLeg');
    const lo = sb(s, 'Leg');
    const ft = sb(s, 'Foot');
    return (p) => {
      const kk = ss(jK[1] + 0.055, jK[1] - 0.055, p[1]);
      const ka = ss(jA[1] + 0.04, jA[1] - 0.015, p[1]);
      return [up, 1 - kk, lo, kk * (1 - ka), ft, ka, 0, 0];
    };
  };
  const armW = (s: number): WF => {
    const up = sb(s, 'Arm');
    const lo = sb(s, 'ForeArm');
    const hd = sb(s, 'Hand');
    return (p) => {
      const x = Math.abs(p[0]);
      const ke = ss(jE[0] - 0.042, jE[0] + 0.042, x);
      const kw = ss(jW[0] - 0.03, jW[0] + 0.012, x);
      return [up, 1 - ke, lo, ke * (1 - kw), hd, kw, 0, 0];
    };
  };
  const neckW: WF = (p) => {
    const k1 = ss(J.Neck[1] - 0.035, J.Neck[1] + 0.02, p[1]);
    const k2 = ss(HY - 0.035, HY + 0.012, p[1]);
    return [B.sp2, 1 - k1, B.neck, k1 * (1 - k2), B.head, k2, 0, 0];
  };
  const headW = rigid(B.head);

  // ---- ring shapes
  /** an ellipse: c + a cos t + b sin t */
  const ell = (c: V3, a: V3, b: V3, n: number, ph = 0): V3[] => {
    const out: V3[] = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 + ph;
      const ct = Math.cos(t);
      const st = Math.sin(t);
      out.push([c[0] + a[0] * ct + b[0] * st, c[1] + a[1] * ct + b[1] * st, c[2] + a[2] * ct + b[2] * st]);
    }
    return out;
  };
  /** a rounded box outline in the horizontal plane: half width hw, from zb (back) to zf (front); e 1 = ellipse, lower = squarer */
  const slab = (n: number, y: number, hw: number, zf: number, zb: number, e: number, dip = 0, cx = 0): V3[] => {
    const out: V3[] = [];
    const zc = (zf + zb) / 2;
    const zr = (zf - zb) / 2;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const c = Math.cos(t);
      out.push([cx + hw * spow(Math.sin(t), e), y - dip * Math.pow(Math.max(0, c), 1.5), zc + zr * spow(c, e)]);
    }
    return out;
  };
  /** rings along a bent path (fingers, a ponytail): radii [ru, rv] across `up` and across the other way */
  const pathRings = (pts: V3[], radii: [number, number][], up: V3, n: number): V3[][] =>
    pts.map((c, i) => {
      const t = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      const u = unit(sub(up, mul(t, dot(up, t))));
      const v = cross(t, u);
      return ell(c, mul(u, radii[i][0]), mul(v, radii[i][1]), n);
    });

  // =============================================================================================== head
  // The skull: stacked outlines from the chin to the crown. dy is the height above the head joint.
  const headProf = curve([
    // dy, half width, front, back (front and back relative to the head joint)
    [-0.044, 0.018, 0.074, 0.044],
    [-0.034, 0.038, 0.094, 0.024],
    [-0.015, 0.055, 0.105, -0.006],
    [0.011, 0.067, 0.11, -0.04],
    [0.039, 0.0765, 0.1125, -0.064],
    [0.069, 0.0825, 0.112, -0.077],
    [0.104, 0.0855, 0.1145, -0.083],
    [0.144, 0.0815, 0.1075, -0.08],
    [0.174, 0.066, 0.086, -0.063],
    [0.194, 0.04, 0.054, -0.034],
    [0.2035, 0.003, 0.017, 0.011],
  ]);
  const APEX = 0.2035;
  const FE = 0.84; // the face is flatter than the back of the head
  const headPt = (th: number, dy: number): V3 => {
    const [hw, zf, zb] = headProf(dy);
    const zc = (zf + zb) / 2;
    const zr = (zf - zb) / 2;
    const c = Math.cos(th);
    return [hw * spow(Math.sin(th), c > 0 ? FE : 0.97), HY + dy, HZ + zc + zr * spow(c, c > 0 ? FE : 0.97)];
  };
  const faceZ = (x: number, dy: number): number => {
    const [hw, zf, zb] = headProf(dy);
    const zc = (zf + zb) / 2;
    const zr = (zf - zb) / 2;
    const s = Math.pow(Math.min(1, Math.abs(x) / hw), 1 / FE);
    return HZ + zc + zr * Math.pow(Math.max(0, 1 - s * s), FE / 2);
  };
  /** a point on the face at (x, height above the head joint), lifted off the skin by `lift` */
  const onFace = (x: number, dy: number, lift: number): V3 => {
    const z = faceZ(x, dy);
    const h = 0.004;
    const n = unit([-(faceZ(x + h, dy) - faceZ(x - h, dy)) / (2 * h), -(faceZ(x, dy + h) - faceZ(x, dy - h)) / (2 * h), 1]);
    return [x + n[0] * lift, HY + dy + n[1] * lift, z + n[2] * lift];
  };
  /** where a beard grows: below this line (height above the head joint) at an angle round the face */
  const jawLine = curve([[0, -0.012], [16, -0.012], [34, 0.012], [60, 0.034], [88, 0.054], [100, 0.054], [112, -0.06]]);
  const EYE_Y = 0.0675;
  const EYE_X = 0.0335;

  g.part('head');
  {
    const must = mid ? [-0.034, -0.015, 0.011, 0.039, 0.069, 0.104, 0.144, 0.174] : [-0.03, -0.006, 0.03, 0.069, 0.112, 0.156];
    const nr = fine ? Math.round(10 * d) : mid ? 10 : Math.max(7, Math.round(9 * d));
    const dys = levels(-0.044, 0.194, nr + 1, must);
    const rings: Ring[] = dys.map((dy) => {
      const pts: V3[] = [];
      const regs: number[] = [];
      for (let i = 0; i < nH; i++) {
        const th = (i / nH) * Math.PI * 2;
        pts.push(headPt(th, dy));
        const deg = Math.abs(Math.atan2(Math.sin(th), Math.cos(th))) / DEG;
        regs.push(dy < jawLine(deg)[0] - 0.003 ? R.JAW : R.SKIN);
      }
      return { pts, reg: regs, w: headW };
    });
    g.tube(rings, { capA: [0, HY - 0.047, HZ + 0.058], capRegA: R.JAW, capB: [0, HY + APEX, HZ + 0.014] });

    // ears
    for (const s of SIDES) {
      const c: V3 = [s * (headProf(0.052)[0] - 0.008), HY + 0.054, HZ + 0.002];
      const ne = fine ? 10 : mid ? 8 : 6;
      const base = ell(c, [0, 0.025, -0.004], [0, 0.005, 0.014], ne);
      const rim = ell(add(c, [s * 0.0135, 0.002, -0.011]), [0, 0.023, -0.005], [0, 0.004, 0.011], ne);
      const rings2: Ring[] = [
        { pts: base, reg: R.SKIN, w: headW },
        { pts: rim, reg: R.SKIN, w: headW },
      ];
      if (mid) {
        // the bowl of the ear
        rings2.push({ pts: ell(add(c, [s * 0.0128, 0.002, -0.009]), [0, 0.0165, -0.004], [0, 0.003, 0.007], ne), reg: R.SHADE, w: headW });
        g.tube(rings2, { capB: add(c, [s * 0.007, 0, -0.006]), capRegB: R.SHADE });
      } else g.tube(rings2, { capB: add(c, [s * 0.0145, 0.002, -0.011]) });
    }

    // nose: a soft wedge
    {
      const sec = [
        // dy, half width at the face, how far it stands out
        [0.073, 0.0065, 0.0025],
        [0.052, 0.0095, 0.0115],
        [0.034, 0.0148, 0.0215],
        [0.029, 0.0146, 0.0195],
        [0.0245, 0.013, 0.0115],
        [0.018, 0.0085, -0.001],
      ];
      const rows = fine ? [0.073, 0.062, 0.052, 0.043, 0.034, 0.029, 0.0245, 0.018] : [0.073, 0.052, 0.034, 0.029, 0.0245, 0.018];
      const sc = curve(sec.slice().reverse());
      const rings: Ring[] = rows.map((dy) => {
        const [wb, out] = sc(dy);
        const xs = mid ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
        return {
          pts: xs.map((k) => onFace(k * wb, dy, k === 0 ? out : Math.abs(k) === 1 ? -0.0012 : out * 0.72)),
          reg: dy <= 0.0295 ? R.SHADE : R.SKIN,
          w: headW,
        };
      });
      g.tube(rings, { open: true, out: [0, 0, 1] });
    }

    // mouth: a small smile
    {
      const nm = fine ? 8 : mid ? 6 : 2;
      const rings: Ring[] = [];
      for (let i = 0; i <= nm; i++) {
        const k = (i / nm) * 2 - 1;
        const x = 0.0215 * k;
        const dy = -0.0015 + 0.0052 * k * k;
        const th = 0.0052 * (1 - 0.72 * k * k) + 0.0008;
        rings.push({ pts: [onFace(x, dy - th / 2, -0.0008), onFace(x, dy, 0.0014), onFace(x, dy + th / 2, -0.0008)], reg: R.LIP, w: headW });
      }
      g.tube(rings, { open: true, out: [0, 0, 1] });
    }

    // eyebrows
    for (const s of SIDES) {
      const nb = fine ? 6 : mid ? 4 : 2;
      const rings: Ring[] = [];
      for (let i = 0; i <= nb; i++) {
        const k = i / nb;
        const x = s * (0.0125 + 0.0425 * k);
        const dy = EYE_Y + 0.0238 + 0.0052 * Math.sin(k * Math.PI * 0.62) - 0.0035 * k * k;
        const th = 0.0098 * (1 - 0.5 * k) * (i === 0 ? 0.8 : 1);
        rings.push({ pts: [onFace(x, dy - th / 2, -0.0006), onFace(x, dy, 0.0026), onFace(x, dy + th / 2, -0.0006)], reg: R.BROW, w: headW });
      }
      g.tube(rings, { open: true, out: [0, 0, 1] });
    }
  }

  // ---- eyes, on their own bone so a blink is one squash
  g.part('eyes');
  for (const s of SIDES) {
    const ne = fine ? 16 : mid ? 12 : d > 0.8 ? 8 : 6;
    const w = rigid(B.eyes);
    const a = 0.0152;
    const bT = 0.0092;
    const bB = 0.0104;
    const ri = 0.0094;
    const P = (u: number, v: number, lift: number): V3 => onFace(s * EYE_X + u, EYE_Y + v, lift);
    const iris: V3[] = [];
    const white: V3[] = [];
    const lash: V3[] = [];
    const skirt: V3[] = [];
    for (let i = 0; i < ne; i++) {
      const t = ((i + 0.5) / ne) * Math.PI * 2;
      const ct = Math.cos(t);
      const st = Math.sin(t);
      // the lids rest on the iris: it is a disc cut off at the top and (a little) at the bottom
      iris.push(P(ri * ct * 0.96, clamp(ri * st, -bB * 0.93, bT * 0.9), 0.003));
      const v = (st > 0 ? bT : bB) * st * (1 - 0.1 * ct * ct);
      white.push(P(a * ct, v, 0.0013));
      // the upper lid line is thick, and flicks out a little at the outer corner; underneath there is none
      const up = ss(-0.12, 0.4, st);
      const th = 0.0001 + 0.0032 * up + 0.0014 * ss(0.5, 1, ct * s) * up;
      const k = 1 + th / Math.hypot(a * ct, v);
      lash.push(P(a * ct * k, v * k, 0.0012));
      const k2 = 1 + (th + 0.0012) / Math.hypot(a * ct, v);
      skirt.push(P(a * ct * k2, v * k2, -0.0012));
    }
    g.tube(
      [
        { pts: iris, reg: R.WHITE, w },
        { pts: white, reg: R.LASH, w },
        { pts: lash, reg: R.LASH, w },
        { pts: skirt, reg: R.LASH, w },
      ],
      { out: [0, 0, 1], capA: P(0, 0.0004, 0.0036), capRegA: R.IRIS },
    );
    if (mid) {
      // a glint
      const q = 0.0021;
      const c = P(0.0032, 0.0036, 0.0046);
      g.tube(
        [
          { pts: [add(c, [-q, -q, 0]), add(c, [q, -q, 0])], reg: R.WHITE, w },
          { pts: [add(c, [-q, q, 0]), add(c, [q, q, 0])], reg: R.WHITE, w },
        ],
        { open: true, out: [0, 0, 1] },
      );
    }
  }

  // ---- neck
  g.part('neck');
  {
    const ys = levels(yS + 0.004, HY + 0.03, mid ? 6 : 4, [J.Neck[1] - 0.008, HY - 0.012]);
    const nn = even(8 * d, 6);
    const rings: Ring[] = ys.map((y) => {
      const k = (y - ys[0]) / (ys[ys.length - 1] - ys[0]);
      // sturdy at the shoulders, and spreading again where it meets the back of the skull
      const r = lerp(0.0565, 0.0505, ss(0, 0.55, k)) + 0.005 * ss(0.72, 1, k);
      return { pts: ell([0, y, lerp(J.Neck[2] - 0.004, HZ - 0.008, k)], [r, 0, 0], [0, 0, r * 1.14], nn), reg: R.SKIN, w: neckW };
    });
    g.tube(rings, { capB: true });
  }

  // =============================================================================================== torso
  const TE = 0.8; // squareness of the outline at the waist; the shoulders are rounder
  const teAt = (y: number): number => lerp(TE, 1, ss(yS - 0.14, yS - 0.02, y));
  const YHEM = yH - 0.105;
  const YTOP = yS + 0.07;
  /** the T-shirt: y, half width, front, back */
  const teeKeys = [
    [YHEM, 0.195, 0.137, -0.135],
    [yH + 0.03, 0.189, 0.131, -0.13],
    [1.1, 0.181, 0.124, -0.121],
    [1.2, 0.172, 0.12, -0.115],
    [1.3, 0.171, 0.125, -0.117],
    [yS - 0.058, 0.174, 0.12, -0.122],
    [yS - 0.008, 0.177, 0.104, -0.118],
    [yS + 0.028, 0.171, 0.086, -0.106],
    [yS + 0.046, 0.15, 0.072, -0.094],
    [yS + 0.06, 0.112, 0.06, -0.082],
    [YTOP, 0.08, 0.052, -0.072],
  ];
  const teeProf = curve(teeKeys);
  const dipAt = (y: number, depth: number): number => depth * ss(yS - 0.01, YTOP, y);
  const inTorso = (p: V3): boolean => {
    if (p[1] > YTOP || p[1] < YHEM) return false;
    const [hw, zf, zb] = teeProf(p[1]);
    const zc = (zf + zb) / 2;
    const zr = (zf - zb) / 2;
    const e = 2 / teAt(p[1]);
    return Math.pow(Math.abs(p[0]) / hw, e) + Math.pow(Math.abs(p[2] - zc) / zr, e) < 1;
  };
  /** from a point inside the shirt, go along `dir` to its surface, then `lift` further */
  const onTorso = (o: V3, dir: V3, lift: number): V3 => {
    let a = 0;
    let b = 0.45;
    for (let i = 0; i < 14; i++) {
      const m = (a + b) / 2;
      if (inTorso(add(o, mul(dir, m)))) a = m;
      else b = m;
    }
    return add(o, mul(dir, a + lift));
  };
  const chest = (x: number, y: number, lift: number): V3 => onTorso([x, y, 0], [0, 0, 1], lift);

  const pelvisProf = curve([
    [yH - 0.112, 0.085, 0.05, -0.06],
    [yH - 0.085, 0.15, 0.09, -0.102],
    [yH - 0.04, 0.17, 0.106, -0.117],
    [yH + 0.01, 0.169, 0.113, -0.114],
    [yH + 0.06, 0.161, 0.111, -0.101],
    [yH + 0.105, 0.153, 0.105, -0.09],
  ]);

  /**
   * A top. `kind`: tee (hangs to the hips), tuck (ends in the waistband), kurta (to mid thigh, slit at the sides),
   * jacket (a little bulk, ribbed band at the hip).
   */
  const makeTop = (kind: 'tee' | 'tuck' | 'kurta' | 'jacket'): void => {
    g.part(kind);
    const bulk = kind === 'jacket' ? 0.011 : 0;
    const prof = (y: number): number[] => {
      let [hw, zf, zb] = teeProf(Math.max(y, YHEM));
      if (kind === 'tuck' && y < 1.2) {
        // blouses a little over the belt, then goes in
        const k = ss(1.2, 1.045, y);
        const pv = pelvisProf(y);
        const g2 = ss(1.085, 1.04, y);
        hw = lerp(hw, lerp(hw - 0.002, pv[0] + 0.004, g2), k);
        zf = lerp(zf, lerp(zf - 0.002, pv[1] + 0.004, g2), k);
        zb = lerp(zb, lerp(zb + 0.004, pv[2] - 0.004, g2), k);
      }
      if (kind === 'jacket') {
        const k = ss(1.03, 0.975, y); // gathered into the rib
        hw += bulk - 0.01 * k;
        zf += bulk - 0.008 * k;
        zb -= bulk - 0.008 * k;
      }
      if (kind === 'kurta' && y < YHEM + 0.2) {
        const k = ss(YHEM + 0.2, YHEM - 0.2, y);
        hw += 0.008 * k;
      }
      return [hw, zf, zb];
    };
    const bottom = kind === 'tuck' ? 1.04 : kind === 'jacket' ? 0.945 : kind === 'kurta' ? yH - 0.3 : YHEM;
    const slit = yH - 0.01; // where the side slits of a kurta start
    const stripe: [number, number] = [1.262, 1.318];
    const must = [stripe[0], stripe[1], yS - 0.058, yS - 0.008, yS + 0.028, yS + 0.046, yS + 0.06];
    if (kind === 'jacket') must.push(0.985);
    if (kind === 'kurta') must.push(slit, bottom + 0.028);
    if (kind === 'tee') must.push(yH + 0.03);
    const nr = Math.max(must.length + 3, Math.round((kind === 'kurta' ? 15 : 12) * d));
    const ys = levels(bottom, YTOP, nr, must);
    const regAt = (y: number): number => {
      if (kind === 'jacket' && y < 0.985 - 1e-4) return R.TRIM;
      if (kind === 'kurta' && y < bottom + 0.028 - 1e-4) return R.TRIM;
      if (kind !== 'jacket' && y >= stripe[0] - 1e-4 && y < stripe[1] - 1e-4) return R.STRIPE;
      return R.TORSO;
    };
    const w: WF = kind === 'tee' ? hemW(0.85, 0.06, yH + 0.03, YHEM) : kind === 'kurta' ? hemW(0.96, 0.55, yH + 0.06, yH - 0.1, 0.3, 0.0, 0.05) : torsoW;
    const depth = kind === 'jacket' ? 0.02 : 0.036; // how far the neckline drops in front
    const ringAt = (y: number, inset = 0): V3[] => {
      const [hw, zf, zb] = prof(y);
      return slab(nT, y, hw - inset, zf - inset, zb + inset, teAt(y), dipAt(y, depth));
    };
    const outer: Ring[] = ys.map((y) => ({ pts: ringAt(y), reg: regAt(y), w }));
    const lining = R.TORSO_IN;
    const rings: Ring[] = [];
    if (kind === 'tee' || kind === 'jacket') {
      // a real hem: the cloth turns in and a dark lining runs up to the body
      const pv = pelvisProf(bottom + 0.07);
      rings.push({ pts: slab(nT, bottom + 0.07, pv[0] + 0.003, pv[1] + 0.003, pv[2] - 0.003, TE), reg: lining, w });
      rings.push({ pts: ringAt(bottom, 0.007), reg: lining, w });
    }
    if (kind === 'kurta') {
      // closed above the slits, two flaps below
      const top = outer.filter((r, i) => ys[i] >= slit - 1e-4);
      const low = outer.filter((r, i) => ys[i] <= slit + 1e-4);
      const q = nT / 4;
      const gap = Math.max(1, Math.round(nT / 16));
      const flap = (from: number, to: number): void => {
        const cut = low.map((r) => {
          const pts: V3[] = [];
          for (let i = from; i <= to; i++) pts.push(r.pts[((i % nT) + nT) % nT]);
          return { pts, reg: r.reg, w: r.w };
        });
        g.tube(cut, { open: true, out: [0, 0, from < 0 ? 1 : -1], double: lining });
      };
      flap(-q + gap, q - gap);
      flap(q + gap, 3 * q - gap);
      rings.push(...top);
    } else rings.push(...outer);
    // the neck opening: a rib, then down inside
    const [chw, czf, czb] = prof(YTOP);
    const ribW = kind === 'jacket' ? 0.004 : 0.017;
    rings[rings.length - 1].reg = R.TRIM;
    const inner = slab(nT, YTOP + (kind === 'jacket' ? 0.03 : 0.006), chw - ribW, czf - ribW * 0.9, czb + ribW * 0.6, 1, dipAt(YTOP, depth) * (kind === 'jacket' ? 0.5 : 1));
    rings.push({ pts: inner, reg: lining, w: torsoW });
    rings.push({ pts: slab(nT, YTOP - 0.045, 0.046, 0.036, -0.056, 1, depth * 0.6), reg: lining, w: torsoW });
    g.tube(rings, {});
    if (kind === 'tuck') {
      // belt
      const pv0 = pelvisProf(1.012);
      const pv1 = pelvisProf(1.046);
      const o = 0.0045;
      g.tube(
        [
          { pts: slab(nT, 1.008, pv0[0], pv0[1], pv0[2], TE), reg: R.BELT, w: torsoW },
          { pts: slab(nT, 1.012, pv0[0] + o, pv0[1] + o, pv0[2] - o, TE), reg: R.BELT, w: torsoW },
          { pts: slab(nT, 1.046, pv1[0] + o, pv1[1] + o, pv1[2] - o, TE), reg: R.BELT, w: torsoW },
          { pts: slab(nT, 1.05, pv1[0], pv1[1], pv1[2], TE), reg: R.BELT, w: torsoW },
        ],
        {},
      );
      const z = pv0[1] + o + 0.003;
      g.tube(
        [
          { pts: [[-0.017, 1.011, z], [0.017, 1.011, z]], reg: R.METAL, w: torsoW },
          { pts: [[-0.017, 1.047, z], [0.017, 1.047, z]], reg: R.METAL, w: torsoW },
        ],
        { open: true, out: [0, 0, 1] },
      );
    }
    if (kind === 'jacket') {
      // the zip
      const zs = levels(0.95, YTOP - 0.02, mid ? 7 : 4);
      g.tube(
        zs.map((y) => {
          const [, zf] = prof(y);
          const z = zf + 0.0035;
          const yy = y - dipAt(y, depth);
          return { pts: [[-0.009, yy, z - 0.002] as V3, [0, yy, z] as V3, [0.009, yy, z - 0.002] as V3], reg: R.METAL, w: torsoW };
        }),
        { open: true, out: [0, 0, 1] },
      );
    }
  };
  makeTop('tee');
  makeTop('tuck');
  makeTop('kurta');
  makeTop('jacket');

  // ---- a folded collar and a button placket (polo, shirt, kurta)
  g.part('collar');
  {
    const nc = even(12 * d, 8);
    const a0 = 20 * DEG;
    const inner: V3[] = [];
    const outerR: V3[] = [];
    const [chw, czf, czb] = teeProf(YTOP);
    for (let i = 0; i <= nc; i++) {
      const t = a0 + (i / nc) * (Math.PI * 2 - 2 * a0);
      const c = Math.cos(t);
      const dip = 0.036 * Math.pow(Math.max(0, c), 1.5);
      const tip = Math.pow(Math.max(0, c), 4); // the points in front hang lower
      const zc = (czf + czb) / 2;
      inner.push([(chw - 0.021) * Math.sin(t), YTOP + 0.016 - dip, zc + ((czf - czb) / 2 - 0.016) * c]);
      outerR.push([(chw + 0.014 + 0.004 * tip) * Math.sin(t), YTOP - 0.012 - dip - 0.022 * tip, zc + ((czf - czb) / 2 + 0.012 + 0.008 * tip) * c]);
    }
    g.tube(
      [
        { pts: inner, reg: R.TRIM, w: torsoW },
        { pts: outerR, reg: R.TRIM, w: torsoW },
      ],
      { open: true, out: [0, 1, 0], double: R.TORSO_IN },
    );
  }
  const placket = (name: string, to: number): void => {
    g.part(name);
    const ys = levels(YTOP - 0.036, to, Math.max(3, Math.round((YTOP - to) * 22 * d)));
    g.tube(
      ys.map((y) => ({ pts: [chest(-0.0125, y, -0.0005), chest(0, y, 0.0028), chest(0.0125, y, -0.0005)], reg: R.TRIM, w: torsoW })),
      { open: true, out: [0, 0, 1] },
    );
    if (mid) {
      for (let y = YTOP - 0.07; y > to + 0.03; y -= 0.085) {
        const c = chest(0, y, 0.0042);
        const q = 0.0045;
        g.tube(
          [
            { pts: [add(c, [-q, -q, 0]), add(c, [q, -q, 0])], reg: R.METAL, w: torsoW },
            { pts: [add(c, [-q, q, 0]), add(c, [q, q, 0])], reg: R.METAL, w: torsoW },
          ],
          { open: true, out: [0, 0, 1] },
        );
      }
    }
  };
  placket('placketS', YTOP - 0.16);
  placket('placketL', 1.06);

  // ---- a print on the chest
  g.part('print');
  {
    const cols = [-0.078, -0.03, 0.03, 0.078];
    const rows = [1.262, 1.305, 1.348];
    g.tube(
      rows.map((y) => ({ pts: cols.map((x) => chest(x, y, 0.0022)), reg: R.PRINT, w: torsoW })),
      { open: true, out: [0, 0, 1] },
    );
  }

  // ---- apron (mess staff): bib and skirt
  g.part('apron');
  {
    const ys = levels(yH - 0.2, yS - 0.07, Math.max(5, Math.round(7 * d)), [YHEM, yH + 0.06]);
    // it moves exactly as the shirt under it does
    const w = hemW(0.85, 0.06, yH + 0.03, YHEM);
    const xs = [-1, -0.45, 0, 0.45, 1];
    g.tube(
      ys.map((y) => {
        const hw = y > 1.16 ? lerp(0.125, 0.085, ss(1.16, 1.36, y)) : 0.14;
        return {
          pts: xs.map((k) => {
            const p = chest(k * hw, Math.max(y, YHEM + 0.002), 0.01 - 0.003 * Math.abs(k));
            return [p[0], y, p[2]] as V3;
          }),
          reg: R.APRON,
          w,
        };
      }),
      { open: true, out: [0, 0, 1], double: R.APRON },
    );
    // the strap round the neck
    for (const s of SIDES) {
      const pts: V3[] = [chest(s * 0.075, yS - 0.072, 0.006), chest(s * 0.07, yS - 0.02, 0.006), onTorso([s * 0.066, yS - 0.03, 0], unit([0, 0.8, 0.6]), 0.006), onTorso([s * 0.062, yS - 0.03, 0], unit([0, 1, -0.2]), 0.006)];
      g.tube(
        pts.map((p) => ({ pts: [add(p, [-0.009, 0, 0]), add(p, [0.009, 0, 0])], reg: R.APRON, w: torsoW })),
        { open: true, out: [0, 0.6, 0.8] },
      );
    }
  }

  // ---- the seat of the trousers (under every top)
  g.part('pelvis');
  {
    const ys = levels(yH - 0.112, yH + 0.105, Math.max(5, Math.round(6 * d)), [yH - 0.085, yH - 0.04, yH + 0.01]);
    g.tube(
      ys.map((y) => {
        const [hw, zf, zb] = pelvisProf(y);
        return { pts: slab(nT, y, hw, zf, zb, TE), reg: R.PANTS, w: torsoW };
      }),
      { capA: true, capB: true },
    );
  }

  // =============================================================================================== arms
  const SCAP = 0.052; // how far the round shoulder goes in
  const sleeveProf = curve([
    // distance out from the start of the sleeve, radius up-down, radius front-back
    [0, 0.0535, 0.064],
    [0.07, 0.057, 0.065],
    [0.15, 0.06, 0.066],
    [0.212, 0.0635, 0.068],
  ]);
  const longProf = curve([
    [0, 0.0535, 0.064],
    [0.09, 0.057, 0.063],
    [0.21, 0.055, 0.058],
    [0.267, 0.055, 0.0585],
    [0.35, 0.051, 0.054],
    [0.45, 0.045, 0.048],
    [0.508, 0.041, 0.0445],
    [0.537, 0.0395, 0.043],
  ]);
  const armProf = curve([
    // |x|, radius up-down, radius front-back
    [jS[0] + 0.12, 0.046, 0.049],
    [jS[0] + 0.2, 0.044, 0.047],
    [jE[0] - 0.02, 0.04, 0.043],
    [jE[0], 0.0405, 0.0435],
    [jE[0] + 0.05, 0.042, 0.046],
    [jE[0] + 0.1, 0.0405, 0.045],
    [jE[0] + 0.19, 0.032, 0.037],
    [jW[0] - 0.025, 0.0235, 0.0305],
    [jW[0], 0.021, 0.0305],
  ]);
  const XWRIST = jW[0] - 0.012;
  const SOUT = 0.015; // the sleeve's centre line starts this far out from the joint ...
  const SFWD = 0.01; // ... and this far forward
  const armRing = (s: number, x: number, ry: number, rz: number, dz = 0): V3[] => ell([s * x, jS[1], jS[2] + dz], [0, ry, 0], [0, 0, rz], nA);
  /** how far forward of the arm bone the sleeve sits, fading out towards the elbow */
  const fwd = (u: number): number => SFWD * ss(0.26, 0.05, u);
  const wristRings: number[][] = [[], []];

  const makeSleeve = (name: string, long: boolean): void => {
    g.part(name);
    for (const s of SIDES) {
      const w = long ? armW(s) : rigid(sb(s, 'Arm'));
      const prof = long ? longProf : sleeveProf;
      const end = long ? 0.537 : 0.212;
      const rings: Ring[] = [];
      // the round of the shoulder, centred on the joint so the arm can swing any way without opening a gap
      const caps = mid ? [0.94, 0.7, 0.36] : [0.86, 0.45];
      const r0 = prof(0);
      for (const k of caps) {
        const q = Math.sqrt(1 - k * k);
        rings.push({ pts: armRing(s, jS[0] + SOUT - SCAP * k, r0[0] * q, r0[1] * q, SFWD), reg: R.SLEEVE, w });
      }
      const eu = jE[0] - jS[0] - SOUT; // the elbow, measured along the sleeve
      const must = long ? [eu - 0.042, eu, eu + 0.042, 0.508] : [];
      const us = levels(0, end, Math.max(long ? 7 : 3, Math.round((long ? 9 : 4) * d)), must);
      for (const u of us) {
        const [ry, rz] = prof(u);
        const fat = long ? 1 + 0.07 * Math.exp(-(((u - eu) / 0.035) ** 2)) : 1;
        rings.push({ pts: armRing(s, jS[0] + SOUT + u, ry * fat, rz * fat, fwd(u)), reg: !long ? R.SLEEVE : u >= 0.508 - 1e-4 ? R.CUFF : u > eu - 0.05 ? R.ARM : R.SLEEVE, w });
      }
      if (!long) {
        // the last couple of centimetres can be a contrast band
        const [ry, rz] = prof(end - 0.022);
        rings.splice(rings.length - 1, 0, { pts: armRing(s, jS[0] + SOUT + end - 0.022, ry, rz, fwd(end - 0.022)), reg: R.CUFF, w });
      }
      // turned-in edge and lining
      const [ey, ez] = prof(end);
      const xe = jS[0] + SOUT + end;
      rings[rings.length - 1].reg = R.SLEEVE_IN;
      rings.push({ pts: armRing(s, xe, ey - 0.006, ez - 0.006, fwd(end)), reg: R.SLEEVE_IN, w });
      const [ay, az] = armProf(xe - 0.05);
      rings.push({ pts: armRing(s, xe - 0.05, ay + 0.001, az + 0.001), reg: R.SLEEVE_IN, w });
      g.tube(rings, { capA: [s * (jS[0] + SOUT - SCAP), jS[1], jS[2] + SFWD] });
    }
  };
  makeSleeve('sleeveS', false);
  makeSleeve('sleeveL', true);

  // bare arms, in two pieces (a long sleeve hides both)
  const XSPLIT = jE[0] + 0.042;
  const armPiece = (name: string, from: number, to: number, n: number, must: number[]): { s: number; first: number[]; last: number[] }[] => {
    g.part(name);
    const ends: { s: number; first: number[]; last: number[] }[] = [];
    for (const s of SIDES) {
      const w = armW(s);
      const xs = levels(from, to, n, must);
      const r = g.tube(
        xs.map((x) => {
          const [ry, rz] = armProf(x);
          const fat = 1 + 0.08 * Math.exp(-(((x - jE[0]) / 0.03) ** 2));
          return { pts: armRing(s, x, ry * fat, rz * fat), reg: R.SKIN, w };
        }),
        {},
      );
      ends.push({ s, ...r });
    }
    return ends;
  };
  const upA = armPiece('armUp', jS[0] + 0.12, XSPLIT, Math.max(4, Math.round(5 * d)), [jE[0] - 0.042, jE[0]]);
  const loA = armPiece('armLo', XSPLIT, XWRIST, Math.max(3, Math.round(5 * d)), [jW[0] - 0.035]);
  for (let i = 0; i < 2; i++) {
    g.link(upA[i].last, loA[i].first);
    wristRings[i] = loA[i].last;
  }

  // ---- hands: palm down in the bind pose, fingers relaxed (curled a little)
  g.part('hands');
  for (const [si, s] of SIDES.entries()) {
    const w = rigid(sb(s, 'Hand'));
    // the first ring moves exactly as the end of the forearm does, so a bent wrist cannot open a crack
    const wristW = armW(s);
    const o: V3 = [s * XWRIST, jW[1], jW[2]];
    const L = (x: number, y: number, z: number): V3 => [o[0] + s * x, o[1] + y, o[2] + z];
    if (!fine) {
      // a mitten: one curved slab (and a thumb when there are triangles for it)
      const sec = mid
        ? [[0, 0.0215, 0.0298, 0, 0], [0.03, 0.0185, 0.037, -0.002, 0.002], [0.066, 0.0155, 0.043, -0.005, 0.001], [0.1, 0.013, 0.042, -0.012, -0.001], [0.132, 0.011, 0.039, -0.025, -0.002], [0.158, 0.009, 0.034, -0.041, -0.003]]
        : [[0, 0.0215, 0.0298, 0, 0], [0.05, 0.0165, 0.042, -0.003, 0.002], [0.105, 0.0125, 0.041, -0.015, -0.001], [0.152, 0.009, 0.034, -0.04, -0.003]];
      const nh = mid ? 8 : 6;
      const rings: Ring[] = sec.map(([x, ry, rz, y, z], i) => {
        const tilt = i / (sec.length - 1); // the rings lean over as the fingers curl
        return { pts: ell(L(x, y, z), [s * -0.55 * tilt * ry, ry, 0], [0, 0, rz], nh), reg: R.SKIN, w: i === 0 ? wristW : w };
      });
      const r = g.tube(rings, { capB: L(0.172, -0.05, -0.003) });
      if (nh === nA) g.link(wristRings[si], r.first);
      if (mid || d > 0.78) {
        const tp: V3[] = [L(0.022, -0.006, 0.026), L(0.048, -0.014, 0.047), L(0.074, -0.024, 0.06), L(0.09, -0.031, 0.065)];
        const tr: [number, number][] = [[0.012, 0.014], [0.0105, 0.012], [0.009, 0.01], [0.006, 0.007]];
        const use = mid ? [0, 1, 2, 3] : [0, 2, 3];
        g.tube(
          pathRings(use.map((i) => tp[i]), use.map((i) => tr[i]), [0, 1, 0], mid ? 6 : 4).map((pts) => ({ pts, reg: R.SKIN, w })),
          { capB: L(0.097, -0.034, 0.067) },
        );
      }
    } else {
      // palm, four fingers and a thumb
      const sec = [[0, 0.0215, 0.0298, 0, 0], [0.024, 0.019, 0.0355, -0.001, 0.002], [0.052, 0.0165, 0.0415, -0.003, 0.002], [0.078, 0.0145, 0.0435, -0.006, 0.0005], [0.094, 0.0125, 0.042, -0.009, 0]];
      const r = g.tube(
        sec.map(([x, ry, rz, y, z], i) => ({ pts: ell(L(x, y, z), [0, ry, 0], [0, 0, rz], nA), reg: R.SKIN, w: i === 0 ? wristW : w })),
        { capB: L(0.1, -0.01, 0) },
      );
      g.link(wristRings[si], r.first);
      const fz = [0.0305, 0.0105, -0.0098, -0.0288];
      const fl = [0.07, 0.078, 0.072, 0.056];
      const fr = [0.0092, 0.0096, 0.0091, 0.0081];
      for (let f = 0; f < 4; f++) {
        // three joints, each bent a little more than the last
        const bends = [16, 34, 30].map((a) => (a + f * 3) * DEG);
        const lens = [0.42, 0.31, 0.27].map((k) => k * fl[f]);
        let p = L(0.09, -0.0085, fz[f]);
        let ang = 6 * DEG;
        const pts: V3[] = [L(0.078, -0.007, fz[f]), p];
        const spread = (fz[f] / 0.03) * 0.07;
        for (let k = 0; k < 3; k++) {
          ang += bends[k] * (k === 0 ? 0.6 : 1);
          p = add(p, [s * Math.cos(ang) * lens[k], -Math.sin(ang) * lens[k], spread * lens[k]]);
          pts.push(p);
        }
        const rr = fr[f];
        const radii: [number, number][] = [[rr * 0.95, rr * 1.08], [rr * 0.95, rr * 1.06], [rr * 0.9, rr], [rr * 0.84, rr * 0.92], [rr * 0.6, rr * 0.7]];
        const tip = add(p, mul(unit(sub(p, pts[pts.length - 2])), rr * 0.55));
        g.tube(
          pathRings(pts, radii, [0, 1, 0], 6).map((q) => ({ pts: q, reg: R.SKIN, w })),
          { capB: tip },
        );
      }
      const tp: V3[] = [L(0.016, -0.005, 0.022), L(0.036, -0.011, 0.041), L(0.058, -0.019, 0.055), L(0.078, -0.027, 0.064), L(0.091, -0.033, 0.068)];
      const tr: [number, number][] = [[0.0125, 0.015], [0.0115, 0.013], [0.0098, 0.0108], [0.0088, 0.0096], [0.0062, 0.007]];
      g.tube(
        pathRings(tp, tr, [0, 1, 0], 8).map((pts) => ({ pts, reg: R.SKIN, w })),
        { capB: L(0.097, -0.036, 0.07) },
      );
    }
  }

  // =============================================================================================== legs
  const legRing = (s: number, y: number, rx: number, rz: number, dz = 0, n = nL): V3[] => {
    // the leg's centre line runs hip -> knee -> ankle
    const k = y > jK[1] ? (jH[1] - y) / (jH[1] - jK[1]) : 1 + (jK[1] - y) / (jK[1] - jA[1]);
    const z = k <= 1 ? lerp(jH[2], jK[2], Math.max(0, k)) : lerp(jK[2], jA[2], Math.min(1, k - 1));
    return ell([s * jH[0], y, z + dz], [rx, 0, 0], [0, 0, rz], n, Math.PI / n);
  };
  const HCAP = 0.094;
  /** the round top of a trouser leg, centred on the hip joint */
  const hipCap = (s: number, rx: number, rz: number, w: WF, reg: number): Ring[] => {
    const out: Ring[] = [];
    for (const k of mid ? [0.95, 0.74, 0.4] : [0.88, 0.48]) {
      const q = Math.sqrt(1 - k * k);
      out.push({ pts: legRing(s, jH[1] + HCAP * k, rx * q, rz * q), reg, w });
    }
    return out;
  };

  g.part('shorts');
  const shortsProf = curve([
    [jK[1] + 0.03, 0.089, 0.094, 0.002],
    [jK[1] + 0.12, 0.09, 0.096, 0.001],
    [jH[1] - 0.11, 0.091, 0.094, 0],
    [jH[1], 0.091, 0.098, 0],
  ]);
  for (const s of SIDES) {
    const w = rigid(sb(s, 'UpLeg'));
    const hem = jK[1] + 0.03;
    const rings = hipCap(s, 0.091, 0.098, w, R.PANTS);
    for (const y of levels(jH[1], hem, Math.max(3, Math.round(4 * d)))) {
      const [rx, rz, dz] = shortsProf(y);
      rings.push({ pts: legRing(s, y, rx, rz, dz), reg: R.PANTS, w });
    }
    rings[rings.length - 1].reg = R.PANTS_IN;
    const [hx, hz, hdz] = shortsProf(hem);
    rings.push({ pts: legRing(s, hem, hx - 0.007, hz - 0.007, hdz), reg: R.PANTS_IN, w });
    rings.push({ pts: legRing(s, hem + 0.075, 0.06, 0.064), reg: R.PANTS_IN, w });
    g.tube(rings, { capA: [s * jH[0], jH[1] + HCAP, jH[2]] });
  }

  g.part('pants');
  const pantsProf = curve([
    [jA[1] - 0.012, 0.05, 0.058, 0.008],
    [jA[1] + 0.06, 0.051, 0.056, 0.002],
    [jK[1] - 0.2, 0.056, 0.063, -0.006],
    [jK[1] - 0.06, 0.06, 0.065, -0.002],
    [jK[1], 0.064, 0.069, 0.002],
    [jK[1] + 0.1, 0.072, 0.078, 0.001],
    [jH[1] - 0.2, 0.082, 0.089, 0],
    [jH[1] - 0.09, 0.089, 0.094, 0],
    [jH[1], 0.091, 0.098, 0],
  ]);
  for (const s of SIDES) {
    const w = legW(s);
    const hem = jA[1] - 0.012;
    const rings = hipCap(s, 0.091, 0.098, w, R.PANTS);
    for (const y of levels(jH[1], hem, Math.max(8, Math.round(11 * d)), [jK[1] + 0.055, jK[1], jK[1] - 0.055])) {
      const [rx, rz, dz] = pantsProf(y);
      rings.push({ pts: legRing(s, y, rx, rz, dz), reg: y > jK[1] - 0.03 ? R.PANTS : R.SHIN, w });
    }
    rings[rings.length - 1].reg = R.PANTS_IN;
    const [hx, hz, hdz] = pantsProf(hem);
    rings.push({ pts: legRing(s, hem, hx - 0.007, hz - 0.007, hdz), reg: R.PANTS_IN, w });
    rings.push({ pts: legRing(s, hem + 0.06, 0.036, 0.04), reg: R.PANTS_IN, w });
    g.tube(rings, { capA: [s * jH[0], jH[1] + HCAP, jH[2]] });
  }

  // bare legs below the shorts, and the ankle on its own (it shows under trousers worn with slides)
  const shinProf = curve([
    [jA[1] - 0.05, 0.027, 0.036, -0.008],
    [jA[1] - 0.02, 0.029, 0.037, -0.006],
    [jA[1] + 0.012, 0.029, 0.034, -0.003],
    [jA[1] + 0.06, 0.031, 0.035, -0.003],
    [jA[1] + 0.14, 0.04, 0.046, -0.009],
    [jA[1] + 0.25, 0.05, 0.06, -0.016],
    [jA[1] + 0.32, 0.053, 0.062, -0.015],
    [jK[1] - 0.06, 0.05, 0.055, -0.005],
    [jK[1], 0.054, 0.058, 0.004],
    [jK[1] + 0.05, 0.057, 0.06, 0.002],
    [jK[1] + 0.12, 0.064, 0.068, 0],
  ]);
  const YANK = jA[1] + 0.085;
  const legPiece = (name: string, from: number, to: number, n: number, must: number[], reg: number): { first: number[]; last: number[] }[] => {
    g.part(name);
    return SIDES.map((s) => {
      const w = legW(s);
      return g.tube(
        levels(from, to, n, must).map((y) => {
          const [rx, rz, dz] = shinProf(y);
          const fat = 1 + 0.07 * Math.exp(-(((y - jK[1]) / 0.04) ** 2));
          return { pts: legRing(s, y, rx * fat, rz * fat, dz), reg, w };
        }),
        {},
      );
    });
  };
  const shinR = legPiece('shin', jK[1] + 0.12, YANK, Math.max(6, Math.round(9 * d)), [jK[1] + 0.055, jK[1], jK[1] - 0.055], R.SKIN);
  const ankR = legPiece('ankle', YANK, jA[1] - 0.05, Math.max(3, Math.round(4 * d)), [jA[1] + 0.012], R.SOCK);
  for (let i = 0; i < 2; i++) g.link(shinR[i].last, ankR[i].first);

  // ---- feet
  /** a D-shaped slice across the foot: flat underneath at `y0`, arched on top */
  const footRing = (s: number, z: number, w: number, t: number, y0: number, n: number, cx = 0): V3[] => {
    const out: V3[] = [];
    const flat = Math.max(2, Math.round(n / 4));
    const arc = n - flat;
    for (let i = 0; i <= arc; i++) {
      const a = (i / arc) * Math.PI;
      out.push([s * jH[0] + cx - w * Math.cos(a) * (1 - 0.1 * Math.sin(a)), y0 + t * Math.pow(Math.sin(a), 0.75), z]);
    }
    for (let i = 1; i < flat; i++) out.push([s * jH[0] + cx + w * (1 - (2 * i) / flat) * 0.84, y0, z]);
    return out;
  };
  const footW = (s: number): WF => {
    const ft = sb(s, 'Foot');
    const toe = sb(s, 'ToeBase');
    return (p) => {
      const k = ss(jT[2] - 0.022, jT[2] + 0.02, p[2]);
      return [ft, 1 - k, toe, k];
    };
  };
  const nF = even(8 * d, 6);
  const soleRing = (s: number, z: number, w: number, h: number, cx: number): V3[] => {
    const x = s * jH[0] + cx;
    const b = 0.004;
    return [[x - w + b, 0, z], [x + w - b, 0, z], [x + w, b, z], [x + w, h, z], [x - w, h, z], [x - w, b, z]];
  };
  const soleShape = curve([
    // z, half width, centre offset (towards the big toe = inwards)
    [-0.088, 0.02, 0],
    [-0.078, 0.033, 0],
    [-0.04, 0.041, 0],
    [0.02, 0.043, 0.001],
    [0.085, 0.051, 0.002],
    [0.15, 0.049, 0.001],
    [0.18, 0.039, -0.002],
    [0.194, 0.022, -0.004],
  ]);
  const makeSole = (s: number, h: number, grow: number, reg: number): void => {
    const zs = levels(-0.088, 0.194, Math.max(mid ? 6 : 5, Math.round(7 * d)), [-0.078, 0.085, 0.18]);
    g.tube(
      zs.map((z) => {
        const [w, cx] = soleShape(z);
        return { pts: soleRing(s, z, w + grow, h, -s * cx), reg, w: footW(s) };
      }),
      { capA: true, capB: true },
    );
  };

  g.part('slides');
  {
    const H = 0.021;
    const footShape = curve([
      // z, half width, height above the sole, centre offset
      [-0.079, 0.018, 0.03, 0],
      [-0.066, 0.028, 0.05, 0],
      [-0.03, 0.033, 0.074, 0],
      [0.005, 0.036, 0.07, 0],
      [0.045, 0.041, 0.047, 0.001],
      [0.09, 0.0465, 0.031, 0.002],
      [0.135, 0.046, 0.024, 0.001],
      [0.165, 0.04, 0.02, -0.001],
      [0.181, 0.027, 0.014, -0.003],
    ]);
    for (const s of SIDES) {
      makeSole(s, H, 0, R.SOLE);
      const w = footW(s);
      const zs = levels(-0.079, 0.181, Math.max(mid ? 6 : 5, Math.round(8 * d)), mid ? [-0.03, 0.045, 0.09, 0.165] : [-0.03, 0.07, 0.165]);
      g.tube(
        zs.map((z) => {
          const [fw, ft, cx] = footShape(z);
          return { pts: footRing(s, z, fw, ft, H - 0.002, nF, -s * cx), reg: R.FOOT, w };
        }),
        { capA: true, capB: true },
      );
      // the band across the foot
      const zs2 = levels(0.042, 0.122, mid ? 4 : 2);
      const na = Math.max(4, Math.round(6 * d));
      g.tube(
        zs2.map((z, zi) => {
          const [fw, ft, cx] = footShape(z);
          const edge = zi === 0 || zi === zs2.length - 1 ? 0.001 : 0.0052;
          const pts: V3[] = [];
          for (let i = 0; i <= na; i++) {
            const a = (i / na) * Math.PI;
            pts.push([s * jH[0] - s * cx - (fw + edge + 0.004 * (1 - Math.sin(a))) * Math.cos(a), H - 0.004 + (ft + edge + 0.004) * Math.pow(Math.sin(a), 0.75), z]);
          }
          return { pts, reg: R.SLIDE, w };
        }),
        { open: true, out: [0, 1, 0] },
      );
    }
  }

  g.part('shoes');
  {
    const H = 0.027;
    const shoeShape = curve([
      [-0.084, 0.022, 0.05, 0],
      [-0.07, 0.034, 0.083, 0],
      [-0.03, 0.039, 0.094, 0],
      [0.012, 0.041, 0.086, 0],
      [0.05, 0.045, 0.062, 0.001],
      [0.095, 0.05, 0.047, 0.002],
      [0.145, 0.049, 0.041, 0.001],
      [0.178, 0.041, 0.033, -0.002],
      [0.193, 0.024, 0.02, -0.004],
    ]);
    for (const s of SIDES) {
      makeSole(s, H, 0.002, R.SOLE);
      const w = footW(s);
      const zs = levels(-0.084, 0.193, Math.max(6, Math.round(8 * d)), [-0.03, 0.05, 0.095, 0.178]);
      g.tube(
        zs.map((z) => {
          const [fw, ft, cx] = shoeShape(z);
          return { pts: footRing(s, z, fw, ft, H - 0.002, nF, -s * cx), reg: R.FOOT, w };
        }),
        { capA: true, capB: true },
      );
    }
  }

  // =============================================================================================== hair
  const CYh = 0.094; // centre of the top of the skull above the head joint
  const RYh = APEX - CYh;
  const HC: V3 = [0, HY + CYh, HZ + 0.012];
  interface Shell {
    /** angles (degrees from straight ahead) where the hairline turns: always sampled */
    keys: number[];
    /** the hairline: height above the head joint at an angle (signed: + is the wearer's left) */
    line: (deg: number) => number;
    /** how far the hair stands off the scalp, at an angle and from the hairline (0) to the crown (1) */
    lift: (deg: number, s: number, p: V3) => number;
    reg: number;
    /** thickness of the edge */
    edge?: number;
    rings?: number;
    segs?: number;
    /** below this height (above the head joint) the hair hangs straight down instead of hugging the skull */
    hang?: number;
  }
  const shell = (o: Shell): void => {
    const half = levels(0, 180, Math.max(o.keys.length + 2, Math.round((o.segs ?? 11) * d) + 1), o.keys);
    const degs: number[] = [...half];
    for (let i = half.length - 2; i >= 1; i--) degs.push(-half[i]);
    const ns = Math.max(3, Math.round((o.rings ?? 5) * d));
    const at = (deg: number, s: number, lift: number, drop = 0): V3 => {
      const line = o.line(deg) - drop;
      const f0 = Math.asin(clamp((line - CYh) / RYh, -1, 1));
      const f = f0 + (Math.PI / 2 - f0) * s;
      const dy = Math.min(APEX - 0.0004, CYh + RYh * Math.sin(f));
      let S = headPt(deg * DEG, dy);
      if (o.hang !== undefined && dy < o.hang) {
        const W = headPt(deg * DEG, o.hang);
        const out = unit([W[0], 0, W[2] - HC[2]]);
        S = [W[0], S[1], W[2]];
        return [S[0] + out[0] * lift, S[1], S[2] + out[2] * lift];
      }
      const n = unit(sub(S, HC));
      return add(S, mul(n, lift));
    };
    const rings: Ring[] = [];
    rings.push({ pts: degs.map((a) => at(a, 0, -0.004)), reg: degs.map(() => o.reg), w: headW });
    rings.push({ pts: degs.map((a) => at(a, 0, o.lift(a, 0, at(a, 0, 0)) * (o.edge ?? 0.85), 0.004)), reg: degs.map(() => o.reg), w: headW });
    // one ring catches the light: the band of sheen that makes a dark mass read as hair
    const shine = o.reg === R.HAIR ? Math.max(1, Math.round(ns * 0.62)) : -1;
    for (let j = 1; j < ns; j++) {
      const s = j / ns;
      const pts = degs.map((a) => at(a, s, o.lift(a, s, at(a, s, 0))));
      rings.push({ pts, reg: j === shine ? degs.map((a) => (Math.abs(a) < 150 ? R.SHINE : R.HAIR)) : degs.map(() => o.reg), w: headW });
    }
    const top = at(0, 1, o.lift(0, 1, at(0, 1, 0)));
    g.tube(rings, { capB: top });
  };
  const sym = (keys: number[][]): ((deg: number) => number) => {
    const c = curve(keys);
    return (deg) => c(Math.abs(deg))[0];
  };
  // hairlines: forehead, temple, in front of the ear, over the ear, down to the nape
  const lineShort = sym([[0, 0.14], [34, 0.141], [56, 0.122], [71, 0.074], [82, 0.074], [92, 0.094], [106, 0.09], [120, 0.05], [142, 0.026], [180, 0.021]]);
  const lineTight = sym([[0, 0.143], [38, 0.14], [60, 0.11], [73, 0.084], [84, 0.086], [93, 0.096], [108, 0.078], [124, 0.046], [146, 0.03], [180, 0.026]]);
  const lineLong = sym([[0, 0.147], [18, 0.136], [40, 0.098], [58, 0.04], [70, 0.004], [100, -0.004], [180, -0.004]]);
  const lineCurly = sym([[0, 0.124], [34, 0.126], [58, 0.1], [72, 0.062], [84, 0.058], [96, 0.066], [112, 0.05], [132, 0.022], [180, 0.014]]);
  const KEYS = [34, 56, 71, 82, 92, 106, 120, 142];
  const front = (deg: number): number => ss(75, 15, Math.abs(deg));

  /** 0 at the sides of the head, 1 on top: short hair is cut close at the sides and left longer above */
  const top = (p: V3): number => ss(HY + 0.108, HY + 0.172, p[1]);
  /** long hair hangs straight down from the widest part of the head */
  const HANG = 0.072;

  // 0: short crop
  g.part('hair0');
  shell({ keys: KEYS, line: lineShort, lift: (a, s, p) => 0.0055 + 0.0085 * top(p) + 0.004 * front(a) * top(p), reg: R.HAIR, rings: 4 });
  // 1: longer on top, pushed up and to one side in front
  g.part('hair1');
  shell({
    keys: [22, 40, 56, 71, 82, 92, 106, 120, 142],
    line: (a) => lineShort(a) - 0.02 * ss(58, 18, Math.abs(a)) * (0.55 + 0.45 * Math.sin((a + 24) * DEG * 1.7)) + (fine ? 0.003 * Math.sin(a * DEG * 13) * front(a) : 0),
    lift: (a, s, p) => 0.0065 + 0.017 * top(p) + 0.017 * front(a) * Math.sin(Math.PI * ss(0, 0.95, s)) * (0.75 + 0.25 * Math.sin((a - 30) * DEG * 2)) + (mid ? 0.0028 * Math.sin(a * DEG * 7 + s * 9) * top(p) : 0),
    reg: R.HAIR,
    edge: 1,
    rings: 5,
    segs: 13,
  });
  // 4: side parting, combed across
  g.part('hair4');
  shell({
    keys: KEYS,
    line: (a) => lineShort(a) - 0.012 * ss(60, 25, Math.abs(a)) * ss(40, -40, a),
    lift: (a, s, p) => {
      const part = Math.exp(-(((p[0] - 0.036) / 0.011) ** 2)) * top(p) * ss(-0.05, 0.02, p[2] - HZ);
      const over = p[0] < 0.036 ? 1 : 0.3;
      return 0.006 + 0.0155 * top(p) * over + 0.011 * front(a) * ss(0.12, 0.55, s) * over - 0.0125 * part;
    },
    reg: R.HAIR,
    rings: 5,
    segs: 13,
  });
  // 5: big and curly
  g.part('hair5');
  shell({
    keys: [34, 58, 72, 84, 96, 112, 132],
    line: (a) => lineCurly(a) + (mid ? 0.005 * Math.sin(a * DEG * 9) : 0),
    lift: (a, s, p) => 0.019 + 0.016 * top(p) + 0.008 * Math.sin(Math.PI * Math.min(1, s * 1.2)) + (mid ? 0.0065 * Math.sin(a * DEG * 8 + 1) * Math.sin(s * 11 + a * DEG * 3) : 0.003 * Math.sin(a * DEG * 4)),
    reg: R.HAIR,
    edge: 1,
    rings: 6,
    segs: 14,
  });
  // 2: long, parted in the middle; the length is the part 'fall'
  g.part('hair2');
  shell({ keys: [18, 40, 58, 70, 100], line: lineLong, lift: (a, s, p) => 0.0115 + 0.0075 * top(p) - 0.004 * Math.exp(-((p[0] / 0.008) ** 2)) * top(p), reg: R.HAIR, edge: 1, rings: 5, hang: HANG });
  // 7: long and curly: the same length, with more body
  g.part('hair7');
  shell({
    keys: [18, 40, 58, 70, 100],
    line: (a) => lineLong(a) - 0.012 * ss(40, 0, Math.abs(a)) + (mid ? 0.004 * Math.sin(a * DEG * 9) : 0),
    lift: (a, s, p) => 0.017 + 0.013 * top(p) + 0.006 * Math.sin(Math.PI * Math.min(1, s * 1.2)) + (mid ? 0.005 * Math.sin(a * DEG * 8 + 1) * Math.sin(s * 11 + a * DEG * 3) : 0.003 * Math.sin(a * DEG * 4)),
    reg: R.HAIR,
    edge: 1,
    rings: 6,
    segs: 13,
    hang: HANG,
  });
  // 6: pulled back tight (worn with a ponytail or a bun)
  g.part('hair6');
  shell({ keys: [38, 60, 73, 84, 93, 108, 124, 146], line: lineTight, lift: (a, s, p) => 0.006 + 0.0045 * top(p), reg: R.HAIR, rings: 4 });
  // 8: thin on top (the hair that is left, round the sides and back)
  g.part('hair8');
  {
    const degs = levels(52, 308, Math.max(9, Math.round(12 * d)), [71, 82, 92, 106, 120, 142, 218, 240, 254, 268, 278, 289]).map((a) => (a > 180 ? a - 360 : a));
    const up = (a: number): number => 0.166 - 0.03 * ss(80, 52, Math.abs(a));
    const at = (a: number, k: number, lift: number): V3 => {
      const dy = lerp(lineShort(a), up(a), k);
      const S = headPt(a * DEG, dy);
      return add(S, mul(unit(sub(S, HC)), lift));
    };
    g.tube(
      [
        { pts: degs.map((a) => at(a, 0, -0.004)), reg: R.HAIR, w: headW },
        { pts: degs.map((a) => at(a, 0.04, 0.007)), reg: R.HAIR, w: headW },
        { pts: degs.map((a) => at(a, 0.5, 0.0085)), reg: R.HAIR, w: headW },
        { pts: degs.map((a) => at(a, 0.9, 0.005)), reg: R.HAIR, w: headW },
        { pts: degs.map((a) => at(a, 1, -0.003)), reg: R.HAIR, w: headW },
      ],
      { open: true, out: [0, 0, -1] },
    );
  }

  // the length of long hair: a curtain from ear to ear round the back. The sides rest on the shoulders,
  // the back hangs to the shoulder blades. The top follows the head, the ends stay with the back.
  g.part('fall');
  {
    const degs = levels(58, 302, Math.max(9, 2 * Math.round(6 * d) + 1), [90, 120, 150, 180, 210, 240, 270]).map((a) => (a > 180 ? a - 360 : a));
    const yTop = HY + 0.045;
    // in front of the ear it stops at the jaw; round the back it reaches the shoulder blades, longest in the middle
    const bottom = (a: number): number => {
      const b = Math.abs(a);
      return lerp(yS + 0.078, yS - 0.085 - 0.03 * ss(125, 180, b), ss(74, 128, b));
    };
    const w: WF = (p) => {
      const k = ss(yS + 0.035, HY - 0.02, p[1]);
      return [B.head, k, B.sp2, 1 - k];
    };
    const at = (a: number, k: number, taper: number): V3 => {
      const y = lerp(yTop, bottom(a), k);
      // it comes out from under the hair on the head, no thicker than that, and fills out lower down
      const thick = (0.003 + 0.0098 * ss(yTop, HY - 0.006, y) + 0.004 * ss(HY - 0.01, HY - 0.11, y)) * taper;
      // straight down from the widest part of the head
      const S = headPt(a * DEG, Math.max(y - HY, HANG));
      const out = unit([S[0], 0, S[2] - (HZ + 0.012)]);
      const p: V3 = [S[0] + out[0] * thick, y, S[2] + out[2] * thick];
      // behind the ears it sweeps back to hang behind the shoulders
      const back = ss(84, 112, Math.abs(a));
      const zBack = -0.131 - 0.012 * ss(105, 160, Math.abs(a)) - thick * 0.5;
      p[2] = lerp(p[2], Math.min(p[2], zBack), back * ss(HY + 0.005, yS + 0.05, y));
      // beside the neck it falls in a little; on the back it spreads, and the ends gather
      p[0] *= 1 - 0.1 * ss(HY - 0.01, yS + 0.08, y) * (1 - back) + 0.2 * back * ss(HY, yS + 0.03, y) * ss(175, 120, Math.abs(a)) - 0.16 * ss(0.62, 1, k) * back;
      return p;
    };
    const ks = levels(0, 1, Math.max(4, Math.round(5 * d)));
    const rings: Ring[] = ks.map((k) => ({ pts: degs.map((a) => at(a, k, 1 - 0.45 * ss(0.8, 1, k))), reg: R.HAIR, w }));
    // the ends turn under
    rings.push({ pts: degs.map((a) => at(a, 1.025, 0.12)), reg: R.HAIR, w });
    g.tube(rings, { open: true, out: [0, 0, -1], double: R.HAIR });
  }

  // ponytail, on its own bone (it swings)
  g.part('tail');
  {
    const pts: V3[] = [[0, HY + 0.15, HZ - 0.07], [0, HY + 0.158, HZ - 0.098], [0, HY + 0.142, HZ - 0.13], [0, HY + 0.09, HZ - 0.148], [0, HY + 0.025, HZ - 0.142], [0, HY - 0.04, HZ - 0.128], [0, HY - 0.085, HZ - 0.12]];
    const radii: [number, number][] = [[0.02, 0.02], [0.019, 0.019], [0.026, 0.029], [0.029, 0.033], [0.026, 0.03], [0.018, 0.021], [0.007, 0.008]];
    const use = mid ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 4, 6];
    const rings = pathRings(use.map((i) => pts[i]), use.map((i) => radii[i]), [1, 0, 0], even(8 * d, 6));
    g.tube(
      rings.map((q, i) => ({ pts: q, reg: use[i] === 1 ? R.TIE : R.HAIR, w: use[i] <= 1 ? headW : rigid(B.tail) })),
      { capA: true, capB: [0, HY - 0.1, HZ - 0.118] },
    );
  }
  // bun
  g.part('bun');
  {
    const c: V3 = [0, HY + 0.108, HZ - 0.094];
    const nb = even(8 * d, 6);
    const rings: Ring[] = [];
    for (const k of [-0.82, -0.3, 0.3, 0.82]) {
      const q = Math.sqrt(1 - k * k);
      rings.push({ pts: ell(add(c, [0, 0.012 * k, -0.036 * k]), [0.043 * q, 0, 0], [0, 0.04 * q, 0.012 * q], nb), reg: R.HAIR, w: headW });
    }
    g.tube(rings, { capA: add(c, [0, -0.012, 0.036]), capB: add(c, [0, 0.012, -0.037]) });
  }

  // ---- cap with a peak, and the hair net of the mess staff
  g.part('cap');
  {
    const line = (a: number): number => 0.112 + 0.013 * Math.cos(a * DEG);
    shell({ keys: [45, 90, 135], line, lift: (a, s) => 0.0165 + 0.004 * Math.sin(Math.PI * s), reg: R.CAP, edge: 1, rings: 4, segs: 9 });
    const nb = Math.max(4, Math.round(6 * d));
    const inner: V3[] = [];
    const outerB: V3[] = [];
    for (let i = 0; i <= nb; i++) {
      const a = lerp(-62, 62, i / nb);
      const S = headPt(a * DEG, line(a) - 0.002);
      const p = add(S, mul(unit(sub(S, HC)), 0.012));
      inner.push(p);
      const reach = 0.078 * Math.pow(Math.cos(a * DEG * 1.25), 0.7);
      outerB.push([p[0] * 1.08, p[1] - 0.014 - reach * 0.12, p[2] + reach]);
    }
    g.tube(
      [
        { pts: inner, reg: R.CAP, w: headW },
        { pts: outerB, reg: R.CAP, w: headW },
      ],
      { open: true, out: [0, 1, 0], double: R.CAP2 },
    );
  }
  g.part('net');
  shell({ keys: [40, 75, 95, 130], line: sym([[0, 0.128], [40, 0.126], [75, 0.092], [95, 0.078], [130, 0.04], [180, 0.03]]), lift: (a, s) => 0.014 + 0.014 * Math.sin(Math.PI * ss(0, 1, s) * 0.7), reg: R.CAP, edge: 1, rings: 4, segs: 9 });

  // ---- beard and moustache (a stubble is only a tint of the jaw)
  g.part('beard');
  {
    const degs = levels(-104, 104, Math.max(9, 2 * Math.round(6 * d) + 1), [-88, -60, -34, -16, 0, 16, 34, 60, 88]);
    const ks = levels(0, 1, Math.max(3, Math.round(4 * d)));
    const at = (a: number, k: number, lift: number): V3 => {
      const top = jawLine(Math.abs(a))[0];
      const dy = lerp(top, -0.0425, k);
      const S = headPt(a * DEG, dy);
      const n = unit([S[0], (S[1] - (HY + 0.03)) * 0.9, S[2] - HZ - 0.02]);
      return add(S, mul(n, lift));
    };
    const rings: Ring[] = ks.map((k, i) => ({ pts: degs.map((a) => at(a, k, i === 0 ? -0.003 : 0.0065 + 0.004 * ss(60, 20, Math.abs(a)) * k)), reg: R.HAIR, w: headW }));
    rings.splice(1, 0, { pts: degs.map((a) => at(a, 0.03, 0.0055)), reg: R.HAIR, w: headW });
    rings.push({ pts: degs.map((a) => at(a, 1.12, -0.003)), reg: R.HAIR, w: headW });
    g.tube(rings, { open: true, out: [0, -0.3, 1] });
  }
  g.part('tache');
  {
    const nm = mid ? 6 : 4;
    const rings: Ring[] = [];
    for (let i = 0; i <= nm; i++) {
      const k = (i / nm) * 2 - 1;
      const x = 0.0265 * k;
      const dy = 0.0105 - 0.0058 * k * k;
      const th = 0.0088 * (1 - 0.55 * k * k);
      rings.push({ pts: [onFace(x, dy - th / 2, -0.0008), onFace(x, dy - th * 0.1, 0.0036), onFace(x, dy + th / 2, -0.0008)], reg: R.HAIR, w: headW });
    }
    g.tube(rings, { open: true, out: [0, 0, 1] });
  }

  // ---- glasses
  g.part('glasses');
  {
    const ng = fine ? 12 : mid ? 10 : 6;
    const hw = 0.0215;
    const hh = 0.0165;
    const zf = faceZ(EYE_X, EYE_Y) + 0.0125;
    const w = headW;
    for (const s of SIDES) {
      const cx = s * (EYE_X + 0.0015);
      const loop = (grow: number, z: number): V3[] => {
        const out: V3[] = [];
        for (let i = 0; i < ng; i++) {
          const t = ((i + 0.5) / ng) * Math.PI * 2;
          out.push([cx + (hw + grow) * spow(Math.cos(t), 0.62), HY + EYE_Y - 0.001 + (hh + grow) * spow(Math.sin(t), 0.62), z - 0.012 * (Math.abs(spow(Math.cos(t), 0.62)) ** 2) * 0.35]);
        }
        return out;
      };
      if (mid) {
        // a frame with a little depth: back edge, outer face, front, inner face
        g.tube(
          [
            { pts: loop(0.0028, zf - 0.004), reg: R.GLASS, w },
            { pts: loop(0.0028, zf), reg: R.GLASS, w },
            { pts: loop(0, zf), reg: R.GLASS, w },
            { pts: loop(0, zf - 0.004), reg: R.GLASS, w },
          ],
          { out: [0, 0, 1] },
        );
      } else {
        // from far away: only the face of the frame
        g.tube(
          [
            { pts: loop(0.0032, zf), reg: R.GLASS, w },
            { pts: loop(0, zf), reg: R.GLASS, w },
          ],
          { out: [0, 0, 1] },
        );
      }
      // the arm back to the ear
      const a: V3 = [s * (EYE_X + hw + 0.003), HY + EYE_Y + 0.004, zf - 0.008];
      const b: V3 = [s * (headProf(0.07)[0] + 0.004), HY + EYE_Y + 0.006, HZ + 0.004];
      g.tube(
        (mid ? [a, mix(a, b, 0.5), b] : [a, b]).map((p, i) => ({ pts: ell([p[0] + (mid && i === 1 ? s * 0.004 : 0), p[1], p[2]], [0, 0.0022, 0], [s * 0.0016, 0, 0.0005], mid ? 4 : 3), reg: R.GLASS, w })),
        { capB: true },
      );
    }
    // bridge
    const y = HY + EYE_Y + 0.004;
    g.tube(
      [-1, 0, 1].map((k) => ({ pts: ell([k * (EYE_X + 0.0015 - hw - 0.001), y + (k === 0 ? 0.0015 : 0), zf - 0.002 + (k === 0 ? 0.0015 : 0)], [0, 0.002, 0], [0, 0, 0.002], 4), reg: R.GLASS, w })),
      {},
    );
  }

  // =============================================================================================== things carried
  g.part('pack');
  {
    const w: WF = () => [B.sp2, 0.62, B.sp1, 0.38];
    const zb = -0.118;
    const prof = curve([
      // y, half width, depth
      [1.085, 0.085, 0.05],
      [1.105, 0.122, 0.12],
      [1.16, 0.137, 0.148],
      [1.3, 0.139, 0.15],
      [1.41, 0.13, 0.132],
      [1.465, 0.108, 0.092],
      [1.485, 0.07, 0.045],
    ]);
    const np = even(10 * d, 8);
    const ys = levels(1.085, 1.485, Math.max(mid ? 6 : 5, Math.round(7 * d)), mid ? [1.105, 1.16, 1.41, 1.465] : [1.105, 1.16, 1.41]);
    g.tube(
      ys.map((y) => {
        const [hw, dep] = prof(y);
        return { pts: slab(np, y, hw, zb + 0.012, zb - dep, 0.5), reg: R.PACK, w };
      }),
      { capA: true, capB: true },
    );
    // front pocket
    const ys2 = [1.125, 1.145, 1.3, 1.325];
    g.tube(
      ys2.map((y, i) => {
        const e = i === 0 || i === 3 ? 0.012 : 0.034;
        return { pts: slab(np, y, 0.1 - (i === 0 || i === 3 ? 0.012 : 0), zb - 0.12, zb - prof(y)[1] - e, 0.5), reg: R.PACK2, w };
      }),
      { capA: true, capB: true },
    );
    // padded straps over the shoulders
    for (const s of SIDES) {
      const rings: Ring[] = [];
      const angs = levels(-38, 172, Math.max(mid ? 7 : 5, Math.round(9 * d)), mid ? [20, 60, 90, 120] : [20, 90, 130]);
      for (const a of angs) {
        const dir: V3 = [0, Math.sin(a * DEG), Math.cos(a * DEG)];
        const x = s * lerp(0.108, 0.088, ss(-38, 90, a));
        const o: V3 = [0, yS - 0.07, -0.01];
        const hwS = 0.019;
        rings.push({
          pts: [onTorso([x - hwS, o[1], o[2]], dir, -0.003), onTorso([x - hwS * 0.6, o[1], o[2]], dir, 0.0125), onTorso([x + hwS * 0.6, o[1], o[2]], dir, 0.0125), onTorso([x + hwS, o[1], o[2]], dir, -0.003)],
          reg: R.STRAP,
          w: torsoW,
        });
      }
      g.tube(rings, { open: true, out: [0, 0.6, 0.5] });
      // the thin strap under the arm
      const pts: V3[] = [chest(s * 0.112, 1.275, 0.004), [s * 0.166, 1.2, 0.045], [s * 0.176, 1.15, -0.04], [s * 0.13, 1.13, -0.125]];
      g.tube(
        pts.map((p) => ({ pts: ell(p, [0, 0.011, 0], [s * 0.003, 0, 0.004], mid ? 4 : 3), reg: R.STRAP, w: torsoW })),
        {},
      );
    }
  }

  g.part('umb');
  {
    const w = rigid(B.umb);
    // the palm of the right hand in the pose that holds it
    const lu = Math.hypot(...sub(jE, jS));
    const lf = Math.hypot(...sub(jW, jE));
    const palm: V3 = add(add([-jS[0], jS[1], jS[2]], mul(UMB_UPPER, lu)), mul(UMB_FORE, lf + 0.05));
    const c: V3 = [palm[0], 2.215, palm[2]];
    const nu = mid ? 8 : 6;
    const ringAt = (r: number, dy: number, scallop: number): V3[] => {
      const out: V3[] = [];
      for (let i = 0; i < nu * 2; i++) {
        const t = (i / (nu * 2)) * Math.PI * 2;
        const rib = i % 2 === 0;
        out.push([c[0] + Math.cos(t) * r * (rib ? 1 : 1 - scallop * 0.13), c[1] + dy + (rib ? 0 : scallop * 0.03), c[2] + Math.sin(t) * r * (rib ? 1 : 1 - scallop * 0.13)]);
      }
      return out;
    };
    g.tube(
      [
        { pts: ringAt(0.57, -0.205, 1), reg: R.UMB, w },
        { pts: ringAt(0.4, -0.105, 0.4), reg: R.UMB, w },
        { pts: ringAt(0.2, -0.035, 0), reg: R.UMB, w },
      ],
      { capB: c, double: R.UMB_IN },
    );
    // the underside of the top (the cap above is single sided)
    g.tube([{ pts: ringAt(0.2, -0.036, 0), reg: R.UMB_IN, w }], { capA: add(c, [0, -0.004, 0]), out: [0, -1, 0] });
    const shaft = (y0: number, y1: number, r: number, reg: number): void => {
      g.tube(
        [y0, y1].map((y) => ({ pts: ell([c[0], y, c[2]], [r, 0, 0], [0, 0, r], 5), reg, w })),
        { capA: true, capB: true },
      );
    };
    shaft(palm[1] + 0.05, 2.245, 0.0085, R.SHAFT);
    shaft(palm[1] - 0.085, palm[1] + 0.065, 0.017, R.SHAFT);
  }

  // the head, and everything that rides on it, a little larger than life
  {
    const on = new Set([B.head, B.eyes, B.tail]);
    const px = 0;
    const py = HY + HEAD_PIVOT[1];
    const pz = HZ + HEAD_PIVOT[2];
    for (let i = 0; i < g.reg.length; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (on.has(g.bi[i * 4 + k])) w += g.bw[i * 4 + k];
      if (w <= 0) continue;
      const f = 1 + (HEAD_SCALE - 1) * w;
      g.p[i * 3] = px + (g.p[i * 3] - px) * f;
      g.p[i * 3 + 1] = py + (g.p[i * 3 + 1] - py) * f;
      g.p[i * 3 + 2] = pz + (g.p[i * 3 + 2] - pz) * f;
    }
  }
  return g.finish();
}

// ---------------------------------------------------------------------------------------------- who wears what

/** The garments (parts of the mesh) a look puts on. */
export function partsFor(l: Look, umbrella: boolean): string[] {
  const out = ['head', 'eyes', 'neck', 'hands', 'pelvis'];
  const top = l.top ?? 'tee';
  const long = top === 'jacket' || (l.sleeves ? l.sleeves === 'long' : l.arm !== l.skin);
  out.push(top === 'jacket' ? 'jacket' : top === 'kurta' ? 'kurta' : l.tuck ? 'tuck' : 'tee');
  if (long) out.push('sleeveL');
  else out.push('sleeveS', 'armUp', 'armLo');
  if (top === 'shirt' || top === 'polo' || top === 'kurta') out.push(top === 'kurta' && !l.collar ? 'placketS' : 'collar', top === 'shirt' ? 'placketL' : 'placketS');
  if (l.print !== undefined && l.print >= 0 && (top === 'tee' || top === undefined)) out.push('print');
  if (l.apron !== undefined && l.apron >= 0) out.push('apron');
  const shorts = l.bottom ? l.bottom === 'shorts' : l.shin === l.skin;
  const slides = l.feet ? l.feet === 'slides' : l.foot === l.skin;
  if (shorts) out.push('shorts', 'shin', 'ankle');
  else {
    out.push('pants');
    if (slides) out.push('ankle');
  }
  out.push(slides ? 'slides' : 'shoes');
  const capped = l.cap >= 0;
  const h = l.hairStyle;
  if (capped && l.capStyle === 'net') out.push('net');
  else if (capped) {
    out.push('cap');
    if (h >= 0) out.push(h === 2 || h === 6 || h === 3 ? 'hair6' : 'hair0');
    if (h === 2) out.push('fall');
    if (h === 6) out.push('tail');
  } else if (h === 0) out.push('hair0');
  else if (h === 1) out.push('hair1');
  else if (h === 2) out.push('hair2', 'fall');
  else if (h === 3) out.push('hair6', 'bun');
  else if (h === 4) out.push('hair4');
  else if (h === 5) out.push('hair5');
  else if (h === 6) out.push('hair6', 'tail');
  else if (h === 7) out.push('hair7', 'fall');
  else if (h === 8) out.push('hair8');
  else if (h > 8) out.push('hair0');
  if (l.beard === 'full') out.push('beard', 'tache');
  else if (l.beard === 'tache') out.push('tache');
  if (l.glasses !== undefined && l.glasses >= 0) out.push('glasses');
  if (l.pack >= 0) out.push('pack');
  if (umbrella) out.push('umb');
  return out;
}
