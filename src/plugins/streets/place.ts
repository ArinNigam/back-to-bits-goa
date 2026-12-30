// Where everything along the roads and paths goes. Positions come from the map: an offset from the centre line,
// then the clearance rules in site.ts decide. Seeded, so the campus is the same on every load.
import type { Road } from '../../world/campus';
import { Geo } from './geo';
import type { Kit } from './kit';
import { barrier, benchS, benchStone, bollard, car, milestone, noticeBoard, scooter, waterPoint, wheelieBin, type LampKind } from './models';
import { AVENUE_IN, AVENUE_OUT, C_ROAD, CROSS, LAWN_A, LAWN_C, LOVERS, PLAZA_LOOP, SMOKERS, snap } from './roads';
import { Routes } from './routes';
import { Line, type Need } from './site';
import { BLUE, face, hostelTile, special } from './signs';
import { slatBench } from './landmarks';

const o = { x: 0, z: 0, dx: 0, dz: 0 };

const roadOf = (k: Kit, id: string): Road | undefined => k.game.campus.json.roads.find((r) => r.id === id);

// ------------------------------------------------------------------ lamps

function lampNear(k: Kit, x: number, z: number, d: number): boolean {
  return k.lampAt.some((l) => l.kind !== 'bollard' && (l.x - x) ** 2 + (l.z - z) ** 2 < d * d);
}

/** One row beside a road. side +1 = right of the drawing direction, -1 = left, 0 = alternating. */
function lampRow(k: Kit, road: Road, kind: LampKind, side: number, spacing: number, off: number, start = spacing / 2): void {
  const line = new Line(road);
  const need: Need = { road: 0.3, foot: 0.1, prop: 1.3, solid: 0.55 };
  let n = 0;
  for (let s = start; s < line.len - 3; s += spacing) {
    const sd = side || (n % 2 ? 1 : -1);
    n++;
    for (const shift of [0, 2, -2, 4, -4, 6, -6, 8, -8]) {
      if (s + shift < 2 || s + shift > line.len - 2) continue;
      line.at(s + shift, o);
      const d = line.half + off;
      const x = o.x - o.dz * sd * d;
      const z = o.z + o.dx * sd * d;
      if (lampNear(k, x, z, spacing * 0.55) || !k.site.take(x, z, 0.22, need)) continue;
      k.lamp(kind, x, z, Math.atan2(o.dz * sd, -o.dx * sd));
      break;
    }
  }
}

export function* lamps(k: Kit): Generator<void> {
  const j = k.game.campus.json;
  // twin arms on the avenue median, half way between the two carriageways
  const a = roadOf(k, AVENUE_IN);
  const b = roadOf(k, AVENUE_OUT);
  if (a && b) {
    const la = new Line(a);
    const lb = new Line(b);
    for (let s = 14; s < la.len - 6; s += 30) {
      for (const shift of [0, 2, -2, 4, -4, 6, -6, 9, -9]) {
        la.at(s + shift, o);
        const p = lb.project(o.x, o.z);
        const gap = p.d - la.half - lb.half;
        if (gap < 1.5) continue;
        const dx = o.dx;
        const dz = o.dz;
        const ox = o.x;
        const oz = o.z;
        lb.at(p.s, o);
        const x = (ox + o.x) / 2;
        const z = (oz + o.z) / 2;
        if (!k.site.take(x, z, 0.36, { road: 0.3, foot: 0.1, prop: 0.8, solid: 0.35 })) continue;
        k.lamp('twin', x, z, Math.atan2(-dz, dx) + Math.PI / 2);
        break;
      }
    }
  }
  yield;
  // single curled arms around the lawns and on the A side (hostel side denser than lawn side)
  for (const id of [LAWN_A, LAWN_C, CROSS]) {
    const r = roadOf(k, id);
    if (!r) continue;
    const line = new Line(r);
    line.at(line.len / 2, o);
    const lawn = (26 - o.x) * -o.dz + (36 - o.z) * o.dx > 0 ? 1 : -1;
    lampRow(k, r, 'curl', -lawn, 26, 0.75);
    lampRow(k, r, 'curl', lawn, 52, 0.75, 13);
    yield;
  }
  const curl = new Set(['w362800555', C_ROAD, PLAZA_LOOP, 'w978901703', 'w362800559', 'w362800563', 'w362800560', 'w1077605598', 'w362800529', 'w362800544']);
  const dark = new Set([LOVERS, SMOKERS, AVENUE_IN, AVENUE_OUT, LAWN_A, LAWN_C, CROSS]);
  for (const r of j.roads) {
    if (r.covered || dark.has(r.id) || !r.inside || r.name === 'D Spine') continue;
    const line = new Line(r);
    if (curl.has(r.id)) lampRow(k, r, 'curl', 0, 27, 0.75);
    else if (['service', 'residential', 'unclassified'].includes(r.kind) && line.len > 40) lampRow(k, r, 'steel', 0, 34, 1.0);
    else if (r.kind === 'footway' && r.width < 4 && line.len > 60) lampRow(k, r, 'curl', 0, 30, 0.6);
    else continue;
    yield;
  }
  // knee-high lights along the paved D-mess crossroad and the new block's paths
  const d = roadOf(k, 'w1568380298');
  if (d) lampRowBollard(k, d, 9, 1.0);
  yield;
}

