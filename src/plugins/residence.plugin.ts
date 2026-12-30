// Hostels are not co-ed (core/gender.ts says whose is whose). The player lives in AH-2, so the girls'
// hostels (CH-3, CH-4, CH-5, CH-7) are closed to him. Nothing is locked: the gateways stand open, as they
// do on campus, and a lady guard is posted at each one.
//
//   - walk up to a gateway and she steps in front of you and says so. A metre in front of her the way is
//     closed by a collider nobody can see (boundary group: it stops the player and loose balls, not the
//     camera and not the residents), with returns to the wall so there is no slipping in along it;
//   - CH-7 has a side yard that is open to the outside for 18 m. Nobody can stand guard over that, so it has
//     a tall clipped hedge across it (a guess: the inside of CH-7's plan is not known);
//   - a second layer, as at the campus boundary: a player who is somehow found inside is put back outside.
//
// Who is inside a hostel (only its residents) is the crowd's job (npc/crowd.ts); friends who may not follow
// the player into a boys' hostel wait at its gate (friends/walk.ts).
//
// Tests that need to walk a girls' hostel add ?skip=residence.
import * as THREE from 'three';
import type { Game, System } from '../core/game';
import { hostelSex } from '../core/gender';
import { BOUNDARY_GROUPS } from '../physics/physics';
import type { NpcHandle, NpcService } from './npc/types';

export const order = 95;

interface Way {
  /** centre of the opening on the outer wall line, in the model's own plan (x east, y north, as in the Blender script) */
  x: number;
  y: number;
  /** unit vector pointing out of the building */
  out: [number, number];
  /** clear width of the opening */
  w: number;
  /** floor height at the opening above the model's base */
  z: number;
  /** how far in front of the wall the guard stands (default 0.8; less where the landing is shallow) */
  post?: number;
  /** the side of the opening she keeps to while nobody is at the gate: 1 = right as seen from outside */
  rest?: 1 | -1;
  /** a long run across an open yard: a hedge, nobody posted */
  yard?: boolean;
}

interface Plan {
  ways: Way[];
  /** the building and its courtyards in plan: [x0, y0, x1, y1]. Nobody but a resident is ever inside these. */
  inside: [number, number, number, number][];
}

// Read off the Blender scripts. A model that moves a gateway must move it here too; tests/residence_check.mjs
// compares this table with blender/footprints/<model>.site.json and tries every way in.
const PLANS: Record<string, Plan> = {
  // blender/ch_a.py: rL / rR are the two rings; gateways (GX, 2.6) through the south wing of the west ring and
  // (NX, 2.6) through the north wing of the east ring. Landings: 3.2 m and 2.2 m deep.
  ch_a: {
    ways: [
      { x: -8, y: -23, out: [0, -1], w: 2.6, z: 0.36, rest: 1 },
      { x: 15, y: 23, out: [0, 1], w: 2.6, z: 0.36, post: 0.45 },
    ],
    inside: [
      [-34, -23, 1, 14],
      [1, -14, 34, 23],
    ],
  },
  // blender/ch_b.py: gateways (GX, 2.6) through the south wing and (0, 2.6) through the east wing.
  // Landings: 3.0 m and 2.0 m deep.
  ch_b: {
    ways: [
      { x: -4.5, y: -13.2, out: [0, -1], w: 2.6, z: 0.36, rest: -1 },
      { x: 24.8, y: 0, out: [1, 0], w: 2.6, z: 0.36, post: 0.4 },
    ],
    inside: [[-24.8, -13.2, 24.8, 13.2]],
  },
  // blender/ch_7.py: gateways W (yw, 2.5) at the top of the covered stair and S (xs, 2.4) through the ring
  // (landing 2.4 m deep); the yard between the two bars east of the ring is open to the east
  ch_7: {
    ways: [
      { x: -22, y: -5.5, out: [-1, 0], w: 2.5, z: 0.46, rest: 1 },
      { x: -5.38, y: -23, out: [0, -1], w: 2.4, z: 0.46, post: 0.5 },
      { x: 31.6, y: -5.5, out: [1, 0], w: 18, z: 0.2, yard: true },
    ],
    inside: [
      [-22, -23, 8, 12],
      [8, -23, 31.6, 12],
    ],
  },
};

