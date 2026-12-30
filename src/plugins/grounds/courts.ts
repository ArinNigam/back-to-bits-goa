// Hard courts: the old concrete basketball courts by the SAC, the blue synthetic ones in the north,
// tennis, volleyball, the kabaddi square and the athletics strip.
import { BALLS_ONLY_GROUPS, C, MESH_GROUPS, bench, cooler, fence, kitBag, lampPost, mast, pad, tiers, topOver, type Ctx } from './common';
import { lin, shade, type Frame, type V3 } from './geo';
import { localOf, span, type Layout } from './layout';

const LINE = 0.05;
/** heights above the pad: colour fills, then lines */
const Y_FILL = 0.01;
const Y_LINE = 0.022;

// ------------------------------------------------------------------------------------------ basketball

interface BasketStyle {
  line: V3;
  key: V3 | null;
  circle: V3 | null;
  court: V3 | null;
  post: V3;
  board: V3;
  boardLine: V3;
  /** how far behind the baseline the post stands */
  postBack: number;
  chain: boolean;
}

/** FIBA markings for a 28 x 15 m court centred on (ox, oz) of the current frame. */
function basketLines(ctx: Ctx, ox: number, oz: number, st: BasketStyle): void {
  const g = ctx.d.line;
  const L = 14;
  const W = 7.5;
  const c = st.line;
  if (st.court) g.rect(ox - L, oz - W, ox + L, oz + W, Y_FILL, st.court);
  if (st.circle) g.disc(ox, oz, 1.8, Y_FILL + 0.004, st.circle);
  for (const s of [-1, 1]) {
    const base = ox + s * L;
    const bx = ox + s * (L - 1.575);
    const ft = ox + s * (L - 5.8);
    if (st.key) {
      g.rect(Math.min(base, ft), oz - 2.45, Math.max(base, ft), oz + 2.45, Y_FILL + 0.004, st.key);
      g.disc(ft, oz, 1.8, Y_FILL + 0.004, st.key, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? (Math.PI * 3) / 2 : Math.PI / 2);
    }
    // restricted area
    g.line(base, oz - 2.45, ft, oz - 2.45, LINE, Y_LINE, c);
    g.line(base, oz + 2.45, ft, oz + 2.45, LINE, Y_LINE, c);
    g.line(ft, oz - 2.45, ft, oz + 2.45, LINE, Y_LINE, c);
    // free-throw circle: solid outside the key, dashed inside
    const mid = s > 0 ? Math.PI : 0;
    g.arc(ft, oz, 1.8, mid - Math.PI / 2, mid + Math.PI / 2, LINE, Y_LINE, c);
    for (let k = 0; k < 8; k += 2) {
      const a0 = mid + Math.PI / 2 + (k / 8) * Math.PI + 0.06;
      g.arc(ft, oz, 1.8, a0, a0 + Math.PI / 8 - 0.06, LINE, Y_LINE, c);
    }
    // three-point line: 6.75 m from the basket, straight 0.9 m in from each sideline
    const phi = Math.asin(6.6 / 6.75);
    g.arc(bx, oz, 6.75, mid - phi, mid + phi, LINE, Y_LINE, c);
    const sx = bx - s * 6.75 * Math.cos(phi);
    g.line(base, oz - 6.6, sx, oz - 6.6, LINE, Y_LINE, c);
    g.line(base, oz + 6.6, sx, oz + 6.6, LINE, Y_LINE, c);
    // no-charge semicircle
    g.arc(bx, oz, 1.25, mid - Math.PI / 2, mid + Math.PI / 2, LINE, Y_LINE, c);
  }
  g.line(ox, oz - W, ox, oz + W, LINE, Y_LINE, c);
  g.arc(ox, oz, 1.8, 0, Math.PI * 2, LINE, Y_LINE, c);
  g.line(ox - L, oz - W, ox + L, oz - W, LINE, Y_LINE, c);
  g.line(ox - L, oz + W, ox + L, oz + W, LINE, Y_LINE, c);
  g.line(ox - L, oz - W, ox - L, oz + W, LINE, Y_LINE, c);
  g.line(ox + L, oz - W, ox + L, oz + W, LINE, Y_LINE, c);
}

