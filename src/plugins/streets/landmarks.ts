// Minor landmarks: water tank, solar farm, mandir, children's park, Shanti Kunj, treatment plant, flag pole and
// panel sculpture on the flag lawns, the laterite bank by CH-7. Modest models with plain colliders.
import * as THREE from 'three';
import { pointInPolygon, ringArea, type XZ } from '../../world/campus';
import { Batch } from './batch';
import { Geo, thicken, type P2, type P3 } from './geo';
import { benchSlat, leafyClump, rock } from './models';
import type { Kit } from './kit';
import { C_ROAD } from './roads';
import { Line } from './site';
import { face, special } from './signs';

const WHITE = '#eceae2';
const o = { x: 0, z: 0, dx: 0, dz: 0 };

/** world position of a point given in a turned frame */
function turned(x: number, z: number, ry: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

function offsetRing(ring: XZ[], d: number): XZ[] {
  const sign = ringArea(ring) > 0 ? 1 : -1;
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n];
    const b = ring[(i + 1) % n];
    const l0 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1;
    const l1 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    // outward normals of both edges
    const n0: XZ = [((p[1] - a[1]) / l0) * sign, (-(p[0] - a[0]) / l0) * sign];
    const n1: XZ = [((b[1] - p[1]) / l1) * sign, (-(b[0] - p[0]) / l1) * sign];
    let mx = n0[0] + n1[0];
    let mz = n0[1] + n1[1];
    const l = Math.hypot(mx, mz) || 1;
    mx /= l;
    mz /= l;
    const k = d / Math.max(0.5, mx * n0[0] + mz * n0[1]);
    return [p[0] + mx * k, p[1] + mz * k];
  });
}

/** vertical wall band around a ring, facing outwards, with an optional flat lid */
function band(g: Geo, ring: XZ[], y0: number, y1: number, lid: boolean): void {
  const ccw = ringArea(ring) > 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    if (ccw) g.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]);
    else g.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
  }
  if (!lid) return;
  const pts = ring.map((p) => new THREE.Vector2(p[0], p[1]));
  const base = g.pos.length / 3;
  for (const p of ring) g.vert(p[0], y1, p[1], 0, 1, 0, p[0], p[1]);
  for (const f of THREE.ShapeUtils.triangulateShape(pts, [])) {
    // turn every triangle so it faces up
    const [a, b, c] = f.map((i) => ring[i]);
    const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
    g.tri(base + f[0], base + (up ? f[1] : f[2]), base + (up ? f[2] : f[1]));
  }
}

// ------------------------------------------------------------------ mandir

export function* temple(k: Kit): Generator<void> {
  const b = k.game.campus.buildingsById.get('w1479724991');
  if (!b) return;
  const base = Math.min(...b.outer.map((p) => k.h(p[0], p[1]))) - 0.3;
  const floor = Math.max(...b.outer.map((p) => k.h(p[0], p[1]))) + 0.9;
  const top = Math.max(floor + 7.2, (b.base ?? floor) + 10.75);
  const g = new Geo();
  g.color('#cfcabd');
  band(g, offsetRing(b.outer, 1.5), base, floor, true);
  g.color(WHITE);
  band(g, offsetRing(b.outer, 0.45), floor, top, true);
  g.color('#d9d3c4');
  band(g, offsetRing(b.outer, 0.62), floor + 0.9, floor + 1.3, true);
  for (const y of [top - 2.2, top - 0.5]) band(g, offsetRing(b.outer, 0.8), y, y + 0.35, true);
  yield;

  // long axis of the stepped plan
  let ux = 0;
  let uz = 0;
  let c2 = 0;
  let s2 = 0;
  for (const p of b.outer) {
    const dx = p[0] - b.cx;
    const dz = p[1] - b.cz;
    c2 += dx * dx - dz * dz;
    s2 += 2 * dx * dz;
  }
  const an = Math.atan2(s2, c2) / 2;
  ux = Math.cos(an);
  uz = Math.sin(an);
  // the tall tower stands on the half further from the gate
  if (ux * (-242 - b.cx) + uz * (402 - b.cz) > 0) {
    ux = -ux;
    uz = -uz;
  }
  const at = (u: number, v: number): [number, number] => [b.cx + ux * u - uz * v, b.cz + uz * u + ux * v];
  const ry = Math.atan2(ux, uz);

  const spire = (u: number, v: number, r: number, h: number) => {
    const [x, z] = at(u, v);
    if (!pointInPolygon(x, z, b.outer)) return;
    g.at(x, top + 0.3, z, ry, () => {
      g.color('#ddd8ca').box(0, r * 0.35, 0, r * 2.3, r * 0.7, r * 2.3);
      g.color(WHITE);
      // curved four-faced tower with a raised rib on every face
      const prof: P2[] = [[1, 0], [0.97, 0.18], [0.88, 0.38], [0.72, 0.58], [0.5, 0.77], [0.28, 0.9], [0.2, 0.93]];
      const Y = (t: number) => r * 0.7 + t * h * 0.9;
      const tower = (w: number, wide: number) => {
        for (let i = 0; i < prof.length - 1; i++) {
          const [a, t0] = prof[i];
          const [c, t1] = prof[i + 1];
          for (let f = 0; f < 4; f++) {
            g.at(0, 0, 0, (f * Math.PI) / 2, () => g.quad([-a * r * wide, Y(t0), a * r * w], [a * r * wide, Y(t0), a * r * w], [c * r * wide, Y(t1), c * r * w], [-c * r * wide, Y(t1), c * r * w]));
          }
        }
      };
      tower(1, 1);
      g.color('#f6f3ea');
      tower(1.12, 0.42);
      g.color('#cdc6b5');
      for (let i = 1; i < 6; i++) {
        const t = i * 0.13;
        const q = 1 - t * t * 1.05;
        g.box(0, Y(t), 0, r * 2.1 * q, 0.1, r * 2.1 * q, '');
      }
      const y = Y(0.93);
      g.color('#e2ddcf').lathe(0, 0, [[0.1 * r, y], [0.42 * r, y + 0.07 * r], [0.46 * r, y + 0.16 * r], [0.38 * r, y + 0.27 * r], [0.12 * r, y + 0.33 * r]], 14);
      g.color('#caa03a').lathe(0, 0, [[0.06 * r, y + 0.3 * r], [0.17 * r, y + 0.42 * r], [0.15 * r, y + 0.52 * r], [0.05 * r, y + 0.6 * r], [0.015, y + 0.85 * r]], 8);
      if (r > 2.5) {
        g.color('#8b8d8c').cyl(0.12, y + 0.4 * r, 0, 3, 0.03, 0.02, 5, false);
        g.color('#e8871e');
        const f = y + 0.4 * r + 2.9;
        // pennant, both faces
        g.quad([0.14, f - 0.8, 0], [1.3, f - 0.44, 0.1], [1.3, f - 0.4, 0.1], [0.14, f, 0]);
        g.quad([1.3, f - 0.44, 0.1], [0.14, f - 0.8, 0], [0.14, f, 0], [1.3, f - 0.4, 0.1]);
      }
    });
  };
  const dome = (u: number, v: number, r: number) => {
    const [x, z] = at(u, v);
    if (!pointInPolygon(x, z, b.outer)) return;
    g.at(x, top + 0.3, z, ry, () => {
      g.color('#ddd8ca').lathe(0, 0, [[r * 1.12, 0], [r * 1.12, 0.5], [r, 0.5], [r, 0.9]], 20, false);
      g.color(WHITE).lathe(0, 0, [[r, 0.9], [r * 0.97, 0.9 + r * 0.32], [r * 0.8, 0.9 + r * 0.62], [r * 0.5, 0.9 + r * 0.85], [r * 0.16, 0.9 + r * 0.97], [0, 0.9 + r]], 20);
      g.color('#caa03a').lathe(0, 0, [[0.16, 0.85 + r], [0.26, 1.1 + r], [0.07, 1.4 + r], [0.02, 1.9 + r]], 8);
    });
  };
  spire(9, 0, 4.1, 15.5);
  yield;
  spire(8, 9.5, 2.1, 8.6);
  spire(8, -9.5, 2.1, 8.6);
  spire(-9.5, 8, 1.8, 7);
  spire(-9.5, -8, 1.8, 7);
  dome(-4.5, 0, 4.6);
  yield;
  // tall arched openings along the walls (dark recess with a pale frame)
  const ring = offsetRing(b.outer, 0.47);
  const ccw = ringArea(ring) > 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ccw ? ring[(i + 1) % ring.length] : ring[i];
    const c = ccw ? ring[i] : ring[(i + 1) % ring.length];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len < 3.2) continue;
    const dx = (c[0] - a[0]) / len;
    const dz = (c[1] - a[1]) / len;
    const n = Math.max(1, Math.floor(len / 2.9));
    for (let q = 0; q < n; q++) {
      const t = (len * (q + 0.5)) / n;
      g.at(a[0] + dx * t, floor + 1.4, a[1] + dz * t, Math.atan2(-dz, dx), () => {
        arch(g, 0.92, 3.6, 0.02, '#f7f4ec');
        arch(g, 0.7, 3.35, 0.045, '#3c3a38');
      });
    }
  }
  k.plaster.world(g.build());
  k.tally('landmark');
}

