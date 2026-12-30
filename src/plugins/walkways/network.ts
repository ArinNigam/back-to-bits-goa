// Turns the covered ways of the map into a graph of straight edges with resolved joints, posts frames,
// floor heights and roof heights. No drawing here.
//
// Every joint is solved the same way: between two neighbouring arms the floor, the beams and the roof
// planes meet on the bisector of the angle between them. In an arm's own coordinates that is the line
// t = cot(angle / 2) * |v|, so an L corner, a T and a gentle bend all come out as clean mitres.
import type { Building, Campus, Road, XZ } from '../../world/campus';
import { distanceToRing, pointInPolygon } from '../../world/campus';

export type Family = 'old' | 'link' | 'porch' | 'spine' | 'dside';

export interface Style {
  family: Family;
  /** green-painted variant of the old type (C side and the small walkway to the Computer Centre) */
  green: boolean;
  /** half width of the walkable slab */
  floor: number;
  /** lateral position of the posts */
  post: number;
  /** half width of the roof */
  eave: number;
  /** rise over run of the roof */
  pitch: number;
  /** clear height under the wall plate at the posts */
  plate: number;
  spacing: number;
}

const OLD: Style = { family: 'old', green: false, floor: 1.8, post: 1.62, eave: 2.4, pitch: 0.44, plate: 2.7, spacing: 3 };
export const STYLES = {
  old: OLD,
  oldGreen: { ...OLD, green: true } as Style,
  link: { family: 'link', green: false, floor: 2.25, post: 2.1, eave: 3.3, pitch: 0.55, plate: 3.05, spacing: 3.8 } as Style,
  porch: { family: 'porch', green: false, floor: 6.1, post: 2.95, eave: 6.7, pitch: 0.6, plate: 5.3, spacing: 7 } as Style,
  spine: { family: 'spine', green: false, floor: 3.5, post: 2.95, eave: 4.35, pitch: 0.6, plate: 5.3, spacing: 6.2 } as Style,
  /** D side, round the freshers' hostels: brick piers, cream posts, a white boarded gable. Narrow: it runs between hostel walls and the service road. */
  dside: { family: 'dside', green: false, floor: 1.4, post: 1.22, eave: 1.95, pitch: 0.5, plate: 2.7, spacing: 3.4 } as Style,
};

/**
 * The gabled gateways of the D side, where the covered ring crosses the open lane between the hostels.
 * `along` and `across` are the pier centres (along the lane, across it), `eave` the half width of the roof,
 * `height` the underside of the eave above the lane.
 */
export const GATE = { along: 2.0, across: 2.4, eave: 3.1, ends: 2.75, height: 4.1, pitch: 0.55, lane: 'x_d_lane' };
/** way id -> group (two halves, so each can be culled and swapped for its far mesh on its own) and the side the seat walls stand on */
const DSIDE: Record<string, [string, number]> = {
  x_d_cw_w: ['d_ring_n', 1],
  x_d_cw_n: ['d_ring_n', -1],
  x_d_cw_gn: ['d_ring_n', 1],
  x_d_cw_e: ['d_ring_s', -1],
  x_d_cw_s: ['d_ring_s', -1],
  x_d_cw_gs: ['d_ring_s', -1],
  // the short link from the ring to the verandah of the D-Mess (its north door): it crosses the service road, no seat walls
  x_d_cw_m: ['d_ring_s', 0],
};

/** Height shared by everything that meets at one place. `y` floor, `g` the level the roof is measured from. */
export interface Level {
  y: number;
  g: number;
  fixed?: boolean;
}

export type NodeKind = 'joint' | 'end' | 'cross' | 'change' | 'gate';

export interface Arm {
  edge: Edge;
  /** true when the edge starts at this node */
  start: boolean;
  /** outgoing direction, radians in the x-z plane */
  ang: number;
}