/** Post, backboard and rim at one end (s = +1 or -1) of a court centred on (ox, oz). */
function hoop(ctx: Ctx, ox: number, oz: number, s: number, st: BasketStyle, id: string): void {
  const m = ctx.d.metal;
  const col = ctx.col;
  const base = ox + s * 14;
  const face = ox + s * (14 - 1.2); // front of the board
  const rimX = ox + s * (14 - 1.575);
  const postX = base + s * st.postBack;
  const RIM_Y = 3.05;
  // post and arm
  m.box(postX, 1.75, oz, 0.08, 1.75, 0.08, st.post);
  m.box(postX, 0.06, oz, 0.22, 0.06, 0.22, C.concreteDark);
  m.tube([postX, 3.42, oz], [face + s * 0.06, 3.3, oz], 0.05, st.post, 6);
  m.tube([postX, 2.5, oz], [face + s * 0.06, 3.05, oz], 0.035, st.post, 5);
  col.box(postX, 1.75, oz, 0.09, 1.75, 0.09);
  col.box((postX + face) / 2, 3.3, oz, Math.abs(postX - face) / 2, 0.06, 0.05);
  // board 1.8 x 1.05, bottom edge 2.9 m up
  const by = 2.9 + 0.525;
  m.box(face + s * 0.02, by, oz, 0.02, 0.525, 0.9, st.board);
  col.box(face + s * 0.02, by, oz, 0.025, 0.525, 0.9);
  // painted frame and the small square above the rim, a few millimetres proud of the board
  const fx = face - s * 0.004;
  const lw = 0.025;
  const bl = st.boardLine;
  m.box(fx, 2.9 + lw, oz, 0.004, lw, 0.9, bl);
  m.box(fx, 3.95 - lw, oz, 0.004, lw, 0.9, bl);
  m.box(fx, by, oz - 0.9 + lw, 0.004, 0.525, lw, bl);
  m.box(fx, by, oz + 0.9 - lw, 0.004, 0.525, lw, bl);
  m.box(fx, RIM_Y + lw, oz, 0.004, lw, 0.295, bl);
  m.box(fx, RIM_Y + 0.45 - lw, oz, 0.004, lw, 0.295, bl);
  m.box(fx, RIM_Y + 0.225, oz - 0.295 + lw, 0.004, 0.225, lw, bl);
  m.box(fx, RIM_Y + 0.225, oz + 0.295 - lw, 0.004, 0.225, lw, bl);
  // rim: inner radius 0.225, tube 0.01; bracket back to the board
  const R = 0.235;
  m.ring(rimX, RIM_Y, oz, R, 0.011, C.rim, 20, 5);
  m.box((face + rimX + s * R) / 2, RIM_Y - 0.03, oz, Math.abs(face - (rimX + s * R)) / 2, 0.035, 0.06, C.rim);
  col.box((face + rimX + s * R) / 2, RIM_Y - 0.03, oz, Math.abs(face - (rimX + s * R)) / 2, 0.035, 0.06);
  const SEG = 12;
  for (let i = 0; i < SEG; i++) {
    const a0 = (i / SEG) * Math.PI * 2;
    const a1 = ((i + 1) / SEG) * Math.PI * 2;
    col.seg([rimX + Math.cos(a0) * R, RIM_Y, oz + Math.sin(a0) * R], [rimX + Math.cos(a1) * R, RIM_Y, oz + Math.sin(a1) * R], 0.013, { restitution: 0, friction: 0.5 });
  }
  const w = ctx.world(rimX, RIM_Y, oz);
  const n = ctx.dir(-s, 0);
  ctx.hoops.push({ id, x: w[0], y: w[1], z: w[2], nx: n[0], nz: n[1], r: 0.224, chain: st.chain });
  // a ball waits under every hoop
  ctx.place('basketball', rimX - s * (1.2 + (id.charCodeAt(id.length - 1) % 3) * 0.6), 0.14, oz + (s > 0 ? 0.9 : -1.1));
}

const OLD_STYLE: BasketStyle = {
  line: C.fadedLine,
  key: null,
  circle: C.fadedRed,
  court: null,
  post: C.white,
  board: C.white,
  boardLine: lin('#7c3a34'),
  postBack: 0.35,
  chain: true,
};

const NEW_STYLE: BasketStyle = {
  line: C.line,
  key: C.key,
  circle: C.key,
  court: C.courtBlue,
  post: lin('#2b3f6b'),
  board: C.white,
  boardLine: C.black,
  postBack: 0.75,
  chain: false,
};

