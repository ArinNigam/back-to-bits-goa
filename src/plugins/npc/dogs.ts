// Campus dogs. Each is eleven instanced soft blocks (one draw call for all of them), animated by
// moving the blocks: no bones, no downloads. Three sleep in their usual spots (two on the D-Spine
// floor, one outside A-Mess), two wander between the food joints, and one sits near the central
// lawns. "Pyaar karo" makes any of them wag; the awake ones then follow the player for a while.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { NavGraph, Pt } from '../nav/graph';
import { BLOCKED } from '../nav/mask';
import { Blocks } from './blocks';
import type { Lines } from './lines';

const D_SLEEP = 0;
const D_SIT = 1;
const D_WALK = 2;
const D_FOLLOW = 3;
const D_IDLE = 4;

interface Coat {
  body: number;
  head: number;
  legs: number;
  ears: number;
  tail: number;
  snout: number;
}

const COATS: Coat[] = [
  // tan with a black back (D-Spine)
  { body: 0x2a2420, head: 0xb98a55, legs: 0xb98a55, ears: 0x2a2420, tail: 0x2a2420, snout: 0x3a2c22 },
  // black
  { body: 0x1b1a19, head: 0x1b1a19, legs: 0x222120, ears: 0x141312, tail: 0x1b1a19, snout: 0x2c2826 },
  // black and white (outside the mess)
  { body: 0x1c1b1a, head: 0xe6e1d6, legs: 0xe6e1d6, ears: 0x1c1b1a, tail: 0x1c1b1a, snout: 0xd9d2c5 },
  // brown
  { body: 0x9a6b3f, head: 0x9a6b3f, legs: 0x8a5d35, ears: 0x6f4827, tail: 0x9a6b3f, snout: 0x3a2c22 },
  // cream with brown ears
  { body: 0xd9c7a2, head: 0xd9c7a2, legs: 0xcbb890, ears: 0x8a5d35, tail: 0xd9c7a2, snout: 0x4a3a2c },
  // ginger and white
  { body: 0xb9743a, head: 0xb9743a, legs: 0xe9e2d4, ears: 0x9a5a28, tail: 0xe9e2d4, snout: 0x3a2c22 },
];

class Dog {
  readonly position = new THREE.Vector3();
  heading = 0;
  headingT = 0;
  state = D_SLEEP;
  home = D_SLEEP;
  hx = 0;
  hz = 0;
  coat: Coat = COATS[0];
  scale = 1;
  // pose weights
  wSit = 0;
  wSleep = 1;
  awake = 0;
  wag = 0;
  phase = 0;
  speed = 0;
  yT = 0;
  timer = 0;
  follow = 0;
  path: Pt[] | null = null;
  pi = 0;
  stops: Pt[] = [];
  repath = 0;
  barkT = 20;
  d2 = 1e9;
  stuck = 0;
}

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qy = new THREE.Quaternion();
const _ql = new THREE.Quaternion();
const _e = new THREE.Euler();
const _o = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const TWO_PI = Math.PI * 2;

function angDiff(a: number, b: number): number {
  let d = (b - a) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  else if (d < -Math.PI) d += TWO_PI;
  return d;
}

export class Dogs {
  readonly dogs: Dog[] = [];
  ms = 0;
  private blocks: Blocks;
  private target: Dog | null = null;
  private talkPos = new THREE.Vector3(0, -999, 0);
  private tickT = 0;
  private slab: boolean;