export interface WNode {
  x: number;
  z: number;
  arms: Arm[];
  kind: NodeKind;
  level: Level;
  /** where the map puts this node, when the walkway was shifted a little beside its mapped line */
  mapped?: XZ;
  /** directions of ordinary paths that also arrive here */
  foreign: { ang: number; width: number }[];
}

/** How an edge begins (or ends): distance from the node as a + b * |v|, per side and per layer. */
export interface Cap {
  /** cot(half angle) towards the left (-v) and right (+v) neighbour, in the edge's own left and right */
  bl: number;
  br: number;
  floor: number;
  roof: number;
  post: number;
  /** length of the level part next to the node */
  level: number;
  joint: boolean;
}

export interface Bay {
  t0: number;
  t1: number;
  f0: number;
  f1: number;
  g0: number;
  g1: number;
  /** the skewed piece between a joint and the first frame */
  core?: 'a' | 'b';
  roofBreak?: boolean;
}

export interface Edge {
  id: string;
  way: string;
  name: string;
  group: string;
  style: Style;
  a: WNode;
  b: WNode;
  dx: number;
  dz: number;
  len: number;
  capA: Cap;
  capB: Cap;
  /** post positions along the edge */
  posts: number[];
  bays: Bay[];
  /** stretches (along t) where a path or door needs a clear side; side -1 left, +1 right, 0 both */
  open: { t0: number; t1: number; side: number }[];
  /** D side: the side (-1 left, +1 right) that carries the low seat walls; the other one stays open to the hostel gates */
  seat?: number;
  /** D side: stretches (along t) where a road for vehicles passes under the roof: no pier stands there and the floor stops at its edges */
  roadGaps: { t0: number; t1: number }[];
  /**
   * The D-Spine's east end: its roof carries on over the road, past the end of the floor, and rests on the piers of
   * the hostels' west gateway (the owner: the Spine exit leads straight into the hostels' passage). `reach` is how
   * far the roof goes beyond node b, `bearing` where the gateway's near piers stand, both along the edge.
   */
  over?: { reach: number; bearing: number; gate: XZ };
}

export interface Network {
  nodes: WNode[];
  edges: Edge[];
}

interface WaySpec {
  pts: XZ[];
  id: string;
  name: string;
  group: string;
  styles: Style[]; // per segment
  seat?: number;
}

const CLEAR = 0.075; // slab above the highest ground under it
const TAU = Math.PI * 2;

/** The parallel shift that keeps the Grand Spine clear of DLT-10 (the mapped line passes 4 m from its wall). */
const SPINE_SHIFT = 0.9;

