// Where everything grows. Deterministic: same campus on every load.
import type { Game } from '../../core/game';
import { distanceToRing, mulberry32, pointInRing, type XZ } from '../../world/campus';
import { LETTERING, mapTrees, RIBBONS, type Strip } from './data';
import { SP, SPECIES } from './geometry';
import { inArea, type Site } from './site';

/** Struct-of-arrays store for every single plant. */
export class Plants {
  n = 0;
  readonly pos: Float32Array; // x, y, z, scale
  readonly yaw: Float32Array;
  readonly sp: Uint8Array;
  readonly tint: Float32Array;
  /** true for a plant that would stand in front of the campus name */
  hides: ((sp: number, x: number, z: number) => boolean) | null = null;
  constructor(cap: number) {
    this.pos = new Float32Array(cap * 4);
    this.yaw = new Float32Array(cap);
    this.sp = new Uint8Array(cap);
    this.tint = new Float32Array(cap * 3);
  }
  add(sp: number, x: number, y: number, z: number, s: number, yaw: number, r: number, g: number, b: number): void {
    const i = this.n;
    if (i >= this.sp.length) return;
    // (checked here, after the dice are thrown, so leaving one tree out does not move all the others)
    if (this.hides?.(sp, x, z)) return;
    this.pos.set([x, y, z, s], i * 4);
    this.yaw[i] = yaw;
    this.sp[i] = sp;
    this.tint.set([r, g, b], i * 3);
    this.n++;
  }
}

/** A clipped hedge block or a square of bedding plants. */
export interface Block {
  bed: boolean;
  x: number;
  z: number;
  /** half vector along the block */
  hx: number;
  hz: number;
  hy: number;
  /** ground level at the middle, plus lift */
  y: number;
  w: number;
  h: number;
  tint: [number, number, number];
  /** solid height above ground; 0 = walk through */
  solid: number;
  /** sharply clipped: no loose leaves on the outline */
  sharp?: boolean;
}

const TINT: Record<Strip, [number, number, number]> = {
  green: [0.24, 0.42, 0.1],
  yellow: [0.55, 0.56, 0.08],
  maroon: [0.36, 0.045, 0.085], // copperleaf: a wine red that reads as a plant, not as turned soil
  silver: [0.5, 0.58, 0.44],
  letter: [0.62, 0.72, 0.12],
  yellowFlower: [0.98, 0.72, 0.05],
  whiteFlower: [0.95, 0.96, 0.98],
  redFlower: [0.8, 0.15, 0.06],
};

const GLYPH: Record<string, XZ[][]> = {
  B: [[[0, 0], [0, 1]], [[0, 1], [0.48, 1], [0.6, 0.86], [0.6, 0.64], [0.46, 0.52], [0, 0.52]], [[0.46, 0.52], [0.62, 0.38], [0.62, 0.14], [0.48, 0], [0, 0]]],
  I: [[[0.12, 0], [0.12, 1]]],
  T: [[[0, 1], [0.64, 1]], [[0.32, 0], [0.32, 1]]],
  S: [[[0.6, 0.86], [0.46, 1], [0.14, 1], [0, 0.86], [0, 0.64], [0.14, 0.52], [0.46, 0.48], [0.6, 0.36], [0.6, 0.14], [0.46, 0], [0.14, 0], [0, 0.14]]],
  '-': [[[0.05, 0.5], [0.4, 0.5]]],
  P: [[[0, 0], [0, 1]], [[0, 1], [0.48, 1], [0.6, 0.86], [0.6, 0.6], [0.48, 0.46], [0, 0.46]]],
  L: [[[0, 1], [0, 0], [0.56, 0]]],
  A: [[[0, 0], [0.32, 1], [0.64, 0]], [[0.13, 0.34], [0.51, 0.34]]],
  N: [[[0, 0], [0, 1]], [[0, 1], [0.6, 0]], [[0.6, 0], [0.6, 1]]],
  G: [[[0.6, 0.84], [0.46, 1], [0.14, 1], [0, 0.86], [0, 0.14], [0.14, 0], [0.46, 0], [0.6, 0.14], [0.6, 0.46], [0.34, 0.46]]],
  O: [[[0.14, 0], [0, 0.14], [0, 0.86], [0.14, 1], [0.46, 1], [0.6, 0.86], [0.6, 0.14], [0.46, 0], [0.14, 0]]],
};
const WIDTH: Record<string, number> = { I: 0.24, '-': 0.45 };