/** flat round-headed panel facing +z, standing on y = 0 */
function arch(g: Geo, r: number, h: number, z: number, color: string): void {
  g.color(color);
  const m = g.vert(0, h - r, z, 0, 0, 1, 0, 0);
  const pts: P2[] = [[-r, 0], [r, 0]];
  for (let i = 0; i <= 8; i++) pts.push([Math.cos((i / 8) * Math.PI) * r, h - r + Math.sin((i / 8) * Math.PI) * r]);
  for (const p of pts) g.vert(p[0], p[1], z, 0, 0, 1, p[0], p[1]);
  for (let i = 0; i < pts.length; i++) g.tri(m, m + 1 + i, m + 1 + ((i + 1) % pts.length));
}

// ------------------------------------------------------------------ water tank

export function* waterTank(k: Kit, x: number, z: number): Generator<void> {
  if (!k.site.free(x, z, 8, { solid: 0.3, wall: 0.5 })) {
    const p = k.find(x, z, 8, { solid: 0.3, wall: 0.5 }, 14);
    if (!p) return;
    [x, z] = p;
  } else k.site.add(x, z, 8);
  const y = k.low(x, z, 6);
  const g = new Geo();
  g.at(x, y, z, 0, () => {
    g.color('#b9b2a4').cyl(0, -0.3, 0, 0.7, 7, 7, 28);
    g.color('#d5d0c4');
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.cyl(Math.cos(a) * 5.4, 0, Math.sin(a) * 5.4, 14.4, 0.32, 0.3, 10, false);
      const b = ((i + 1) / n) * Math.PI * 2;
      for (const h of [4.6, 9.4]) {
        const mx = ((Math.cos(a) + Math.cos(b)) / 2) * 5.4;
        const mz = ((Math.sin(a) + Math.sin(b)) / 2) * 5.4;
        g.at(mx, h, mz, -(a + b) / 2, () => g.box(0, 0, 0, 0.3, 0.45, 2 * 5.4 * Math.sin(Math.PI / n), ''));
      }
    }
    g.color('#dedacf').cyl(0, 0, 0, 14.6, 1.1, 1.1, 16, false);
    g.color('#f1efe8').lathe(0, 0, [[1.1, 13.4], [5.2, 14.1], [5.9, 14.3], [7.1, 15.9], [7.1, 20.2]], 36, false);
    g.color('#dcd8cc').lathe(0, 0, [[7.1, 20.2], [7.3, 20.2], [7.3, 20.5], [7.1, 20.5]], 36, false);
    g.color('#ece9e0').lathe(0, 0, [[7.1, 20.5], [5.2, 21.3], [2.8, 21.9], [0, 22.1]], 36);
    // walkway ring with railing and the ladder
    g.color('#c9c4b6').lathe(0, 0, [[7.1, 15.75], [7.9, 15.8], [7.9, 15.92], [7.1, 15.92]], 36, false);
    g.color('#7f8688');
    const rail: P3[] = [];
    for (let i = 0; i <= 36; i++) rail.push([Math.cos((i / 36) * Math.PI * 2) * 7.85, 16.9, Math.sin((i / 36) * Math.PI * 2) * 7.85]);
    g.tube(rail, 0.03, 4);
    for (let i = 0; i < 18; i++) g.cyl(rail[i * 2][0], 15.9, rail[i * 2][2], 1, 0.022, 0.022, 4, false);
    for (const s of [-0.22, 0.22]) g.cyl(5.9, 0.4, s, 15.6, 0.03, 0.03, 4, false);
    for (let i = 0; i < 38; i++) g.box(5.9, 0.7 + i * 0.4, 0, 0.03, 0.03, 0.44, '');
    g.color('#5f7f95').cyl(-1.5, 0, 0.4, 13.7, 0.13, 0.13, 8, false).cyl(-1.45, 0, -0.4, 13.7, 0.1, 0.1, 8, false);
  });
  k.plaster.world(g.build());
  // plinth and columns block, the tank floats overhead: one solid drum up to the tank keeps the inside closed
  k.game.physics.addCylinder(x, y + 0.1, z, 0.3, 7);
  k.game.physics.addCylinder(x, y + 9, z, 9, 5.75);
  k.tally('landmark');
  yield;
}

