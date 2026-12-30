// Every cycle on campus: where each one is, how it is drawn (one instanced draw per part for all of them),
// and its three lives: parked on its stand (a solid box), ridden (it follows the rider), or loose
// (knocked over or crashed: a real dynamic body that clatters, slides and comes to rest).
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { DYNAMIC_GROUPS, G_PLAYER, RAPIER, RAY_WORLD, WORLD_GROUPS } from '../../physics/physics';
import { buildMaterial, buildParts } from './model';
import * as S from './spec';

export type CycleState = 'parked' | 'ridden' | 'loose';

/** the body of a loose cycle has its origin this far above the cycle's ground point */
const BODY_Y = 0.5;
/** a loose cycle is solid to the world and to other loose things, but never a wall to somebody on foot (like the props) */
const LOOSE_GROUPS = DYNAMIC_GROUPS & ~G_PLAYER;
const MAX = 24;

export class Cycle {
  state: CycleState = 'parked';
  /** the stand it belongs to and goes back to */
  readonly home = new THREE.Vector3();
  homeHeading = 0;
  /** ground point under the middle of the cycle, and its attitude */
  readonly pos = new THREE.Vector3();
  readonly quat = new THREE.Quaternion();
  heading = 0;
  /** handlebar angle (radians, + = left), wheel and crank angles, stand angle (0 = down) */
  steer = 0.32;
  spinF = 0;
  spinR = 0;
  crank = 0.6;
  stand = 0;
  body: RAPIER.RigidBody | null = null;
  box: RAPIER.Collider | null = null;
  /** previous physics state of a loose cycle, for drawing between steps */
  readonly prevPos = new THREE.Vector3();
  readonly prevQuat = new THREE.Quaternion();
  readonly curPos = new THREE.Vector3();
  readonly curQuat = new THREE.Quaternion();
  /** seconds the player has been far away while the cycle sits somewhere it should not */
  away = 0;
  /** speed at the last step (loose): a sudden change is a clatter */
  lastSpeed = 0;
  clatter = 0;
  /** seconds since it became loose */
  looseT = 0;
  /** seconds until somebody walking into it may shove it again */
  nudge = 0;

  constructor(readonly id: number) {}

  /** true when it lies or stands where nobody would leave a cycle */
  silly = false;
}

const _m = new THREE.Matrix4();
const _bike = new THREE.Matrix4();
const _fork = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const _r = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _one = new THREE.Vector3(1, 1, 1);
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3(0, S.HEAD_T_Y - S.HEAD_B_Y, S.HEAD_T_Z - S.HEAD_B_Z).normalize();
const X = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const ZERO = { x: 0, y: 0, z: 0 };
const _imp = { x: 0, y: 0, z: 0 };

/** Attitude of a cycle: heading about y, then nose-up pitch, then lean to the left (all radians). */
export function attitude(out: THREE.Quaternion, heading: number, pitch: number, lean: number): THREE.Quaternion {
  return out.setFromEuler(_e.set(-pitch, heading, -lean, 'YXZ'));
}

/** The steering turn of the fork, in the bike frame, as a matrix about the head tube. */
export function steerMatrix(out: THREE.Matrix4, steer: number): THREE.Matrix4 {
  out.makeRotationAxis(_axis, steer);
  // rotate about the axis line through the head tube, not through the origin
  _p.set(0, S.HEAD_B_Y, S.HEAD_B_Z);
  _v.copy(_p).applyMatrix4(out);
  out.setPosition(_p.x - _v.x, _p.y - _v.y, _p.z - _v.z);
  return out;
}

export class Fleet {
  readonly cycles: Cycle[] = [];
  readonly group = new THREE.Group();
  /** triangles of one cycle */
  readonly triangles: number;
  private frame: THREE.InstancedMesh;
  private fork: THREE.InstancedMesh;
  private wheel: THREE.InstancedMesh;
  private crank: THREE.InstancedMesh;
  private pedal: THREE.InstancedMesh;
  private stand: THREE.InstancedMesh;
  private shown: Cycle[] = [];
  private cullT = 0;
  /** drawn this frame (for tests) */
  visible = 0;

