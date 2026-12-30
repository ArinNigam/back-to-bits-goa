// Which way a direction board has to point: shortest way over the mapped roads from the junction to the place.
import type { CampusJson } from '../../world/campus';

export class Routes {
  private at = new Map<number, [number, number]>();
  private adj = new Map<number, { to: number; w: number; car: boolean }[]>();

  constructor(j: CampusJson) {
    for (const r of j.roads) {
      if (r.kind === 'trunk' || r.kind === 'steps') continue;
      const foot = ['footway', 'path', 'track', 'pedestrian'].includes(r.kind);
      for (let i = 0; i < r.nodes.length && i < r.pts.length; i++) {
        this.at.set(r.nodes[i], r.pts[i]);
        if (!i) continue;
        const w = Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]) * (foot ? 1.35 : 1);
        this.link(r.nodes[i - 1], r.nodes[i], w, !foot);
        this.link(r.nodes[i], r.nodes[i - 1], w, !foot);
      }
    }
  }

  private link(a: number, b: number, w: number, car: boolean): void {
    const l = this.adj.get(a);
    if (l) l.push({ to: b, w, car });
    else this.adj.set(a, [{ to: b, w, car }]);
  }

  nearest(x: number, z: number, car = false): number {
    let best = -1;
    let bd = Infinity;
    for (const [n, p] of this.at) {
      const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (d < bd && (!car || this.adj.get(n)!.some((e) => e.car))) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  /** distances from one node to all others */
  private tree(from: number): Map<number, number> {
    const dist = new Map<number, number>([[from, 0]]);
    const heap: [number, number][] = [[0, from]];
    const push = (v: [number, number]) => {
      heap.push(v);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[i][0] <= heap[c][0]) break;
          [heap[c], heap[i]] = [heap[i], heap[c]];
          i = c;
        }
      }
      return top;
    };
    while (heap.length) {
      const [d, n] = pop();
      if (d > dist.get(n)!) continue;
      for (const e of this.adj.get(n) ?? []) {
        const nd = d + e.w;
        if (nd < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, nd);
          push([nd, e.to]);
        }
      }
    }
    return dist;
  }

  private cache = new Map<string, Map<number, number>>();

  /**
   * Turn in degrees (0 = straight on, positive = right) for somebody arriving at `node` while moving along
   * (dx, dz), or null when the place lies behind them.
   */
  turn(node: number, dx: number, dz: number, x: number, z: number): { deg: number; metres: number } | null {
    const key = `${x},${z}`;
    let t = this.cache.get(key);
    if (!t) this.cache.set(key, (t = this.tree(this.nearest(x, z))));
    let n = node;
    let run = 0;
    const from = this.at.get(node)!;
    let here = from;
    const metres = t.get(node) ?? Infinity;
    if (metres === Infinity || metres < 12) return null;
    while (run < 22) {
      let next = -1;
      let bd = Infinity;
      let w = 0;
      for (const e of this.adj.get(n) ?? []) {
        const d = e.w + (t.get(e.to) ?? Infinity);
        if (d < bd) {
          bd = d;
          next = e.to;
          w = e.w;
        }
      }
      if (next < 0 || (t.get(n) ?? 0) <= 0) break;
      n = next;
      const p = this.at.get(n)!;
      // stop inside a long leg so a far bend does not skew the arrow
      const k = Math.min(1, (22 - run) / Math.max(0.1, w));
      here = [here[0] + (p[0] - here[0]) * k, here[1] + (p[1] - here[1]) * k];
      run += w;
      if (k < 1) break;
    }
    const vx = here[0] - from[0];
    const vz = here[1] - from[1];
    if (Math.hypot(vx, vz) < 3) return null;
    // +x east, +z south: a positive cross product means a turn to the right
    const deg = (Math.atan2(dx * vz - dz * vx, dx * vx + dz * vz) * 180) / Math.PI;
    if (Math.abs(deg) > 140) return null;
    return { deg: Math.abs(deg) < 28 ? 0 : Math.abs(deg) < 62 ? Math.sign(deg) * 45 : Math.sign(deg) * 90, metres };
  }

  node(n: number): [number, number] {
    return this.at.get(n)!;
  }
}
