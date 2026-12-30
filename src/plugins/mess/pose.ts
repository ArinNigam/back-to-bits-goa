// Small inverse-kinematics layer on top of the walk and idle clips: hands on a tray, sitting, eating.
// It runs after Player.update, which rewrites every bone each frame, so nothing has to be undone.
import * as THREE from 'three';
import type { Avatar } from '../../player/avatar';

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const D = new THREE.Vector3();
const E = new THREE.Vector3();
const V = new THREE.Vector3();
const W = new THREE.Vector3();
const Q = new THREE.Quaternion();
const QP = new THREE.Quaternion();
const QW = new THREE.Quaternion();

/** Turn `bone` (world space) so that the direction `from` becomes `to`. */
function swing(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, weight: number): void {
  Q.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(QW);
  Q.multiply(QW);
  bone.parent!.getWorldQuaternion(QP).invert();
  bone.quaternion.slerp(Q.premultiply(QP), weight);
  bone.updateWorldMatrix(false, true);
}

/** Two-bone reach: put the end of the chain at `target`, the middle joint towards `pole`. */
export function reach(av: Avatar, upper: string, lower: string, end: string, target: THREE.Vector3, pole: THREE.Vector3, weight = 1): void {
  const u = av.bones.get(upper);
  const l = av.bones.get(lower);
  const e = av.bones.get(end);
  if (!u || !l || !e || weight <= 0.01) return;
  u.getWorldPosition(A);
  l.getWorldPosition(B);
  e.getWorldPosition(C);
  const l1 = A.distanceTo(B);
  const l2 = B.distanceTo(C);
  D.copy(target).sub(A);
  const d = THREE.MathUtils.clamp(D.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005);
  D.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  E.copy(pole).addScaledVector(D, -pole.dot(D));
  if (E.lengthSq() < 1e-6) E.set(0, 1, 0);
  E.normalize();
  const elbow = E.multiplyScalar(h).addScaledVector(D, x).add(A);
  const goal = D.multiplyScalar(d).add(A);
  V.copy(elbow);
  W.copy(goal);
  swing(u, B.sub(A), E.copy(V).sub(A), weight);
  l.getWorldPosition(B);
  e.getWorldPosition(C);
  swing(l, C.sub(B), W.sub(B), weight);
}

const T = new THREE.Vector3();
const P = new THREE.Vector3();
const F = new THREE.Vector3();
const R = new THREE.Vector3();

function axes(heading: number): void {
  F.set(Math.sin(heading), 0, Math.cos(heading));
  R.set(-F.z, 0, F.x); // the character's right hand side
}

/** Both hands under the rim of the plate at `plate` (world). */
export function carry(av: Avatar, plate: THREE.Vector3, heading: number, weight: number): void {
  axes(heading);
  for (const s of [-1, 1]) {
    const n = s > 0 ? 'Right' : 'Left';
    T.copy(plate).addScaledVector(R, s * 0.19).addScaledVector(F, -0.07);
    T.y -= 0.035;
    P.copy(R).multiplyScalar(s * 0.55).addScaledVector(F, -0.5);
    P.y = -0.7;
    reach(av, `${n}Arm`, `${n}ForeArm`, `${n}Hand`, T, P, weight);
  }
}

/** Sit with the hips over `seat` (world, top of the seat), looking along `heading`. Moves the avatar root. */
export function sit(av: Avatar, seat: THREE.Vector3, floor: number, heading: number): void {
  axes(heading);
  av.root.position.set(seat.x, floor, seat.z);
  av.root.rotation.y = heading;
  av.root.updateWorldMatrix(true, true);
  const hips = av.bones.get('Hips');
  if (!hips) return;
  hips.getWorldPosition(A);
  av.root.position.y += seat.y + 0.12 - A.y;
  av.root.position.x += seat.x - A.x - F.x * 0.03;
  av.root.position.z += seat.z - A.z - F.z * 0.03;
  av.root.updateWorldMatrix(true, true);
  for (const s of [-1, 1]) {
    const n = s > 0 ? 'Right' : 'Left';
    T.set(seat.x, floor + 0.1, seat.z).addScaledVector(F, 0.4).addScaledVector(R, s * 0.13);
    P.copy(F).addScaledVector(R, s * 0.12);
    P.y = 0.9;
    reach(av, `${n}UpLeg`, `${n}Leg`, `${n}Foot`, T, P);
  }
}

/** Eating with the right hand: `t` runs 0..1 per mouthful; the left hand rests on the table edge. */
export function eat(av: Avatar, plate: THREE.Vector3, heading: number, t: number, weight: number): void {
  axes(heading);
  const head = av.bones.get('Head');
  if (!head) return;
  const up = THREE.MathUtils.smoothstep(Math.sin(t * Math.PI * 2), -0.35, 0.75);
  head.getWorldPosition(C);
  C.addScaledVector(F, 0.15).addScaledVector(R, 0.03);
  C.y += 0.0;
  T.copy(plate).addScaledVector(R, 0.05).addScaledVector(F, -0.06);
  T.y += 0.075;
  T.lerp(C, up);
  T.addScaledVector(F, 0.05 * Math.sin(up * Math.PI));
  P.copy(R).multiplyScalar(0.8);
  P.y = -0.6;
  reach(av, 'RightArm', 'RightForeArm', 'RightHand', T.clone(), P, weight);
  T.copy(plate).addScaledVector(R, -0.27).addScaledVector(F, -0.14);
  T.y += 0.03;
  P.copy(R).multiplyScalar(-0.8);
  P.y = -0.6;
  reach(av, 'LeftArm', 'LeftForeArm', 'LeftHand', T.clone(), P, weight);
}

/** Hands together under the tap. */
export function wash(av: Avatar, tap: THREE.Vector3, heading: number, t: number, weight: number): void {
  axes(heading);
  for (const s of [-1, 1]) {
    const n = s > 0 ? 'Right' : 'Left';
    T.copy(tap).addScaledVector(R, s * 0.035).addScaledVector(F, s * 0.03 * Math.sin(t * 9) - 0.12);
    P.copy(R).multiplyScalar(s * 0.7);
    P.y = -0.6;
    reach(av, `${n}Arm`, `${n}ForeArm`, `${n}Hand`, T.clone(), P, weight);
  }
}
