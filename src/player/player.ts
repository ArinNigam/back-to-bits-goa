// The player on foot: input -> velocity -> character controller, plus the avatar.
// (The cycle lives in vehicle/cycle.ts and takes over `mode` when mounted.)
import * as THREE from 'three';
import type { Game, System } from '../core/game';
import { CharacterBody } from '../physics/character';
import type { Avatar } from './avatar';
import { buildTemplate, Figure } from './figure';
import type { Look } from './looks';

export type PlayerMode = 'foot' | 'cycle' | 'seated' | 'frozen';

const GRAVITY = 19.6;
const JUMP_SPEED = 6.4; // about 1.05 m high
const WALK = 2.7;
const RUN = 6.3;
const STROLL = 1.45;

/**
 * What the player wears until they change it: straight out of the hostel room. A marigold fest T-shirt with a
 * navy print (nobody else on campus wears that yellow), navy shorts, black slides, hair not yet combed.
 */
export const PLAYER_LOOK: Look = {
  skin: 0xb57e55,
  shirt: 0xe0a526,
  sleeve: 0xe0a526,
  arm: 0xb57e55,
  pants: 0x232c47,
  shin: 0xb57e55,
  foot: 0xb57e55,
  sole: 0x18181b,
  hair: 0x15110f,
  hairStyle: 1,
  cap: -1,
  pack: -1,
  umbrella: 0x17171a,
  scale: 1,
  build: 1,
  print: 0x232c47,
  trim: 0xc48d1c,
  strap: 0x1d1d21,
};

export class Player implements System {
  readonly body: CharacterBody;
  readonly velocity = new THREE.Vector3();
  /** where the avatar is drawn this frame (interpolated feet position) */
  readonly renderPos = new THREE.Vector3();
  readonly spawn = new THREE.Vector3();
  /** facing, radians about +y; 0 faces +z */
  heading = 0;
  mode: PlayerMode = 'foot';
  wantsToMove = false;
  /** horizontal speed actually achieved last step (m/s) */
  speed = 0;
  avatar: Avatar | null = null;
  /** the figure the avatar is built on: the same one the crowd wears, at its finest level */
  figure: Figure | null = null;
  /** clothes, hair and skin; change it with `wear()` */
  readonly look: Look = { ...PLAYER_LOOK };
  private ownHair = true;
  /** set by vehicles/seats to stop the walking controller from driving the body */
  externalControl = false;
  /** scripted movement (tests, cutscenes, the promo camera): a world-space direction that overrides the keyboard */
  auto: { x: number; z: number; run?: boolean; jump?: boolean } | null = null;
  /** distance walked on foot, for footstep events */
  private stride = 0;
  private jumpBuffer = 0;
  private coyote = 0;
  private airTime = 0;
  private wish = new THREE.Vector3();
  private moved = new THREE.Vector3();
  private delta = new THREE.Vector3();
  private running = false;
  private strolling = false;
  private lastLandSpeed = 0;

  constructor(private game: Game) {
    this.body = new CharacterBody(game.physics, { radius: 0.3, height: 1.74, wallGuard: true });
  }

  async loadAvatar(): Promise<void> {
    const fig = new Figure(await buildTemplate(this.game.quality.npcCount <= 14 ? 6000 : 13000));
    this.figure = fig;
    this.avatar = fig.avatar;
    Object.assign(this.look, this.game.save.get<Partial<Look>>('look', {}));
    this.dress();
    fig.mesh.castShadow = true;
    fig.mesh.frustumCulled = false; // always next to the camera
    fig.root.name = 'player';
    fig.root.visible = true;
    this.game.scene.add(fig.root);
  }

  /** Change some of what the player wears. Remembered between visits unless `keep` is false. */
  wear(patch: Partial<Look>, keep = true): void {
    Object.assign(this.look, patch);
    if (keep) this.game.save.set('look', this.look);
    this.dress();
  }

  /** The salon puts its own haircut on the head; the hair of the look is hidden while it does. */
  setOwnHair(on: boolean): void {
    if (on === this.ownHair) return;
    this.ownHair = on;
    this.dress();
  }

  private dress(): void {
    const fig = this.figure;
    if (!fig) return;
    const phone = fig.avatar.phone;
    fig.setLook(this.ownHair ? this.look : { ...this.look, hairStyle: -1, cap: -1 }, false);
    fig.avatar.phone = phone;
  }

  setSpawn(x: number, y: number, z: number, heading = 0): void {
    this.spawn.set(x, y, z);
    this.respawnAt(x, y, z);
    this.heading = heading;
  }

  respawnAt(x: number, y: number, z: number): void {
    this.body.teleport(x, y, z);
    this.velocity.set(0, 0, 0);
    this.renderPos.set(x, y, z);
  }

  /** Set the movement intent directly (world-space direction, length <= 1). Used by scripted movement. */
  setWish(x: number, z: number, run = false): void {
    this.wish.set(x, 0, z);
    if (this.wish.lengthSq() > 1) this.wish.normalize();
    this.wantsToMove = this.wish.lengthSq() > 0.01;
    this.running = run;
    this.strolling = false;
  }

