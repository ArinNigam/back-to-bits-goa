// The football ground: regulation markings draped on the grass, goals with nets, corner flags,
// dugouts and the floodlight masts on its open side.
import { C, MESH_GROUPS, glowGrid, kitBag, lineCart, mast, type Ctx } from './common';
import { lin, type V3 } from './geo';
import type { Layout } from './layout';

const LW = 0.12;
const Y = 0.045;

function goal(ctx: Ctx, id: string, spot: V3): void {
  // local frame: +x points out of the pitch (into the goal), z runs along the goal line
  const m = ctx.d.metal;
  const n = ctx.d.net;
  const col = ctx.col;
  const HW = 3.66;
  const H = 2.44;
  const TOP = 0.8;
  const DEPTH = 2;
  const r = 0.06;
  const white = C.white;
  for (const s of [-1, 1]) {
    const z = s * (HW + r);
    m.post(0, z, -0.3, H + r, r, white, 8);
    col.cyl(0, z, -0.3, H + r, r);
    m.tube([0, H, z], [TOP, H, z], 0.025, white, 5);
    m.tube([TOP, H, z], [DEPTH, 0.03, z], 0.025, white, 5);
    m.tube([0, 0.03, z], [DEPTH, 0.03, z], 0.025, white, 5);
    // side net
    n.panel([0, 0, s * HW], [DEPTH, 0, s * HW], [TOP, H, s * HW], [0, H, s * HW], white, 0.12);
    col.wall(0.1, s * HW, DEPTH - 0.1, s * HW, 0, 1.3, 0.05, { groups: MESH_GROUPS, dead: true, restitution: 0.02, friction: 1 });
    col.wall(0.1, s * HW, 1.25, s * HW, 1.3, H, 0.05, { groups: MESH_GROUPS, dead: true, restitution: 0.02, friction: 1 });
  }
  m.tube([0, H, -HW - r], [0, H, HW + r], r, white, 8, true);
  col.seg([0, H, -HW - r], [0, H, HW + r], r);
  m.tube([TOP, H, -HW], [TOP, H, HW], 0.025, white, 5);
  m.tube([DEPTH, 0.03, -HW], [DEPTH, 0.03, HW], 0.025, white, 5);
  // roof and back of the net
  n.panel([0, H, -HW], [0, H, HW], [TOP, H, HW], [TOP, H, -HW], white, 0.12);
  n.panel([TOP, H, -HW], [TOP, H, HW], [DEPTH, 0, HW], [DEPTH, 0, -HW], white, 0.12);
  const soft = { groups: MESH_GROUPS, dead: true, restitution: 0.02, friction: 1 };
  col.box(0.65, H + 0.03, 0, 0.6, 0.03, HW, 0, soft);
  col.wall(DEPTH - 0.08, -HW, DEPTH - 0.08, HW, 0, 1.3, 0.06, soft);
  col.wall(1.3, -HW, 1.3, HW, 1.3, H, 0.06, soft);
  const w = ctx.world(0, 0, 0);
  const o = ctx.dir(1, 0);
  ctx.goals.push({ id, x: w[0], y: w[1], z: w[2], ox: o[0], oz: o[1], halfW: HW, height: H, depth: DEPTH, spot: { x: spot[0], y: spot[1], z: spot[2] } });
}

function dugout(ctx: Ctx, x: number, z: number, y: number): void {
  // open towards -z (the pitch)
  const m = ctx.d.metal;
  const blue = lin('#2f5f9e');
  m.box(x, y + 0.95, z + 0.6, 2.1, 0.95, 0.03, blue);
  m.box(x, y + 1.95, z + 0.05, 2.2, 0.03, 0.7, C.white);
  for (const s of [-1, 1]) {
    m.box(x + s * 2.1, y + 0.95, z + 0.1, 0.03, 0.95, 0.5, blue);
    m.post(x + s * 2.1, z - 0.55, y, y + 1.95, 0.03, C.white, 5);
  }
  m.box(x, y + 0.45, z + 0.3, 1.9, 0.03, 0.18, C.wood);
  for (const s of [-1.6, 0, 1.6]) m.box(x + s, y + 0.22, z + 0.3, 0.03, 0.22, 0.16, C.darkSteel);
  ctx.col.box(x, y + 0.95, z + 0.6, 2.1, 0.95, 0.04);
  ctx.col.box(x, y + 0.24, z + 0.3, 1.9, 0.24, 0.18);
  for (const s of [-1, 1]) ctx.col.box(x + s * 2.1, y + 0.95, z + 0.1, 0.04, 0.95, 0.5);
}

