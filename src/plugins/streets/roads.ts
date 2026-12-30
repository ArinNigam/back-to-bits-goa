// Everything flat or low on the roads: kerb stones, drain mouths, manholes, zebra crossings, stop lines
// and speed breakers. Written into map tiles so only the tiles around the camera are drawn.
import type { Game } from '../../core/game';
import type { Road } from '../../world/campus';
import { RAPIER, WORLD_GROUPS } from '../../physics/physics';
import { Geo, type P3 } from './geo';
import { Line, VEHICLE, type Site } from './site';

/** Avenue (both carriageways), the roads around the central lawns and the cross road. */
export const AVENUE_IN = 'w274058595';
export const AVENUE_OUT = 'w359871143';
export const LAWN_A = 'w359871145';
export const LAWN_C = 'w274058596';
export const CROSS = 'w346559960';
export const C_ROAD = 'w346559962';
export const PLAZA_LOOP = 'w362800528';
export const SMOKERS = 'w362814378';
export const LOVERS = 'w346559957';

/** no kerb: the paved plaza loop, the two boundary lanes, tracks and the highway side */
const NO_KERB = new Set([PLAZA_LOOP, SMOKERS, LOVERS]);
/** old gate roundabout and its slip roads: black and white paint (visual_style.md, kerbs) */
const PAINTED = new Set(['w274058591', 'w274058592', 'w274058593']);
/** white-grey kerbs near Domino's */
const PALE = new Set(['w1077605598', 'w1061961423']);

const TILE = 72;
const KERB_H = 0.14;
const KERB_W = 0.17;

export class Tiles {
  readonly map = new Map<string, Geo>();
  get(x: number, z: number): Geo {
    const k = `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`;
    let g = this.map.get(k);
    if (!g) this.map.set(k, (g = new Geo()));
    return g;
  }
}

const o = { x: 0, z: 0, dx: 0, dz: 0 };

export function insideRoads(game: Game): Road[] {
  return game.campus.json.roads.filter((r) => {
    if (!VEHICLE.has(r.kind) || r.covered || r.kind === 'trunk') return false;
    const m = r.pts[Math.floor(r.pts.length / 2)];
    return r.pts.some((p) => game.boundary.contains(p[0], p[1])) && Math.abs(m[0]) < 900;
  });
}

export function* buildKerbs(game: Game, site: Site, tiles: Tiles, roads: Road[]): Generator<void> {
  for (const road of roads) {
    if (NO_KERB.has(road.id)) continue;
    const line = new Line(road);
    const painted = PAINTED.has(road.id);
    const step = painted ? 0.75 : 1;
    // stations: regular steps plus every bend
    const st: number[] = [];
    const n = Math.max(1, Math.round(line.len / step));
    for (let i = 0; i <= n; i++) st.push((line.len * i) / n);
    const pts = st.map((s) => {
      line.at(Math.max(0, s - 0.4), o);
      const ax = o.dx;
      const az = o.dz;
      line.at(Math.min(line.len, s + 0.4), o);
      const l = Math.hypot(ax + o.dx, az + o.dz) || 1;
      const dx = (ax + o.dx) / l;
      const dz = (az + o.dz) / l;
      line.at(s, o);
      const k = 1 / Math.max(0.6, l / 2);
      return { x: o.x, z: o.z, nx: -dz * k, nz: dx * k };
    });
    for (const side of [1, -1]) {
      const off = line.half + 0.04;
      const ok = pts.map((p) => {
        const x = p.x + p.nx * side * (off + KERB_W / 2);
        const z = p.z + p.nz * side * (off + KERB_W / 2);
        if (!game.boundary.contains(x, z)) return false;
        const m = site.measure(x, z, road.id);
        return m.road > 0.12 && m.foot > 0.1 && m.covered > 1.1 && m.wall > 0.35;
      });
      let i = 0;
      while (i < pts.length - 1) {
        if (!ok[i] || !ok[i + 1]) {
          i++;
          continue;
        }
        // one stone per metre; on straight, even ground up to three share a quad
        let j = i + 1;
        if (!painted) {
          while (j < pts.length - 1 && j - i < 3 && ok[j + 1] && Math.abs(pts[j].nx - pts[i].nx) + Math.abs(pts[j].nz - pts[i].nz) < 0.02) j++;
        }
        const a = pts[i];
        const b = pts[j];
        const g = tiles.get(a.x, a.z);
        const h = ((i * 7919 + road.nodes[0]) % 17) / 17;
        if (painted) g.color(i % 2 ? '#e9e5da' : '#1d1c1b');
        else if (PALE.has(road.id)) g.color('#b9b4a8', 0.9 + h * 0.16);
        else g.color('#5c4b3f', 0.86 + h * 0.3);
        const P = (p: typeof a, d: number, y: number): P3 => {
          const x = p.x + p.nx * side * d;
          const z = p.z + p.nz * side * d;
          return [x, site.h(x, z) + y, z];
        };
        const q = (p: P3, r: P3, s: P3, t: P3) => (side > 0 ? g.quad(p, r, s, t) : g.quad(r, p, t, s));
        q(P(a, off, -0.06), P(b, off, -0.06), P(b, off + 0.02, KERB_H), P(a, off + 0.02, KERB_H));
        q(P(a, off + 0.02, KERB_H), P(b, off + 0.02, KERB_H), P(b, off + KERB_W, KERB_H), P(a, off + KERB_W, KERB_H));
        q(P(b, off + KERB_W, -0.06), P(a, off + KERB_W, -0.06), P(a, off + KERB_W, KERB_H), P(b, off + KERB_W, KERB_H));
        // drain mouth in the kerb face with its grating on the road
        if (!painted && j - i >= 2 && i % 27 < 3 && side > 0) {
          const m = { x: a.x + (b.x - a.x) * 0.3, z: a.z + (b.z - a.z) * 0.3, nx: a.nx, nz: a.nz };
          const e = { x: a.x + (b.x - a.x) * 0.55, z: a.z + (b.z - a.z) * 0.55, nx: a.nx, nz: a.nz };
          g.color('#0b0a09');
          q(P(m, off - 0.008, 0.0), P(e, off - 0.008, 0.0), P(e, off + 0.008, 0.095), P(m, off + 0.008, 0.095));
          grate(g, site, (m.x + e.x) / 2 + a.nx * side * (off - 0.22), (m.z + e.z) / 2 + a.nz * side * (off - 0.22), -a.nz, a.nx);
        }
        i = j;
      }
    }
    yield;
  }
}