/** The two weathered concrete courts north of the SAC. No fence, no floodlights: they go dark at night. */
export function buildOldCourts(ctx: Ctx, L: Layout): void {
  L.oldCourts.forEach((court, i) => {
    const f: Frame = { ...court, hl: 15.1, hw: 8.4 };
    f.y = topOver(ctx.game, f) + 0.03;
    ctx.useFrame(f);
    pad(ctx, f, C.concrete, 'court', C.bank, 3.6, 11 + i);
    basketLines(ctx, 0, 0, OLD_STYLE);
    hoop(ctx, 0, 0, 1, OLD_STYLE, `old${i}n`);
    hoop(ctx, 0, 0, -1, OLD_STYLE, `old${i}s`);
    if (i === 0) {
      // benches along the east side, between the two courts
      const bz = f.hw + 2.6;
      for (const a of [-7, -2.2, 2.6, 7.4]) bench(ctx, a, bz, ctx.gy(a, bz), 0, 1.8);
      kitBag(ctx, -5.2, bz - 0.8, ctx.gy(-5.2, bz - 0.8), 0.4, C.bagBlue);
      kitBag(ctx, 3.3, bz - 0.9, ctx.gy(3.3, bz - 0.9), -0.2, C.bagBlack);
      const w = ctx.world(-13, 0, bz);
      if (ctx.clear(w[0], w[2], 0.6)) lampPost(ctx, -13, bz, ctx.gy(-13, bz), 0.2, -1);
      ctx.place('cone', -3, 0.02, -3);
      ctx.place('cone', -3, 0.02, 3);
      ctx.place('cone', 3, 0.02, 0);
      ctx.place('bottle', 1.2, ctx.gy(2.6, bz) + 0.5, bz);
    } else {
      const w = ctx.world(-17.2, 0, -4);
      if (ctx.clear(w[0], w[2], 0.8)) cooler(ctx, -17.2, -4, ctx.gy(-17.2, -4), Math.PI / 2);
      const w2 = ctx.world(14, 0, f.hw + 2.4);
      if (ctx.clear(w2[0], w2[2], 0.6)) lampPost(ctx, 14, f.hw + 2.4, ctx.gy(14, f.hw + 2.4), -0.2, -1);
    }
  });
}

/** The two blue synthetic courts in the north: one fenced terrace with seating between the courts. */
export function buildNewCourts(ctx: Ctx, L: Layout): Frame {
  const [a, b] = L.newCourts;
  const f = span(a, b, 1.2, 1.2);
  f.y = topOver(ctx.game, f) + 0.03;
  ctx.useFrame(f);
  pad(ctx, f, shade(C.courtBlueLight, 0.92), 'court');
  const la = localOf(f, a);
  const lb = localOf(f, b);
  [la, lb].forEach((p, i) => {
    basketLines(ctx, p.a, p.b, NEW_STYLE);
    hoop(ctx, p.a, p.b, 1, NEW_STYLE, `new${i}n`);
    hoop(ctx, p.a, p.b, -1, NEW_STYLE, `new${i}s`);
    ctx.light(p.a, 7.5, p.b, '#eef3ff', 70, 34);
  });
  // seating between the courts: steps up from both sides
  const midB = (la.b + lb.b) / 2;
  tiers(ctx, (la.a + lb.a) / 2, midB, 0, 19, 3, 0, C.seatBlue, C.white, true);
  // fence on a low blue wall; three gates
  const e = 0.25;
  fence(
    ctx,
    [
      [-f.hl + e, -f.hw + e],
      [f.hl - e, -f.hw + e],
      [f.hl - e, f.hw - e],
      [-f.hl + e, f.hw - e],
    ],
    0,
    {
      h: 4,
      base: 0.9,
      color: C.fenceGreen,
      baseColor: C.wallBlue,
      gates: [
        { edge: 3, at: 0.5, w: 2.2 },
        { edge: 1, at: 0.5, w: 2.2 },
        { edge: 2, at: 0.5, w: 2 },
        { edge: 0, at: 0.5, w: 2 },
      ],
    },
  );
  // LED floodlights: poles along both long sides and on the seating
  for (const x of [-8.5, 8.5]) {
    mast(ctx, x, -f.hw + 0.9, 0, 9, 2, 0, 1, C.galv);
    mast(ctx, x, f.hw - 0.9, 0, 9, 2, 0, -1, C.galv);
    mast(ctx, x * 1.2, midB - 0.25, 1.08, 8, 2, 0, -1, C.galv);
    mast(ctx, x * 1.2, midB + 0.25, 1.08, 8, 2, 0, 1, C.galv);
  }
  // things people leave around
  bench(ctx, -f.hl + 1.3, la.b, 0, Math.PI / 2, 1.8, true, C.seatBlue);
  bench(ctx, -f.hl + 1.3, lb.b + 4, 0, Math.PI / 2, 1.8, true, C.seatBlue);
  cooler(ctx, f.hl - 1.2, midB + 5.5, 0, Math.PI);
  kitBag(ctx, la.a + 3, midB - 2.3, 0, 0.3, C.bagRed);
  kitBag(ctx, lb.a - 4, midB + 2.4, 0, 1.2, C.bagBlue);
  kitBag(ctx, la.a - 1, midB - 2.2, 0, -0.5, C.bagBlack);
  ctx.place('bottle', la.a + 1.5, 0.12, midB - 2.3);
  ctx.place('cone', lb.a + 4, 0.02, lb.b - 4.5);
  ctx.place('cone', lb.a + 4, 0.02, lb.b + 4.5);
  return f;
}