export class Planter {
  readonly plants: Plants;
  readonly blocks: Block[] = [];
  private r = mulberry32(20241);
  /** trunks already standing, for spacing */
  private spots = new Map<number, number[]>();
  private y: (x: number, z: number) => number;
  readonly skipped: string[] = [];

  constructor(
    private game: Game,
    private site: Site,
  ) {
    this.plants = new Plants(Math.round(34000 * Math.max(1, game.quality.treeDensity)));
    this.y = (x, z) => game.campus.heightAt(x, z);
    // nothing taller than a low shrub grows in front of a name board that asks for a clear view (the walls at the gate)
    const boards = game.heroes
      .markers('sign', true)
      .filter((m) => Number(m.extras.clear ?? 0) > 0)
      .map((m) => ({ x: m.position.x, z: m.position.z, fx: Math.sin(m.heading), fz: Math.cos(m.heading), half: Number(m.extras.w ?? 2) / 2 + 2.5 }));
    this.plants.hides = (sp, x, z) => {
      if (sp === SP.shrub || sp === SP.strap) return false;
      for (const b of boards) {
        const dx = x - b.x;
        const dz = z - b.z;
        const out = dx * b.fx + dz * b.fz;
        if (out > -0.5 && out < 14 && Math.abs(dx * b.fz - dz * b.fx) < b.half) return true;
      }
      return false;
    };
  }