export function buildNetwork(campus: Campus): Network {
  const roads = campus.json.roads;
  const byId = new Map(roads.map((r) => [r.id, r]));
  const specs: WaySpec[] = [];
  const old = (id: string, group: string, green: boolean) => {
    const r = byId.get(id);
    if (!r) return;
    specs.push({ id, group, name: r.name ?? '', pts: r.pts.map((p) => [p[0], p[1]] as XZ), styles: r.pts.slice(1).map(() => (green ? STYLES.oldGreen : STYLES.old)) });
  };
  // A side
  old('w362800558', 'a_north', false);
  old('w362800548', 'a_mess', false);
  old('w362800547', 'a_mess', false);
  old('w362800556', 'a_spine', false);
  old('w362800540', 'a_spine', false);
  old('w362800543', 'a_spine', false);
  // C side
  old('w362800553', 'c_south', true);
  old('w362800562', 'c_north', true);
  old('w362800537', 'c_north', true);
  old('w362800541', 'c_north', true);
  // D side: the covered ring round DH-1 to DH-4, with a gateway wherever it crosses the open lane
  const lane = byId.get(GATE.lane);
  const gates: XZ[] = [];
  for (const [id, [group, seat]] of Object.entries(DSIDE)) {
    const r = byId.get(id);
    if (!r) continue;
    const pts = r.pts.map((p) => [p[0], p[1]] as XZ);
    specs.push({ id, group, name: r.name ?? 'D walkway', pts, styles: pts.slice(1).map(() => STYLES.dside), seat });
    if (lane) for (const p of pts.slice(1, -1)) if (lane.pts.some((a, i) => i > 0 && toSegment(p, lane.pts[i - 1], a) < 0.6)) gates.push(p);
  }
  // anything newly tagged as covered in a later map export still gets a roof
  const known = new Set([...specs.map((s) => s.id), 'w362800552', 'w1257351317']);
  for (const r of roads) if (r.covered && r.foot && r.inside && !known.has(r.id)) old(r.id, 'extra', true);

  // D side: the junction by the library, then the Grand Spine
  let spineEnd: { at: XZ; mapped: XZ } | null = null as { at: XZ; mapped: XZ } | null;
  const w552 = byId.get('w362800552');
  const spine = byId.get('w1257351317');
  if (w552 && w552.pts.length >= 4) {
    const [p0, p1, p2, p3] = w552.pts;
    const L = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
    const k = Math.min(0.5, 7.2 / L); // a white gabled stub, then the small green-roofed walkway
    const mid: XZ = [p2[0] + (p3[0] - p2[0]) * k, p2[1] + (p3[1] - p2[1]) * k];
    specs.push({ id: w552.id, group: 'd_link', name: 'Library link', pts: [p0, p1, p2, mid, p3], styles: [STYLES.link, STYLES.link, STYLES.link, STYLES.oldGreen] });
  }
  if (spine && spine.pts.length >= 4) {
    const p = spine.pts;
    const n = p.length;
    const e: XZ = p[n - 1];
    const m: XZ = p[n - 2];
    const L = Math.hypot(e[0] - m[0], e[1] - m[1]);
    // left of the direction of travel = north
    const nx = (e[1] - m[1]) / L;
    const nz = -(e[0] - m[0]) / L;
    const q = (v: XZ, k: number): XZ => [v[0] + nx * k, v[1] + nz * k];
    const styles: Style[] = [];
    for (let i = 0; i < n - 1; i++) styles.push(i === n - 2 ? STYLES.spine : i === n - 3 ? STYLES.porch : STYLES.link);
    // the east end is shifted as well: that puts the axis of the Spine through the middle of the hostels' west gateway
    const pts = p.map((v, i) => (i >= n - 3 ? q(v, SPINE_SHIFT) : ([v[0], v[1]] as XZ)));
    spineEnd = { at: pts[n - 1], mapped: [e[0], e[1]] };
    specs.push({ id: spine.id, group: 'd_spine', name: spine.name ?? 'D Spine', pts, styles });
  }

  // ---------------------------------------------------------------- nodes: merge, snap, split
  const snap = 1.6;
  const near = (a: XZ, b: XZ, r: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) < r;
  for (const s of specs) {
    for (const i of [0, s.pts.length - 1]) {
      const p = s.pts[i];
      let done = false;
      for (const o of specs) {
        if (o === s || done) continue;
        const hit = o.pts.find((q) => near(p, q, snap));
        if (hit) {
          s.pts[i] = [hit[0], hit[1]];
          done = true;
        }
      }
      for (const o of specs) {
        if (o === s || done) continue;
        for (let j = 0; j < o.pts.length - 1 && !done; j++) {
          const a = o.pts[j];
          const b = o.pts[j + 1];
          const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
          const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2;
          if (t <= 0 || t >= 1) continue;
          const q: XZ = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
          if (near(p, q, snap)) {
            o.pts.splice(j + 1, 0, q);
            o.styles.splice(j, 0, o.styles[j]);
            s.pts[i] = [q[0], q[1]];
            done = true;
          }
        }
      }
    }
  }
  const nodes: WNode[] = [];
  const nodeAt = (p: XZ): WNode => {
    let n = nodes.find((q) => near([q.x, q.z], p, 0.3));
    if (!n) {
      n = { x: p[0], z: p[1], arms: [], kind: 'joint', level: { y: 0, g: 0 }, foreign: [] };
      nodes.push(n);
    }
    return n;
  };
  const uses = new Map<string, number>();
  const key = (p: XZ) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  for (const s of specs) for (const p of s.pts) uses.set(key(p), (uses.get(key(p)) ?? 0) + 1);
  const vehicle = roads.filter((r) => !r.foot);
  const roadAt = (p: XZ): Road | undefined => vehicle.find((r) => r.pts.some((q) => near(p, q, 0.4)));

  const edges: Edge[] = [];
  for (const s of specs) {
    // drop points that hardly bend the line, unless something else meets there
    const pts: XZ[] = [s.pts[0]];
    const sty: Style[] = [];
    for (let i = 1; i < s.pts.length; i++) {
      const p = s.pts[i];
      const last = i === s.pts.length - 1;
      if (!last && (uses.get(key(p)) ?? 0) < 2 && !roadAt(p) && s.styles[i - 1] === s.styles[i] && !gates.some((q) => near(p, q, 0.4))) {
        const a = pts[pts.length - 1];
        const c = s.pts[i + 1];
        const t1 = Math.atan2(p[1] - a[1], p[0] - a[0]);
        const t2 = Math.atan2(c[1] - p[1], c[0] - p[0]);
        if (Math.abs(Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1))) < 0.06) continue;
      }
      pts.push(p);
      sty.push(s.styles[i - 1]);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = nodeAt(pts[i]);
      const b = nodeAt(pts[i + 1]);
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.5) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const cap = (): Cap => ({ bl: 0, br: 0, floor: 0, roof: 0, post: 0, level: 0, joint: false });
      const e: Edge = { id: `${s.id}:${i}`, way: s.id, name: s.name, group: s.group, style: sty[i], a, b, dx, dz, len, capA: cap(), capB: cap(), posts: [], bays: [], open: [], seat: s.seat, roadGaps: [] };
      edges.push(e);
      a.arms.push({ edge: e, start: true, ang: Math.atan2(dz, dx) });
      b.arms.push({ edge: e, start: false, ang: Math.atan2(-dz, -dx) });
    }
  }

  if (spineEnd) {
    const end = spineEnd;
    const n = nodes.find((q) => near([q.x, q.z], end.at, 0.3));
    if (n) n.mapped = end.mapped;
  }

  // ---------------------------------------------------------------- caps
  for (const n of nodes) {
    const p: XZ = [n.x, n.z];
    const road = roadAt(n.mapped ?? p);
    const styles = new Set(n.arms.map((a) => a.edge.style));
    n.arms.sort((a, b) => a.ang - b.ang);
    if (n.arms.length === 1) n.kind = 'end';
    else if (n.arms.length === 2 && gates.some((q) => near(p, q, 0.4))) n.kind = 'gate';
    else if (road && road.covered && n.arms.length === 2) n.kind = 'cross';
    else if (styles.size > 1 && n.arms.length === 2) n.kind = 'change';
    else n.kind = 'joint';
    for (const r of roads) {
      if (r.covered || specs.some((s) => s.id === r.id)) continue;
      r.pts.forEach((q, i) => {
        if (!near(p, q, 0.4)) return;
        for (const j of [i - 1, i + 1]) {
          const o = r.pts[j];
          if (o) n.foreign.push({ ang: Math.atan2(o[1] - q[1], o[0] - q[0]), width: r.width });
        }
      });
    }
    n.arms.forEach((arm, i) => {
      const e = arm.edge;
      const c = arm.start ? e.capA : e.capB;
      if (n.kind === 'joint') {
        const next = n.arms[(i + 1) % n.arms.length];
        const prev = n.arms[(i + n.arms.length - 1) % n.arms.length];
        const right = (next.ang - arm.ang + TAU) % TAU || TAU;
        const left = (arm.ang - prev.ang + TAU) % TAU || TAU;
        const cr = 1 / Math.tan(right / 2);
        const cl = 1 / Math.tan(left / 2);
        // an arm that leaves backwards along the edge sees the edge's left as its own right
        c.br = arm.start ? cr : cl;
        c.bl = arm.start ? cl : cr;
        c.joint = true;
        c.level = Math.max(0, cr, cl) * e.style.eave + 0.05;
        c.post = Math.max(0, cr, cl) * e.style.post;
      } else if (n.kind === 'cross') {
        // the road passes here under its own gateway: slab and roof stop at the gateway wall
        c.floor = PORTAL.across - 0.2;
        c.roof = PORTAL.across - 0.15;
        c.post = PORTAL.across + 0.75;
      } else if (n.kind === 'gate') {
        // the lane passes here under its own gateway: the slab stops outside the piers, the roof tucks under the eave
        c.floor = GATE.across + 0.55;
        c.roof = GATE.across + 0.25;
        c.post = GATE.across + 1.3;
      } else if (n.kind === 'change') {
        const other = n.arms[1 - i].edge.style;
        const bigger = e.style.plate > other.plate || e.style.family === 'porch';
        c.roof = bigger ? 0 : -0.45; // the lower roof slips under the higher one
        c.post = bigger ? 0.6 : 1.4;
        if (e.style.family === 'spine') c.roof = 0;
        if (e.style.family === 'porch') c.post = 1.9;
        if (e.style.family === 'spine') c.post = 3.4;
      } else {
        c.floor = 0;
        if (road && !road.covered) c.floor = road.width / 2 + 0.5;
        else c.floor = trimAtBuildings(campus.json.buildings, e, arm.start);
        c.roof = c.floor - 0.45;
        c.post = c.floor + 0.3;
        const gate = e.style.family === 'spine' && !arm.start ? gates.find((q) => near(p, q, 9)) : undefined;
        if (gate) {
          const t = (gate[0] - n.x) * e.dx + (gate[1] - n.z) * e.dz;
          e.over = { reach: t - GATE.along + 0.45, bearing: e.len + t - GATE.along, gate };
          c.roof = -e.over.reach;
        }
      }
      if (c.level === 0) c.level = c.floor;
    });
  }

  // ---------------------------------------------------------------- side openings where ordinary paths cross or touch
  for (const e of edges) {
    for (const r of roads) {
      if (r.covered || specs.some((s) => s.id === r.id)) continue;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const h = cross(e, r.pts[i], r.pts[i + 1]);
        if (h === null) continue;
        const w = r.width / 2 + 0.5;
        e.open.push({ t0: h - w, t1: h + w, side: 0 });
      }
    }
  }

  // ---------------------------------------------------------------- frames
  for (const e of edges) {
    const pa = e.capA.post;
    const pb = e.len - e.capB.post;
    const span = pb - pa;
    const n = Math.max(1, Math.round(span / e.style.spacing));
    const from = e.capA.joint ? 1 : 0;
    const to = e.capB.joint ? n - 1 : n;
    if (span > 0.8) for (let i = from; i <= to; i++) e.posts.push(pa + (span * i) / n);
    if (e.style.family === 'dside') clearRoads(e, vehicle);
    const cuts = e.posts.filter((t) => t > e.capA.level + 0.4 && t < e.len - e.capB.level - 0.4);
    const ts = [e.capA.level, ...cuts, e.len - e.capB.level];
    for (let i = 0; i < ts.length - 1; i++) e.bays.push({ t0: ts[i], t1: ts[i + 1], f0: 0, f1: 0, g0: 0, g1: 0 });
  }

  solveHeights(campus, { nodes, edges });
  return { nodes, edges };
}

