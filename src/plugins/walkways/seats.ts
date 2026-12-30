// Sitting on the walkway benches: one interactable that follows the nearest free spot, a sitting pose laid
// over the idle clip, and any movement key to get up again.
//
// The physics body never leaves the floor in front of the bench. Only the drawn figure (and with it the
// camera) moves onto the seat, so standing up can never leave the player stuck inside a collider.
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import type { Bench } from './build';

/** Bend per bone, about its own x axis (radians), for thighs level and shins upright. */
const POSE: [string, number, number, number][] = [
  ['LeftUpLeg', -1.5, 0, 0.09],
  ['RightUpLeg', -1.5, 0, -0.09],
  ['LeftLeg', 1.5, 0, 0],
  ['RightLeg', 1.5, 0, 0],
  ['Spine', 0.06, 0, 0],
  ['LeftArm', 0.38, 0, 0],
  ['RightArm', 0.38, 0, 0],
  ['LeftForeArm', 0, 0, 0.55],
  ['RightForeArm', 0, 0, -0.55],
];
const HIP_HEIGHT = 0.99; // of the standing figure
const HIP_ON_SEAT = 0.1; // pelvis centre above the seat
const HEAD_DROP = 0.42;

export class Seats implements System {
  /** the bench in use, if any */
  current: Bench | null = null;
  private spot = { x: 0, y: -999, z: 0 };
  private near: Bench | null = null;
  private nearS = 0;
  private timer = 0;
  private w = 0;
  private seatX = 0;
  private seatZ = 0;
  private fromX = 0;
  private fromZ = 0;
  private saved: THREE.Quaternion[] = [];
  private head = 1.58;
  private posed = false;

  constructor(
    private game: Game,
    private benches: Bench[],
  ) {
    game.interact.add({
      id: 'walkways:seat',
      position: this.spot,
      radius: 1.25,
      label: 'Baitho',
      priority: -0.05,
      enabled: () => this.near !== null && game.player.mode === 'foot' && !game.player.externalControl && game.player.body.grounded,
      onUse: () => this.sit(),
    });
  }

  private find(): void {
    const p = this.game.player.body.position;
    let best: Bench | null = null;
    let bd = 2.2 * 2.2;
    let bs = 0;
    for (const b of this.benches) {
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      if (dx * dx + dz * dz > 16) continue;
      // along the bench = heading turned by 90 degrees
      const ax = Math.cos(b.heading);
      const az = -Math.sin(b.heading);
      const half = Math.max(0, b.length / 2 - 0.35);
      const s = Math.max(-half, Math.min(half, dx * ax + dz * az));
      const ex = dx - ax * s;
      const ez = dz - az * s;
      const d = ex * ex + ez * ez;
      if (d < bd && Math.abs(p.y - b.floorY) < 0.75) {
        bd = d;
        best = b;
        bs = s;
      }
    }
    this.near = best;
    this.nearS = bs;
    if (best) {
      this.spot.x = best.x + Math.cos(best.heading) * bs;
      this.spot.z = best.z - Math.sin(best.heading) * bs;
      this.spot.y = best.floorY + 0.9;
    } else this.spot.y = -999;
  }

  sit(): void {
    const b = this.near;
    const pl = this.game.player;
    if (!b || this.current) return;
    this.current = b;
    this.fromX = pl.renderPos.x;
    this.fromZ = pl.renderPos.z;
    this.seatX = b.x + Math.cos(b.heading) * this.nearS;
    this.seatZ = b.z - Math.sin(b.heading) * this.nearS;
    // the body waits on the floor in front of the seat
    const fx = Math.sin(b.heading);
    const fz = Math.cos(b.heading);
    pl.body.teleport(this.seatX + fx * 0.68, b.floorY + 0.03, this.seatZ + fz * 0.68);
    pl.velocity.set(0, 0, 0);
    pl.speed = 0;
    pl.mode = 'seated';
    this.head = this.game.follow.headHeight;
    this.posed = false;
  }

  stand(): void {
    const b = this.current;
    if (!b) return;
    const pl = this.game.player;
    this.current = null;
    if (pl.mode === 'seated') pl.mode = 'foot';
    pl.heading = b.heading;
    pl.velocity.set(0, 0, 0);
    this.game.follow.headHeight = this.head;
    this.fromX = this.seatX;
    this.fromZ = this.seatZ;
  }

  update(dt: number): void {
    const g = this.game;
    const pl = g.player;
    const b = this.current;
    if (!b) {
      this.timer -= dt;
      if (this.timer <= 0 && pl.mode === 'foot') {
        this.timer = 0.12;
        this.find();
      }
    } else {
      const i = g.input;
      const wants = !i.uiCapture && (Math.abs(i.moveX) > 0.2 || Math.abs(i.moveY) > 0.2 || i.wasPressed('jump') || (this.w > 0.5 && i.wasPressed('interact')));
      // a teleport, a cutscene or another mode takes the player away
      const gone = pl.mode !== 'seated' || pl.auto !== null || Math.hypot(pl.body.position.x - this.seatX, pl.body.position.z - this.seatZ) > 1.5;
      if (wants || gone) this.stand();
    }
    const goal = this.current ? 1 : 0;
    if (this.w === goal && goal === 0) return;
    this.w += (goal - this.w) * (1 - Math.exp(-dt * 9));
    if (Math.abs(goal - this.w) < 0.004) this.w = goal;
    this.pose(this.current !== null);
  }

  private pose(seated: boolean): void {
    const g = this.game;
    const pl = g.player;
    const a = pl.avatar;
    const w = this.w;
    if (a) {
      // the clips may leave bones they do not move untouched, so start from a remembered pose each frame
      if (!this.posed) {
        this.saved = POSE.map(([n]) => (a.bones.get(n)?.quaternion ?? _q).clone());
        this.posed = true;
      }
      POSE.forEach(([n, x, y, z], i) => {
        const bone = a.bones.get(n);
        if (!bone) return;
        const base = seated ? this.saved[i] : w > 0 ? bone.quaternion : this.saved[i];
        if (!seated) {
          if (w <= 0) return;
          bone.quaternion.copy(this.saved[i]);
        }
        _t.copy(base).multiply(_q.setFromEuler(_e.set(x, y, z)));
        bone.quaternion.copy(this.saved[i]).slerp(_t, w);
      });
      a.sit = w;
    }
    if (!seated || !this.current) return;
    const b = this.current;
    const x = this.fromX + (this.seatX - this.fromX) * w;
    const z = this.fromZ + (this.seatZ - this.fromZ) * w;
    pl.renderPos.set(x, b.floorY, z);
    let d = b.heading - pl.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    pl.heading += d * Math.min(1, w * 0.5);
    g.follow.headHeight = this.head - HEAD_DROP * w;
    if (a) {
      a.root.position.set(x, b.floorY - (HIP_HEIGHT - HIP_ON_SEAT - b.seat) * w, z);
      a.root.rotation.y = pl.heading;
    }
  }
}

const _q = new THREE.Quaternion();
const _t = new THREE.Quaternion();
const _e = new THREE.Euler();
