// The cricket ground (square, rope, sight screens, pavilion, scoreboard, roller, masts) and the
// practice nets on its west edge.
import { BALLS_ONLY_GROUPS, C, MESH_GROUPS, bench, fence, glowGrid, kitBag, lampPost, mast, pad, topOver, type Ctx } from './common';
import { lin, shade, type Frame, type V3 } from './geo';
import type { Layout } from './layout';

const LINE = 0.05;
const PITCH_L = 20.12;

/** Three stumps and two bails, fixed (the knockable set in the nets is a physics prop). */
function stumps(ctx: Ctx, x: number, z: number, y: number): void {
  const g = ctx.d.detail;
  for (const dz of [-0.1143, 0, 0.1143]) g.post(x, z + dz, y, y + 0.711, 0.019, C.stump, 6);
  g.box(x, y + 0.72, z - 0.057, 0.012, 0.008, 0.055, C.stump);
  g.box(x, y + 0.72, z + 0.057, 0.012, 0.008, 0.055, C.stump);
}

/** Creases of one pitch whose stumps stand at x = +-10.06 on the line z = pz. */
function creases(ctx: Ctx, pz: number, y: number, step: number, ends: number[] = [-1, 1]): void {
  const g = ctx.d.line;
  const c = C.line;
  for (const s of ends) {
    const bx = (s * PITCH_L) / 2;
    const px = bx - s * 1.22;
    g.line(bx, pz - 1.32, bx, pz + 1.32, LINE, y, c, step);
    g.line(px, pz - 1.83, px, pz + 1.83, LINE, y, c, step);
    g.line(px, pz - 1.32, bx + s * 1.22, pz - 1.32, LINE, y, c, step);
    g.line(px, pz + 1.32, bx + s * 1.22, pz + 1.32, LINE, y, c, step);
  }
}

function sightScreen(ctx: Ctx, x: number, z: number, y: number, rot: number): void {
  // white boards on a scaffold, facing along local x after `rot`
  const m = ctx.d.metal;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const P = (lx: number, ly: number, lz: number): V3 => [x + lx * c - lz * s, y + ly, z + lx * s + lz * c];
  const W = 4.6;
  m.box(x, y + 3.2, z, 0.04, 2.3, W, C.offWhite, rot);
  for (const lz of [-W, -W / 2, 0, W / 2, W]) {
    m.tube(P(0.08, 0, lz), P(0.08, 5.5, lz), 0.035, C.steel, 5);
    m.tube(P(1.5, 0, lz), P(0.08, 3.6, lz), 0.03, C.steel, 4);
  }
  for (const ly of [0.9, 5.5]) m.tube(P(0.08, ly, -W), P(0.08, ly, W), 0.03, C.steel, 4);
  ctx.col.box(x, y + 2.75, z, 0.08, 2.75, W, rot);
  ctx.col.box(x + c * 0.8, y + 0.5, z + s * 0.8, 0.75, 0.5, W, rot, { groups: MESH_GROUPS });
}

function scaffoldTower(ctx: Ctx, x: number, z: number, y: number, rot: number): void {
  const m = ctx.d.metal;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const P = (lx: number, ly: number, lz: number): V3 => [x + lx * c - lz * s, y + ly, z + lx * s + lz * c];
  const h = 6;
  const a = 0.9;
  for (const [lx, lz] of [
    [-a, -a],
    [a, -a],
    [a, a],
    [-a, a],
  ]) {
    m.tube(P(lx, 0, lz), P(lx, h, lz), 0.03, C.steel, 5);
  }
  for (const ly of [2, 4, 6]) {
    m.tube(P(-a, ly, -a), P(a, ly, -a), 0.025, C.steel, 4);
    m.tube(P(a, ly, -a), P(a, ly, a), 0.025, C.steel, 4);
    m.tube(P(a, ly, a), P(-a, ly, a), 0.025, C.steel, 4);
    m.tube(P(-a, ly, a), P(-a, ly, -a), 0.025, C.steel, 4);
    m.tube(P(-a, ly - 2, -a), P(a, ly, -a), 0.02, C.steel, 4);
    m.tube(P(a, ly - 2, a), P(-a, ly, a), 0.02, C.steel, 4);
  }
  m.box(x, y + h + 0.03, z, a, 0.03, a, C.wood, rot);
  for (const [lx, lz] of [
    [-a, -a],
    [a, -a],
    [a, a],
    [-a, a],
  ]) {
    const p = P(lx, 0, lz);
    ctx.col.cyl(p[0], p[2], y, y + h, 0.05);
  }
}