/** Where the walkway line crosses segment p-q, as a distance along the edge, or null. */
function cross(e: Edge, p: XZ, q: XZ): number | null {
  const rx = q[0] - p[0];
  const rz = q[1] - p[1];
  const k = e.dx * rz - e.dz * rx;
  if (Math.abs(k) < 1e-6) return null;
  const wx = p[0] - e.a.x;
  const wz = p[1] - e.a.z;
  const t = (wx * rz - wz * rx) / k;
  const u = (wx * e.dz - wz * e.dx) / k;
  const m = 2 / Math.hypot(rx, rz);
  return t > 0.5 && t < e.len - 0.5 && u > -m && u < 1 + m ? t : null;
}

/**
 * D side: where a road for vehicles passes under the roof, the frames that would stand in it move to its two
 * edges (one wide bay over the road) and the stretch is remembered, so the floor can stop there too.
 */
function clearRoads(e: Edge, vehicle: Road[]): void {
  for (const r of vehicle) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const p = r.pts[i] as XZ;
      const q = r.pts[i + 1] as XZ;
      const h = cross(e, p, q);
      if (h === null) continue;
      const inRoad = (t: number) => [-1, 1].some((side) => toSegment(world(e, t, e.style.post * side), p, q) < r.width / 2 + 0.5);
      let t0 = h;
      let t1 = h;
      while (t0 > 0 && inRoad(t0)) t0 -= 0.1;
      while (t1 < e.len && inRoad(t1)) t1 += 0.1;
      e.posts = e.posts.filter((t) => t <= t0 + 1e-6 || t >= t1 - 1e-6);
      // a frame at each edge of the road, unless one stands close by already (the corner posts of a joint count)
      const fixed = [...e.posts];
      if (e.capA.joint) fixed.push(e.capA.post);
      if (e.capB.joint) fixed.push(e.len - e.capB.post);
      for (const t of [t0, t1]) if (t > 0.3 && t < e.len - 0.3 && !fixed.some((o) => Math.abs(o - t) < 1.6)) e.posts.push(t);
      e.posts.sort((a, b) => a - b);
      e.roadGaps.push({ t0, t1 });
    }
  }
}

