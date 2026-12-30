import { Color, Quaternion, Vector3 } from 'three';
import type { Game } from '../../core/game';
import { RAPIER, WORLD_GROUPS } from '../../physics/physics';
import type { Hero } from '../../world/hero';
import { Barrier } from './barrier';
import { specs, type Kind } from './models';
import { Pose, routes, type Route } from './routes';

const mix: Kind[] = [
  'car',
  'bike',
  'bus',
  'auto',
  'suv',
  'scooter',
  'tempo',
  'car',
  'tanker',
  'bike',
  'car',
  'suv',
  'cycle',
  'scooter',
  'car',
  'tempo',
];
const paints = [0xe3e8ea, 0x28749c, 0xbc3530, 0x8eacb4, 0x394459, 0xcc5e29, 0xe6d8bc];
const centre = new Vector3(),
  rotation = new Quaternion();
const up = new Vector3(0, 1, 0);

function crowd(h: number) {
  if ((h >= 8 && h < 10) || (h >= 17 && h < 20)) return 16;
  if (h < 5) return 2;
  return h < 7 || h >= 22.5 ? 5 : 10;
}

export class Vehicle extends Pose {
  readonly body: RAPIER.RigidBody;
  readonly paint: Color;
  readonly width: number;
  readonly height: number;
  readonly length: number;
  readonly axle: number;
  readonly cruise: number;
  readonly previous = new Pose();
  active = false;
  solid = false;
  s = 0;
  speed = 0;
  wait = 0;
  cleared = false;
  yielding = false;
  brake = false;
  hornDelay = 0;
  passed = false;
  y = 0;
  oldY = 0;
  travel = 0;
  readonly main: boolean;
  readonly parked: boolean;
  readonly sound = { name: 'horn', x: 0, y: 0, z: 0, volume: 0.32, pitch: 1 };