function pavilion(ctx: Ctx, y: number): void {
  // local frame: x along the structure (20 m), -z towards the ground
  const m = ctx.d.metal;
  const s = ctx.d.surface;
  const HL = 10;
  const D = 3;
  s.box(0, y + 0.08, 0, HL + 0.3, 0.08, D + 0.3, C.concrete);
  ctx.col.box(0, y + 0.08, 0, HL + 0.3, 0.08, D + 0.3);
  const fy = y + 0.16;
  for (let i = 0; i <= 5; i++) {
    const x = -HL + (i * 2 * HL) / 5;
    m.post(x, -D, fy, fy + 2.7, 0.06, C.white, 6);
    m.post(x, D, fy, fy + 2.2, 0.06, C.white, 6);
    m.tube([x, fy + 2.7, -D], [x, fy + 2.2, D], 0.04, C.white, 4);
    ctx.col.cyl(x, -D, fy, fy + 2.7, 0.08);
    ctx.col.cyl(x, D, fy, fy + 2.2, 0.08);
  }
  m.tube([-HL, fy + 2.7, -D], [HL, fy + 2.7, -D], 0.04, C.white, 4);
  m.tube([-HL, fy + 2.2, D], [HL, fy + 2.2, D], 0.04, C.white, 4);
  // dark sheet roof, sloping to the back, with an overhang
  const r0: V3 = [-HL - 0.4, fy + 2.82, -D - 0.7];
  const r1: V3 = [HL + 0.4, fy + 2.82, -D - 0.7];
  const r2: V3 = [HL + 0.4, fy + 2.22, D + 0.5];
  const r3: V3 = [-HL - 0.4, fy + 2.22, D + 0.5];
  m.quadFacing(r0, r1, r2, r3, C.roofDark, 0, 1, 0);
  m.quadFacing(r0, r1, r2, r3, shade(C.roofDark, 0.6), 0, -1, 0);
  // low white wall behind and at the ends, benches inside
  m.box(0, fy + 0.5, D, HL, 0.5, 0.05, C.white);
  ctx.col.box(0, fy + 0.6, D, HL, 0.6, 0.06);
  for (const e of [-1, 1]) {
    m.box(e * HL, fy + 0.5, 0.6, 0.05, 0.5, D - 0.6, C.white);
    ctx.col.box(e * HL, fy + 0.6, 0.6, 0.06, 0.6, D - 0.6);
  }
  for (const x of [-7, -3.5, 0, 3.5, 7]) bench(ctx, x, 1.6, fy, 0, 2.6, true, C.white);
  kitBag(ctx, -5.2, 0.4, fy, 0.3, C.bagBlue);
  kitBag(ctx, 1.4, 0.2, fy, -0.4, C.bagRed);
  kitBag(ctx, 6.1, 0.5, fy, 1.1, C.bagBlack);
  ctx.place('bottle', -3.5, fy + 0.55, 1.6);
  ctx.place('chair', -8.4, fy + 0.02, -1.2, 0.4);
  ctx.place('chair', 8.6, fy + 0.02, -1.4, -0.5);
}

