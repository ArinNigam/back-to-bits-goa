// Sitting on benches and swings: one prompt that follows the nearest seat, a sitting pose over the idle clip,
// any movement key to get up. The physics body waits on the ground in front of the seat, so getting up can
// never leave anybody inside a collider; only the drawn figure and the camera move onto the seat.
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import type { Kit, Seat, Swing } from './kit';

/** bend per bone about its own axes: thighs level, shins upright */
const POSE: [string, number, number, number][] = [
  ['LeftUpLeg', -1.5, 0, 0.09],
  ['RightUpLeg', -1.5, 0, -0.09],
  ['LeftLeg', 1.5, 0, 0],
  ['RightLeg', 1.5, 0, 0],
  ['Spine', 0.05, 0, 0],
  ['LeftArm', 0.38, 0, 0],
  ['RightArm', 0.38, 0, 0],
  ['LeftForeArm', 0, 0, 0.55],
  ['RightForeArm', 0, 0, -0.55],
];
const HIP = 0.89; // hip height of the standing figure less the depth of the pelvis on a seat
const HEAD_DROP = 0.42;

/** what comes to mind on the benches people remember (research/raw/reddit.md) */
export const LINES: Record<string, string[]> = {
  lawns: ['C se A? Lawns waala shortcut le.', 'Laundry ka bag de, umbrella tu pakad.'],
  smokers: ['Woh khaali lane aur apne footsteps. Yaad hai?', 'Ek chakkar aur bolte bolte raat nikal gayi.'],
  lovers: ['Lane ka naam chhod, walk pe chal.', 'Aaj koi jaldi nahi. Long way lete hain.'],
  flag: ['Flag waali side aa. Haan, ab dikh raha hai.', 'Group photo ke liye ek baar toh time pe aa ja.'],
  park: ['Walk mein park tak aa gaye. Wapas chalein?', 'Yahin ruk, shoelace phir khul gaya.'],
  guest: ['Parents ko campus tour dene ka time aa gaya.'],
  shanti: ['Machhliyan gino. Phir se gino. Koi jaldi nahi.'],
};

export class Seats implements System {
  current: Seat | null = null;
  private near: Seat | null = null;
  private spot = { x: 0, y: -999, z: 0 };
  private along = 0;
  private timer = 0;
  private w = 0;
  private x = 0;
  private z = 0;
  private fx = 0;
  private fz = 0;
  private head = 0;
  private saved: THREE.Quaternion[] = POSE.map(() => new THREE.Quaternion());
  private posed = false;
  private said = new Map<string, number>();
  /** swing angles, forward positive */
  readonly angle: Float32Array;
  private vel: Float32Array;
  readonly mesh: THREE.InstancedMesh | null = null;
  private m = new THREE.Matrix4();
  private settled = false;

  constructor(
    private game: Game,
    private seats: Seat[],
    private swings: Swing[],
    material: THREE.Material,
    ropes: THREE.BufferGeometry,
  ) {
    this.angle = new Float32Array(swings.length);
    this.vel = new Float32Array(swings.length);
    if (swings.length) {
      this.mesh = new THREE.InstancedMesh(ropes, material, swings.length);
      this.mesh.name = 'streets_swings';
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      swings.forEach((s, i) => this.mesh!.setColorAt(i, new THREE.Color(s.color)));
      this.place();
      this.mesh.computeBoundingSphere();
      this.mesh.boundingSphere!.radius += 2;
    }
    game.interact.add({
      id: 'streets:seat',
      position: this.spot,
      radius: 1.35,
      label: () => (this.near?.swing !== undefined ? 'Swing' : 'Sit'),
      priority: -0.05,
      enabled: () => this.near !== null && this.current === null && game.player.mode === 'foot' && !game.player.externalControl && game.player.body.grounded,
      onUse: () => this.sit(),
    });
  }

  private find(): void {
    const p = this.game.player.body.position;
    let best: Seat | null = null;
    let bd = 2.4 * 2.4;
    let bs = 0;
    for (const s of this.seats) {
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      if (dx * dx + dz * dz > 12 || Math.abs(p.y - s.y) > 1) continue;
      const ax = Math.cos(s.heading);
      const az = -Math.sin(s.heading);
      const half = Math.max(0, s.w / 2 - 0.35);
      const t = Math.max(-half, Math.min(half, dx * ax + dz * az));
      const d = (dx - ax * t) ** 2 + (dz - az * t) ** 2;
      if (d < bd) {
        bd = d;
        best = s;
        bs = t;
      }
    }
    this.near = best;
    this.along = bs;
    if (best) {
      this.spot.x = best.x + Math.cos(best.heading) * bs;
      this.spot.z = best.z - Math.sin(best.heading) * bs;
      this.spot.y = best.y + 0.9;
    } else this.spot.y = -999;
  }

  sit(): void {
    const s = this.near;
    const pl = this.game.player;
    if (!s || this.current) return;
    this.current = s;
    this.fx = pl.renderPos.x;
    this.fz = pl.renderPos.z;
    this.x = s.x + Math.cos(s.heading) * this.along;
    this.z = s.z - Math.sin(s.heading) * this.along;
    const d = s.swing !== undefined ? 0.35 : 0.72;
    const bx = this.x + Math.sin(s.heading) * d;
    const bz = this.z + Math.cos(s.heading) * d;
    pl.body.teleport(bx, Math.max(s.y, this.game.campus.heightAt(bx, bz)) + 0.03, bz);
    pl.velocity.set(0, 0, 0);
    pl.speed = 0;
    pl.mode = 'seated';
    if (this.w === 0) this.head = this.game.follow.headHeight;
    this.posed = false;
    if (s.swing !== undefined) this.vel[s.swing] += 0.7;
    const spot = s.spot;
    if (!spot || !LINES[spot]) return;
    const n = this.said.get(spot) ?? 0;
    this.said.set(spot, n + 1);
    this.game.events.emit('toast', { text: LINES[spot][n % LINES[spot].length], kind: 'place', ms: 3800 });
  }