function lampRowBollard(k: Kit, road: Road, spacing: number, off: number): void {
  const line = new Line(road);
  for (let s = 5; s < line.len - 4; s += spacing) {
    for (const sd of [-1, 1]) {
      line.at(s, o);
      const x = o.x - o.dz * sd * (line.half + off);
      const z = o.z + o.dx * sd * (line.half + off);
      if (k.site.take(x, z, 0.12, { road: 0.4, foot: 0.4, prop: 2.5, solid: 0.9 })) k.lamp('bollard', x, z, 0);
    }
  }
}

// ------------------------------------------------------------------ seats, bins, boards

/** Put something beside a road near a map position, facing the road. */
function beside(k: Kit, x: number, z: number, r: number, off: number, need: Need, reach = 14, road?: string): { x: number; z: number; ry: number } | null {
  const roads = road ? k.game.campus.json.roads.filter((q) => q.id === road) : k.game.campus.json.roads.filter((q) => !q.covered && q.kind !== 'trunk' && q.name !== 'D Spine');
  if (!roads.length) return null;
  const { line, s } = snap(roads, x, z);
  for (let d = 0; d <= reach; d += 1.5) {
    for (const q of d ? [d, -d] : [0]) {
      if (s + q < 1 || s + q > line.len - 1) continue;
      line.at(s + q, o);
      const right = (x - o.x) * -o.dz + (z - o.z) * o.dx >= 0 ? 1 : -1;
      for (const sd of [right, -right]) {
        const px = o.x - o.dz * sd * (line.half + off + r);
        const pz = o.z + o.dx * sd * (line.half + off + r);
        if (k.site.take(px, pz, r, need)) return { x: px, z: pz, ry: Math.atan2(o.dz * sd, -o.dx * sd) };
      }
    }
  }
  return null;
}

function simpleBench(k: Kit, kind: 'S' | 'stone', x: number, z: number, ry: number, spot: string | null): void {
  const y = k.high(x, z, 0.3) - 0.02;
  k.props.put(kind === 'S' ? k.geo('benchS', benchS) : k.geo('benchStone', benchStone), x, y, z, ry, { far: 0.65 });
  k.solid(x, y, z, 1.7, 0.45, kind === 'S' ? 0.6 : 0.5, ry);
  if (kind === 'S') k.solid(x - Math.sin(ry) * 0.3, y, z - Math.cos(ry) * 0.3, 1.6, 0.85, 0.12, ry);
  k.seat({ x, y, z, heading: ry, h: kind === 'S' ? 0.45 : 0.475, w: 1.6, spot });
  k.tally('bench');
}