function scoreboard(ctx: Ctx, x: number, z: number, y: number): void {
  // manual board: black face, white frame and number plates. Faces -z (the ground).
  const m = ctx.d.metal;
  for (const dx of [-1.7, 1.7]) {
    m.post(x + dx, z, y, y + 4.3, 0.06, C.steel, 6);
    ctx.col.cyl(x + dx, z, y, y + 4.3, 0.08);
  }
  m.box(x, y + 2.9, z, 2.2, 1.35, 0.05, C.black);
  const f = z - 0.056;
  m.box(x, y + 4.22, f, 2.2, 0.04, 0.004, C.white);
  m.box(x, y + 1.58, f, 2.2, 0.04, 0.004, C.white);
  m.box(x - 2.16, y + 2.9, f, 0.04, 1.35, 0.004, C.white);
  m.box(x + 2.16, y + 2.9, f, 0.04, 1.35, 0.004, C.white);
  // rows of hanging number plates: total, wickets, overs / last man
  const plate = lin('#e9e6d8');
  for (const [py, xs] of [
    [3.6, [-1.5, -1.05, -0.6, 0.6, 1.5]],
    [2.9, [-1.5, -1.05, 0.9, 1.35]],
    [2.2, [-1.5, -1.05, -0.6, 1.05, 1.5]],
  ] as [number, number[]][]) {
    for (const px of xs) m.box(x + px, y + py, f, 0.17, 0.24, 0.004, plate);
  }
  ctx.col.box(x, y + 2.9, z, 2.2, 1.35, 0.06);
}

function roller(ctx: Ctx, x: number, z: number, y: number, rot: number): void {
  const m = ctx.d.metal;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const P = (lx: number, ly: number, lz: number): V3 => [x + lx * c - lz * s, y + ly, z + lx * s + lz * c];
  m.tube(P(0, 0.45, -0.75), P(0, 0.45, 0.75), 0.45, C.concreteDark, 14, true);
  m.tube(P(0, 0.45, -0.85), P(0, 0.45, 0.85), 0.04, C.darkSteel, 5);
  for (const lz of [-0.85, 0.85]) m.tube(P(0, 0.45, lz), P(1.7, 0.75, lz * 0.5), 0.03, C.red, 4);
  m.tube(P(1.7, 0.75, -0.45), P(1.7, 0.75, 0.45), 0.03, C.red, 5);
  ctx.col.box(x, y + 0.45, z, 0.45, 0.45, 0.8, rot);
}

