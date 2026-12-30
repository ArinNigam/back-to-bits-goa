// Draws the walkway network: one near mesh (structure), one detail mesh (benches, plants, lanterns, slats)
// and one far mesh (roofs and posts only) per group of ways, plus the physics boxes that belong to them.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { mulberry32, hashString, distanceToRing, pointInPolygon } from '../../world/campus';
import { Geo, Soup, paint, type Fx, type P3, type Paint } from './geo';
import { L } from './material';
import { GATE, PORTAL, overRoad, world, type Bay, type Cap, type Edge, type Network, type WNode } from './network';
import type { Signs } from './signs';

export interface Bench {
  x: number;
  y: number;
  z: number;
  /** direction a sitter faces (Player.heading convention) */
  heading: number;
  length: number;
  /** height of the seat above the floor */
  seat: number;
  floorY: number;
  /** which walkway it stands in */
  way: string;
}

export interface Lamp {
  x: number;
  y: number;
  z: number;
  kind: 'tube' | 'lantern' | 'uplight';
}

export interface Board {
  id: string;
  x: number;
  y: number;
  z: number;
  variant: 0 | 1;
}

export interface Chunk {
  id: string;
  near: Geo;
  detail: Geo;
  far: Geo;
  roof: Soup;
}

/** A brick pier (the Spine, the D side and its gateways): centre and half width of the foot. For tests and the crowd. */
export interface Pier {
  x: number;
  z: number;
  r: number;
}

export interface BuildResult {
  chunks: Map<string, Chunk>;
  benches: Bench[];
  lamps: Lamp[];
  boards: Board[];
  piers: Pier[];
}