export function* benches(k: Kit): Generator<void> {
  const need: Need = { solid: 0.85, foot: 0.1, road: 0.3 };
  // the bench road by the sports ground: S-profile concrete seats, one flat stone one
  const lane = roadOf(k, SMOKERS);
  if (lane) {
    const line = new Line(lane);
    let n = 0;
    const mid = line.project(-78, -361).s;
    for (let s = mid - 78; s < mid + 80 && n < 8; s += 19) {
      line.at(s, o);
      const inward = (-76 - o.x) * -o.dz + (-259 - o.z) * o.dx > 0 ? 1 : -1;
      const p = beside(k, o.x - o.dz * inward * 4, o.z + o.dx * inward * 4, 0.95, 0.35, need, 7, SMOKERS);
      if (p) simpleBench(k, n++ === 3 ? 'stone' : 'S', p.x, p.z, p.ry, 'smokers');
    }
  }
  yield;
  // edge of the central lawns, looking over the grass
  for (const [id, step, phase] of [[LAWN_A, 46, 24], [LAWN_C, 46, 40]] as const) {
    const r = roadOf(k, id);
    if (!r) continue;
    const line = new Line(r);
    for (let s = phase; s < line.len - 10; s += step) {
      for (const shift of [0, 3, -3, 6, -6]) {
        line.at(s + shift, o);
        const lawn = (26 - o.x) * -o.dz + (36 - o.z) * o.dx > 0 ? 1 : -1;
        let done = false;
        for (const d of [1.9, 4.4, 5.6]) {
          const x = o.x - o.dz * lawn * (line.half + d);
          const z = o.z + o.dx * lawn * (line.half + d);
          if (!k.site.free(x, z, 0.95, need)) continue;
          if (slatBench(k, x, z, Math.atan2(-o.dz * lawn, o.dx * lawn), 'lawns', 0)) done = true;
          break;
        }
        if (done) break;
      }
    }
    yield;
  }
  for (const [x, z] of [[150, -108], [166, -92], [196, -108], [172, -134]] as const) slatBench(k, x, z, Math.atan2(176 - x, -114 - z), 'flag', 6);
  // outside the hostels: two by every block, near the closest road or path
  for (const b of k.game.campus.json.buildings) {
    if (b.kind !== 'hostel' || !b.inside) continue;
    const p = beside(k, b.cx, b.cz, 0.95, 0.4, need, 24);
    if (p) simpleBench(k, 'stone', p.x, p.z, p.ry, null);
    const q = beside(k, b.cx + 14, b.cz + 10, 0.95, 0.4, need, 24);
    if (q) simpleBench(k, 'stone', q.x, q.z, q.ry, null);
    yield;
  }
  for (const [x, z, spot] of [[-128, 352, 'guest'], [-120, 330, 'guest'], [238, -318, 'lovers'], [300, -300, 'lovers'], [190, -318, 'lovers']] as const) {
    const p = beside(k, x, z, 0.95, 0.4, need, 16, spot === 'lovers' ? LOVERS : undefined);
    if (p) simpleBench(k, 'stone', p.x, p.z, p.ry, spot);
  }
  yield;
}

export function* bins(k: Kit): Generator<void> {
  const green = k.geo('binGreen', () => wheelieBin('#1d4a2c'));
  const blue = k.geo('binBlue', () => wheelieBin('#1f4c8f'));
  const pair = (x: number, z: number, reach = 16): void => {
    const p = beside(k, x, z, 0.75, 0.35, { solid: 0.8, foot: 0.1, road: 0.3 }, reach);
    if (!p) return;
    const y = k.high(p.x, p.z, 0.4) - 0.02;
    const c = Math.cos(p.ry);
    const s = Math.sin(p.ry);
    k.props.put(green, p.x + 0.36 * c, y, p.z - 0.36 * s, p.ry, { far: 0.6 });
    k.props.put(blue, p.x - 0.36 * c, y, p.z + 0.36 * s, p.ry + 0.06, { far: 0.6 });
    k.solid(p.x, y, p.z, 1.36, 1, 0.76, p.ry);
    k.tally('bin', 2);
  };
  // seen on the avenue, by the lawns and by the nets; the rest beside hostels, messes and shops
  for (const [x, z] of [[-221, 316], [-170, 245], [-100, 165], [18, 10], [110, -112], [-245, -178], [-190, -96], [-262, -98], [225, -20], [300, -80], [330, 25]] as const) pair(x, z);
  yield;
  for (const b of k.game.campus.json.buildings) {
    if (!b.inside || !['hostel', 'mess', 'food', 'lecture'].includes(b.kind)) continue;
    pair(b.cx - 8, b.cz + 6, 26);
    yield;
  }
}