/** True when the stretch t0..t1 of the edge lies over a road for vehicles (see clearRoads). */
export function overRoad(e: Edge, t0: number, t1: number): boolean {
  return e.roadGaps.some((g) => Math.min(t1, g.t1) - Math.max(t0, g.t0) > 0.5 * (g.t1 - g.t0));
}

/** Distance from the node at which the slab stops so it does not run into a wall. */
function trimAtBuildings(buildings: Building[], e: Edge, start: boolean): number {
  const list = buildings.filter((b) => b.inside && Math.hypot(b.cx - e.a.x, b.cz - e.a.z) < 160);
  const w = e.style.floor - 0.35;
  for (let k = 0; k < 4.5; k += 0.15) {
    const t = start ? k : e.len - k;
    let clear = true;
    for (const v of [-w, 0, w]) {
      const x = e.a.x + e.dx * t - e.dz * v;
      const z = e.a.z + e.dz * t + e.dx * v;
      for (const b of list) {
        if (pointInPolygon(x, z, b.outer, b.holes) || distanceToRing(x, z, b.outer) < 0.75) {
          clear = false;
          break;
        }
      }
      if (!clear) break;
    }
    if (clear) return k;
  }
  return 1;
}

function toSegment(p: XZ, a: XZ, b: XZ): number {
  const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
}

