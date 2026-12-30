import { Quaternion, Vector3 } from 'three';
import type { Game } from '../../core/game';
import { G_BOUNDARY, G_DYNAMIC, G_WORLD, groups, RAPIER } from '../../physics/physics';
import { pointInPolygon } from '../../world/campus';
import { BALL_CONTACT, Prop, shapes, type Kind } from './kinds';
import { Instances } from './models';
import { Sports, sound } from './sports';

const ZERO = new Vector3();
const IDENTITY = new Quaternion();
const SOLID = groups(G_DYNAMIC, G_WORLD | G_BOUNDARY);
const probe = new RAPIER.Ball(0.002);

export class Pool {
  readonly items: Prop[] = [];
  readonly cap;
  readonly models;
  readonly sports;
  held: Prop | null = null;
  private readonly live: (Prop | null)[];
  private readonly free: number[] = [];
  private readonly layouts = new Map<Kind, RAPIER.ColliderDesc[]>();
  private readonly sizes = new Map<Kind, number>();
  private readonly v = new Vector3();
  private readonly spin = new Vector3();
  private readonly candidates: Prop[] = [];
  private readonly nearFirst = (a: Prop, b: Prop) =>
    a.pos.distanceToSquared(this.g.player.body.position) - b.pos.distanceToSquared(this.g.player.body.position);
  private tick = 0;
  private serial = 0;
  private pending = false;
  private dirty = true;
  private net = false;
  private readonly contact = (c: RAPIER.Collider) => {
    if ((c.collisionGroups() >>> 16) & G_BOUNDARY) this.net = true;
  };
  private hitBall = false;
  private readonly wicketContact = (c: RAPIER.Collider) => {
    const other = c.parent()?.userData;
    if (other instanceof Prop && other.spec.ball) this.hitBall = true;
  };
  constructor(readonly g: Game) {
    this.sports = new Sports(g, g.service('grounds'));
    this.cap = { low: 48, medium: 96, high: 160, ultra: 224 }[g.quality.tier];
    this.models = new Instances(g, this.cap);
    this.live = new Array(this.cap).fill(null);
    for (let i = this.cap - 1; i >= 0; i--) this.free.push(i);
    // One-way player contact: the controller's G_PLAYER queries cannot see
    // the shell or loose objects. Balls still bounce off this moving capsule.
    const b = g.player.body;
    g.physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(b.footOffset - b.radius, b.radius)
        .setDensity(0)
        .setFriction(0.16)
        .setCollisionGroups(groups(BALL_CONTACT, G_DYNAMIC)),
      b.body,
    );
  }

  /** Centre in world metres. Nearby spawns acquire a pool slot on the next step. */
  spawn(k: Kind, x: number, y: number, z: number, yaw = 0, source = 'free') {
    const a = new Prop(++this.serial, k, x, y, z, yaw, source);
    this.items.push(a);
    const count = 1 + (this.sizes.get(k) ?? 0);
    this.sizes.set(k, count);
    this.models.prepare(k, count);
    if (!this.layouts.has(k)) this.layouts.set(k, shapes(k));
    this.dirty = true;
    return a;
  }

  remove(a: Prop) {
    const i = this.items.indexOf(a);
    if (i < 0) return;
    if (this.held === a) this.held = null;
    this.store(a);
    this.items.splice(i, 1);
    this.sizes.set(a.kind, this.sizes.get(a.kind)! - 1);
    this.dirty = true;
  }

  private activate(a: Prop) {
    if (a.body || !this.free.length || a.invalid) return;
    const { x, y, z } = a.pos,
      s = a.spec;
    const world = this.g.physics.world;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation(a.rot)
        .setCcdEnabled(true)
        .setLinearDamping(s.drag)
        .setAngularDamping(s.spinDrag)
        .setCanSleep(true),
    );
    body.userData = a;
    for (const d of this.layouts.get(a.kind)!) world.createCollider(d, body);
    a.body = body;
    a.slot = this.free.pop()!;
    this.live[a.slot] = a;
    a.sleeping = false;
    a.quiet = 0;
    a.velocity.setScalar(0);
    a.prev.copy(a.pos);
    a.oldRot.copy(a.rot);
    if (a.kind === 'stumps' && !a.bowled) body.sleep();
  }

  private store(a: Prop) {
    if (!a.body) return;
    this.g.physics.world.removeRigidBody(a.body);
    this.live[a.slot] = null;
    this.free.push(a.slot);
    a.body = null;
    a.slot = -1;
    a.prev.copy(a.pos);
    a.oldRot.copy(a.rot);
  }

  private refresh() {
    this.dirty = false;
    const p = this.g.player.body.position,
      far = this.g.quality.propDistance;
    const list = this.candidates;
    list.length = 0;
    for (const a of this.items) {
      const d = a.pos.distanceToSquared(p);
      const draw = Math.min(far, a.spec.r < 0.09 ? 38 : a.spec.ball ? 95 : 120);
      a.visible = d < draw * draw;
      if (a.invalid || a === this.held) continue;
      const range = a.body ? 78 : 65;
      if (d > range * range) {
        if (a.body && a.spec.ball && a.pos.distanceToSquared(a.home) > 4 && !a.returnIn) a.returnIn = 2;
        this.store(a);
      } else list.push(a);
    }
    const n = this.cap - (this.held ? 1 : 0);
    if (list.length > n) {
      list.sort(this.nearFirst);
      for (let i = n; i < list.length; i++) this.store(list[i]);
    }
    for (let i = 0; i < list.length && i < n; i++) this.activate(list[i]);
  }

  place(a: Prop, at: Vector3) {
    if (a === this.held) this.held = null;
    a.invalid = a.scored = a.bowled = a.sleeping = false;
    a.cooldown = a.touches = a.returnIn = a.quiet = 0;
    a.prev.copy(at);
    a.pos.copy(at);
    a.shot.copy(at);
    a.rot.copy(a.upright);
    a.oldRot.copy(a.rot);
    a.velocity.setScalar(0);
    if (a.body) {
      a.body.setEnabled(true);
      a.body.setTranslation(at, true);
      a.body.setRotation(a.rot, true);
      a.body.setLinvel(ZERO, true);
      a.body.setAngvel(ZERO, true);
      if (a.kind === 'stumps') a.body.sleep();
    }
    this.dirty = true;
  }
  reset(a: Prop) {
    this.place(a, a.home);
  }

  launch(a: Prop, x: number, y: number, z: number) {
    const b = a.body;
    if (!b || a.invalid || a === this.held || !Number.isFinite(x + y + z)) return false;
    this.sports.touch(a);
    a.returnIn = 0;
    a.cooldown = 0.18;
    a.sleeping = false;
    a.quiet = 0;
    a.velocity.set(x, y, z).clampLength(0, 45);
    b.setLinvel(a.velocity, true);
    const spin = a.kind === 'basketball' ? -1.5 : 1.3;
    b.setAngvel(this.spin.set(z * spin, 0.5, -x * spin).clampLength(0, 36), true);
    return true;
  }

  private lost(a: Prop) {
    const p = a.pos,
      g = this.g;
    // Recover unreachable roof shots, including on hero buildings.
    if (
      a.spec.ball &&
      a.sleeping &&
      p.y > a.home.y + 2.5 &&
      p.y > g.player.body.position.y + 2.5 &&
      p.y > g.campus.heightAt(p.x, p.z) + 2.5
    )
      return true;
    if (!Number.isFinite(p.x + p.y + p.z + a.rot.w) || p.y < g.campus.heightAt(p.x, p.z) - 0.08 || !g.boundary.contains(p.x, p.z))
      return true;
    // Check for an embedded centre (a newly streamed wall, for example).
    if (g.physics.world.intersectionWithShape(p, IDENTITY, probe, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SOLID)) return true;
    // Generic blocks are hollow behind their wall colliders. Playable hero
    // interiors are intentionally excluded, including rooms above ground.
    for (const b of g.campus.json.buildings) {
      if (
        Math.abs(p.x - b.cx) > 100 ||
        Math.abs(p.z - b.cz) > 100 ||
        !g.buildings.has(b.id) ||
        p.y >= (g.buildings.topOf.get(b.id) ?? Infinity)
      )
        continue;
      if (pointInPolygon(p.x, p.z, b.outer, b.holes)) return true;
    }
    return false;
  }

  private motion(a: Prop, b: RAPIER.RigidBody) {
    const v = this.v,
      old = a.velocity;
    b.linvel(v);
    const change = old.distanceToSquared(v);
    if (a.kind === 'football' && a.touches && old.y < -0.15 && v.y > old.y + 0.14) a.touches = 0;
    if (change > 2.25 && this.tick >= a.lastSound) {
      if (a.spec.ball) {
        this.net = false;
        this.g.physics.world.contactPairsWith(b.collider(0), this.contact);
        // Rapier's Max combine for bouncy balls overrides the net's Min.
        if (this.net) {
          v.multiplyScalar(0.26);
          b.setLinvel(v, false);
        }
      }
      sound(this.g, a, a.spec.sound, Math.min(0.85, Math.sqrt(change) * 0.073), a.spec.pitch);
      a.lastSound = this.tick + 7;
    }
    if (a.kind === 'stumps') {
      if (!a.bowled) {
        this.hitBall = false;
        for (let i = 0; i < b.numColliders(); i++) this.g.physics.world.contactPairsWith(b.collider(i), this.wicketContact);
        a.bowled = this.hitBall;
      }
      this.sports.wicket(a);
    }
    if (v.lengthSq() > 45 * 45) b.setLinvel(v.setLength(45), true);
    old.copy(v);
    // Rolling resistance at the very end of a roll, including on the
    // slightly sloping pitch. Leave flying and bouncing balls alone.
    if (v.lengthSq() < 0.0225 && Math.abs(v.y) < 0.055) {
      b.angvel(this.spin);
      if (this.spin.lengthSq() < 4 && ++a.quiet >= 24) {
        b.sleep();
        old.setScalar(0);
        a.touches = 0;
      }
    } else a.quiet = 0;
  }

  // CCD alone cannot resolve deep overlap in a compressed pile on a
  // one-sided heightfield. Bound the depth of a crossing from above, using
  // the projected support of each part of a chair in its current pose.
  private support(a: Prop, b: RAPIER.RigidBody) {
    const p = a.pos;
    const floor = this.g.campus.heightAt(p.x, p.z);
    if (p.y > floor + 0.8 || a.prev.y < floor - 0.02) return;
    let min = a.spec.ball ? a.spec.r : Math.min(a.spec.h, a.spec.r * 0.48);
    if (a.kind === 'chair' || a.kind === 'bucket' || a.kind === 'dustbin') {
      const { x, y, z, w } = a.rot;
      const u = Math.abs(2 * (x * y + w * z)),
        v = 1 - 2 * (x * x + z * z),
        t = 2 * (y * z - w * x);
      const av = Math.abs(v),
        at = Math.abs(t);
      min =
        a.kind === 'chair'
          ? Math.max(
              0.227 * u + 0.035 * av + 0.22 * at,
              0.218 * u + 0.198 * av + 0.025 * at - 0.218 * v + 0.195 * t,
              0.213 * u + 0.205 * av + 0.205 * at + 0.235 * v,
            )
          : a.spec.h * av + a.spec.r * Math.hypot(u, t);
    }
    if (p.y >= floor + min - Math.min(0.028, min * 0.28)) return;
    p.y = floor + min;
    b.setTranslation(p, true);
    b.linvel(this.v);
    this.v.y = Math.max(0, this.v.y);
    b.setLinvel(this.v, true);
  }

  // Called once per completed world step, either at the next substep or
  // immediately before drawing the last one. Rapier writes into our buffers.
  sync() {
    if (!this.pending) return;
    this.pending = false;
    for (const a of this.live) {
      if (!a || a === this.held) continue;
      const b = a.body!;
      const asleep = b.isSleeping();
      if (asleep && a.sleeping) continue;
      a.prev.copy(a.pos);
      a.oldRot.copy(a.rot);
      b.translation(a.pos);
      b.rotation(a.rot);
      if (!asleep) this.support(a, b);
      if (a.spec.ball) this.sports.check(a);
      if (!asleep) this.motion(a, b);
      else {
        a.touches = 0;
        a.velocity.setScalar(0);
        a.prev.copy(a.pos);
        a.oldRot.copy(a.rot);
      }
      a.sleeping = asleep;
    }
  }

  step(dt: number) {
    this.sync();
    this.tick++;
    for (const a of this.items) {
      if (a.returnIn > 0 && (a.returnIn -= dt) <= 0) this.reset(a);
      if (a === this.held || !a.body) continue;
      if (a.cooldown > 0) a.cooldown -= dt;
      if (!Number.isFinite(a.pos.y) || ((this.tick + a.id) % (a.sleeping ? 90 : 12) === 0 && this.lost(a))) {
        a.invalid = true;
        a.returnIn = 0.65;
        this.store(a);
      }
    }
    if (this.dirty || this.tick % 10 === 1) this.refresh();
    this.pending = true;
  }

  stats() {
    let sleeping = 0;
    for (const a of this.live) if (a?.body?.isSleeping()) sleeping++;
    const count = this.cap - this.free.length;
    return { live: count - sleeping, sleeping, stored: this.items.length - count, count, cap: this.cap };
  }
}