export function* boardsAndTaps(k: Kit): Generator<void> {
  const board = k.geo('notice', noticeBoard);
  const t = special(k.sheet, 'notice');
  const lines: Record<string, string> = {
    'A-Mess': 'Mess menu, lost ID card, cab sharing to Madgaon.',
    'C-Mess': 'Mess committee notice. Kisi ka tiffin bhi kho gaya hai.',
    'D-Mess': 'Quiz night, cab sharing, ek purana cooler bikau hai.',
  };
  for (const [name, x, z] of [['A-Mess', -26, -44], ['C-Mess', 100, 83], ['D-Mess', 672, -195]] as const) {
    const p = beside(k, x, z, 1.25, 0.5, { solid: 0.85, foot: 0.1, road: 0.4 }, 40);
    if (!p) continue;
    const y = k.low(p.x, p.z, 0.8);
    k.props.put(board, p.x, y, p.z, p.ry, { far: 0.7 });
    const g = new Geo();
    face(g, t, 0, 1.4, 0.04, 1.6, 1.0);
    k.letters(t.page, g, p.x, y, p.z, p.ry, 0.6);
    k.solid(p.x, y, p.z, 1.9, 2.1, 0.16, p.ry);
    k.game.interact.add({
      id: `streets:notice:${name}`,
      position: { x: p.x + Math.sin(p.ry) * 0.6, y: y + 1, z: p.z + Math.cos(p.ry) * 0.6 },
      radius: 1.6,
      label: 'Read notice board',
      onUse: () => k.game.events.emitAny('card', { title: `Notice board, ${name}`, text: lines[name], kind: 'info' }),
    });
    k.tally('notice_board');
  }
  yield;
  const tap = k.geo('water', waterPoint);
  for (const [i, x, z] of [[0, -245, -180], [1, -290, -150], [2, -100, -330], [3, 150, -95]] as const) {
    const p = beside(k, x, z, 1.05, 0.6, { solid: 0.85, foot: 0.2, road: 0.5 }, 30);
    if (!p) continue;
    const y = k.low(p.x, p.z, 0.7);
    k.props.put(tap, p.x, y, p.z, p.ry, { far: 0.7 });
    k.solid(p.x, y, p.z, 1.6, 2.3, 0.9, p.ry);
    k.game.interact.add({
      id: `streets:water:${i}`,
      position: { x: p.x + Math.sin(p.ry) * 0.9, y: y + 1, z: p.z + Math.cos(p.ry) * 0.9 },
      radius: 1.5,
      label: 'Drink water',
      onUse: () => k.game.events.emit('toast', { text: 'Thanda paani. Ab ek chakkar aur ho sakta hai.', kind: 'info', ms: 2600 }),
    });
    k.tally('water_point');
  }
  yield;
}

/** Short posts that keep vehicles off the plaza mouths: 1.5 m apart, so people and cycles pass. */
export function bollards(k: Kit): void {
  const g = k.geo('bollard', bollard);
  for (const [id, end] of [['w362800530', 'end'], ['w362800531', 'start'], ['w362816255', 'end'], ['w362800526', 'start'], ['w362800526', 'end']] as const) {
    const r = roadOf(k, id);
    if (!r) continue;
    const line = new Line(r);
    line.at(end === 'start' ? 4 : line.len - 4, o);
    for (const v of [-1.35, 1.35]) {
      const x = o.x - o.dz * v;
      const z = o.z + o.dx * v;
      if (!k.site.take(x, z, 0.1, { road: 0.7, foot: 0.05, prop: 1, solid: 0.85 })) continue;
      const y = k.low(x, z, 0.1);
      k.props.put(g, x, y, z, 0, { far: 0.5 });
      k.game.physics.addCylinder(x, y + 0.41, z, 0.41, 0.12);
      k.tally('bollard');
    }
  }
}