// ------------------------------------------------------------------ solar farm

/** Rows found on the satellite image: about 14 rows east-west, 8.1 m apart, one aisle north-south. */
export function* solarFarm(k: Kit): Generator<void> {
  const area = k.game.campus.json.areas.find((a) => a.id === 'w1479724987');
  if (!area) return;
  const L = 7.8;
  const D = 5.6;
  const tilt = 0.24;
  const table = (far: boolean): THREE.BufferGeometry => {
    const g = new Geo();
    g.at(0, 1.72, 0, 0, () => {
      if (far) {
        g.color('#22314f').box(0, 0, 0, L, 0.06, D, '');
        return;
      }
      g.color('#b9bfc1').box(0, -0.03, 0, L, 0.05, D, '');
      for (let i = 0; i < 7; i++) {
        for (let j = 0; j < 3; j++) {
          g.color('#1b2a4b', 0.92 + ((i * 5 + j * 3) % 4) * 0.06);
          const cx = -L / 2 + (i + 0.5) * (L / 7);
          const cz = -D / 2 + (j + 0.5) * (D / 3);
          const w = L / 14 - 0.025;
          const d = D / 6 - 0.025;
          g.quad([cx - w, 0.004, cz + d], [cx + w, 0.004, cz + d], [cx + w, 0.004, cz - d], [cx - w, 0.004, cz - d]);
        }
      }
    }, tilt);
    if (far) return g.build();
    g.color('#8d9496');
    for (const x of [-2.9, 0, 2.9]) {
      g.cyl(x, -1.2, 1.7, 2.5, 0.05, 0.05, 6, false);
      g.cyl(x, -1.2, -1.7, 3.3, 0.05, 0.05, 6, false);
      g.box(x, 1.64, 0, 0.07, 0.08, 0.1, '');
    }
    return g.build();
  };
  const near = k.shiny.geo(table(false));
  const lod = k.shiny.geo(table(true));
  // rows run along (1, 0.08); aisle from (122.7, 296) to (111.8, 406)
  const l = Math.hypot(1, 0.08);
  const ex = 1 / l;
  const ez = 0.08 / l;
  const ry = Math.atan2(-ez, ex);
  let n = 0;
  for (let r = 0; r < 15; r++) {
    const z0 = 299.5 + r * 8.1;
    const aisle = 122.7 - ((z0 - 296) * 10.9) / 110;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const along = side * (2.4 + L / 2 + i * (L + 0.12));
        const x = aisle + ex * along;
        const z = z0 + ez * along;
        let inside = true;
        for (const a of [-1, 1]) for (const b of [-1, 1]) if (!pointInPolygon(x + ex * a * (L / 2 + 0.6) - ez * b * (D / 2 + 0.6), z + ez * a * (L / 2 + 0.6) + ex * b * (D / 2 + 0.6), area.outer)) inside = false;
        if (!inside) break;
        if (k.site.solidAt(x, z, 2.9)) continue;
        const y = k.high(x, z, 2.4);
        k.shiny.put(near, x, y, z, ry, { far: 5, lod, near: 0.6 });
        k.game.physics.addBox(x, y + 1.1, z, L / 2, 1.1, D / 2, ry);
        k.site.add(x, z, 3);
        n++;
      }
    }
    if (r % 3 === 2) yield;
  }
  // inverter hut by the aisle and the cabin's cable box
  k.tally('solar_table', n);
}

// ------------------------------------------------------------------ children's park