  /** Jump at the next opportunity (same buffering as the key). */
  queueJump(): void {
    this.jumpBuffer = 0.14;
  }

  /** Per-frame: read input and latch intents for the fixed step. */
  update(dt: number): void {
    const input = this.game.input;
    if (this.mode === 'foot' && !this.externalControl && this.auto) {
      this.setWish(this.auto.x, this.auto.z, !!this.auto.run);
      if (this.auto.jump) {
        this.auto.jump = false;
        this.queueJump();
      }
    } else if (this.mode === 'foot' && !this.externalControl) {
      const yaw = this.game.follow ? this.game.follow.yaw : 0;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      this.wish.set(fx * input.moveY + rx * input.moveX, 0, fz * input.moveY + rz * input.moveX);
      this.wantsToMove = this.wish.lengthSq() > 0.01;
      this.running = input.isDown('run');
      this.strolling = input.isDown('walk');
      if (input.wasPressed('jump') && !input.uiCapture) this.jumpBuffer = 0.14;
    } else {
      this.wish.set(0, 0, 0);
      this.wantsToMove = false;
    }

    // draw position: interpolate between the last two physics states
    const b = this.body;
    this.renderPos.lerpVectors(b.prevPosition, b.position, this.game.alpha);

    if (this.avatar) {
      const a = this.avatar;
      a.root.position.copy(this.renderPos);
      a.root.rotation.y = this.heading;
      if (this.mode === 'foot') {
        a.setLocomotion(this.body.grounded || this.airTime < 0.12 ? this.speed : 0, dt);
        const airTarget = this.body.grounded || this.airTime < 0.12 ? 0 : 1;
        a.air += (airTarget - a.air) * (1 - Math.exp(-dt * 12));
      }
      a.update(dt);
    }
  }

  fixedUpdate(dt: number): void {
    if (this.mode !== 'foot' || this.externalControl) return;
    const b = this.body;
    const v = this.velocity;
    const max = this.strolling ? STROLL : this.running ? RUN : WALK;
    const wishLen = Math.min(1, this.wish.length());
    const tx = wishLen > 0.01 ? (this.wish.x / this.wish.length()) * max * wishLen : 0;
    const tz = wishLen > 0.01 ? (this.wish.z / this.wish.length()) * max * wishLen : 0;
    // quick on the ground, floaty in the air
    const accel = b.grounded ? (wishLen > 0.01 ? 26 : 34) : 7;
    const k = Math.min(1, accel * dt / Math.max(0.5, max));
    v.x += (tx - v.x) * k;
    v.z += (tz - v.z) * k;

    this.jumpBuffer -= dt;
    if (b.grounded) {
      this.coyote = 0.12;
      if (v.y < 0) v.y = 0;
    } else {
      this.coyote -= dt;
      this.airTime += dt;
    }
    let jumped = false;
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      v.y = JUMP_SPEED;
      this.jumpBuffer = 0;
      this.coyote = 0;
      jumped = true;
      this.game.events.emit('jump', {});
    }
    v.y -= GRAVITY * dt;
    if (v.y < -55) v.y = -55;

    const wasGrounded = b.grounded;
    const fallSpeed = -v.y;
    this.delta.set(v.x * dt, v.y * dt, v.z * dt);
    b.move(this.delta, !jumped && v.y <= 0.01, this.moved);
    // what really happened (walls eat velocity)
    const hx = this.moved.x / dt;
    const hz = this.moved.z / dt;
    this.speed = Math.hypot(hx, hz);
    if (!b.grounded && this.moved.y / dt < v.y - 0.5 && v.y > 0) v.y = 0; // bumped the head
    if (b.grounded && !wasGrounded) {
      if (this.airTime > 0.2) this.game.events.emit('land', { speed: fallSpeed });
      this.airTime = 0;
      this.lastLandSpeed = fallSpeed;
    }
    if (b.grounded) this.airTime = 0;

    // face where we are going
    if (this.speed > 0.4 && wishLen > 0.01) {
      const target = Math.atan2(tx, tz);
      let d = target - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * Math.min(1, dt * 12);
    }

    // footsteps
    if (b.grounded && this.speed > 0.5) {
      this.stride += this.speed * dt;
      const strideLen = this.speed > 4 ? 1.25 : 0.78;
      if (this.stride > strideLen) {
        this.stride = 0;
        this.game.events.emit('footstep', { surface: this.surface(), run: this.speed > 4, x: b.position.x, y: b.position.y, z: b.position.z });
      }
    }

    // fell out of the world somehow: go back to the spawn
    if (b.position.y < -30) this.respawnAt(this.spawn.x, this.spawn.y, this.spawn.z);
  }

  /** Overridden at boot once the terrain exists. */
  surface: () => string = () => 'soil';
}
