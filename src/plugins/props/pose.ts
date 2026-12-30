import { Quaternion, Vector3 } from 'three';
import type { Game } from '../../core/game';
import type { Prop } from './kinds';

// Overlay just the limbs after the avatar's normal locomotion mixer runs.
// Work in each joint's parent frame so the pose also works while strafing.
export class Pose {
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly inv = new Quaternion();
  private readonly turn = new Quaternion();
  private readonly result = new Quaternion();
  private readonly direction = new Vector3();
  private readonly goal = new Vector3();
  private kickTime = 0;
  constructor(private g: Game) {}

  kick(direction: Vector3) {
    this.direction.copy(direction);
    this.kickTime = 0.42;
  }

  private point(name: string, end: string, target: Vector3, amount: number) {
    const rig = this.g.player.avatar?.bones;
    const b = rig?.get(name),
      child = rig?.get(end);
    if (!b?.parent || !child) return;
    b.parent.getWorldQuaternion(this.inv).invert();
    b.getWorldPosition(this.from);
    this.to.subVectors(target, this.from).normalize().applyQuaternion(this.inv);
    this.from.copy(child.position).normalize().applyQuaternion(b.quaternion);
    this.turn.setFromUnitVectors(this.from, this.to);
    this.result.multiplyQuaternions(this.turn, b.quaternion);
    b.quaternion.slerp(this.result, amount);
  }

  update(dt: number, held: Prop | null) {
    const p = this.g.player;
    if (p.externalControl || p.mode !== 'foot' || !p.avatar) {
      this.kickTime = 0;
      return;
    }
    if (this.kickTime > 0) {
      this.kickTime = Math.max(0, this.kickTime - dt);
      const t = this.kickTime / 0.42;
      const strength = Math.sin((Math.min(1, t * 1.8) * Math.PI) / 2);
      this.goal.copy(p.renderPos).addScaledVector(this.direction, 0.85);
      this.goal.y += 0.54 + 0.29 * t;
      this.point('RightUpLeg', 'RightLeg', this.goal, strength);
      this.goal.y -= 0.24;
      this.goal.addScaledVector(this.direction, 0.16);
      this.point('RightLeg', 'RightFoot', this.goal, strength);
    }
    if (!held) return;
    const aim = this.direction.subVectors(held.pos, p.body.position);
    aim.y = 0;
    aim.normalize();
    for (let side = -1; side <= 1; side += 2) {
      const left = side < 0;
      const reach = Math.min(0.19, held.spec.r + 0.025);
      this.goal.copy(p.renderPos).addScaledVector(aim, 0.21);
      this.goal.y += 1.05;
      this.goal.x += side * aim.z * 0.32;
      this.goal.z -= side * aim.x * 0.32;
      this.point(left ? 'LeftArm' : 'RightArm', left ? 'LeftForeArm' : 'RightForeArm', this.goal, 1);
      this.goal.lerpVectors(held.prev, held.pos, this.g.alpha).addScaledVector(aim, -0.085);
      this.goal.x += side * aim.z * reach;
      this.goal.z -= side * aim.x * reach;
      this.point(left ? 'LeftForeArm' : 'RightForeArm', left ? 'LeftHand' : 'RightHand', this.goal, 1);
    }
  }
}