/** what she answers when talked to */
const GUARD_LINES = [
  'Yeh girls hostel hai, beta. Andar entry nahi hai.',
  'Kisi se milna hai toh phone karo, woh bahar aa jayegi.',
  'Register mein naam likhwa ke bhi andar nahi jaoge. Rule hai.',
  'Common room tak bhi nahi. Lawns pe mil lo.',
];
/** what she says first, as he walks up */
const HAILS = ['Haan beta, kisse milna hai? Andar entry nahi hai.', 'Ruko beta. Yeh girls hostel hai.', 'Beta, yahin tak. Aage girls hostel hai.'];
/** and when he pushes on regardless */
const SHOUTS = ['Arre arre, kahan? Yeh girls hostel hai!', 'Beta, andar nahi. Girls hostel hai.', 'Bola na, entry nahi hai.'];
const TOAST = 'Girls hostel hai. Andar entry nahi hai.';

/** the player is stopped this far in front of the guard's line (his own radius comes on top) */
const STANDOFF = 0.6;
const HEDGE_H = 1.8;
const GUARD_ON = 62;
const GUARD_OFF = 78;

/** One way in, closed. The test reads these. */
interface Closure {
  /** the line the player is stopped at */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** unit vector pointing into the hostel, world x/z */
  ix: number;
  iz: number;
  y: number;
  /** centre of the opening on the wall line, and the unit vector along the wall (right as seen from outside) */
  cx: number;
  cz: number;
  tx: number;
  tz: number;
  /** half the clear width of the opening */
  half: number;
  /** how far in front of the wall line the player is stopped (0 for the hedge) */
  front: number;
  /** how far in front of the wall line the guard stands, and where along it she rests */
  post: number;
  rest: number;
  yard: boolean;
  guard: NpcHandle | null;
  /** she is on her way to a new spot */
  moving: boolean;
  /** game time she last spoke without being pushed */
  spoke: number;
}

interface Hostel {
  place: string;
  name: string;
  x: number;
  z: number;
  y: number;
  /** world -> model plan */
  inverse: THREE.Matrix4;
  plan: Plan;
  closures: Closure[];
  mesh: THREE.Object3D | null;
}

