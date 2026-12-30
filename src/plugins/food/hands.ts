// The dish in the player's hand: raises the right arm, keeps the plate level, lifts it for each bite.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { dishMesh, gripped, type DishKind } from './dishes';

const UP = new THREE.Vector3(0, 1, 0);

export class Hands {
  private mesh: THREE.Mesh | null = null;
  private kind: DishKind | null = null;
  private left = 0;
  private raise = 0;
  private bite = 0;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private side = new THREE.Vector3();
  private want = new THREE.Vector3();
  private q1 = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private q3 = new THREE.Quaternion();

  constructor(private game: Game) {}

  get holding(): DishKind | null {
    return this.kind;
  }
  get bites(): number {
    return this.left;
  }

  give(kind: DishKind, bites = 3): void {
    this.clear();
    this.kind = kind;
    this.left = bites;
    this.mesh = dishMesh(kind);
    this.game.scene.add(this.mesh);
  }

  /** One bite. Returns true when that was the last one. */
  eat(): boolean {
    if (!this.kind || this.bite > 0) return false;
    this.bite = 0.8;
    this.left--;
    return this.left <= 0;
  }
  get busy(): boolean {
    return this.bite > 0;
  }

  clear(): void {
    if (this.mesh) this.game.scene.remove(this.mesh);
    this.mesh = null;
    this.kind = null;
    this.bite = 0;
  }

  /** Turns a bone so that it points at its child along `dir` (world), blended by w. */
  private aim(bone: THREE.Bone, child: THREE.Bone, dir: THREE.Vector3, w: number): void {
    bone.getWorldPosition(this.a);
    child.getWorldPosition(this.b);
    this.b.sub(this.a).normalize();
    this.q1.setFromUnitVectors(this.b, dir);
    bone.getWorldQuaternion(this.q2);
    this.q1.multiply(this.q2);
    bone.parent!.getWorldQuaternion(this.q3).invert();
    bone.quaternion.slerp(this.q3.multiply(this.q1), w);
    bone.updateMatrixWorld(true);
  }

  late(dt: number): void {
    const target = this.kind ? 1 : 0;
    this.raise += (target - this.raise) * (1 - Math.exp(-dt * 9));
    if (!this.kind && this.raise < 0.02) {
      this.raise = 0;
      return;
    }
    const p = this.game.player;
    this.fwd.set(Math.sin(p.heading), 0, Math.cos(p.heading));
    this.side.set(-this.fwd.z, 0, this.fwd.x); // the player's right
    if (this.bite > 0) {
      this.bite -= dt;
      if (this.bite <= 0 && this.left <= 0) {
        this.clear();
        return;
      }
    }
    const lift = this.bite > 0 ? Math.sin((1 - this.bite / 0.8) * Math.PI) : 0;
    const cam = this.game.camera;
    const av = p.avatar;
    const grip = this.kind ? gripped(this.kind) : false;
    const first = this.game.follow.firstPerson || !av || !av.root.visible;
    if (!first && av) {
      const arm = av.bones.get('RightArm');
      const fore = av.bones.get('RightForeArm');
      const hand = av.bones.get('RightHand');
      if (arm && fore && hand && p.mode !== 'cycle') {
        this.want.copy(UP).multiplyScalar(-0.92 + lift * 0.5).addScaledVector(this.fwd, 0.3 + lift * 0.5).addScaledVector(this.side, 0.16).normalize();
        this.aim(arm, fore, this.want, this.raise);
        this.want.copy(UP).multiplyScalar(0.12 + lift * 1.1).addScaledVector(this.fwd, 1 - lift * 0.5).addScaledVector(this.side, -0.12 - lift * 0.35).normalize();
        this.aim(fore, hand, this.want, this.raise);
      }
      if (this.mesh && hand) {
        hand.getWorldPosition(this.a);
        this.mesh.position.copy(this.a).addScaledVector(this.fwd, grip ? 0.07 : 0.12);
        this.mesh.position.y += grip ? -0.04 : 0.03;
      }
    } else if (this.mesh) {
      cam.getWorldDirection(this.a);
      this.b.crossVectors(this.a, UP).normalize();
      this.mesh.position.copy(cam.position).addScaledVector(this.a, 0.48).addScaledVector(this.b, 0.2 - lift * 0.17);
      this.mesh.position.y -= 0.24 - lift * 0.12;
    }
    if (this.mesh) {
      this.mesh.rotation.y = p.heading;
      this.mesh.scale.setScalar(0.55 + 0.15 * Math.min(3, Math.max(0, this.left)));
    }
  }
}