// ------------------------------------------------------------------ signs

/** name on the board, map position, longest useful distance */
const PLACES: [string, number, number, number][] = [
  ['Central Lawns', 26, 36, 420],
  ['Flag Lawns', 177, -114, 330],
  ['Library', 258, -50, 700],
  ['B Dome', 245, -176, 500],
  ['Main Academic Building', 233, -225, 900],
  ['LT 1 & LT 2', 342, -160, 330],
  ['LT 3 & LT 4', 230, -274, 330],
  ['DLT 5 to DLT 10', 458, -130, 420],
  ['NAB', 470, -35, 420],
  ['Chemistry Laboratory', 382, -159, 260],
  ['Student Activity Centre', -264, -119, 600],
  ['Shopping Complex', -173, -103, 600],
  ['Medical Centre', -208, -58, 420],
  ['A Mess', -26, -44, 420],
  ['C Mess', 100, 83, 420],
  ['D Mess', 672, -195, 420],
  ['AH 1 to AH 9', -70, 5, 420],
  ['CH 1 to CH 7', 100, 110, 420],
  ['DH 1 to DH 6', 590, -150, 700],
  ['Guest House', -147, 338, 420],
  ["Children's Park", -319, 78, 420],
  ['Cricket Ground', -180, -206, 420],
  ['Football Ground', -77, -260, 420],
  ["Domino's", 550, -6, 330],
  ['Admission Office', 331, -71, 330],
  ['Main Gate', -242, 402, 1200],
];

/** junctions that get boards: position, how many rows, and what has to be on them */
const JUNCTIONS: [number, number][] = [
  [-170, 238],
  [-108, 175],
  [120, -124],
  [181, -59],
  [240, 5],
  [20, -224],
  [-157, -57],
  [-308, 142],
  [313, 27],
  [435, -175],
  [655, -145],
];

export function* directionBoards(k: Kit): Generator<void> {
  const routes = new Routes(k.game.campus.json);
  yield;
  const roads = k.game.campus.json.roads.filter((r) => ['service', 'residential', 'unclassified'].includes(r.kind) && !r.covered && r.inside);
  for (const [jx, jz] of JUNCTIONS) {
    const node = routes.nearest(jx, jz, true);
    const [nx, nz] = routes.node(node);
    let made = 0;
    // one board for each road coming in, at most three
    for (const r of roads) {
      const at = r.nodes.indexOf(node);
      if (at < 0 || made >= 3) continue;
      const line = new Line(r);
      const s = line.project(nx, nz).s;
      for (const dir of [1, -1]) {
        if (made >= 3) break;
        // dir +1: the reader travels in drawing order and reaches the node from smaller s
        const back = (q: number) => s - dir * q;
        if (back(24) < 0 || back(24) > line.len) continue;
        if (r.oneway && dir < 0) continue;
        let put: [number, number] | null = null;
        let hx = 0;
        let hz = 0;
        for (const q of [9, 11, 13, 7.5, 15.5, 18]) {
          line.at(back(q), o);
          hx = o.dx * dir;
          hz = o.dz * dir;
          // traffic keeps left: the board stands on the reader's left
          for (const [off, sd] of [[1.35, 1], [1.9, 1], [3.6, 1], [1.35, -1], [3.6, -1]] as const) {
            const x = o.x + hz * sd * (line.half + off);
            const z = o.z - hx * sd * (line.half + off);
            if (k.site.take(x, z, 0.85, { road: 0.2, foot: 0.05, prop: 0.8, solid: 0.6, wall: 0.8 })) {
              put = [x, z];
              break;
            }
          }
          if (put) break;
        }
        if (!put) continue;
        const list: { name: string; deg: number; m: number }[] = [];
        for (const [name, px, pz, max] of PLACES) {
          const t = routes.turn(node, hx, hz, px, pz);
          if (t && t.metres < max) list.push({ name, deg: t.deg, m: t.metres });
        }
        // the closest few of every direction, so a board never says only "straight on"
        list.sort((p, q) => p.m - q.m);
        const rows: typeof list = [];
        for (const pass of [1, 2, 6]) {
          for (const e of list) {
            if (rows.length >= 4 || rows.includes(e)) continue;
            if (rows.filter((q) => q.deg === e.deg).length < pass) rows.push(e);
          }
        }
        if (!rows.length) continue;
        const order = (d: number) => (d === 0 ? 0 : d < 0 ? 1 : 2);
        rows.sort((p, q) => order(p.deg) - order(q.deg) || p.m - q.m);
        const H = 0.27;
        const W = 1.75;
        const h = rows.length * H;
        const tiles = rows.flatMap((e, i) => {
          const y = h / 2 - (i + 0.5) * H;
          const right = e.deg > 0;
          const ax = right ? W / 2 - H / 2 : -W / 2 + H / 2;
          return [
            { t: k.sheet.arrow(e.deg, BLUE), x: ax, y, w: H, h: H },
            { t: k.sheet.name(e.name, BLUE), x: right ? -H / 2 : H / 2, y, w: W - H, h: H },
          ];
        });
        k.board(put[0], put[1], Math.atan2(-hx, -hz), 1.25, W, h, tiles, { back: '#1a4078', post: '#8b9294', posts: 2, far: 0.9 });
        k.tally('direction_board');
        made++;
      }
    }
    yield;
  }
}