export function buildCricket(ctx: Ctx, L: Layout): void {
  const k = L.cricket;
  const game = ctx.game;
  const ROPE = k.r - 5;
  // frame: x along the pitch axis (towards the pavilion), z across; everything on the grass is draped
  ctx.frame(k.cx, 0, k.cz, k.ux, k.uz);

  // ---- mown stripes: alternate bands along the pitch axis, a faint darker green
  const stripe = ctx.stripes;
  stripe.frame(k.cx, 0, k.cz, k.ux, k.uz);
  stripe.drape = ctx.ground;
  const band = 6;
  const dark: V3 = [0.02, 0.07, 0.01];
  for (let z = -ROPE; z < ROPE; z += band * 2) {
    const zc = z + band / 2;
    const half = Math.sqrt(Math.max(0, ROPE * ROPE - zc * zc));
    if (half < 4) continue;
    stripe.alpha = 0.17;
    stripe.rect(-half, z, half, Math.min(ROPE, z + band), 0.03, dark, 1.5);
  }
  stripe.alpha = 1;
  stripe.drape = null;

  ctx.drape(true);
  // ---- the square: a worn table with two pitch strips
  const s = ctx.d.surface;
  s.rect(-13.5, -5.2, 13.5, 5.2, 0.03, C.claySquare, 1.5);
  const g = ctx.d.line;
  for (const pz of [-2.3, 2.3]) {
    g.rect(-PITCH_L / 2 - 1.3, pz - 1.525, PITCH_L / 2 + 1.3, pz + 1.525, 0.04, pz < 0 ? C.clay : shade(C.clay, 0.93), 1.5);
    creases(ctx, pz, 0.052, 1);
  }
  // ---- boundary rope
  const N = 120;
  // the practice nets stand on the oval's west edge: the rope stops at their bank
  const nf = L.nets;
  const inNets = (lx: number, lz: number, m: number): boolean => {
    const w = ctx.world(lx, 0, lz);
    const dx = w[0] - nf.cx;
    const dz = w[2] - nf.cz;
    return Math.abs(dx * nf.ux + dz * nf.uz) < nf.hl + m && Math.abs(dx * nf.vx + dz * nf.vz) < nf.hw + m;
  };
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    if (inNets(Math.cos((a0 + a1) / 2) * ROPE, Math.sin((a0 + a1) / 2) * ROPE, 4.6)) continue;
    g.line(Math.cos(a0) * ROPE, Math.sin(a0) * ROPE, Math.cos(a1) * ROPE, Math.sin(a1) * ROPE, 0.09, 0.05, C.white, 0);
  }
  ctx.drape(false);
  stumps(ctx, PITCH_L / 2, -2.3, ctx.gy(PITCH_L / 2, -2.3));
  stumps(ctx, -PITCH_L / 2, -2.3, ctx.gy(-PITCH_L / 2, -2.3));

  // ---- floodlit grass
  glowGrid(ctx, k.cx - k.r - 6, k.cz - k.r - 6, k.cx + k.r + 6, k.cz + k.r + 6, (x, z) => {
    const d = k.r + 2 - Math.hypot(x - k.cx, z - k.cz);
    return Math.max(0, Math.min(1, d / 8));
  });

  // ---- sight screens on the pitch axis, just outside the rope, each with a scaffold tower beside it
  // (the northern one is wheeled aside between matches so it does not stand in front of the pavilion)
  for (const e of [-1, 1]) {
    const x = e * (ROPE + 2.2) - (e > 0 ? 1.5 : 0);
    const z = e > 0 ? 17 : 0;
    const rot = e > 0 ? 0.24 : Math.PI;
    const w = ctx.world(x, 0, z);
    if (!ctx.clear(w[0], w[2], 2)) continue;
    sightScreen(ctx, x, z, Math.min(ctx.gy(x, z - 4), ctx.gy(x, z + 4), ctx.gy(x, z)) - 0.05, rot);
    const tz = z + (e > 0 ? 8.6 : 8.2);
    const t = ctx.world(x + e * 0.5, 0, tz);
    if (ctx.clear(t[0], t[2], 1.5)) scaffoldTower(ctx, x + e * 0.5, tz, ctx.gy(x + e * 0.5, tz) - 0.05, 0.2);
  }

  // ---- white panel fence where the ground has neighbours to keep a ball from: open towards the SAC, the nets and the pavilion
  const bearing = (deg: number): [number, number] => {
    // degrees clockwise from the pitch axis
    const a = (deg * Math.PI) / 180;
    return [Math.cos(a) * (k.r + 1.6), Math.sin(a) * (k.r + 1.6)];
  };
  const arcs: [number, number][] = [
    [14, 62],
    [72, 140],
    [-72, -16],
  ];
  for (const [d0, d1] of arcs) {
    const pts: [number, number][] = [];
    for (let d = d0; d <= d1 + 0.01; d += 4) pts.push(bearing(d));
    // drop the pieces that would stand on a road or outside the campus
    const ok = pts.every((p) => {
      const w = ctx.world(p[0], 0, p[1]);
      return ctx.clear(w[0], w[2], 0.3) && !inNets(p[0], p[1], 5);
    });
    if (!ok) continue;
    const y = Math.max(...pts.map((p) => ctx.gy(p[0], p[1])));
    fenceOnGround(ctx, pts, y);
  }

  // ---- pavilion at the north edge (position from the research), scoreboard and roller beside it
  const px = (k.pavilion[0] - k.cx) * k.ux + (k.pavilion[1] - k.cz) * k.uz;
  const pf: Frame = { cx: k.pavilion[0], cz: k.pavilion[1], ux: -k.uz, uz: k.ux, vx: -k.ux, vz: -k.uz, hl: 10.4, hw: 3.4, y: 0 };
  // its local +z must point away from the ground: frame x = tangent, so z = -axis ... flip to keep the open side inward
  const pavOk = [
    [pf.hl, pf.hw],
    [-pf.hl, pf.hw],
    [pf.hl, -pf.hw],
    [-pf.hl, -pf.hw],
  ].every(([a, b]) => ctx.clear(pf.cx + pf.ux * a + pf.vx * b, pf.cz + pf.uz * a + pf.vz * b, 0.5));
  if (pavOk && px > k.r) {
    pf.y = topOver(game, pf);
    // frame whose +z points outward (along the axis): x = -tangent keeps it right-handed
    ctx.frame(pf.cx, pf.y, pf.cz, k.uz, -k.ux);
    pavilion(ctx, 0);
    ctx.light(0, 2.4, 0, '#ffe2b0', 22, 16);
    const sb = ctx.world(15.5, 0, 1);
    if (ctx.clear(sb[0], sb[2], 2.4)) scoreboard(ctx, 15.5, 1, ctx.gy(15.5, 1) - 0.05);
    const ro = ctx.world(-13.2, 0, -0.5);
    if (ctx.clear(ro[0], ro[2], 1.5)) roller(ctx, -13.2, -0.5, ctx.gy(-13.2, -0.5) - 0.02, 0.5);
  }

  // ---- floodlight masts round the oval (seen in the official night photograph)
  ctx.frame(k.cx, 0, k.cz, k.ux, k.uz);
  for (const deg of [16, 50, 112, 150, -58]) {
    const a = (deg * Math.PI) / 180;
    const rr = k.r + 6.5;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    const w = ctx.world(x, 0, z);
    if (!ctx.clear(w[0], w[2], 2)) continue;
    mast(ctx, x, z, ctx.gy(x, z), 22, 8, -x, -z);
  }
  ctx.light(0, 9, 0, '#eef3ff', 46, 40);

  // a couple of benches on the SAC side of the rope
  for (const deg of [168, 180, 192]) {
    const a = (deg * Math.PI) / 180;
    const x = Math.cos(a) * (ROPE + 3.2);
    const z = Math.sin(a) * (ROPE + 3.2);
    const w = ctx.world(x, 0, z);
    if (ctx.clear(w[0], w[2], 1.2) && Math.abs(z) > 6) bench(ctx, x, z, ctx.gy(x, z), a + Math.PI / 2, 1.8);
  }
  ctx.place('cricketball', 6, ctx.gy(6, 5.8) + 0.05, 5.8);
}

