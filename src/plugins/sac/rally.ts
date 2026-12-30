// The shuttles and balls flying between the players that the NPC layer puts on the courts and tables.
// Looks only (plain arcs, no bodies); drawn while their hall is drawn and people are installed.
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import type { HallId, Halls } from './halls';
import { ballGeometry, shuttleGeometry } from './gear';

interface Rally {
  mesh: THREE.Mesh;
  hall: HallId;
  a: THREE.Vector3;
  b: THREE.Vector3;
  tt: boolean;
  /** squash: metres from each player to the front wall, and which leg the ball is on (0 = to the wall, 1 = back) */
  wall?: [number, number];
  leg: number;
  t: number;
  /** seconds for this stroke */
  T: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  peak: number;
  away: boolean;
}

export class Rallies implements System {
  /** tests read this */
  readonly list: Rally[] = [];
  private side = new THREE.Vector3();
  /** towards the front wall of the squash court (the model's +x) */
  private front = new THREE.Vector3(1, 0, 0);

  constructor(
    private game: Game,
    private halls: Halls,
    mat: THREE.Material,
  ) {
    const shuttle = shuttleGeometry();
    const ball = ballGeometry(0.022);
    this.front.transformDirection(halls.hero.root.matrixWorld);
    const by = new Map<string, THREE.Vector3[]>();
    const walls = new Map<string, number[]>();
    for (const m of halls.hero.markersOf('npc')) {
      const sport = m.extras.sport;
      if (sport !== 'badminton' && sport !== 'tt' && sport !== 'squash') continue;
      const k = `${sport}:${m.extras.court}`;
      by.set(k, [...(by.get(k) ?? []), m.position]);
      walls.set(k, [...(walls.get(k) ?? []), Number(m.extras.wall) || 6]);
    }
    for (const [k, [a, b]] of by) {
      if (!b) continue;
      const tt = k.startsWith('tt');
      const squash = k.startsWith('squash');
      const mesh = new THREE.Mesh(squash ? ballGeometry(0.024, '#16171a') : tt ? ball : shuttle, mat);
      mesh.visible = false;
      halls.signGroup.add(mesh);
      const r: Rally = { mesh, hall: squash ? 'squash' : tt ? 'tt' : 'badminton', a, b, tt, leg: 1, t: 0, T: 1, from: new THREE.Vector3(), to: a.clone().setY(a.y + 1), peak: 1, away: false };
      if (squash) r.wall = walls.get(k) as [number, number];
      this.list.push(r);
      this.next(r);
    }
  }

  /** Squash: the hitter drives the ball onto the front wall, it comes back and bounces once before the other player. */
  private nextSquash(r: Rally, wall: [number, number]): void {
    r.t = 0;
    r.from.copy(r.to);
    r.leg = 1 - r.leg;
    if (r.leg === 0) {
      r.away = !r.away;
      const p = r.away ? r.a : r.b;
      const d = r.away ? wall[0] : wall[1];
      const w = (Math.random() - 0.5) * 2.4;
      r.to.copy(p).addScaledVector(this.front, d - 0.03);
      r.to.x += -this.front.z * w;
      r.to.z += this.front.x * w;
      r.to.y = p.y + 0.9 + Math.random() * 1.3;
      r.T = 0.3 + Math.random() * 0.1;
    } else {
      const q = r.away ? r.b : r.a;
      r.to.copy(q).addScaledVector(this.front, 0.5);
      r.to.y = q.y + 0.75 + Math.random() * 0.35;
      r.T = 0.78 + Math.random() * 0.2;
    }
  }

  private next(r: Rally): void {
    if (r.wall) return this.nextSquash(r, r.wall);
    r.t = 0;
    r.away = !r.away;
    r.from.copy(r.to);
    const [p, q] = r.away ? [r.a, r.b] : [r.b, r.a];
    const d = this.side.copy(q).sub(p).setY(0);
    d.normalize();
    const w = (Math.random() - 0.5) * (r.tt ? 0.5 : 0.9);
    // the stroke ends in front of the receiver's hand
    r.to.copy(q).addScaledVector(d, r.tt ? -0.55 : -0.45);
    r.to.x += -d.z * w;
    r.to.z += d.x * w;
    r.to.y = q.y + (r.tt ? 0.98 : 1.7 + Math.random() * 0.5);
    r.T = r.tt ? 0.62 + Math.random() * 0.12 : 1.05 + Math.random() * 0.55;
    r.peak = r.tt ? 0 : 1.1 + (r.T - 1) * 3.2;
  }

  update(dt: number): void {
    const people = this.game.services.has('npc');
    for (const r of this.list) {
      const on = people && this.halls.isShown(r.hall);
      r.mesh.visible = on;
      if (!on) continue;
      r.t += dt / r.T;
      if (r.t >= 1) this.next(r);
      const k = r.t;
      if (r.wall) {
        const p = r.mesh.position.lerpVectors(r.from, r.to, k);
        if (r.leg === 0) p.y += 4 * 0.12 * k * (1 - k);
        else {
          // off the wall, one bounce on the floor at 62 % of the way, then up to the racket
          const floor = Math.min(r.a.y, r.b.y) + 0.03;
          const u = k < 0.62 ? k / 0.62 : (k - 0.62) / 0.38;
          p.y = k < 0.62 ? THREE.MathUtils.lerp(r.from.y, floor, u * u) : THREE.MathUtils.lerp(floor, r.to.y, 1 - (1 - u) ** 2);
        }
        continue;
      }
      const p = r.mesh.position.lerpVectors(r.from, r.to, r.tt ? k : 1 - (1 - k) ** 1.35);
      if (r.tt) {
        // over the net, one bounce at 70 % of the way
        const table = r.a.y + 0.785;
        const y0 = r.from.y;
        p.y = k < 0.7 ? THREE.MathUtils.lerp(y0, table, k / 0.7) + 4 * 0.13 * (k / 0.7) * (1 - k / 0.7) : THREE.MathUtils.lerp(table, r.to.y, (k - 0.7) / 0.3) + 4 * 0.03 * ((k - 0.7) / 0.3) * (1 - (k - 0.7) / 0.3);
      } else {
        const s = 1 - (1 - k) ** 1.35;
        p.y += 4 * r.peak * s * (1 - s);
        const dir = this.side.copy(r.to).sub(r.from);
        dir.y += 4 * r.peak * (1 - 2 * s);
        r.mesh.quaternion.setFromUnitVectors(DOWN, dir.normalize());
      }
    }
  }
}
const DOWN = new THREE.Vector3(0, -1, 0);