// ------------------------------------------------------------------ colours (research/raw/visual_style.md and the photos)
const C = {
  tile: [0xb06a4e, 0xa25f47, 0xb8745a, 0x93584a],
  tileUnder: 0xc27048,
  tileSpine: 0xb96a52,
  tileGreen: 0x4d6b56,
  teal: 0x2f6b66,
  green: 0x24513c,
  post: 0xefe8da,
  plinth: 0xdccfb6,
  floorOld: 0x9a6350,
  floorGrey: 0x827f79,
  skirtOld: 0xcfc2a8,
  skirtGrey: 0x8d8578,
  brick: 0xc87f6b,
  brickEdge: 0xb0644e,
  terracotta: 0xa85c45,
  maroon: 0x7a4236,
  slat: 0x9a4c3b,
  cream: 0xd8c6a2,
  ochre: 0xc9ab78,
  brown: 0x7a5030,
  white: 0xf3f0ea,
  plank: 0xf6f3ee,
  stoneTop: 0x8a8881,
  black: 0x1c1c1e,
  glass: 0xfff4dc,
  tube: 0xf1f6ff,
  portal: 0xeadcc6,
  portalDark: 0xc9aa98,
  soil: 0x5b4030,
};
const LEAF = [0x3f6b2a, 0x4f7f33, 0x2f5a28, 0x628c3a, 0x39662f];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class Builder {
  readonly out: BuildResult = { chunks: new Map(), benches: [], lamps: [], boards: [], piers: [] };
  private g!: Geo; // near
  private d!: Geo; // detail
  private f!: Geo; // far
  private soup!: Soup;
  private e!: Edge;
  private rnd = mulberry32(11);
  private low: boolean;
  /** heroes' main doors, so the Spine leaves its sides open in front of them */
  private doors: { x: number; z: number }[];

  constructor(
    private game: Game,
    private net: Network,
    private signs: { ac: Signs; d: Signs; h: Signs },
  ) {
    this.low = game.quality.tier === 'low';
    this.doors = game.heroes.markers('entrance', true).map((m) => ({ x: m.position.x, z: m.position.z }));
  }

  private chunk(id: string): Chunk {
    let c = this.out.chunks.get(id);
    if (!c) {
      c = { id, near: new Geo(6000), detail: new Geo(6000), far: new Geo(800), roof: new Soup() };
      this.out.chunks.set(id, c);
    }
    return c;
  }

  /** Point all geometry writers at an edge: local t along it, v to its right. */
  private use(e: Edge, group = e.group): void {
    const c = this.chunk(group);
    this.g = c.near;
    this.d = c.detail;
    this.f = c.far;
    this.soup = c.roof;
    this.e = e;
    for (const q of [this.g, this.d, this.f]) q.frame(e.a.x, e.a.z, e.dx, e.dz);
    this.rnd = mulberry32(hashString(e.id));
  }

  /** One step of work per edge and per node, so the caller can spread it over frames. */
  *run(): Generator<string> {
    for (const e of this.net.edges) {
      this.use(e);
      this.floor(e);
      this.roof(e);
      if (e.style.family === 'old') this.oldFrames(e);
      else if (e.style.family === 'link') this.linkFrames(e);
      else if (e.style.family === 'spine') this.spineFrames(e);
      else if (e.style.family === 'dside') this.dsideFrames(e);
      else this.porchFrames(e);
      yield e.id;
    }
    for (const n of this.net.nodes) {
      this.node(n);
      yield 'node';
    }
  }

  // ------------------------------------------------------------------ helpers

  private ground(e: Edge, t: number, v: number): number {
    const [x, z] = world(e, t, v);
    return this.game.campus.heightAt(x, z);
  }

  private cap(e: Edge, end: 0 | 1, layer: 'floor' | 'roof' | 'post', v: number): number {
    const c: Cap = end ? e.capB : e.capA;
    const k = c[layer] === 0 || !c.joint ? c[layer] : 0;
    const t = k + (c.joint ? (v > 0 ? c.br : c.bl) * Math.abs(v) : 0);
    return end ? e.len - t : t;
  }

  /** Box collider given in the edge's frame; y0..y1 absolute. */
  private solid(e: Edge, t0: number, t1: number, y0: number, y1: number, v0: number, v1: number): void {
    const [x, z] = world(e, (t0 + t1) / 2, (v0 + v1) / 2);
    this.game.physics.addBox(x, (y0 + y1) / 2, z, Math.abs(t1 - t0) / 2, Math.abs(y1 - y0) / 2, Math.abs(v1 - v0) / 2, Math.atan2(-e.dz, e.dx));
  }

  /** Walkable slab whose top runs straight from (t0, y0) to (t1, y1). */
  private slab(e: Edge, t0: number, y0: number, t1: number, y1: number, v0: number, v1: number): void {
    const len = Math.hypot(t1 - t0, y1 - y0);
    if (len < 0.02) return;
    const a = Math.atan2(y1 - y0, t1 - t0);
    const h = 0.3;
    const tm = (t0 + t1) / 2 + Math.sin(a) * h;
    const ym = (y0 + y1) / 2 - Math.cos(a) * h;
    const [x, z] = world(e, tm, (v0 + v1) / 2);
    // A cross fall of 0.15 % (5 mm at the edge at most). On a perfectly level floor the character controller
    // drops two or three steps in a hundred to zero movement; the slightest tilt avoids it.
    _q.setFromAxisAngle(Y, Math.atan2(-e.dz, e.dx)).multiply(_q2.setFromAxisAngle(Z, a)).multiply(_q2.setFromAxisAngle(X, 0.0015));
    this.game.physics.addBoxQuat({ x, y: ym, z }, { x: len / 2, y: h, z: (v1 - v0) / 2 }, _q);
  }

  /**
   * One side of a symmetric surface: corners at (t0, v0) (t1, v0) (t1, v1) (t0, v1) with |v| growing.
   * Winds itself so that it faces up or down.
   */
  private sheet(g: Geo, up: boolean, a: P3, b: P3, c: P3, d: P3, m: Paint, uvs?: [number, number][], fx?: [Fx, Fx, Fx, Fx]): void {
    const right = c[2] + d[2] >= a[2] + b[2];
    if (right === up) g.quad(d, c, b, a, m, uvs ? [uvs[3], uvs[2], uvs[1], uvs[0]] : null, fx ? [fx[3], fx[2], fx[1], fx[0]] : undefined);
    else g.quad(a, b, c, d, m, uvs ?? null, fx);
  }

  private isOpen(e: Edge, t: number, side: number): boolean {
    return e.open.some((o) => (o.side === 0 || o.side === side) && t > o.t0 && t < o.t1);
  }

  /** Floor height along an edge. */
  private floorY(e: Edge, t: number): number {
    if (e.capA.joint && t <= e.capA.level) return e.a.level.y;
    if (e.capB.joint && t >= e.len - e.capB.level) return e.b.level.y;
    for (const b of e.bays) {
      if (t > b.t1 && b !== e.bays[e.bays.length - 1]) continue;
      const p = profile(b);
      for (let i = 0; i < p.length - 1; i++) {
        if (t <= p[i + 1][0] || i === p.length - 2) {
          const u = clamp01((t - p[i][0]) / Math.max(1e-4, p[i + 1][0] - p[i][0]));
          return p[i][1] + (p[i + 1][1] - p[i][1]) * u;
        }
      }
    }
    return e.a.level.y;
  }

  /** Underside of the roof at the ridge, for roof level g. */
  private ridge(e: Edge, g: number): number {
    const s = e.style;
    return g + s.plate + (s.family === 'old' ? 0.25 : 0.3) + s.pitch * s.post;
  }

  private under(e: Edge, g: number, v: number): number {
    return this.ridge(e, g) - e.style.pitch * Math.abs(v);
  }

  /** Roof level at t. */
  private roofG(e: Edge, t: number): number {
    if (e.capA.joint && t <= e.capA.level) return e.a.level.g;
    if (e.capB.joint && t >= e.len - e.capB.level) return e.b.level.g;
    let best = e.bays[0];
    for (const b of e.bays) if (t >= b.t0 - 1e-3) best = b;
    const u = clamp01((t - best.t0) / Math.max(1e-4, best.t1 - best.t0));
    return best.g0 + (best.g1 - best.g0) * u;
  }

  /** The higher of the two roofs that meet at a frame (posts carry the upper one). */
  private roofTop(e: Edge, t: number): number {
    return Math.max(this.roofG(e, t - 0.02), this.roofG(e, t + 0.02));
  }

  // ------------------------------------------------------------------ floor

  private floor(e: Edge): void {
    const s = e.style;
    const w = s.floor;
    const old = s.family === 'old';
    const grey = old ? (s.green && e.group === 'd_link' ? C.floorGrey : C.floorOld) : s.family === 'dside' ? C.floorOld : C.floorGrey;
    const base = paint(L.stone, grey);
    const motif = paint(L.motif, 0xf4ece4);
    const skirt = paint(old ? L.plain : L.rough, old ? C.skirtOld : C.skirtGrey);
    const vb = old ? [0, 0.8, w] : s.family === 'porch' ? [0, 1.2, 2.4, 4.2, w] : s.family === 'spine' ? [0, 0.9, 2.2, w] : [0, 1, w];
    // light that falls on the floor at night: a bright line under the ridge, fading to the sides
    const k = old ? 0.34 : s.family === 'link' ? 0.42 : 0.55;
    const fx = (v: number): Fx => [old ? 0 : 0.07, k * Math.exp(-((v / (old ? 1.6 : 1.5)) ** 2)), 0.03];

    const piece = (tA: (v: number) => number, tB: (v: number) => number, y0: number, y1: number, pick?: (i: number) => Paint): void => {
      for (const side of [-1, 1]) {
        for (let i = 0; i < vb.length - 1; i++) {
          const a = vb[i] * side;
          const b = vb[i + 1] * side;
          this.sheet(this.g, true, [tA(a || side * 1e-6), y0, a], [tB(a || side * 1e-6), y1, a], [tB(b), y1, b], [tA(b), y0, b], pick ? pick(i) : base, undefined, [fx(a), fx(a), fx(b), fx(b)]);
        }
        // side of the slab, down into the ground
        const v = w * side;
        const ta = tA(v);
        const tb = tB(v);
        if (tb - ta < 0.01) continue;
        const lo = Math.min(this.ground(e, ta, v), this.ground(e, (ta + tb) / 2, v), this.ground(e, tb, v)) - 0.4;
        if (side > 0) this.g.quad([ta, lo, v], [tb, lo, v], [tb, y1, v], [ta, y0, v], skirt);
        else this.g.quad([tb, lo, v], [ta, lo, v], [ta, y0, v], [tb, y1, v], skirt);
        this.sheet(this.f, true, [tA(0), y0, 0], [tB(0), y1, 0], [tb, y1, v], [ta, y0, v], base);
      }
    };

    const start = e.capA.joint;
    const end = e.capB.joint;
    if (start) {
      piece((v) => this.cap(e, 0, 'floor', v), () => e.capA.level, e.a.level.y, e.a.level.y);
      this.slab(e, Math.min(0, this.cap(e, 0, 'floor', w), this.cap(e, 0, 'floor', -w)), e.a.level.y, e.capA.level, e.a.level.y, -w, w);
    }
    if (end) {
      piece(() => e.len - e.capB.level, (v) => this.cap(e, 1, 'floor', v), e.b.level.y, e.b.level.y);
      this.slab(e, e.len - e.capB.level, e.b.level.y, Math.max(e.len, this.cap(e, 1, 'floor', w), this.cap(e, 1, 'floor', -w)), e.b.level.y, -w, w);
    }
    const roadBays: Bay[] = [];
    e.bays.forEach((b, bi) => {
      if (overRoad(e, b.t0, b.t1)) {
        // a road passes under the roof here: people cross on the road itself, the floor stops at both edges
        roadBays.push(b);
        return;
      }
      const p = profile(b);
      for (let i = 0; i < p.length - 1; i++) {
        const [t0, y0] = p[i];
        const [t1, y1] = p[i + 1];
        this.slab(e, t0, y0, t1, y1, -w, w);
        const slope = Math.abs(y1 - y0) / (t1 - t0);
        if (slope > 0.12) {
          // a flight of steps; the collider is the ramp through the middle of the treads
          const n = Math.max(2, Math.ceil(Math.abs(y1 - y0) / 0.165));
          let last = y0;
          for (let q = 0; q < n; q++) {
            const a = t0 + ((t1 - t0) * q) / n;
            const c = t0 + ((t1 - t0) * (q + 1)) / n;
            const y = y0 + ((y1 - y0) * (q + 0.5)) / n;
            piece(() => a, () => c, y, y);
            this.riser(a, last, y, w, base);
            last = y;
          }
          this.riser(t1, last, y1, w, base);
        } else if (s.family === 'porch') {
          const m = 0.62;
          const tm = (t0 + t1) / 2;
          const lerp = (t: number) => y0 + ((y1 - y0) * (t - t0)) / (t1 - t0);
          const cut = [t0, bi === 0 ? t0 + m : t0, tm - 1.8, tm + 1.8, bi === e.bays.length - 1 ? t1 - m : t1, t1];
          for (let q = 0; q < cut.length - 1; q++) {
            if (cut[q + 1] - cut[q] < 0.01) continue;
            const strip = (q === 0 && bi === 0) || (q === 4 && bi === e.bays.length - 1);
            piece(() => cut[q], () => cut[q + 1], lerp(cut[q]), lerp(cut[q + 1]), (vi) => (strip || (q === 2 && vi === 0 && bi % 2 === 1) ? motif : base));
          }
        } else if (s.family === 'spine' && t1 - t0 > 4) {
          // every third bay has a patterned carpet, and thin strips cross the floor between them
          const tm = (t0 + t1) / 2;
          const lerp = (t: number) => y0 + ((y1 - y0) * (t - t0)) / (t1 - t0);
          const carpet = bi % 3 === 1;
          const cut = carpet ? [t0, tm - 1.5, tm + 1.5, t1] : bi % 3 === 0 ? [t0, t0 + 0.6, t1] : [t0, t1];
          for (let q = 0; q < cut.length - 1; q++) {
            piece(() => cut[q], () => cut[q + 1], lerp(cut[q]), lerp(cut[q + 1]), (vi) => ((carpet && q === 1 && vi === 0) || (cut.length === 3 && q === 0) ? motif : base));
          }
        } else piece(() => t0, () => t1, y0, y1);
      }
    });
    // open ends: a closing face, and a little ramp down to the ground
    if (!start && e.a.kind !== 'change') {
      const t = e.bays[0].t0;
      const y = e.bays[0].f0;
      this.riser(t, this.endGround(e, t, w), y, w, skirt);
      if (e.a.kind === 'end' || e.a.kind === 'gate') this.apron(...world(e, t, 0), -e.dx, -e.dz, w * 2 - 0.5, y, base);
    }
    if (!end && e.b.kind !== 'change') {
      const last = e.bays[e.bays.length - 1];
      this.riser(last.t1, last.f1, this.endGround(e, last.t1, w), w, skirt);
      if (e.b.kind === 'end' || e.b.kind === 'gate') this.apron(...world(e, last.t1, 0), e.dx, e.dz, w * 2 - 0.5, last.f1, base);
    }
    // both edges of a road that passes under the roof: a closing face and a little ramp down to the road
    for (const b of roadBays) {
      this.riser(b.t0, b.f0, this.endGround(e, b.t0, w), w, skirt);
      this.apron(...world(e, b.t0, 0), e.dx, e.dz, w * 2 - 0.5, b.f0, base);
      this.riser(b.t1, this.endGround(e, b.t1, w), b.f1, w, skirt);
      this.apron(...world(e, b.t1, 0), -e.dx, -e.dz, w * 2 - 0.5, b.f1, base);
    }
    // the slab may be wider on one side of a change of type: close the step in the plan
    for (const [n, t, dir] of [[e.a, 0, -1], [e.b, e.len, 1]] as [WNode, number, number][]) {
      if (n.kind !== 'change') continue;
      const other = n.arms.find((a) => a.edge !== e)!.edge.style;
      if (other.floor >= w) continue;
      const lo = this.endGround(e, t, w);
      if (dir < 0) this.riser(t, lo, n.level.y, w, skirt);
      else this.riser(t, n.level.y, lo, w, skirt);
    }
    // side paths
    for (const o of e.open) {
      const t = (o.t0 + o.t1) / 2;
      if (overRoad(e, o.t0, o.t1)) continue;
      for (const side of o.side === 0 ? [-1, 1] : [o.side]) this.sideApron(e, t, side, Math.min(o.t1 - o.t0 - 0.4, 4), base);
    }
  }

  private endGround(e: Edge, t: number, w: number): number {
    let lo = Infinity;
    for (let i = -4; i <= 4; i++) lo = Math.min(lo, this.ground(e, t, (i / 4) * w));
    return lo - 0.4;
  }

  /** Vertical face across the walkway at t, between the level before it (y0) and after it (y1). */
  private riser(t: number, y0: number, y1: number, w: number, m: Paint): void {
    if (Math.abs(y1 - y0) < 0.004) return;
    if (y1 > y0) this.g.quad([t, y0, -w], [t, y0, w], [t, y1, w], [t, y1, -w], m);
    else this.g.quad([t, y1, w], [t, y1, -w], [t, y0, -w], [t, y0, w], m);
  }

  private sideApron(e: Edge, t: number, side: number, width: number, m: Paint): void {
    const [x, z] = world(e, t, side * e.style.floor);
    this.apron(x, z, -e.dz * side, e.dx * side, width, this.floorY(e, t), m);
  }

  /** Ramp from the slab edge at (x, z) outwards to the ground, as long as it needs to be; none if the ground is level with the slab or too far down. */
  private apron(x: number, z: number, ux: number, uz: number, width: number, y: number, m: Paint): void {
    const H = (r: number, v: number) => this.game.campus.heightAt(x + ux * r - uz * v, z + uz * r + ux * v);
    const w = width / 2;
    const low = (r: number) => Math.min(H(r, -w), H(r, 0), H(r, w));
    if (y - low(0.4) < 0.1) return;
    let r = 0.4;
    while (r < 4 && (y - low(r)) / r > 0.3) r += 0.1;
    const end = low(r) - 0.03;
    if ((y - end) / r > 0.75) return;
    const g = this.g;
    const steps = (y - end) / r > 0.32 ? Math.max(2, Math.ceil((y - end) / 0.16)) : 1;
    g.frame(x, z, ux, uz);
    for (let i = 0; i < steps; i++) {
      const a = (r * i) / steps;
      const b = (r * (i + 1)) / steps;
      const ya = steps === 1 ? y : y + ((end - y) * (i + 0.5)) / steps;
      const yb = steps === 1 ? end : ya;
      const lo = end - 0.4;
      g.quad([a, ya, w], [b, yb, w], [b, yb, -w], [a, ya, -w], m);
      g.quad([a, lo, w], [b, lo, w], [b, yb, w], [a, ya, w], m);
      g.quad([b, lo, -w], [a, lo, -w], [a, ya, -w], [b, yb, -w], m);
      if (steps > 1) g.quad([b, lo, w], [b, lo, -w], [b, yb, -w], [b, yb, w], m);
    }
    g.frame(this.e.a.x, this.e.a.z, this.e.dx, this.e.dz);
    const fake = { a: { x, z }, dx: ux, dz: uz } as unknown as Edge;
    this.slab(fake, 0, y, r, end, -w, w);
  }

  // ------------------------------------------------------------------ roof

  private roofPieces(e: Edge): { a: number | null; b: number | null; g0: number; g1: number }[] {
    // null = the skewed (or overhanging) boundary at that end of the edge
    const out: { a: number | null; b: number | null; g0: number; g1: number }[] = [];
    if (e.capA.joint) out.push({ a: null, b: e.capA.level, g0: e.a.level.g, g1: e.a.level.g });
    e.bays.forEach((b, i) => {
      out.push({ a: i === 0 && !e.capA.joint ? null : b.t0, b: i === e.bays.length - 1 && !e.capB.joint ? null : b.t1, g0: b.g0, g1: b.g1 });
    });
    if (e.capB.joint) out.push({ a: e.len - e.capB.level, b: null, g0: e.b.level.g, g1: e.b.level.g });
    if (e.over) {
      // the stretch over the road is level
      const last = out[out.length - 1];
      last.b = e.bays[e.bays.length - 1].t1;
      out.push({ a: last.b, b: null, g0: last.g1, g1: last.g1 });
    }
    // level neighbours become one piece
    for (let i = 0; i < out.length - 1; ) {
      const p = out[i];
      const q = out[i + 1];
      if (Math.abs(p.g0 - p.g1) < 1e-4 && Math.abs(q.g0 - q.g1) < 1e-4 && Math.abs(p.g1 - q.g0) < 1e-4) {
        p.b = q.b;
        p.g1 = q.g1;
        out.splice(i + 1, 1);
      } else i++;
    }
    return out;
  }

  private roof(e: Edge): void {
    const s = e.style;
    const old = s.family === 'old';
    const greenRoof = old && e.group === 'd_link';
    const thick = old ? 0.07 : 0.14;
    const slopeLen = Math.hypot(1, s.pitch);
    const pieces = this.roofPieces(e);
    const edgePaint = paint(L.plain, old ? (greenRoof ? C.green : 0x8d5440) : 0x9c4a37);
    pieces.forEach((p, i) => {
      const prev = pieces[i - 1];
      const next = pieces[i + 1];
      const jumpA = prev ? p.g0 - prev.g1 : 0;
      const jumpB = next ? p.g1 - next.g0 : 0;
      // where the level changes the upper roof laps over the lower one
      const lapA = Math.abs(jumpA) < 0.01 ? 0 : jumpA > 0 ? 0.32 : 0.12;
      const lapB = Math.abs(jumpB) < 0.01 ? 0 : jumpB > 0 ? 0.32 : 0.12;
      const tA = (v: number) => (p.a === null ? this.cap(e, 0, 'roof', v) : p.a - lapA);
      const tB = (v: number) => (p.b === null ? this.cap(e, 1, 'roof', v) : p.b + lapB);
      const ra = p.a ?? (e.capA.joint ? 0 : e.bays[0].t0);
      const rb = p.b ?? (e.capB.joint ? e.len : e.bays[e.bays.length - 1].t1);
      const G = (t: number) => (Math.abs(p.g1 - p.g0) < 1e-5 ? p.g0 : p.g0 + ((p.g1 - p.g0) * (t - ra)) / Math.max(0.01, rb - ra));
      const tint = greenRoof ? C.tileGreen : old ? C.tile[Math.floor(this.rnd() * C.tile.length)] : C.tileSpine;
      const top = paint(L.tile, tint);
      const undM = old ? paint(L.tile, greenRoof ? 0x8a6a4c : C.tileUnder, [0, 0.16, 0.05]) : paint(L.plank, C.plank);
      const ext = s.eave;
      for (const side of [-1, 1]) {
        const z0 = side * 1e-6;
        const v = ext * side;
        const a0 = tA(z0);
        const b0 = tB(z0);
        const a1 = tA(v);
        const b1 = tB(v);
        const y = (t: number, q: number, up: number) => this.under(e, G(t), q) + up;
        const uv = (h: number): [number, number][] => [[a0, 0], [b0, 0], [b1, ext * slopeLen + h], [a1, ext * slopeLen + h]];
        const T: P3[] = [[a0, y(a0, 0, thick), 0], [b0, y(b0, 0, thick), 0], [b1, y(b1, v, thick), v], [a1, y(a1, v, thick), v]];
        this.sheet(this.g, true, T[0], T[1], T[2], T[3], top, uv(0));
        this.sheet(this.f, true, T[0], T[1], T[2], T[3], top, uv(0));
        const U: P3[] = [[a0, y(a0, 0, 0), 0], [b0, y(b0, 0, 0), 0], [b1, y(b1, v, 0), v], [a1, y(a1, v, 0), v]];
        const hi: Fx = old ? [0, 0.3, 0.06] : [0.05, 0.62, 0.2];
        const lo: Fx = old ? [0, 0.05, 0.04] : [0.1, 0.05, 0.13];
        this.sheet(this.g, false, U[0], U[1], U[2], U[3], undM, uv(0), [hi, hi, lo, lo]);
        // from far away you still see under the eaves
        // eave board
        const drop = old ? 0.02 : 0.1;
        const q: P3[] = [[a1, U[3][1] - drop, v], [b1, U[2][1] - drop, v], [b1, T[2][1], v], [a1, T[3][1], v]];
        if (side > 0) this.g.quad(q[0], q[1], q[2], q[3], edgePaint);
        else this.g.quad(q[1], q[0], q[3], q[2], edgePaint);
        if (!old) {
          if (side > 0) this.g.quad(q[1], q[0], [a1, q[0][1], v - 0.02], [b1, q[1][1], v - 0.02], edgePaint);
          else this.g.quad(q[0], q[1], [b1, q[1][1], v + 0.02], [a1, q[0][1], v + 0.02], edgePaint);
        }
        // barge boards on free gable ends
        const free = (end: 0 | 1) => (end ? (p.b === null ? !e.capB.joint : lapB > 0) : p.a === null ? !e.capA.joint : lapA > 0);
        const deep = old ? 0.12 : 0.26;
        for (const end of [0, 1] as (0 | 1)[]) {
          if (!free(end)) continue;
          const t = end ? b0 : a0;
          const yr = y(t, 0, thick);
          const ye = y(t, v, thick);
          const o = end ? 0.03 : -0.03;
          const A: P3 = [t + o, yr - deep, 0];
          const B: P3 = [t + o, ye - deep, v];
          const Cc: P3 = [t + o, ye + 0.01, v];
          const D: P3 = [t + o, yr + 0.01, 0];
          const m = paint(L.plain, old ? (s.green ? C.green : 0x8d5440) : 0x9c4a37);
          // both faces: it is seen from outside and from below
          this.g.quad(A, B, Cc, D, m);
          this.g.quad(B, A, D, Cc, m);
        }
        // ridge tiles
        const r = 0.16;
        const R: P3[] = [[a0, y(a0, 0, thick) + 0.07, 0], [b0, y(b0, 0, thick) + 0.07, 0], [tB(r * side), y(b0, r, thick) + 0.015, r * side], [tA(r * side), y(a0, r, thick) + 0.015, r * side]];
        this.sheet(this.g, true, R[0], R[1], R[2], R[3], paint(L.plain, greenRoof ? 0x3e5a48 : old ? 0x96604c : 0xa65a44));
        // physics: the underside is what heads and the camera meet
        const wpt = (q3: P3) => {
          const [x, z] = world(e, q3[0], q3[2]);
          return [x, q3[1], z];
        };
        this.soup.quad(wpt(U[0]), wpt(U[1]), wpt(U[2]), wpt(U[3]));
        // An unseen flat ceiling just under the cross beams: the camera glides below them instead of
        // flying through one every three metres. It is higher than anyone can jump.
        const cv = (s.family === 'porch' ? s.floor : s.post + 0.25) * side;
        // Over the Spine it hangs a good metre lower: the planting removes every tree that has something solid
        // up to 5 m over its foot, and one stood in the middle of the paving because this was at 5.15 m.
        const c = s.plate + (old ? 0.14 : s.family === 'dside' ? 0.2 : s.family === 'spine' ? -1.3 : -0.15);
        this.soup.quad(wpt([a0, G(a0) + c, 0]), wpt([b0, G(b0) + c, 0]), wpt([tB(cv), G(tB(cv)) + c, cv]), wpt([tA(cv), G(tA(cv)) + c, cv]));
      }
    });
  }

  // ------------------------------------------------------------------ old type: white posts, teal timber, open tiles

  private oldFrames(e: Edge): void {
    const s = e.style;
    const { g, d } = this;
    const wood = paint(L.plain, s.green ? C.green : C.teal, [0, 0.16, 0.05]);
    const linkSmall = e.group === 'd_link';

    // wall plates over the posts and tile battens, one run per roof piece
    for (const p of this.roofPieces(e)) {
      for (const side of [-1, 1]) {
        const run = (v: number, w: number, h: number, up: number, out: Geo, inset = 0) => {
          const a = (p.a ?? this.cap(e, 0, 'roof', v)) + (p.a === null && !e.capA.joint ? inset : 0);
          const b = (p.b ?? this.cap(e, 1, 'roof', v)) - (p.b === null && !e.capB.joint ? inset : 0);
          out.beam([a, this.under(e, p.g0, v) + up, v], [b, this.under(e, p.g1, v) + up, v], w, h, wood, true);
        };
        run(s.post * side, 0.11, 0.16, -0.1, g);
        for (const v of [0.12, 0.62, 1.12, 2.0, s.eave - 0.05]) run(v * side, 0.05, 0.035, -0.001, d);
        // rafters
        const a = p.a ?? this.cap(e, 0, 'roof', 0);
        const b = p.b ?? this.cap(e, 1, 'roof', 0);
        const n = Math.max(1, Math.round((b - a) / 0.78));
        for (let i = 0; i <= n; i++) {
          const t = a + 0.05 + ((b - a - 0.1) * i) / n;
          const v0 = 0.02 * side;
          let v1 = (s.eave - 0.02) * side;
          // near a mitre the rafter stops at the valley
          const lim = (v: number) => t >= (p.a === null ? this.cap(e, 0, 'roof', v) : -1e9) && t <= (p.b === null ? this.cap(e, 1, 'roof', v) : 1e9);
          while (Math.abs(v1) > 0.3 && !lim(v1)) v1 -= 0.15 * side;
          if (Math.abs(v1) <= 0.3) continue;
          const u = clamp01((t - a) / Math.max(0.01, b - a));
          const gg = p.g0 + (p.g1 - p.g0) * u;
          d.beam([t, this.under(e, gg, v0) - 0.03, v0], [t, this.under(e, gg, v1) - 0.03, v1], 0.065, 0.1, wood);
        }
      }
    }

    e.posts.forEach((t, i) => {
      const lamp = i % 3 === 1 || e.posts.length < 3;
      this.oldPostPair(e, t, wood);
      const gg = this.roofTop(e, t);
      const y = gg + s.plate + 0.36;
      // tie beam, king post
      // principal rafters with a collar between them, high enough for the camera to pass below
      for (const side of [-1, 1]) g.beam([t, this.under(e, gg, 0) - 0.02, 0], [t, this.under(e, gg, s.eave - 0.06) - 0.02, (s.eave - 0.06) * side], 0.09, 0.15, wood, true);
      g.beam([t, y, 0.26 - s.post], [t, y, s.post - 0.26], 0.09, 0.14, wood);
      d.box(t - 0.04, t + 0.04, y, this.under(e, gg, 0) - 0.02, -0.04, 0.04, wood, 'bt');
      for (const side of [-1, 1]) d.beam([t, y - 0.02, 0.05 * side], [t, this.under(e, gg, 0.75) - 0.05, 0.75 * side], 0.06, 0.07, wood);
      if (lamp) {
        // a plain white tube under the tie beam
        d.box(t + 0.05, t + 0.12, y - 0.12, y - 0.04, -0.62, 0.62, paint(L.plain, 0xe8e8e4), 'b');
        d.box(t + 0.06, t + 0.11, y - 0.17, y - 0.12, -0.58, 0.58, paint(L.lamp, C.tube), '');
        const [x, z] = world(e, t, 0);
        this.out.lamps.push({ x, y: y - 0.3, z, kind: 'tube' });
      }
    });

    // low seat walls between the plinths, now on one side and now on the other
    if (linkSmall) {
      this.hedges(e, 0.35);
      return;
    }
    for (let i = 0; i < e.posts.length - 1; i++) {
      const k = (i + Math.floor(this.rnd() * 2)) % 4;
      if (k > 1) continue;
      const side = k === 0 ? 1 : -1;
      const t0 = e.posts[i] + 0.24;
      const t1 = e.posts[i + 1] - 0.24;
      if (t1 - t0 < 1.2 || t1 - t0 > 3.6) continue;
      if (this.isOpen(e, t0, side) || this.isOpen(e, t1, side) || this.isOpen(e, (t0 + t1) / 2, side)) continue;
      const f0 = this.floorY(e, t0);
      const f1 = this.floorY(e, t1);
      if (Math.abs(f0 - f1) > 0.06) continue;
      this.seatWall(e, t0, t1, side, Math.max(f0, f1));
    }
    this.boardOn(e);
  }

  private oldPostPair(e: Edge, t: number, wood: Paint): void {
    for (const side of [-1, 1]) {
      const a = this.isOpen(e, t, side) ? this.nudge(e, t, side) : t;
      if (a === null) continue;
      this.oldPost(e, a, e.style.post * side, this.floorY(e, a), this.roofTop(e, a) + e.style.plate, wood);
    }
  }

  /** Move a post out of a side opening, to its nearer edge. */
  private nudge(e: Edge, t: number, side: number): number | null {
    const o = e.open.find((q) => (q.side === 0 || q.side === side) && t > q.t0 && t < q.t1);
    if (!o) return t;
    const n = t - o.t0 < o.t1 - t ? o.t0 - 0.05 : o.t1 + 0.05;
    return n > e.capA.level && n < e.len - e.capB.level ? n : null;
  }

  private oldPost(e: Edge, t: number, v: number, y0: number, y1: number, _wood: Paint): void {
    const p = 0.2;
    const w = 0.095;
    const lo = Math.min(y0, this.ground(e, t, v)) - 0.35;
    const white = paint(L.plain, C.post, [0, 0.14, 0.03]);
    this.g.box(t - p, t + p, lo, y0 + 0.44, v - p, v + p, paint(L.plain, C.plinth, [0, 0.06, 0]), 'bt');
    this.g.box(t - p - 0.03, t + p + 0.03, y0 + 0.44, y0 + 0.5, v - p - 0.03, v + p + 0.03, paint(L.plain, C.post, [0, 0.06, 0]), '');
    this.g.box(t - w, t + w, y0 + 0.5, y1, v - w, v + w, white, 'bt');
    this.f.box(t - w, t + w, lo, y1, v - w, v + w, white, 'bt');
    this.solid(e, t - p, t + p, lo, y1, v - p, v + p);
  }

  private seatWall(e: Edge, t0: number, t1: number, side: number, f: number): void {
    const v = e.style.post * side;
    const h = 0.42;
    this.d.box(t0, t1, f - 0.12, f + h, v - 0.16, v + 0.16, paint(L.plain, C.plinth), 'bt');
    this.d.box(t0, t1, f + h, f + h + 0.06, v - 0.2, v + 0.2, paint(L.rough, 0xb3aa9b), '');
    this.solid(e, t0, t1, f - 0.1, f + h + 0.06, v - 0.2, v + 0.2);
    this.addBench(e, (t0 + t1) / 2, v - 0.04 * side, side, t1 - t0, h + 0.06, f);
  }

  private addBench(e: Edge, t: number, v: number, side: number, length: number, seat: number, f: number): void {
    const [x, z] = world(e, t, v);
    // face the middle of the walkway: direction -side * n, n = (-dz, dx)
    const fx = e.dz * side;
    const fz = -e.dx * side;
    this.out.benches.push({ x, y: f + seat, z, heading: Math.atan2(fx, fz), length, seat, floorY: f, way: e.way });
  }

  /** One notice board per long run, standing between two posts and facing the walkers. */
  private boardOn(e: Edge): void {
    if (e.len < 45 || e.posts.length < 8) return;
    const i = Math.floor(e.posts.length * 0.62);
    const t = (e.posts[i] + e.posts[i + 1]) / 2;
    const side = 1;
    const v = (e.style.post + 0.02) * side;
    if (this.isOpen(e, t, side)) return;
    const f = this.floorY(e, t);
    // skip if this bay already has a seat wall
    if (this.out.benches.some((b) => Math.hypot(b.x - world(e, t, v)[0], b.z - world(e, t, v)[1]) < 2)) return;
    const y = f + 1.45;
    for (const q of [-0.62, 0.62]) this.d.box(t + q - 0.03, t + q + 0.03, f - 0.1, y + 0.6, v - 0.03, v + 0.03, paint(L.plain, 0x5a3a24), 'b');
    this.d.box(t - 0.78, t + 0.78, y - 0.53, y + 0.53, v - 0.02, v + 0.04, paint(L.plain, 0x5a3a24), '');
    const variant = (this.out.boards.length % 2) as 0 | 1;
    const face = v - 0.032 * side;
    const [x, z] = world(e, t, face);
    this.signs.ac.add(variant ? 'boardB' : 'board', x, y, z, e.dz * side, -e.dx * side);
    this.solid(e, t - 0.78, t + 0.78, f, y + 0.55, v - 0.04, v + 0.05);
    this.out.boards.push({ id: `${e.id}:${i}`, x, y: f + 1, z, variant });
  }

  // ------------------------------------------------------------------ link type: brown pillars, white boarded ceiling

  private gableFrame(e: Edge, t: number, wood: Paint, w: number, h: number, inner = 0.02): void {
    const gg = this.roofTop(e, t);
    for (const side of [-1, 1]) {
      const v1 = (e.style.eave - 0.12) * side;
      this.g.beam([t, this.under(e, gg, inner) - 0.005, inner * side], [t, this.under(e, gg, v1) - 0.005, v1], w, h, wood);
    }
  }

  private linkPillar(e: Edge, t: number, v: number, based: boolean, side: number): void {
    const { g, f } = this;
    const y0 = this.floorY(e, t);
    const top = this.under(e, this.roofTop(e, t), v) - 0.05;
    const w = based ? 0.17 : 0.19;
    const split = y0 + 2.15;
    const warm: Fx = [0.85, 0.05, 0.02];
    const dim: Fx = [0.14, 0.05, 0.02];
    if (based) {
      // tapered brick foot, as on the run up to the Grand Spine
      g.taper(t - 0.4, t + 0.4, v - 0.4, v + 0.4, y0 - 0.02, t - 0.27, t + 0.27, v - 0.27, v + 0.27, y0 + 1.1, paint(L.brick, C.brick), 'bt', undefined, dim, dim);
      g.box(t - 0.29, t + 0.29, y0 + 1.1, y0 + 1.15, v - 0.29, v + 0.29, paint(L.rough, C.stoneTop), 'b');
      g.taper(t - w, t + w, v - w, v + w, y0 + 1.15, t - w, t + w, v - w, v + w, split, paint(L.plain, C.terracotta), 'bt', undefined, dim, warm);
    } else {
      g.box(t - w - 0.02, t + w + 0.02, y0 - 0.02, y0 + 0.13, v - w - 0.02, v + w + 0.02, paint(L.plain, C.white), 'b');
      g.taper(t - w, t + w, v - w, v + w, y0 + 0.13, t - w, t + w, v - w, v + w, split, paint(L.plain, C.brown), 'bt', undefined, dim, warm);
    }
    g.taper(t - w + 0.012, t + w - 0.012, v - w + 0.012, v + w - 0.012, split, t - w + 0.012, t + w - 0.012, v - w + 0.012, v + w - 0.012, top, paint(L.plain, C.cream), 'bt', undefined, warm, dim);
    f.box(t - w, t + w, y0 - 0.5, top, v - w, v + w, paint(L.plain, based ? C.terracotta : C.brown), 'bt');
    // up-and-down wall light on the walking side
    const s2 = side || Math.sign(v) || 1;
    this.d.box(t - 0.06, t + 0.06, split - 0.09, split + 0.09, v - s2 * (w + 0.1) - 0.05, v - s2 * (w + 0.1) + 0.05 + 0.02, paint(L.metal, C.black), '');
    const r = based ? 0.38 : 0.2;
    this.solid(e, t - r, t + r, y0 - 0.3, top, v - r, v + r);
  }

  private linkFrames(e: Edge): void {
    const s = e.style;
    const wood = paint(L.plain, C.ochre, [0.05, 0.3, 0.1]);
    const spineSide = e.group === 'd_spine';
    e.posts.forEach((t, i) => {
      this.gableFrame(e, t, wood, 0.17, 0.27);
      const based = spineSide && t > 30;
      for (const side of [-1, 1]) {
        const a = this.isOpen(e, t, side) ? this.nudge(e, t, side) : t;
        if (a !== null) this.linkPillar(e, a, s.post * side, based, side);
      }
      if (i % 2 === 0) {
        const [x, z] = world(e, t, 0);
        const y = this.under(e, this.roofG(e, t), 0) - 0.35;
        this.d.box(t - 0.5, t + 0.5, y, y + 0.05, -0.05, 0.05, paint(L.lamp, C.tube), '');
        this.out.lamps.push({ x, y: y - 0.2, z, kind: 'tube' });
      }
    });
    this.hedges(e, 0.8);
    if (e.way === 'w362800552' && e.len > 18 && e.b.arms.length === 3) this.brickArch(e, e.len - 8.6);
  }

  /** Clipped planting along both edges, on the ground where the ground is higher than the slab. */
  private hedges(e: Edge, depth: number): void {
    const s = e.style;
    const step = this.low ? 0.8 : 0.34;
    for (const side of [-1, 1]) {
      const from = Math.max(this.cap(e, 0, 'floor', s.floor * side), e.capA.level) + 0.5;
      const to = Math.min(this.cap(e, 1, 'floor', s.floor * side), e.len - e.capB.level) - 0.5;
      let run: number | null = null;
      const flush = (end: number) => {
        if (run === null || end - run < 1) {
          run = null;
          return;
        }
        this.planted(e, run, end, side, s.floor + 0.06, s.floor + 0.06 + depth, depth > 0.5 ? 0.62 : 0.4, step);
        run = null;
      };
      for (let t = from; t <= to; t += 0.5) {
        const free = !this.isOpen(e, t, side) && !this.gap(e, t);
        if (free && run === null) run = t;
        if (!free) flush(t);
      }
      flush(to);
    }
  }

  /** Regular breaks in the hedges so people can step out onto the grass. */
  private gap(e: Edge, t: number): boolean {
    const u = (t + 4) % 19;
    return u > 0 && u < 1.8 && e.len > 14;
  }

  /** A strip of plants with an earth bed; its outer side is walled down to the ground. */
  private planted(e: Edge, t0: number, t1: number, side: number, v0: number, v1: number, height: number, step: number): void {
    const n = Math.max(1, Math.round((t1 - t0) / 2.5));
    const bed = (t: number) => Math.max(this.floorY(e, t) - 0.02, this.ground(e, t, v0 * side) + 0.02, this.ground(e, t, v1 * side) + 0.02);
    const soil = paint(L.rough, C.soil);
    const core = paint(L.leaf, 0x35592a);
    for (let i = 0; i < n; i++) {
      const a = t0 + ((t1 - t0) * i) / n;
      const b = t0 + ((t1 - t0) * (i + 1)) / n;
      const ya = bed(a);
      const yb = bed(b);
      const lo = Math.min(this.ground(e, a, v1 * side), this.ground(e, b, v1 * side)) - 0.3;
      const vi = v0 * side;
      const vo = v1 * side;
      this.sheet(this.d, true, [a, ya, vi], [b, yb, vi], [b, yb, vo], [a, ya, vo], soil);
      const wall = paint(L.rough, C.skirtGrey);
      if (side > 0) this.d.quad([a, lo, vo], [b, lo, vo], [b, yb, vo], [a, ya, vo], wall);
      else this.d.quad([b, lo, vo], [a, lo, vo], [a, ya, vo], [b, yb, vo], wall);
      // a dark body so the leaves never look see-through
      const m = 0.12;
      const h = height * 0.62;
      const w0 = Math.min(vi, vo) + m;
      const w1 = Math.max(vi, vo) - m;
      this.d.taper(a, b, w0, w1, Math.min(ya, yb) - 0.02, a, b, w0 + 0.06, w1 - 0.06, (ya + yb) / 2 + h, core, 'b');
    }
    // closed ends, so the bed reads as a solid kerb on slopes too
    const wa = Math.min(v0 * side, v1 * side);
    const wb = Math.max(v0 * side, v1 * side);
    for (const t of [t0, t1]) {
      const y = bed(t);
      const lo = Math.min(this.ground(e, t, wa), this.ground(e, t, wb), this.floorY(e, t)) - 0.35;
      const m = paint(L.rough, C.skirtGrey);
      if (t === t1) this.d.quad([t, lo, wb], [t, lo, wa], [t, y, wa], [t, y, wb], m);
      else this.d.quad([t, lo, wa], [t, lo, wb], [t, y, wb], [t, y, wa], m);
    }
    this.leaves(e, t0, t1, Math.min(v0, v1) * side, Math.max(v0, v1) * side, (t) => bed(t) + height * 0.3, height * 0.75, step);
  }

  /** Tufts of pointed leaves scattered over a strip. */
  private leaves(_e: Edge, t0: number, t1: number, v0: number, v1: number, y: (t: number) => number, size: number, step: number): void {
    const r = this.rnd;
    const across = Math.max(1, Math.round(Math.abs(v1 - v0) / 0.42));
    const n = Math.max(1, Math.round((t1 - t0) / step));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < across; j++) {
        const t = t0 + ((i + 0.2 + r() * 0.6) * (t1 - t0)) / n;
        const v = v0 + ((j + 0.2 + r() * 0.6) * (v1 - v0)) / across;
        const base = y(t);
        const m = paint(L.leaf, LEAF[Math.floor(r() * LEAF.length)], [0.02, 0.06, 0.05]);
        const blades = this.low ? 4 : 6;
        const spin = r() * 6.28;
        for (let k = 0; k < blades; k++) {
          const a = spin + (k * 6.283) / blades;
          const len = size * (0.75 + r() * 0.5);
          const out = len * (0.45 + r() * 0.35);
          const c = Math.cos(a);
          const q = Math.sin(a);
          const w = 0.055 + size * 0.05;
          const b: P3 = [t, base, v];
          const mx = t + c * out * 0.55;
          const mz = v + q * out * 0.55;
          const my = base + len * 0.68;
          this.d.quad(b, [mx - q * w, my, mz + c * w], [t + c * out, base + len * (0.72 + r() * 0.25), v + q * out], [mx + q * w, my, mz - c * w], m);
        }
      }
    }
  }

  /** The red brick arch with white bands on the way to the library. */
  private brickArch(e: Edge, t: number): void {
    const g = this.g;
    const half = 0.32;
    const f = this.floorY(e, t);
    const gg = this.roofTop(e, t);
    const inner = 1.72;
    const outer = e.style.eave - 0.15;
    const spring = f + 1.95;
    const rise = 1.15;
    const brick = paint(L.brick, C.brick, [0.12, 0.06, 0.04]);
    const white = paint(L.plain, C.white, [0.05, 0.08, 0.02]);
    const arch = (v: number) => (Math.abs(v) >= inner ? f - 0.02 : spring + rise * Math.sqrt(Math.max(0, 1 - (v / inner) ** 2)));
    const roof = (v: number) => this.under(e, gg, v) - 0.01;
    const N = 16;
    for (let i = 0; i < N; i++) {
      const v0 = -inner + (2 * inner * i) / N;
      const v1 = -inner + (2 * inner * (i + 1)) / N;
      const m0 = i === 0 ? spring : arch(v0);
      const m1 = i === N - 1 ? spring : arch(v1);
      for (const s of [-1, 1]) {
        const x = t + s * half;
        if (s > 0) g.quad([x, m1, v1], [x, m0, v0], [x, roof(v0), v0], [x, roof(v1), v1], brick);
        else g.quad([x, m0, v0], [x, m1, v1], [x, roof(v1), v1], [x, roof(v0), v0], brick);
      }
      g.quad([t - half, m0, v0], [t + half, m0, v0], [t + half, m1, v1], [t - half, m1, v1], brick);
    }
    for (const s of [-1, 1]) {
      const a = Math.min(inner * s, outer * s);
      const b = Math.max(inner * s, outer * s);
      const lo = Math.min(f, this.ground(e, t, outer * s)) - 0.3;
      g.taper(t - half, t + half, a, b, lo, t - half, t + half, a, b, Math.min(roof(a), roof(b)), brick, 'b');
      if (roof(a) !== roof(b)) {
        // the wedge between the level top and the sloping ceiling
        const y = Math.min(roof(a), roof(b));
        const hi = s > 0 ? a : b;
        const far = s > 0 ? b : a;
        g.tri([t + half, y, far], [t + half, y, hi], [t + half, roof(hi), hi], brick);
        g.tri([t + half, y, hi], [t + half, y, far], [t + half, roof(hi), hi], brick);
        g.tri([t - half, y, far], [t - half, y, hi], [t - half, roof(hi), hi], brick);
        g.tri([t - half, y, hi], [t - half, y, far], [t - half, roof(hi), hi], brick);
      }
      for (const y of [spring - 0.05, f + 0.85]) g.box(t - half - 0.02, t + half + 0.02, y, y + 0.14, a - 0.02, b + 0.02, white, '');
      this.solid(e, t - half, t + half, lo, roof(a), a, b);
    }
    this.solid(e, t - half, t + half, spring + rise, roof(0), -inner, inner);
  }

  // ------------------------------------------------------------------ the Grand Spine

  private pier(e: Edge, t: number, v: number, y0: number, h: number, half: number, topHalf: number, along = half, alongTop = topHalf, glow = 1): void {
    const lo = Math.min(y0, this.ground(e, t, v)) - 0.35;
    const mid = y0 + h * 0.45;
    const k = (y: number) => (y - y0) / h;
    const w = (y: number, a: number, b: number) => a + (b - a) * clamp01(k(y));
    const brick = paint(L.brick, C.brick);
    // warm uplights at the foot: strong low down, gone at the top
    const hot: Fx = [0.8 * glow, 0.03, 0.02];
    const midFx: Fx = [0.3 * glow, 0.05, 0.02];
    const cool: Fx = [0.1, 0.07, 0.02];
    this.g.taper(t - along, t + along, v - half, v + half, lo, t - w(mid, along, alongTop), t + w(mid, along, alongTop), v - w(mid, half, topHalf), v + w(mid, half, topHalf), mid, brick, 'bt', undefined, hot, midFx);
    this.g.taper(t - w(mid, along, alongTop), t + w(mid, along, alongTop), v - w(mid, half, topHalf), v + w(mid, half, topHalf), mid, t - alongTop, t + alongTop, v - topHalf, v + topHalf, y0 + h, brick, 'bt', undefined, midFx, cool);
    this.g.box(t - alongTop - 0.02, t + alongTop + 0.02, y0 + h, y0 + h + 0.05, v - topHalf - 0.02, v + topHalf + 0.02, paint(L.rough, C.stoneTop), 'b');
    this.f.taper(t - along, t + along, v - half, v + half, lo, t - alongTop, t + alongTop, v - topHalf, v + topHalf, y0 + h, paint(L.brick, C.brick), 'b');
    // the collider follows the wide foot only up to shoulder height is not worth it: one box a little inside the foot
    this.solid(e, t - along + 0.05, t + along - 0.05, lo, y0 + h, v - half + 0.05, v + half - 0.05);
    const [px, pz] = world(e, t, v);
    this.out.piers.push({ x: px, z: pz, r: Math.max(half, along) });
  }

  private spineFrames(e: Edge): void {
    const s = e.style;
    const { g, d, f } = this;
    const cream = paint(L.plain, C.cream, [0.08, 0.3, 0.12]);
    const strut = paint(L.plain, C.maroon, [0.12, 0.12, 0.06]);
    const slat = paint(L.plain, C.slat, [0.1, 0.12, 0.05]);
    const H = 2.7;
    this.spineOpenings(e);

    e.posts.forEach((t, i) => {
      const y0 = this.floorY(e, t);
      const gg = this.roofTop(e, t);
      this.gableFrame(e, t, cream, 0.22, 0.34);
      for (const side of [-1, 1]) {
        const v = s.post * side;
        this.pier(e, t, v, y0, H, 0.55, 0.39);
        const top = this.under(e, gg, v) - 0.1;
        g.box(t - 0.19, t + 0.19, y0 + H + 0.05, top, v - 0.19, v + 0.19, cream, 'bt');
        f.box(t - 0.19, t + 0.19, y0 + H, top, v - 0.19, v + 0.19, cream, 'bt');
        this.solid(e, t - 0.2, t + 0.2, y0 + H, top, v - 0.2, v + 0.2);
        // the V: two maroon struts from the column to the rafter, filled with upright slats
        const foot = y0 + H + 0.75;
        for (const dir of [-1, 1]) {
          const reach = 1.3;
          const va = v + dir * 0.19;
          const vb = v + dir * reach;
          const yb = this.under(e, gg, vb) - 0.3;
          g.beam([t, foot, va], [t, yb, vb], 0.13, 0.17, strut);
          const n = 5;
          for (let q = 1; q <= n; q++) {
            const u = q / (n + 0.6);
            const vv = va + (vb - va) * u;
            const ys = foot + (yb - foot) * u;
            const yt = this.under(e, gg, vv) - 0.3;
            if (yt - ys > 0.08) d.box(t - 0.045, t + 0.045, ys, yt, vv - 0.022, vv + 0.022, slat, 'bt');
          }
        }
        // uplight fitting at the foot
        d.box(t - 0.09, t + 0.09, y0, y0 + 0.1, v - side * 0.62 - 0.05, v - side * 0.62 + 0.05, paint(L.metal, C.black), 'b');
      }
      // every fourth frame carries a slatted gable
      if (i % 4 === 2) this.gableScreen(e, t, gg, cream, slat);
      // cool light in the ridge
      const yr = this.under(e, gg, 0);
      d.box(t + 0.4, t + 1.5, yr - 0.2, yr - 0.15, -0.05, 0.05, paint(L.lamp, C.tube), '');
      const [x, z] = world(e, t, 0);
      if (i % 2 === 0) this.out.lamps.push({ x, y: yr - 1.2, z, kind: 'uplight' });
    });

    // lanterns hang in the middle of each bay
    for (let i = 0; i < e.posts.length - 1; i++) this.lantern(e, (e.posts[i] + e.posts[i + 1]) / 2);

    // benches and planters between the piers
    for (let i = 0; i < e.posts.length - 1; i++) {
      for (const side of [-1, 1]) {
        const t0 = e.posts[i] + 0.62;
        const t1 = e.posts[i + 1] - 0.62;
        const mid = (t0 + t1) / 2;
        if (this.isOpen(e, mid, side)) continue;
        this.planterBay(e, t0, t1, side, i);
      }
    }
    if (e.over) this.spineOver(e, e.over);
    this.spineSigns(e);
  }

  /**
   * The far end of the Spine's roof, over the road to the hostels: no pier of its own. Its last frame rests on two
   * columns that stand on the near piers of the hostels' gateway and pass through that gateway's lower roof.
   */
  private spineOver(e: Edge, over: NonNullable<Edge['over']>): void {
    const cream = paint(L.plain, C.cream, [0.08, 0.3, 0.12]);
    const strut = paint(L.plain, C.maroon, [0.12, 0.12, 0.06]);
    const t = over.bearing;
    const gg = this.roofG(e, t);
    this.gableFrame(e, t, cream, 0.22, 0.34);
    for (const side of [-1, 1]) {
      const v = GATE.across * side;
      const y0 = this.ground(e, t, v) + 1.8;
      const top = this.under(e, gg, v) - 0.1;
      this.g.box(t - 0.19, t + 0.19, y0, top, v - 0.19, v + 0.19, cream, 'bt');
      this.f.box(t - 0.19, t + 0.19, y0, top, v - 0.19, v + 0.19, cream, 'bt');
      this.solid(e, t - 0.19, t + 0.19, y0, top, v - 0.19, v + 0.19);
      // one strut back towards the road, one out to the eave
      this.g.beam([t - 0.19, top - 1.0, v], [t - 1.3, this.under(e, gg, v) - 0.12, v], 0.13, 0.17, strut);
      const vo = v + 1.45 * side;
      this.g.beam([t, top - 1.35, v + 0.19 * side], [t, this.under(e, gg, vo) - 0.3, vo], 0.13, 0.17, strut);
    }
    this.lantern(e, e.len);
  }

  /** Bays stay open where there is no hall beside them, in front of doors, and in any case every third one. */
  private spineOpenings(e: Edge): void {
    const list = this.game.campus.json.buildings.filter((b) => b.inside && Math.hypot(b.cx - (e.a.x + e.b.x) / 2, b.cz - (e.a.z + e.b.z) / 2) < 140);
    const wallAt = (t: number, v: number): boolean => {
      const [x, z] = world(e, t, v);
      return list.some((b) => pointInPolygon(x, z, b.outer, b.holes) || distanceToRing(x, z, b.outer) < 0.3);
    };
    const base = paint(L.stone, C.floorGrey);
    for (let i = 0; i < e.posts.length - 1; i++) {
      const t0 = e.posts[i];
      const t1 = e.posts[i + 1];
      const mid = (t0 + t1) / 2;
      for (const side of [-1, 1]) {
        const hall = wallAt(mid, side * 6.5) || wallAt(mid, side * 8.6);
        const door = this.doors.some((p) => {
          const rx = p.x - e.a.x;
          const rz = p.z - e.a.z;
          const t = rx * e.dx + rz * e.dz;
          const v = -rx * e.dz + rz * e.dx;
          return Math.sign(v) === side && Math.abs(v) < 13 && t > t0 - 0.5 && t < t1 + 0.5;
        });
        const third = (i + (side > 0 ? 0 : 1)) % 3 === 0;
        if (hall && !door && !third) continue;
        e.open.push({ t0: t0 + 0.6, t1: t1 - 0.6, side });
        this.sideApron(e, mid, side, t1 - t0 - 1.5, base);
      }
    }
  }

  private planterBay(e: Edge, t0: number, t1: number, side: number, i: number): void {
    const { d } = this;
    const f = Math.max(this.floorY(e, t0), this.floorY(e, t1));
    const lo = Math.min(this.floorY(e, t0), this.floorY(e, t1)) - 0.05;
    const edge = paint(L.plain, C.brickEdge, [0.1, 0.04, 0.02]);
    const top = paint(L.rough, C.stoneTop, [0.02, 0.1, 0.02]);
    // long bench on the walking side
    const b0 = i % 2 ? t0 + 0.15 : t1 - 3.35;
    const b1 = b0 + 3.2;
    const bi = 2.5 * side;
    const bo = 3.02 * side;
    const v0 = Math.min(bi, bo);
    const v1 = Math.max(bi, bo);
    d.box(b0, b1, lo, f + 0.42, v0 + (side > 0 ? 0.05 : 0), v1 - (side > 0 ? 0 : 0.05), edge, 'bt');
    d.box(b0 - 0.03, b1 + 0.03, f + 0.42, f + 0.49, v0, v1, top, '');
    this.solid(e, b0 - 0.03, b1 + 0.03, lo, f + 0.49, v0, v1);
    this.addBench(e, (b0 + b1) / 2, (bi + bo) / 2, side, 3.2, 0.49, f);
    // planter behind it, and low planting beside it
    const p0 = 3.06 * side;
    const p1 = 3.98 * side;
    const q0 = Math.min(p0, p1);
    const q1 = Math.max(p0, p1);
    const g0 = Math.min(this.ground(e, t0, p1), this.ground(e, t1, p1)) - 0.3;
    const y = Math.max(f + 0.4, this.ground(e, (t0 + t1) / 2, p1) + 0.1);
    d.box(t0, t1, Math.min(g0, lo), y, q0, q1, edge, 'bt');
    d.box(t0, t1, y, y + 0.05, q0 - 0.02, q0 + 0.12, top, 'b');
    d.box(t0, t1, y, y + 0.05, q1 - 0.12, q1 + 0.02, top, 'b');
    d.quad([t0, y - 0.02, q1], [t1, y - 0.02, q1], [t1, y - 0.02, q0], [t0, y - 0.02, q0], paint(L.rough, C.soil));
    this.solid(e, t0, t1, Math.min(g0, lo), y + 0.05, q0, q1);
    this.leaves(e, t0 + 0.1, t1 - 0.1, q0 + 0.14, q1 - 0.14, () => y - 0.02, 0.62, this.low ? 0.7 : 0.34);
    // the short stretch of floor-level planting next to the bench
    const s0 = i % 2 ? b1 + 0.15 : t0;
    const s1 = i % 2 ? t1 : b0 - 0.15;
    if (s1 - s0 > 0.6) {
      d.box(s0, s1, lo, f + 0.14, v0 + 0.02, v1, edge, 'bt');
      d.quad([s0, f + 0.13, v1], [s1, f + 0.13, v1], [s1, f + 0.13, v0 + 0.02], [s0, f + 0.13, v0 + 0.02], paint(L.rough, C.soil));
      this.solid(e, s0, s1, lo, f + 0.14, v0, v1);
      this.leaves(e, s0 + 0.05, s1 - 0.05, v0 + 0.08, v1 - 0.05, () => f + 0.12, 0.42, this.low ? 0.6 : 0.3);
    }
  }

  private gableScreen(e: Edge, t: number, gg: number, cream: Paint, slat: Paint): void {
    const s = e.style;
    const y = this.under(e, gg, s.post) - 0.05;
    this.g.beam([t, y, -s.post], [t, y, s.post], 0.16, 0.2, cream);
    const n = 13;
    for (let q = 1; q < n; q++) {
      const v = -s.post + (2 * s.post * q) / n;
      const yt = this.under(e, gg, v) - 0.3;
      if (yt - y > 0.08) this.d.box(t - 0.04, t + 0.04, y, yt, v - 0.03, v + 0.03, slat, 'bt');
    }
  }

  /** Black six-sided lantern on a three-legged hanger. */
  private lantern(e: Edge, t: number): void {
    const d = this.d;
    const yr = this.under(e, this.roofG(e, t), 0);
    const y1 = yr - 1.5; // top of the glass
    const y0 = y1 - 0.62;
    const black = paint(L.metal, C.black);
    const glass = paint(L.lamp, C.glass);
    d.box(t - 0.014, t + 0.014, y1 + 0.18, yr, -0.014, 0.014, black, 'bt');
    for (const side of [-1, 1]) d.beam([t, y1 + 0.62, 0], [t, yr - 0.27, 0.45 * side], 0.025, 0.025, black);
    const ring = (r: number, y: number, k: number): P3 => [t + Math.cos((k * Math.PI) / 3) * r, y, Math.sin((k * Math.PI) / 3) * r];
    for (let k = 0; k < 6; k++) {
      const a0 = ring(0.17, y0, k);
      const a1 = ring(0.17, y0, k + 1);
      const b0 = ring(0.25, y1 - 0.16, k);
      const b1 = ring(0.25, y1 - 0.16, k + 1);
      const c0 = ring(0.11, y1 + 0.02, k);
      const c1 = ring(0.11, y1 + 0.02, k + 1);
      d.quad(a1, a0, b0, b1, glass);
      d.quad(b1, b0, c0, c1, glass);
      d.beam(ring(0.178, y0, k), ring(0.262, y1 - 0.16, k), 0.022, 0.022, black);
      d.beam(b0, c0, 0.02, 0.02, black);
      d.beam(b0, b1, 0.022, 0.026, black);
      d.beam(a0, a1, 0.022, 0.026, black);
      d.tri(c1, c0, [t, y1 + 0.2, 0], black);
      d.tri(a0, a1, [t, y0 - 0.02, 0], glass);
    }
    const [x, z] = world(e, t, 0);
    this.out.lamps.push({ x, y: y0 - 0.1, z, kind: 'lantern' });
  }

  private spineSigns(e: Edge): void {
    // face = which way a reader walks; boards sit on the brick at eye height
    const put = (target: number, side: number, facing: 1 | -1, kind: 'ovalD' | 'ovalWest' | 'ovalEast') => {
      let best = e.posts[0];
      for (const t of e.posts) if (Math.abs(t - target) < Math.abs(best - target)) best = t;
      const y0 = this.floorY(e, best);
      const y = y0 + 1.75;
      const half = 0.55 - 0.16 * (1.75 / 2.7);
      const [x, z] = world(e, best + facing * (half + 0.02), e.style.post * side);
      this.signs.d.add(kind, x, y, z, e.dx * facing, e.dz * facing, 0.06);
    };
    // distances measured from the start of the main Spine (OSM positions of the halls)
    put(38, -1, 1, 'ovalD'); // between DLT-10 and DLT-9, read by people coming from the hostels
    put(6, 1, 1, 'ovalD');
    put(94, -1, 1, 'ovalWest');
    put(60, 1, -1, 'ovalEast');
    // sheets of paper taped to the brick
    e.posts.forEach((t, i) => {
      if (i % 3 !== 1) return;
      const side = i % 2 ? 1 : -1;
      const y = this.floorY(e, t) + 1.5;
      const half = 0.55 - 0.16 * (1.5 / 2.7);
      const v = e.style.post * side - side * (half + 0.015);
      const [x, z] = world(e, t + (i % 4 ? 0.1 : -0.12), v);
      this.signs.d.add(i % 4 === 1 ? 'poster' : i % 4 === 2 ? 'posterB' : 'posterC', x, y, z, e.dz * side, -e.dx * side, 0.06);
    });
  }

  // ------------------------------------------------------------------ porch of the Spine, beside the turning loop

  private porchFrames(e: Edge): void {
    const s = e.style;
    const { g, d, f } = this;
    const cream = paint(L.plain, C.cream, [0.08, 0.3, 0.12]);
    const strut = paint(L.plain, C.maroon, [0.12, 0.12, 0.06]);
    const slat = paint(L.plain, C.slat, [0.1, 0.12, 0.05]);
    const base = paint(L.stone, C.floorGrey);
    const mid = e.len / 2;
    const big = [mid - 3.9, mid + 3.9];
    const outerV = 5.45;

    for (const t of big) {
      const y0 = this.floorY(e, t);
      const gg = this.roofG(e, t);
      this.gableFrame(e, t, cream, 0.24, 0.36);
      for (const side of [-1, 1]) {
        const v = (s.post + 0.1) * side;
        // the long brick piers at the mouth of the Spine, with struts fanning out to the roof
        this.pier(e, t, v, y0, 2.55, 0.52, 0.4, 1.35, 1.2);
        for (const [ta, va] of [[-0.95, -1.35], [-0.95, 1.25], [0.95, -1.35], [0.95, 1.25], [0, -0.2]]) {
          const vb = v + va;
          const yb = this.under(e, gg, vb) - 0.02;
          g.beam([t + ta * 0.75, y0 + 2.55, v], [t + ta * 1.6, yb, vb], 0.15, 0.2, strut);
        }
      }
    }
    // outer row: brick feet with painted columns carrying the low edge of the roof
    const row = [0.7, mid - 3.9, mid, mid + 3.9, e.len - 0.7];
    for (const t of row) {
      for (const side of [-1, 1]) {
        const v = outerV * side;
        const y0 = this.floorY(e, t);
        const gg = this.roofG(e, t);
        const top = this.under(e, gg, v) - 0.1;
        this.pier(e, t, v, y0, 1.25, 0.42, 0.3);
        g.box(t - 0.2, t + 0.2, y0 + 1.3, top - 0.35, v - 0.2, v + 0.2, paint(L.plain, C.terracotta, [0.3, 0.06, 0.02]), 'bt');
        g.box(t - 0.19, t + 0.19, top - 0.35, top, v - 0.19, v + 0.19, cream, 'bt');
        f.box(t - 0.2, t + 0.2, y0 + 1.2, top, v - 0.2, v + 0.2, paint(L.plain, C.terracotta), 'bt');
        this.solid(e, t - 0.2, t + 0.2, y0 + 1.2, top, v - 0.2, v + 0.2);
      }
    }
    for (const side of [-1, 1]) {
      const v = outerV * side;
      const gA = this.roofG(e, 0.5);
      g.beam([0.05, this.under(e, gA, v) - 0.05, v], [e.len - 0.05, this.under(e, this.roofG(e, e.len - 0.5), v) - 0.05, v], 0.2, 0.26, cream);
    }
    // slatted gables close the triangle above the lower link roof
    this.wideGable(e, 0.12, this.roofG(e, 0.12), cream, slat, 4.55);
    this.wideGable(e, e.len - 0.12, this.roofG(e, e.len - 0.12), cream, slat, 5.35);
    this.lantern(e, mid);
    this.lantern(e, mid - 4.6);
    this.lantern(e, mid + 4.6);
    this.vent(e, mid);

    // the north side drops away: planting there, steps in the middle; the south side meets the turning loop
    for (const side of [-1, 1]) {
      for (const [a, b] of [[1.3, mid - 4.4], [mid - 3.4, mid - 1.3], [mid + 1.3, mid + 3.4], [mid + 4.4, e.len - 1.3]]) {
        const drop = this.floorY(e, (a + b) / 2) - this.ground(e, (a + b) / 2, (s.floor + 0.6) * side);
        if (side < 0 || drop > 0.45) this.planted(e, a, b, side, s.floor + 0.04, s.floor + 0.9, 0.7, this.low ? 0.7 : 0.36);
        else this.sideApron(e, (a + b) / 2, side, b - a, base);
      }
      this.sideApron(e, mid, side, 2.2, base);
    }
  }

  private wideGable(e: Edge, t: number, gg: number, cream: Paint, slat: Paint, y: number): void {
    const f = this.floorY(e, t);
    const yb = f + y;
    const v1 = Math.min(e.style.eave - 0.3, (this.ridge(e, gg) - yb - 0.25) / e.style.pitch);
    if (v1 < 0.5) return;
    this.g.beam([t, yb, -v1], [t, yb, v1], 0.18, 0.24, cream, true);
    const n = Math.max(6, Math.round((2 * v1) / 0.4));
    for (let q = 1; q < n; q++) {
      const v = -v1 + (2 * v1 * q) / n;
      const yt = this.under(e, gg, v) - 0.05;
      if (yt - yb > 0.05) this.d.box(t - 0.04, t + 0.04, yb, yt, v - 0.035, v + 0.035, slat, 'bt');
    }
  }

  /** The raised, slatted vent on the porch roof: the bit every drone video shows first. */
  private vent(e: Edge, t: number): void {
    const g = this.g;
    const gg = this.roofG(e, t);
    const yr = this.ridge(e, gg) + 0.14;
    const L2 = 2.1;
    const w = 1.9;
    const p = e.style.pitch;
    const up = 0.75;
    const tile = paint(L.tile, C.tileSpine);
    const dark = paint(L.plain, 0x7a4032);
    const board = paint(L.plain, 0xe6d9c2);
    for (const side of [-1, 1]) {
      const v = w * side;
      const ye = yr + up - p * w;
      const a: P3 = [t - L2, yr + up, 0];
      const b: P3 = [t + L2, yr + up, 0];
      const c: P3 = [t + L2, ye, v];
      const q: P3 = [t - L2, ye, v];
      const uv: [number, number][] = [[a[0], 0], [b[0], 0], [b[0], w * 1.17], [a[0], w * 1.17]];
      this.sheet(g, true, a, b, c, q, tile, uv);
      this.sheet(this.f, true, a, b, c, q, tile, uv);
      const base = ye - 0.8;
      const vi = (w - 0.2) * side;
      if (side > 0) g.quad([t - L2 + 0.2, base, vi], [t + L2 - 0.2, base, vi], [t + L2 - 0.2, ye + 0.1, vi], [t - L2 + 0.2, ye + 0.1, vi], dark);
      else g.quad([t + L2 - 0.2, base, vi], [t - L2 + 0.2, base, vi], [t - L2 + 0.2, ye + 0.1, vi], [t + L2 - 0.2, ye + 0.1, vi], dark);
      for (const end of [-1, 1]) {
        const x = t + end * (L2 - 0.2);
        const A: P3 = [x, yr + up - 0.03, 0];
        const B: P3 = [x, base, vi];
        const D: P3 = [x, base, 0];
        const E2: P3 = [x, ye + 0.1, vi];
        if ((end > 0) === (side > 0)) g.quad(B, D, A, E2, dark);
        else g.quad(D, B, E2, A, dark);
        g.beam([t + end * L2, yr + up + 0.03, 0], [t + end * L2, ye + 0.03, v], 0.07, 0.22, board);
      }
    }
  }

  // ------------------------------------------------------------------ D side: brick piers, cream posts, a white gable

  /** Square brick pier with a slim cream post on it. */
  private dsidePost(e: Edge, t: number, v: number, y0: number, top: number): void {
    const H = 1.05;
    const w = 0.12;
    const cream = paint(L.plain, C.cream, [0.08, 0.3, 0.12]);
    this.pier(e, t, v, y0, H, 0.27, 0.22, 0.27, 0.22, 0.35);
    this.g.box(t - w, t + w, y0 + H + 0.05, top, v - w, v + w, cream, 'bt');
    this.f.box(t - w, t + w, y0 + H, top, v - w, v + w, cream, 'bt');
    this.solid(e, t - w, t + w, y0 + H, top, v - w, v + w);
  }

  private dsideFrames(e: Edge): void {
    const s = e.style;
    const g = this.g;
    const cream = paint(L.plain, C.cream, [0.08, 0.3, 0.12]);
    // wall plates over the posts, one run per roof piece
    for (const p of this.roofPieces(e)) {
      for (const side of [-1, 1]) {
        const v = s.post * side;
        const a = p.a ?? this.cap(e, 0, 'roof', v);
        const b = p.b ?? this.cap(e, 1, 'roof', v);
        g.beam([a, this.under(e, p.g0, v) - 0.03, v], [b, this.under(e, p.g1, v) - 0.03, v], 0.14, 0.2, cream, true);
      }
    }
    for (const t of e.posts) {
      this.gableFrame(e, t, cream, 0.13, 0.2);
      const top = this.under(e, this.roofTop(e, t), s.post) - 0.22;
      for (const side of [-1, 1]) this.dsidePost(e, t, s.post * side, this.floorY(e, t), top);
    }
    const bays = e.posts.length - 1;
    // a lantern in every third bay
    for (let i = 0; i < bays; i++) {
      if (i % 3 !== 1 && !(bays < 3 && i === 0)) continue;
      const t = (e.posts[i] + e.posts[i + 1]) / 2;
      this.hang(e, t, 0, this.under(e, this.roofG(e, t), 0), 0.55, 0.7);
    }
    // low brick seat walls between the piers on one side; every third bay stays open, and so does the whole
    // other side, where the hostel gates are
    const side = e.seat ?? 0;
    if (!side) return;
    for (let i = 0; i < bays; i++) {
      if (i % 3 === 2) continue;
      const t0 = e.posts[i] + 0.3;
      const t1 = e.posts[i + 1] - 0.3;
      if (t1 - t0 < 1.4 || this.isOpen(e, t0, side) || this.isOpen(e, t1, side) || this.isOpen(e, (t0 + t1) / 2, side)) continue;
      const f0 = this.floorY(e, t0);
      const f1 = this.floorY(e, t1);
      if (Math.abs(f0 - f1) > 0.06 || Math.abs(this.floorY(e, (t0 + t1) / 2) - f0) > 0.06) continue;
      const f = Math.max(f0, f1);
      const v = s.post * side;
      const h = 0.44;
      const lo = Math.min(f, this.ground(e, t0, v + 0.2 * side), this.ground(e, t1, v + 0.2 * side)) - 0.3;
      this.d.box(t0, t1, lo, f + h, v - 0.17, v + 0.17, paint(L.brick, C.brick, [0.1, 0.04, 0.02]), 'bt');
      this.d.box(t0 - 0.02, t1 + 0.02, f + h, f + h + 0.06, v - 0.21, v + 0.21, paint(L.rough, C.stoneTop, [0.02, 0.1, 0.02]), '');
      this.solid(e, t0, t1, lo, f + h + 0.06, v - 0.21, v + 0.21);
      this.addBench(e, (t0 + t1) / 2, v - 0.04 * side, side, t1 - t0, h + 0.06, f);
    }
  }

  /** A hanging six-sided lantern, `k` times the size of the Spine's, its glass `drop` below `yr`. */
  private hang(e: Edge, t: number, v: number, yr: number, drop: number, k: number): void {
    const d = this.d;
    const y1 = yr - drop;
    const y0 = y1 - 0.62 * k;
    const black = paint(L.metal, C.black);
    const glass = paint(L.lamp, C.glass);
    d.box(t - 0.012, t + 0.012, y1 + 0.18 * k, yr, v - 0.012, v + 0.012, black, 'bt');
    const ring = (r: number, y: number, q: number): P3 => [t + Math.cos((q * Math.PI) / 3) * r * k, y, v + Math.sin((q * Math.PI) / 3) * r * k];
    for (let q = 0; q < 6; q++) {
      const a0 = ring(0.17, y0, q);
      const a1 = ring(0.17, y0, q + 1);
      const b0 = ring(0.25, y1 - 0.16 * k, q);
      const b1 = ring(0.25, y1 - 0.16 * k, q + 1);
      const c0 = ring(0.11, y1 + 0.02 * k, q);
      const c1 = ring(0.11, y1 + 0.02 * k, q + 1);
      d.quad(a1, a0, b0, b1, glass);
      d.quad(b1, b0, c0, c1, glass);
      d.beam(ring(0.178, y0, q), ring(0.262, y1 - 0.16 * k, q), 0.02, 0.02, black);
      d.beam(b0, b1, 0.02, 0.024, black);
      d.tri(c1, c0, [t, y1 + 0.2 * k, v], black);
      d.tri(a0, a1, [t, y0 - 0.02, v], glass);
    }
    const [x, z] = world(e, t, v);
    this.out.lamps.push({ x, y: y0 - 0.1, z, kind: 'lantern' });
  }

  /**
   * The gabled gateway where the covered ring crosses the open lane between the hostels: four tapered brick
   * piers, cream portal frames, a white ceiling under red tiles. Its ridge runs along the lane, which passes
   * straight through at ground level; the paving here follows the ground and has no collider of its own.
   */
  private gateway(n: WNode): void {
    const e0 = n.arms[0].edge;
    this.use(e0);
    const lane = this.game.campus.json.roads.find((r) => r.id === GATE.lane);
    if (!lane) return;
    const p0 = lane.pts[lane.pts.length - 2];
    const p1 = lane.pts[lane.pts.length - 1];
    const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    // local frame: t along the lane towards the mess, v across it
    const rx = (p1[0] - p0[0]) / l;
    const rz = (p1[1] - p0[1]) / l;
    const fr = { a: { x: n.x, z: n.z, level: n.level }, dx: rx, dz: rz } as unknown as Edge;
    for (const q of [this.g, this.d, this.f]) q.frame(n.x, n.z, rx, rz);
    const { g, f } = this;
    const { along: A, across: W, eave: E, ends: T, height: H, pitch } = GATE;
    const ground = (t: number, v: number) => this.ground(fr, t, v);
    let base = -Infinity;
    for (const t of [-A, 0, A]) for (const v of [-W, 0, W]) base = Math.max(base, ground(t, v));

    // paving
    const pave = paint(L.stone, C.floorOld, [0.4, 0.05, 0.03]);
    const PT = T;
    const PV = W + 0.55;
    const N = 8;
    for (let i = 0; i < N; i++) {
      const a = -PT + (2 * PT * i) / N;
      const b = -PT + (2 * PT * (i + 1)) / N;
      for (let j = 0; j < N; j++) {
        const u = -PV + (2 * PV * j) / N;
        const w = -PV + (2 * PV * (j + 1)) / N;
        g.quad([a, ground(a, w) + 0.03, w], [b, ground(b, w) + 0.03, w], [b, ground(b, u) + 0.03, u], [a, ground(a, u) + 0.03, u], pave);
      }
    }

    const cream = paint(L.plain, C.cream, [0.12, 0.22, 0.1]);
    const under = (v: number) => base + H + pitch * (E - Math.abs(v));
    for (const st of [-1, 1]) {
      for (const sv of [-1, 1]) {
        const t = st * A;
        const v = sv * W;
        const y0 = ground(t, v);
        this.pier(fr, t, v, y0, 1.75, 0.5, 0.38, 0.5, 0.38, 0.6);
        const top = under(v) - 0.05;
        g.box(t - 0.19, t + 0.19, y0 + 1.8, top, v - 0.19, v + 0.19, cream, 'bt');
        f.box(t - 0.19, t + 0.19, y0 + 1.75, top, v - 0.19, v + 0.19, cream, 'bt');
        this.solid(fr, t - 0.19, t + 0.19, y0 + 1.75, top, v - 0.19, v + 0.19);
        // the sloping member of the portal frame
        const v1 = (E - 0.1) * sv;
        g.beam([t, under(0) - 0.005, 0.02 * sv], [t, under(v1) - 0.005, v1], 0.3, 0.4, cream);
      }
    }
    for (const sv of [-1, 1]) g.beam([-T + 0.12, under(W) - 0.01, W * sv], [T - 0.12, under(W) - 0.01, W * sv], 0.26, 0.32, cream, true);
    g.beam([-T + 0.12, under(0) - 0.01, 0], [T - 0.12, under(0) - 0.01, 0], 0.2, 0.28, cream, true);

    // roof
    const tile = paint(L.tile, C.tileSpine);
    const ceil = paint(L.plank, C.plank);
    const fascia = paint(L.plain, 0xefe6d2, [0.05, 0.12, 0.05]);
    const edge = paint(L.plain, 0x9c4a37);
    const th = 0.18;
    const slope = Math.hypot(1, pitch);
    for (const sv of [-1, 1]) {
      const vo = sv * E;
      const uv: [number, number][] = [[-T, 0], [T, 0], [T, E * slope], [-T, E * slope]];
      const R: P3[] = [[-T, under(0) + th, 0], [T, under(0) + th, 0], [T, under(vo) + th, vo], [-T, under(vo) + th, vo]];
      this.sheet(g, true, R[0], R[1], R[2], R[3], tile, uv);
      this.sheet(f, true, R[0], R[1], R[2], R[3], tile, uv);
      const U = R.map((q) => [q[0], q[1] - th, q[2]] as P3);
      const hi: Fx = [0.5, 0.08, 0.2];
      const lo: Fx = [0.22, 0.05, 0.13];
      this.sheet(g, false, U[0], U[1], U[2], U[3], ceil, uv, [hi, hi, lo, lo]);
      if (sv > 0) g.quad(U[3], U[2], R[2], R[3], edge);
      else g.quad(U[2], U[3], R[3], R[2], edge);
      // deep pale boards on the gable ends, seen from outside and from below
      for (const st of [-1, 1]) {
        const t = st * (T + 0.02);
        const a: P3 = [t, under(0) + th + 0.02, 0];
        const b: P3 = [t, under(vo) + th + 0.02, vo];
        const c: P3 = [t, under(vo) - 0.2, vo];
        const d2: P3 = [t, under(0) - 0.2, 0];
        g.quad(a, b, c, d2, fascia);
        g.quad(b, a, d2, c, fascia);
      }
      const r = 0.18;
      this.sheet(g, true, [-T, under(0) + th + 0.07, 0], [T, under(0) + th + 0.07, 0], [T, under(r) + th + 0.015, r * sv], [-T, under(r) + th + 0.015, r * sv], paint(L.plain, 0xa65a44));
      const wp = (q: P3) => {
        const [x, z] = world(fr, q[0], q[2]);
        return [x, q[1], z];
      };
      this.soup.quad(wp(U[0]), wp(U[1]), wp(U[2]), wp(U[3]));
    }
    this.hang(fr, 0, 0, under(0), 2.0, 1);

    // The boards on the gateway by the Spine, as they read on the real one: left for DH-1, DH-2 and the mess,
    // right for DH-3 to DH-6. They face the people who arrive from the Spine.
    const first = lane.pts[0];
    const nearSpine = !this.net.nodes.some((q) => q.kind === 'gate' && q !== n && Math.hypot(q.x - first[0], q.z - first[1]) < Math.hypot(n.x - first[0], n.z - first[1]));
    if (nearSpine) {
      for (const sv of [-1, 1]) {
        const y0 = ground(-A, sv * W);
        const half = 0.5 - 0.12 * (1.2 / 1.75);
        const [x, z] = world(fr, -A - half - 0.012, sv * W);
        this.signs.h.add(sv < 0 ? 'ovalDL' : 'ovalDR', x, y0 + 1.2, z, -rx, -rz, 0.07);
      }
    }
  }

  // ------------------------------------------------------------------ joints

  private node(n: WNode): void {
    if (n.kind === 'cross') {
      this.portal(n);
      return;
    }
    if (n.kind === 'gate') {
      this.gateway(n);
      return;
    }
    if (n.kind !== 'joint') return;
    const arms = n.arms;
    arms.forEach((arm, i) => {
      const e = arm.edge;
      const next = arms[(i + 1) % arms.length];
      this.use(e);
      const s = e.style;
      const dirX = Math.cos(arm.ang);
      const dirZ = Math.sin(arm.ang);
      const theta = (next.ang - arm.ang + Math.PI * 2) % (Math.PI * 2) || Math.PI * 2;
      const cot = 1 / Math.tan(theta / 2);
      // work in the outgoing frame of this arm: t outwards, +v towards the next arm
      const tmp = { ...e, a: n, dx: dirX, dz: dirZ, open: [], bays: e.bays, capA: { ...e.capA, joint: true, level: 1e9 } } as Edge;
      for (const q of [this.g, this.d, this.f]) q.frame(n.x, n.z, dirX, dirZ);
      const pt = s.post * cot;
      const family = s.family;
      const straight = Math.abs(theta - Math.PI) < 0.25;
      if (family === 'old') this.oldPost(tmp, pt, s.post, n.level.y, n.level.g + s.plate, paint(L.plain, C.teal));
      else if (family === 'dside') this.dsidePost(tmp, pt, s.post, n.level.y, this.under(e, n.level.g, s.post) - 0.22);
      else this.linkPillar(tmp, pt, s.post, false, 1);
      // hip or valley timber under the seam between two roofs
      if (!straight) {
        const wood = family === 'old' ? paint(L.plain, s.green ? C.green : C.teal, [0, 0.16, 0.05]) : family === 'dside' ? paint(L.plain, C.cream, [0.08, 0.3, 0.12]) : paint(L.plain, C.ochre, [0.05, 0.3, 0.1]);
        const v1 = s.eave - 0.08;
        this.g.beam([0, this.under(e, n.level.g, 0) - 0.01, 0], [v1 * cot, this.under(e, n.level.g, v1) - 0.01, v1], family === 'old' ? 0.09 : family === 'dside' ? 0.13 : 0.18, family === 'old' ? 0.14 : family === 'dside' ? 0.2 : 0.26, wood);
      }
    });
    // a lamp over every joint
    const e = arms[0].edge;
    this.use(e);
    for (const q of [this.g, this.d, this.f]) q.frame(n.x, n.z, 1, 0);
    const y = this.under(e, n.level.g, 0) - (e.style.family === 'old' ? 0.35 : 0.5);
    if (e.style.family === 'dside') {
      // the D side hangs lanterns, at its corners too
      this.hang({ a: n, dx: 1, dz: 0 } as unknown as Edge, 0, 0, this.under(e, n.level.g, 0), 0.55, 0.7);
    } else {
      this.d.box(-0.04, 0.04, y, y + 0.3, -0.02, 0.02, paint(L.metal, C.black), 'bt');
      this.d.box(-0.55, 0.55, y - 0.05, y, -0.05, 0.05, paint(L.lamp, C.tube), '');
      this.out.lamps.push({ x: n.x, y: y - 0.2, z: n.z, kind: 'tube' });
    }
    // ordinary paths that arrive at the joint get a small ramp
    for (const o of n.foreign) {
      const clash = arms.some((a) => Math.abs(Math.atan2(Math.sin(a.ang - o.ang), Math.cos(a.ang - o.ang))) < 0.6);
      if (clash) continue;
      const ux = Math.cos(o.ang);
      const uz = Math.sin(o.ang);
      this.apron(n.x + ux * e.style.floor, n.z + uz * e.style.floor, ux, uz, 2.4, n.level.y, paint(L.stone, C.floorOld));
    }
    if (e.style.family === 'link' && arms.length === 3) this.junctionSigns(n);
  }

  /** The green boards on the pillar where the library link, the Spine and the Computer Centre path meet. */
  private junctionSigns(n: WNode): void {
    const cc = n.arms.find((a) => a.edge.way === 'w362800552' && a.edge.b.kind === 'change');
    const sp = n.arms.find((a) => a.edge.way === 'w1257351317');
    if (!cc || !sp) return;
    // the pillar in the angle between the two arms (cc is the next arm after the Spine, turning right)
    const theta = (cc.ang - sp.ang + Math.PI * 2) % (Math.PI * 2);
    const s = sp.edge.style;
    const t = s.post / Math.tan(theta / 2);
    const c = Math.cos(sp.ang);
    const q = Math.sin(sp.ang);
    const px = n.x + c * t - q * s.post;
    const pz = n.z + q * t + c * s.post;
    const y = n.level.y + 1.95;
    const w = 0.205;
    // face looking back at the junction (west): its right-hand side points to the Computer Centre
    const W: [number, number] = [-c, -q];
    const put = (k: 'cc' | 'tlc' | 'adm' | 'nab' | 'dh' | 'dmess', f: [number, number], yy: number) => this.signs.d.add(k, px + f[0] * w, yy, pz + f[1] * w, f[0], f[1]);
    put('cc', W, y);
    put('tlc', W, y - 0.155);
    put('adm', W, y - 0.285);
    // walkers coming up from the Computer Centre look north: the boards for NAB and the hostels stand across the way
    const ox = n.x - c * 0 + q * s.post;
    const oz = n.z - c * s.post;
    const S: [number, number] = [-q, c];
    this.signs.d.add('nab', ox + S[0] * w, y, oz + S[1] * w, S[0], S[1]);
    this.signs.d.add('dh', ox + S[0] * w, y - 0.1, oz + S[1] * w, S[0], S[1]);
    this.signs.d.add('dmess', ox + S[0] * w, y - 0.2, oz + S[1] * w, S[0], S[1]);
    this.signs.d.add('poster', px + W[0] * w, y - 0.62, pz + W[1] * w, W[0], W[1]);
  }

  // ------------------------------------------------------------------ the twin gateways over the road

  private portal(n: WNode): void {
    const arm = n.arms[0];
    const e0 = arm.edge;
    this.use(e0);
    const road = this.game.campus.json.roads.find((r) => r.covered && !r.foot && r.pts.some((p) => Math.hypot(p[0] - n.x, p[1] - n.z) < 0.5));
    if (!road) return;
    const p0 = road.pts[0];
    const p1 = road.pts[road.pts.length - 1];
    const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const rx = (p1[0] - p0[0]) / l;
    const rz = (p1[1] - p0[1]) / l;
    // local frame: t along the road, v across it
    const fr = { a: { x: n.x, z: n.z, level: n.level }, dx: rx, dz: rz } as unknown as Edge;
    for (const q of [this.g, this.d, this.f]) q.frame(n.x, n.z, rx, rz);
    const { g, d, f } = this;
    const { across: W, along: A, kerb: K } = PORTAL;
    // the map leaves covered roads out of the painted ground, so the carriageway under the arch is drawn here
    const half = Math.min(road.width / 2 + 0.2, K);
    const tar = paint(L.rough, 0x6b6865);
    const reachT = l / 2 + 1.2;
    const mid = [(p0[0] + p1[0]) / 2 - n.x, (p0[1] + p1[1]) / 2 - n.z];
    const tm = mid[0] * rx + mid[1] * rz;
    const roadY = (t: number, v: number) => {
      const [x, z] = world(fr, t, v);
      return this.game.campus.heightAt(x, z) + 0.035;
    };
    const nt = Math.ceil((2 * reachT) / 0.75);
    for (let i = 0; i < nt; i++) {
      const a = tm - reachT + (2 * reachT * i) / nt;
      const b = tm - reachT + (2 * reachT * (i + 1)) / nt;
      for (let j = 0; j < 8; j++) {
        const u = -half + (2 * half * j) / 8;
        const w = -half + (2 * half * (j + 1)) / 8;
        g.quad([a, roadY(a, w), w], [b, roadY(b, w), w], [b, roadY(b, u), u], [a, roadY(a, u), u], tar);
      }
    }
    const wall = paint(L.plain, C.portal, [0.03, 0.12, 0.03]);
    const inside = paint(L.plain, 0xe2cdb8, [0.05, 0.16, 0.08]);
    const th = 0.45;
    const base = this.game.campus.heightAt(n.x, n.z);
    const eave = base + 4.9;
    const pitch = 0.36;
    const roofY = (v: number) => eave + pitch * (W - Math.abs(v));

    // openings: the segmental road arch and a narrow arch for walkers on each side
    const arches = [
      { c: 0, h: 3.95, spring: 3.5, rise: 1.0 },
      { c: 5.55, h: 0.85, spring: 2.45, rise: 0.5 },
      { c: -5.55, h: 0.85, spring: 2.45, rise: 0.5 },
    ];
    const cuts = new Set<number>([-W, W, 0]);
    for (const a of arches) for (let i = 0; i <= 10; i++) cuts.add(+(a.c - a.h + (2 * a.h * i) / 10).toFixed(4));
    const vs = [...cuts].sort((a, b) => a - b);
    const open = (v: number) => arches.find((a) => Math.abs(v - a.c) < a.h - 1e-3);
    const lo = base - 1.2;
    for (const end of [-1, 1]) {
      const t0 = end * A - th / 2;
      const t1 = end * A + th / 2;
      for (let i = 0; i < vs.length - 1; i++) {
        const v0 = vs[i];
        const v1 = vs[i + 1];
        const a = open((v0 + v1) / 2);
        const oy = (v: number) => (a ? base + a.spring + a.rise * Math.sqrt(Math.max(0, 1 - ((v - a.c) / a.h) ** 2)) : lo);
        const y0 = oy(v0);
        const y1 = oy(v1);
        g.quad([t1, y1, v1], [t1, y0, v0], [t1, roofY(v0) + 0.25, v0], [t1, roofY(v1) + 0.25, v1], wall);
        g.quad([t0, y0, v0], [t0, y1, v1], [t0, roofY(v1) + 0.25, v1], [t0, roofY(v0) + 0.25, v0], wall);
        // from afar the wall is solid above the road arch
        if (end > 0) f.quad([t1, y1, v1], [t1, y0, v0], [t1, roofY(v0) + 0.25, v0], [t1, roofY(v1) + 0.25, v1], wall);
        else f.quad([t0, y0, v0], [t0, y1, v1], [t0, roofY(v1) + 0.25, v1], [t0, roofY(v0) + 0.25, v0], wall);
        if (a) g.quad([t0, y0, v0], [t1, y0, v0], [t1, y1, v1], [t0, y1, v1], inside);
        g.quad([t0, roofY(v1) + 0.25, v1], [t1, roofY(v1) + 0.25, v1], [t1, roofY(v0) + 0.25, v0], [t0, roofY(v0) + 0.25, v0], wall);
      }
      // jambs of the openings
      for (const a of arches) {
        for (const s of [-1, 1]) {
          const v = a.c + s * a.h;
          const y = base + a.spring;
          if (s > 0) g.quad([t1, lo, v], [t0, lo, v], [t0, y, v], [t1, y, v], inside);
          else g.quad([t0, lo, v], [t1, lo, v], [t1, y, v], [t0, y, v], inside);
        }
      }
      for (const [a, b] of [[-W, -6.4], [-4.7, -3.95], [3.95, 4.7], [6.4, W]]) this.solid(fr, t0, t1, lo, eave, a, b);
      this.solid(fr, t0, t1, base + 4.5, eave + 1, -W, W);
      for (const s of [-1, 1]) this.solid(fr, t0, t1, base + 2.95, eave, Math.min(s * 4.7, s * 6.4), Math.max(s * 4.7, s * 6.4));
    }

    // side walls with the walkway's own opening
    for (const s of [-1, 1]) {
      const v0 = Math.min(s * W, s * (W - 0.35));
      const v1 = Math.max(s * W, s * (W - 0.35));
      const gate = 2.05;
      const headY = base + 2.85;
      g.box(-A, -gate, lo, eave + 0.1, v0, v1, wall, 'bt');
      g.box(gate, A, lo, eave + 0.1, v0, v1, wall, 'bt');
      g.box(-gate, gate, headY, eave + 0.1, v0, v1, wall, 'tse');
      f.quad(...(s > 0 ? ([[-A, headY, v1], [A, headY, v1], [A, eave, v1], [-A, eave, v1]] as [P3, P3, P3, P3]) : ([[A, headY, v0], [-A, headY, v0], [-A, eave, v0], [A, eave, v0]] as [P3, P3, P3, P3])), wall);
      this.solid(fr, -A, -gate, lo, eave, v0, v1);
      this.solid(fr, gate, A, lo, eave, v0, v1);
      this.solid(fr, -gate, gate, headY, eave, v0, v1);

      // raised pavement between that opening and the kerb, level with the walkway outside
      const outDir = [-rz * s, rx * s];
      const mate = n.arms.find((q) => Math.cos(q.ang) * outDir[0] + Math.sin(q.ang) * outDir[1] > 0) ?? arm;
      const y = mate.start ? mate.edge.bays[0].f0 : mate.edge.bays[mate.edge.bays.length - 1].f1;
      const pave = paint(L.stone, C.floorOld, [0.02, 0.2, 0.03]);
      const kv = s * K;
      const ov = s * (W + 0.25);
      this.sheet(g, true, [-A - 0.3, y, kv], [A + 0.3, y, kv], [A + 0.3, y, ov], [-A - 0.3, y, ov], pave);
      const kerb = paint(L.rough, 0x8a7f72);
      if (s > 0) g.quad([A + 0.3, lo, kv], [-A - 0.3, lo, kv], [-A - 0.3, y, kv], [A + 0.3, y, kv], kerb);
      else g.quad([-A - 0.3, lo, kv], [A + 0.3, lo, kv], [A + 0.3, y, kv], [-A - 0.3, y, kv], kerb);
      for (const q of [-1, 1]) {
        const t = q * (A + 0.3);
        const a = Math.min(kv, ov);
        const b = Math.max(kv, ov);
        if (q > 0) g.quad([t, lo, b], [t, lo, a], [t, y, a], [t, y, b], kerb);
        else g.quad([t, lo, a], [t, lo, b], [t, y, b], [t, y, a], kerb);
      }
      this.slab(fr, -A - 0.3, y, A + 0.3, y, Math.min(kv, ov), Math.max(kv, ov));
      // dropped kerb in the walking line, and ramps out of the narrow arches
      const [wx, wz] = world(fr, 0, kv);
      const e1 = this.e;
      this.e = fr;
      this.apron(wx, wz, rz * s, -rx * s, 3, y, pave);
      for (const q of [-1, 1]) {
        const [ax, az] = world(fr, q * (A + 0.3), s * 5.55);
        this.apron(ax, az, rx * q, rz * q, 1.8, y, pave);
      }
      this.e = e1;
      for (const w of [this.g, this.d, this.f]) w.frame(n.x, n.z, rx, rz);

      // roof plane
      const over = 0.35;
      const vo = s * (W + over);
      const up = 0.22;
      const T0 = -A - 0.05;
      const T1 = A + 0.05;
      const uv: [number, number][] = [[T0, 0], [T1, 0], [T1, (W + over) * 1.06], [T0, (W + over) * 1.06]];
      const R: P3[] = [[T0, roofY(0) + up, 0], [T1, roofY(0) + up, 0], [T1, roofY(vo) + up, vo], [T0, roofY(vo) + up, vo]];
      this.sheet(g, true, R[0], R[1], R[2], R[3], paint(L.tile, 0xb9806c), uv);
      this.sheet(f, true, R[0], R[1], R[2], R[3], paint(L.tile, 0xb9806c), uv);
      const U = R.map((q) => [q[0], q[1] - 0.2, q[2]] as P3);
      this.sheet(g, false, U[0], U[1], U[2], U[3], inside);
      if (s > 0) g.quad(U[3], U[2], R[2], R[3], wall);
      else g.quad(U[2], U[3], R[3], R[2], wall);
      const wp = (q: P3) => {
        const [x, z] = world(fr, q[0], q[2]);
        return [x, q[1], z];
      };
      this.soup.quad(wp(U[0]), wp(U[1]), wp(U[2]), wp(U[3]));

      // slatted bench and the stencil on the pillars
      const bt = -3.2;
      const bv = s * (W - 0.75);
      const wood = paint(L.plain, 0x4a3426);
      for (let q = 0; q < 4; q++) d.box(bt - 0.75, bt + 0.75, y + 0.42, y + 0.45, bv - 0.2 + q * 0.105, bv - 0.12 + q * 0.105, wood, '');
      for (let q = 0; q < 3; q++) d.box(bt - 0.75, bt + 0.75, y + 0.55 + q * 0.12, y + 0.63 + q * 0.12, bv + s * 0.24 - 0.015, bv + s * 0.24 + 0.015, wood, '');
      for (const q of [-0.62, 0.62]) d.box(bt + q - 0.025, bt + q + 0.025, y, y + 0.86, bv + s * 0.27 - 0.025, bv + s * 0.27 + 0.025, paint(L.metal, C.black), 'b');
      for (const q of [-0.62, 0.62]) d.box(bt + q - 0.025, bt + q + 0.025, y, y + 0.42, bv - s * 0.18 - 0.025, bv - s * 0.18 + 0.025, paint(L.metal, C.black), 'b');
      this.solid(fr, bt - 0.75, bt + 0.75, y, y + 0.46, bv - 0.24, bv + 0.24);
      this.addBench(fr, bt, bv, s, 1.5, 0.45, y);
      const [qx, qz] = world(fr, A + th / 2 + 0.004, s * 4.32);
      this.signs.ac.add(s > 0 ? 'parkL' : 'parkR', qx, base + 1.7, qz, rx, rz, 0, 0.6);
      const [q2x, q2z] = world(fr, -A - th / 2 - 0.004, s * 4.32);
      this.signs.ac.add(s > 0 ? 'parkR' : 'parkL', q2x, base + 1.7, q2z, -rx, -rz, 0, 0.6);
    }
    // tube lights under the vault
    for (const v of [-5.5, 0, 5.5]) {
      const y = v === 0 ? roofY(0) - 0.2 : base + 3.6;
      d.box(-0.6, 0.6, y - 0.05, y, v - 0.04, v + 0.04, paint(L.lamp, C.tube), '');
      const [x, z] = world(fr, 0, v);
      this.out.lamps.push({ x, y: y - 0.4, z, kind: 'tube' });
    }
  }
}

/** Floor line of a bay: a gentle ramp, or level ground with a short flight at the lower end. */
export function profile(b: Bay): [number, number][] {
  const dh = b.f1 - b.f0;
  const len = b.t1 - b.t0;
  if (Math.abs(dh) <= Math.max(0.16, 0.06 * len)) return [[b.t0, b.f0], [b.t1, b.f1]];
  const run = Math.min(len, Math.max(2, Math.ceil(Math.abs(dh) / 0.165)) * 0.32);
  if (len - run < 0.15) return [[b.t0, b.f0], [b.t1, b.f1]];
  // steps sit where the ground starts to climb, so the slab never dips under it
  return dh > 0 ? [[b.t0, b.f0], [b.t0 + run, b.f1], [b.t1, b.f1]] : [[b.t0, b.f0], [b.t1 - run, b.f0], [b.t1, b.f1]];
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
