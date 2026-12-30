// The rider's body on the cycle, laid over the idle clip after Player.update has written the bones for this
// frame (the same way sitting and carrying are done). Nothing is animated by a clip: the hips sit on the
// saddle, the feet are put on the pedals where the cranks really are, the hands on the grips where the
// handlebar really is, and two-bone reaches find the knees and elbows.
import * as THREE from 'three';
import type { Avatar } from '../../player/avatar';
import { steerMatrix } from './fleet';
import * as S from './spec';

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const dir = new THREE.Vector3();
const bow = new THREE.Vector3();
const goal = new THREE.Vector3();
const pole = new THREE.Vector3();
const tmp = new THREE.Vector3();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const e = new THREE.Euler();
const m = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0);

/** Turn a bone so that the world direction `from` comes to point along `to`. */
function aim(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, w: number): void {
  q.setFromUnitVectors(from.normalize(), to.normalize()).multiply(bone.getWorldQuaternion(q2));
  q.premultiply(bone.parent!.getWorldQuaternion(q2).invert());
  bone.quaternion.slerp(q, w);
  bone.updateWorldMatrix(false, true);
}

/** Reach: the end of a two-bone limb goes to `target` (world), the middle joint is pushed towards `hint`. */
function reach(av: Avatar, upper: string, lower: string, end: string, target: THREE.Vector3, hint: THREE.Vector3, w: number): void {
  const up = av.bones.get(upper);
  const lo = av.bones.get(lower);
  const tip = av.bones.get(end);
  if (!up || !lo || !tip || w < 0.01) return;
  up.getWorldPosition(a);
  lo.getWorldPosition(b);
  tip.getWorldPosition(c);
  const l1 = a.distanceTo(b);
  const l2 = b.distanceTo(c);
  dir.copy(target).sub(a);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.004);
  dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  bow.copy(hint).addScaledVector(dir, -hint.dot(dir));
  if (bow.lengthSq() < 1e-6) bow.set(0, 1, 0);
  bow.normalize();
  const tx = a.x + dir.x * d;
  const ty = a.y + dir.y * d;
  const tz = a.z + dir.z * d;
  bow.multiplyScalar(off).addScaledVector(dir, along);
  aim(up, b.sub(a), bow, w);
  lo.getWorldPosition(b);
  tip.getWorldPosition(c);
  aim(lo, c.sub(b), bow.set(tx, ty, tz).sub(b), w);
}

/** Give a bone a rotation in the world (blended by w). */
function face(bone: THREE.Object3D | undefined, world: THREE.Quaternion, w: number): void {
  if (!bone || !bone.parent) return;
  q.copy(bone.parent.getWorldQuaternion(q2).invert()).multiply(world);
  bone.quaternion.slerp(q, w);
  bone.updateWorldMatrix(false, true);
}

/** A turn added to whatever the clip left in a bone. */
function bend(av: Avatar, name: string, x: number, y: number, z: number, w = 1): void {
  const bone = av.bones.get(name);
  if (!bone) return;
  q.setFromEuler(e.set(x, y, z, 'XYZ')).premultiply(bone.quaternion);
  bone.quaternion.slerp(q, w);
}

export interface RidePose {
  /** ground point of the cycle and its attitude */
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  steer: number;
  crank: number;
  /** 0..1 */
  footDown: number;
  effort: number;
  braking: number;
  /** lean of the cycle, for the head to stay level */
  lean: number;
  /** shake of the frame, metres */
  shake: number;
}

