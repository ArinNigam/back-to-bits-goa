// Third-person follow camera with a collision-aware spring arm, plus a first-person toggle.
import * as THREE from 'three';
import type { Game, System } from '../core/game';
import { RAY_WORLD } from '../physics/physics';

export class FollowCamera implements System {
  yaw = 0;
  pitch = 0.22;
  /** desired arm length */
  distance = 4.6;
  /** arm length this frame after collisions */
  current = 4.6;
  firstPerson = false;
  /** smoothed point the camera looks at (player head) */
  readonly target = new THREE.Vector3();
  /** head height above the feet */
  headHeight = 1.58;
  /** set by interiors: shortens the arm so the camera stays in the room */
  maxDistance = 14;
  /** when set, something else (photo mode, cutscene) drives the camera */
  override: ((cam: THREE.PerspectiveCamera, dt: number) => void) | null = null;
  private dir = new THREE.Vector3();
  private desired = new THREE.Vector3();
  private baseFov = 62;
  private inited = false;

  constructor(private game: Game) {}

  /**
   * On an upright phone the camera rides a little higher and looks down more (radians added to the pitch): in
   * a small room the player then takes less of the tall picture, and outdoors the ground ahead is in view.
   * Added here and not to `pitch`, so whatever sets `pitch` (the wake-up scene, a challenge) keeps working.
   */
  private riseFor(aspect: number): number {
    return aspect >= 1 ? 0 : (0.2 + 0.26 * this.squeeze) * Math.min(1, (1 - aspect) / 0.42);
  }
  /** 0..1: how much a wall behind has shortened the arm (a small room). An upright phone then looks from higher still. */
  private squeeze = 0;

  /**
   * Vertical field of view. On a wide screen it is the base figure; on a phone held upright that would
   * leave only 30 degrees across (the player's back fills the screen in a hostel room), so it opens up
   * until the view across is back to 56 degrees.
   */
  private fovFor(aspect: number): number {
    if (aspect >= 1) return this.baseFov;
    const across = (56 * Math.PI) / 180;
    const deg = (2 * Math.atan(Math.tan(across / 2) / aspect) * 180) / Math.PI;
    return THREE.MathUtils.clamp(deg, this.baseFov, 100);
  }

  /**
   * On an upright phone the camera looks a little above the player's head (radians), so the player stands in
   * the lower middle of the tall picture, between the thumbs, and the upper half shows the campus instead of
   * the ground behind him. Zero on a wide screen. The camera itself does not move, so walls are respected.
   */
  private tiltFor(aspect: number): number {
    return aspect >= 1 ? 0 : 0.21 * Math.min(1, (1 - aspect) / 0.42);
  }

  /** Place the camera behind the player looking along `heading`. */
  snapBehind(heading: number): void {
    this.yaw = heading + Math.PI;
    this.inited = false;
  }

  lateUpdate(dt: number): void {
    const g = this.game;
    const cam = g.camera;
    if (this.override) {
      this.override(cam, dt);
      return;
    }
    const input = g.input;
    this.yaw -= input.lookX;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.lookY, -1.2, 1.35);
    if (input.zoom) this.distance = THREE.MathUtils.clamp(this.distance * (1 + input.zoom * 0.12), 1.4, 13);
    if (input.wasPressed('camera')) this.firstPerson = !this.firstPerson;

    const p = g.player;
    const head = this.desired.copy(p.renderPos);
    head.y += this.headHeight;
    if (!this.inited) {
      this.target.copy(head);
      this.inited = true;
    } else {
      // follow tightly sideways, a touch softer vertically so steps do not jolt the view
      const kxz = 1 - Math.exp(-dt * 28);
      const ky = 1 - Math.exp(-dt * 12);
      this.target.x += (head.x - this.target.x) * kxz;
      this.target.z += (head.z - this.target.z) * kxz;
      this.target.y += (head.y - this.target.y) * ky;
    }

    const rise = this.firstPerson ? 0 : this.riseFor(cam.aspect);
    const pitch = rise ? Math.min(1.35, this.pitch + rise) : this.pitch;
    const cp = Math.cos(pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(pitch), Math.cos(this.yaw) * cp);

    if (this.firstPerson) {
      cam.position.copy(this.target).addScaledVector(this.dir, -0.12);
      cam.position.y += 0.06;
      this.desired.copy(cam.position).addScaledVector(this.dir, -5);
      cam.lookAt(this.desired);
      if (p.avatar) p.avatar.root.visible = false;
      return;
    }
    if (p.avatar) p.avatar.root.visible = true;

    const want = Math.min(this.distance, this.maxDistance);
    let allowed = want;
    const hit = g.physics.raycast(this.target.x, this.target.y, this.target.z, this.dir.x, this.dir.y, this.dir.z, want + 0.35, RAY_WORLD, p.body.collider);
    if (hit) allowed = Math.max(0.3, hit.toi - 0.3);
    // pull in at once, ease back out
    if (allowed < this.current) this.current = allowed;
    else this.current += (allowed - this.current) * (1 - Math.exp(-dt * 5));

    if (cam.aspect < 1) {
      const tight = THREE.MathUtils.clamp((2.7 - this.current) / 1.1, 0, 1);
      this.squeeze += (tight - this.squeeze) * (1 - Math.exp(-dt * 3));
    } else this.squeeze = 0;

    cam.position.copy(this.target).addScaledVector(this.dir, this.current);
    // never under the ground
    const gy = g.campus.heightAt(cam.position.x, cam.position.z) + 0.25;
    if (cam.position.y < gy && !g.env?.indoor) cam.position.y = gy;
    cam.lookAt(this.target);
    const tilt = this.tiltFor(cam.aspect);
    if (tilt > 0) cam.rotateX(tilt);
    // hide the avatar when the camera is pushed right up against it
    if (p.avatar) p.avatar.root.visible = this.current > 0.75;

    // (the view opens a little with speed; an upright phone's view is wide already, so half as much there)
    const fovTarget = this.fovFor(cam.aspect) + Math.min(9, p.speed * 0.75) * (cam.aspect >= 1 ? 1 : 0.5);
    if (Math.abs(cam.fov - fovTarget) > 0.05) {
      cam.fov += (fovTarget - cam.fov) * (1 - Math.exp(-dt * 4));
      cam.updateProjectionMatrix();
    }
  }
}