export function* childrensPark(k: Kit): Generator<void> {
  const cx = -319;
  const cz = 78;
  const need = { solid: 0.9, prop: 1.4, road: 0.6, foot: 0.4 };
  const G = new Geo();
  const drop = (x: number, z: number, r: number, ry: number, fn: (x: number, y: number, z: number) => void): boolean => {
    const p = k.find(x, z, r, need, 12);
    if (!p) return false;
    const y = k.low(p[0], p[1], r * 0.6);
    G.at(p[0], y, p[1], ry, () => fn(p[0], y, p[1]));
    return true;
  };
  const phys = k.game.physics;

  // --- slide: ladder, light-blue platform, red curved chute (visual_style.md / park frames)
  const sr = -0.55;
  drop(cx - 6, cz - 12, 3.2, sr, (x, y, z) => {
    G.color('#79b7d9').box(0, 1.86, -0.2, 1.1, 0.08, 1.1, '');
    for (const a of [-0.5, 0.5]) for (const b of [-0.7, 0.3]) G.cyl(a, 0, b, 1.9, 0.045, 0.045, 6, false);
    for (const a of [-0.52, 0.52]) {
      G.tube([[a, 1.9, -0.7], [a, 2.7, -0.7], [a, 2.7, 0.3], [a, 1.9, 0.3]], 0.025, 5);
      G.box(a, 2.25, -0.2, 0.02, 0.3, 0.9, '');
    }
    G.color('#d8dcdc');
    for (const a of [-0.36, 0.36]) G.tube([[a, 0, -2.5], [a, 1.9, -0.72], [a, 2.6, -0.66]], 0.03, 5);
    for (let i = 1; i < 8; i++) G.box(0, i * 0.245, -2.5 + i * 0.23, 0.72, 0.04, 0.14, '');
    G.color('#c9302a');
    const prof: [number, number][] = [[1.86, 0.35], [1.62, 0.75], [1.05, 1.55], [0.52, 2.3], [0.26, 2.85], [0.2, 3.35]];
    for (let i = 0; i < prof.length - 1; i++) {
      const [y0, z0] = prof[i];
      const [y1, z1] = prof[i + 1];
      G.quad([-0.3, y1, z1], [0.3, y1, z1], [0.3, y0, z0], [-0.3, y0, z0]);
      G.quad([0.3, y1 - 0.02, z1], [-0.3, y1 - 0.02, z1], [-0.3, y0 - 0.02, z0], [0.3, y0 - 0.02, z0]);
      for (const s of [-1, 1]) {
        const e = 0.3 * s;
        const f = 0.36 * s;
        const A: P3 = [e, y0, z0];
        const B: P3 = [e, y1, z1];
        const C: P3 = [f, y1 + 0.2, z1];
        const D: P3 = [f, y0 + 0.2, z0];
        G.quad(A, B, C, D);
        G.quad(B, A, D, C);
      }
    }
    const e = new THREE.Euler(0, sr, 0, 'YXZ');
    const slab = (len: number, w: number, py: number, pz: number, rx: number) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, sr, 0, 'YXZ'));
      const v = new THREE.Vector3(0, py, pz).applyEuler(e);
      phys.addBoxQuat({ x: x + v.x, y: y + v.y, z: z + v.z }, { x: w / 2, y: 0.05, z: len / 2 }, q);
    };
    slab(2.65, 0.78, 0.9, -1.63, -0.81);
    slab(1.1, 1.1, 1.85, -0.2, 0);
    slab(3.0, 0.7, 0.98, 1.6, 0.62);
    slab(0.7, 0.7, 0.17, 3.05, 0.1);
    k.tally('slide');
  });
  yield;

  // --- swings: orange frame with three seats, green frame with two
  const swingSet = (wx: number, wz: number, ry: number, n: number, color: string) => {
    const w = n * 0.95 + 0.7;
    drop(wx, wz, w / 2 + 0.6, ry, (x, y, z) => {
      G.color(color);
      G.tube([[-w / 2 - 0.05, 2.45, 0], [w / 2 + 0.05, 2.45, 0]], 0.045, 8);
      for (const s of [-1, 1]) {
        for (const d of [-0.85, 0.85]) G.tube([[(s * w) / 2, 2.45, 0], [(s * w) / 2, 0, d]], 0.04, 6);
        G.tube([[(s * w) / 2, 0.8, -0.57], [(s * w) / 2, 0.8, 0.57]], 0.025, 5);
        const [ax, az] = turned(x, z, ry, (s * w) / 2, 0);
        k.solid(ax, y, az, 0.12, 2.4, 1.6, ry);
      }
      for (let i = 0; i < n; i++) {
        const lx = (i - (n - 1) / 2) * 0.95;
        const [sx, sz] = turned(x, z, ry, lx, 0);
        k.seat({ x: sx, y, z: sz, heading: ry, h: 0.5, w: 0.5, spot: 'park', swing: k.swings.length });
        k.swings.push({ x: sx, y: y + 2.42, z: sz, heading: ry, len: 1.92, color: i % 2 ? '#2a5fa8' : '#c9302a' });
      }
    });
  };
  swingSet(cx + 7, cz - 6, 0.9, 3, '#e07a1f');
  swingSet(cx + 9, cz + 9, 0.6, 2, '#3f8f45');
  yield;

  // --- dome climber
  drop(cx - 13, cz + 1, 1.8, 0, (x, y, z) => {
    const cols = ['#c9302a', '#e3b21c', '#2a6fb5'];
    const R = 1.6;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const arc: P3[] = [];
      for (let j = 0; j <= 6; j++) {
        const t = (j / 6) * (Math.PI / 2);
        arc.push([Math.cos(a) * Math.cos(t) * R, Math.sin(t) * R, Math.sin(a) * Math.cos(t) * R]);
      }
      G.color(cols[i % 3]).tube(arc, 0.024, 4);
    }
    for (const t of [0.35, 0.75, 1.12]) {
      const ring: P3[] = [];
      for (let i = 0; i <= 16; i++) ring.push([Math.cos((i / 16) * Math.PI * 2) * Math.cos(t) * R, Math.sin(t) * R, Math.sin((i / 16) * Math.PI * 2) * Math.cos(t) * R]);
      G.color('#e3b21c').tube(ring, 0.022, 4);
    }
    phys.addCylinder(x, y + 0.7, z, 0.7, 1.55);
    k.tally('dome_climber');
  });

  // --- two see-saws
  for (const [i, sx, sz] of [[0, 0, 5], [1, 2.4, 8]] as const) {
    drop(cx - 6 + sx, cz + sz, 1.7, 0.35, (x, y, z) => {
      G.color('#e3b21c').box(0, 0.24, 0, 0.36, 0.48, 0.24);
      G.at(0, 0.56, 0, 0, () => {
        G.color(i ? '#c9302a' : '#2a6fb5').box(0, 0, 0, 3.0, 0.05, 0.22, '');
        G.color('#2b2b2b');
        for (const s of [-1, 1]) G.box(s * 1.32, 0.04, 0, 0.32, 0.04, 0.28, '').tube([[s * 0.98, 0, -0.16], [s * 0.98, 0.3, -0.16], [s * 0.98, 0.3, 0.16], [s * 0.98, 0, 0.16]], 0.016, 4);
      }, 0, i ? 0.16 : -0.16);
      k.solid(x, y, z, 3.0, 0.75, 0.3, 0.35);
      k.tally('seesaw');
    });
  }

  // --- merry-go-round
  drop(cx + 1, cz + 16, 1.6, 0, (x, y, z) => {
    G.color('#4a4f52').cyl(0, 0, 0, 0.18, 0.2, 0.16, 8, false);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = ((i + 1) / 8) * Math.PI * 2;
      G.color(i % 2 ? '#c9302a' : '#e9e4d6');
      G.quad([Math.cos(a) * 1.25, 0.24, Math.sin(a) * 1.25], [0, 0.24, 0], [0, 0.24, 0], [Math.cos(b) * 1.25, 0.24, Math.sin(b) * 1.25]);
      const m = G.vert(0, 0.24, 0, 0, 1, 0, 0, 0);
      G.vert(Math.cos(b) * 1.25, 0.24, Math.sin(b) * 1.25, 0, 1, 0, 1, 0);
      G.vert(Math.cos(a) * 1.25, 0.24, Math.sin(a) * 1.25, 0, 1, 0, 0, 1);
      G.tri(m, m + 1, m + 2);
      if (i % 2) continue;
      G.color('#2a6fb5').tube([[Math.cos(a) * 1.18, 0.24, Math.sin(a) * 1.18], [Math.cos(a) * 1.18, 0.95, Math.sin(a) * 1.18], [0, 1.0, 0]], 0.022, 5);
    }
    G.color('#8a2520').cyl(0, 0.16, 0, 0.08, 1.25, 1.25, 20, false);
    G.color('#2a6fb5').cyl(0, 0.2, 0, 0.9, 0.05, 0.05, 6);
    phys.addCylinder(x, y + 0.12, z, 0.12, 1.25);
    phys.addCylinder(x, y + 0.6, z, 0.6, 0.12);
    k.tally('merry_go_round');
  });
  yield;

  // --- outdoor gym along the west side
  const gym: [string, (g: Geo) => void][] = [
    ['walker', (g) => {
      g.color('#2f9c5a').cyl(0, 0, 0, 1.45, 0.06, 0.06, 8);
      g.tube([[-0.4, 1.3, 0], [0.4, 1.3, 0]], 0.03, 5);
      g.color('#e3b21c');
      for (const s of [-1, 1]) g.tube([[s * 0.3, 1.25, 0], [s * 0.32, 0.25, s * 0.35]], 0.026, 5).box(s * 0.32, 0.22, s * 0.35, 0.16, 0.05, 0.36, '');
    }],
    ['twister', (g) => {
      g.color('#2f9c5a').cyl(0, 0, 0, 1.3, 0.06, 0.06, 8);
      g.color('#e3b21c').tube([[-0.45, 1.05, 0.25], [-0.2, 1.3, 0], [0.2, 1.3, 0], [0.45, 1.05, 0.25]], 0.026, 5);
      g.color('#444').cyl(0, 0.1, 0.5, 0.07, 0.24, 0.24, 14);
    }],
    ['press', (g) => {
      g.color('#2f9c5a').cyl(0, 0, 0, 1.85, 0.06, 0.06, 8);
      g.color('#e3b21c').box(0, 0.45, 0.35, 0.4, 0.06, 0.38, '').box(0, 0.85, 0.14, 0.38, 0.6, 0.05, '');
      for (const s of [-1, 1]) g.tube([[0, 1.8, 0], [s * 0.42, 1.65, 0.3], [s * 0.42, 1.05, 0.55]], 0.024, 5);
    }],
    ['wheel', (g) => {
      g.color('#2f9c5a').cyl(0, 0, 0, 1.5, 0.06, 0.06, 8);
      const ring: P3[] = [];
      for (let i = 0; i <= 14; i++) ring.push([Math.cos((i / 14) * Math.PI * 2) * 0.36, 1.25 + Math.sin((i / 14) * Math.PI * 2) * 0.36, 0.12]);
      g.color('#e3b21c').tube(ring, 0.022, 5).tube([[-0.36, 1.25, 0.12], [0.36, 1.25, 0.12]], 0.018, 4).tube([[0, 0.89, 0.12], [0, 1.61, 0.12]], 0.018, 4);
    }],
  ];
  gym.forEach(([name, make], i) => {
    const p = k.find(-349 + i * 3.4, 62 + i * 8.5, 0.7, { ...need, prop: 1.6 }, 8);
    if (!p) return;
    const y = k.h(p[0], p[1]);
    k.props.put(k.geo(`gym_${name}`, () => {
      const g = new Geo();
      g.color('#a9a296').box(0, 0.03, 0.15, 1.1, 0.06, 1.1);
      make(g);
      return g.build();
    }), p[0], y, p[1], 1.35, { far: 0.6 });
    k.game.physics.addCylinder(p[0], y + 0.8, p[1], 0.8, 0.3);
    k.tally('gym');
  });
  k.props.world(G.build(), 1.2);

  // --- solar lamps and benches around the middle
  for (const [x, z] of [[-331, 50], [-303, 62], [-342, 88], [-318, 112], [-290, 84], [-322, 76]] as const) {
    const p = k.find(x, z, 0.35, { ...need, prop: 1.6 }, 6);
    if (p) k.lamp('solar', p[0], p[1], Math.atan2(cx - p[0], cz - p[1]) || 0);
  }
  for (const [x, z] of [[-309, 57], [-334, 64], [-331, 97], [-303, 92]] as const) slatBench(k, x, z, Math.atan2(cx - x, cz - z), 'park', 7);
  yield;
}