/** Sit the avatar on the cycle. `w` blends in from standing (getting on). */
export function poseRider(av: Avatar, p: RidePose, w: number): void {
  const root = av.root;
  // out of the saddle when working hard
  const stand = p.effort * (1 - p.footDown);
  root.quaternion.copy(p.quat);
  root.position.copy(p.pos);
  root.updateWorldMatrix(true, true);
  const hips = av.bones.get('Hips');
  if (!hips) return;
  // hips over the saddle (a hand above it: the saddle top is where the seat of the shorts is)
  goal.set(0.012 * p.footDown, S.SADDLE_Y + 0.088 + stand * 0.1 + p.shake * 0.5, S.SADDLE_Z + 0.075 + stand * 0.11).applyQuaternion(p.quat).add(p.pos);
  hips.getWorldPosition(a);
  root.position.x += (goal.x - a.x) * w;
  root.position.y += (goal.y - a.y) * w;
  root.position.z += (goal.z - a.z) * w;
  // upright roadster back: a little forward from the hips, more when pushing or braking
  const fwd = 0.17 + stand * 0.2 + p.braking * 0.08;
  bend(av, 'Spine', fwd * w, 0, 0);
  bend(av, 'Spine1', fwd * 0.6 * w, 0, 0);
  bend(av, 'Spine2', fwd * 0.3 * w, 0, 0);
  // the head stays level and looks into the turn
  bend(av, 'Neck', -fwd * 0.9 * w, p.steer * 0.35 * w, p.lean * 0.45 * w);
  bend(av, 'Head', -fwd * 0.5 * w, p.steer * 0.4 * w, p.lean * 0.25 * w);
  root.updateWorldMatrix(true, true);

  // ---- feet on the pedals (the right crank hangs down at angle 0)
  const sin = Math.sin(p.crank);
  const cos = Math.cos(p.crank);
  for (const side of [1, -1]) {
    const left = side > 0;
    const n = left ? 'Left' : 'Right';
    // pedal spindle in the bike frame; the ankle rides above and behind the ball of the foot
    const py = S.BB_Y + side * S.CRANK * cos;
    const pz = S.BB_Z + side * S.CRANK * sin;
    goal.set(side * (S.PEDAL_X + 0.005), py + 0.105, pz - 0.075).applyQuaternion(p.quat).add(p.pos);
    if (left && p.footDown > 0.01) {
      // the left foot goes to the ground beside the cycle
      tmp.set(0.33, 0, -0.02).applyQuaternion(p.quat).add(p.pos);
      tmp.y = p.pos.y + 0.095;
      goal.lerp(tmp, p.footDown);
    }
    pole.set(side * 0.22, 0.25, 1).applyQuaternion(p.quat);
    reach(av, `${n}UpLeg`, `${n}Leg`, `${n}Foot`, goal, pole, w);
    // the sole follows the pedal, toes a little down at the bottom of the stroke
    const toe = left && p.footDown > 0.5 ? 0.05 : 0.2 - 0.18 * side * cos;
    q3.copy(p.quat).multiply(q.setFromAxisAngle(X, toe));
    face(av.bones.get(`${n}Foot`), q3, w);
  }

  // ---- hands on the grips, which turn with the bar
  steerMatrix(m, p.steer);
  for (const side of [1, -1]) {
    const n = side > 0 ? 'Left' : 'Right';
    goal.set(side * (S.GRIP_X + 0.005), S.GRIP_Y + 0.035, S.GRIP_Z - 0.02).applyMatrix4(m).applyQuaternion(p.quat).add(p.pos);
    pole.set(side * 0.75, -1, -0.35).applyQuaternion(p.quat);
    reach(av, `${n}Arm`, `${n}ForeArm`, `${n}Hand`, goal, pole, w);
    // palm down, fingers forward over the grip (the hand at rest points out to the side)
    q3.copy(p.quat).multiply(q.setFromEuler(e.set(0.25, -side * (Math.PI / 2 - 0.25) + p.steer, 0, 'YXZ')));
    face(av.bones.get(`${n}Hand`), q3, w);
  }
}

/**
 * Coming off: `fall` 0..1 lays the body down (forwards over the bars when `way` is +1, onto the back when -1),
 * `rise` 0..1 is the getting up afterwards. Root position and heading are already set by the player.
 */
export function poseFall(av: Avatar, heading: number, way: number, fall: number, rise: number, lie: number, lift: number, t: number): void {
  const root = av.root;
  // `lie` 1.5 is flat out on the ground
  const tip = way * fall * lie * (Math.PI / 3);
  root.quaternion.setFromEuler(e.set(tip, heading, 0, 'YXZ'));
  // lying on the ground, not in it
  root.position.y += Math.sin(Math.min(1, fall)) * (way > 0 ? 0.12 : 0.1) * (lie / 1.5) + lift * fall * fall;
  const k = fall;
  if (way > 0) {
    // over the bars: flat on the front, one shin still in the air, looking up to see who saw
    bend(av, 'LeftLeg', 0.55 * k, 0, 0);
    bend(av, 'Neck', -0.4 * k, 0, 0);
    bend(av, 'Head', -0.25 * k, 0.3 * k, 0);
  } else {
    // sat down hard and went over backwards: knees up
    bend(av, 'LeftUpLeg', -0.9 * k, 0, 0.15 * k);
    bend(av, 'RightUpLeg', -0.6 * k, 0, -0.15 * k);
    bend(av, 'LeftLeg', 1.3 * k, 0, 0);
    bend(av, 'RightLeg', 0.9 * k, 0, 0);
    bend(av, 'Neck', 0.3 * k, 0, 0);
  }
  // the arms go where the ground is: out past the head on the front, flung wide on the back
  // (in the body's own frame +x is its left, +y towards the head, +z its front)
  root.updateWorldMatrix(true, true);
  const w = k * k * (3 - 2 * k) * Math.min(1, lie / 1.2);
  for (const side of [1, -1]) {
    const n = side > 0 ? 'Left' : 'Right';
    if (way > 0) {
      goal.set(side > 0 ? 0.3 : -0.46, side > 0 ? 1.9 : 1.6, 0.09);
      pole.set(side, -0.2, -0.5);
    } else {
      goal.set(side > 0 ? 0.66 : -0.52, side > 0 ? 1.52 : 1.12, -0.07);
      pole.set(side * 0.4, -1, 0.3);
    }
    goal.applyQuaternion(root.quaternion).add(root.position);
    pole.applyQuaternion(root.quaternion);
    reach(av, `${n}Arm`, `${n}ForeArm`, `${n}Hand`, goal, pole, w);
  }
  if (rise > 0) {
    // on the way up: through a crouch, one hand on a knee, a shake of the head
    const crouch = Math.sin(Math.PI * Math.min(1, rise)) * (1 - fall * 0.5);
    bend(av, 'LeftUpLeg', -1.1 * crouch, 0, 0);
    bend(av, 'RightUpLeg', -1.1 * crouch, 0, 0);
    bend(av, 'LeftLeg', 1.7 * crouch, 0, 0);
    bend(av, 'RightLeg', 1.7 * crouch, 0, 0);
    bend(av, 'Spine', 0.5 * crouch, 0, 0);
    bend(av, 'Head', 0, Math.sin(t * 9) * 0.25 * rise * (1 - rise) * 4, 0);
    root.position.y -= crouch * 0.32 * (1 - fall);
  }
  root.updateWorldMatrix(true, true);
}
