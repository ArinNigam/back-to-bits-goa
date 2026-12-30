// The simpler triangle lists of one part of a landmark (called by levels.worker.ts, away from the game's thread).
//
// Buildings are thousands of separate solids set a few centimetres in front of each other: a pane in front of its
// frame, a sign on a wall, a rail before a window. A simplifier that moves each of them "by at most 12 cm" pushes
// the pane into the wall. So here every solid is looked at on its own:
//   - thinner than half the level's error both ways (a rod, a small box): gone as a whole
//   - thin one way (a pane, a slab): its narrow sides go, its faces stay exactly where they are
//   - rounded or detailed (more than SIMPLE triangles): simplified, by a third of its own thickness at most, and
//     by next to nothing when it is big, because the big ones are what others are set in front of

/** the part of meshoptimizer's simplifier used here */
export interface Simplifier {
  getScale(pos: Float32Array, stride: number): number;
  simplifyWithAttributes(
    index: Uint32Array, pos: Float32Array, stride: number, attr: Float32Array, attrStride: number, weights: number[],
    lock: Uint8Array | null, target: number, error: number, flags?: ('ErrorAbsolute' | 'Permissive')[],
  ): [Uint32Array, number];
}

/** a box has 12 triangles, a six sided post 20 to 24 */
const SIMPLE = 24;
/** allowed movements, metres: solids that may move about equally far are simplified together */
const STEPS = [0.004, 0.012, 0.03, 0.08, 0.2, 0.5];
/** a solid longer than this is a wall, a floor, a roof: it may move by the second step at most */
const BIG = 3;

export function simplerLists(S: Simplifier, P: Float32Array, N: Float32Array, list: Uint32Array, errors: number[]): Uint32Array[] {
  const nv = P.length / 3;
  const nt = list.length / 3;
  if (!nt) return errors.map(() => new Uint32Array(0));

  // ---- which triangles hang together: corners at the same place count as one
  const up = new Uint32Array(nv);
  {
    const at = new Map<string, number>();
    for (let i = 0; i < nv; i++) {
      const k = `${Math.round(P[i * 3] * 2000)},${Math.round(P[i * 3 + 1] * 2000)},${Math.round(P[i * 3 + 2] * 2000)}`;
      const o = at.get(k);
      if (o === undefined) at.set(k, i);
      up[i] = o ?? i;
    }
  }
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let t = 0; t < list.length; t += 3) {
    const a = root(list[t]);
    up[root(list[t + 1])] = a;
    up[root(list[t + 2])] = a;
  }
  const group = new Map<number, number[]>();
  for (let t = 0; t < nt; t++) {
    const r = root(list[t * 3]);
    const g = group.get(r);
    if (g) g.push(t);
    else group.set(r, [t]);
  }

  // ---- each solid: its size along the directions of its largest triangle, and which of its triangles are narrow sides
  const solids: { tris: number[]; faces: number[]; wide: number; thin: number; step: number }[] = [];
  const e1 = [0, 0, 0];
  const e2 = [0, 0, 0];
  const cross = (t: number, out: number[]): number => {
    const a = list[t * 3] * 3;
    const b = list[t * 3 + 1] * 3;
    const c = list[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) {
      e1[k] = P[b + k] - P[a + k];
      e2[k] = P[c + k] - P[a + k];
    }
    out[0] = e1[1] * e2[2] - e1[2] * e2[1];
    out[1] = e1[2] * e2[0] - e1[0] * e2[2];
    out[2] = e1[0] * e2[1] - e1[1] * e2[0];
    return Math.hypot(out[0], out[1], out[2]);
  };
  const n = [0, 0, 0];
  for (const tris of group.values()) {
    let best = 0;
    const w = [0, 1, 0];
    const u = [1, 0, 0];
    for (const t of tris) {
      const area = cross(t, n);
      if (area <= best) continue;
      best = area;
      for (let k = 0; k < 3; k++) w[k] = n[k] / area;
      // the second longest edge of that triangle: the longest one is the diagonal of a square face
      const e3 = [e2[0] - e1[0], e2[1] - e1[1], e2[2] - e1[2]];
      const l = [e1, e2, e3].map((e) => Math.hypot(e[0], e[1], e[2]));
      const m = [0, 1, 2].sort((i, j) => l[j] - l[i])[1];
      const e = [e1, e2, e3][m];
      for (let k = 0; k < 3; k++) u[k] = e[k] / l[m];
    }
    const axes = [w, u, [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]]];
    const size = axes.map((x) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (const t of tris) {
        for (let k = 0; k < 3; k++) {
          const i = list[t * 3 + k] * 3;
          const d = P[i] * x[0] + P[i + 1] * x[1] + P[i + 2] * x[2];
          if (d < lo) lo = d;
          if (d > hi) hi = d;
        }
      }
      return hi - lo;
    });
    const [a, b, c] = [0, 1, 2].sort((i, j) => size[j] - size[i]);
    const across = axes[c];
    const faces = tris.filter((t) => {
      const l = cross(t, n);
      return l > 0 && Math.abs(n[0] * across[0] + n[1] * across[1] + n[2] * across[2]) > 0.7 * l;
    });
    const most = Math.min(size[c] * 0.35, size[a] > BIG ? STEPS[1] : Infinity);
    let step = -1;
    if (tris.length > SIMPLE) {
      step = 0;
      while (step < STEPS.length - 1 && STEPS[step + 1] <= most) step++;
    }
    solids.push({ tris, faces: faces.length ? faces : tris, wide: size[b], thin: size[c], step });
  }

  // ---- the levels
  const scale = S.getScale(P, 3) || 1;
  const done = new Map<string, Uint32Array>();
  return errors.map((err) => {
    const seen = err * 0.5;
    let cap = 0;
    while (cap < STEPS.length - 1 && STEPS[cap + 1] <= seen) cap++;
    const keep: number[] = [];
    const soft: number[][] = STEPS.map(() => []);
    const names: string[] = STEPS.map(() => '');
    solids.forEach((s, k) => {
      if (s.wide < seen) return;
      const flat = s.thin < seen;
      const tris = flat ? s.faces : s.tris;
      if (s.step < 0) {
        for (const t of tris) keep.push(list[t * 3], list[t * 3 + 1], list[t * 3 + 2]);
        return;
      }
      const q = Math.min(s.step, cap);
      for (const t of tris) soft[q].push(list[t * 3], list[t * 3 + 1], list[t * 3 + 2]);
      names[q] += `${k}${flat ? 'f' : ''},`;
    });
    const lists = soft.map((l, q) => {
      if (!l.length) return null;
      const key = `${q}:${names[q]}`;
      let r = done.get(key);
      if (!r) {
        r = S.simplifyWithAttributes(Uint32Array.from(l), P, 3, N, 3, Array(3).fill((0.5 * STEPS[q]) / scale), null, 0, STEPS[q], ['ErrorAbsolute', 'Permissive'])[0];
        done.set(key, r);
      }
      return r;
    });
    const out = new Uint32Array(keep.length + lists.reduce((a, l) => a + (l?.length ?? 0), 0));
    out.set(keep);
    let at = keep.length;
    for (const l of lists) {
      if (!l) continue;
      out.set(l, at);
      at += l.length;
    }
    return out;
  });
}
