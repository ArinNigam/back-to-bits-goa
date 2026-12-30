import type { Campus, XZ } from '../../world/campus';
import type { Hero, Marker } from '../../world/hero';

export type Trip = 'east' | 'west' | 'in' | 'out' | 'delivery' | 'park';

function between(a: XZ, b: XZ, t: number): XZ {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
function length(a: XZ, b: XZ) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
function at(m: Marker): XZ {
  return [m.position.x, m.position.z];
}

// Clip each turn to a few metres. Rounding a whole long OSM segment would cut the
// corner across the lawn, especially where the slip road meets the roundabout.
function round(points: XZ[]) {
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1];
    const d = Math.min(6, length(a, b) * 0.46, length(b, c) * 0.46);
    const u = between(b, a, d / length(b, a)),
      v = between(b, c, d / length(b, c));
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      result.push(between(between(u, b, t), between(b, v, t), t));
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

export class Pose {
  x = 0;
  z = 0;
  yaw = 0;
}

// Arc lengths are in metres. No spline fitting or nearest-road searches at runtime.
export class Route {
  readonly points: XZ[];
  readonly distance: number[] = [0];
  readonly length: number;
  readonly stop: number;
  readonly bump: number;
  readonly junction: number;
  constructor(
    readonly trip: Trip,
    points: XZ[],
    stop?: Marker,
    breaker?: Marker,
    junction?: XZ,
  ) {
    const p = (this.points = round(points));
    for (let i = 1; i < p.length; i++) this.distance.push(this.distance[i - 1] + length(p[i - 1], p[i]));
    this.length = this.distance[p.length - 1];
    this.stop = stop ? this.nearest(at(stop)) : Infinity;
    this.bump = breaker ? this.nearest(at(breaker)) : Infinity;
    this.junction = junction ? this.nearest(junction) : Infinity;
  }

  nearest([x, z]: XZ) {
    let d = Infinity,
      s = 0;
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1],
        b = this.points[i];
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
      const delta = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (delta < d) {
        d = delta;
        s = this.distance[i - 1] + length(a, b) * t;
      }
    }
    return s;
  }

  sample(s: number, out: Pose) {
    let lo = 0,
      hi = this.distance.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (s < this.distance[mid]) hi = mid;
      else lo = mid;
    }
    const a = this.points[lo],
      b = this.points[hi];
    const t = (s - this.distance[lo]) / (this.distance[hi] - this.distance[lo]);
    out.x = a[0] + (b[0] - a[0]) * t;
    out.z = a[1] + (b[1] - a[1]) * t;
    out.yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  }
}

// Both carriageways are one-way. Keep the outer lane free for the slip roads.
// In the x-east, z-south frame the driver's left is (dz, -dx).
function lane(points: XZ[], offset: number): XZ[] {
  return points.map(([x, z], i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)];
    const k = offset / length(a, b);
    return [x + (b[1] - a[1]) * k, z - (b[0] - a[0]) * k];
  });
}

export function routes(campus: Campus, gate: Hero) {
  const road = (id: string) => campus.json.roads.find((r) => r.id === id)!.pts;
  const clip = ([x, z]: XZ) => x >= -930 && z < 710;
  const east = [...road('w178427522').filter(clip), ...road('w308000512').slice(1).filter(clip)];
  const west = road('w308000506').filter(clip);
  const circle = road('w274058591'),
    slip = road('w274058592'),
    exit = road('w274058593');
  const inbound = road('w274058595'),
    outbound = road('w359871143');
  const stop = (key: string) => gate.marker('stop', key)!;
  const bump = (key: string) => gate.marker('breaker', key)!;
  const approach = [
    ...lane(
      east.filter((p) => p[0] <= slip[0][0]),
      1.85,
    ),
    slip[1],
    between(slip[1], slip[2], 0.9),
    circle[31],
    ...circle.slice(0, 5),
  ];
  const departure = [
    ...circle.slice(15, 18),
    between(exit[0], exit[1], 0.06),
    exit[1],
    ...lane(
      east.filter((p) => p[0] >= exit[2][0]),
      1.85,
    ),
  ];
  return {
    east: new Route('east', lane(east, -1.6)),
    west: new Route('west', lane(west, -1.3)),
    shoulder: new Route('west', lane(west, 2.7)),
    in: new Route(
      'in',
      [...approach, [-249.1, 413.2], at(bump('in')), at(stop('in')), ...inbound.slice(1)],
      stop('in'),
      bump('in'),
      slip[0],
    ),
    out: new Route(
      'out',
      [
        ...outbound.slice(0, -2),
        at(bump('out')),
        at(stop('out')),
        outbound.at(-2)!,
        [-237.2, 410.8],
        ...circle.slice(11, 15),
        ...departure,
      ],
      stop('out'),
      bump('out'),
      exit[2],
    ),
    delivery: new Route(
      'delivery',
      [...approach, ...circle.slice(5, 12), at(stop('delivery')), circle[14], ...departure],
      stop('delivery'),
      undefined,
      slip[0],
    ),
    park: new Route('park', [slip[1], slip[2]]),
  };
}