  constructor(
    private game: Game,
    private nav: NavGraph,
    private lines: Lines,
    parent: THREE.Object3D,
  ) {
    this.slab = !game.quality.shadows;
    this.blocks = new Blocks(parent, 6 * 12, game.quality.shadows, 'npc_dogs');
    const P = (id: string): { x: number; z: number } | null => {
      const p = game.places.get(id);
      if (!p) return null;
      return p.door ?? p;
    };
    // a spot beside the path nearest to a point, where a dog can lie without being walked over
    const beside = (x: number, z: number, off: number, seed: number): Pt | null => {
      const n = nav.nearest(x, z);
      if (!n) return null;
      for (let i = 0; i < 12; i++) {
        const a = seed * 2.4 + (i / 12) * TWO_PI;
        const tx = n.x + Math.cos(a) * off;
        const tz = n.z + Math.sin(a) * off;
        if (nav.ground(tx, tz) !== BLOCKED && nav.clear(n.x, n.z, tx, tz)) return { x: tx, z: tz };
      }
      return { x: n.x, z: n.z };
    };
    const add = (at: Pt | null, coat: number, state: number, stops: string[] = []): void => {
      if (!at) return;
      const d = new Dog();
      d.coat = COATS[coat % COATS.length];
      d.scale = 0.92 + ((coat * 37) % 10) * 0.018;
      d.state = d.home = state;
      d.hx = at.x;
      d.hz = at.z;
      const y = game.physics.groundBelow(at.x, game.campus.heightAt(at.x, at.z) + 1.5, at.z, 6) ?? game.campus.heightAt(at.x, at.z);
      d.position.set(at.x, y, at.z);
      d.yT = y;
      d.heading = d.headingT = coat * 1.9;
      d.wSleep = state === D_SLEEP ? 1 : 0;
      d.wSit = state === D_SIT ? 1 : 0;
      d.timer = 5 + coat * 3;
      for (const id of stops) {
        const s = P(id);
        const n = s ? beside(s.x, s.z, 1.6, coat + d.stops.length) : null;
        if (n) d.stops.push(n);
      }
      this.dogs.push(d);
    };
    const spine = P('d_spine');
    const mess = P('a_mess');
    const lawns = P('central_lawns');
    add(spine ? beside(spine.x, spine.z, 1.0, 1) : null, 0, D_SLEEP);
    add(spine ? beside(spine.x + 9, spine.z + 3, 1.0, 2) : null, 1, D_SLEEP);
    add(mess ? beside(mess.x, mess.z, 1.3, 3) : null, 2, D_SLEEP);
    const west = ['gaza', 'a_mess', 'ice_n_spice', 'red_chillies'];
    const east = ['food_king', 'nescafe', 'subspot', 'ic', 'ice_n_spice'];
    const w0 = P(west[0]);
    const e0 = P(east[0]);
    add(w0 ? beside(w0.x, w0.z, 2.2, 4) : null, 3, D_IDLE, west);
    add(e0 ? beside(e0.x, e0.z, 2.2, 5) : null, 4, D_IDLE, east);
    add(lawns ? beside(lawns.x + 14, lawns.z - 6, 1.4, 6) : null, 5, D_SIT);

    game.interact.add({
      id: 'npc:dog',
      position: this.talkPos,
      radius: 2,
      maxDy: 1.6,
      label: 'Pet the dog',
      enabled: () => this.target !== null,
      onUse: () => {
        if (this.target) this.pet(this.target);
      },
    });
  }

  get count(): number {
    return this.dogs.length;
  }

  private bark(d: Dog, volume = 0.7): void {
    this.game.events.emitAny('sfx', { name: 'bark', x: d.position.x, y: d.position.y + 0.4, z: d.position.z, volume });
  }

  pet(d: Dog): void {
    const p = this.game.player.body.position;
    d.wag = 6;
    d.awake = 8;
    d.headingT = Math.atan2(p.x - d.position.x, p.z - d.position.z);
    this.game.events.emit('say', { who: 'Doggo', text: this.lines.from(this.lines.data.dog.pet), x: d.position.x, y: d.position.y + 0.95, z: d.position.z, ms: 2600 });
    if (Math.random() < 0.5) this.bark(d, 0.55);
    if (d.home !== D_SLEEP) {
      // comes along for a while
      d.follow = d.home === D_SIT ? 80 : 45;
      d.state = D_FOLLOW;
      d.path = null;
    }
  }

  private ground(d: Dog): void {
    const p = d.position;
    d.yT = d.d2 < 70 * 70 ? (this.game.physics.groundBelow(p.x, p.y + 0.8, p.z, 5) ?? this.game.campus.heightAt(p.x, p.z)) : this.game.campus.heightAt(p.x, p.z);
  }