export function slatBench(k: Kit, x: number, z: number, ry: number, spot: string | null, reach = 3): boolean {
  const p = k.find(x, z, 0.95, { solid: 0.85, foot: 0.05 }, reach);
  if (!p) return false;
  const y = k.high(p[0], p[1], 0.3) - 0.02;
  k.props.put(k.geo('benchSlat', benchSlat), p[0], y, p[1], ry, { far: 0.65 });
  k.solid(p[0], y, p[1], 1.6, 0.46, 0.5, ry);
  const [bx, bz] = turned(p[0], p[1], ry, 0, -0.3);
  k.solid(bx, y, bz, 1.6, 0.88, 0.1, ry);
  k.seat({ x: p[0], y, z: p[1], heading: ry, h: 0.46, w: 1.6, spot });
  k.tally('bench');
  return true;
}

// ------------------------------------------------------------------ Shanti Kunj

/** Small shaded garden with a koi pond. Returns the pond so the fish know where to swim. */
export function* shantiKunj(k: Kit, water: Batch, x: number, z: number, face0: number): Generator<void, { x: number; y: number; z: number; r: number } | null> {
  const spot = k.find(x, z, 3.6, { solid: 0.4, prop: 0.8, road: 1.2, foot: 0.3 }, 16);
  if (!spot) return null;
  [x, z] = spot;
  const y = k.high(x, z, 2.6);
  const R = 2.1;
  const g = new Geo();
  const N = 22;
  const rim = (a: number) => R * (1 + 0.13 * Math.sin(a * 2 + 0.6) + 0.07 * Math.sin(a * 3 + 2));
  g.color('#1f2a24');
  const m = g.vert(x, y - 0.12, z, 0, 1, 0, x, z);
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    g.vert(x + Math.cos(a) * rim(a), y - 0.12, z + Math.sin(a) * rim(a), 0, 1, 0, 0, 0);
  }
  for (let i = 0; i < N; i++) g.tri(m, m + i + 2, m + i + 1);
  // stone rim, a skirt down to the slope around it
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    const r = rim(a) + 0.2;
    g.color(['#8a7a68', '#756758', '#9a8b78', '#6b5d50'][(i * 7) % 4], 0.92 + ((i * 5) % 4) * 0.05);
    g.at(x + Math.cos(a) * r, y - 0.35, z + Math.sin(a) * r, -a + Math.PI / 2, () => g.box(0, 0.3, 0, ((2 * Math.PI * r) / N) * 0.96, 0.6 + ((i * 3) % 4) * 0.03, 0.4 + ((i * 11) % 5) * 0.03));
  }
  // stepping slabs up to the pond from the road side
  for (let i = 0; i < 4; i++) {
    const [px, pz] = turned(x, z, face0, 0.2 * (i % 2 ? 1 : -1), R + 0.95 + i * 0.75);
    if (!k.site.free(px, pz, 0.3, { solid: 0, prop: -4, road: 0.1, foot: -2, wall: 0.3 })) continue;
    g.color('#94897a', 0.95 + i * 0.03);
    g.at(px, k.h(px, pz) + 0.02, pz, face0 + i * 0.4, () => g.box(0, 0, 0, 0.62, 0.09, 0.5));
  }
  k.props.world(g.build(), 0.9);
  const w = new Geo();
  w.color('#4b6a5c');
  const c = w.vert(x, y, z, 0, 1, 0, x, z);
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = rim(a) + 0.06;
    w.vert(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, 1, 0, x + Math.cos(a) * r, z + Math.sin(a) * r);
  }
  for (let i = 0; i < N; i++) w.tri(c, c + i + 2, c + i + 1);
  water.world(w.build(), 0.8);
  k.game.physics.addCylinder(x, y - 0.1, z, 0.45, R + 0.45);
  yield;

  const clumps = [0, 1, 2].map((i) => k.geo(`clump${i}`, () => leafyClump(i)));
  const rocks = [0, 1].map((i) => k.geo(`rock${i}`, () => rock(i)));
  for (let i = 0; i < 9; i++) {
    const a = face0 + Math.PI + (i - 4) * 0.42;
    const r = R + 0.75 + (i % 3) * 0.22;
    const px = x + Math.sin(a) * r;
    const pz = z + Math.cos(a) * r;
    if (k.site.building(px, pz) || k.site.measure(px, pz).road < 0.5) continue;
    k.props.put(clumps[i % 3], px, k.h(px, pz) - 0.03, pz, i * 1.3, { far: 0.5, scale: 0.8 + (i % 4) * 0.12 });
    if (i % 3 === 0) k.props.put(rocks[(i / 3) % 2], px + 0.4, k.h(px + 0.4, pz) - 0.05, pz + 0.3, i, { far: 0.5, scale: 0.7 });
  }
  // hanging board between two timber posts (plain lettering, no crest)
  const [bx, bz] = turned(x, z, face0, 3.1, 1.6);
  const b = k.find(bx, bz, 0.7, { solid: 0.2, prop: 0.05, road: 0.4 }, 3);
  if (b) {
    const by = k.low(b[0], b[1], 0.5);
    const p = new Geo();
    p.color('#4b3222').cyl(-0.62, -0.2, 0, 2.3, 0.05, 0.045, 7).cyl(0.62, -0.2, 0, 2.3, 0.05, 0.045, 7);
    p.box(0, 1.98, 0, 1.5, 0.09, 0.09, '');
    p.color('#3a2718').box(0, 1.42, 0, 1.0, 0.76, 0.05, '');
    p.color('#8b8d8c');
    for (const s of [-0.4, 0.4]) p.cyl(s, 1.79, 0, 0.16, 0.008, 0.008, 4, false);
    k.props.put(k.props.geo(p.build()), b[0], by, b[1], face0, { far: 0.8 });
    const t = special(k.sheet, 'shanti');
    const f = new Geo();
    for (const s of [0, Math.PI]) f.at(0, 0, 0, s, () => face(f, t, 0, 1.42, 0.028, 0.96, 0.72));
    k.letters(t.page, f, b[0], by, b[1], face0);
    for (const s of [-0.62, 0.62]) {
      const [px, pz] = turned(b[0], b[1], face0, s, 0);
      k.game.physics.addCylinder(px, by + 1.05, pz, 1.05, 0.06);
    }
    k.tally('sign');
  }
  for (const s of [-1, 1]) {
    const [px, pz] = turned(x, z, face0, s * 4.6, 0.6);
    slatBench(k, px, pz, Math.atan2(x - px, z - pz), 'shanti', 3);
  }
  k.tally('landmark');
  return { x, y, z, r: R * 0.75 };
}