  constructor(
    g: Game,
    readonly route: Route,
    readonly kind: Kind,
    index: number,
    readonly arm?: Barrier,
  ) {
    super();
    const [w, h, l, , axle, v] = specs[kind];
    this.width = w;
    this.height = h;
    this.length = l;
    this.axle = axle;
    this.cruise = v + (index % 4) * 0.38;
    this.main = route.trip === 'east' || route.trip === 'west';
    this.parked = route.trip === 'park';
    this.paint = new Color(
      kind === 'bus'
        ? 0x216298
        : kind === 'auto'
          ? 0x22262b
          : kind === 'tanker'
            ? 0xb93d23
            : kind === 'tempo'
              ? 0xf09d18
              : !this.main && kind === 'car'
                ? 0xfff9e8
                : paints[index % paints.length],
    );
    this.body = g.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setEnabled(false));
    g.physics.world.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, l / 2)
        .setCollisionGroups(WORLD_GROUPS)
        .setFriction(0),
      this.body,
    );
  }

  start(g: Game, s: number, speed: number) {
    this.s = s;
    this.speed = speed;
    this.active = true;
    this.cleared = this.yielding = this.brake = this.passed = false;
    this.wait = this.hornDelay = 0;
    this.route.sample(s, this);
    this.sync(g, true);
  }

  sync(g: Game, init = false) {
    const player = g.player.body.position;
    const near = (player.x - this.x) ** 2 + (player.z - this.z) ** 2 < 85 * 85;
    if (
      (this.active || this.parked) &&
      (init || near || (g.camera.position.x - this.x) ** 2 + (g.camera.position.z - this.z) ** 2 < 390 * 390)
    ) {
      this.y = g.campus.heightAt(this.x, this.z) + (this.parked ? 0.047 : 0.018);
    }
    if (init) {
      this.previous.x = this.x;
      this.previous.z = this.z;
      this.previous.yaw = this.yaw;
      this.oldY = this.y;
    }
    // A delayed model may arrive while the player is already standing in a
    // marked parking space. Wait for clearance before introducing that car.
    if (this.parked && !this.solid) {
      const dx = player.x - this.x,
        dz = player.z - this.z,
        sin = Math.sin(this.yaw),
        cos = Math.cos(this.yaw);
      this.active = Math.abs(dx * cos - dz * sin) > this.width / 2 + 0.5 || Math.abs(dx * sin + dz * cos) > this.length / 2 + 0.5;
    }
    const enable = this.active && near;
    if (this.solid && !enable) this.body.setEnabled(false);
    if (enable && (!this.solid || !this.parked)) {
      // Upright colliders: no inclined faces to launch a character controller.
      centre.set(this.x, this.y + this.height / 2, this.z);
      rotation.setFromAxisAngle(up, this.yaw);
      if (!this.solid) {
        this.body.setTranslation(centre, true);
        this.body.setRotation(rotation, true);
        this.body.setEnabled(true);
      }
      this.body.setNextKinematicTranslation(centre);
      this.body.setNextKinematicRotation(rotation);
    }
    this.solid = enable;
  }

  play(g: Game, name: string, volume: number) {
    const s = this.sound;
    s.name = name;
    s.x = this.x;
    s.y = this.y + 0.8;
    s.z = this.z;
    s.volume = volume;
    s.pitch = this.width < 1 ? 1.29 : this.width > 2 ? 0.86 : 1;
    g.events.emitAny('sfx', s);
  }

  private pedestrian(g: Game, dt: number) {
    const player = g.player,
      p = player.body.position;
    const dx = p.x - this.x,
      dz = p.z - this.z;
    this.hornDelay -= dt;
    this.yielding = false;
    if (Math.abs(dx) > 55 || Math.abs(dz) > 55) {
      this.passed = false;
      return Infinity;
    }
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw);
    const side = dx * cos - dz * sin,
      ahead = dx * sin + dz * cos;
    const gap = ahead - this.length / 2;
    const margin = player.mode === 'cycle' ? 1.5 : 0.87;
    if (!this.passed && Math.abs(side) < 26 && gap < 4 && gap > 0 && this.speed > 3 && this.kind !== 'cycle') {
      this.passed = true;
      this.play(g, this.width > 2 ? 'truck_pass' : 'engine_pass', 0.21);
    }
    // Also freeze alongside and underneath a jumper. A vehicle never becomes
    // a moving platform, even when a player drops directly onto the roof.
    if (Math.abs(side) > this.width / 2 + margin || ahead < -this.length / 2 - margin) return Infinity;
    if (gap > 2.2 + (this.speed * this.speed) / 8 + this.speed * 0.55) return Infinity;
    this.yielding = true;
    if (this.hornDelay <= 0 && this.speed > 0.15) {
      this.play(g, this.kind === 'cycle' ? 'bell' : this.kind === 'bus' ? 'bus_horn' : 'horn', 0.32);
      this.hornDelay = 9;
    }
    // A last-moment side contact gets a small lateral separating velocity.
    // The player's normal swept controller resolves it against scenery next
    // step. Never move the capsule directly or apply any vertical impulse.
    if (
      Math.abs(side) < this.width / 2 + 0.35 &&
      Math.abs(ahead) < this.length / 2 + 0.35 &&
      player.mode === 'foot' &&
      !player.externalControl &&
      player.body.grounded &&
      !player.wantsToMove &&
      g.boundary.distance(p.x, p.z) > 2
    ) {
      const sign = side < 0 ? -1 : 1;
      player.velocity.x = sign * cos * 0.52;
      player.velocity.z = -sign * sin * 0.52;
    }
    return Math.max(0, gap - 1.55);
  }

  move(g: Game, dt: number, leaderGap: number) {
    const r = this.route;
    const toStop = r.stop - this.s - (this.kind === 'scooter' ? 0 : this.length / 2);
    let target = this.cruise;
    let limit = Infinity;
    if (!this.main) {
      const avenue = r.trip === 'out' ? toStop > 0 : this.cleared && r.trip === 'in';
      const highway = r.trip === 'out' ? this.s > r.junction + 5 : this.s < r.junction - 20;
      target = highway ? this.cruise : avenue ? 7 : 5.2;
      if (Math.abs(this.s - r.bump) < 5) target = 2.15;
      if (!this.cleared) {
        if (toStop <= 0.005 && this.speed < 0.05) {
          this.wait += dt;
          if (this.arm) {
            if (this.wait >= 2.8) this.arm.request = true;
            if (this.arm.fraction === 1) this.cleared = true;
          } else if (this.wait >= 7) this.cleared = true;
        }
        if (!this.cleared) limit = Math.max(0, toStop);
      } else if (this.arm && toStop < -(this.length + 3.1)) this.arm.request = false;
    }
    // Leave both a standstill gap and a speed-dependent following distance.
    if (leaderGap < Infinity) {
      // Ease off early so a slower tempo doesn't collect a tightly packed convoy.
      target = Math.min(target, Math.max(0, (leaderGap - 3) / 1.32), 6 + leaderGap * 0.11);
      limit = Math.min(limit, Math.max(0, leaderGap - 2.1));
    }
    limit = Math.min(limit, this.pedestrian(g, dt));
    target = Math.min(target, Math.sqrt(7.5 * limit));
    const old = this.speed;
    this.speed = Math.min(limit / dt, Math.max(old - 5.5 * dt, Math.min(old + 2.6 * dt, target)));
    this.brake = this.speed < old - 0.02 || this.speed < 0.1;
    this.previous.x = this.x;
    this.previous.z = this.z;
    this.previous.yaw = this.yaw;
    this.oldY = this.y;
    this.s += dt * this.speed;
    this.travel += dt * this.speed;
    if (this.s >= r.length) this.active = false;
    else r.sample(this.s, this);
    this.sync(g);
  }
}