  constructor(private game: Game) {
    const parts = buildParts();
    this.triangles = S.stats.triangles;
    const mat = buildMaterial();
    const make = (g: THREE.BufferGeometry, per: number, shadow: boolean): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(g, mat, MAX * per);
      m.name = g.name;
      m.count = 0;
      m.frustumCulled = false; // the list is cut by distance instead, a few times a second
      m.castShadow = shadow && game.quality.shadows;
      m.receiveShadow = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
      return m;
    };
    this.frame = make(parts.frame, 1, true);
    this.fork = make(parts.fork, 1, true);
    this.wheel = make(parts.wheel, 2, true);
    this.crank = make(parts.crank, 1, false);
    this.pedal = make(parts.pedal, 2, false);
    this.stand = make(parts.stand, 1, false);
    this.group.name = 'cycles';
    game.scene.add(this.group);
  }

  // ------------------------------------------------------------------------------------ placing

  /** Height of the solid ground under a point (roads, plinths, ramps), looking from a little above. */
  groundAt(x: number, z: number, skip?: RAPIER.Collider | null): number {
    const top = this.game.campus.heightAt(x, z) + 1.4;
    const hit = this.game.physics.raycast(x, top, z, 0, -1, 0, 6, RAY_WORLD, skip ?? undefined);
    return hit ? top - hit.toi : this.game.campus.heightAt(x, z);
  }

  add(x: number, z: number, heading: number): Cycle | null {
    if (this.cycles.length >= MAX) return null;
    const c = new Cycle(this.cycles.length);
    c.home.set(x, this.groundAt(x, z), z);
    c.homeHeading = heading;
    c.spinF = c.id * 1.7;
    c.spinR = c.id * 2.9;
    c.crank = 0.4 + c.id * 1.1;
    this.cycles.push(c);
    this.park(c, x, z, heading);
    return c;
  }

  /** Stand it up on its stand at a spot. */
  park(c: Cycle, x: number, z: number, heading: number, y?: number): void {
    this.dropBody(c);
    c.state = 'parked';
    c.heading = heading;
    const gy = y ?? this.groundAt(x, z);
    // the stand lifts the back wheel: the whole cycle tips a little onto its front wheel
    const lift = S.STAND_LIFT;
    c.pos.set(x, gy + (lift * S.AXLE_F) / S.WHEELBASE, z);
    attitude(c.quat, heading, -Math.atan2(lift, S.WHEELBASE), 0);
    c.stand = 0;
    c.steer = 0.3 + (c.id % 3) * 0.06;
    c.away = 0;
    c.silly = false;
    c.looseT = 0;
    this.cullT = 0;
  }

  /** Back to where it belongs. */
  sendHome(c: Cycle): void {
    this.park(c, c.home.x, c.home.z, c.homeHeading);
  }

  /** The player took it: no collider of its own while ridden. */
  take(c: Cycle): void {
    this.dropBody(c);
    c.state = 'ridden';
    c.stand = S.STAND_UP;
    c.away = 0;
    c.silly = false;
  }

  private dropBody(c: Cycle): void {
    const w = this.game.physics.world;
    if (c.body) {
      w.removeRigidBody(c.body);
      c.body = null;
    }
    if (c.box) {
      w.removeCollider(c.box, false);
      c.box = null;
    }
  }

  /**
   * Let go of it: from here on it is a rigid body with the given velocity (crashed, or knocked off its stand).
   * `spin` is the angular velocity in the world.
   */
  release(c: Cycle, vel: THREE.Vector3, spin: THREE.Vector3): void {
    this.dropBody(c);
    const w = this.game.physics.world;
    _p.set(0, BODY_Y, 0).applyQuaternion(c.quat).add(c.pos);
    const body = w.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(_p.x, _p.y + 0.03, _p.z)
        .setRotation(c.quat)
        .setLinvel(vel.x, vel.y, vel.z)
        .setAngvel(spin)
        .setCcdEnabled(true)
        .setLinearDamping(0.35)
        .setAngularDamping(1.1)
        .setCanSleep(true),
    );
    const d = RAPIER.ColliderDesc;
    const side = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }; // cylinder axis along x
    const add = (desc: RAPIER.ColliderDesc, kg: number): void => {
      w.createCollider(desc.setMass(kg).setFriction(0.75).setRestitution(0.12).setCollisionGroups(LOOSE_GROUPS), body);
    };
    for (const z of [S.AXLE_R, S.AXLE_F]) add(d.cylinder(0.022, S.WHEEL_R).setTranslation(0, S.WHEEL_R - BODY_Y, z).setRotation(side), 3);
    add(d.cuboid(0.035, 0.24, 0.3).setTranslation(0, 0.7 - BODY_Y, -0.1), 8);
    add(d.cuboid(S.GRIP_X + 0.02, 0.02, 0.04).setTranslation(0, S.GRIP_Y - BODY_Y, 0.2), 2);
    add(d.cuboid(S.PEDAL_X + 0.04, 0.02, 0.05).setTranslation(0, S.BB_Y - BODY_Y, S.BB_Z), 2);
    c.body = body;
    c.state = 'loose';
    c.stand = S.STAND_UP * 0.5;
    c.prevPos.copy(_p);
    c.curPos.copy(_p);
    c.prevQuat.copy(c.quat);
    c.curQuat.copy(c.quat);
    c.lastSpeed = vel.length();
    c.looseT = 0;
    c.away = 0;
    c.silly = true;
    this.cullT = 0;
  }

  /** Where a loose cycle would stand if somebody picked it up: writes the spot into `out`, returns its heading. */
  uprightOf(c: Cycle, out: THREE.Vector3): number {
    if (c.state !== 'loose') {
      out.copy(c.pos);
      return c.heading;
    }
    out.copy(c.curPos);
    _v.set(0, 0, 1).applyQuaternion(c.curQuat);
    let heading = Math.hypot(_v.x, _v.z) > 0.2 ? Math.atan2(_v.x, _v.z) : c.heading;
    if (!Number.isFinite(heading)) heading = 0;
    out.y = this.game.physics.groundBelow(out.x, out.y + 0.9, out.z, 4) ?? this.game.campus.heightAt(out.x, out.z);
    return heading;
  }

  // ------------------------------------------------------------------------------------ every step

  /**
   * Physics step: loose cycles are read back and checked (nothing may be lost, sink or leave the campus),
   * parked ones are solid except while the player stands in them.
   * Returns the loudest clatter of this step (0..1) and where, for the sound.
   */
  step(dt: number, clatterAt: THREE.Vector3): number {
    const g = this.game;
    const pp = g.player.body.position;
    let loud = 0;
    for (const c of this.cycles) {
      if (c.state === 'parked') {
        // solid, but never around the player
        const dx = pp.x - c.pos.x;
        const dz = pp.z - c.pos.z;
        const sin = Math.sin(c.heading);
        const cos = Math.cos(c.heading);
        const along = dx * sin + dz * cos;
        const across = dx * cos - dz * sin;
        const clear = Math.abs(along) > 1.3 || Math.abs(across) > 0.52 || Math.abs(pp.y - c.pos.y) > 2.2;
        if (!c.box && clear && Math.abs(dx) < 60 && Math.abs(dz) < 60) {
          c.box = g.physics.addBox(c.pos.x, c.pos.y + 0.52, c.pos.z, 0.09, 0.5, 0.86, c.heading, WORLD_GROUPS);
        } else if (c.box && (Math.abs(dx) > 70 || Math.abs(dz) > 70)) {
          g.physics.remove(c.box);
          c.box = null;
        }
        continue;
      }
      if (c.state !== 'loose' || !c.body) continue;
      const b = c.body;
      const t = b.translation();
      const r = b.rotation();
      c.looseT += dt;
      c.prevPos.copy(c.curPos);
      c.prevQuat.copy(c.curQuat);
      const ok = Number.isFinite(t.x + t.y + t.z + r.x + r.y + r.z + r.w);
      if (ok) {
        c.curPos.set(t.x, t.y, t.z);
        c.curQuat.set(r.x, r.y, r.z, r.w);
      }
      const floor = g.campus.heightAt(c.curPos.x, c.curPos.z);
      if (!ok || c.curPos.y < floor - 1.2 || c.curPos.y > floor + 40 || !g.boundary.contains(c.curPos.x, c.curPos.z) || g.boundary.distance(c.curPos.x, c.curPos.z) < 0.15) {
        this.sendHome(c);
        continue;
      }
      const v = b.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      if (speed > 22) b.setLinvel({ x: (v.x / speed) * 22, y: (v.y / speed) * 22, z: (v.z / speed) * 22 }, true);
      c.clatter -= dt;
      const jolt = Math.abs(speed - c.lastSpeed);
      if (jolt > 1.1 && c.clatter <= 0) {
        c.clatter = 0.14;
        const k = Math.min(1, jolt / 6);
        if (k > loud) {
          loud = k;
          clatterAt.copy(c.curPos);
        }
      }
      c.lastSpeed = speed;
      // nothing holds a cycle up on two wheels: one that is left standing goes over to the side it leans
      _v.set(0, 1, 0).applyQuaternion(c.curQuat);
      if (_v.y > 0.82 && c.looseT > 0.25) {
        _p.set(1, 0, 0).applyQuaternion(c.curQuat); // its left
        const lean = _v.x * _p.x + _v.z * _p.z;
        const way = Math.abs(lean) > 0.01 ? Math.sign(lean) : c.id % 2 ? 1 : -1;
        _p.set(0, 0, 1).applyQuaternion(c.curQuat); // its nose: falling to the left is a turn about it
        _imp.x = _p.x * way * -0.55;
        _imp.y = 0;
        _imp.z = _p.z * way * -0.55;
        b.applyTorqueImpulse(_imp, true);
      }
      // somebody walking into it shoves it along the ground
      c.nudge -= dt;
      if (c.nudge <= 0 && Math.abs(pp.y - c.curPos.y) < 1.3 && (pp.x - c.curPos.x) ** 2 + (pp.z - c.curPos.z) ** 2 < 0.36) {
        const pv = g.player.velocity;
        const ps = Math.hypot(pv.x, pv.z);
        if (ps > 0.8 && g.player.mode === 'foot') {
          c.nudge = 0.3;
          _imp.x = pv.x * 9;
          _imp.y = 6;
          _imp.z = pv.z * 9;
          b.applyImpulse(_imp, true);
          c.looseT = Math.min(c.looseT, 3);
        }
      }
      // the wheels keep turning for a moment after a fall
      c.spinF += Math.min(18, speed * 2.5) * dt;
      c.spinR += Math.min(18, speed * 2.5) * dt * 0.7;
      // lying still for a while is enough; do not let it rock for ever on a pedal
      if (c.looseT > 6 && speed < 0.25 && !b.isSleeping()) {
        b.setLinvel(ZERO, false);
        b.setAngvel(ZERO, false);
        b.sleep();
      }
    }
    return loud;
  }

  /**
   * Cycles left where nobody would leave one (lying on the ground, standing on the carriageway) go back to
   * their stand once the player has been well away for a while. Called a few times a second.
   */
  tidy(dt: number): void {
    const g = this.game;
    const pp = g.player.body.position;
    for (const c of this.cycles) {
      if (c.state === 'ridden') continue;
      if (c.state === 'parked') {
        const atHome = Math.hypot(c.pos.x - c.home.x, c.pos.z - c.home.z) < 0.6;
        c.silly = !atHome && g.terrain.surfaceAt(c.pos.x, c.pos.z) === 'asphalt';
      } else c.silly = true;
      const far = Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z) > 45 && Math.hypot(pp.x - c.curPos.x, pp.z - c.curPos.z) > 45;
      if (c.silly && (c.state === 'parked' ? far : Math.hypot(pp.x - c.curPos.x, pp.z - c.curPos.z) > 45)) {
        c.away += dt;
        if (c.away > 25) this.sendHome(c);
      } else c.away = 0;
    }
  }

  /** Knock a parked cycle off its stand. */
  topple(c: Cycle, vx: number, vz: number): void {
    if (c.state !== 'parked') return;
    const sin = Math.sin(c.heading);
    const cos = Math.cos(c.heading);
    // which side it is pushed towards decides the way it falls
    const side = vx * cos - vz * sin > 0 ? 1 : -1;
    _v.set(vx * 0.5, 0.6, vz * 0.5);
    this.release(c, _v, _p.set(sin * -side * 2.4, 0, cos * -side * 2.4));
  }

  // ------------------------------------------------------------------------------------ drawing

  /** Write the instance matrices. Loose cycles are drawn between their last two physics states. */
  draw(dt: number): void {
    const g = this.game;
    this.cullT -= dt;
    if (this.cullT <= 0) {
      this.cullT = 0.25;
      const cam = g.camera.position;
      const far = Math.max(120, g.quality.propDistance);
      this.shown.length = 0;
      for (const c of this.cycles) {
        const p = c.state === 'loose' ? c.curPos : c.pos;
        if (c.state === 'ridden' || (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 < far * far) this.shown.push(c);
      }
    }
    const n = this.shown.length;
    this.visible = n;
    for (let i = 0; i < n; i++) {
      const c = this.shown[i];
      if (c.state === 'loose') {
        _p.lerpVectors(c.prevPos, c.curPos, g.alpha);
        _q.copy(c.prevQuat).slerp(c.curQuat, g.alpha);
        // the body's origin is above the ground point
        _v.set(0, -BODY_Y, 0).applyQuaternion(_q).add(_p);
        _bike.compose(_v, _q, _one);
        c.pos.copy(_v);
        c.quat.copy(_q);
      } else _bike.compose(c.pos, c.quat, _one);
      this.frame.setMatrixAt(i, _bike);
      // fork: turned about the head tube
      _fork.multiplyMatrices(_bike, steerMatrix(_m, c.steer));
      this.fork.setMatrixAt(i, _fork);
      // wheels
      _t.makeTranslation(0, S.WHEEL_R, S.AXLE_F);
      _r.makeRotationX(c.spinF);
      this.wheel.setMatrixAt(i * 2, _m.multiplyMatrices(_fork, _t).multiply(_r));
      _t.makeTranslation(0, S.WHEEL_R, S.AXLE_R);
      _r.makeRotationX(c.spinR);
      this.wheel.setMatrixAt(i * 2 + 1, _m.multiplyMatrices(_bike, _t).multiply(_r));
      // stand: hinged on the back axle
      _r.makeRotationX(c.stand);
      this.stand.setMatrixAt(i, _m.multiplyMatrices(_bike, _t).multiply(_r));
      // crank, and the pedals that stay level on it
      _t.makeTranslation(0, S.BB_Y, S.BB_Z);
      _r.makeRotationX(c.crank);
      _m.multiplyMatrices(_bike, _t).multiply(_r);
      this.crank.setMatrixAt(i, _m);
      for (let s = 0; s < 2; s++) {
        const sign = s ? 1 : -1;
        _t.makeTranslation(sign * S.PEDAL_X, sign * S.CRANK, 0);
        _r.makeRotationX(-c.crank + 0.12);
        this.pedal.setMatrixAt(i * 2 + s, _fork.multiplyMatrices(_m, _t).multiply(_r));
      }
    }
    for (const [mesh, per] of [[this.frame, 1], [this.fork, 1], [this.wheel, 2], [this.crank, 1], [this.pedal, 2], [this.stand, 1]] as const) {
      mesh.count = n * per;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** World position of a point given in the bike frame of a cycle. */
  point(c: Cycle, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(x, y, z).applyQuaternion(c.quat).add(c.pos);
  }

  /** Nearest cycle the player could get on, within `reach`, or null. */
  nearest(x: number, y: number, z: number, reach: number): Cycle | null {
    let best: Cycle | null = null;
    let bd = reach * reach;
    for (const c of this.cycles) {
      if (c.state === 'ridden') continue;
      const p = c.state === 'loose' ? c.curPos : c.pos;
      if (Math.abs(p.y - y) > 1.6) continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  /** True when nothing solid stands between two points (cycles themselves do not count). */
  clearBetween(a: THREE.Vector3, b: THREE.Vector3, skip?: RAPIER.Collider | null): boolean {
    _v.subVectors(b, a);
    const len = _v.length();
    if (len < 0.05) return true;
    _v.multiplyScalar(1 / len);
    return !this.game.physics.raycast(a.x, a.y, a.z, _v.x, _v.y, _v.z, len, RAY_WORLD, skip ?? undefined);
  }
}

export { UP, X, _q2 as scratchQuat };
