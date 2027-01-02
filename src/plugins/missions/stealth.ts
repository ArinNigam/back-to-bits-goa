// People who must not see you: a patrol along waypoints with a cone of sight drawn on the floor.
// Seen = inside the cone (or very close), on the same floor, and nothing solid in between. Being seen fills the
// alert; at 1 you are caught. Running close behind somebody is heard.
import * as THREE from 'three';
import type { NpcHandle } from '../npc/types';
import type { Ctx, V3 } from './engine';

export interface Stop extends V3 {
  /** seconds to stand here */
  wait?: number;
  /** while standing, look at this point */
  look?: V3;
  /** while standing, sweep the gaze this far to both sides (radians) */
  sweep?: number;
}

export interface GuardOpts {
  npc: NpcHandle;
  route: Stop[];
  speed?: number;
  /** half angle of sight, radians */
  fov?: number;
  range?: number;
  /** go back and forth along the route instead of round it */
  pingpong?: boolean;
  name: string;
}

interface Guard extends Required<Omit<GuardOpts, 'route'>> {
  route: Stop[];
  k: number;
  dir: 1 | -1;
  hold: number;
  cone: THREE.Mesh;
  sees: boolean;
  gaze: number;
  t: number;
}

export class Watch {
  /** 0..1 */
  alert = 0;
  /** who saw the player when the alert filled */
  caughtBy: string | null = null;
  /** no one sees anything while false (scenes) */
  on = true;
  readonly guards: Guard[] = [];
  private mat = new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, fog: false });
  private hot = new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide, fog: false });
  private off: () => void;

  constructor(
    private c: Ctx,
    private o: { fill?: number; drain?: number; label?: string } = {},
  ) {
    this.off = c.every((dt) => this.update(dt));
    c.onEnd(() => this.dispose(), true);
  }

  add(o: GuardOpts): Guard {
    const fov = o.fov ?? 0.62;
    const range = o.range ?? 10;
    const geo = new THREE.CircleGeometry(1, 20, -Math.PI / 2 - fov, fov * 2);
    geo.rotateX(-Math.PI / 2);
    const cone = new THREE.Mesh(geo, this.mat);
    cone.renderOrder = 4;
    cone.frustumCulled = false;
    cone.name = 'mission_cone';
    this.c.g.scene.add(cone);
    const g: Guard = { npc: o.npc, route: o.route, speed: o.speed ?? 1.35, fov, range, pingpong: o.pingpong ?? true, name: o.name, k: 0, dir: 1, hold: o.route[0]?.wait ?? 0, cone, sees: false, gaze: o.npc.heading, t: Math.random() * 6 };
    this.guards.push(g);
    return g;
  }

  dispose(): void {
    this.off();
    for (const g of this.guards) {
      this.c.g.scene.remove(g.cone);
      g.cone.geometry.dispose();
    }
    this.guards.length = 0;
    this.mat.dispose();
    this.hot.dispose();
  }

  /** Would somebody standing at `p` be seen right now? (for tests and for hints) */
  seen(g: Guard, p: V3): boolean {
    const a = g.npc.position;
    if (Math.abs(p.y - a.y) > 1.6) return false;
    const dx = p.x - a.x;
    const dz = p.z - a.z;
    const d = Math.hypot(dx, dz);
    if (d > g.range) return false;
    if (d > 1.25) {
      let da = Math.atan2(dx, dz) - g.gaze;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > g.fov) return false;
    }
    if (d < 0.3) return true;
    const hit = this.c.g.physics.raycast(a.x, a.y + 1.5, a.z, dx / d, (p.y + 1.1 - (a.y + 1.5)) / d, dz / d, d - 0.25);
    return !hit;
  }

  private update(dt: number): void {
    const c = this.c;
    const me = c.me;
    let seen = false;
    let near = Infinity;
    for (const g of this.guards) {
      if (!g.npc.alive) continue;
      g.t += dt;
      const a = g.npc.position;
      const stop = g.route[g.k];
      if (stop) {
        const d = Math.hypot(stop.x - a.x, stop.z - a.z);
        if (g.hold > 0) {
          g.hold -= dt;
          g.npc.steer(stop.x, stop.z, 0);
          if (stop.look) g.npc.face(stop.look.x, stop.look.z);
          if (g.hold <= 0) this.next(g);
        } else if (d < 0.45) {
          if (stop.wait) g.hold = stop.wait;
          else this.next(g);
        } else g.npc.steer(stop.x, stop.z, g.speed);
      }
      // where the eyes point: the body's heading, plus a slow sweep while standing
      const standing = g.hold > 0 || !stop;
      const base = standing && stop?.look ? Math.atan2(stop.look.x - a.x, stop.look.z - a.z) : g.npc.heading;
      const sweep = standing && stop?.sweep ? Math.sin(g.t * 0.9) * stop.sweep : 0;
      let turn = base + sweep - g.gaze;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      g.gaze += turn * Math.min(1, dt * 6);
      g.sees = this.on && this.seen(g, me);
      const d = Math.hypot(me.x - a.x, me.z - a.z);
      if (Math.abs(me.y - a.y) < 1.6) near = Math.min(near, d);
      if (g.sees) {
        seen = true;
        // close is quick, far leaves a moment to step back
        this.alert += dt * (this.o.fill ?? 1) * (d < 3 ? 3.2 : d < 6 ? 1.5 : 0.8);
        if (this.alert >= 1 && !this.caughtBy) this.caughtBy = g.name;
      } else if (this.on && d < 5.5 && Math.abs(me.y - a.y) < 1.6 && c.g.player.speed > 4.2) {
        // running feet behind somebody
        seen = true;
        this.alert += dt * 0.55;
        g.npc.face(me.x, me.z);
        if (this.alert >= 1 && !this.caughtBy) this.caughtBy = g.name;
      }
      // the cone on the floor, shortened where a wall stands in the way
      const fx = Math.sin(g.gaze);
      const fz = Math.cos(g.gaze);
      const wall = c.g.physics.raycast(a.x, a.y + 1.2, a.z, fx, 0, fz, g.range);
      const len = wall ? Math.max(1.2, wall.toi) : g.range;
      g.cone.position.set(a.x, a.y + 0.07, a.z);
      g.cone.rotation.y = g.gaze;
      g.cone.scale.set(len, 1, len);
      g.cone.material = g.sees ? this.hot : this.mat;
      g.cone.visible = this.on;
    }
    if (!seen) this.alert = Math.max(0, this.alert - dt * (this.o.drain ?? 0.3));
    this.alert = Math.min(1, this.alert);
    c.meter(this.o.label ?? (seen ? 'Seen!' : near < 9 ? 'Close...' : 'Nobody has seen you'), this.alert, seen);
  }

  private next(g: Guard): void {
    if (g.route.length < 2) return;
    let k = g.k + g.dir;
    if (k >= g.route.length || k < 0) {
      if (g.pingpong) {
        g.dir = -g.dir as 1 | -1;
        k = g.k + g.dir;
      } else k = 0;
    }
    g.k = k;
    g.hold = 0;
  }
}