export function world(e: Edge, t: number, v: number): XZ {
  return [e.a.x + e.dx * t - e.dz * v, e.a.z + e.dz * t + e.dx * v];
}

function groundMax(campus: Campus, e: Edge, t: number, half: number): number {
  let m = -Infinity;
  const n = Math.max(2, Math.ceil(half / 0.9));
  for (let i = -n; i <= n; i++) {
    const [x, z] = world(e, t, (i / n) * half);
    const h = campus.heightAt(x, z);
    if (h > m) m = h;
  }
  return m;
}

function solveHeights(campus: Campus, net: Network): void {
  // the slab must clear the ground everywhere under it: one unknown per frame, shared at joints
  const levels = new Map<Edge, Level[]>();
  for (const n of net.nodes) {
    let y = -Infinity;
    for (const arm of n.arms) {
      const e = arm.edge;
      const c = arm.start ? e.capA : e.capB;
      if (n.kind !== 'joint') continue;
      for (let k = -e.style.floor; k <= c.level; k += 0.6) y = Math.max(y, groundMax(campus, e, arm.start ? k : e.len - k, e.style.floor + 0.1));
    }
    if (n.kind === 'change') {
      for (const arm of n.arms) y = Math.max(y, groundMax(campus, arm.edge, arm.start ? 0.2 : arm.edge.len - 0.2, arm.edge.style.floor + 0.1));
    }
    n.level.y = y + CLEAR;
  }
  for (const e of net.edges) {
    const ls: Level[] = [];
    e.bays.forEach((b, i) => {
      if (i === 0) ls.push(ownLevel(campus, e, e.a, b.t0));
      ls.push(i === e.bays.length - 1 ? ownLevel(campus, e, e.b, b.t1) : { y: groundMax(campus, e, b.t1, e.style.floor + 0.1) + CLEAR, g: 0 });
    });
    levels.set(e, ls);
  }
  const lift = () => {
    let worst = 0;
    for (const e of net.edges) {
      const ls = levels.get(e)!;
      e.bays.forEach((b, i) => {
        const n = Math.max(2, Math.ceil((b.t1 - b.t0) / 0.7));
        for (let k = 0; k <= n; k++) {
          const u = k / n;
          const need = groundMax(campus, e, b.t0 + (b.t1 - b.t0) * u, e.style.floor + 0.05) + CLEAR * 0.7;
          const have = ls[i].y * (1 - u) + ls[i + 1].y * u;
          if (need > have) {
            const d = need - have;
            worst = Math.max(worst, d);
            if (!ls[i].fixed && (u < 0.75 || ls[i + 1].fixed)) ls[i].y += d;
            if (!ls[i + 1].fixed && (u > 0.25 || ls[i].fixed)) ls[i + 1].y += d;
          }
        }
      });
    }
    return worst;
  };
  for (let i = 0; i < 12 && lift() > 0.004; i++);
  // iron out dips: a slab spans small hollows instead of following them
  for (const e of net.edges) {
    const ls = levels.get(e)!;
    const rounds = e.style.family === 'spine' ? 24 : e.style.family === 'link' ? 5 : 2;
    for (let r = 0; r < rounds; r++) for (let i = 1; i < ls.length - 1; i++) ls[i].y = Math.max(ls[i].y, 0.5 * ls[i].y + 0.25 * (ls[i - 1].y + ls[i + 1].y));
  }
  for (let i = 0; i < 12 && lift() > 0.004; i++);

  // roofs
  for (const n of net.nodes) n.level.g = n.level.y;
  for (const e of net.edges) {
    const ls = levels.get(e)!;
    for (const l of ls) if (l !== e.a.level && l !== e.b.level) l.g = l.y;
    e.bays.forEach((b, i) => {
      b.f0 = ls[i].y;
      b.f1 = ls[i + 1].y;
    });
    if (e.style.family === 'old') terraces(e);
    else {
      for (let r = 0; r < 40; r++) {
        for (let i = 0; i < ls.length; i++) {
          if (i === 0 || i === ls.length - 1) continue;
          ls[i].g = Math.max(ls[i].g, 0.5 * (ls[i - 1].g + ls[i + 1].g));
        }
      }
      e.bays.forEach((b, i) => {
        b.g0 = ls[i].g;
        b.g1 = ls[i + 1].g;
      });
    }
  }
  // the porch and the spine are one roof: same ridge at the seam and a single straight pitch line over the porch
  for (const n of net.nodes) {
    if (n.kind !== 'change' || !n.arms.some((a) => a.edge.style.family === 'porch') || !n.arms.some((a) => a.edge.style.family === 'spine')) continue;
    let g = n.level.g;
    for (const a of n.arms) {
      const bs = a.edge.bays;
      g = Math.max(g, a.start ? bs[0].g0 : bs[bs.length - 1].g1, ...(a.edge.style.family === 'porch' ? bs.map((b) => Math.max(b.g0, b.g1)) : []));
    }
    for (const a of n.arms) {
      const bs = a.edge.bays;
      if (a.edge.style.family === 'porch') for (const b of bs) b.g0 = b.g1 = g;
      else if (a.start) bs[0].g0 = g;
      else bs[bs.length - 1].g1 = g;
    }
  }
}