export function* otherSigns(k: Kit): Generator<void> {
  const j = k.game.campus.json;
  const need: Need = { road: 0.25, foot: 0.05, prop: 0.8, solid: 0.55 };
  const small = (key: string, x: number, z: number, w: number, h: number, y0: number, o2: { road?: string; post?: string; both?: boolean } = {}) => {
    const p = beside(k, x, z, 0.5, 0.45, need, 14, o2.road);
    if (!p) return;
    // turned a little along the road so it can be read while walking towards it
    k.board(p.x, p.z, p.ry + 0.5, y0, w, h, [{ t: special(k.sheet, key), x: 0, y: 0, w, h }], { post: o2.post, both: o2.both });
  };
  const taken = (id: string): boolean => k.game.heroes.markers('sign', true).some((m) => String(m.extras.hero ?? m.extras.id ?? '').includes(id));
  small('medical', -196, -40, 1.5, 0.375, 1.7);
  small('guest', -132, 352, 1.2, 0.45, 1.6);
  small('bionest', -200, 392, 1.1, 0.82, 1.1);
  // round and eight-sided plates
  const plates: [string, number, number, number, number, string, string?][] = [
    ['stop', -285, 112, 0.36, 8, '#c1201c'],
    ['stop', -265, 100, 0.36, 8, '#c1201c'],
    ['thirty', -206, 338, 0.32, 24, '#c1201c', AVENUE_IN],
  ];
  for (const [key, x, z, r, seg, col, road] of plates) {
    const roads = road ? j.roads.filter((q) => q.id === road) : j.roads.filter((q) => q.kind === 'service' && !q.covered);
    const { line, s } = snap(roads, x, z);
    for (const d of [0, 2, -2, 4, -4, 6]) {
      line.at(s + d, o);
      const px = o.x + o.dz * (line.half + 0.7);
      const pz = o.z - o.dx * (line.half + 0.7);
      if (!k.site.take(px, pz, 0.12, need)) continue;
      k.plate(px, pz, Math.atan2(-o.dx, -o.dz), special(k.sheet, key), r, seg, col);
      break;
    }
  }
  yield;
  // things that belong to the gate: only when the gate model does not bring its own
  if (!k.game.heroes.markers('sign', true).some((m) => /block the gate/i.test(String(m.extras.text ?? ''))) && !k.game.heroes.available.has('main_gate')) {
    const g = roadOf(k, AVENUE_OUT);
    if (g) {
      const line = new Line(g);
      line.at(line.len - 46, o);
      const p = beside(k, o.x + o.dz * 4, o.z - o.dx * 4, 0.7, 0.4, need, 14, AVENUE_OUT);
      if (p) k.board(p.x, p.z, Math.atan2(-o.dx, -o.dz), 1.0, 1.3, 0.81, [{ t: special(k.sheet, 'gate'), x: 0, y: 0, w: 1.3, h: 0.81 }], { posts: 2 });
      const cols = ['#c23a3f', '#d98e1f'];
      for (let i = 0; i < 4; i++) {
        line.at(line.len - 34 + i * 1.7, o);
        const x = o.x + o.dz * (line.half + 0.75);
        const z = o.z - o.dx * (line.half + 0.75);
        if (!k.site.take(x, z, 0.35, { ...need, prop: 0.4, road: 0.2 })) continue;
        const y = k.low(x, z, 0.4);
        const ry = Math.atan2(-o.dz, o.dx);
        k.props.put(k.geo(`barrier${i % 2}`, () => barrier(cols[i % 2])), x, y, z, ry, { far: 0.7 });
        k.solid(x, y, z, 1.3, 0.92, 0.45, ry);
        k.tally('barrier');
      }
    }
  }
  // milestone on the road side
  {
    const p = beside(k, -196, 372, 0.35, 0.5, need, 14);
    if (p) {
      const y = k.low(p.x, p.z, 0.2);
      k.props.put(k.geo('milestone', milestone), p.x, y, p.z, p.ry, { far: 0.6 });
      const g = new Geo();
      face(g, special(k.sheet, 'mile'), 0, 0.3, 0.094, 0.4, 0.5);
      k.letters(1, g, p.x, y, p.z, p.ry, 0.4);
      k.solid(p.x, y, p.z, 0.5, 0.85, 0.2, p.ry);
    }
  }
  yield;
  // hostel name boards where the hostel model has no sign of its own
  for (const b of j.buildings) {
    if (b.kind !== 'hostel' || !b.inside || !b.name) continue;
    const id = b.name.toLowerCase().replace('-', '');
    if (k.game.heroes.available.has(id) || taken(id)) continue;
    const p = beside(k, b.cx, b.cz, 0.75, 0.6, need, 22);
    if (!p) continue;
    k.board(p.x, p.z, p.ry, 0.95, 1.6, 0.7, [{ t: hostelTile(k.sheet, b.name), x: 0, y: 0, w: 1.6, h: 0.7 }], { back: '#26805f', posts: 2, far: 0.8, both: true });
    k.tally('hostel_board');
    yield;
  }
}