export function buildFootball(ctx: Ctx, L: Layout): void {
  const f = L.football;
  const g = ctx.d.line;
  const X = f.hl - 2;
  const W = f.hw - 2;
  const c = C.line;
  ctx.frame(f.cx, 0, f.cz, f.ux, f.uz);
  ctx.drape(true);
  const line = (x0: number, z0: number, x1: number, z1: number) => g.line(x0, z0, x1, z1, LW, Y, c, 1);
  line(-X, -W, X, -W);
  line(-X, W, X, W);
  line(-X, -W - LW / 2, -X, W + LW / 2);
  line(X, -W - LW / 2, X, W + LW / 2);
  line(0, -W, 0, W);
  g.arc(0, 0, 9.15, 0, Math.PI * 2, LW, Y, c, 72);
  g.disc(0, 0, 0.16, Y, c);
  for (const s of [-1, 1]) {
    const gx = s * X;
    // penalty area 16.5 m deep, goal area 5.5 m, spot at 11 m
    line(gx, -20.16, gx - s * 16.5, -20.16);
    line(gx, 20.16, gx - s * 16.5, 20.16);
    line(gx - s * 16.5, -20.16 - LW / 2, gx - s * 16.5, 20.16 + LW / 2);
    line(gx, -9.16, gx - s * 5.5, -9.16);
    line(gx, 9.16, gx - s * 5.5, 9.16);
    line(gx - s * 5.5, -9.16 - LW / 2, gx - s * 5.5, 9.16 + LW / 2);
    g.disc(gx - s * 11, 0, 0.16, Y, c);
    const phi = Math.acos(5.5 / 9.15);
    const mid = s > 0 ? Math.PI : 0;
    g.arc(gx - s * 11, 0, 9.15, mid - phi, mid + phi, LW, Y, c, 28);
    // corner arcs
    for (const t of [-1, 1]) {
      const from = s > 0 ? (t > 0 ? Math.PI : Math.PI / 2) : t > 0 ? (Math.PI * 3) / 2 : 0;
      g.arc(gx, t * W, 1, from, from + Math.PI / 2, LW, Y, c, 8);
    }
  }
  ctx.drape(false);

  // floodlit grass at night
  const inside = (x: number, z: number): number => {
    const dx = x - f.cx;
    const dz = z - f.cz;
    const a = Math.abs(dx * f.ux + dz * f.uz);
    const b = Math.abs(dx * f.vx + dz * f.vz);
    const d = Math.min(f.hl + 2 - a, f.hw + 2 - b);
    return Math.max(0, Math.min(1, d / 6));
  };
  const R = Math.hypot(f.hl, f.hw) + 4;
  glowGrid(ctx, f.cx - R, f.cz - R, f.cx + R, f.cz + R, inside);

  // goals
  const spotW = ctx.world(0, 0, 0);
  const spot: V3 = [spotW[0], ctx.game.campus.heightAt(spotW[0], spotW[2]), spotW[2]];
  for (const s of [-1, 1]) {
    const gx = f.cx + f.ux * s * X;
    const gz = f.cz + f.uz * s * X;
    let gy = -Infinity;
    for (const t of [-3.7, 0, 3.7]) for (const dpt of [0, 2]) gy = Math.max(gy, ctx.game.campus.heightAt(gx + f.vx * t + f.ux * s * dpt, gz + f.vz * t + f.uz * s * dpt));
    ctx.frame(gx, gy, gz, f.ux * s, f.uz * s);
    goal(ctx, s > 0 ? 'football_n' : 'football_s', spot);
  }

  // corner flags, dugouts, masts: on the terrain
  ctx.frame(f.cx, 0, f.cz, f.ux, f.uz);
  const m = ctx.d.metal;
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      const x = s * X;
      const z = t * W;
      const y = ctx.gy(x, z);
      m.post(x, z, y, y + 1.5, 0.016, C.yellow, 5);
      const fl: V3[] = [
        [x, y + 1.5, z],
        [x - s * 0.36, y + 1.38, z - t * 0.1],
        [x, y + 1.24, z],
      ];
      m.quad(fl[0], fl[1], fl[2], fl[2], C.red);
      m.quad(fl[0], fl[2], fl[1], fl[1], C.red);
      ctx.col.cyl(x, z, y, y + 1.5, 0.03);
    }
  }
  for (const x of [-9, 9]) {
    const z = W + 4.2;
    const y = Math.max(ctx.gy(x - 2, z), ctx.gy(x + 2, z), ctx.gy(x, z + 0.6));
    dugout(ctx, x, z, y);
    kitBag(ctx, x + 2.9, z - 0.2, ctx.gy(x + 2.9, z - 0.2), 0.3 + x, x > 0 ? C.bagRed : C.bagBlue);
  }
  lineCart(ctx, 2.5, W + 2.6, ctx.gy(2.5, W + 2.6), 0.4);
  for (const x of [-27, 27]) {
    const z = f.hw + 7;
    const w = ctx.world(x, 0, z);
    if (ctx.clear(w[0], w[2], 1.5)) mast(ctx, x, z, ctx.gy(x, z), 18, 6, -x * 0.25, -1);
  }
  ctx.light(-20, 9, 0, '#eef3ff', 46, 40);
  ctx.light(20, 9, 0, '#eef3ff', 46, 40);

  // loose things: the match ball on the centre spot, a spare, and a line of training cones
  ctx.place('football', 0.6, ctx.gy(0.6, 0.4) + 0.12, 0.4);
  ctx.place('football', -X + 13, ctx.gy(-X + 13, 3) + 0.12, 3);
  for (let i = 0; i < 5; i++) ctx.place('cone', 14, ctx.gy(14, -8 + i * 4) + 0.02, -8 + i * 4);
}