export class Flow {
  readonly vehicles: Vehicle[] = [];
  readonly lanes: Vehicle[][] = [[], []];
  readonly arms: Record<'in' | 'out', Barrier>;
  private readonly visits: Vehicle[];
  private readonly guard: Vector3;
  private readonly booth: Vector3;
  private greeted = false;
  private greetingDelay = 0;
  private curfewDelay = 0;
  private delay = 0;
  private next = 0;
  private elapsed = 0;
  private streetHorn = 13;

  constructor(
    private g: Game,
    gate: Hero,
  ) {
    const r = routes(g.campus, gate);
    this.guard = gate.marker('npc', 'guard_gate')!.position;
    this.booth = gate.marker('npc', 'guard_canopy')!.position;
    this.arms = { in: new Barrier(g, gate, 'in'), out: new Barrier(g, gate, 'out') };
    const count = crowd(g.env.hours);
    for (let dir = 0; dir < 2; dir++) {
      const route = dir === 0 ? r.east : r.west;
      const mid = route.nearest([-237, 465]);
      for (let i = 0; i < mix.length; i++) {
        const k = (i + (dir === 0 ? 2 : 6)) % mix.length;
        // The cyclist uses the left shoulder of the far carriageway, away
        // from the slip roads. Otherwise the whole highway slows to 6 m/s.
        const kind = mix[k] === 'cycle' && dir === 0 ? 'bike' : mix[k];
        const v = new Vehicle(g, kind === 'cycle' ? r.shoulder : route, kind, i + dir * 3);
        this.lanes[dir].push(v);
        if (i < count) {
          const offset = count === 2 ? 0.24 * route.length : dir === 0 ? -31 : -12;
          const s = (mid + offset + (i / count) * route.length) % route.length;
          v.start(g, s, v.cruise);
        }
        this.vehicles.push(v);
      }
    }
    for (const m of gate.markersOf('park')) {
      const v = new Vehicle(g, r.park, m.extras.kind === 'auto' ? 'auto' : 'car', 0);
      v.x = m.position.x;
      v.z = m.position.z;
      v.yaw = m.heading;
      v.active = true;
      v.sync(g, true);
      this.vehicles.push(v);
    }
    this.visits = [
      new Vehicle(g, r.in, 'car', 0, this.arms.in),
      new Vehicle(g, r.out, 'suv', 4, this.arms.out),
      new Vehicle(g, r.delivery, 'scooter', 2),
      new Vehicle(g, r.in, 'suv', 1, this.arms.in),
      new Vehicle(g, r.out, 'car', 0, this.arms.out),
    ];
    this.vehicles.push(...this.visits);
    if (count > 2) {
      // Keep a boot or background arrival from putting a moving body on top of a spawn.
      const pose = new Pose();
      for (const v of this.visits.slice(0, 2)) {
        let s = v.route.stop - (v.route.trip === 'in' ? 11 : 54);
        v.route.sample(s, pose);
        if (Math.hypot(g.player.body.position.x - pose.x, g.player.body.position.z - pose.z) < 6) s -= 16;
        v.start(g, s, v.route.trip === 'in' ? 4 : 6);
      }
      this.next = 2;
      this.delay = 13;
    } else this.delay = 42;
    g.events.on('boundaryHit', ({ x, z }) => {
      if (this.curfew() && z > 426 && x > -355 && x < -162 && this.curfewDelay <= 0) {
        this.curfewDelay = 9;
        g.events.emit('say', { who: 'Guard', text: 'Beta, curfew hai. Highway pe mat jao, wapas aao!', ms: 3500 });
      }
    });
  }