// ------------------------------------------------------------------ treatment plant

export function* treatmentPlant(k: Kit, water: Batch): Generator<void> {
  const area = k.game.campus.json.areas.find((a) => a.id === 'w1550629786');
  if (!area) return;
  const g = new Geo();
  const w = new Geo();
  w.color('#5c6b4c');
  const ok = (x: number, z: number, r: number): boolean => {
    if (!k.site.free(x, z, r, { solid: 0.4, prop: 0.9 })) return false;
    k.site.add(x, z, r);
    return true;
  };
  const block = (x: number, z: number, sx: number, sz: number, h: number, ry: number, roof: 'flat' | 'red') => {
    if (!ok(x, z, Math.hypot(sx, sz) / 2)) return;
    const y = k.low(x, z, Math.max(sx, sz) / 2) - 0.2;
    g.at(x, y, z, ry, () => {
      g.color('#ddcfae').box(0, h / 2, 0, sx, h, sz);
      if (roof === 'flat') g.color('#cbbd9b').box(0, h + 0.1, 0, sx + 0.6, 0.2, sz + 0.6, '');
      else {
        g.color('#a24c38');
        for (const s of [-1, 1]) g.at(0, h + 0.7, (s * sz) / 4, 0, () => g.box(0, 0, 0, sx + 0.9, 0.09, sz / 2 + 0.75, ''), s * 0.42);
        g.color('#ddcfae').at(0, 0, 0, Math.PI / 2, () => g.prism([[-sz / 2, h], [sz / 2, h], [0, h + sz * 0.22]], sx - 0.05));
      }
      g.color('#4a5257').box(0, 1.05, sz / 2 + 0.02, 1.0, 2.1, 0.05, '');
      g.color('#37444c');
      for (const q of [-sx * 0.32, sx * 0.32]) g.box(q, h * 0.6, sz / 2 + 0.02, 1.0, 0.9, 0.05, '').box(q, h * 0.6, -sz / 2 - 0.02, 1.0, 0.9, 0.05, '');
    });
    k.solid(x, y, z, sx, h, sz, ry);
  };
  const tank = (x: number, z: number, r: number, h: number) => {
    if (!ok(x, z, r + 0.2)) return;
    const y = k.low(x, z, r) - 0.2;
    g.at(x, y, z, 0, () => {
      g.color('#d8ccb0').lathe(0, 0, [[r, 0], [r, h], [r - 0.28, h], [r - 0.28, h - 0.7]], 26, false);
      g.color('#8b9294').box(0, h + 0.1, 0, r * 2, 0.08, 0.7, '');
      for (const s of [-0.33, 0.33]) g.tube([[-r, h + 1.05, s], [r, h + 1.05, s]], 0.02, 4);
      for (let i = -2; i <= 2; i++) for (const s of [-0.33, 0.33]) g.cyl(i * r * 0.45, h + 0.1, s, 0.95, 0.018, 0.018, 4, false);
      g.color('#6f7678').cyl(0, h - 0.6, 0, 1.3, 0.14, 0.14, 8);
    });
    w.at(x, y + h - 0.45, z, 0, () => w.disc(0, 0, 0, r - 0.27, 24));
    k.game.physics.addCylinder(x, y + (h + 0.6) / 2, z, (h + 0.6) / 2, r);
  };
  const ang = -0.88; // along the plant's south-west edge
  block(306, -453, 10.5, 9.5, 3.8, ang, 'flat');
  block(293, -437, 9, 5.5, 3.1, ang, 'red');
  tank(281, -420, 5.4, 2.6);
  tank(268, -405, 3.6, 2.2);
  yield;
  // rectangular basins in a row
  for (const [x, z] of [[256, -389], [246, -376]] as const) {
    if (!ok(x, z, 5.2)) continue;
    const y = k.low(x, z, 4.5) - 0.2;
    g.at(x, y, z, ang, () => {
      g.color('#cfc4a9');
      g.box(0, 0.75, 3, 9, 1.5, 0.3).box(0, 0.75, -3, 9, 1.5, 0.3).box(4.35, 0.75, 0, 0.3, 1.5, 6).box(-4.35, 0.75, 0, 0.3, 1.5, 6).box(0, 0.75, 0, 0.3, 1.5, 6);
    });
    w.at(x, y + 1.15, z, ang, () => w.quad([-4.3, 0, 2.95], [4.3, 0, 2.95], [4.3, 0, -2.95], [-4.3, 0, -2.95]));
    k.solid(x, y, z, 9, 2.4, 6.2, ang);
  }
  if (g.triangles) k.plaster.world(g.build(), 3);
  if (w.triangles) water.world(w.build(), 2);
  k.tally('landmark');
}