  stand(): void {
    const s = this.current;
    if (!s) return;
    const pl = this.game.player;
    this.current = null;
    if (pl.mode === 'seated') pl.mode = 'foot';
    pl.heading = s.heading;
    pl.velocity.set(0, 0, 0);
    this.game.follow.headHeight = this.head;
  }

  update(dt: number): void {
    const g = this.game;
    const pl = g.player;
    if (!this.current) {
      this.timer -= dt;
      if (this.timer <= 0 && pl.mode === 'foot') {
        this.timer = 0.12;
        this.find();
      }
    } else {
      const i = g.input;
      const wants = !i.uiCapture && (Math.abs(i.moveX) > 0.2 || Math.abs(i.moveY) > 0.2 || i.wasPressed('jump') || (this.w > 0.5 && i.wasPressed('interact')));
      const b = pl.body.position;
      const gone = pl.mode !== 'seated' || pl.auto !== null || (b.x - this.x) ** 2 + (b.z - this.z) ** 2 > 2.25;
      if (wants || gone) this.stand();
    }
    this.swing(dt);
    const goal = this.current ? 1 : 0;
    if (this.w === 0 && goal === 0) return;
    this.w += (goal - this.w) * (1 - Math.exp(-dt * 9));
    if (Math.abs(goal - this.w) < 0.004) this.w = goal;
    this.pose();
  }

  private swing(dt: number): void {
    const mesh = this.mesh;
    if (!mesh || !this.swings.length) return;
    const p = this.game.player.body.position;
    const s0 = this.swings[0];
    const near = (p.x - s0.x) ** 2 + (p.z - s0.z) ** 2 < 90 * 90;
    mesh.visible = near;
    if (!near) return;
    let moving = 0;
    const used = this.current?.swing ?? -1;
    const steps = Math.max(1, Math.ceil(dt / 0.02));
    const h = dt / steps;
    for (let i = 0; i < this.swings.length; i++) {
      let a = this.angle[i];
      let v = this.vel[i];
      const L = this.swings[i].len;
      for (let k = 0; k < steps; k++) {
        let acc = (-9.81 / L) * Math.sin(a);
        if (i === used) acc += Math.abs(a) < 0.62 ? Math.sign(v || 1) * 0.42 : -v * 0.5; // legs pump until it is high enough
        else acc += -v * 0.32 + Math.sin(this.game.elapsed * 1.3 + i * 2) * 0.035 * this.game.env.wind;
        v += acc * h;
        a += v * h;
      }
      this.angle[i] = a;
      this.vel[i] = v;
      moving = Math.max(moving, Math.abs(a), Math.abs(v));
    }
    if (moving < 0.0015 && this.settled) return;
    this.settled = moving < 0.0015;
    this.place();
  }

  private place(): void {
    const mesh = this.mesh!;
    for (let i = 0; i < this.swings.length; i++) {
      const s = this.swings[i];
      // the hanging model points down from its pivot; forward swing lifts the seat towards +z
      _e.set(-this.angle[i], s.heading, 0, 'YXZ');
      this.m.compose(_v.set(s.x, s.y, s.z), _q.setFromEuler(_e), _one);
      mesh.setMatrixAt(i, this.m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private pose(): void {
    const g = this.game;
    const pl = g.player;
    const a = pl.avatar;
    const w = this.w;
    const s = this.current;
    if (a) {
      // clips may leave some bones alone, so every frame starts from the remembered standing pose
      if (!this.posed) {
        POSE.forEach(([n], i) => {
          const b = a.bones.get(n);
          if (b) this.saved[i].copy(b.quaternion);
        });
        this.posed = true;
      }
      for (let i = 0; i < POSE.length; i++) {
        const [n, x, y, z] = POSE[i];
        const bone = a.bones.get(n);
        if (!bone) continue;
        if (!s && w <= 0) continue;
        _t.copy(this.saved[i]).multiply(_q.setFromEuler(_e.set(x, y, z, 'XYZ')));
        if (s) bone.quaternion.copy(this.saved[i]).slerp(_t, w);
        else bone.quaternion.slerp(_t, w);
      }
      a.sit = w;
    }
    if (!s) return;
    let x = this.fx + (this.x - this.fx) * w;
    let z = this.fz + (this.z - this.fz) * w;
    let y = s.y;
    let tilt = 0;
    if (s.swing !== undefined) {
      const L = this.swings[s.swing].len;
      tilt = this.angle[s.swing];
      const fwd = Math.sin(tilt) * L * w;
      x += Math.sin(s.heading) * fwd;
      z += Math.cos(s.heading) * fwd;
      y += (1 - Math.cos(tilt)) * L * w;
    }
    pl.renderPos.set(x, y, z);
    let d = s.heading - pl.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    pl.heading += d * Math.min(1, w * 0.5);
    g.follow.headHeight = this.head - HEAD_DROP * w;
    if (a) {
      a.root.position.set(x, y - (HIP - s.h) * w, z);
      a.root.rotation.set(-tilt * 0.6 * w, pl.heading, 0, 'YXZ');
    }
  }
}

export function makeSeats(k: Kit, material: THREE.Material, ropes: THREE.BufferGeometry): Seats {
  return new Seats(k.game, k.seats, k.swings, material, ropes);
}

const _q = new THREE.Quaternion();
const _t = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
