// Where living things belong: lawns, lawn edges, wooded ground, roof edges and trees. Built from the map in
// small slices after the game has started.
import type { Game } from '../../core/game';
import { pointInPolygon, type Area, type XZ } from '../../world/campus';
import { rng } from '../weather/look';
import { Field } from './field';

type Plant = [string, number, number, number];

export class Sites {
  readonly lawn = new Field();
  readonly edge = new Field();
  readonly wood = new Field();
  readonly roof = new Field();
  readonly tree = new Field();
  ready = false;

  constructor(private game: Game) {}

  *build(): Generator<void> {
    const g = this.game;
    const rand = rng(3131);
    const j = g.campus.json;
    const solid = j.buildings.filter((b) => b.inside);
    const clear = (x: number, z: number) => !solid.some((b) => Math.abs(b.cx - x) < 95 && Math.abs(b.cz - z) < 95 && pointInPolygon(x, z, b.outer));

    const fill = function* (a: Area, step: number, out: Field, keep?: (x: number, z: number) => boolean): Generator<void> {
      const [x0, x1, z0, z1] = bounds(a.outer);
      let n = 0;
      for (let x = Math.max(x0, -800); x < Math.min(x1, 790); x += step) {
        for (let z = Math.max(z0, -560); z < Math.min(z1, 560); z += step) {
          if (++n % 60 === 0) yield;
          const px = x + rand() * step;
          const pz = z + rand() * step;
          if (keep && !keep(px, pz)) continue;
          if (pointInPolygon(px, pz, a.outer, a.holes)) out.add(px, pz);
        }
      }
    };

    for (const a of j.areas) {
      if (a.inside && (a.kind === 'garden' || a.kind === 'grass')) {
        yield* fill(a, 6, this.lawn, clear);
        // clear of the hedges
        ring(a.outer, 5, -4.2,
           (x, z, d) => this.edge.add(x, z, d));
      }
    }
    yield;
    // woods on the campus and just over the wall, where the player can see into them
    const near = (x: number, z: number) => g.boundary.contains(x, z) || Math.abs(g.boundary.distance(x, z)) < 45;
    for (const a of j.areas) if (a.kind === 'wood') yield* fill(a, 8, this.wood, near);
    yield;
    for (const b of solid) {
      if (b.area < 90) continue;
      ring(b.outer, 3.5, -0.3, (x, z, d) => this.roof.add(x, z, d));
      yield;
    }

    const veg = g.service<{ plants?: () => Plant[] }>('vegetation');
    let n = 0;
    for (const p of veg?.plants?.() ?? []) {
      if (p[3] > 0 && /rain|round|airy|flowering|fig|mango/.test(p[0]) && g.boundary.contains(p[1], p[2])) this.tree.add(p[1], p[2]);
      if (++n % 400 === 0) yield;
    }
    if (!this.tree.x.length) for (const t of j.trees) this.tree.add(t.x, t.z);
    this.ready = true;
  }
}

function bounds(o: XZ[]): [number, number, number, number] {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const [x, z] of o) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  return [x0, x1, z0, z1];
}

/** Points along an outline, moved `off` metres outwards (negative: inwards), with the heading of the edge. */
function ring(o: XZ[], step: number, off: number, out: (x: number, z: number, dir: number) => void): void {
  let area = 0;
  for (let i = 0; i < o.length; i++) {
    const [ax, az] = o[i];
    const [bx, bz] = o[(i + 1) % o.length];
    area += ax * bz - bx * az;
  }
  const s = area > 0 ? 1 : -1;
  for (let i = 0; i < o.length; i++) {
    const [ax, az] = o[i];
    const [bx, bz] = o[(i + 1) % o.length];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 1.5) continue;
    const ux = (bx - ax) / l;
    const uz = (bz - az) / l;
    for (let d = 0.8; d < l - 0.6; d += step) out(ax + ux * d + uz * s * off, az + uz * d - ux * s * off, Math.atan2(ux, uz));
  }
}