  private room(x: number, z: number, rad: number): boolean {
    const cx = Math.floor(x / 8);
    const cz = Math.floor(z / 8);
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) {
      const l = this.spots.get((cx + i) * 4096 + cz + k);
      if (l) for (let q = 0; q < l.length; q += 3) if ((l[q] - x) ** 2 + (l[q + 1] - z) ** 2 < Math.max(rad, l[q + 2]) ** 2) return false;
    }
    return true;
  }

  /** Put a plant down; keeps canopies out of walls by shrinking them. False when there is no room. */
  put(sp: number, x: number, z: number, scale = 1, tint?: [number, number, number], space = 2.4): boolean {
    const s = SPECIES[sp];
    if (!this.site.free(x, z, s.trunk * scale, s.small ? 1.2 : 1.9)) return false;
    if (space > 0 && !this.room(x, z, space)) return false;
    const wall = this.site.near.wall;
    if (wall < 11 && !s.small) scale = Math.max(Math.min(scale, 0.42), Math.min(scale, (wall + 0.7) / s.radius));
    const r = this.r;
    const v = 0.82 + 0.34 * r();
    const t = tint ?? [v * (0.9 + 0.28 * r()), v, v * (0.82 + 0.3 * r())];
    this.plants.add(sp, x, this.y(x, z) - 0.05, z, scale, r() * 6.283, t[0], t[1], t[2]);
    if (space > 0) {
      const k = Math.floor(x / 8) * 4096 + Math.floor(z / 8);
      const l = this.spots.get(k);
      if (l) l.push(x, z, space);
      else this.spots.set(k, [x, z, space]);
    }
    return true;
  }

  /** As close to (x, z) as there is room. */
  private near(sp: number, x: number, z: number, scale = 1, tint?: [number, number, number], space = 2.4, reach = 7): boolean {
    for (let k = 0; k < 60; k++) {
      const d = reach * Math.sqrt(k / 60);
      if (this.put(sp, x + Math.cos(k * 2.39996) * d, z + Math.sin(k * 2.39996) * d, scale, tint, space)) return true;
    }
    this.skipped.push(`${SPECIES[sp].name} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    return false;
  }

  *campus(): Generator<void> {
    const j = this.game.campus.json;
    const r = this.r;
    const area = (id: string) => j.areas.find((a) => a.id === id);
    const road = (id: string) => j.roads.find((q) => q.id === id)?.pts ?? [];
    const lawn = area('w374541874')!;
    const flag = ['w374543872', 'w374542451', 'w374542452', 'w374542453', 'w374542454', 'w374542455', 'w374542456'].map((id) => area(id)!).filter(Boolean);

    // ---- flag lawn: four palm clusters in their raised beds, a dark conifer between each pair
    const beds: XZ[] = [[201.7, -98.55], [200.05, -106.7], [171.35, -135.4], [161, -137.6]];
    for (const [x, z] of beds) for (let k = 0; k < 4; k++) this.put(SP.royal, x + Math.cos(k * 1.571 + 0.4) * 1.15, z + Math.sin(k * 1.571 + 0.4) * 1.15, 0.78 + 0.16 * r(), undefined, 0.8);
    this.near(SP.araucaria, 204.4, -103.2, 0.95);
    this.near(SP.araucaria, 166.6, -139.4, 0.95);
    // ---- the other mapped trees
    for (const t of j.trees) if (!beds.some((b) => Math.hypot(b[0] - t.x, b[1] - t.z) < 3)) this.near(SP.round, t.x, t.z, 1.05, undefined, 2, 2.5);

    // ---- main avenue: one row of royal palms on the median, bougainvillea bowls between them
    const west = road('w359871143');
    const east = road('w274058595');
    const mid = (x: number, z: number): { x: number; z: number; gap: number } => {
      const o = { x: 0, z: 0, i: 0 };
      const d = distToLine(x, z, east, o);
      return { x: (x + o.x) / 2, z: (z + o.z) / 2, gap: d - 4.2 };
    };
    const walk = resample(west, 4.5);
    walk.forEach(([x, z], i) => {
      const m = mid(x, z);
      if (m.gap < 1.9 || m.gap > 14) return;
      if (i % 2 === 0) this.put(SP.royal, m.x, m.z, 0.95 + 0.14 * r(), undefined, 2);
      else if (i % 4 === 1) this.put(SP.bowl, m.x, m.z, 1.05, magenta(r), 1.5);
    });
    const onMedian = (x: number, z: number): boolean => {
      const o = { x: 0, z: 0, i: 0 };
      const a = distToLine(x, z, west, o);
      const wx = o.x;
      const wz = o.z;
      const b = distToLine(x, z, east, o);
      return a < 12 && b < 12 && (wx - x) * (o.x - x) + (wz - z) * (o.z - z) < 0;
    };
    // the two palms beside the gatehouse
    this.near(SP.royal, -250.5, 397, 1.05, undefined, 1.5, 5);
    this.near(SP.royal, -234.5, 401, 1.05, undefined, 1.5, 5);
    yield;

    // ---- lawn edges: clipped round trees, far apart
    const long: [XZ, XZ][] = [[[-104, 119.9], [120, -105.6]], [[-52, 163.4], [168.2, -58]]];
    long.forEach(([a, b], side) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let d = 14; d < len - 8; d += 38) {
        const t = d / len;
        const px = a[0] + (b[0] - a[0]) * t + (side ? -1 : 1) * 1.9;
        const pz = a[1] + (b[1] - a[1]) * t + (side ? -1 : 1) * 1.9;
        this.near(SP.ball, px, pz, 0.95 + 0.2 * r(), [0.85, 0.95, 0.85], 2, 2);
      }
    });

    // ---- hostel side of the lawn roads: a row of clipped trees behind the hedge
    for (const id of ['w359871145', 'w274058596']) {
      const line = resample(road(id), 9);
      for (let i = 1; i < line.length; i++) {
        const [x, z] = line[i];
        const dx = x - line[i - 1][0];
        const dz = z - line[i - 1][1];
        const l = Math.hypot(dx, dz) || 1;
        const sg = distanceToRing(x - (dz / l) * 6, z + (dx / l) * 6, lawn.outer) > distanceToRing(x + (dz / l) * 6, z - (dx / l) * 6, lawn.outer) ? 1 : -1;
        for (let o = 8.6; o < 13; o += 0.6) {
          const kind = i % 5 === 2 ? SP.ball : SP.column;
          if (this.put(kind, x - (dz / l) * o * sg, z + (dx / l) * o * sg, 1.05 + 0.35 * r(), [0.92, 1, 0.8], 3)) break;
        }
      }
    }

    // ---- named planting
    this.near(SP.bamboo, 122, -163, 1.05, undefined, 2, 9); // Ice n Spice
    this.near(SP.bamboo, 107, -166, 0.95, undefined, 2, 9);
    this.near(SP.bamboo, 118, 101, 1.1, undefined, 2, 10); // behind C-Mess
    this.near(SP.rain, 279, -44, 0.85, undefined, 6, 14); // the big tree at SubSpot / Food King
    this.near(SP.rain, -52, -62, 0.8, undefined, 6, 14);
    for (const [x, z] of [[-268, -200], [-270, -188], [-256, -216], [-272, -170], [-262, -226]] as XZ[]) this.near(SP.coconut, x, z, 0.9 + 0.25 * r(), undefined, 2.5, 8);
    const park = area('w1043640479');
    if (park) for (const [x, z] of resample([...park.outer, park.outer[0]], 6)) {
      const k = 1 - 3 / Math.max(5, Math.hypot(x - park.cx, z - park.cz));
      this.put(SP.bougainvillea, park.cx + (x - park.cx) * k, park.cz + (z - park.cz) * k, 0.8 + 0.4 * r(), magenta(r), 1.5);
    }
    // squat bowls on the forecourt in front of the dome
    for (let k = -3; k <= 3; k++) if (k) this.put(SP.bowl, 222.5 + k * 5.2 * 0.71, -153 + k * 5.2 * 0.71, 0.95, magenta(r), 1.5);
    // a small tree in every courtyard that has room
    for (const b of j.buildings) {
      if (!b.inside) continue;
      for (const h of b.holes) {
        let x = 0;
        let z = 0;
        for (const p of h) {
          x += p[0] / h.length;
          z += p[1] / h.length;
        }
        if (pointInRing(x, z, h) && distanceToRing(x, z, h) > 4) this.put(SP.frangipani, x + 0.8, z + 0.8, 1.1, undefined, 2);
      }
    }
    yield;

    // ---- every tree symbol on the official map
    const islands = ['w1479724983', 'w1479724984', 'w1479724985'].map((id) => area(id)!).filter(Boolean);
    const T = mapTrees();
    const density = this.game.quality.treeDensity;
    // The lawns in front of the library are open: the owner remembers one or two trees there, not a grove (the
    // official map draws sixteen symbols on the library lawn alone). The mapped tree on the library lawn stays,
    // plus one map tree on each lawn; the clipped row along the forecourt's edge (z below -100) is left alone.
    const libLawns = ['w374545701', 'w374545702'].map((id) => area(id)!).filter(Boolean);
    const libKeep: XZ[] = [[226.6, -42], [256.8, -78.6]];
    const onLibLawn = (x: number, z: number) =>
      z > -100 && !libKeep.some((k) => Math.hypot(k[0] - x, k[1] - z) < 0.3) && libLawns.some((a) => inArea(a, x, z) || distanceToRing(x, z, a.outer) < 3);
    for (let i = 0; i < T.length; i += 2) {
      if (i % 700 === 0) yield;
      const x = T[i] / 10;
      const z = T[i + 1] / 10;
      const first = this.plants.n;
      const roll = r();
      const roll2 = r();
      if (density < 1 && r() > 0.3 + density * 0.7) continue;
      if (inArea(lawn, x, z) || distanceToRing(x, z, lawn.outer) < 2.5) continue;
      if (flag.some((a) => inArea(a, x, z) || distanceToRing(x, z, a.outer) < 2)) continue;
      if (onMedian(x, z)) continue;
      if (islands.some((a) => inArea(a, x, z) || distanceToRing(x, z, a.outer) < 3)) continue; // low planting only
      const lawnSide = distanceToRing(x, z, lawn.outer);
      const m = this.site.measure(x, z);
      const byRoad = m.road < 6;
      const byWall = m.wall < 6;
      let sp = SP.round;
      let s = 0.95 + 0.45 * roll2;
      let space = 2.6;
      let tint: [number, number, number] | undefined;
      if (lawnSide < 15 && byRoad && !byWall && roll < 0.72) {
        sp = roll < 0.55 ? SP.column : SP.ball;
        s = 0.95 + 0.3 * roll2;
        tint = [0.92, 1, 0.8];
      } else if (Math.hypot(x - 208, z + 138) < 58) {
        // the dark clipped mass in front of the main building's wings
        sp = SP.round;
        s = 0.55 + 0.12 * roll2;
        tint = [0.62, 0.74, 0.66];
      } else if (x < -205 && z < -60 && roll < 0.26) sp = SP.coconut;
      else if (byWall) {
        sp = roll < 0.24 ? SP.column : roll < 0.36 ? SP.frangipani : roll < 0.66 ? SP.airy : SP.round;
        s *= sp === SP.column ? 1.1 : 0.85;
      } else if (roll < 0.1 && m.wall > 7) {
        sp = SP.rain;
        s = 0.8 + 0.35 * roll2;
        space = 5.5;
      } else if (roll < 0.42) sp = SP.airy;
      else if (roll < 0.45) sp = SP.coconut;
      else if (roll < 0.485) {
        sp = SP.flowering;
        tint = roll2 < 0.55 ? [0.85, 0.13, 0.03] : [0.95, 0.66, 0.04];
      }
      // the map and the mapped roads differ by a metre or two: step aside instead of giving up
      let done = this.put(sp, x, z, s, tint, space);
      for (let k = 0; !done && k < 14; k++) {
        const a = k * 2.39996 + roll * 6;
        const d = 1.4 + k * 0.17;
        done = this.put(sp, x + Math.cos(a) * d, z + Math.sin(a) * d, s, tint, Math.min(space, 3.2));
      }
      // undergrowth around the trunks
      if (roll2 < 0.62 * density && lawnSide > 14) {
        const a = roll * 63;
        const what = roll2 < 0.05 ? SP.bougainvillea : roll2 < 0.12 ? SP.strap : SP.shrub;
        this.put(what, x + Math.cos(a) * 2.4, z + Math.sin(a) * 2.4, 0.7 + 0.7 * roll, what === SP.bougainvillea ? magenta(r) : undefined, 1);
        if (roll2 < 0.3) this.put(SP.shrub, x + Math.cos(a + 2) * 3, z + Math.sin(a + 2) * 3, 0.6 + 0.6 * roll2, undefined, 1);
      }
      // taken back out only now, so that every other tree on the campus stays exactly as it was
      if (onLibLawn(x, z)) this.plants.n = first;
    }
    yield;

    // ---- hedges, ribbons, beds
    this.lawnHedges(lawn.outer);
    for (const rb of RIBBONS) this.ribbon(rb.pts, rb.width, rb.colours);
    this.lettering();
    yield;
    const bedColour: Strip[] = ['yellowFlower', 'green', 'maroon', 'silver', 'maroon', 'yellow'];
    flag.slice(1).forEach((a, i) => this.fillBed(a.outer, bedColour[i % bedColour.length], 1.15));
    // roundabout island at the gate and the lawns around the library
    const island = area('w1479724983');
    if (island) for (let k = 0; k < 26; k++) {
      const a = (k / 26) * 6.283;
      this.block(true, island.cx + Math.cos(a) * 4, island.cz + Math.sin(a) * 4, -Math.sin(a) * 0.5, Math.cos(a) * 0.5, 1.1, 0.5, k % 2 ? 'yellowFlower' : 'green', 0);
    }
    for (const id of ['w374545701', 'w374545702', 'w374545703']) {
      const a = area(id);
      if (a) this.edge([...a.outer, a.outer[0]], insideOf(a.outer), [0.8, 1.2, 1.7], 0.8, 0.75, (d) => (Math.floor(d / 16) % 3 === 1 ? 'maroon' : 'green'), 22, 3.2);
    }
    // hostel side of both lawn roads: green hedge between footpath and buildings
    for (const id of ['w359871145', 'w274058596']) this.edge(road(id), (x, z) => !pointInRing(x, z, lawn.outer) && distanceToRing(x, z, lawn.outer) > 6, [6.3, 6.9, 7.6, 5.6, 5, 8.4, 4.4, 3.6, 2.9], 0.9, 0.85, () => 'green', 26, 3.4);
    // the hedge in front of Ice n Spice
    this.edge([[128, -141], [112, -151]], () => true, [0, 0.6, 1.2, 1.8, 2.5, 3.2], 0.8, 0.8, () => 'maroon', 40, 3);
  }

  // ------------------------------------------------------------ hedges

  private block(bed: boolean, x: number, z: number, hx: number, hz: number, w: number, h: number, c: Strip, solid: number, lift = 0): void {
    const y0 = this.y(x - hx, z - hz);
    const y1 = this.y(x + hx, z + hz);
    const v = 0.88 + 0.24 * this.r();
    let flip = 1;
    const t = TINT[c];
    // turn every other bed around, so a long row does not repeat the same plants
    if (bed && (Math.floor(x * 7.3) ^ Math.floor(z * 5.1)) & 1) {
      hx = -hx;
      hz = -hz;
      flip = -1;
    }
    this.blocks.push({ bed, x, z, hx, hz, hy: ((y1 - y0) / 2) * flip, y: (y0 + y1) / 2 + lift, w, h, tint: [t[0] * v, t[1] * v, t[2] * v], solid });
  }

  private blockFree(x: number, z: number, hx: number, hz: number, w: number): boolean {
    const half = w / 2;
    for (let k = -1; k <= 1; k++) {
      const px = x + hx * k;
      const pz = z + hz * k;
      if (this.site.blocked(px, pz)) return false;
      const m = this.site.measure(px, pz);
      if (m.road < half + 0.3 || m.foot < half + 0.25 || m.wall < half + 0.9 || m.court < half + 0.6) return false;
    }
    return this.site.free(x, z, 0.1, 0.5);
  }

  /** A length of hedge or, for flower colours, bedding plants in the same footprint. */
  private piece(a: XZ, b: XZ, w: number, h: number, c: Strip): boolean {
    const x = (a[0] + b[0]) / 2;
    const z = (a[1] + b[1]) / 2;
    const hx = (b[0] - a[0]) / 2;
    const hz = (b[1] - a[1]) / 2;
    if (!this.blockFree(x, z, hx, hz, w)) return false;
    if (c.endsWith('Flower')) {
      this.block(true, x - hx / 2, z - hz / 2, hx / 2, hz / 2, w, h * 0.95, c, 0);
      this.block(true, x + hx / 2, z + hz / 2, hx / 2, hz / 2, w, h * 0.95, c, 0);
    } else this.block(false, x, z, hx * 1.03, hz * 1.03, w, h, c, h);
    return true;
  }

  /** Hedge along a line, pushed sideways to the first offset that keeps clear of the path. */
  private edge(line: XZ[], side: (x: number, z: number) => boolean, offsets: number[], w: number, h: number, colour: (d: number) => Strip, gapEvery: number, gap: number): void {
    let run = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1.2) {
        run += len;
        continue;
      }
      const ux = (b[0] - a[0]) / len;
      const uz = (b[1] - a[1]) / len;
      const cx = (a[0] + b[0]) / 2;
      const cz = (a[1] + b[1]) / 2;
      const sg = side(cx - uz * 3, cz + ux * 3) ? 1 : side(cx + uz * 3, cz - ux * 3) ? -1 : 0;
      if (sg) {
        const n = Math.max(1, Math.round(len / 2));
        let best = offsets[0];
        let score = -1;
        for (const o of offsets) {
          let ok = 0;
          for (let k = 0; k < n; k++) {
            const t = ((k + 0.5) / n) * len;
            if (this.blockFree(a[0] + ux * t - uz * o * sg, a[1] + uz * t + ux * o * sg, (ux * len) / n / 2, (uz * len) / n / 2, w)) ok++;
          }
          if (ok > score + n * 0.08) {
            score = ok;
            best = o;
          }
        }
        for (let k = 0; k < n; k++) {
          const t0 = (k / n) * len;
          const t1 = ((k + 1) / n) * len;
          if ((run + t0) % gapEvery < gap) continue;
          const ox = -uz * best * sg;
          const oz = ux * best * sg;
          this.piece([a[0] + ux * t0 + ox, a[1] + uz * t0 + oz], [a[0] + ux * t1 + ox, a[1] + uz * t1 + oz], w, h, colour(run + t0));
        }
      }
      run += len;
    }
  }

  private lawnHedges(ring: XZ[]): void {
    const cycle: Strip[] = ['maroon', 'maroon', 'whiteFlower', 'maroon', 'green', 'maroon', 'yellowFlower', 'maroon', 'silver', 'redFlower'];
    this.edge([...ring, ring[0]], insideOf(ring), [0.6, 0.9, 1.2, 1.6, 2.1, 2.7], 1, 0.7, (d) => cycle[Math.floor(d / 9) % cycle.length], 41, 3.2);
  }

  private ribbon(pts: XZ[], w: number, colours: Strip[]): void {
    const line = resample(smooth(pts), 2);
    for (let i = 1; i < line.length; i++) {
      if (i % 19 < 2) continue; // stepping gaps, so the lawn can be crossed anywhere
      this.piece(line[i - 1], line[i], w, 0.62, colours[Math.min(colours.length - 1, Math.floor((i / line.length) * colours.length))]);
    }
  }

  /** Hedge letters clipped like a bank: the tops climb from the front of GOA to the back of BITS-PILANI, so both rows read from the cross road. */
  private lettering(): void {
    const H = 3.3;
    const ex: XZ = [-0.7105, -0.7037]; // reading direction
    const ey: XZ = [-0.7037, 0.7105]; // away from the reader
    LETTERING.lines.forEach((text, row) => {
      const adv = (c: string) => ((WIDTH[c] ?? 0.62) + 0.3) * H * 0.78;
      const total = [...text].reduce((s, c) => s + adv(c), 0) - 0.3 * H * 0.78;
      let u = -total / 2;
      const v0 = -row * (H + 1.9) - H / 2;
      for (const ch of text) {
        for (const stroke of GLYPH[ch] ?? []) {
          for (let i = 1; i < stroke.length; i++) {
            const at = (p: XZ): { x: number; z: number } => {
              const a = u + p[0] * H * 0.78;
              const b = v0 + p[1] * H;
              return { x: LETTERING.x + ex[0] * a + ey[0] * b, z: LETTERING.z + ex[1] * a + ey[1] * b };
            };
            const p = at(stroke[i - 1]);
            const q = at(stroke[i]);
            const L = Math.hypot(q.x - p.x, q.z - p.z);
            const k = (L / 2 + 0.24) / L;
            const top = (t: number) => (row ? 0.16 : 0.92) + 0.62 * t;
            const m = (stroke[i - 1][1] + stroke[i][1]) / 2;
            const tall = 1.8;
            this.block(false, (p.x + q.x) / 2, (p.z + q.z) / 2, (q.x - p.x) * k, (q.z - p.z) * k, 0.62, tall, 'letter', top(m), top(m) - tall);
            this.blocks[this.blocks.length - 1].sharp = true;
            this.blocks[this.blocks.length - 1].hy += ((top(stroke[i][1]) - top(stroke[i - 1][1])) / 2) * k * 2;
          }
        }
        u += adv(ch);
      }
    });
  }

  private fillBed(ring: XZ[], c: Strip, step: number): void {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const [x, z] of ring) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) {
      if (!pointInRing(x, z, ring) || distanceToRing(x, z, ring) < 0.45 || !this.site.free(x, z, 0.35, 0.8)) continue;
      const a = Math.floor(this.r() * 4) * 1.5708;
      this.block(c.endsWith('Flower'), x, z, Math.cos(a) * step * 0.52, Math.sin(a) * step * 0.52, step * 1.04, 0.42 + 0.06 * this.r(), c, 0);
    }
  }

  // ------------------------------------------------------------ the world outside

  *forest(): Generator<void> {
    const g = this.game.campus.ground;
    const site = this.site;
    const r = mulberry32(777);
    const density = this.game.quality.treeDensity;
    const step = 8.4 / Math.sqrt(Math.max(0.4, density));
    let c = 0;
    // single trees on the detailed terrain
    for (let z = g.z0 + 6; z < g.z1 - 6; z += step) {
      for (let x = g.x0 + 6; x < g.x1 - 6; x += step) {
        const px = x + (r() - 0.5) * step * 0.95;
        const pz = z + (r() - 0.5) * step * 0.95;
        const roll = r();
        const roll2 = r();
        const cov = site.coverAt(px, pz);
        if (roll > cov * cov) continue;
        const y = this.y(px, pz);
        if (y < 1.6 || !site.free(px, pz, 0.5, 3)) continue;
        const q = roll2 * cov;
        const sp = roll2 < 0.06 ? SP.coconut : roll2 < 0.13 ? SP.rain : roll2 < 0.4 ? SP.airy : roll2 < 0.415 ? SP.flowering : roll2 < 0.44 ? SP.bamboo : SP.round;
        const v = 0.66 + 0.42 * r();
        const t: [number, number, number] = sp === SP.flowering ? [0.85, 0.2, 0.03] : [v * (0.85 + 0.35 * r()), v, v * (0.75 + 0.35 * r())];
        this.plants.add(sp, px, y - 0.1, pz, 0.8 + 0.45 * r() + 0.1 * q, r() * 6.283, t[0], t[1], t[2]);
        if (cov > 0.9 && r() < 0.35 && site.free(px + 2.5, pz + 1, 0.5, 1)) this.plants.add(SP.shrub, px + 2.5, this.y(px + 2.5, pz + 1) - 0.1, pz + 1, 1.2 + r(), r() * 6.283, v, v, v * 0.9);
      }
      if (++c % 14 === 0) yield;
    }
  }

  /** Cheap clumps out to the horizon hills; never re-sorted. */
  *hills(): Generator<void, Plants> {
    const g = this.game.campus.ground;
    const r = mulberry32(4242);
    const q = this.game.quality;
    const R = Math.min(this.site.coverHalf, q.viewDistance * 1.45);
    const out = new Plants(16000);
    const k = 1 / Math.sqrt(Math.max(0.35, q.treeDensity));
    let c = 0;
    for (const [r0, r1, step, size] of [[0, 1500, 21 * k, 1], [1500, R, 47 * k, 2.1]]) {
      for (let z = -r1; z < r1; z += step) {
        for (let x = -r1; x < r1; x += step) {
          const px = x + (r() - 0.5) * step;
          const pz = z + (r() - 0.5) * step;
          const roll = r();
          const d = Math.hypot(px, pz);
          if (d < r0 || d > r1 || g.contains(px, pz)) continue;
          const cov = this.site.coverAt(px, pz);
          if (roll > cov * cov * 0.95 || this.y(px, pz) < 3) continue;
          const v = 0.62 + 0.3 * r();
          out.add(SP.clump, px, this.y(px, pz) - 1.2 * size, pz, size * (0.75 + 0.4 * r()), 0, v * (0.9 + 0.3 * r()), v, v * (0.8 + 0.3 * r()));
        }
        if (++c % 20 === 0) yield;
      }
    }
    return out;
  }
}

const magenta = (r: () => number): [number, number, number] => {
  const v = 0.8 + 0.3 * r();
  return [0.72 * v, 0.055 * v, 0.36 * v];
};
const insideOf = (ring: XZ[]) => (x: number, z: number) => pointInRing(x, z, ring);

function resample(line: XZ[], step: number): XZ[] {
  const out: XZ[] = [];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const len = Math.hypot(bx - ax, bz - az);
    let d = carry;
    for (; d < len; d += step) out.push([ax + ((bx - ax) * d) / len, az + ((bz - az) * d) / len]);
    carry = d - len;
  }
  return out;
}

/** Catmull-Rom through the points. */
function smooth(p: XZ[]): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[i];
    const c = p[i + 1];
    const d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      const f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

function distToLine(x: number, z: number, line: XZ[], out: { x: number; z: number; i: number }): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const dx = line[i][0] - ax;
    const dz = line[i][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
    if (d < best) {
      best = d;
      out.x = ax + t * dx;
      out.z = az + t * dz;
      out.i = i;
    }
  }
  return best;
}
