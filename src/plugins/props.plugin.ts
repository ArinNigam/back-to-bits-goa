import { Quaternion, Vector3 } from 'three';
import type { Game } from '../core/game';
import { G_BOUNDARY, G_DYNAMIC, G_WORLD, groups, RAPIER } from '../physics/physics';
import { kinds, known, type Kind, type Prop } from './props/kinds';
import { Pose } from './props/pose';
import { Pool } from './props/pool';
import { sound, tilt } from './props/sports';

export const order = 85;
const SOLID = groups(G_DYNAMIC, G_WORLD | G_BOUNDARY);
const IDENTITY = new Quaternion();
const FREE = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const canKick = (a: Prop) => a.spec.ball || a.kind === 'bucket' || a.kind === 'cone' || a.kind === 'bottle';
const large = (a: Prop) => a.kind === 'chair' || a.kind === 'dustbin' || a.kind === 'stumps';

export class Props extends Pool {
  readonly pose: Pose;
  private target: Prop | null = null;
  private charging: Prop | null = null;
  private charge = 0;
  private readonly hand = new Vector3();
  private readonly chest = new Vector3();
  private readonly delta = new Vector3();
  private readonly aim = new Vector3();
  private readonly at = new Vector3();
  private readonly debug?: HTMLElement;
  private readonly meter = document.createElement('div');

