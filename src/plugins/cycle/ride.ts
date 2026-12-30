// The ride. A single-track model stepped at the fixed 60 Hz, carried by the player's own character controller,
// so walls, kerbs, stairs and the campus boundary hold a cycle exactly as they hold a walker.
//
//   along the cycle:  legs (a force that fades as the cadence reaches what the rider likes, limited by power,
//                     with a short burst away from rest), gravity along the slope under the two wheels, rolling
//                     resistance by surface, air drag, and two brakes whose grip depends on the load each wheel
//                     carries at that moment (braking throws the weight onto the front wheel)
//   across it:        the handlebar turns the front wheel, the turn radius follows from the wheelbase, the
//                     steering lock shrinks with speed so that the sideways pull stays inside what the tyres
//                     hold on this surface in this weather; ask more of the back tyre than it has (brake hard in
//                     a wet corner) and the tail steps out
//   up and down:      a hop, gravity, the controller's snap to ground; the wheels are probed separately, so the
//                     cycle pitches over kerbs and bumps down stairs
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { G_BOUNDARY, G_DYNAMIC, G_NPC, G_WORLD, groups, RAPIER } from '../../physics/physics';
import * as S from './spec';

export interface Controls {
  /** 0..1 on the pedals */
  pedal: number;
  /** 0..1 pulling back: the ordinary brake, and walking it backwards once stopped */
  back: number;
  /** -1 (left) .. +1 (right) */
  steer: number;
  /** both levers pulled as hard as they go */
  hard: boolean;
  sprint: boolean;
  hop: boolean;
}

export type CrashKind = 'wall' | 'slide' | 'fall' | 'person';

export interface Crash {
  kind: CrashKind;
  /** speed into the obstacle, m/s */
  impact: number;
  /** horizontal normal of what was hit (points back at the rider); zero for a slide or a fall */
  nx: number;
  nz: number;
}

const SOLID = groups(0xffff, G_WORLD);
const EDGE = groups(0xffff, G_BOUNDARY);
const LOOSE = groups(0xffff, G_DYNAMIC);
const _d = new THREE.Vector3();
const _moved = new THREE.Vector3();
const _n = new THREE.Vector3();
const _imp = { x: 0, y: 0, z: 0 };
const IDENT = { x: 0, y: 0, z: 0, w: 1 };
const clamp = THREE.MathUtils.clamp;