// ------------------------------------------------------------------------------------------ tennis

function tennisCourt(ctx: Ctx, ox: number, oz: number, id: number): void {
  const g = ctx.d.line;
  const m = ctx.d.metal;
  const L = 11.885;
  const W = 5.485;
  const S = 4.115;
  const c = C.line;
  g.rect(ox - L, oz - W, ox + L, oz + W, Y_FILL, C.courtBlue);
  g.line(ox - L, oz - W, ox - L, oz + W, 0.1, Y_LINE, c);
  g.line(ox + L, oz - W, ox + L, oz + W, 0.1, Y_LINE, c);
  for (const z of [-W, W, -S, S]) g.line(ox - L, oz + z, ox + L, oz + z, LINE, Y_LINE, c);
  for (const x of [-6.4, 6.4]) g.line(ox + x, oz - S, ox + x, oz + S, LINE, Y_LINE, c);
  g.line(ox - 6.4, oz, ox + 6.4, oz, LINE, Y_LINE, c);
  g.line(ox - L, oz, ox - L + 0.15, oz, LINE, Y_LINE, c);
  g.line(ox + L, oz, ox + L - 0.15, oz, LINE, Y_LINE, c);
  // net: 1.07 m at the posts, 0.914 m at the centre strap
  const P = W + 0.914;
  const dark = lin('#1d2420');
  m.post(ox, oz - P, -0.2, 1.09, 0.045, C.darkSteel, 6);
  m.post(ox, oz + P, -0.2, 1.09, 0.045, C.darkSteel, 6);
  const n = ctx.d.net;
  for (const s of [-1, 1]) {
    n.panel([ox, 0.04, oz], [ox, 0.04, oz + s * P], [ox, 1.03, oz + s * P], [ox, 0.88, oz], dark, 0.07);
    // white band along the top
    m.quad([ox, 0.874, oz], [ox, 1.03, oz + s * P], [ox, 1.07, oz + s * P], [ox, 0.914, oz], C.white);
    m.quad([ox, 1.03, oz + s * P], [ox, 0.874, oz], [ox, 0.914, oz], [ox, 1.07, oz + s * P], C.white);
  }
  // centre strap
  m.box(ox, 0.46, oz, 0.006, 0.46, 0.028, C.white);
  ctx.col.box(ox, 0.5, oz, 0.03, 0.5, P, 0, { groups: MESH_GROUPS, dead: true, restitution: 0.05 });
  ctx.col.cyl(ox, oz - P, 0, 1.09, 0.05);
  ctx.col.cyl(ox, oz + P, 0, 1.09, 0.05);
  ctx.place('tennis', ox - 7 - id, 0.05, oz + 1.5 - id * 2);
  ctx.place('tennis', ox + 9, 0.05, oz - 3 + id);
}