  constructor(g: Game) {
    super(g);
    this.pose = new Pose(g);
    const grounds = this.sports.grounds;
    if (grounds) {
      for (const p of grounds.placements) {
        if (!known(p.kind) || p.kind === 'stumps') continue;
        const s = kinds[p.kind];
        this.spawn(p.kind, p.x, p.y + (s.ball ? 0 : p.kind === 'bucket' ? 0.012 : s.h), p.z, p.heading, 'grounds');
      }
      for (const w of grounds.stumps) this.spawn('stumps', w.x, w.y + 0.357, w.z, Math.atan2(w.bx, w.bz), 'grounds');
    }
    g.heroes.eachMarker('prop', (m) => {
      const k = String(m.extras.kind);
      // SAC owns shuttle and ttball. The outdoor football and SAC basketball
      // markers give the centre. Hostel and furniture markers give the floor.
      if (!known(k)) return;
      const { x, y, z } = m.position;
      const lift = k === 'football' || k === 'basketball' ? 0 : kinds[k].h + 0.006;
      this.spawn(k, x, y + lift, z, m.heading, m.placement + ':' + m.name);
    });
    const yard = (k: Kind, x: number, z: number, yaw = 0) =>
      this.spawn(k, x, g.campus.heightAt(x, z) + kinds[k].h + 0.02, z, yaw, 'campus');
    yard('football', 26, 36);
    yard('football', 39, 28);
    yard('football', 177, -114);
    // A-Mess front apron, just beyond the covered walkway.
    for (let i = 0; i < 4; i++) yard('chair', -10 + i * 0.73, -20 - i * 0.72, 0.68 + i * 0.11);
    yard('dustbin', -11.35, -18.7);
    yard('bucket', -10.7, -19.5);
    yard('bucket', -10.42, -19.88);

    g.interact.add({
      id: 'props:use',
      position: this.at,
      radius: 1.65,
      maxDy: 1.18,
      enabled: () => this.available() && !!this.target,
      label: () => this.label(),
      onUse: () => this.use(),
    });
    g.interact.add({
      id: 'props:throw',
      position: g.player.body.position,
      radius: 1,
      priority: 5,
      enabled: () => this.available() && !!this.held,
      label: () => (g.input.isTouch ? 'Throw' : 'Throw  ·  click'),
      onUse: () => this.throwHeld(),
    });
    g.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0 && !g.paused && this.available() && this.held) this.throwHeld();
    });
    this.meter.style.cssText =
      'position:absolute;bottom:18%;left:44%;width:12%;height:5px;border-radius:5px;background:#ffca48;transform-origin:left;display:none;box-shadow:0 1px 5px #3008';
    g.ui.appendChild(this.meter);
    if (g.url.get('props') === 'debug') {
      this.debug = document.createElement('div');
      this.debug.style.cssText =
        'position:absolute;right:12px;bottom:14%;background:#101d28dd;color:white;font:13px monospace;padding:7px 12px;border-radius:6px';
      g.ui.appendChild(this.debug);
    }
  }

  private available() {
    return !this.g.input.uiCapture && this.g.player.mode === 'foot' && !this.g.player.externalControl;
  }

  private label() {
    const a = this.target;
    if (!a) return null;
    if (large(a)) return a.spec.label + ' · Set upright';
    if (a.kind === 'football' && this.g.input.isTouch) return 'Kick';
    if (a.kind === 'football' && this.g.follow.pitch > 0.53) return 'Pick up ball  ·  F keep-up';
    return a.spec.label + ' · Pick up' + (canKick(a) && !this.g.input.isTouch ? '  ·  Hold F to kick' : '');
  }
  private use() {
    const a = this.target;
    if (!a || !a.body || !this.inReach(a)) return;
    if (large(a)) {
      const { x, y, z } = a.pos;
      const floor = this.g.physics.groundBelow(x, y + 0.15, z, 1.2);
      if (floor === null) return;
      this.hand.set(x, floor + a.spec.h + 0.014, z);
      for (let i = 0; i < a.body.numColliders(); i++) {
        const c = a.body.collider(i);
        const offset = c.translationWrtParent();
        if (offset) this.delta.copy(offset).applyQuaternion(a.upright).add(this.hand);
        else this.delta.copy(this.hand);
        if (this.g.physics.world.intersectionWithShape(this.delta, a.upright, c.shape, FREE, SOLID)) return;
      }
      this.place(a, this.hand);
      sound(this.g, a, 'pickup', 0.55);
    } else if (a.kind === 'football' && this.g.input.isTouch) this.kick(a, 0.28);
    else this.pickUp(a);
  }

  private inReach(a: Prop) {
    const p = this.g.player.body.position;
    this.chest.copy(p);
    this.chest.y += 0.93;
    this.delta.subVectors(a.pos, this.chest);
    return (
      this.delta.lengthSq() < 2.8 &&
      !this.g.physics.raycast(this.chest.x, this.chest.y, this.chest.z, this.delta.x, this.delta.y, this.delta.z, 1, SOLID)
    );
  }
  private direction() {
    const f = this.g.follow;
    return this.aim.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw));
  }

  kick(a: Prop, power = 0) {
    if (!canKick(a) || this.held || !a.body || a.cooldown > 0 || !this.inReach(a)) return false;
    power = Math.max(0, Math.min(1, power));
    const dir = this.direction(),
      loft = -this.g.follow.pitch;
    // Look down and tap F for a vertical keep-up. Hold for a driven shot.
    const juggle = a.kind === 'football' && power < 0.15 && (loft < -0.53 || a.touches > 0);
    const speed = juggle ? 0 : (10 + power * 18) * (a.spec.ball ? 1 : 0.62);
    const apex = this.g.player.body.position.y + 1.55;
    const lift = juggle
      ? Math.sqrt(39.2 * Math.max(0.06, apex - a.pos.y))
      : Math.max(1.8, 3.8 + power * 3.4 + speed * Math.max(-0.13, loft) * 0.77);
    if (!this.launch(a, dir.x * speed, lift, dir.z * speed)) return false;
    if (this.g.player.speed < 0.4) this.g.player.heading = this.g.follow.yaw + Math.PI;
    this.pose.kick(dir);
    sound(this.g, a, 'kick', 0.67 + power * 0.32);
    return true;
  }

  private freePath(a: Prop, from: Vector3, to: Vector3) {
    const d = this.delta.subVectors(to, from);
    return !this.g.physics.world.castShape(from, IDENTITY, d, a.sweep, 0, 1, false, FREE, SOLID);
  }
  private carry(a: Prop) {
    const p = this.g.player.body.position;
    this.chest.copy(p);
    this.chest.y += 1.18;
    this.hand.copy(this.chest).addScaledVector(this.direction(), Math.max(0.57, 0.34 + a.sweep.radius));
    const world = this.g.physics.world;
    if (
      a.pos.distanceToSquared(this.hand) > 6 ||
      !this.freePath(a, this.chest, this.hand) ||
      !this.freePath(a, a.pos, this.hand) ||
      world.intersectionWithShape(this.hand, IDENTITY, a.sweep, FREE, SOLID)
    )
      return false;
    a.prev.copy(a.pos);
    a.pos.copy(this.hand);
    a.oldRot.copy(a.rot);
    a.rot.copy(a.upright);
    return true;
  }
  pickUp(a: Prop) {
    if (this.held || !a.body || large(a) || !this.inReach(a) || !this.carry(a)) return false;
    a.body.setEnabled(false);
    a.touches = a.returnIn = 0;
    this.g.player.heading = this.g.follow.yaw + Math.PI;
    this.held = a;
    this.target = this.charging = null;
    sound(this.g, a, 'pickup', 0.72);
    return true;
  }
  private release(a: Prop) {
    this.held = null;
    this.place(a, a.pos);
    a.cooldown = 0.2;
  }
  throwHeld() {
    const a = this.held;
    if (!a) return false;
    const clear = this.carry(a);
    this.release(a);
    if (!clear) return false;
    const dir = this.direction(),
      p = this.g.player.body.position;
    const grounds = this.sports.grounds;
    const speed = a.kind === 'cricketball' ? 23 : a.spec.ball ? 12 : 8;
    this.delta.copy(dir).multiplyScalar(speed);
    this.delta.y = Math.max(1, 7 - this.g.follow.pitch * 6);
    // Aim assistance only close to the sight line. Solve the damped arc
    // for this world's fixed timestep. The rim/backboard still play live.
    if (grounds && (a.kind === 'basketball' || a.kind === 'cricketball')) {
      const basket = a.kind === 'basketball';
      let nearest = basket ? 11 : 26;
      for (const t of basket ? grounds.hoops : grounds.stumps) {
        const dx = t.x - a.pos.x,
          dz = t.z - a.pos.z,
          d = Math.hypot(dx, dz);
        if (d >= nearest || d < 0.2 || dx * dir.x + dz * dir.z < d * 0.981) continue;
        nearest = d;
        const h = this.g.physics.dt,
          n = Math.round((basket ? 0.64 + d * 0.078 : Math.max(0.21, d / 22)) / h);
        const k = 1 / (1 + a.spec.drag * h),
          span = (h * (1 - Math.pow(k, n))) / (1 - k);
        const fall = 19.6 * ((n * h - span) / a.spec.drag + 0.625 * h * h * n);
        this.delta.set(dx, t.y + (basket ? 0 : 0.39) - a.pos.y + fall, dz).divideScalar(span);
      }
    }
    this.launch(a, this.delta.x, this.delta.y, this.delta.z);
    a.shot.copy(p);
    sound(this.g, a, 'swish', 0.48);
    return true;
  }

  fixedUpdate(dt: number) {
    this.step(dt);
    const g = this.g,
      p = g.player.body.position;
    const enabled = this.available();
    if (this.held && (g.player.mode !== 'foot' || g.player.externalControl || !this.carry(this.held))) this.release(this.held);
    if (this.held && g.player.speed < 0.4) g.player.heading = g.follow.yaw + Math.PI;
    this.target = null;
    if (!enabled || this.held) return;
    let nearest = 2.75;
    for (const a of this.items) {
      if (!a.body || a.invalid || a === this.held) continue;
      const dx = a.pos.x - p.x,
        dz = a.pos.z - p.z,
        dy = a.pos.y - p.y;
      const d = dx * dx + dz * dz;
      if (d > 2.75 || dy > 1.96 || dy < -0.22) continue;
      // Use a bounded, off-centre shove for furniture. A hard kinematic
      // contact can crush a pile through the terrain against a wall.
      if (!a.spec.ball && a.cooldown <= 0 && d < (0.32 + a.spec.r) ** 2 && dy < 1.55 && g.player.speed > 0.45) {
        const v = g.player.velocity;
        if (dx * v.x + dz * v.z > 0 && this.inReach(a)) {
          const scale = Math.min(1, 2.9 / a.spec.kg);
          this.delta.set(v.x, 0.42, v.z).multiplyScalar(0.65 * scale);
          a.body.setLinvel(this.delta, true);
          this.delta.set(v.z, 0, -v.x).multiplyScalar(1.28 * scale);
          a.body.setAngvel(this.delta, true);
          a.cooldown = 0.36;
        }
      }
      if (a.kind === 'football' && a.cooldown <= 0 && dy < 0.44 && d < 0.49 * 0.49 && g.player.speed > 0.6) {
        const vel = g.player.velocity,
          speed = g.player.speed;
        if (dx * vel.x + dz * vel.z > 0.06 && a.velocity.dot(vel) < speed * speed * 1.2) {
          const run = speed > 4;
          this.launch(a, vel.x * (run ? 1.73 : 1.34), run ? 2.65 : 0.95, vel.z * (run ? 1.73 : 1.34));
          sound(g, a, 'kick', run ? 0.86 : 0.4, 1.09);
        }
      }
      if (d < nearest && (!large(a) || tilt(a) > 0.28) && this.inReach(a)) {
        this.target = a;
        this.at.copy(a.pos);
        nearest = d;
      }
    }
  }
  update(dt: number) {
    this.sync();

    const { input } = this.g;
    if (this.available() && !this.held && this.target && canKick(this.target) && input.consume('mount')) {
      this.charging = this.target;
      this.charge = 0;
    }
    if (this.charging) {
      if (!this.available() || !this.charging.body || !this.inReach(this.charging)) this.charging = null;
      else if (!input.isDown('mount')) {
        this.kick(this.charging, this.charge);
        this.charging = null;
      } else {
        this.charge = Math.min(1, this.charge + dt * 1.25);
        this.meter.style.transform = 'scaleX(' + this.charge + ')';
      }
    }
    this.meter.style.display = this.charging ? 'block' : 'none';
    if (this.debug && !(this.g.frame % 12)) {
      const s = this.stats();
      this.debug.textContent = 'Props  ' + s.live + ' live · ' + s.sleeping + ' sleeping · ' + s.stored + ' stored';
    }
    this.pose.update(dt, this.held);
    this.models.draw(this.items, this.g.alpha);
  }
  pausedUpdate() {
    this.sync();
    this.models.draw(this.items, this.g.alpha);
  }
}
export default function install(g: Game) {
  g.services.set('props', g.add(new Props(g)));
}