  private routeTo(d: Dog, x: number, z: number): boolean {
    const r = this.nav.route(d.position.x, d.position.z, x, z);
    if (!r || r.length < 2) return false;
    d.path = r;
    d.pi = 1;
    return true;
  }

  /** Move towards a point on the nav mask. Returns the distance left. */
  private go(d: Dog, tx: number, tz: number, speed: number, dt: number): number {
    const p = d.position;
    const dx = tx - p.x;
    const dz = tz - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-3) {
      d.speed += (0 - d.speed) * Math.min(1, dt * 8);
      return dist;
    }
    const step = Math.min(dist, speed * dt);
    let nx = p.x + (dx / dist) * step;
    let nz = p.z + (dz / dist) * step;
    if (this.nav.ground(nx, nz) === BLOCKED) {
      if (this.nav.ground(nx, p.z) !== BLOCKED) nz = p.z;
      else if (this.nav.ground(p.x, nz) !== BLOCKED) nx = p.x;
      else {
        nx = p.x;
        nz = p.z;
      }
    }
    const moved = Math.hypot(nx - p.x, nz - p.z);
    d.stuck = moved < step * 0.3 ? d.stuck + dt : 0;
    d.speed += (moved / Math.max(dt, 1e-4) - d.speed) * Math.min(1, dt * 8);
    p.x = nx;
    p.z = nz;
    if (moved > 1e-4) d.headingT = Math.atan2(dx, dz);
    return dist;
  }

  private think(d: Dog, dt: number, px: number, pz: number): void {
    const p = d.position;
    switch (d.state) {
      case D_SLEEP:
        d.speed = 0;
        // an ear up when somebody walks close
        if (d.d2 < 3 * 3) d.awake = Math.max(d.awake, 1.5);
        return;
      case D_SIT:
        d.speed = 0;
        if (d.d2 < 5 * 5) {
          d.headingT = Math.atan2(px - p.x, pz - p.z);
          d.wag = Math.max(d.wag, 0.6);
        }
        return;
      case D_IDLE:
        d.speed = 0;
        d.timer -= dt;
        if (d.timer <= 0) {
          if (d.stops.length > 1 && d.d2 < 400 * 400) {
            const s = d.stops[Math.floor(Math.random() * d.stops.length)];
            if (Math.hypot(s.x - p.x, s.z - p.z) > 12 && this.routeTo(d, s.x, s.z)) {
              d.state = D_WALK;
              return;
            }
          }
          d.timer = 8 + Math.random() * 10;
          d.headingT = d.heading + (Math.random() - 0.5) * 2;
        }
        return;
      case D_WALK: {
        const path = d.path;
        if (!path || d.pi >= path.length || d.stuck > 3) {
          d.path = null;
          d.stuck = 0;
          d.state = D_IDLE;
          d.timer = 20 + Math.random() * 50;
          return;
        }
        if (this.go(d, path[d.pi].x, path[d.pi].z, 1.5, dt) < 0.6) d.pi++;
        return;
      }
      case D_FOLLOW: {
        d.follow -= dt;
        const dist = Math.sqrt(d.d2);
        if (d.follow <= 0 || dist > 90) {
          // had enough: back to the usual spot
          d.path = null;
          if (this.routeTo(d, d.hx, d.hz)) d.state = D_WALK;
          else d.state = d.home === D_SIT ? D_SIT : D_IDLE;
          if (d.home === D_SIT) d.home = D_SIT;
          d.timer = 10;
          return;
        }
        if (dist < 2.1) {
          d.speed += (0 - d.speed) * Math.min(1, dt * 8);
          d.path = null;
          d.headingT = Math.atan2(px - p.x, pz - p.z);
          d.wag = Math.max(d.wag, 0.5);
          return;
        }
        const sp = Math.min(5.2, 1.2 + (dist - 2) * 1.1);
        if (d.path && d.pi < d.path.length) {
          if (this.go(d, d.path[d.pi].x, d.path[d.pi].z, sp, dt) < 0.7) d.pi++;
          d.repath -= dt;
          if (d.repath <= 0 || d.pi >= d.path.length) d.path = null;
          return;
        }
        this.go(d, px, pz, sp, dt);
        if (d.stuck > 0.5) {
          // something in the way: go round by the paths
          d.stuck = 0;
          d.repath = 2.5;
          this.routeTo(d, px, pz);
        }
        return;
      }
    }
  }

  // ------------------------------------------------------------------ drawing

  private yaw = 0;
  private bx = 0;
  private by = 0;
  private bz = 0;
  private k = 1;

  /** One block: centre `c` and rotation in the dog's own frame (z forward, y up). */
  private block(cx: number, cy: number, cz: number, rx: number, ry: number, sx: number, sy: number, sz: number, hex: number): void {
    const k = this.k;
    _p.set(cx * k, cy * k, cz * k).applyQuaternion(_qy);
    _p.x += this.bx;
    _p.y += this.by;
    _p.z += this.bz;
    _q.copy(_qy).multiply(_ql.setFromEuler(_e.set(rx, ry, 0, 'YXZ')));
    this.blocks.put(_p, _q, sx * k, sy * k, sz * k, hex);
  }

  /** A limb hanging from a pivot: the block's top end stays at the pivot. */
  private limb(px: number, py: number, pz: number, rx: number, ry: number, len: number, w: number, hex: number, along: 'y' | 'z'): void {
    _ql.setFromEuler(_e.set(rx, ry, 0, 'YXZ'));
    if (along === 'y') _o.set(0, -len / 2, 0);
    else _o.set(0, 0, -len / 2);
    _o.applyQuaternion(_ql);
    const k = this.k;
    _p.set((px + _o.x) * k, (py + _o.y) * k, (pz + _o.z) * k).applyQuaternion(_qy);
    _p.x += this.bx;
    _p.y += this.by;
    _p.z += this.bz;
    _q.copy(_qy).multiply(_ql);
    if (along === 'y') this.blocks.put(_p, _q, w * k, len * k, w * k, hex);
    else this.blocks.put(_p, _q, w * k, w * k, len * k, hex);
  }

  private draw(d: Dog, t: number): void {
    const c = d.coat;
    const s = d.wSit;
    const l = d.wSleep;
    const u = 1 - s - l; // standing
    this.k = d.scale;
    this.bx = d.position.x;
    this.by = d.position.y;
    this.bz = d.position.z;
    _qy.setFromAxisAngle(UP, d.heading);
    const walk = Math.min(1, d.speed / 1.2) * u;
    const run = d.speed > 3 ? 1.5 : 1;
    const sw = Math.sin(d.phase) * 0.6 * walk * run;
    const bob = Math.abs(Math.cos(d.phase)) * 0.015 * walk;
    const breath = Math.sin(t * 1.7 + d.scale * 20) * 0.012 * l;
    const up = Math.min(1, d.awake) * l; // head lifted while lying down
    // torso
    this.block(0, 0.4 * u + 0.3 * s + 0.125 * l + bob + breath * 0.5, -0.02 * s, -0.55 * s, 0, 0.23, 0.22 + breath, 0.56, c.body);
    // head, snout, ears
    const hy = 0.57 * u + 0.66 * s + (0.115 + 0.2 * up) * l + bob;
    const hz = 0.36 * u + 0.22 * s + 0.36 * l;
    const hx = 0.05 * l * (1 - up);
    const nod = Math.sin(d.phase * 2) * 0.03 * walk;
    this.block(hx, hy + nod, hz, 0, 0, 0.19, 0.18, 0.2, c.head);
    this.block(hx, hy - 0.035 + nod, hz + 0.14, 0, 0, 0.1, 0.085, 0.12, c.snout);
    const earY = hy + 0.11 + nod;
    const flop = 0.5 * l * (1 - up);
    this.block(hx - 0.075, earY - flop * 0.06, hz - 0.03, 0.2 + flop, 0, 0.05, 0.09, 0.04, c.ears);
    this.block(hx + 0.075, earY - flop * 0.06, hz - 0.03, 0.2 + flop, 0, 0.05, 0.09, 0.04, c.ears);
    // legs: diagonal pairs swing together
    const fy = 0.32 * u + 0.33 * s + 0.06 * l + bob;
    const fr = -1.45 * l;
    this.limb(-0.075, fy, 0.2, fr + sw, 0, 0.32, 0.07, c.legs, 'y');
    this.limb(0.075, fy, 0.2, fr - sw, 0, 0.32, 0.07, c.legs, 'y');
    const by = 0.32 * u + 0.13 * s + 0.06 * l + bob;
    const br = -1.3 * s - 1.45 * l;
    const bx = 0.075 + 0.02 * s;
    this.limb(-bx, by, -0.21, br - sw, 0, 0.32, 0.075, c.legs, 'y');
    this.limb(bx, by, -0.21, br + sw, 0, 0.32, 0.075, c.legs, 'y');
    // tail
    const wag = Math.sin(t * 13 + d.scale * 9) * Math.min(1, d.wag) * 0.75;
    const ty = 0.47 * u + 0.14 * s + 0.08 * l + bob;
    this.limb(0, ty, -0.27 - 0.03 * s, 0.75 * u + 0.15 * s + 0.05 * l + Math.abs(wag) * 0.2 * u, wag + 1.25 * l * (1 - Math.min(1, d.wag)), 0.26, 0.045, c.tail, 'z');
    if (this.slab) this.block(0, 0.012, 0, 0, 0, 0.34, 0.012, 0.7, 0x1c1e1a);
  }

  update(dt: number): void {
    const t0 = performance.now();
    const g = this.game;
    const pp = g.player.body.position;
    const t = g.elapsed;
    this.tickT -= dt;
    const tick = this.tickT <= 0;
    if (tick) this.tickT = 0.2;
    let near: Dog | null = null;
    let nd = 2 * 2;
    this.blocks.begin();
    for (const d of this.dogs) {
      const p = d.position;
      d.d2 = (p.x - pp.x) ** 2 + (p.z - pp.z) ** 2;
      if (d.d2 > 320 * 320 && d.state !== D_WALK) continue;
      this.think(d, dt, pp.x, pp.z);
      if (tick) {
        if (d.speed > 0.05 || d.state === D_FOLLOW) this.ground(d);
        // a bark now and then: at somebody tearing past, or just into the night
        d.barkT -= 0.2;
        if (d.barkT <= 0 && d.state !== D_SLEEP && d.d2 < 60 * 60) {
          const fast = g.player.speed > 5.5 && d.d2 < 7 * 7;
          if (fast || Math.random() < 0.004 + g.env.night * 0.01) {
            this.bark(d, fast ? 0.8 : 0.5);
            d.barkT = fast ? 6 : 25;
            if (fast) d.headingT = Math.atan2(pp.x - p.x, pp.z - p.z);
          }
        }
      }
      p.y += (d.yT - p.y) * Math.min(1, dt * 9);
      d.heading += angDiff(d.heading, d.headingT) * Math.min(1, dt * 6);
      d.phase += d.speed * dt * 7.5;
      d.awake = Math.max(0, d.awake - dt);
      d.wag = Math.max(0, d.wag - dt);
      const sit = d.state === D_SIT || ((d.state === D_IDLE || d.state === D_FOLLOW) && d.speed < 0.08) ? 1 : 0;
      const sleep = d.state === D_SLEEP ? 1 : 0;
      const k = Math.min(1, dt * 4);
      d.wSit += (sit - d.wSit) * k;
      d.wSleep += (sleep - d.wSleep) * k;
      if (d.d2 < nd && Math.abs(p.y - pp.y) < 1.6) {
        nd = d.d2;
        near = d;
      }
      if (d.d2 < 190 * 190) this.draw(d, t);
    }
    this.blocks.end();
    this.target = near;
    if (near) this.talkPos.set(near.position.x, near.position.y + 0.9, near.position.z);
    else this.talkPos.set(0, -999, 0);
    this.ms += (performance.now() - t0 - this.ms) * 0.04;
  }

  /** for tests */
  snapshot(): { x: number; y: number; z: number; state: number }[] {
    return this.dogs.map((d) => ({ x: d.position.x, y: d.position.y, z: d.position.z, state: d.state }));
  }
}