export function buildTennis(ctx: Ctx, L: Layout): Frame {
  const [a, b] = L.tennis;
  // run-off behind the baselines and beside the courts (the green apron)
  const f = span(a, b, 5.6, 3.6);
  f.y = topOver(ctx.game, f) + 0.03;
  ctx.useFrame(f);
  pad(ctx, f, C.apronGreen, 'court');
  const la = localOf(f, a);
  const lb = localOf(f, b);
  tennisCourt(ctx, la.a, la.b, 0);
  tennisCourt(ctx, lb.a, lb.b, 1);
  ctx.light(la.a, 7.5, la.b, '#eef3ff', 70, 32);
  ctx.light(lb.a, 7.5, lb.b, '#eef3ff', 70, 32);
  const e = 0.25;
  fence(
    ctx,
    [
      [-f.hl + e, -f.hw + e],
      [f.hl - e, -f.hw + e],
      [f.hl - e, f.hw - e],
      [-f.hl + e, f.hw - e],
    ],
    0,
    {
      h: 3.6,
      base: 1,
      color: C.fenceGreen,
      baseColor: C.wallBlue,
      gates: [
        { edge: 3, at: 0.5, w: 2 },
        { edge: 2, at: 0.3, w: 2 },
        { edge: 1, at: 0.5, w: 2 },
        { edge: 0, at: 0.6, w: 2 },
      ],
    },
  );
  for (const x of [-f.hl + 1, 0, f.hl - 1]) {
    mast(ctx, x, -f.hw + 0.9, 0, 9, 2, 0, 1, C.galv);
    mast(ctx, x, f.hw - 0.9, 0, 9, 2, 0, -1, C.galv);
  }
  const mid = (la.b + lb.b) / 2;
  bench(ctx, -2.2, mid, 0, 0, 1.6, true, C.seatBlue);
  bench(ctx, 2.2, mid, 0, 0, 1.6, true, C.seatBlue);
  kitBag(ctx, 0.2, mid + 0.7, 0, 0.9, C.bagRed);
  ctx.place('bottle', -2.2, 0.6, mid);
  return f;
}

// ------------------------------------------------------------------------------------------ volleyball

function volleyCourt(ctx: Ctx, ox: number, oz: number): void {
  const g = ctx.d.line;
  const m = ctx.d.metal;
  const n = ctx.d.net;
  const c = C.line;
  const L = 9;
  const W = 4.5;
  g.line(ox - L, oz - W, ox + L, oz - W, LINE, Y_LINE, c);
  g.line(ox - L, oz + W, ox + L, oz + W, LINE, Y_LINE, c);
  for (const x of [-L, -3, 0, 3, L]) g.line(ox + x, oz - W, ox + x, oz + W, LINE, Y_LINE, c);
  // posts one metre outside the sidelines, net top at 2.43 m
  const P = W + 1;
  const TOP = 2.43;
  for (const s of [-1, 1]) {
    m.post(ox, oz + s * P, -0.3, 2.55, 0.05, C.white, 6);
    ctx.col.cyl(ox, oz + s * P, 0, 2.55, 0.06);
    // guy wires to pegs
    m.tube([ox, 2.4, oz + s * P], [ox + 1.6, 0, oz + s * (P + 1.4)], 0.008, C.darkSteel, 3);
    m.tube([ox, 2.4, oz + s * P], [ox - 1.6, 0, oz + s * (P + 1.4)], 0.008, C.darkSteel, 3);
  }
  n.panel([ox, TOP - 1, oz - P + 0.1], [ox, TOP - 1, oz + P - 0.1], [ox, TOP, oz + P - 0.1], [ox, TOP, oz - P + 0.1], lin('#22272b'), 0.1);
  for (const y of [TOP - 0.03, TOP - 0.98]) {
    m.box(ox, y, oz, 0.006, 0.03, P - 0.1, C.white);
  }
  // balls bounce off the net; the player ducks under it
  ctx.col.box(ox, TOP - 0.5, oz, 0.03, 0.5, P - 0.1, 0, { groups: BALLS_ONLY_GROUPS, dead: true, restitution: 0.05 });
  // referee's stand: a white ladder with a platform
  const rz = oz - P - 0.7;
  for (const dx of [-0.3, 0.3]) for (const dz of [-0.25, 0.25]) m.tube([ox + dx * 1.3, 0, rz + dz * 1.6], [ox + dx, 1.5, rz + dz], 0.022, C.white, 4);
  m.box(ox, 1.52, rz, 0.34, 0.025, 0.3, C.white);
  for (const y of [0.4, 0.8, 1.2]) m.tube([ox - 0.36, y, rz - 0.36 + y * 0.06], [ox + 0.36, y, rz - 0.36 + y * 0.06], 0.016, C.white, 4);
  ctx.col.box(ox, 0.78, rz, 0.4, 0.78, 0.4);
  ctx.place('volleyball', ox - 4.5, 0.12, oz + 1.2);
}

