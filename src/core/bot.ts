// Scripted control of the player: used by automated tests (fast, simulation only) and by anything
// that wants the character to walk somewhere on its own in real time (cutscenes, the trailer camera).
import type { Game } from './game';
import type { Action } from './input';

export interface WalkOptions {
  run?: boolean;
  /** how close counts as arrived, metres (default 0.6) */
  tol?: number;
  /** simulation: give up after this many 60 Hz steps (default 3600 = one minute) */
  maxSteps?: number;
  /** real time: give up after this many seconds (default 60) */
  timeout?: number;
  /** jump when stuck against a low obstacle (default true) */
  hop?: boolean;
}

export interface WalkResult {
  reached: boolean;
  steps: number;
  x: number;
  y: number;
  z: number;
  /** remaining horizontal distance to the target */
  dist: number;
}

export class Bot {
  private token = 0;

  constructor(private game: Game) {}

  /** Put the player at (x, z) on the ground (or at an explicit height). */
  teleport(x: number, z: number, y?: number, heading?: number): void {
    const g = this.game;
    const ground = g.physics.groundBelow(x, (y ?? g.campus.heightAt(x, z)) + 1.2, z, 60) ?? g.campus.heightAt(x, z);
    g.player.respawnAt(x, (y ?? ground) + 0.05, z);
    if (heading !== undefined) g.player.heading = heading;
    g.boundary?.lastSafe.set(x, (y ?? ground) + 0.05, z);
  }

  /** Aim the follow camera (degrees). yaw 0 puts the camera south of the player looking north. */
  look(yawDeg: number, pitchDeg?: number, dist?: number): void {
    const f = this.game.follow;
    f.yaw = (yawDeg * Math.PI) / 180;
    if (pitchDeg !== undefined) f.pitch = (pitchDeg * Math.PI) / 180;
    if (dist !== undefined) f.distance = dist;
  }

  press(action: Action): void {
    this.game.input.press(action);
  }

  // ------------------------------------------------------------ simulation only (tests)

  /** Walk straight towards (x, z) by stepping the simulation. Synchronous; pause the game first. */
  simWalk(x: number, z: number, opts: WalkOptions = {}): WalkResult {
    const g = this.game;
    const p = g.player;
    const tol = opts.tol ?? 0.6;
    const max = opts.maxSteps ?? 3600;
    let steps = 0;
    let lastX = p.body.position.x;
    let lastZ = p.body.position.z;
    let stuck = 0;
    let dist = Infinity;
    for (; steps < max; steps++) {
      const pos = p.body.position;
      const dx = x - pos.x;
      const dz = z - pos.z;
      dist = Math.hypot(dx, dz);
      if (dist <= tol) break;
      p.setWish(dx / dist, dz / dist, !!opts.run);
      if (steps % 30 === 29) {
        const moved = Math.hypot(pos.x - lastX, pos.z - lastZ);
        lastX = pos.x;
        lastZ = pos.z;
        stuck = moved < 0.15 ? stuck + 1 : 0;
        if (stuck >= 1 && opts.hop !== false) p.queueJump();
        if (stuck >= 6) break;
      }
      g.stepFixed(1);
    }
    p.setWish(0, 0);
    const pos = p.body.position;
    return { reached: dist <= tol, steps, x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2), dist: +dist.toFixed(2) };
  }

  /** Walk through a list of [x, z] waypoints. Stops at the first one that cannot be reached. */
  simPath(points: [number, number][], opts: WalkOptions = {}): WalkResult & { failedAt: number } {
    let res: WalkResult = { reached: true, steps: 0, x: 0, y: 0, z: 0, dist: 0 };
    let total = 0;
    for (let i = 0; i < points.length; i++) {
      res = this.simWalk(points[i][0], points[i][1], opts);
      total += res.steps;
      if (!res.reached) return { ...res, steps: total, failedAt: i };
    }
    return { ...res, steps: total, failedAt: -1 };
  }

  /** Let the simulation run for a number of seconds without input (things settle, doors finish opening). */
  simWait(seconds: number): void {
    this.game.player.setWish(0, 0);
    this.game.stepFixed(Math.round(seconds * 60));
  }

  // ------------------------------------------------------------ real time

  /** Walk to (x, z) while the game runs normally. Resolves true when the player arrives. */
  walkTo(x: number, z: number, opts: WalkOptions = {}): Promise<boolean> {
    const g = this.game;
    const p = g.player;
    const my = ++this.token;
    const tol = opts.tol ?? 0.6;
    const deadline = g.elapsed + (opts.timeout ?? 60);
    let lastX = p.body.position.x;
    let lastZ = p.body.position.z;
    let check = g.elapsed + 0.5;
    return new Promise((resolve) => {
      const tick = () => {
        if (my !== this.token) return resolve(false);
        const pos = p.body.position;
        const dx = x - pos.x;
        const dz = z - pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= tol || g.elapsed > deadline) {
          p.auto = null;
          return resolve(dist <= tol);
        }
        const jump = g.elapsed > check && Math.hypot(pos.x - lastX, pos.z - lastZ) < 0.15 && opts.hop !== false;
        if (g.elapsed > check) {
          check = g.elapsed + 0.5;
          lastX = pos.x;
          lastZ = pos.z;
        }
        p.auto = { x: dx / dist, z: dz / dist, run: !!opts.run, jump };
        requestAnimationFrame(tick);
      };
      tick();
    });
  }

  /** Follow waypoints in real time. Uses game.nav for the legs when `route` is true and a nav graph exists. */
  async path(points: [number, number][], opts: WalkOptions & { route?: boolean } = {}): Promise<boolean> {
    for (const [x, z] of points) {
      let legs: [number, number][] = [[x, z]];
      if (opts.route && this.game.nav) {
        const pos = this.game.player.body.position;
        const r = this.game.nav.route(pos.x, pos.z, x, z);
        if (r && r.length) legs = [...r.map((q) => [q.x, q.z] as [number, number]), [x, z]];
      }
      for (const [lx, lz] of legs) {
        if (!(await this.walkTo(lx, lz, opts))) return false;
      }
    }
    return true;
  }

  stop(): void {
    this.token++;
    this.game.player.auto = null;
  }
}
