// Campus limits. Three independent layers keep the player in:
//  1. an exact limit worked out from the polygon itself, applied to every step the player takes
//     (no physics engine involved, so no speed, corner or rounding error can get past it);
//  2. tall invisible walls along the allowed polygon (campus + the gate forecourt up to the highway edge),
//     which are what balls and other loose things bounce off;
//  3. a containment check every physics step that puts the player back if they are ever found outside.
// Plus the visible compound wall.
import * as THREE from 'three';
import type { Game, System } from '../core/game';
import type { Campus, XZ } from './campus';
import { distanceToRing, pointInPolygon, ringArea, ringBounds } from './campus';
import { BOUNDARY_GROUPS } from '../physics/physics';
import { makeConcreteTexture } from './textures';

export const BOUNDARY_TOAST = 'Campus ke bahar nahi ja sakte 🙂';

/** The edge nearest to a point: the closest point on it and that edge's outward normal. */
interface Edge {
  x: number;
  z: number;
  nx: number;
  nz: number;
  d: number;
}

/** A circle known to be clear of the edge, so that most steps need no geometry at all. */
export interface ClearZone {
  x: number;
  z: number;
  r: number;
  margin: number;
}

/** Drop repeated points: the source polygon has many, and a zero-length side has no direction. */
function cleanRing(ring: XZ[], minLen = 0.05): XZ[] {
  const out: XZ[] = [];
  for (const p of ring) {
    const q = out[out.length - 1];
    if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) < minLen) continue;
    out.push(p);
  }
  while (out.length > 3 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < minLen) out.pop();
  return out;
}

export class Boundary implements System {
  readonly outer: XZ[];
  readonly holes: XZ[][];
  readonly group = new THREE.Group();
  /** last position known to be safely inside (feet) */
  readonly lastSafe = new THREE.Vector3();
  /** how many times the containment check had to step in (should stay 0; tests read this) */
  breaches = 0;
  /** how many steps the exact limit had to correct, and the largest correction in metres (diagnostics, tests) */
  limitHits = 0;
  limitMax = 0;
  /** tests switch the exact limit off to measure the wall colliders on their own */
  limitOn = true;
  private toastCooldown = 0;
  private near = { x: 0, z: 0, i: 0 };
  private hasSafe = false;
  private rings: XZ[][];
  private edge: Edge = { x: 0, z: 0, nx: 0, nz: 0, d: 0 };
  private clear: ClearZone = { x: 0, z: 0, r: 0, margin: -1 };
  private hooked = false;

  constructor(
    private game: Game,
    private campus: Campus,
  ) {
    const j = campus.json;
    // wind so that (-dz, dx) is the outward normal
    this.outer = cleanRing(ringArea(j.play) > 0 ? j.play.slice().reverse() : j.play);
    this.holes = j.playHoles.map((h) => cleanRing(ringArea(h) < 0 ? h.slice().reverse() : h));
    this.rings = [this.outer, ...this.holes];
    this.buildColliders(this.outer, 2);
    for (const h of this.holes) {
      // a wall inside a hole must not come out of its far side
      const bb = ringBounds(h);
      this.buildColliders(h, Math.min(2, 0.45 * Math.min(bb.maxX - bb.minX, bb.maxZ - bb.minZ)));
    }
    this.buildCompoundWall();
    game.scene.add(this.group);
  }