// ------------------------------------------------------------------ flag lawns

export interface FlagSpot {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
}

/** White pole on a round stepped plinth. The cloth itself is drawn by the plugin. */
export function flagPole(k: Kit, x: number, z: number): FlagSpot | null {
  const p = k.find(x, z, 1.9, { solid: 0.4, prop: 0.6, road: 0.4, foot: 0.2 }, 8);
  if (!p) return null;
  [x, z] = p;
  const y = k.low(x, z, 1.7);
  const H = 15;
  const g = new Geo();
  g.color('#b7ab99').cyl(0, -0.3, 0, 0.62, 1.8, 1.8, 28);
  g.color('#a4543f').cyl(0, 0.32, 0, 0.3, 1.25, 1.25, 24);
  g.color('#e8e3d6').cyl(0, 0.62, 0, 0.34, 0.72, 0.62, 20);
  g.color('#f3f3f0').cyl(0, 0.9, 0, H - 0.9, 0.085, 0.045, 12, false);
  g.color('#c9a43c').ball(0, H + 0.08, 0, 0.12, 0.12, 0.12, 10, 7);
  g.color('#9aa0a2').cyl(0.09, 1.3, 0, H - 1.6, 0.008, 0.008, 4, false).box(0, 1.55, 0.1, 0.1, 0.24, 0.06, '');
  k.props.put(k.props.geo(g.build()), x, y, z, 0);
  k.game.physics.addCylinder(x, y + 0.01, z, 0.31, 1.8);
  k.game.physics.addCylinder(x, y + 0.46, z, 0.16, 1.25);
  k.game.physics.addCylinder(x, y + H / 2, z, H / 2, 0.3);
  k.tally('landmark');
  return { x, y: y + H - 0.15, z, w: 3, h: 2 };
}

/** Two upright panels meeting at an angle, with white cut-out figures leaping across them. */
export function sculpture(k: Kit, x: number, z: number, ry: number): void {
  const p = k.find(x, z, 2.3, { solid: 0.5, prop: 0.8, road: 0.8 }, 6);
  if (!p) return;
  [x, z] = p;
  const y = k.low(x, z, 1.8);
  const g = new Geo();
  const leaf = (turn: number, front: () => void, w: number, h: number) => {
    g.at(0, 0, 0, turn, () => {
      g.color('#e2b21d').box(w / 2, h / 2 + 0.25, -0.05, w, h, 0.1, 'bs');
      front();
    });
  };
  g.color('#8f8577').box(0.1, 0.13, 0.3, 4.6, 0.4, 2.0);
  leaf(-0.35, () => g.color('#c22a22').quad([0, 0.25, 0], [2.1, 0.25, 0], [2.1, 3.25, 0], [0, 3.25, 0]), 2.1, 3);
  leaf(Math.PI + 0.35, () => 0, 2.1, 2.6);
  g.at(0, 0, 0, 0.35, () => {
    g.color('#e2b21d').quad([-2.1, 0.25, 0.012], [0, 0.25, 0.012], [0, 1.6, 0.012], [-2.1, 1.6, 0.012]);
    g.color('#3f9b4a').quad([-2.1, 1.6, 0.012], [0, 1.6, 0.012], [0, 2.85, 0.012], [-2.1, 2.85, 0.012]);
  });
  // figures: a head and two swept curves each
  const fig = (px: number, py: number, s: number, lean: number) => {
    g.at(px, py, 0.05, 0, () => {
      g.color('#f6f4ee');
      g.ball(0.16 * s, 0.62 * s, 0, 0.1 * s, 0.1 * s, 0.03, 10, 6);
      g.prism(thicken([[-0.42 * s, -0.5 * s], [-0.2 * s, -0.12 * s], [0.03 * s, 0.2 * s], [0.12 * s, 0.46 * s]], 0.11 * s), 0.04);
      g.prism(thicken([[-0.02 * s, 0.12 * s], [0.26 * s, -0.08 * s], [0.34 * s, -0.42 * s]], 0.1 * s), 0.04);
      g.prism(thicken([[-0.28 * s, 0.56 * s], [0.06 * s, 0.36 * s], [0.42 * s, 0.6 * s]], 0.07 * s), 0.04);
    }, 0, lean);
  };
  g.at(0, 0, 0, -0.35, () => fig(1.05, 1.7, 1.45, 0.15));
  g.at(0, 0, 0, 0.35, () => fig(-1.0, 1.55, 1.25, -0.2));
  k.plaster.put(k.plaster.geo(g.build()), x, y, z, ry, { far: 1.6 });
  k.solid(x, y, z, 4.4, 3, 1.9, ry);
  k.tally('landmark');
}

