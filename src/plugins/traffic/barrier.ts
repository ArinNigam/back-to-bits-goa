import { Quaternion, Vector3, type Object3D } from 'three';
import type { Game } from '../../core/game';
import { RAPIER, WORLD_GROUPS } from '../../physics/physics';
import type { Hero } from '../../world/hero';

const axis = new Vector3(0, 0, 1);
const lift = 1.445;

// BOOM_* is already oriented from the hinge towards the fork. Rotate in its
// local XY plane; the two arms have opposite rest headings.
export class Barrier {
  readonly node: Object3D;
  readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly origin = new Vector3();
  private readonly local = new Quaternion();
  private readonly rest = new Quaternion();
  private readonly rotation = new Quaternion();
  private readonly delta = new Quaternion();
  private readonly span = new Vector3();
  private readonly centre = new Vector3();
  private readonly length: number;
  fraction = 0;
  request = false;
  private solid = true;

  constructor(g: Game, gate: Hero, lane: string) {
    this.node = gate.node(gate.marker('stop', lane)!.extras.boom)!;
    this.length = this.node.userData.length;
    this.node.getWorldPosition(this.origin);
    this.node.getWorldQuaternion(this.rest);
    this.local.copy(this.node.quaternion);
    this.span.set(1, 0, 0).applyQuaternion(this.rest);
    this.centre.copy(this.origin).addScaledVector(this.span, this.length / 2);
    this.body = g.physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.centre.x, this.centre.y, this.centre.z).setRotation(this.rest),
    );
    this.collider = g.physics.world.createCollider(
      RAPIER.ColliderDesc.cuboid(this.length / 2, 0.05, 0.04).setCollisionGroups(WORLD_GROUPS),
      this.body,
    );
  }

  step(dt: number, player: Vector3) {
    const dx = player.x - this.origin.x,
      dz = player.z - this.origin.z;
    const across = dx * this.span.x + dz * this.span.z;
    const occupied = across > -0.7 && across < this.length + 0.7 && Math.abs(dx * this.span.z - dz * this.span.x) < 0.8;
    // A resting boom blocks the lane. During travel it cannot impart velocity
    // or catch a pedestrian. The safety beam holds it up until the lane clears.
    const old = this.fraction;
    if (this.request) this.fraction = Math.min(1, old + dt / 1.48);
    else if (!occupied) this.fraction = Math.max(0, old - dt / 1.9);
    if (old === this.fraction) return;
    if (this.solid !== (this.fraction === 0)) {
      this.solid = !this.solid;
      this.collider.setEnabled(this.solid);
    }
    const f = this.fraction;
    this.delta.setFromAxisAngle(axis, lift * f * f * (3 - 2 * f));
    this.node.quaternion.multiplyQuaternions(this.local, this.delta);
    this.node.updateMatrix();
    this.rotation.multiplyQuaternions(this.rest, this.delta);
    this.centre
      .set(this.length / 2, 0, 0)
      .applyQuaternion(this.rotation)
      .add(this.origin);
    this.body.setNextKinematicRotation(this.rotation);
    this.body.setNextKinematicTranslation(this.centre);
  }
}