export function angDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Ride {
  /** speed along the direction of travel, m/s (negative: walked backwards) */
  v = 0;
  /** direction of travel and where the cycle points (they differ while the tail slides) */
  course = 0;
  heading = 0;
  /** tail-out angle, radians */
  slide = 0;
  /** handlebar, radians, + = left */
  steer = 0;
  /** lean, radians, + = left */
  lean = 0;
  private leanV = 0;
  /** nose-up pitch from the ground under the two wheels */
  pitch = 0;
  /** vertical speed (hop, drops) */
  vy = 0;
  grounded = true;
  airTime = 0;
  /** what is left of the burst the legs have away from rest, 0..1 */
  reserve = 1;
  crankAngle = 0;
  crankRate = 0;
  spinF = 0;
  spinR = 0;
  /** true while the legs are pushing */
  pedalling = false;
  /** how hard the rider is working, 0..1 (1 = out of the saddle) */
  effort = 0;
  /** 0..1: brake levers */
  braking = 0;
  /** the back wheel is locked and sliding */
  skidding = 0;
  /** the left foot is on the ground */
  footDown = 1;
  /** a bump just now, 0..1, decays */
  jolt = 0;
  /** suspension-less cycle: the frame's vertical shake in metres */
  shake = 0;
  surface: S.Surface = 'asphalt';
  /** grip of the ground under the tyres right now */
  mu = 0.8;
  /** speed actually achieved last step */
  speed = 0;
  /** metres ridden since getting on */
  distance = 0;
  /** yaw rate from steering, rad/s */
  yawRate = 0;
  /** slope under the wheels, radians (+ = uphill) */
  slope = 0;
  /** seconds stopped with the brake held, before the rider starts to paddle backwards */
  private stopped = 0;
  private lastDy = 0;
  private step = 0;
  private hitCool = 0;
  /** ground height under the front wheel at the last step it was free to roll */
  private frontY: number | null = null;
  /** height the front wheel has gained on steep ground lately (fades once it is off it): tells stairs from a kerb */
  private risen = 0;
  /** metres ridden down steep steps since the last thump, and 1 while bumping down them (fades) */
  private stairRun = 0;
  stairs = 0;
  /** steps in a row that the body got less far than it should with nothing in front of it */
  private stall = 0;
  /** the front wheel is at the campus edge */
  atEdge = false;
  /** somebody was ridden into this step (their collider), for the plugin to make them complain */
  bumped: RAPIER.Collider | null = null;
  /** things knocked this step: loudest, 0..1 */
  knocked = 0;
  private ball = new RAPIER.Ball(0.36);
  private found: RAPIER.RigidBody[] = [];
  private note = (col: RAPIER.Collider): boolean => {
    const b = col.parent();
    if (b && this.found.length < 8 && !this.found.includes(b)) this.found.push(b);
    return true;
  };
  /** previous values, for drawing between steps */
  readonly prev = { heading: 0, lean: 0, pitch: 0, steer: 0, shake: 0 };

  constructor(private game: Game) {}

  reset(heading: number): void {
    this.v = 0;
    this.course = this.heading = heading;
    this.slide = this.steer = this.lean = this.leanV = this.pitch = this.vy = 0;
    this.grounded = true;
    this.airTime = 0;
    this.reserve = 1;
    this.crankRate = 0;
    this.pedalling = false;
    this.effort = this.braking = this.skidding = this.jolt = this.shake = 0;
    this.footDown = 1;
    this.speed = this.distance = this.yawRate = this.slope = this.stopped = this.lastDy = 0;
    this.bumped = null;
    this.knocked = 0;
    this.frontY = null;
    this.risen = 0;
    this.stall = 0;
    this.stairRun = 0;
    this.stairs = 0;
    this.atEdge = false;
    this.remember();
  }

  private remember(): void {
    const p = this.prev;
    p.heading = this.heading;
    p.lean = this.lean;
    p.pitch = this.pitch;
    p.steer = this.steer;
    p.shake = this.shake;
  }

  /** Ground under a wheel. (A ray that falls exactly on the seam between two ground triangles can miss: look again beside it.) */
  private ground(x: number, y: number, z: number): number | null {
    const p = this.game.physics;
    return p.groundBelow(x, y, z, 1.7) ?? p.groundBelow(x + 0.031, y, z + 0.017, 1.7);
  }

  /** a repeatable wobble in -1..1 */
  private noise(f: number): number {
    const t = this.step / 60;
    return Math.sin(t * f) * 0.6 + Math.sin(t * f * 2.31 + 1.7) * 0.4;
  }

  /**
   * One 60 Hz step. Moves the player's body. Returns a crash if this step ended in one.
   */
  update(dt: number, c: Controls): Crash | null {
    const g = this.game;
    const player = g.player;
    const body = player.body;
    const pos = body.position;
    this.remember();
    this.step++;
    this.bumped = null;
    this.knocked = 0;
    this.hitCool -= dt;
    if (!Number.isFinite(this.v + this.course + this.slide + this.vy + pos.x + pos.y + pos.z)) {
      // never let one bad number travel: stop, and stand where it was last safe
      const s = g.boundary.lastSafe;
      this.reset(Number.isFinite(this.heading) ? this.heading : 0);
      player.respawnAt(s.x, s.y + 0.05, s.z);
      return null;
    }

    // ---- the ground under the tyres
    const indoor = g.heroes.currentZone !== null;
    this.surface = indoor ? 'paver' : (g.terrain.surfaceAt(pos.x, pos.z) as S.Surface);
    const gr = S.GROUND[this.surface] ?? S.GROUND.soil;
    const wet = indoor ? 0 : clamp(g.env.wetness, 0, 1);
    const mu = gr.dry + (gr.wet - gr.dry) * wet;
    this.mu = mu;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    let slope = 0;
    let frontY: number | null = null;
    if (this.grounded) {
      const yf = this.ground(pos.x + fx * S.AXLE_F, pos.y + 0.75, pos.z + fz * S.AXLE_F);
      const yr = this.ground(pos.x + fx * S.AXLE_R, pos.y + 0.75, pos.z + fz * S.AXLE_R);
      frontY = yf;
      if (yf !== null && yr !== null) slope = clamp(Math.atan2(yf - yr, S.WHEELBASE), -0.6, 0.6);
      else if (yf === null && yr !== null) slope = -0.25; // the front wheel is over an edge
      else if (yr === null && yf !== null) slope = 0.25;
    } else slope = this.pitch * 0.98;
    this.slope = slope;
    this.pitch += (slope - this.pitch) * Math.min(1, dt * (this.grounded ? 16 : 3));
    const sinS = Math.sin(slope);
    const cosS = Math.cos(slope);

    // ---- along the cycle
    let v = this.v;
    const moving = Math.abs(v) > 0.05;
    const dir = v >= 0 ? 1 : -1;
    const weight = S.MASS * S.G * cosS;
    const roll = weight * gr.roll * (1 + 0.3 * wet);
    const drag = S.DRAG * v * v;
    const grade = -S.MASS * S.G * sinS; // + pushes forward (downhill)

    // brakes: what the levers ask for
    const hard = c.hard;
    const lever = hard ? 1 : v > 0.3 ? c.back : 0;
    this.braking += (lever - this.braking) * Math.min(1, dt * 14);
    const pad = 1 - 0.5 * wet; // rod brakes on wet steel rims
    let askF = S.MASS * S.G * (hard ? 0.31 : 0.27 * c.back) * pad * (this.braking > 0.02 ? Math.min(1, this.braking + 0.25) : 0);
    let askR = S.MASS * S.G * (hard ? 0.3 : 0.15 * c.back) * pad * (this.braking > 0.02 ? Math.min(1, this.braking + 0.25) : 0);
    if (!this.grounded || Math.abs(v) < 0.02) askF = askR = 0;

    // legs
    let drive = 0;
    let pedalling = false;
    const want = clamp(c.pedal, 0, 1);
    const vt = (c.sprint ? S.SPRINT : S.CRUISE) * want;
    const sustained = c.sprint ? S.POWER_SPRINT : S.POWER_CRUISE;
    if (want > 0.05 && this.grounded && v > -0.3 && lever < 0.1) {
      const need = S.MASS * 1.7 * (vt - v) + roll + drag - grade;
      const power = sustained + (S.POWER_BURST - sustained) * this.reserve * this.reserve;
      const spin = clamp((S.SPIN_OUT - v) / 2, 0, 1);
      const avail = Math.min(S.PUSH_MAX, power / Math.max(v, 0.7)) * spin;
      drive = clamp(need, 0, avail);
      pedalling = need > 4 && spin > 0;
      const used = drive * Math.max(v, 0);
      if (used > sustained) this.reserve = Math.max(0, this.reserve - (dt * (used - sustained)) / (S.POWER_BURST - sustained) / 4.5);
      else if (used < sustained * 0.85) this.reserve = Math.min(1, this.reserve + dt / 8);
      this.effort += (clamp(drive / 150, 0, 1) * (v < 3.2 || c.sprint ? 1 : 0.4) - this.effort) * Math.min(1, dt * 3);
    } else {
      this.reserve = Math.min(1, this.reserve + dt / 6);
      this.effort += (0 - this.effort) * Math.min(1, dt * 4);
    }
    this.pedalling = pedalling;

    // the load on each wheel: braking (and a downhill) throw the weight forward
    const lf = S.WHEELBASE - S.COM_REAR;
    let decel = (askF + askR) / S.MASS;
    let nf = 0;
    let nr = 0;
    let fF = 0;
    let fR = 0;
    let locked = false;
    for (let i = 0; i < 5; i++) {
      const shift = (decel * dir - S.G * sinS) * S.COM_H; // moment that loads the front wheel
      nf = clamp((S.MASS * (S.G * cosS * S.COM_REAR + shift)) / S.WHEELBASE, 0, weight);
      nr = Math.max(0, weight - nf);
      // the rider eases the front lever before the back wheel leaves the ground
      const tip = Math.max(0, (S.G * cosS * lf * 0.86 + S.G * sinS * S.COM_H) / S.COM_H) * S.MASS;
      fF = Math.min(askF, mu * nf, tip);
      locked = askR > mu * nr * 0.98 && hard && v > 0.8;
      fR = locked ? 0.8 * mu * nr : Math.min(askR, 0.9 * mu * nr);
      decel += ((fF + fR) / S.MASS - decel) * 0.6;
    }
    // the back tyre also has to drive: it spins on wet grass
    if (drive > mu * nr) drive = mu * nr;
    this.skidding += ((locked ? 1 : 0) - this.skidding) * Math.min(1, dt * 12);

    // ---- across the cycle
    const speedAbs = Math.abs(v);
    const hold = Math.min(4.3, 0.78 * mu * S.G); // sideways pull the rider will ask of the tyres
    const lock = speedAbs > 0.6 ? Math.min(0.62, Math.atan((S.WHEELBASE * hold) / (speedAbs * speedAbs))) : 0.62;
    let target = -clamp(c.steer, -1, 1) * lock;
    // rough ground and a loose headset: the bar shakes at speed, and weaves when the rider crawls
    const rough = gr.rough * clamp(speedAbs / 6, 0, 1.3);
    if (this.grounded && speedAbs > 0.3) {
      target += rough * 0.05 * this.noise(21) * Math.min(1, lock * 6);
      if (speedAbs < 2.2 && pedalling) target += (1 - speedAbs / 2.2) * 0.09 * this.noise(5.5);
    }
    const rate = 4.4 / (1 + speedAbs * 0.3);
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    let yaw = this.grounded ? (v * Math.tan(this.steer)) / S.WHEELBASE : 0;
    // more turn than the ground gives: the front pushes wide
    const pull = Math.abs(v * yaw);
    let scrub = 0;
    if (pull > mu * S.G && speedAbs > 0.5) {
      yaw *= (mu * S.G) / pull;
      scrub += (pull - mu * S.G) * 0.25;
    }
    // the back tyre: sideways pull and braking share one grip
    const sideR = (nr / S.G) * Math.abs(v * yaw);
    const longR = Math.max(fR, drive);
    const asked = Math.hypot(sideR, longR);
    const have = mu * nr;
    let slideRate = 0;
    if (this.grounded && asked > have && speedAbs > 1.6 && (locked || asked > have * 1.12)) {
      const over = 1 - have / asked;
      const way = Math.abs(yaw) > 0.04 ? Math.sign(yaw) : Math.abs(this.slide) > 0.01 ? Math.sign(this.slide) : 0;
      slideRate = way * over * (locked ? 3.4 : 1.6) * (0.5 + Math.min(1, Math.abs(yaw)));
      yaw *= 0.55 + 0.45 * (have / asked);
    }
    if (slideRate !== 0) this.slide += slideRate * dt;
    else this.slide -= this.slide * Math.min(1, dt * (this.grounded ? 5.5 : 0.5));
    if (Math.abs(this.slide) > 0.02) scrub += mu * S.G * Math.sin(Math.min(1.2, Math.abs(this.slide))) * 0.7;
    this.yawRate = yaw;
    this.course += yaw * dt + (this.grounded ? rough * 0.012 * this.noise(13) * dt * 60 * 0.06 : 0);
    this.heading = this.course + this.slide;

    // ---- integrate the speed
    if (this.grounded) {
      const resist = roll + drag + fF + fR + scrub * S.MASS;
      let a = (drive + grade) / S.MASS;
      const hold0 = !moving && want < 0.05 && !(c.back > 0.3);
      if (hold0) {
        // stopped with a foot down: it stays where it is, on any slope
        v = 0;
        a = 0;
      } else if (moving || Math.abs(drive + grade) > roll) {
        const before = v;
        v += a * dt;
        const s = v !== 0 ? Math.sign(v) : dir;
        v -= s * (resist / S.MASS) * dt;
        // brakes and friction stop a wheel, they never turn it round
        if ((before > 0 && v < 0 && drive + grade <= roll + fF + fR) || (before < 0 && v > 0 && grade <= roll)) v = 0;
        if (before === 0 && Math.sign(v) !== Math.sign(drive + grade)) v = 0;
      }
      // stopped and still pulling back: paddle it backwards with the feet
      if (Math.abs(v) < 0.3 && c.back > 0.3 && !hard) {
        this.stopped += dt;
        if (this.stopped > 0.3) v += (-1.15 * c.back - v) * Math.min(1, dt * 4);
      } else this.stopped = 0;
      if (hard && Math.abs(v) < 0.25) v = 0;
    } else v -= Math.sign(v) * (drag / S.MASS) * dt;
    v = clamp(v, -2, 16);

    // ---- up and down
    let hopped = false;
    if (this.grounded) {
      this.airTime = 0;
      if (this.vy < 0) this.vy = 0;
      if (c.hop && Math.abs(v) < 14) {
        this.vy = S.HOP + Math.min(1.2, speedAbs * 0.12);
        hopped = true;
        g.events.emit('jump', {});
      }
    } else this.airTime += dt;
    this.vy = Math.max(-55, this.vy - 19.6 * dt);

    // ---- what is in the way of the front wheel (the body is only a capsule at the saddle)
    const cx = Math.sin(this.course);
    const cz = Math.cos(this.course);
    let advance = v * dt;
    let crash: Crash | null = null;
    this.atEdge = false;
    // What the front wheel will not go up: a step taller than it rolls over (a high kerb), and a flight of
    // stairs. Stairs are steep ramps to the physics, so they are told by their steepness: more than a hand's
    // height gained on ground steeper than one in three, and the wheel stops there (or the rider goes over it).
    if (this.grounded && frontY !== null) {
      const jump = this.frontY !== null ? frontY - this.frontY : 0;
      const steep = jump > 0.006 && jump > Math.abs(advance) * S.STAIR_GRADE;
      if (!steep) this.risen = Math.max(0, this.risen - Math.abs(advance) * 0.25);
      if (v > 0.2 && (jump > S.STEP_UP + 0.015 || (steep && this.risen + jump > S.STAIR_RISE))) {
        if (v > S.CRASH_SPEED) crash = { kind: 'wall', impact: v, nx: -cx, nz: -cz };
        else {
          if (v > 1 && this.hitCool <= 0) {
            this.hitCool = 0.5;
            this.jolt = Math.max(this.jolt, 0.5);
            this.knocked = Math.max(this.knocked, 0.3);
          }
          v = 0;
          advance = 0;
        }
      } else {
        if (steep) this.risen += jump;
        this.frontY = frontY;
      }
    } else if (!this.grounded) {
      this.frontY = null;
      this.risen = 0;
    }
    if (v > 0.2 && !crash) {
      const reach = S.AXLE_F + S.WHEEL_R - 0.02;
      // the campus edge is not something to crash into: the rider slows and stops short of it
      const stop = (v * v) / 11 + 0.5;
      const edge = g.physics.raycast(pos.x, pos.y + 0.6, pos.z, fx, 0, fz, reach + stop, EDGE, body.collider);
      if (edge) {
        const room = Math.max(0, edge.toi - reach - 0.15);
        const vmax = Math.sqrt(11 * room);
        if (v > vmax) {
          v = Math.max(vmax, v - 9 * dt);
          this.braking = Math.max(this.braking, 0.8);
        }
        advance = Math.min(advance, room, v * dt);
        if (room < 0.4) this.atEdge = true;
      }
      const look = reach + advance + 0.04;
      // what the front of the cycle meets: the wheel in the middle, the ends of the handlebar to either side
      let hitToi = Infinity;
      let bar = false;
      let hnx = 0;
      let hnz = 0;
      const lx = fz;
      const lz = -fx;
      for (let k = 0; k < 6; k++) {
        const side = k < 2 ? 0 : k < 4 ? 0.21 : -0.21;
        const h = k % 2 ? 0.92 : 0.4;
        if (side !== 0 && h < 0.5) continue; // the bar is up high; down low there is only the wheel
        const hit = g.physics.raycast(pos.x + lx * side, pos.y + h, pos.z + lz * side, fx, 0, fz, look - (side !== 0 ? 0.42 : 0), SOLID, body.collider);
        if (!hit || Math.abs(hit.ny) > 0.55) continue;
        const nl = Math.hypot(hit.nx, hit.nz) || 1;
        if (-(cx * hit.nx + cz * hit.nz) / nl <= 0.05) continue;
        const toi = hit.toi + (side !== 0 ? 0.42 : 0);
        if (toi < hitToi) {
          hitToi = toi;
          hnx = hit.nx / nl;
          hnz = hit.nz / nl;
          bar = side !== 0;
        }
      }
      if (hitToi < Infinity) {
        const nx = hnx;
        const nz = hnz;
        const into = -(cx * nx + cz * nz);
        // the end of a handlebar hooks whatever it meets, at almost any angle
        const impact = v * (bar ? Math.sqrt(into) : into);
        if (impact > S.CRASH_SPEED) crash = { kind: 'wall', impact, nx, nz };
        else {
          // against it: no further, and it glances off along the wall
          advance = Math.min(advance, Math.max(0, hitToi - reach));
          const tx = -nz;
          const tz = nx;
          const along = cx * tx + cz * tz;
          const want2 = Math.atan2(tx * Math.sign(along || 1), tz * Math.sign(along || 1));
          this.course += clamp(angDiff(this.course, want2), -2.6 * dt, 2.6 * dt) * Math.min(1, into * 2 + 0.3);
          v = Math.min(v, Math.max(0.5, v * (1 - into * 0.12)));
          if (into > 0.85) v = Math.min(v, Math.max(0, hitToi - reach) / dt + 0.4);
          if (impact > 1.2 && this.hitCool <= 0) {
            this.hitCool = 0.5;
            this.jolt = Math.max(this.jolt, Math.min(1, impact / S.CRASH_SPEED));
            this.knocked = Math.max(this.knocked, 0.4);
          }
        }
      }
      // loose things in front of the wheel are knocked on ahead (chairs, buckets, balls, another cycle)
      if (!crash && v > 1.2) {
        const bx = pos.x + fx * (S.AXLE_F + 0.05);
        const bz = pos.z + fz * (S.AXLE_F + 0.05);
        let lost = 0;
        _d.set(bx, pos.y + 0.4, bz);
        // (bodies may not be touched inside the query: note them, then push)
        const found = this.found;
        found.length = 0;
        g.physics.world.intersectionsWithShape(_d, IDENT, this.ball, this.note, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, LOOSE);
        for (let i = 0; i < found.length; i++) {
          const b = found[i];
          if (!b.isDynamic()) continue;
          const lv = b.linvel();
          const closing = v * 1.15 - (lv.x * cx + lv.z * cz);
          if (closing <= 0.3) continue;
          const m = Math.min(b.mass(), 30);
          _imp.x = cx * closing * m;
          _imp.y = (0.9 + closing * 0.16) * m;
          _imp.z = cz * closing * m;
          b.applyImpulse(_imp, true);
          const t = b.translation();
          // off-centre: it spins away to the side it was hit on
          const off = (t.x - bx) * cz - (t.z - bz) * cx;
          _imp.x = 0;
          _imp.y = Math.sign(off || 1) * closing * m * 0.05;
          _imp.z = 0;
          b.applyTorqueImpulse(_imp, true);
          lost += (m * closing) / S.MASS;
          this.knocked = Math.max(this.knocked, Math.min(1, closing / 7));
        }
        found.length = 0;
        if (lost > 0) v = Math.max(v * 0.35, v - lost * 0.8);
      }
    }
    if (crash) {
      this.v = v;
      return crash;
    }

    // ---- move the body
    const wasGrounded = this.grounded;
    const fall = -this.vy;
    _d.set(cx * advance, this.vy * dt, cz * advance);
    const y0 = pos.y;
    body.move(_d, !hopped && this.vy <= 0.01, _moved);
    this.grounded = body.grounded && !hopped;
    const got = (_moved.x * cx + _moved.z * cz) / dt;
    const travelled = Math.hypot(_moved.x, _moved.z);
    this.distance += travelled;
    this.speed = travelled / dt;
    if (!this.grounded && _moved.y / dt < this.vy - 0.5 && this.vy > 0) this.vy = 0;

    // ---- what the capsule ran into
    if (v > 0.6 && got < v - 0.35) {
      const ctl = body.controller;
      const n = ctl.numComputedCollisions();
      let wall = false;
      let person: RAPIER.Collider | null = null;
      let loose = false;
      let edgeHit = false;
      let best = 0;
      for (let i = 0; i < n; i++) {
        const col = ctl.computedCollision(i);
        if (!col || !col.collider) continue;
        if (Math.abs(col.normal1.y) > 0.6) continue;
        const member = col.collider.collisionGroups() >>> 16;
        const nl = Math.hypot(col.normal1.x, col.normal1.z) || 1;
        const into = -(cx * col.normal1.x + cz * col.normal1.z) / nl;
        if (member & G_DYNAMIC) {
          loose = true;
          continue;
        }
        if (member & G_BOUNDARY) {
          this.atEdge = true;
          edgeHit = true;
        }
        if (into > best) {
          best = into;
          _n.set(col.normal1.x / nl, 0, col.normal1.z / nl);
          wall = true;
          person = member & G_NPC ? col.collider : null;
        }
      }
      if (wall) {
        const impact = v * best;
        if (person) this.bumped = person;
        if (impact > S.CRASH_SPEED * 0.72 && !edgeHit) {
          this.v = Math.max(0, got);
          return { kind: person ? 'person' : 'wall', impact, nx: _n.x, nz: _n.z };
        }
        // slid along it: follow where the body actually went
        if (travelled > 0.002) this.course += clamp(angDiff(this.course, Math.atan2(_moved.x, _moved.z)), -3 * dt, 3 * dt);
        v = Math.max(0, Math.min(v, got + 0.2));
        if (impact > 1 && this.hitCool <= 0) {
          this.hitCool = 0.5;
          this.jolt = Math.max(this.jolt, Math.min(1, impact / S.CRASH_SPEED));
          this.knocked = Math.max(this.knocked, 0.35);
        }
      } else if (loose) v = Math.max(got, v * 0.6);
      else if (++this.stall > 3) v = Math.max(0, Math.min(v, got + 0.5)); // a bank too steep to ride (one short step, as off the edge of a stair, is nothing)
    } else {
      this.stall = 0;
      if (v < -0.2 && got > v + 0.3) v = Math.min(0, got);
    }

    // ---- bumps: a step in the ground is felt at once (no suspension on a roadster)
    const dy = pos.y - y0;
    if (this.grounded && wasGrounded) {
      const kick = Math.abs(dy - this.lastDy);
      if (kick > 0.018 && speedAbs > 0.8) {
        const k = Math.min(1, kick / 0.12);
        this.jolt = Math.max(this.jolt, k);
        this.shake += (dy > this.lastDy ? 1 : -1) * Math.min(0.05, kick * 0.35);
        v *= 1 - 0.035 * k;
      }
    }
    this.lastDy = this.grounded ? dy : 0;
    // down a flight of stairs: one thump for every step of it
    if (this.grounded && wasGrounded && travelled > 0.004 && dy < -travelled * S.STAIR_GRADE) {
      this.stairRun += travelled;
      if (this.stairRun > 0.3) {
        this.stairRun -= 0.3;
        this.jolt = Math.max(this.jolt, 0.85);
        this.shake -= 0.035;
        this.stairs = 1;
        v *= 0.965;
      }
    } else {
      this.stairRun = Math.max(0, this.stairRun - travelled * 0.5);
      this.stairs = Math.max(0, this.stairs - dt * 4);
    }
    if (this.grounded && !wasGrounded) {
      if (this.airTime > 0.18) {
        g.events.emit('land', { speed: fall });
        this.jolt = Math.max(this.jolt, Math.min(1, fall / 7));
        this.shake -= Math.min(0.06, fall * 0.008);
      }
      if (fall > 9.2) {
        this.v = v;
        return { kind: 'fall', impact: fall, nx: 0, nz: 0 };
      }
    }
    this.jolt = Math.max(0, this.jolt - dt * 3.2);
    // pavers buzz, grass and soil shake
    const buzz = this.grounded ? gr.rough * clamp(speedAbs / 5, 0, 1) : 0;
    this.shake += (buzz * 0.006 * this.noise(this.surface === 'paver' ? 61 : 33) - this.shake) * Math.min(1, dt * 22);

    // ---- the tail went all the way round
    if (Math.abs(this.slide) > 0.82 && speedAbs > 2) {
      this.v = v;
      return { kind: 'slide', impact: speedAbs, nx: 0, nz: 0 };
    }

    // ---- lean: into the turn by what the speed and the radius ask; a foot down when stopped
    this.v = v;
    const still = Math.abs(v) < 0.35 && this.grounded;
    this.footDown += ((still ? 1 : 0) - this.footDown) * Math.min(1, dt * (still ? 7 : 9));
    const leanT = clamp(Math.atan((v * yaw) / S.G), -0.6, 0.6) + this.footDown * 0.085 + this.slide * 0.35 + this.effort * 0.07 * Math.sin(this.crankAngle);
    this.leanV += ((leanT - this.lean) * 70 - this.leanV * 14) * dt;
    this.lean += this.leanV * dt;

    // ---- wheels and cranks turn at the true rate
    const roll2 = (got * dt) / S.WHEEL_R;
    this.spinF += roll2;
    this.spinR += locked ? 0 : roll2;
    const cr = pedalling ? (Math.max(v, 0.4) / S.DEVELOPMENT) * Math.PI * 2 : v < -0.1 ? (v / S.DEVELOPMENT) * Math.PI * 2 : 0;
    this.crankRate += (cr - this.crankRate) * Math.min(1, dt * (pedalling ? 9 : 5));
    // coasting: the cranks come to rest level
    if (!pedalling && Math.abs(this.crankRate) < 0.6 && !still) {
      const level = Math.PI / 2;
      const rest = Math.round((this.crankAngle - level) / Math.PI) * Math.PI + level;
      this.crankAngle += (rest - this.crankAngle) * Math.min(1, dt * 5);
    }
    this.crankAngle += this.crankRate * dt;

    // ---- the player follows
    player.heading = this.heading;
    player.velocity.set(cx * v, this.vy, cz * v);
    player.speed = this.speed;
    if (pos.y < -30) player.respawnAt(player.spawn.x, player.spawn.y, player.spawn.z);
    return null;
  }
}