/** a flat patch following the ground; u = along (ax, az), v = across to its right */
function patch(g: Geo, site: Site, x: number, z: number, ax: number, az: number, u0: number, u1: number, v0: number, v1: number, y = 0.022): void {
  const P = (u: number, v: number): P3 => {
    const px = x + ax * u - az * v;
    const pz = z + az * u + ax * v;
    return [px, site.h(px, pz) + y, pz];
  };
  const n = Math.max(1, Math.ceil((v1 - v0) / 1.5));
  for (let i = 0; i < n; i++) {
    const a = v0 + ((v1 - v0) * i) / n;
    const b = v0 + ((v1 - v0) * (i + 1)) / n;
    g.quad(P(u0, b), P(u1, b), P(u1, a), P(u0, a));
  }
}

function grate(g: Geo, site: Site, x: number, z: number, ax: number, az: number): void {
  g.color('#2a2826');
  patch(g, site, x, z, ax, az, -0.32, 0.32, -0.17, 0.17, 0.018);
  g.color('#77716a');
  for (let i = -3; i <= 3; i++) patch(g, site, x, z, ax, az, i * 0.09 - 0.02, i * 0.09 + 0.02, -0.15, 0.15, 0.028);
}

export function manholes(site: Site, tiles: Tiles, roads: Road[]): void {
  for (const r of roads) {
    if (PAINTED.has(r.id) || r.id === LOVERS) continue;
    const line = new Line(r);
    for (let s = 22 + (r.nodes[0] % 17); s < line.len - 10; s += 63) {
      line.at(s, o);
      const x = o.x - o.dz * 0.95;
      const z = o.z + o.dx * 0.95;
      const g = tiles.get(x, z);
      g.color('#8b857c');
      patch(g, site, x, z, o.dx, o.dz, -0.45, 0.45, -0.45, 0.45, 0.016);
      g.color('#38342f');
      const y = site.h(x, z) + 0.026;
      const c = g.vert(x, y, z, 0, 1, 0, 0, 0);
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const px = x + Math.cos(a) * 0.33;
        const pz = z + Math.sin(a) * 0.33;
        g.vert(px, site.h(px, pz) + 0.026, pz, 0, 1, 0, px, pz);
      }
      for (let i = 0; i < 12; i++) g.tri(c, c + i + 2, c + i + 1);
      g.color('#57514a');
      for (let i = -2; i <= 2; i++) patch(g, site, x, z, o.dx, o.dz, i * 0.1 - 0.015, i * 0.1 + 0.015, -0.2, 0.2, 0.033);
    }
  }
}

/** nearest road line and distance along it for a rough map position */
export function snap(roads: Road[], x: number, z: number): { line: Line; s: number } {
  let best = { line: new Line(roads[0]), s: 0 };
  let bd = Infinity;
  for (const r of roads) {
    const l = new Line(r);
    const p = l.project(x, z);
    if (p.d < bd) {
      bd = p.d;
      best = { line: l, s: p.s };
    }
  }
  return best;
}

