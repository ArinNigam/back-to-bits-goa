// Sitting and hand poses, laid over the idle clip after Player.update has written the bones for this frame.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Avatar } from '../../player/avatar';

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const dir = new THREE.Vector3();
const bow = new THREE.Vector3();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const e = new THREE.Euler();

/** Turns a bone (world space) so that the direction `from` points along `to`. */
function aim(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, w: number): void {
  q.setFromUnitVectors(from.normalize(), to.normalize()).multiply(bone.getWorldQuaternion(q2));
  q.premultiply(bone.parent!.getWorldQuaternion(q2).invert());
  bone.quaternion.slerp(q, w);
  bone.updateWorldMatrix(false, true);
}

/** Puts a hand at `goal` (world); the elbow hangs down and `out` metres to the side `ox, oz`. */
export function hand(av: Avatar, side: 'Left' | 'Right', goal: THREE.Vector3, ox: number, oz: number, w: number): void {
  const up = av.bones.get(`${side}Arm`);
  const lo = av.bones.get(`${side}ForeArm`);
  const end = av.bones.get(`${side}Hand`);
  if (!up || !lo || !end || w < 0.01) return;
  up.getWorldPosition(a);
  lo.getWorldPosition(b);
  end.getWorldPosition(c);
  const l1 = a.distanceTo(b);
  const l2 = b.distanceTo(c);
  dir.copy(goal).sub(a);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.01);
  dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  bow.set(ox, -1, oz);
  bow.addScaledVector(dir, -bow.dot(dir)).normalize();
  const tx = dir.x * d + a.x;
  const ty = dir.y * d + a.y;
  const tz = dir.z * d + a.z;
  bow.multiplyScalar(off).addScaledVector(dir, along); // shoulder to elbow
  aim(up, b.sub(a), bow, w);
  lo.getWorldPosition(b);
  end.getWorldPosition(c);
  aim(lo, c.sub(b), bow.set(tx, ty, tz).sub(b), w);
}

function bend(av: Avatar, name: string, x: number, z: number, w: number): void {
  const bone = av.bones.get(name);
  if (!bone) return;
  q.setFromEuler(e.set(x, 0, z)).premultiply(bone.quaternion);
  bone.quaternion.slerp(q, w);
}

export interface Seat {
  /** top of the seat */
  x: number;
  y: number;
  z: number;
  heading: number;
}

const HEAD_ABOVE_SEAT = 0.72;

/** The player on a chair. The physics body stays where the player stood, so getting up is always possible. */
export class Sitter {
  seat: Seat | null = null;
  /** true while a scene runs: moving does not get you up */
  locked = false;
  onStand: (() => void) | null = null;
  /** seconds since sitting down */
  t = 0;
  private headHeight = 1.58;
  private bx = 0;
  private bz = 0;

  constructor(private game: Game) {}

  sit(s: Seat, onStand: () => void): void {
    const g = this.game;
    if (this.seat || g.player.mode !== 'foot') return;
    this.seat = s;
    this.onStand = onStand;
    this.locked = false;
    this.t = 0;
    const p = g.player;
    this.bx = p.body.position.x;
    this.bz = p.body.position.z;
    p.velocity.set(0, 0, 0);
    p.speed = 0;
    p.mode = 'seated';
    p.heading = s.heading;
    this.headHeight = g.follow.headHeight;
    g.follow.headHeight = HEAD_ABOVE_SEAT;
    g.events.emitAny('sfx', { name: 'chair', x: s.x, y: s.y, z: s.z, volume: 0.6 });
  }

  stand(): void {
    if (!this.seat) return;
    const g = this.game;
    const s = this.seat;
    this.seat = null;
    this.locked = false;
    if (g.player.mode === 'seated') g.player.mode = 'foot';
    g.follow.headHeight = this.headHeight;
    // face the chair you just left
    if (Math.hypot(s.x - this.bx, s.z - this.bz) < 2.5) g.player.heading = s.heading;
    const f = this.onStand;
    this.onStand = null;
    f?.();
  }

  /** Runs after Player.update. Returns true while seated. */
  update(dt: number): boolean {
    const s = this.seat;
    if (!s) return false;
    const g = this.game;
    const p = g.player;
    const i = g.input;
    this.t += dt;
    const moved = Math.hypot(p.body.position.x - this.bx, p.body.position.z - this.bz) > 0.6;
    const wants = !this.locked && !i.uiCapture && this.t > 0.4 && (Math.abs(i.moveX) > 0.3 || Math.abs(i.moveY) > 0.3 || i.wasPressed('jump'));
    if (p.mode !== 'seated' || p.auto || moved || wants) {
      this.stand();
      return false;
    }
    p.renderPos.set(s.x, s.y, s.z); // the camera follows this
    const av = p.avatar;
    if (!av) return true;
    av.air = 0;
    av.setLocomotion(0, dt);
    pose(av, s, Math.min(1, this.t / 0.25));
    return true;
  }
}

/** Hips on the seat, thighs level, shins down, hands on the lap. */
export function pose(av: Avatar, s: Seat, w = 1): void {
  bend(av, 'LeftUpLeg', -1.5, 0.08, w);
  bend(av, 'RightUpLeg', -1.5, -0.08, w);
  bend(av, 'LeftLeg', 1.5, 0, w);
  bend(av, 'RightLeg', 1.5, 0, w);
  bend(av, 'LeftArm', 0.38, 0, w);
  bend(av, 'RightArm', 0.38, 0, w);
  bend(av, 'LeftForeArm', 0, 0.55, w);
  bend(av, 'RightForeArm', 0, -0.55, w);
  av.root.position.set(s.x, s.y, s.z);
  av.root.rotation.y = s.heading;
  av.root.updateWorldMatrix(true, true);
  const hips = av.bones.get('Hips');
  if (!hips) return;
  hips.getWorldPosition(a);
  av.root.position.x += s.x - a.x;
  av.root.position.y += s.y + 0.11 - a.y;
  av.root.position.z += s.z - a.z;
  av.root.updateWorldMatrix(true, true);
}

export { bend };
