// Where every ground is: frames derived from the pitch polygons in campus.json (OpenStreetMap), plus
// the three things the research places by coordinate only (pavilion, kabaddi square, athletics strip).
import type { Game } from '../../core/game';
import type { Area, XZ } from '../../world/campus';
import type { Frame } from './geo';

const KX = (Math.cos((15.3911 * Math.PI) / 180) * Math.PI * 6378137) / 180;
const KY = (Math.PI * 6378137) / 180;

/** lat/lon -> world (x east, z south), same projection as tools/build_campus.py */
export function fromLatLon(game: Game, lat: number, lon: number): XZ {
  const m = game.campus.json.meta;
  return [(lon - m.lon0) * KX, -(lat - m.lat0) * KY];
}

/** Oriented rectangle around a polygon: the long axis follows its longest edge and points north-ish. */
export function frameOf(ring: XZ[], endsOnly = false): Frame {
  let best = 0;
  let ux = 0;
  let uz = -1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > best) {
      best = len;
      ux = (b[0] - a[0]) / len;
      uz = (b[1] - a[1]) / len;
    }
  }
  if (uz > 0 || (uz === 0 && ux < 0)) {
    ux = -ux;
    uz = -uz;
  }
  const vx = -uz;
  const vz = ux;
  let a0 = Infinity;
  let a1 = -Infinity;
  for (const p of ring) {
    const a = p[0] * ux + p[1] * uz;
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
  }
  let b0 = Infinity;
  let b1 = -Infinity;
  for (const p of ring) {
    const a = p[0] * ux + p[1] * uz;
    // a notched outline: measure the width at the two ends only
    if (endsOnly && a > a0 + 1 && a < a1 - 1) continue;
    const b = p[0] * vx + p[1] * vz;
    b0 = Math.min(b0, b);
    b1 = Math.max(b1, b);
  }
  if (endsOnly) {
    // the narrower of the two ends, so the cage stays inside the outline
    const ends = (lo: boolean) => {
      let m0 = Infinity;
      let m1 = -Infinity;
      for (const p of ring) {
        const a = p[0] * ux + p[1] * uz;
        if (lo ? a > a0 + 1 : a < a1 - 1) continue;
        const b = p[0] * vx + p[1] * vz;
        m0 = Math.min(m0, b);
        m1 = Math.max(m1, b);
      }
      return [m0, m1];
    };
    const s = ends(true);
    const n = ends(false);
    b0 = Math.max(s[0], n[0]);
    b1 = Math.min(s[1], n[1]);
  }
  const ac = (a0 + a1) / 2;
  const bc = (b0 + b1) / 2;
  return { cx: ux * ac + vx * bc, cz: uz * ac + vz * bc, ux, uz, vx, vz, hl: (a1 - a0) / 2, hw: (b1 - b0) / 2, y: 0 };
}

/** A frame spanning two parallel courts (shared pad and fence). */
export function span(a: Frame, b: Frame, marginL: number, marginW: number): Frame {
  let ux = a.ux + b.ux;
  let uz = a.uz + b.uz;
  const l = Math.hypot(ux, uz);
  ux /= l;
  uz /= l;
  const vx = -uz;
  const vz = ux;
  const pts: XZ[] = [];
  for (const f of [a, b]) {
    for (const sa of [-1, 1]) for (const sb of [-1, 1]) pts.push([f.cx + f.ux * f.hl * sa + f.vx * f.hw * sb, f.cz + f.uz * f.hl * sa + f.vz * f.hw * sb]);
  }
  let a0 = Infinity;
  let a1 = -Infinity;
  let b0 = Infinity;
  let b1 = -Infinity;
  for (const p of pts) {
    const pa = p[0] * ux + p[1] * uz;
    const pb = p[0] * vx + p[1] * vz;
    a0 = Math.min(a0, pa);
    a1 = Math.max(a1, pa);
    b0 = Math.min(b0, pb);
    b1 = Math.max(b1, pb);
  }
  const ac = (a0 + a1) / 2;
  const bc = (b0 + b1) / 2;
  return { cx: ux * ac + vx * bc, cz: uz * ac + vz * bc, ux, uz, vx, vz, hl: (a1 - a0) / 2 + marginL, hw: (b1 - b0) / 2 + marginW, y: 0 };
}

