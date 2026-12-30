// The poses of people with cameras, laid over the walk and idle clips after npc/crowd.ts has updated the figures:
// a phone held up at eye level (or high, after the plane; or low, when everybody looks at the picture), and what
// the ones in front of it do: a peace sign, an arm round a friend's shoulders, a hand on the hip, a wave.
//
// The phone is always worked out from the hand bone that holds it, so it cannot float.
import * as THREE from 'three';
import type { Avatar } from '../../player/avatar';
import { reach } from '../mess/pose';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _f = new THREE.Vector3();
const _p = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _up = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

/** wrist to the middle of a phone lying in the palm: along the fingers, and out of the palm */
const GRIP = 0.108;
const OFF = 0.052;

export type Stance = 'plain' | 'peaceR' | 'peaceL' | 'hip' | 'wave';

/** `f` forward, `r` to their right, `y` up, from the feet of somebody who faces `h` */
export function from(o: { x: number; y: number; z: number }, h: number, f: number, r: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  const s = Math.sin(h);
  const c = Math.cos(h);
  return out.set(o.x + s * f - c * r, o.y + y, o.z + c * f + s * r);
}

export function turn(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

interface Rec {
  base: THREE.Quaternion;
  last: THREE.Quaternion;
  used: boolean;
}
const BONES = ['Spine1', 'Neck', 'Head', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand'];

/**
 * One person's pose. The figures of far or idle people are animated at a lower rate, so on some frames the bones
 * still hold what was written here last time: those are put back first, and a pose never adds up on itself.
 */
export class Poser {
  private av: Avatar | null = null;
  private recs = new Map<string, Rec>();
  readonly eye = new THREE.Vector3();
  h = 0;
  s = 1;

  /** Start this frame's pose. `scale` = how tall the person is. */
  begin(av: Avatar, heading: number, scale: number): void {
    if (av !== this.av) {
      this.drop();
      this.av = av;
      this.recs.clear();
    }
    this.h = heading;
    this.s = scale;
    for (const n of BONES) {
      const b = av.bones.get(n);
      if (!b) continue;
      let r = this.recs.get(n);
      if (!r) this.recs.set(n, (r = { base: new THREE.Quaternion(), last: new THREE.Quaternion(), used: false }));
      if (r.used && b.quaternion.equals(r.last)) b.quaternion.copy(r.base);
      else r.base.copy(b.quaternion);
      r.used = false;
    }
    av.bones.get('RightHand')?.scale.setScalar(1);
    av.bones.get('LeftHand')?.scale.setScalar(1);
    av.root.updateMatrixWorld(true);
  }

  end(): void {
    if (!this.av) return;
    for (const n of BONES) {
      const b = this.av.bones.get(n);
      const r = this.recs.get(n);
      if (!b || !r) continue;
      r.last.copy(b.quaternion);
      r.used = true;
    }
  }

  /** The figure went back to its pool, or the person is done: leave nothing behind. */
  drop(): void {
    if (this.av)
      for (const [n, r] of this.recs) {
        const b = this.av.bones.get(n);
        if (r.used && b?.quaternion.equals(r.last)) b.quaternion.copy(r.base);
        r.used = false;
      }
    if (this.av) for (const n of ['RightHand', 'LeftHand']) this.av.bones.get(n)?.scale.setScalar(1);
    this.av = null;
  }

  /** Turn the head to look at a point in the world. */
  look(at: THREE.Vector3, w: number): void {
    const av = this.av!;
    const head = av.bones.get('Head');
    if (!head || w < 0.01) return;
    head.getWorldPosition(_a);
    const dx = at.x - _a.x;
    const dz = at.z - _a.z;
    const flat = Math.hypot(dx, dz);
    const yaw = THREE.MathUtils.clamp(flat > 0.05 ? turn(this.h, Math.atan2(dx, dz)) : 0, -1.1, 1.1);
    const pitch = THREE.MathUtils.clamp(Math.atan2(at.y - _a.y - 0.08, flat), -0.85, 1.15);
    const back = Math.max(0, pitch - 0.55) * 0.5; // looking high up, the chest leans back too
    if (back > 0) {
      const sp = av.bones.get('Spine1');
      if (sp) sp.quaternion.slerp(_q.copy(sp.quaternion).multiply(_q2.setFromEuler(_e.set(-back, 0, 0))), w);
    }
    for (const [n, k] of [['Neck', 0.42], ['Head', 0.58]] as const) av.bones.get(n)?.quaternion.slerp(_q.setFromEuler(_e.set(-(pitch - back) * k, yaw * k, 0, 'YXZ')), w);
    head.updateWorldMatrix(true, true);
  }

  /** between the eyes, now */
  eyes(): THREE.Vector3 {
    const head = this.av!.bones.get('Head');
    if (head) head.getWorldPosition(this.eye);
    return this.eye.set(this.eye.x + Math.sin(this.h) * 0.1, this.eye.y + 0.075 * this.s, this.eye.z + Math.cos(this.h) * 0.1);
  }

  /** Put a hand somewhere: the wrist at `at`, the fingers along `fingers`, the palm facing `palm` (world). */
  private hand(right: boolean, at: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3 | null, palm: THREE.Vector3 | null, w: number): void {
    const av = this.av!;
    const n = right ? 'Right' : 'Left';
    reach(av, `${n}Arm`, `${n}ForeArm`, `${n}Hand`, at, pole, w);
    const b = av.bones.get(`${n}Hand`);
    if (!b || !fingers || !palm) return;
    // at rest the fingers point along -x (right) or +x (left), palm down
    _x.copy(fingers).normalize();
    if (right) _x.negate();
    _y.copy(palm).negate();
    _y.addScaledVector(_x, -_y.dot(_x)).normalize();
    _z.crossVectors(_x, _y);
    _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    b.parent!.getWorldQuaternion(_q2).invert();
    b.quaternion.slerp(_q2.multiply(_q), w);
    b.updateWorldMatrix(true, true);
  }

  /** (their right, times `r`; down; forward, times `f`) */
  private elbow(r: number, down: number, f: number): THREE.Vector3 {
    const s = Math.sin(this.h);
    const c = Math.cos(this.h);
    return _pole.set(-c * r + s * f, -down, s * r + c * f);
  }

  /**
   * Hold the phone `dist` in front of the eyes, looking along `dir` (unit, world). Upright in the right hand with
   * the left one under it, or sideways between both hands.
   */
  phone(dir: THREE.Vector3, dist: number, wide: boolean, w: number): void {
    const s = this.s;
    const eye = this.eyes();
    _c.copy(eye).addScaledVector(dir, dist * s); // where the phone goes
    // to their right, square to the view
    _b.set(-Math.cos(this.h), 0, Math.sin(this.h));
    _b.addScaledVector(dir, -_b.dot(dir)).normalize();
    _p.copy(dir).negate(); // the palm (and the screen) towards the face
    const up = _up.crossVectors(_b, dir).normalize();
    if (up.y < 0) up.negate();
    if (wide) {
      _f.copy(_b).multiplyScalar(-0.96).addScaledVector(up, 0.28).normalize();
      _a.copy(_c).addScaledVector(_f, -GRIP).addScaledVector(_p, -OFF);
      this.hand(true, _a, this.elbow(0.9, 0.8, 0), _f, _p, w);
      _f.copy(_b).multiplyScalar(0.96).addScaledVector(up, 0.28).normalize();
      _a.copy(_c).addScaledVector(_f, -GRIP - 0.025).addScaledVector(_p, -OFF - 0.012);
      this.hand(false, _a, this.elbow(-0.9, 0.8, 0), _f, _p, w);
    } else {
      _f.copy(up).addScaledVector(_b, -0.08).normalize();
      _a.copy(_c).addScaledVector(_f, -GRIP).addScaledVector(_p, -OFF);
      this.hand(true, _a, this.elbow(0.55, 1, 0), _f, _p, w);
      _f.copy(_b).multiplyScalar(0.8).addScaledVector(up, 0.6).normalize();
      _a.copy(_c).addScaledVector(up, -0.115).addScaledVector(_b, -0.085).addScaledVector(_p, -OFF - 0.02);
      this.hand(false, _a, this.elbow(-0.55, 1, 0), _f, _p, w);
    }
  }

  /** where a phone lying in that hand is, and how it is turned (screen = +z, long side = y) */
  inHand(p: THREE.Vector3, q: THREE.Quaternion): boolean {
    const b = this.av?.bones.get('RightHand');
    if (!b) return false;
    b.getWorldPosition(p);
    b.getWorldQuaternion(_q);
    _y.set(-1, 0, 0).applyQuaternion(_q); // fingers
    _z.set(0, -1, 0).applyQuaternion(_q); // palm
    _x.crossVectors(_y, _z);
    p.addScaledVector(_y, GRIP * this.s).addScaledVector(_z, OFF);
    q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    return true;
  }

  /** The two raised fingers: at the end of a hand made into a fist. Returns false when the hand is missing. */
  peace(right: boolean, w: number, p: THREE.Vector3, q: THREE.Quaternion): boolean {
    const s = this.s;
    const o = this.av!.root.position;
    const k = right ? 1 : -1;
    from(o, this.h, 0.2 * s, k * 0.3 * s, 1.4 * s, _a);
    _f.set(0, 1, 0).addScaledVector(from(ZERO, this.h, 0, -k, 0, _b), 0.12).normalize();
    from(ZERO, this.h, 1, 0, 0, _p);
    this.hand(right, _a, this.elbow(k * 0.5, 1, -0.1), _f, _p, w);
    const b = this.av!.bones.get(right ? 'RightHand' : 'LeftHand');
    if (!b) return false;
    b.scale.set(1 - 0.42 * w, 1 + 0.35 * w, 1 - 0.08 * w);
    b.getWorldPosition(p);
    b.parent!.getWorldQuaternion(_q).multiply(b.quaternion);
    _y.set(right ? -1 : 1, 0, 0).applyQuaternion(_q);
    _z.set(0, -1, 0).applyQuaternion(_q);
    _x.crossVectors(_y, _z);
    p.addScaledVector(_y, 0.086 * s);
    q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    return w > 0.6;
  }

  /** An arm behind a friend who stands beside them, the hand on the far shoulder. */
  shoulder(friend: { x: number; y: number; z: number }, tall: number, w: number): void {
    const o = this.av!.root.position;
    const side = (friend.x - o.x) * -Math.cos(this.h) + (friend.z - o.z) * Math.sin(this.h); // + = on the right
    const k = side > 0 ? 1 : -1;
    from(friend, this.h, -0.045, k * 0.09, 1.475 * tall, _a);
    from(ZERO, this.h, 0.55, k * 0.75, -0.45, _f);
    this.hand(k > 0, _a, this.elbow(k * 0.35, 0.25, -1), _f, _p.set(0, -1, 0), w);
  }

  hip(right: boolean, w: number): void {
    const k = right ? 1 : -1;
    const s = this.s;
    from(this.av!.root.position, this.h, 0.045 * s, k * 0.2 * s, 1.035 * s, _a);
    from(ZERO, this.h, 0.55, -k * 0.35, -0.7, _f);
    from(ZERO, this.h, 0.1, -k, 0, _p);
    this.hand(right, _a, this.elbow(k, 0.05, -0.45), _f, _p, w);
  }

  wave(right: boolean, t: number, w: number): void {
    const k = right ? 1 : -1;
    const s = this.s;
    from(this.av!.root.position, this.h, 0.08 * s, k * (0.33 + 0.05 * Math.sin(t * 7)) * s, 1.76 * s, _a);
    from(ZERO, this.h, 0.1, k * 0.25 * Math.sin(t * 7), 1, _f);
    from(ZERO, this.h, 1, 0, 0, _p);
    this.hand(right, _a, this.elbow(k, 0.7, 0.2), _f, _p, w);
  }
}
const ZERO = { x: 0, y: 0, z: 0 };