// ------------------------------------------------------------------ parked vehicles

const PAINT = ['#e9e9e6', '#e9e9e6', '#b9bdc0', '#8c9195', '#2a2d31', '#7d1f22', '#24406b', '#c9c2b2'];
const PAINT2 = ['#d9d9d6', '#1f2226', '#8a1c20', '#2b5c9a', '#6d7276', '#c98a1a'];

export function* parked(k: Kit): Generator<void> {
  const carNear = k.vehicles.geo(car(false));
  const carFar = k.vehicles.geo(car(true));
  const scNear = k.vehicles.geo(scooter(false));
  const scFar = k.vehicles.geo(scooter(true));
  const vehicles = k.vehicles;
  const putCar = (x: number, z: number, ry: number): boolean => {
    if (!k.site.take(x, z, 1.35, { road: -0.3, foot: 0.2, prop: 1.0, solid: 0.7 })) return false;
    // both ends must be off the road and clear as well
    const ex = Math.sin(ry) * 1.35;
    const ez = Math.cos(ry) * 1.35;
    for (const s of [-1, 1]) {
      const m = k.site.measure(x + ex * s, z + ez * s);
      if (m.road < 0.95 || m.foot < 0.9 || m.wall < 1.6 || m.covered < 1.8 || k.site.solidAt(x + ex * s, z + ez * s, 1.3)) return false;
    }
    const y = k.high(x, z, 0.8);
    vehicles.put(carNear, x, y, z, ry, { far: 1.3, lod: carFar, near: 0.3, color: PAINT[Math.floor(k.rand() * PAINT.length)] });
    k.solid(x, y, z, 1.66, 1.4, 3.8, ry);
    k.tally('car');
    return true;
  };
  const putScooter = (x: number, z: number, ry: number): boolean => {
    if (!k.site.take(x, z, 0.32, { road: 0.6, foot: 0.55, prop: 0.35, solid: 0.55 })) return false;
    const y = k.h(x, z);
    vehicles.put(scNear, x, y, z, ry, { far: 0.8, lod: scFar, near: 0.22, color: PAINT2[Math.floor(k.rand() * PAINT2.length)] });
    k.solid(x, y, z, 0.42, 1.05, 1.6, ry);
    k.tally('scooter');
    return true;
  };
  // staff quarters: parked along the lane beside each block
  for (const b of k.game.campus.json.buildings) {
    if (!b.inside || b.kind !== 'generic' || b.area < 420 || b.area > 900 || b.cx > -290 || b.cz < 200 || b.id === 'w1479724991') continue;
    const roads = k.game.campus.json.roads.filter((r) => ['service', 'residential'].includes(r.kind) && r.inside);
    const { line, s } = snap(roads, b.cx, b.cz);
    const n = 2 + Math.floor(k.rand() * 2);
    let done = 0;
    for (let i = 0; i < 9 && done < n; i++) {
      line.at(Math.max(4, Math.min(line.len - 4, s + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 5.2)), o);
      const sd = (b.cx - o.x) * -o.dz + (b.cz - o.z) * o.dx > 0 ? 1 : -1;
      const d = line.half + 1.35;
      const flip = k.rand() < 0.3 ? Math.PI : 0;
      if (putCar(o.x - o.dz * sd * d, o.z + o.dx * sd * d, Math.atan2(o.dx, o.dz) + flip)) done++;
    }
    for (let i = 0; i < 4; i++) {
      line.at(Math.max(3, Math.min(line.len - 3, s + 9 + i * 0.95)), o);
      const sd = (b.cx - o.x) * -o.dz + (b.cz - o.z) * o.dx > 0 ? 1 : -1;
      putScooter(o.x - o.dz * sd * (line.half + 1.5), o.z + o.dx * sd * (line.half + 1.5), Math.atan2(-o.dz * sd, o.dx * sd) + (k.rand() - 0.5) * 0.2);
    }
    yield;
  }
  // short rows where people really stop: SAC, shops, messes, guest house, the academic plaza road, Domino's
  const rows: [number, number, number, number][] = [
    [-232, -92, 3, 6], [-190, -78, 1, 7], [-30, -78, 0, 6], [70, 60, 0, 5], [-128, 345, 3, 2], [330, -20, 3, 5], [372, -80, 2, 4], [540, -28, 2, 7], [640, -225, 1, 6], [-196, -24, 2, 0],
  ];
  for (const [x, z, cars, scs] of rows) {
    const roads = k.game.campus.json.roads.filter((r) => ['service', 'residential', 'unclassified'].includes(r.kind) && r.inside && !r.covered);
    const { line, s } = snap(roads, x, z);
    let done = 0;
    for (let i = 0; i < 12 && done < cars; i++) {
      line.at(Math.max(4, Math.min(line.len - 4, s + (i >> 1) * 5.4 * (i % 2 ? 1 : -1))), o);
      const sd = i % 4 < 2 ? 1 : -1;
      if (putCar(o.x - o.dz * sd * (line.half + 1.35), o.z + o.dx * sd * (line.half + 1.35), Math.atan2(o.dx, o.dz))) done++;
    }
    done = 0;
    for (let i = 0; i < 26 && done < scs; i++) {
      line.at(Math.max(3, Math.min(line.len - 3, s + 6 + i * 0.95)), o);
      for (const sd of [1, -1]) {
        if (done >= scs) break;
        if (putScooter(o.x - o.dz * sd * (line.half + 1.6), o.z + o.dx * sd * (line.half + 1.6), Math.atan2(-o.dz * sd, o.dx * sd) + (k.rand() - 0.5) * 0.2)) {
          done++;
          break;
        }
      }
    }
    yield;
  }
}