  private curfew() {
    return this.g.env.hours >= 22.5 || this.g.env.hours < 6;
  }

  private dispatch(dt: number, count: number) {
    this.delay -= dt;
    if (this.delay > 0) return;
    const v = this.visits[this.next],
      trip = v.route.trip;
    // Reserve the delivery pull-in and its shared exit while occupied. A
    // stopped player can hold this reservation indefinitely without a timeout.
    for (const other of this.visits) {
      if (!other.active) continue;
      const t = other.route.trip;
      if (t === trip) return;
      if (t === 'delivery' || trip === 'delivery') {
        // Once beyond the last playable part of the exit, the following
        // trip still has the entire approach plus its guard stop ahead.
        if (!other.cleared || other.s < other.route.stop + (t === 'in' || trip === 'in' ? 15 : 125)) return;
      }
    }
    const p = this.g.player.body.position,
      start = v.route.points[0];
    if ((p.x - start[0]) ** 2 + (p.z - start[1]) ** 2 < 55 * 55) return;
    v.start(this.g, 0, trip === 'out' ? 6 : v.cruise);
    this.next = (this.next + 1) % this.visits.length;
    this.delay = count === 2 ? 145 : count === 16 ? 21 : 34;
  }

  fixedUpdate(dt: number) {
    const g = this.g,
      p = g.player.body.position;
    this.greetingDelay -= dt;
    this.curfewDelay -= dt;
    const guard = p.distanceToSquared(this.guard) < p.distanceToSquared(this.booth) ? this.guard : this.booth;
    const d = p.distanceToSquared(guard);
    if (d < 36 && !this.greeted && this.greetingDelay <= 0) {
      this.greeted = true;
      this.greetingDelay = 8;
      g.events.emit('say', {
        who: 'Guard',
        text: this.curfew() ? 'Curfew hai beta, ab bahar nahi.' : 'Namaste beta! ID card hai na?',
        x: guard.x,
        y: guard.y + (guard === this.booth ? 1.28 : 1.86),
        z: guard.z,
        ms: 2900,
      });
    } else if (d > 144) this.greeted = false;
    this.elapsed += dt;
    const cam = g.camera.position;
    // Far from the whole gate district use a coarse traffic clock. The player
    // always gets full fixed steps even with the photo camera far away.
    if (p.z < 135 && cam.z < 135) {
      if (this.elapsed < 0.25) return;
      dt = this.elapsed;
    }
    this.elapsed = 0;
    const count = crowd(g.env.hours);
    this.dispatch(dt, count);
    this.streetHorn -= dt;
    for (const lane of this.lanes) {
      let n = 0,
        first = Infinity,
        empty: Vehicle | undefined;
      for (const v of lane) {
        if (!v.active) {
          empty ??= v;
          continue;
        }
        n++;
        first = Math.min(first, v.s);
        let gap = Infinity;
        for (const u of lane) if (u.active && u.route === v.route && u.s > v.s) gap = Math.min(gap, u.s - v.s - (u.length + v.length) / 2);
        v.move(g, dt, gap);
        if (
          this.streetHorn < 0 &&
          count > 2 &&
          v.kind !== 'cycle' &&
          Math.abs(v.x + 240) < 22 &&
          Math.abs(p.z - v.z) < 68 &&
          Math.abs(p.x - v.x) < 65
        ) {
          v.play(g, v.kind === 'bus' ? 'bus_horn' : 'horn', 0.19);
          this.streetHorn = 21 + (v.cruise % 5) * 4;
        }
      }
      if (empty && n < count && first > (lane[0].route.length / count) * 0.72) empty.start(g, 0, empty.cruise);
    }
    for (const v of this.vehicles) {
      if (v.parked) v.sync(g);
      else if (!v.main && v.active) v.move(g, dt, Infinity);
    }
    this.arms.in.step(dt, p);
    this.arms.out.step(dt, p);
  }
}