// ------------------------------------------------------------------ laterite bank by CH-7

export function* lateriteBank(k: Kit): Generator<void> {
  const road = k.game.campus.json.roads.find((r) => r.id === C_ROAD);
  if (!road) return;
  const line = new Line(road);
  const g = new Geo();
  const from = line.project(96, 158).s;
  const to = line.project(152, 118).s;
  const s0 = Math.min(from, to);
  const s1 = Math.max(from, to);
  const step = 1.25;
  // the ground rises on one side only: find it
  line.at((s0 + s1) / 2, o);
  const up = k.h(o.x - o.dz * 9, o.z + o.dx * 9) > k.h(o.x + o.dz * 9, o.z - o.dx * 9) ? 1 : -1;
  const rows: (null | P3[])[] = [];
  const noise = (i: number, j: number) => Math.sin(i * 1.7 + j * 2.3) * 0.5 + Math.sin(i * 0.63 + j * 4.1) * 0.5;
  for (let s = s0, i = 0; s <= s1; s += step, i++) {
    line.at(s, o);
    const nx = -o.dz * up;
    const nz = o.dx * up;
    const P = (d: number, y: number): P3 => {
      const x = o.x + nx * (line.half + d);
      const z = o.z + nz * (line.half + d);
      return [x, k.h(x, z) + y, z];
    };
    const mid = P(1.9, 0);
    const m = k.site.measure(mid[0], mid[2], road.id);
    const clear = m.foot > 1.9 && m.covered > 2.4 && m.wall > 2.4 && m.road > 2 && !k.site.solidAt(mid[0], mid[2], 1.3);
    if (!clear) {
      rows.push(null);
      continue;
    }
    const H = 1.05 + noise(i, 0) * 0.16;
    rows.push([P(0.95 + noise(i, 1) * 0.05, -0.1), P(1.02 + noise(i, 2) * 0.08, H * 0.35), P(1.14 + noise(i, 3) * 0.08, H * 0.72), P(1.3 + noise(i, 4) * 0.09, H), P(2.1, H * 0.94), P(3.1, H * 0.35), P(3.9, -0.08)]);
  }
  const verts: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < rows.length; ) {
    let e = i;
    while (e < rows.length && rows[e]) e++;
    if (e - i >= 4) {
      const run = rows.slice(i, e) as P3[][];
      // both ends sink into the ground
      for (const end of [0, run.length - 1]) run[end] = run[end].map(([x, , z]) => [x, k.h(x, z) - 0.05, z]);
      for (let a = 0; a < run.length - 1; a++) {
        for (let b = 0; b < 6; b++) {
          const q = [run[a][b], run[a + 1][b], run[a + 1][b + 1], run[a][b + 1]] as const;
          g.color(b < 3 ? ['#a4502f', '#8f4327', '#b25c38'][(a + b * 2) % 3] : b === 3 ? '#7d5a33' : '#6b6a35', 0.94 + noise(a, b) * 0.08);
          if (up > 0) g.quad(q[0], q[1], q[2], q[3]);
          else g.quad(q[1], q[0], q[3], q[2]);
        }
      }
      const base = verts.length / 3;
      for (const r of run) for (const j of [0, 3, 4, 6]) verts.push(...r[j]);
      for (let a = 0; a < run.length - 1; a++) for (let b = 0; b < 3; b++) {
        const v = base + a * 4 + b;
        idx.push(v, v + 4, v + 5, v, v + 5, v + 1);
      }
      for (let a = 0; a < run.length; a++) k.site.add(run[a][3][0], run[a][3][2], 1.6);
    }
    i = Math.max(e, i + 1);
  }
  if (g.triangles) {
    k.plaster.world(g.build(), 1.4);
    k.game.physics.addTrimesh(new Float32Array(verts), new Uint32Array(idx));
    k.tally('landmark');
  }
  yield;
}

// ------------------------------------------------------------------ open water

/** The lake east of the campus and the mapped pools: only where the map has water. */
export function* openWater(k: Kit, water: Batch): Generator<void> {
  for (const a of k.game.campus.json.areas) {
    if (Math.abs(a.cx) > 1000 || Math.abs(a.cz) > 720) continue;
    if (a.kind === 'pool') {
      const hs = a.outer.map((p) => k.h(p[0], p[1]));
      const y = Math.max(...hs) + 0.14;
      const edge = new Geo();
      edge.color('#d9d5c8');
      band(edge, offsetRing(a.outer, 0.55), Math.min(...hs) - 0.3, y, true);
      const w = new Geo();
      w.color('#3f9fc4');
      band(w, a.outer, y - 0.05, y + 0.03, true);
      k.plaster.world(edge.build(), 3);
      water.world(w.build(), 3);
      k.tally('pool');
      continue;
    }
    if (a.kind !== 'water') continue;
    // grid clipped to the outline: level in the middle, pressed down to the bank at the rim
    const level = 74.75;
    const cell = 9;
    const g = new Geo();
    g.color('#4d6a66');
    const xs = a.outer.map((p) => p[0]);
    const zs = a.outer.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const z0 = Math.min(...zs);
    const nx = Math.ceil((Math.max(...xs) - x0) / cell);
    const nz = Math.ceil((Math.max(...zs) - z0) / cell);
    const id = new Map<number, number>();
    const vert = (i: number, j: number): number => {
      const key = i * 4096 + j;
      let v = id.get(key);
      if (v === undefined) {
        const x = x0 + i * cell;
        const z = z0 + j * cell;
        const deep = [[-1, 0], [1, 0], [0, -1], [0, 1]].every(([p, q]) => pointInPolygon(x + p * cell * 1.3, z + q * cell * 1.3, a.outer));
        const y = deep ? level : Math.min(level, k.h(x, z) - 0.12);
        id.set(key, (v = g.vert(x, y, z, 0, 1, 0, x * 0.21 + z * 0.05, z * 0.17 - x * 0.06)));
      }
      return v;
    };
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        if (!pointInPolygon(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell, a.outer)) continue;
        const [p, q, r, s] = [vert(i, j + 1), vert(i + 1, j + 1), vert(i + 1, j), vert(i, j)];
        g.tri(p, q, r);
        g.tri(p, r, s);
      }
      if (i % 12 === 11) yield;
    }
    water.world(g.build());
    k.tally('lake');
  }
}