/** Low white panel fence standing on uneven ground: posts follow the terrain, one collider per span. */
function fenceOnGround(ctx: Ctx, pts: [number, number][], y: number): void {
  fence(ctx, pts, y - 0.25, { h: 1.35, color: C.white, postColor: C.white, open: true, spacing: 2.6, postR: 0.035, cell: 0.2, bounce: 0.3 });
}

// ------------------------------------------------------------------------------------------ practice nets

export function buildNets(ctx: Ctx, L: Layout): void {
  const f: Frame = { ...L.nets };
  f.y = topOver(ctx.game, f) + 0.03;
  ctx.useFrame(f);
  pad(ctx, f, C.earth, 'earth', C.earthDark);
  const m = ctx.d.metal;
  const n = ctx.d.net;
  const g = ctx.d.line;
  // white-framed fence round the whole enclosure; gates at the south end and towards the ground
  const e = 0.2;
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
      h: 2.2,
      base: 0.35,
      color: C.white,
      postColor: C.white,
      baseColor: C.white,
      cell: 0.2,
      gates: [
        { edge: 3, at: 0.5, w: 2 },
        { edge: 2, at: 0.75, w: 2 },
        { edge: 0, at: 0.75, w: 2 },
      ],
    },
  );
  // four lanes under green netting at the north end: two turf, two cement with matting
  const lanes = 4;
  const laneW = Math.min(3.66, (f.hw * 2 - 2.4) / lanes);
  const cageL = 25;
  const x1 = f.hl - 1.6; // back net, behind the batsman
  const x0 = x1 - cageL;
  const z0 = (-lanes * laneW) / 2;
  const H = 3.3;
  const stumpX = x1 - 2.2;
  for (let i = 0; i <= lanes; i++) {
    const z = z0 + i * laneW;
    for (let x = x0; x <= x1 + 0.01; x += cageL / 4) {
      m.post(x, z, -0.3, H, 0.04, C.netGreen, 5);
      ctx.col.cyl(x, z, 0, H, 0.05);
    }
    m.tube([x0, H, z], [x1, H, z], 0.03, C.netGreen, 4);
    n.panel([x0, 0, z], [x1, 0, z], [x1, H, z], [x0, H, z], C.netGreen, 0.09);
    ctx.col.wall(x0, z, x1, z, 0, H, 0.06, { groups: MESH_GROUPS, dead: true, restitution: 0.04, friction: 1 });
  }
  for (let x = x0; x <= x1 + 0.01; x += cageL / 4) m.tube([x, H, z0], [x, H, z0 + lanes * laneW], 0.03, C.netGreen, 4);
  n.panel([x1, 0, z0], [x1, 0, z0 + lanes * laneW], [x1, H, z0 + lanes * laneW], [x1, H, z0], C.netGreen, 0.09);
  n.panel([x0, H, z0], [x1, H, z0], [x1, H, z0 + lanes * laneW], [x0, H, z0 + lanes * laneW], C.netGreen, 0.09);
  ctx.col.wall(x1, z0, x1, z0 + lanes * laneW, 0, H, 0.06, { groups: MESH_GROUPS, dead: true, restitution: 0.04, friction: 1 });
  ctx.col.box((x0 + x1) / 2, H + 0.03, 0, cageL / 2, 0.03, (lanes * laneW) / 2, 0, { groups: BALLS_ONLY_GROUPS, dead: true, restitution: 0.04 });
  for (let i = 0; i < lanes; i++) {
    const zc = z0 + (i + 0.5) * laneW;
    const turf = i < 2;
    const px0 = stumpX - PITCH_L - 1.2;
    const px1 = stumpX + 1.4;
    g.rect(px0, zc - 1.3, px1, zc + 1.3, 0.01, turf ? C.clay : C.concrete);
    if (!turf) g.rect(stumpX - PITCH_L + 2, zc - 1.05, stumpX - 0.8, zc + 1.05, 0.016, C.mat);
    // creases at both ends
    for (const bx of [stumpX, stumpX - PITCH_L]) {
      const dirS = bx === stumpX ? -1 : 1;
      g.line(bx, zc - 1.25, bx, zc + 1.25, LINE, 0.024, C.line);
      g.line(bx + dirS * 1.22, zc - 1.3, bx + dirS * 1.22, zc + 1.3, LINE, 0.024, C.line);
    }
    // a single stump for the bowler to aim past, and the batsman's wicket as a knockable prop
    ctx.d.detail.post(stumpX - PITCH_L, zc, 0, 0.711, 0.019, C.stump, 6);
    ctx.place('stumps', stumpX, 0.36, zc, 0);
    const w = ctx.world(stumpX, 0, zc);
    const b = ctx.dir(-1, 0);
    ctx.stumps.push({ x: w[0], y: w[1], z: w[2], bx: b[0], bz: b[1] });
    if (i % 2 === 0) ctx.place('cricketball', stumpX - PITCH_L - 1.5 - i * 0.2, 0.05, zc + 0.4);
  }
  // kit, a bench and the lamp by the gate
  bench(ctx, x0 - 3, z0 - 0.2 + lanes * laneW * 0.5, 0, Math.PI / 2, 2);
  kitBag(ctx, x0 - 2.2, 1.6, 0, 0.7, C.bagBlue);
  kitBag(ctx, x0 - 3.6, -2.1, 0, -0.3, C.bagBlack);
  kitBag(ctx, x0 - 2.5, -3.4, 0, 1.4, C.bagRed);
  ctx.place('bucket', x0 - 1.4, 0.16, -1.2);
  ctx.place('cone', x0 - 6, 0.02, 2.5);
  const lw = ctx.world(-f.hl - 1.5, 0, f.hw + 1.5);
  if (ctx.clear(lw[0], lw[2], 0.6)) lampPost(ctx, -f.hl - 1.5, f.hw + 1.5, ctx.gy(-f.hl - 1.5, f.hw + 1.5), 1, -1);
}