  /**
   * Invisible walls, their inner faces on the polygon. Built from short pieces of moderate height:
   * the physics engine's shape sweeps lose accuracy against very large boxes (one 320 m slab let a
   * fast capsule through now and then).
   */
  private buildColliders(ring: XZ[], t: number): void {
    const PIECE = 12;
    const n = ring.length;
    const hAt = (x: number, z: number) => this.campus.heightAt(x, z);
    for (let i = 0; i < n; i++) {
      const p0 = ring[(i + n - 1) % n];
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const p3 = ring[(i + 2) % n];
      let dx = b[0] - a[0];
      let dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.02) continue;
      dx /= len;
      dz /= len;
      const nx = -dz;
      const nz = dx;
      // extend past convex corners so adjacent walls overlap and the corner is sealed with real thickness
      const convexA = (a[0] - p0[0]) * dz - (a[1] - p0[1]) * dx < 0;
      const convexB = dx * (p3[1] - b[1]) - dz * (p3[0] - b[0]) < 0;
      const s0 = convexA ? -t : 0;
      const s1 = len + (convexB ? t : 0);
      const count = Math.max(1, Math.ceil((s1 - s0) / PIECE));
      for (let k = 0; k < count; k++) {
        const u0 = s0 + ((s1 - s0) * k) / count;
        const u1 = s0 + ((s1 - s0) * (k + 1)) / count;
        const x0 = a[0] + dx * u0;
        const z0 = a[1] + dz * u0;
        const x1 = a[0] + dx * u1;
        const z1 = a[1] + dz * u1;
        const g0 = hAt(x0, z0);
        const g1 = hAt(x1, z1);
        const gm = hAt((x0 + x1) / 2, (z0 + z1) / 2);
        const lo = Math.min(g0, g1, gm) - 10;
        const hi = Math.max(g0, g1, gm) + 45;
        const ox = nx * (t / 2);
        const oz = nz * (t / 2);
        this.game.physics.addWall(x0 + ox, z0 + oz, x1 + ox, z1 + oz, lo, hi, t, BOUNDARY_GROUPS);
      }
    }
  }

  contains(x: number, z: number): boolean {
    return pointInPolygon(x, z, this.outer, this.holes);
  }

  /** Distance to the nearest boundary edge (always positive). */
  distance(x: number, z: number): number {
    let d = distanceToRing(x, z, this.outer, this.near);
    for (const h of this.holes) d = Math.min(d, distanceToRing(x, z, h));
    return d;
  }

  /** The nearest edge of the outer ring or of a hole, with its outward normal. */
  private nearestEdge(x: number, z: number, out: Edge): Edge {
    let best = Infinity;
    const near = this.near;
    for (const ring of this.rings) {
      const d = distanceToRing(x, z, ring, near);
      if (d >= best) continue;
      best = d;
      const a = ring[near.i];
      const b = ring[(near.i + 1) % ring.length];
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const len = Math.hypot(ex, ez) || 1;
      out.x = near.x;
      out.z = near.z;
      out.nx = -ez / len;
      out.nz = ex / len;
    }
    out.d = best;
    return out;
  }

  /** How far along the step from A to B the path first meets an edge (0..1), or 1 if it never does. */
  private firstCrossing(ax: number, az: number, bx: number, bz: number): number {
    const rx = bx - ax;
    const rz = bz - az;
    let best = 1;
    for (const ring of this.rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const px = ring[j][0];
        const pz = ring[j][1];
        const sx = ring[i][0] - px;
        const sz = ring[i][1] - pz;
        const den = rx * sz - rz * sx;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((px - ax) * sz - (pz - az) * sx) / den;
        const u = ((px - ax) * rz - (pz - az) * rx) / den;
        if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
      }
    }
    return best;
  }

  /**
   * The exact limit. Keeps a point inside the allowed area and at least `margin` from its edge, by
   * plain geometry on the polygon: nothing here can be tunnelled through or squeezed past.
   * `p` is where a step wants to end (corrected in place), (fromX, fromZ) where it began.
   * Returns true when it had to change anything. Anything that moves the player or a vehicle
   * the player rides should pass its steps through this.
   */
  confine(p: { x: number; z: number }, fromX: number, fromZ: number, margin: number, zone: ClearZone = this.clear): boolean {
    // nearly every step is nowhere near the edge: the last check cleared a whole circle
    const cx = p.x - zone.x;
    const cz = p.z - zone.z;
    if (zone.margin === margin && cx * cx + cz * cz < zone.r * zone.r) return false;
    const tol = 0.004;
    const e = this.edge;
    let x = p.x;
    let z = p.z;
    let inside = this.contains(x, z);
    this.nearestEdge(x, z, e);
    if (inside && e.d >= margin - tol) {
      zone.x = x;
      zone.z = z;
      zone.r = e.d - margin;
      zone.margin = margin;
      return false;
    }
    zone.margin = -1;
    // went clean across the edge in one step (absurd speeds only): work from where the path met it
    if (!inside) {
      const t = this.firstCrossing(fromX, fromZ, x, z);
      if (t < 1) {
        x = fromX + (x - fromX) * t;
        z = fromZ + (z - fromZ) * t;
      }
    }
    // step back to `margin` on the inner side of the nearest edge; a tight corner takes a few rounds
    let ok = false;
    for (let it = 0; it < 8; it++) {
      inside = this.contains(x, z);
      this.nearestEdge(x, z, e);
      if (inside && e.d >= margin - tol * 0.5) {
        ok = true;
        break;
      }
      let ux = -e.nx;
      let uz = -e.nz;
      if (e.d > 1e-5) {
        ux = (x - e.x) / e.d;
        uz = (z - e.z) / e.d;
        if (!inside) {
          ux = -ux;
          uz = -uz;
        }
      }
      x = e.x + ux * margin;
      z = e.z + uz * margin;
    }
    if (!ok) {
      inside = this.contains(x, z);
      this.nearestEdge(x, z, e);
      if (!(inside && e.d >= margin - tol)) {
        // no luck in a very sharp corner: stay where the step began
        x = fromX;
        z = fromZ;
      }
    }
    const moved = Math.hypot(x - p.x, z - p.z);
    p.x = x;
    p.z = z;
    this.limitHits++;
    if (moved > this.limitMax) this.limitMax = moved;
    return true;
  }

  fixedUpdate(dt: number): void {
    const p = this.game.player;
    if (!p) return;
    if (!this.hooked) {
      // the mover rests this far from a wall (capsule radius + its skin), so the two layers agree
      const margin = p.body.radius + p.body.skin;
      p.body.limit = (pos, prev) => this.limitOn && this.confine(pos, prev.x, prev.z, margin);
      this.hooked = true;
    }
    const pos = p.body.position;
    this.toastCooldown -= dt;
    if (this.contains(pos.x, pos.z)) {
      const d = this.distance(pos.x, pos.z);
      if (d > 1.6 && p.body.grounded) {
        this.lastSafe.copy(pos);
        this.hasSafe = true;
      }
      // pushing against the edge: tell the player why they stopped
      if (d < 0.75 && p.wantsToMove && this.toastCooldown <= 0) {
        this.toastCooldown = 5;
        this.game.events.emit('boundaryHit', { x: pos.x, z: pos.z });
        this.game.events.emit('toast', { text: BOUNDARY_TOAST, kind: 'warn', ms: 2600 });
      }
      return;
    }
    // outside: should never happen with the walls in place, but never trust one layer
    this.breaches++;
    if (this.hasSafe) p.respawnAt(this.lastSafe.x, this.lastSafe.y + 0.05, this.lastSafe.z);
    else {
      const s = this.game.player.spawn;
      p.respawnAt(s.x, s.y, s.z);
    }
    if (this.toastCooldown <= 0) {
      this.toastCooldown = 3;
      this.game.events.emit('boundaryHit', { x: pos.x, z: pos.z });
      this.game.events.emit('toast', { text: BOUNDARY_TOAST, kind: 'warn', ms: 2600 });
    }
  }

  /** The visible wall: follows the campus polygon, leaving gaps where roads pass through. */
  private buildCompoundWall(): void {
    const j = this.campus.json;
    const ring = ringArea(j.campus) > 0 ? j.campus.slice().reverse() : j.campus;
    const gaps: { x: number; z: number; r: number }[] = [];
    // any vehicular road or footway that crosses the campus polygon makes an opening
    for (const r of j.roads) {
      if (r.kind === 'trunk') continue;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const a = r.pts[i];
        const b = r.pts[i + 1];
        const ia = pointInPolygon(a[0], a[1], ring);
        const ib = pointInPolygon(b[0], b[1], ring);
        if (ia !== ib) {
          const near = { x: 0, z: 0, i: 0 };
          const mx = (a[0] + b[0]) / 2;
          const mz = (a[1] + b[1]) / 2;
          distanceToRing(mx, mz, ring, near);
          gaps.push({ x: near.x, z: near.z, r: r.width / 2 + 1.2 });
        }
      }
    }
    const H = 2.3;
    const T = 0.34;
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const quad = (p: number[][], n: number[], u0: number, u1: number, v0: number, v1: number) => {
      const base = pos.length / 3;
      for (const q of p) {
        pos.push(q[0], q[1], q[2]);
        nor.push(n[0], n[1], n[2]);
      }
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const hAt = (x: number, z: number) => this.campus.heightAt(x, z);
    const n = ring.length;
    let run = 0;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.2) continue;
      const dx = (b[0] - a[0]) / len;
      const dz = (b[1] - a[1]) / len;
      const nx = -dz;
      const nz = dx;
      const steps = Math.max(1, Math.ceil(len / 4));
      for (let s = 0; s < steps; s++) {
        const t0 = (s / steps) * len;
        const t1 = ((s + 1) / steps) * len;
        const x0 = a[0] + dx * t0;
        const z0 = a[1] + dz * t0;
        const x1 = a[0] + dx * t1;
        const z1 = a[1] + dz * t1;
        const mx = (x0 + x1) / 2;
        const mz = (z0 + z1) / 2;
        let open = false;
        for (const g of gaps) if (Math.hypot(mx - g.x, mz - g.z) < g.r + (t1 - t0) / 2) open = true;
        if (open) {
          run += t1 - t0;
          continue;
        }
        const y0 = Math.min(hAt(x0, z0), hAt(x1, z1)) - 0.6;
        const yt = Math.max(hAt(x0, z0), hAt(x1, z1)) + H;
        const ox = nx * (T / 2);
        const oz = nz * (T / 2);
        const u0 = run / 3;
        const u1 = (run + (t1 - t0)) / 3;
        run += t1 - t0;
        // outer face, inner face, top
        quad([[x0 + ox, y0, z0 + oz], [x1 + ox, y0, z1 + oz], [x1 + ox, yt, z1 + oz], [x0 + ox, yt, z0 + oz]], [nx, 0, nz], u0, u1, 0, (yt - y0) / 3);
        quad([[x1 - ox, y0, z1 - oz], [x0 - ox, y0, z0 - oz], [x0 - ox, yt, z0 - oz], [x1 - ox, yt, z1 - oz]], [-nx, 0, -nz], u0, u1, 0, (yt - y0) / 3);
        quad([[x0 - ox, yt, z0 - oz], [x0 + ox, yt, z0 + oz], [x1 + ox, yt, z1 + oz], [x1 - ox, yt, z1 - oz]], [0, 1, 0], u0, u1, 0, 0.1);
        // step faces between sections at different heights
        quad([[x0 - ox, y0, z0 - oz], [x0 + ox, y0, z0 + oz], [x0 + ox, yt, z0 + oz], [x0 - ox, yt, z0 - oz]], [-dx, 0, -dz], 0, 0.1, 0, (yt - y0) / 3);
        quad([[x1 + ox, y0, z1 + oz], [x1 - ox, y0, z1 - oz], [x1 - ox, yt, z1 - oz], [x1 + ox, yt, z1 + oz]], [dx, 0, dz], 0, 0.1, 0, (yt - y0) / 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ color: 0xd9cdb4, map: makeConcreteTexture(this.game.quality.anisotropy), roughness: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'compound_wall';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
  }
}