export function buildVolleyball(ctx: Ctx, L: Layout): Frame {
  const [a, b] = L.volley;
  const f = span(a, b, 0.5, 0.5);
  f.y = topOver(ctx.game, f) + 0.03;
  ctx.useFrame(f);
  pad(ctx, f, C.earth, 'earth', C.earthDark);
  const la = localOf(f, a);
  const lb = localOf(f, b);
  volleyCourt(ctx, la.a, la.b);
  volleyCourt(ctx, lb.a, lb.b);
  ctx.light(la.a, 8, la.b, '#fff1d6', 64, 30);
  ctx.light(lb.a, 8, lb.b, '#fff1d6', 64, 30);
  for (const x of [-f.hl + 0.8, f.hl - 0.8]) {
    mast(ctx, x, -f.hw + 0.8, 0, 10, 2, -Math.sign(x), 1, C.galv);
    mast(ctx, x, f.hw - 0.8, 0, 10, 2, -Math.sign(x), -1, C.galv);
    mast(ctx, x, (la.b + lb.b) / 2, 0, 10, 2, -Math.sign(x), 0, C.galv);
  }
  bench(ctx, -f.hl + 2.4, la.b - 2, 0, Math.PI / 2, 1.8);
  bench(ctx, -f.hl + 2.4, lb.b + 2, 0, Math.PI / 2, 1.8);
  kitBag(ctx, -f.hl + 2.2, (la.b + lb.b) / 2, 0, 0.5, C.bagBlue);
  ctx.place('bottle', -f.hl + 2.4, 0.55, la.b - 2);
  return f;
}

// ------------------------------------------------------------------------------------------ kabaddi and track

/** Research places these by satellite inference only, so they stay plain: a blue mat and a red strip. */
export function buildKabaddi(ctx: Ctx, L: Layout): void {
  const f: Frame = { ...L.kabaddi };
  const w = [
    [f.hl, f.hw],
    [-f.hl, f.hw],
    [f.hl, -f.hw],
    [-f.hl, -f.hw],
  ].every(([a, b]) => ctx.clear(f.cx + f.ux * a + f.vx * b, f.cz + f.uz * a + f.vz * b, 0.5));
  if (!w) return;
  f.y = topOver(ctx.game, f) + 0.03;
  ctx.useFrame(f);
  pad(ctx, f, C.kabaddi, 'court');
  const g = ctx.d.line;
  const c = C.line;
  // 13 x 10 m court: mid line, baulk lines, bonus lines, lobbies
  const Lx = 6.5;
  const W = 5;
  for (const z of [-W, W, -W + 1, W - 1]) g.line(-Lx, z, Lx, z, LINE, Y_LINE, c);
  for (const x of [-Lx, Lx, 0, -3.75, 3.75, -4.75, 4.75]) g.line(x, -W, x, W, LINE, Y_LINE, c);
  ctx.light(0, 7, 0, '#fff1d6', 40, 26);
}

export function buildTrack(ctx: Ctx, L: Layout): void {
  const f = L.track;
  ctx.frame(f.cx, 0, f.cz, f.ux, f.uz);
  ctx.drape(true);
  ctx.d.surface.rect(-f.hl, -f.hw, f.hl, f.hw, 0.035, C.track, 1);
  const g = ctx.d.line;
  const lanes = 5;
  const lw = 1.22;
  const z0 = (-lanes * lw) / 2;
  for (let i = 0; i <= lanes; i++) g.line(-f.hl + 1, z0 + i * lw, f.hl - 1, z0 + i * lw, LINE, 0.055, C.line, 1);
  for (const x of [-50, 50]) g.line(x, z0, x, z0 + lanes * lw, 0.08, 0.055, C.line, 1);
  ctx.drape(false);
  ctx.pads.push({ frame: { ...f, y: NaN }, kind: 'clay' });
}
