// The campus map as vector paths in world metres. The minimap renders it once to an offscreen canvas;
// the full map draws the same paths directly, so it stays sharp at every zoom.
import type { CampusJson, XZ } from '../../world/campus';

interface RoadGroup {
  path: Path2D;
  width: number;
  kind: 'trunk' | 'road' | 'foot';
}

const C = {
  outside: '#dcc9a3',
  campus: '#d3d99f',
  wood: '#a9bd78',
  scrub: '#c3cb8d',
  lawn: '#a8c86c',
  pitch: '#86b85f',
  court: '#5f9bbd',
  water: '#7fb4d3',
  sandy: '#d9bd8c',
  solar: '#8495b0',
  roadEdge: '#b89d74',
  road: '#fff6e2',
  foot: '#f3e1bd',
  trunkEdge: '#a8722b',
  trunk: '#f0b95a',
  building: '#c96643',
  buildingEdge: '#8d3d25',
  town: '#c5ae86',
  wall: '#7c3421',
};

const AREA: Record<string, string> = {
  wood: C.wood,
  grassland: C.scrub,
  scrub: C.scrub,
  garden: C.lawn,
  grass: C.lawn,
  farmland: C.scrub,
  wetland: C.scrub,
  pool: C.water,
  water: C.water,
  wastewater: C.water,
  parking: C.sandy,
  construction: C.sandy,
  solar: C.solar,
};

function ring(p: Path2D, r: XZ[]): void {
  if (!r.length) return;
  p.moveTo(r[0][0], r[0][1]);
  for (let i = 1; i < r.length; i++) p.lineTo(r[i][0], r[i][1]);
  p.closePath();
}

export interface Bounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export class CampusMap {
  /** the area worth showing: the play polygon and a margin */
  readonly bounds: Bounds;
  readonly play: Bounds;
  private areas = new Map<string, Path2D>();
  private roads: RoadGroup[] = [];
  /** one path each: overlapping footprints would cancel out in a shared even-odd path */
  private inside: Path2D[] = [];
  private town = new Path2D();
  private campus = new Path2D();
  private edge = new Path2D();

  constructor(j: CampusJson) {
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of j.play) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    this.play = { minX, minZ, maxX, maxZ };
    const m = 150;
    const b = (this.bounds = { minX: minX - m, minZ: minZ - m, maxX: maxX + m, maxZ: maxZ + m });
    const near = (pts: XZ[]) => pts.some(([x, z]) => x > b.minX - 200 && x < b.maxX + 200 && z > b.minZ - 200 && z < b.maxZ + 200);

    ring(this.campus, j.play);
    ring(this.edge, j.play);
    for (const h of j.playHoles) {
      ring(this.campus, h);
      ring(this.edge, h);
    }
    // large areas first so that small lawns and courts stay on top
    for (const a of [...j.areas].sort((p, q) => q.area - p.area)) {
      if (!near(a.outer)) continue;
      let color = AREA[a.kind];
      if (a.kind === 'pitch') color = /basket|tennis|volley|badminton/.test(a.sport ?? '') ? C.court : C.pitch;
      if (!color) continue;
      const key = `${a.kind === 'pitch' ? 2 : a.kind === 'pool' || a.kind === 'water' ? 1 : 0}|${color}`;
      let path = this.areas.get(key);
      if (!path) this.areas.set(key, (path = new Path2D()));
      ring(path, a.outer);
      for (const h of a.holes) ring(path, h);
    }
    const groups = new Map<string, RoadGroup>();
    for (const r of j.roads) {
      if (!near(r.pts)) continue;
      const kind = r.kind === 'trunk' || r.kind === 'secondary' ? 'trunk' : r.foot || /track|path|steps|foot/.test(r.kind) ? 'foot' : 'road';
      const key = `${kind}${r.width}`;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { path: new Path2D(), width: r.width, kind }));
      g.path.moveTo(r.pts[0][0], r.pts[0][1]);
      for (let i = 1; i < r.pts.length; i++) g.path.lineTo(r.pts[i][0], r.pts[i][1]);
    }
    const rank = { foot: 0, road: 1, trunk: 2 };
    this.roads = [...groups.values()].sort((p, q) => rank[p.kind] - rank[q.kind] || p.width - q.width);
    for (const bl of j.buildings) {
      if (!near(bl.outer)) continue;
      const p = bl.inside ? new Path2D() : this.town;
      if (bl.inside) this.inside.push(p);
      ring(p, bl.outer);
      for (const h of bl.holes) ring(p, h);
    }
  }

  /** Draw with the context already transformed to world metres; `s` = screen pixels per metre. */
  draw(ctx: CanvasRenderingContext2D, s: number): void {
    const b = this.bounds;
    ctx.fillStyle = C.outside;
    ctx.fillRect(b.minX - 3000, b.minZ - 3000, b.maxX - b.minX + 6000, b.maxZ - b.minZ + 6000);
    ctx.fillStyle = C.campus;
    ctx.fill(this.campus, 'evenodd');
    for (const key of [...this.areas.keys()].sort()) {
      ctx.fillStyle = key.slice(2);
      ctx.fill(this.areas.get(key)!, 'evenodd');
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const g of this.roads) {
      const w = Math.max(g.width, (g.kind === 'foot' ? 1.3 : 2.6) / s);
      ctx.strokeStyle = g.kind === 'trunk' ? C.trunkEdge : C.roadEdge;
      ctx.lineWidth = w + (g.kind === 'foot' ? 0.9 : 1.6) / s;
      ctx.stroke(g.path);
    }
    for (const g of this.roads) {
      ctx.strokeStyle = g.kind === 'trunk' ? C.trunk : g.kind === 'road' ? C.road : C.foot;
      ctx.lineWidth = Math.max(g.width, (g.kind === 'foot' ? 1.3 : 2.6) / s);
      ctx.stroke(g.path);
    }
    ctx.fillStyle = C.town;
    ctx.fill(this.town, 'evenodd');
    ctx.fillStyle = C.building;
    ctx.strokeStyle = C.buildingEdge;
    ctx.lineWidth = 1 / s;
    for (const p of this.inside) {
      ctx.fill(p, 'evenodd');
      ctx.stroke(p);
    }
    ctx.strokeStyle = C.wall;
    ctx.lineWidth = 2.2 / s;
    ctx.setLineDash([9 / s, 5 / s]);
    ctx.stroke(this.edge);
    ctx.setLineDash([]);
  }
}

/** Teardrop pin with its tip at (x, y), in screen pixels. */
export function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y - r * 1.9, r, Math.PI * 0.86, Math.PI * 0.14);
  ctx.quadraticCurveTo(x + r * 0.5, y - r * 0.8, x, y);
  ctx.quadraticCurveTo(x - r * 0.5, y - r * 0.8, x - r * 0.99, y - r * 1.5);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fff6e2';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y - r * 1.9, r * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6e2';
  ctx.fill();
}

/** The player: an arrow pointing along `angle` (0 = up). */
export function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number): void {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const p = (px: number, py: number): [number, number] => [x + px * c - py * s, y + px * s + py * c];
  ctx.beginPath();
  ctx.moveTo(...p(0, -r));
  ctx.lineTo(...p(r * 0.78, r * 0.85));
  ctx.lineTo(...p(0, r * 0.42));
  ctx.lineTo(...p(-r * 0.78, r * 0.85));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#fff6e2';
  ctx.stroke();
  ctx.fillStyle = '#14503b';
  ctx.fill();
}

/** Text with a paper-coloured halo. */
export function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = '#2c1a12'): void {
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,246,226,.92)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