/** Position of a frame's centre in another frame's local coordinates. */
export function localOf(parent: Frame, child: Frame): { a: number; b: number } {
  const dx = child.cx - parent.cx;
  const dz = child.cz - parent.cz;
  return { a: dx * parent.ux + dz * parent.uz, b: dx * parent.vx + dz * parent.vz };
}

export interface Layout {
  cricket: { cx: number; cz: number; r: number; ux: number; uz: number; pavilion: XZ };
  nets: Frame;
  football: Frame;
  /** west to east */
  oldCourts: Frame[];
  newCourts: Frame[];
  tennis: Frame[];
  volley: Frame[];
  kabaddi: Frame;
  track: Frame;
}

function pitches(game: Game, sport: string): Area[] {
  return game.campus.json.areas.filter((a) => a.kind === 'pitch' && a.sport === sport && a.inside);
}

function byX(a: Frame, b: Frame): number {
  return a.cx - b.cx;
}

export function computeLayout(game: Game): Layout | null {
  const cricketAreas = pitches(game, 'cricket').sort((a, b) => b.area - a.area);
  const soccer = pitches(game, 'soccer')[0];
  const basket = pitches(game, 'basketball');
  const tennis = pitches(game, 'tennis');
  const volley = pitches(game, 'volleyball');
  if (cricketAreas.length < 2 || !soccer || basket.length < 4 || tennis.length < 2 || volley.length < 2) return null;

  // cricket: the oval is close to a circle; fit one
  const oval = cricketAreas[0];
  let r = 0;
  for (const p of oval.outer) r += Math.hypot(p[0] - oval.cx, p[1] - oval.cz) / oval.outer.length;
  // research: the narrow white structure outside the north edge (15.39369 N, 73.87642 E)
  const pavilion = fromLatLon(game, 15.39369, 73.87642);
  // the pitch square lies on the line from the centre to that structure (strips run roughly north-south)
  let ux = pavilion[0] - oval.cx;
  let uz = pavilion[1] - oval.cz;
  const ul = Math.hypot(ux, uz);
  ux /= ul;
  uz /= ul;

  const football = frameOf(soccer.outer);
  const courts = basket.map((a) => frameOf(a.outer));
  // the two beside the SAC are the old concrete ones (south-west), the two in the north the synthetic ones
  const old = courts.filter((f) => f.cz > football.cz).sort(byX);
  const fresh = courts.filter((f) => f.cz <= football.cz).sort(byX);
  if (old.length < 2 || fresh.length < 2) return null;

  // research (inferred positions): kabaddi square about 24 x 21 m, athletics strip about 117 x 7 m
  const kc = fromLatLon(game, 15.39283, 73.87755);
  const kabaddi: Frame = { cx: kc[0], cz: kc[1], ux: football.ux, uz: football.uz, vx: football.vx, vz: football.vz, hl: 12, hw: 10.5, y: 0 };
  const ta = fromLatLon(game, 15.39377, 73.87681);
  const tb = fromLatLon(game, 15.39276, 73.87714);
  let tx = ta[0] - tb[0];
  let tz = ta[1] - tb[1];
  const tl = Math.hypot(tx, tz);
  tx /= tl;
  tz /= tl;
  const track: Frame = { cx: (ta[0] + tb[0]) / 2, cz: (ta[1] + tb[1]) / 2, ux: tx, uz: tz, vx: -tz, vz: tx, hl: tl / 2, hw: 3.5, y: 0 };

  return {
    cricket: { cx: oval.cx, cz: oval.cz, r, ux, uz, pavilion },
    nets: frameOf(cricketAreas[1].outer),
    football,
    oldCourts: old,
    newCourts: fresh,
    tennis: tennis.map((a) => frameOf(a.outer)).sort(byX),
    volley: volley.map((a) => frameOf(a.outer)).sort(byX),
    kabaddi,
    track,
  };
}