export function zebra(site: Site, tiles: Tiles, roads: Road[], x: number, z: number): void {
  const { line, s } = snap(roads, x, z);
  line.at(s, o);
  const w = line.half - 0.25;
  const n = Math.floor((w * 2 + 0.4) / 0.85);
  const g = tiles.get(o.x, o.z);
  g.color('#d8d4c8');
  for (let i = 0; i < n; i++) {
    const v = -w + (i * (w * 2 - 0.45)) / (n - 1);
    patch(g, site, o.x, o.z, o.dx, o.dz, -1.3, 0, v, v + 0.45);
    patch(g, site, o.x, o.z, o.dx, o.dz, 0, 1.3, v, v + 0.45);
  }
}

/** Broken white line across the mouth of a side road. `end` = which end of the road joins the bigger one. */
export function giveWay(site: Site, tiles: Tiles, road: Road, end: 'start' | 'end', back = 3.6, solid = false): void {
  const line = new Line(road);
  const s = end === 'start' ? back : line.len - back;
  if (s < 0 || s > line.len) return;
  line.at(s, o);
  const w = line.half - 0.2;
  const g = tiles.get(o.x, o.z);
  g.color('#d4d0c4');
  if (solid) patch(g, site, o.x, o.z, o.dx, o.dz, -0.15, 0.15, -w, w);
  else for (let v = -w; v < w - 0.3; v += 0.95) patch(g, site, o.x, o.z, o.dx, o.dz, -0.12, 0.12, v, Math.min(w, v + 0.55));
}

/** Low rounded hump with yellow bands, and a matching ramp collider. */
export function speedBreaker(game: Game, site: Site, tiles: Tiles, roads: Road[], x: number, z: number): { x: number; z: number } {
  const { line, s } = snap(roads, x, z);
  line.at(s, o);
  const w = line.half - 0.12;
  const L = 0.95;
  const H = 0.075;
  const prof: [number, number][] = [[-L, -0.015], [-0.6, 0.042], [-0.25, H], [0.25, H], [0.6, 0.042], [L, -0.015]];
  const g = tiles.get(o.x, o.z);
  const bands = Math.max(6, Math.round((w * 2) / 0.5));
  const P = (u: number, y: number, v: number): P3 => {
    const px = o.x + o.dx * u - o.dz * v;
    const pz = o.z + o.dz * u + o.dx * v;
    return [px, site.h(px, pz) + y, pz];
  };
  for (let b = 0; b < bands; b++) {
    const v0 = -w + (2 * w * b) / bands;
    const v1 = -w + (2 * w * (b + 1)) / bands;
    g.color(b % 2 ? '#d8a514' : '#2b2927');
    for (let i = 0; i < prof.length - 1; i++) {
      const [u0, y0] = prof[i];
      const [u1, y1] = prof[i + 1];
      g.quad(P(u0, y0 + 0.02, v1), P(u1, y1 + 0.02, v1), P(u1, y1 + 0.02, v0), P(u0, y0 + 0.02, v0));
    }
  }
  const hull: number[] = [];
  for (const v of [-w, w]) for (const [u, y] of [[-L, -0.1], [-L, 0], [-0.25, H], [0.25, H], [L, 0], [L, -0.1]]) hull.push(...P(u, y + 0.01, v));
  const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(hull));
  if (desc) game.physics.world.createCollider(desc.setCollisionGroups(WORLD_GROUPS).setFriction(0.9), game.physics.fixed);
  return { x: o.x, z: o.z };
}

/** Low edging along a polyline (garden beds, the laterite wall by the topiary). */
export function edging(site: Site, tiles: Tiles, pts: [number, number][], h: number, w: number, color: string, closed = false): void {
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.ceil(len / 2));
    const dx = (b[0] - a[0]) / len;
    const dz = (b[1] - a[1]) / len;
    for (let j = 0; j < k; j++) {
      const P = (t: number, v: number, y: number): P3 => {
        const x = a[0] + dx * len * t - dz * v;
        const z = a[1] + dz * len * t + dx * v;
        return [x, site.h(x, z) + y, z];
      };
      const t0 = j / k;
      const t1 = (j + 1) / k;
      const m = P((t0 + t1) / 2, 0, 0);
      const q = site.measure(m[0], m[2]);
      if (q.foot < 0.2 || q.road < 0.3 || q.covered < 1 || q.wall < 0.4) continue;
      const g = tiles.get(m[0], m[2]);
      g.color(color, 0.88 + (((i * 31 + j * 17) % 13) / 13) * 0.26);
      g.quad(P(t0, w / 2, -0.05), P(t1, w / 2, -0.05), P(t1, w / 2, h), P(t0, w / 2, h));
      g.quad(P(t1, -w / 2, -0.05), P(t0, -w / 2, -0.05), P(t0, -w / 2, h), P(t1, -w / 2, h));
      g.quad(P(t0, w / 2, h), P(t1, w / 2, h), P(t1, -w / 2, h), P(t0, -w / 2, h));
    }
  }
}
