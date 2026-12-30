// The carrom board: eight men, the queen and a striker that really knocks them about.
// Flat discs on a square board, worked out here (no Rapier bodies: they are 3 cm wide); drawn by Props.
import * as THREE from 'three';
import type { Props } from './common_props';

const HALF = 0.37;
const POCKET = 0.34;
const POCKET_R = 0.033;
const MAN = 0.0165;
const STRIKER = 0.0215;
const BASE = 0.24;
const DRAG = 0.85; // m/s lost per second on the powdered board

interface Disc {
  id: number;
  r: number;
  m: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  on: boolean;
}

export interface ShotResult {
  potted: number;
  foul: boolean;
  cleared: boolean;
}

export class Carrom {
  readonly men: Disc[] = [];
  readonly striker: Disc;
  moving = false;
  private potted = 0;
  private foul = false;
  private done: ((r: ShotResult) => void) | null = null;
  private p = new THREE.Vector3();
  /** the first drawing after a change */
  private dirty = true;

  constructor(
    private props: Props,
    private top: THREE.Vector3,
    private q: THREE.Quaternion,
  ) {
    for (let i = 0; i < 9; i++) this.men.push({ id: props.add(i === 0 ? 'queen' : i % 2 ? 'white' : 'black'), r: MAN, m: 1, x: 0, z: 0, vx: 0, vz: 0, on: true });
    this.striker = { id: props.add('striker'), r: STRIKER, m: 2.6, x: 0, z: BASE, vx: 0, vz: 0, on: true };
    this.rack();
  }

  /** the opening flower: queen in the middle, eight men round it */
  rack(): void {
    this.men.forEach((d, i) => {
      const a = (i * Math.PI) / 4;
      d.x = i ? Math.cos(a) * 0.046 : 0;
      d.z = i ? Math.sin(a) * 0.046 : 0;
      d.vx = d.vz = 0;
      d.on = true;
    });
    this.dirty = true;
  }

  /** Flick the striker from the base line on side `side` (0..3, quarter turns) at one of the men. */
  shoot(side: number, skill: number, done: (r: ShotResult) => void): boolean {
    if (this.moving) return false;
    const left = this.men.filter((d) => d.on);
    if (!left.length) this.rack();
    const aim = (left.length ? left : this.men)[Math.floor(Math.random() * (left.length || 9))];
    const s = this.striker;
    const a = (side * Math.PI) / 2;
    const along = THREE.MathUtils.clamp((aim.x * Math.cos(a) - aim.z * Math.sin(a)) * 0.6, -0.17, 0.17);
    s.x = Math.cos(a) * along + Math.sin(a) * BASE;
    s.z = -Math.sin(a) * along + Math.cos(a) * BASE;
    s.on = true;
    const err = (Math.random() - 0.5) * 0.2 * (1 - skill);
    const dir = Math.atan2(aim.x - s.x, aim.z - s.z) + err;
    const v = 1.35 + Math.random() * 0.75;
    s.vx = Math.sin(dir) * v;
    s.vz = Math.cos(dir) * v;
    this.potted = 0;
    this.foul = false;
    this.done = done;
    this.moving = true;
    return true;
  }

  private step(dt: number): boolean {
    const all = [...this.men, this.striker];
    let live = false;
    for (const d of all) {
      if (!d.on) continue;
      const v = Math.hypot(d.vx, d.vz);
      if (v < 0.012) {
        d.vx = d.vz = 0;
        continue;
      }
      live = true;
      const k = Math.max(0, v - DRAG * dt) / v;
      d.vx *= k;
      d.vz *= k;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      if (Math.hypot(Math.abs(d.x) - POCKET, Math.abs(d.z) - POCKET) < POCKET_R) {
        d.on = false;
        d.vx = d.vz = 0;
        if (d === this.striker) this.foul = true;
        else this.potted++;
        continue;
      }
      const lim = HALF - d.r;
      if (Math.abs(d.x) > lim) {
        d.x = Math.sign(d.x) * lim;
        d.vx *= -0.72;
      }
      if (Math.abs(d.z) > lim) {
        d.z = Math.sign(d.z) * lim;
        d.vz *= -0.72;
      }
    }
    for (let i = 0; i < all.length; i++) {
      const a = all[i];
      if (!a.on) continue;
      for (let j = i + 1; j < all.length; j++) {
        const b = all[j];
        if (!b.on) continue;
        let nx = b.x - a.x;
        let nz = b.z - a.z;
        const d = Math.hypot(nx, nz);
        const gap = a.r + b.r - d;
        if (gap <= 0 || d < 1e-6) continue;
        nx /= d;
        nz /= d;
        const im = 1 / a.m + 1 / b.m;
        a.x -= (nx * gap) / a.m / im;
        a.z -= (nz * gap) / a.m / im;
        b.x += (nx * gap) / b.m / im;
        b.z += (nz * gap) / b.m / im;
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel >= 0) continue;
        const J = (-1.9 * rel) / im;
        a.vx -= (nx * J) / a.m;
        a.vz -= (nz * J) / a.m;
        b.vx += (nx * J) / b.m;
        b.vz += (nz * J) / b.m;
        live = true;
      }
    }
    return live;
  }

  update(dt: number): void {
    if (this.moving) {
      let live = true;
      const h = Math.min(dt, 0.05) / 6;
      for (let i = 0; i < 6 && live; i++) live = this.step(h);
      this.dirty = true;
      if (!live) {
        this.moving = false;
        const r = { potted: this.potted, foul: this.foul, cleared: this.men.every((d) => !d.on) };
        this.striker.on = true;
        this.striker.x = 0;
        this.striker.z = BASE;
        const f = this.done;
        this.done = null;
        f?.(r);
        if (r.cleared) this.rack();
      }
    }
    if (!this.dirty) return;
    this.dirty = false;
    for (const d of [...this.men, this.striker]) {
      this.props.show(d.id, d.on);
      if (!d.on) continue;
      this.p.set(d.x, 0.002, d.z).applyQuaternion(this.q).add(this.top);
      this.props.put(d.id, this.p, this.q);
    }
  }
}