class Residence implements System {
  readonly hostels: Hostel[] = [];
  /** times the second layer had to put the player back (tests expect 0) */
  breaches = 0;
  /** times the player pushed on at a gate */
  bumps = 0;
  /** times a guard spoke first */
  hails = 0;
  private leaf = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0 });
  private safe = new THREE.Vector3();
  private hasSafe = false;
  private cooldown = 0;
  private slow = 0;
  private shout = 0;
  private v = new THREE.Vector3();

  constructor(private game: Game) {
    for (const spec of game.heroes.specs) {
      const plan = PLANS[spec.id];
      if (!plan) continue;
      const girls = [spec, ...(spec.copies ?? [])].filter((p) => hostelSex(p.vars?.place ?? (p === spec ? undefined : spec.vars?.place)) === 'f');
      if (!girls.length) continue;
      void game.heroes.whenLoaded(spec.id).then((hero) => {
        if (!hero) return;
        for (const p of girls) this.close(p.id, String(p.vars?.place), String(p.vars?.name ?? ''), plan);
      });
    }
  }

  /** lady guards on duty right now */
  get guards(): number {
    let n = 0;
    for (const h of this.hostels) for (const c of h.closures) if (c.guard?.alive) n++;
    return n;
  }

  /** model plan (x east, y north, z up) -> world */
  private world(m: THREE.Matrix4, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(x, z, -y).applyMatrix4(m);
  }

  private close(placement: string, place: string, name: string, plan: Plan): void {
    const g = this.game;
    const m = g.heroes.frameOf(placement);
    if (!m || this.hostels.some((h) => h.place === place)) return;
    const centre = new THREE.Vector3().setFromMatrixPosition(m);
    const h: Hostel = { place, name, x: centre.x, z: centre.z, y: centre.y, inverse: m.clone().invert(), plan, closures: [], mesh: null };
    const group = new THREE.Group();
    group.name = `residence:${place}`;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const e = new THREE.Vector3();
    for (const w of plan.ways) {
      const [ox, oy] = w.out;
      // along the wall, to the right as seen from outside
      const tx = -oy;
      const ty = ox;
      const half = w.w / 2;
      const post = w.yard ? 0 : (w.post ?? 0.8);
      const front = w.yard ? 0 : post + STANDOFF;
      // the collider reaches past the opening on both sides
      const reach = half + (w.yard ? 0.5 : 0.45);
      this.world(m, w.x, w.y, w.z, c);
      this.world(m, w.x - tx * reach + ox * front, w.y - ty * reach + oy * front, w.z, a);
      this.world(m, w.x + tx * reach + ox * front, w.y + ty * reach + oy * front, w.z, b);
      const y0 = c.y - 1.2;
      const y1 = c.y + 4.6;
      g.physics.addWall(a.x, a.z, b.x, b.z, y0, y1, 0.3, BOUNDARY_GROUPS);
      if (!w.yard) {
        // and comes back to the wall at both ends
        for (const end of [a, b]) {
          const s = end === a ? -reach : reach;
          this.world(m, w.x + tx * s - ox * 0.3, w.y + ty * s - oy * 0.3, w.z, e);
          g.physics.addWall(e.x, e.z, end.x, end.z, y0, y1, 0.3, BOUNDARY_GROUPS);
        }
      }
      // unit vectors in the world
      this.world(m, w.x + tx, w.y + ty, w.z, e);
      const twx = e.x - c.x;
      const twz = e.z - c.z;
      const tl = Math.hypot(twx, twz) || 1;
      this.world(m, w.x + ox, w.y + oy, w.z, e);
      const owx = e.x - c.x;
      const owz = e.z - c.z;
      const ol = Math.hypot(owx, owz) || 1;
      h.closures.push({
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        ix: -owx / ol,
        iz: -owz / ol,
        y: c.y,
        cx: c.x,
        cz: c.z,
        tx: twx / tl,
        tz: twz / tl,
        half,
        front,
        post,
        rest: (w.rest ?? 1) * Math.max(0, half - 0.4),
        yard: !!w.yard,
        guard: null,
        moving: false,
        spoke: -1e9,
      });

      if (w.yard) {
        // the hedge, built in a frame at the middle of the run: +x along it, +z out of the yard
        const ez = new THREE.Vector3(owx / ol, 0, owz / ol);
        const ey = new THREE.Vector3(0, 1, 0);
        const ex = new THREE.Vector3().crossVectors(ey, ez);
        const frame = new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(c.x, c.y - 0.04, c.z);
        const mesh = new THREE.Mesh(hedge(w.w + 0.6, HEDGE_H, 0.95, this.hostels.length + 3), this.leaf);
        mesh.name = `residence:hedge:${place}`;
        mesh.applyMatrix4(frame);
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
    if (group.children.length) {
      g.scene.add(group);
      h.mesh = group;
    }
    this.hostels.push(h);
  }

  /** True when a point is inside the walls of a girls' hostel (a courtyard, a corridor, a gateway). */
  inside(x: number, y: number, z: number, margin = 0.45): Hostel | null {
    for (const h of this.hostels) {
      if (Math.hypot(x - h.x, z - h.z) > 75 || y < h.y - 3 || y > h.y + 14) continue;
      const p = this.v.set(x, y, z).applyMatrix4(h.inverse);
      // model plan: x = p.x, y(north) = -p.z
      for (const r of h.plan.inside) {
        if (p.x > r[0] + margin && p.x < r[2] - margin && -p.z > r[1] + margin && -p.z < r[3] - margin) return h;
      }
    }
    return null;
  }

  /** The player pushed on, or was found inside: say why not. */
  private tell(c: Closure | null): void {
    this.bumps++;
    this.cooldown = 5;
    this.game.events.emit('toast', { text: TOAST, kind: 'warn', ms: 2800 });
    if (c?.guard?.alive) c.guard.say(SHOUTS[this.shout++ % SHOUTS.length], 3200);
  }

  /** The nearest posted guard to a point, if one is on duty. */
  private nearestGuard(h: Hostel, x: number, z: number): Closure | null {
    let best: Closure | null = null;
    let bd = 30;
    for (const c of h.closures) {
      if (!c.guard?.alive) continue;
      const d = Math.hypot(x - c.cx, z - c.cz);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  update(dt: number): void {
    const g = this.game;
    const player = g.player;
    const p = player.body.position;
    this.cooldown -= dt;

    // ---- second layer: never inside
    const breach = this.inside(p.x, p.y, p.z);
    if (breach) {
      this.breaches++;
      if (this.hasSafe) player.respawnAt(this.safe.x, this.safe.y + 0.05, this.safe.z);
      else {
        const door = g.places.get(breach.place)?.door;
        const x = door ? door.x : breach.x;
        const z = door ? door.z : breach.z - 60;
        player.respawnAt(x, (g.physics.groundBelow(x, breach.y + 6, z, 30) ?? g.campus.heightAt(x, z)) + 0.05, z);
      }
      if (this.cooldown <= 0) this.tell(this.nearestGuard(breach, p.x, p.z));
      return;
    }
    if (player.body.grounded && !this.inside(p.x, p.y, p.z, -2.5)) {
      this.safe.copy(p);
      this.hasSafe = true;
    }

    // ---- who comes and goes: guards with the player, the hedge only from near by
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.5;
      const npc = g.service<NpcService>('npc');
      for (const h of this.hostels) {
        if (h.mesh) h.mesh.visible = Math.hypot(p.x - h.x, p.z - h.z) < 240;
        if (!npc) continue;
        for (const c of h.closures) {
          if (c.yard) continue;
          const d = Math.hypot(p.x - c.cx, p.z - c.cz);
          if (c.guard && (!c.guard.alive || d > GUARD_OFF)) {
            if (c.guard.alive) npc.remove(c.guard);
            c.guard = null;
          } else if (!c.guard && d < GUARD_ON) {
            const x = c.cx + c.tx * c.rest - c.ix * c.post;
            const z = c.cz + c.tz * c.rest - c.iz * c.post;
            c.guard = npc.spawn({ x, y: c.y, z, heading: Math.atan2(-c.ix, -c.iz), role: 'guard', sex: 'f', name: 'Guard didi', lines: GUARD_LINES, place: h.place, range: GUARD_OFF + 10, free: true });
            c.moving = false;
          }
        }
      }
    }

    // ---- at a gate: she steps in front of him, speaks first, and answers a push
    const hx = Math.sin(player.heading);
    const hz = Math.cos(player.heading);
    const moving = player.wantsToMove;
    for (const h of this.hostels) {
      if (Math.hypot(p.x - h.x, p.z - h.z) > 90) continue;
      for (const c of h.closures) {
        const level = Math.abs(p.y - c.y) < 2.5;
        const rx = p.x - c.cx;
        const rz = p.z - c.cz;
        // along the wall, and out from it
        const s = rx * c.tx + rz * c.tz;
        const d = -(rx * c.ix + rz * c.iz);
        if (c.yard) {
          if (level && moving && this.cooldown <= 0 && Math.abs(s) < c.half + 0.6 && d > -0.3 && d < 0.95 && hx * c.ix + hz * c.iz > 0.25) this.tell(null);
          continue;
        }
        const guard = c.guard?.alive ? c.guard : null;
        const near = level && d > -0.6 && d < 7 && Math.abs(s) < c.half + 4;
        if (guard) {
          const gs = near ? THREE.MathUtils.clamp(s, -(c.half - 0.3), c.half - 0.3) : c.rest;
          const gx = c.cx + c.tx * gs - c.ix * c.post;
          const gz = c.cz + c.tz * gs - c.iz * c.post;
          const off = Math.hypot(guard.position.x - gx, guard.position.z - gz);
          // a dead band, so she does not shuffle with every step he takes
          if (off > (near ? 0.4 : 0.6)) c.moving = true;
          else if (off < 0.12) c.moving = false;
          if (c.moving) guard.steer(gx, gz, near ? 2.6 : 1.1);
          else if (near) guard.face(p.x, p.z);
          else guard.face(guard.position.x - c.ix * 8, guard.position.z - c.iz * 8);
        }
        if (!level || !moving) continue;
        // heading for the opening?
        const tl = Math.hypot(rx, rz) || 1;
        const towards = -(hx * rx + hz * rz) / tl;
        if (guard && towards > 0.5 && d < 4.4 && d > c.front && Math.abs(s) < c.half + 1.6 && g.elapsed - c.spoke > 14 && this.cooldown <= 0) {
          c.spoke = g.elapsed;
          this.hails++;
          guard.say(HAILS[this.hails % HAILS.length], 3200);
        }
        if (this.cooldown <= 0 && towards > 0.25 && d > -0.5 && d < c.front + 0.95 && Math.abs(s) < c.half + 1.45) {
          c.spoke = g.elapsed;
          this.tell(c);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------------------- geometry

/** A clipped hedge `span` long: +x along it, y up, rounded shoulders, mottled like the lawn hedges. */
function hedge(span: number, height: number, width: number, seed: number): THREE.BufferGeometry {
  // cross-section, from the foot on one side over the top to the foot on the other: [z, y]
  const prof: [number, number][] = [
    [-0.46, 0],
    [-0.5, 0.3],
    [-0.5, 0.74],
    [-0.42, 0.93],
    [-0.2, 1],
    [0.2, 1],
    [0.42, 0.93],
    [0.5, 0.74],
    [0.5, 0.3],
    [0.46, 0],
  ];
  const n = Math.max(2, Math.round(span / 0.42));
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let k = seed * 9301 + 49297;
  const rnd = (): number => {
    k = (k * 1103515245 + 12345) & 0x7fffffff;
    return k / 0x7fffffff;
  };
  const dark = new THREE.Color('#3f6a2c');
  const light = new THREE.Color('#5d8a3a');
  const tmp = new THREE.Color();
  const m = prof.length;
  for (let i = 0; i <= n; i++) {
    const x = -span / 2 + (span * i) / n;
    for (let j = 0; j < m; j++) {
      const [z, y] = prof[j];
      const lump = y > 0.05 ? (rnd() - 0.5) * 0.07 : 0;
      pos.push(x + (rnd() - 0.5) * 0.05, y * height + (y > 0.9 ? lump : 0), z * width + (y > 0.05 ? lump : 0));
      // darker towards the foot, lighter where the sun reaches, and never even
      tmp.copy(dark).lerp(light, Math.min(1, y * 0.75 + rnd() * 0.45));
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j;
      const b = a + m;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  // the two ends
  for (const i of [0, n]) {
    const c = pos.length / 3;
    pos.push(-span / 2 + (span * i) / n, height * 0.5, 0);
    col.push(dark.r, dark.g, dark.b);
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j;
      if (i === 0) idx.push(c, a + 1, a);
      else idx.push(c, a, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export default function install(game: Game): void {
  const residence = new Residence(game);
  game.services.set('residence', residence);
  game.add(residence);
}