function ownLevel(campus: Campus, e: Edge, n: WNode, t: number): Level {
  if (n.kind === 'joint' || n.kind === 'change') {
    n.level.fixed = false;
    return n.level;
  }
  let y = groundMax(campus, e, t, e.style.floor);
  if (n.kind === 'cross') {
    // the raised pavement inside the gateway continues at this level up to the kerb
    const s = t < e.len / 2 ? -1 : 1;
    for (let k = 0; k <= PORTAL.across - PORTAL.kerb; k += 0.8) y = Math.max(y, groundMax(campus, e, t + s * k, PORTAL.along));
  }
  return { y: y + 0.05, g: 0 };
}

/**
 * The old tiled walkways have level roofs that drop in short sections as the ground falls, each one
 * tucked under the last. Steep flights get one sloping roof instead.
 */
function terraces(e: Edge): void {
  const bays = e.bays;
  const n = bays.length;
  const DROP = 0.42;
  const steep = (b: Bay) => Math.abs(b.f1 - b.f0) / Math.max(0.5, b.t1 - b.t0) > 0.13;
  const done = new Array<boolean>(n).fill(false);
  const claim = (i: number, step: 1 | -1, g: number) => {
    for (let k = 0; i >= 0 && i < n && k < 4; i += step, k++) {
      const b = bays[i];
      const hi = Math.max(b.f0, b.f1);
      const lo = Math.min(b.f0, b.f1);
      if (done[i] || steep(b) || hi > g + 0.05 || lo < g - DROP) return;
      b.g0 = b.g1 = g;
      done[i] = true;
    }
  };
  const ga = e.a.kind === 'joint' || e.a.kind === 'change' ? e.a.level.y : null;
  const gb = e.b.kind === 'joint' || e.b.kind === 'change' ? e.b.level.y : null;
  if (ga !== null) claim(0, 1, ga);
  if (gb !== null) claim(n - 1, -1, gb);
  let prev = ga;
  for (let i = 0; i < n; i++) {
    if (done[i]) {
      prev = bays[i].g1;
      continue;
    }
    if (steep(bays[i])) {
      let j = i;
      while (j + 1 < n && !done[j + 1] && steep(bays[j + 1]) && Math.sign(bays[j + 1].f1 - bays[j + 1].f0) === Math.sign(bays[i].f1 - bays[i].f0)) j++;
      for (let k = i; k <= j; k++) {
        bays[k].g0 = bays[k].f0 + 0.12;
        bays[k].g1 = bays[k].f1 + 0.12;
        done[k] = true;
      }
      i = j;
      prev = bays[j].g1;
      continue;
    }
    let hi = Math.max(bays[i].f0, bays[i].f1);
    let lo = Math.min(bays[i].f0, bays[i].f1);
    let j = i;
    while (j + 1 < n && !done[j + 1] && !steep(bays[j + 1]) && j - i < 5) {
      const h2 = Math.max(hi, bays[j + 1].f0, bays[j + 1].f1);
      const l2 = Math.min(lo, bays[j + 1].f0, bays[j + 1].f1);
      if (h2 - l2 > DROP) break;
      hi = h2;
      lo = l2;
      j++;
    }
    // neighbouring sections either line up exactly or differ by a proper step
    let g = hi;
    if (prev !== null && Math.abs(g - prev) < 0.2) g = g > prev + 0.03 ? prev + 0.2 : prev;
    for (let k = i; k <= j; k++) {
      bays[k].g0 = bays[k].g1 = g;
      done[k] = true;
    }
    i = j;
    prev = g;
  }
}

/** The twin cream gateways where the A-side and C-side walkways cross the road between lawns and plaza. */
export const PORTAL = { across: 6.9, along: 4.6, kerb: 3.1 };
