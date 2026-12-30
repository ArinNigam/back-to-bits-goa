// The cycle: a borrowed roadster you ride for the fun of it.
//
//   cycle/spec.ts    measurements of the machine and the numbers of the ride
//   cycle/model.ts   the machine itself, built in code (six instanced parts)
//   cycle/fleet.ts   every cycle on campus: parked (solid, on its stand), ridden, or loose (a rigid body)
//   cycle/ride.ts    the physics of riding, 60 Hz, on top of the player's character controller
//   cycle/rider.ts   the rider's body on the saddle, and coming off it
//   cycle/sound.ts   wind, tyres, freewheel, brakes
//
// Keys: E (or F) beside a cycle gets on; W pedals, Shift stands on the pedals, A/D steer, S brakes and then
// paddles backwards, X pulls both levers hard, Space hops, B rings the bell, F gets off. Gamepad and the
// touch buttons use the same actions.
//
// Other plugins: game.service<CycleService>('cycle') -> { riding, speed, kmh, distance, onMount(fn), onCrash(fn),
// spawn(x, z, heading), park(), mount(id?), dismount(), drive(controls | null), cycles }. Events: the typed
// `mount { vehicle }` and `bell`; `keepsake` for the first ride, the first crash and the first kilometre.
// Friends who walk with the player run after the cycle (their own logic) and catch up when it stops.
import * as THREE from 'three';
import type { Game, System } from '../core/game';
import { G_BOUNDARY, G_WORLD, groups, RAPIER, RAY_WORLD } from '../physics/physics';
import { BOUNDARY_TOAST } from '../world/boundary';
import { attitude, type Cycle, Fleet } from './cycle/fleet';
import { angDiff, type Controls, type Crash, Ride } from './cycle/ride';
import { poseFall, poseRider, type RidePose } from './cycle/rider';
import { CycleSound } from './cycle/sound';
import * as S from './cycle/spec';

export const order = 96;

const WALK_STEP = 0.42; // the walker's auto-step (src/physics/character.ts), restored on getting off
const SOLID = groups(0xffff, G_WORLD | G_BOUNDARY);
const FREE = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const IDENT = { x: 0, y: 0, z: 0, w: 1 };

/** where a player would be glad to find one: [x, z, heading in degrees] (the SAC one comes from the model's marker) */
const STANDS: [number, number, number][] = [
  [25.47, -61.79, 137], // outside AH-2, a row against the wall
  [26.0, -61.3, 133],
  [26.53, -60.81, 139],
  [-233.7, 390.2, 180], // main gate, on the footpath by the guard room
  [-146.2, -86.6, 55], // shopping complex, on the apron outside the porch
  [-145.7, -87.3, 50],
  [245.5, -56.5, 230], // library forecourt
  [246.1, -57.1, 226],
];

const BELL_LINES = ['Haan haan, ja {raha|rahi} hoon!', 'Arre bhai, side de {raha|rahi} hoon.', 'Ghanti mat baja, raasta sabka hai.', 'Itni jaldi kya hai? Class toh miss ho hi gayi.', 'Ja ja, nikal.'];
const CLOSE_LINES = ['Arre! Dekh ke chala!', 'Oye, sambhal ke!', 'Bhai, yeh footpath hai!', 'Brake naam ki cheez hoti hai!'];
const BUMP_LINES = ['Aah! Aankhen khol ke chala!', 'Seedha mere upar? Wah.', 'Bhai, ghanti kis liye lagi hai?'];

export interface CycleService {
  readonly riding: boolean;
  /** m/s along the ground */
  readonly speed: number;
  readonly kmh: number;
  /** metres ridden since the game was opened */
  readonly distance: number;
  onMount(fn: (cycleId: number | null) => void): () => void;
  onCrash(fn: (info: { kind: string; kmh: number; x: number; z: number }) => void): () => void;
  /** Put another cycle on its stand. Returns its id, or -1 when there are too many. */
  spawn(x: number, z: number, heading: number): number;
  /** Get off here and leave it on its stand. */
  park(): boolean;
  mount(id?: number): boolean;
  dismount(): boolean;
  /** Scripted riding (time trials, tests, cutscenes): overrides the keys until set back to null. */
  drive(c: Partial<Controls> | null): void;
}

interface Person {
  alive: boolean;
  position: THREE.Vector3;
  name: string;
  seated: number;
  lane: number;
  body: { collider: RAPIER.Collider } | null;
  say(text: string, ms?: number): void;
  face(x: number, z: number): void;
}
interface Dog {
  position: THREE.Vector3;
  state: number;
  home: number;
  follow: number;
  path: unknown;
  headingT: number;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _d = new THREE.Vector3();
const _moved = new THREE.Vector3();
const _q = new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp;

export class Cycles implements System {
  readonly fleet: Fleet;
  readonly ride: Ride;
  private sound: CycleSound;
  mounted: Cycle | null = null;
  phase: 'foot' | 'riding' | 'crash' = 'foot';
  private ctl: Controls = { pedal: 0, back: 0, steer: 0, hard: false, sprint: false, hop: false };
  private script: Partial<Controls> | null = null;
  private wantOff = false;
  private wantBell = false;
  private mountW = 0;
  private mountT = 0;
  /** the cycle the player could get on right now */
  near: Cycle | null = null;
  private at = new THREE.Vector3(0, -999, 0);
  private mountFns = new Set<(id: number | null) => void>();
  private crashFns = new Set<(info: { kind: string; kmh: number; x: number; z: number }) => void>();
  private keeps: { ride?: boolean; crash?: boolean; km?: boolean };
  /** metres ridden this session, all rides together */
  total = 0;
  private rideStart = 0;
  crashes = 0;
  // camera
  private camExtra = 0;
  private lookHold = 0;
  private roll = 0;
  // crash
  private crash = { t: 0, land: -1, way: 1, vx: 0, vz: 0, vy: 0, lie: 1.5, lieTo: 1.5, lift: 0, liftTo: 0, heading: 0, said: false, kind: '' };
  // people
  private reactT = 0;
  private sayCool = 0;
  private lanes: { p: Person; lane: number; until: number }[] = [];
  private dogCool = new WeakMap<object, number>();
  private edgeCool = 0;
  private tidyT = 0;
  private settleT = 1.2;
  private hinted = false;
  private outdoor: { x: number; y: number; z: number; h: number }[] = [];
  private clatterAt = new THREE.Vector3();
  private pose: RidePose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), steer: 0, crank: 0, footDown: 1, effort: 0, braking: 0, lean: 0, shake: 0 };
  private speedo: HTMLElement;
  private speedoN: HTMLElement;
  private shownKmh = -1;
  private capsule: RAPIER.Capsule;

  constructor(private game: Game) {
    this.fleet = new Fleet(game);
    this.ride = new Ride(game);
    this.sound = new CycleSound(game);
    this.keeps = game.save.get('cycle', {});
    const b = game.player.body;
    this.capsule = new RAPIER.Capsule(Math.max(0.01, b.height / 2 - b.radius), b.radius - 0.02);

    for (const [x, z, deg] of STANDS) this.fleet.add(x, z, (deg * Math.PI) / 180);
    // cycle markers of landmark models (the SAC has one): a pair stands there
    game.heroes.eachMarker('cycle', (m) => {
      const h = m.heading + Math.PI / 2;
      this.fleet.add(m.position.x, m.position.z, h);
      this.fleet.add(m.position.x + Math.sin(m.heading) * 0.8, m.position.z + Math.cos(m.heading) * 0.8, h + 0.07);
      this.settleT = 0.5;
    });
    game.events.on('heroLoaded', () => (this.settleT = 0.6));

    game.interact.add({
      id: 'cycle:mount',
      position: this.at,
      radius: 2.2,
      maxDy: 1.9,
      priority: 0.04,
      enabled: () => this.phase === 'foot' && game.player.mode === 'foot' && !game.player.externalControl && this.near !== null,
      label: () => (this.near ? (this.near.state === 'loose' ? 'Pick up bike' : 'Ride bike') : null),
      onUse: () => {
        if (this.near) this.mount(this.near);
      },
    });

    // the speedometer: small, bottom centre, only while riding
    this.speedo = document.createElement('div');
    this.speedo.className = 'cycle-speedo';
    this.speedo.style.cssText =
      'position:absolute;left:50%;bottom:calc(66px + env(safe-area-inset-bottom));transform:translateX(-50%);display:none;align-items:baseline;gap:5px;' +
      'padding:5px 13px 4px;border-radius:999px;background:rgba(42,28,20,.62);color:#f6ecd9;font:600 13px/1 var(--ui-font,system-ui);' +
      'letter-spacing:.02em;backdrop-filter:blur(6px);box-shadow:0 2px 10px rgba(0,0,0,.25);pointer-events:none;font-variant-numeric:tabular-nums';
    this.speedo.innerHTML = '<b style="font-size:21px;min-width:1.3em;text-align:right;display:inline-block">0</b><span style="opacity:.8">km/h</span>';
    this.speedoN = this.speedo.firstElementChild as HTMLElement;
    game.ui.appendChild(this.speedo);
  }

  // ------------------------------------------------------------------------------------ service

  readonly api: CycleService & Record<string, unknown> = (() => {
    const self = this;
    return {
      get riding() {
        return self.phase === 'riding';
      },
      get speed() {
        return self.phase === 'riding' ? self.ride.speed : 0;
      },
      get kmh() {
        return self.phase === 'riding' ? self.ride.speed * 3.6 : 0;
      },
      get distance() {
        return self.total + (self.phase === 'riding' ? self.ride.distance - self.rideStart : 0);
      },
      onMount(fn: (id: number | null) => void) {
        self.mountFns.add(fn);
        return () => self.mountFns.delete(fn);
      },
      onCrash(fn: (info: { kind: string; kmh: number; x: number; z: number }) => void) {
        self.crashFns.add(fn);
        return () => self.crashFns.delete(fn);
      },
      spawn(x: number, z: number, heading: number) {
        const c = self.fleet.add(x, z, heading);
        if (c) self.settle(c);
        return c ? c.id : -1;
      },
      park: () => self.dismount(),
      mount(id?: number) {
        const c = id === undefined ? self.near : self.fleet.cycles[id];
        return c ? self.mount(c) : false;
      },
      dismount: () => self.dismount(),
      drive(c: Partial<Controls> | null) {
        self.script = c;
      },
      // for tests and the curious
      get cycles() {
        return self.fleet.cycles;
      },
      get fleet() {
        return self.fleet;
      },
      get ride() {
        return self.ride;
      },
      get phase() {
        return self.phase;
      },
      get crashes() {
        return self.crashes;
      },
      get triangles() {
        return self.fleet.triangles;
      },
      system: self,
    };
  })();

  // ------------------------------------------------------------------------------------ where cycles may stand

  /** camera distance of the interior zone the player is in (below about 6 it is a room), or Infinity outdoors */
  private roomCam(): number {
    const h = this.game.heroes as unknown as { currentZone: string | null; zone?: { extras?: { cam?: number } } | null };
    if (!h.currentZone) return Infinity;
    const cam = h.zone?.extras?.cam;
    return cam === undefined ? 2.8 : Number(cam);
  }

  private blocked(x: number, y: number, z: number, heading: number, skip: RAPIER.Collider | null): boolean {
    const shape = new RAPIER.Cuboid(0.1, 0.42, 0.86);
    _q.setFromAxisAngle(_v.set(0, 1, 0), heading);
    return !!this.game.physics.world.intersectionWithShape({ x, y: y + 0.6, z }, _q, shape, FREE, groups(0xffff, G_WORLD), skip ?? undefined);
  }

  /** A parked cycle standing in something that arrived later (a model's steps, a planter) moves to the nearest free spot. */
  private settle(c: Cycle): void {
    if (c.state !== 'parked') return;
    const g = this.game;
    const x0 = c.pos.x;
    const z0 = c.pos.z;
    for (let ring = 0; ring <= 5; ring++) {
      const n = ring === 0 ? 1 : 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + c.heading;
        const x = x0 + Math.sin(a) * ring * 0.7;
        const z = z0 + Math.cos(a) * ring * 0.7;
        if (!g.boundary.contains(x, z) || g.boundary.distance(x, z) < 1.2) continue;
        const y = this.fleet.groundAt(x, z, c.box);
        if (Math.abs(y - g.campus.heightAt(x, z)) > 0.7 && ring > 0) continue; // not up onto a roof or a table
        if (this.blocked(x, y, z, c.heading, c.box)) continue;
        const home = Math.hypot(c.pos.x - c.home.x, c.pos.z - c.home.z) < 0.6;
        if (ring > 0 || Math.abs(y + (S.STAND_LIFT * S.AXLE_F) / S.WHEELBASE - c.pos.y) > 0.02) this.fleet.park(c, x, z, c.heading, y);
        if (home) c.home.set(x, y, z);
        return;
      }
    }
  }

  // ------------------------------------------------------------------------------------ on and off

  /** A free place for the capsule at (x, y, z)? */
  private fits(x: number, y: number, z: number, skip: RAPIER.Collider | null): boolean {
    const b = this.game.player.body;
    return !this.game.physics.world.intersectionWithShape({ x, y: y + b.footOffset + 0.06, z }, IDENT, this.capsule, FREE, SOLID, skip ?? undefined);
  }

  mount(c: Cycle): boolean {
    const g = this.game;
    const p = g.player;
    if (this.phase !== 'foot' || p.mode !== 'foot' || p.externalControl || c.state === 'ridden') return false;
    if (this.roomCam() < 6) {
      g.events.emit('toast', { text: 'Cycle andar nahi chalti. Bahar le chalo.', kind: 'info', ms: 2400 });
      return false;
    }
    const heading = this.fleet.uprightOf(c, _v);
    let x = _v.x;
    let z = _v.z;
    let y = _v.y;
    let ok = false;
    for (let i = 0; i < 9 && !ok; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i === 0 ? 0 : 0.55;
      const tx = _v.x + Math.sin(a) * r;
      const tz = _v.z + Math.cos(a) * r;
      const ty = i === 0 ? _v.y : (g.physics.groundBelow(tx, _v.y + 0.9, tz, 2.5) ?? _v.y);
      if (!g.boundary.contains(tx, tz) || g.boundary.distance(tx, tz) < 0.45 || Math.abs(ty - _v.y) > 0.5) continue;
      if (!this.fits(tx, ty, tz, c.box)) continue;
      x = tx;
      y = ty;
      z = tz;
      ok = true;
    }
    if (!ok) {
      g.events.emit('toast', { text: 'Yahan se nahi niklegi. Thodi der mein stand pe mil jayegi.', kind: 'info', ms: 2800 });
      c.away = 20;
      return false;
    }
    this.fleet.take(c);
    c.pos.set(x, y, z);
    c.heading = heading;
    p.respawnAt(x, y + 0.04, z);
    p.heading = heading;
    p.mode = 'cycle';
    p.externalControl = true;
    p.body.controller.enableAutostep(S.STEP_UP, 0.12, false);
    this.ride.reset(heading);
    this.mounted = c;
    this.phase = 'riding';
    this.mountW = 0;
    this.mountT = 0;
    this.wantOff = false;
    this.wantBell = false;
    this.ctl.hop = false;
    this.rideStart = 0;
    this.outdoor.length = 0;
    this.near = null;
    this.at.set(0, -999, 0);
    g.events.emit('mount', { vehicle: 'cycle' });
    g.events.emitAny('sfx', { name: 'chain', x, y: y + 0.4, z, volume: 0.55 });
    if (!this.hinted) {
      this.hinted = true;
      g.events.emit('toast', {
        text: g.input.isTouch ? 'Stick se chalao. Ghanti, brake aur utarne ke button neeche hain.' : 'W pedal · A/D mod · S brake · Space uchhal · B ghanti · F utro',
        kind: 'info',
        ms: 5200,
      });
    }
    if (!this.keeps.ride) {
      this.keeps.ride = true;
      g.save.set('cycle', this.keeps);
      g.events.emitAny('keepsake', { id: 'cycle:first_ride', title: 'Pehli sawaari', text: 'Udhaar ki cycle, tring-tring ghanti, aur poora campus saamne.', place: g.places.nearest(x, z)?.id });
    }
    // friends on foot: they run after the cycle, and say so
    const friends = g.service<{ following(): { npc: { say(t: string): void } }[] }>('friends');
    const f = friends?.following()[0];
    if (f) f.npc.say('Tu chal, main bhaag ke {aata|aati} hoon!');
    for (const fn of this.mountFns) fn(c.id);
    return true;
  }

  /** Get off and leave the cycle on its stand, here (or at `spot` when it may not stay here). */
  dismount(spot?: { x: number; y: number; z: number; h: number }): boolean {
    const c = this.mounted;
    if (this.phase !== 'riding' || !c) return false;
    const g = this.game;
    const p = g.player;
    const pos = p.body.position;
    const h = spot ? spot.h : this.ride.heading;
    const cx = spot ? spot.x : pos.x;
    const cz = spot ? spot.z : pos.z;
    const cy = spot ? spot.y : (g.physics.groundBelow(pos.x, pos.y + 0.6, pos.z, 3) ?? pos.y);
    this.endRide();
    this.fleet.park(c, cx, cz, h, cy);
    // step off to the left if there is room, else to the right, else stay astride (the cycle is not solid until you move away)
    if (!spot) {
      const lx = Math.cos(h);
      const lz = -Math.sin(h);
      for (const [side, back] of [[0.62, -0.1], [-0.62, -0.1], [0.62, -0.7], [-0.62, -0.7]]) {
        const tx = pos.x + lx * side + Math.sin(h) * back;
        const tz = pos.z + lz * side + Math.cos(h) * back;
        const ty = g.physics.groundBelow(tx, pos.y + 0.7, tz, 1.4);
        if (ty === null || Math.abs(ty - pos.y) > 0.45) continue;
        if (!g.boundary.contains(tx, tz) || g.boundary.distance(tx, tz) < 0.5) continue;
        if (!this.fits(tx, ty, tz, null)) continue;
        _v.set(pos.x, pos.y + 0.5, pos.z);
        _v2.set(tx, ty + 0.5, tz);
        if (!this.fleet.clearBetween(_v, _v2, p.body.collider)) continue;
        _v.y += 0.7;
        _v2.y += 0.7;
        if (!this.fleet.clearBetween(_v, _v2, p.body.collider)) continue;
        p.respawnAt(tx, ty + 0.04, tz);
        break;
      }
    }
    p.heading = h;
    g.events.emitAny('sfx', { name: 'chain', x: cx, y: cy + 0.3, z: cz, volume: 0.4, pitch: 0.8 });
    return true;
  }

  /** Common end of a ride (getting off or coming off). */
  private endRide(): void {
    const g = this.game;
    const p = g.player;
    this.total += this.ride.distance - this.rideStart;
    this.mounted = null;
    this.phase = 'foot';
    this.wantOff = false;
    p.body.controller.enableAutostep(WALK_STEP, 0.12, false);
    p.mode = 'foot';
    p.externalControl = false;
    p.velocity.set(0, 0, 0);
    p.speed = 0;
    if (p.avatar) p.avatar.root.rotation.set(0, p.heading, 0);
    g.events.emit('mount', { vehicle: null });
    for (const fn of this.mountFns) fn(null);
  }

  // ------------------------------------------------------------------------------------ coming off

  private startCrash(k: Crash): void {
    const c = this.mounted;
    if (!c) return;
    const g = this.game;
    const p = g.player;
    const r = this.ride;
    const pos = p.body.position;
    const cx = Math.sin(r.course);
    const cz = Math.cos(r.course);
    const v0 = Math.max(Math.abs(r.v), r.speed, k.kind === 'fall' ? 2 : k.impact);
    const kmh = v0 * 3.6;
    // the cycle: let go where it is, with what is left of its speed, and a spin that depends on how it went
    c.pos.copy(pos);
    attitude(c.quat, r.heading, r.pitch, r.lean);
    c.heading = r.heading;
    const lx = Math.cos(r.heading);
    const lz = -Math.sin(r.heading);
    const side = r.lean + r.slide >= 0 ? 1 : -1;
    if (k.kind === 'slide') {
      _v.set(cx * v0 * 0.85, 0.4, cz * v0 * 0.85);
      _v2.set(Math.sin(r.heading) * side * -4.5, side * 3, Math.cos(r.heading) * side * -4.5);
    } else if (k.kind === 'fall') {
      _v.set(cx * v0 * 0.5, 1.4, cz * v0 * 0.5);
      _v2.set(lx * 3, 1, lz * 3);
    } else {
      _v.set(cx * v0 * 0.12 + k.nx * 1.3, 1.5, cz * v0 * 0.12 + k.nz * 1.3);
      // the back wheel comes up and over, and it falls to one side
      _v2.set(lx * 4.2 + Math.sin(r.heading) * side * -2.2, side * 1.6, lz * 4.2 + Math.cos(r.heading) * side * -2.2);
    }
    this.total += r.distance - this.rideStart;
    this.rideStart = r.distance;
    this.fleet.release(c, _v, _v2);
    // the rider
    const cr = this.crash;
    cr.t = 0;
    cr.land = -1;
    cr.said = false;
    cr.kind = k.kind;
    cr.heading = r.course;
    let way = 1;
    if (k.kind === 'slide') {
      way = -1;
      cr.vx = cx * v0 * 0.7;
      cr.vz = cz * v0 * 0.7;
      cr.vy = 0.8;
    } else if (k.kind === 'fall') {
      cr.vx = cx * v0 * 0.4;
      cr.vz = cz * v0 * 0.4;
      cr.vy = 0;
    } else {
      // something as tall as the rider throws them back off it; anything lower and they go over the bars
      const tall = g.physics.raycast(pos.x, pos.y + 1.15, pos.z, cx, 0, cz, 2.3, RAY_WORLD, p.body.collider);
      if (tall || k.kind === 'person') {
        way = -1;
        cr.heading = Math.atan2(-k.nx, -k.nz);
        cr.vx = k.nx * 1.7 + cx * 0.2;
        cr.vz = k.nz * 1.7 + cz * 0.2;
        cr.vy = 2.3;
      } else {
        const out = Math.min(4.4, v0 * 0.62);
        cr.vx = cx * out;
        cr.vz = cz * out;
        cr.vy = 3.4;
      }
    }
    cr.way = way;
    cr.lie = 1.5;
    cr.lift = 0;
    this.crashRoom();
    this.mounted = null;
    this.phase = 'crash';
    this.wantOff = false;
    this.crashes++;
    p.mode = 'frozen';
    p.externalControl = true;
    p.heading = cr.heading;
    p.body.controller.enableAutostep(WALK_STEP, 0.12, false);
    g.events.emit('mount', { vehicle: null });
    for (const fn of this.mountFns) fn(null);
    g.events.emitAny('sfx', { name: 'clang', x: pos.x, y: pos.y + 0.6, z: pos.z, volume: clamp(v0 / 6, 0.5, 1.4) });
    g.events.emitAny('sfx', { name: 'thud', x: pos.x, y: pos.y + 0.6, z: pos.z, volume: 1.1, delay: 0.05 });
    g.events.emitAny('sfx', { name: 'chain', x: pos.x, y: pos.y + 0.4, z: pos.z, volume: 0.9, delay: 0.12 });
    if (!this.keeps.crash) {
      this.keeps.crash = true;
      g.save.set('cycle', this.keeps);
      g.events.emitAny('keepsake', { id: 'cycle:first_crash', title: 'Dhadaam!', text: 'Cycle ek taraf, main doosri taraf. Kisi ne dekha toh nahi?', place: g.places.nearest(pos.x, pos.z)?.id });
    }
    for (const fn of this.crashFns) fn({ kind: k.kind, kmh, x: pos.x, z: pos.z });
  }

  /**
   * Where the rider ends up lying: full length where there is room, draped over the top of anything low that is in
   * the way (a hedge, a bench, a low wall), and slumped against it when it is too tall for that.
   */
  private crashRoom(): void {
    const g = this.game;
    const b = g.player.body;
    const cr = this.crash;
    const x = b.position.x;
    const y = b.position.y;
    const z = b.position.z;
    const hx = Math.sin(cr.heading) * cr.way;
    const hz = Math.cos(cr.heading) * cr.way;
    cr.lieTo = 1.5;
    cr.liftTo = 0;
    const hit = g.physics.raycast(x, y + 0.3, z, hx, 0, hz, 2.0, RAY_WORLD, b.collider);
    if (!hit) return;
    if (cr.way > 0) {
      let top = -Infinity;
      for (let i = 0; i < 2; i++) {
        const d = hit.toi + 0.1 + i * 0.35;
        const down = g.physics.raycast(x + hx * d, y + 1.5, z + hz * d, 0, -1, 0, 1.7, RAY_WORLD, b.collider);
        if (down) top = Math.max(top, y + 1.5 - down.toi);
      }
      const rise = top - y;
      if (rise > 0.12 && rise < 1.25) {
        cr.liftTo = rise + 0.03;
        return;
      }
    }
    cr.lieTo = 0.45 + 1.05 * clamp((hit.toi - 0.5) / 1.4, 0, 1);
  }

  private crashStep(dt: number): void {
    const g = this.game;
    const p = g.player;
    const b = p.body;
    const cr = this.crash;
    cr.t += dt;
    if (b.grounded) {
      if (cr.vy < 0) cr.vy = 0;
      // sliding along the ground
      const sp = Math.hypot(cr.vx, cr.vz);
      const k = sp > 0.01 ? Math.max(0, sp - 9 * dt) / sp : 0;
      cr.vx *= k;
      cr.vz *= k;
    }
    cr.vy = Math.max(-40, cr.vy - 19.6 * dt);
    _d.set(cr.vx * dt, cr.vy * dt, cr.vz * dt);
    const up = cr.vy > 0.01;
    b.move(_d, !up, _moved);
    // walls take the speed away: stopped dead by whatever was hit square on, not sent sliding round it
    const meant = Math.hypot(_d.x, _d.z);
    const went = Math.hypot(_moved.x, _moved.z);
    if (meant > 1e-4 && went < meant * 0.7) {
      cr.vx = 0;
      cr.vz = 0;
    } else {
      cr.vx = _moved.x / dt;
      cr.vz = _moved.z / dt;
    }
    if (!b.grounded && _moved.y / dt < cr.vy - 0.5 && cr.vy > 0) cr.vy = 0;
    p.velocity.set(cr.vx, cr.vy, cr.vz);
    p.speed = Math.hypot(cr.vx, cr.vz);
    p.heading = cr.heading;
    if (!Number.isFinite(b.position.x + b.position.y + b.position.z) || b.position.y < -30) {
      const s = g.boundary.lastSafe;
      p.respawnAt(s.x, s.y + 0.05, s.z);
      cr.vx = cr.vz = cr.vy = 0;
    }
    if (cr.land < 0 && ((b.grounded && cr.t > 0.3) || cr.t > 2.5)) {
      cr.land = cr.t;
      g.events.emitAny('sfx', { name: 'thud', x: b.position.x, y: b.position.y + 0.2, z: b.position.z, volume: 0.9 });
    }
    // what there is to land on is looked at again all the way down: the rider may slide past the end of it
    if (cr.land < 0 || cr.t < cr.land + 1.15) this.crashRoom();
    const ease = 1 - Math.exp(-dt * 9);
    cr.lie += (cr.lieTo - cr.lie) * ease;
    cr.lift += (cr.liftTo - cr.lift) * ease;
    if (!cr.said && cr.t > 0.55) {
      cr.said = true;
      const who = this.nearestPerson(b.position.x, b.position.z, 16);
      if (who) who.say('Sambhal ke!', 2600);
      else g.events.emit('say', { who: 'Door se koi', text: 'Sambhal ke!', ms: 2400 });
    }
    if (cr.land >= 0 && cr.t > cr.land + 1.15 + 0.95) {
      // up again
      this.phase = 'foot';
      p.mode = 'foot';
      p.externalControl = false;
      p.velocity.set(0, 0, 0);
      p.speed = 0;
      if (p.avatar) p.avatar.root.rotation.set(0, p.heading, 0);
    }
  }

  // ------------------------------------------------------------------------------------ people and dogs

  private people(): Person[] {
    const npc = this.game.service<{ crowd?: { agents?: Person[] } }>('npc');
    return npc?.crowd?.agents ?? [];
  }

  private nearestPerson(x: number, z: number, within: number): Person | null {
    let best: Person | null = null;
    let bd = within * within;
    for (const a of this.people()) {
      if (!a.alive) continue;
      const d = (a.position.x - x) ** 2 + (a.position.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  }

  /** A walker standing where the front wheel is about to be. */
  private personAhead(): Person | null {
    const r = this.ride;
    const pos = this.game.player.body.position;
    const fx = Math.sin(r.heading);
    const fz = Math.cos(r.heading);
    for (const a of this.people()) {
      if (!a.alive || a.seated) continue;
      const dx = a.position.x - pos.x;
      const dz = a.position.z - pos.z;
      if (Math.abs(dx) > 1.6 || Math.abs(dz) > 1.6 || Math.abs(a.position.y - pos.y) > 1.2) continue;
      const along = dx * fx + dz * fz;
      const across = dx * fz - dz * fx;
      if (along > 0.25 && along < S.AXLE_F + S.WHEEL_R + 0.22 && Math.abs(across) < 0.36) return a;
    }
    return null;
  }

  private react(bell: boolean): void {
    const g = this.game;
    const r = this.ride;
    const pos = g.player.body.position;
    const now = g.elapsed;
    const fx = Math.sin(r.heading);
    const fz = Math.cos(r.heading);
    let spoke = now < this.sayCool;
    for (const a of this.people()) {
      if (!a.alive) continue;
      const dx = a.position.x - pos.x;
      const dz = a.position.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 11 || Math.abs(a.position.y - pos.y) > 1.8) continue;
      const ahead = (dx * fx + dz * fz) / (d || 1);
      if (bell && ahead > 0.25) {
        // walkers keep further over for a moment
        if (!a.seated && !this.lanes.some((l) => l.p === a)) {
          this.lanes.push({ p: a, lane: a.lane, until: now + 2.6 });
          a.lane = Math.max(a.lane, 1.35);
        }
        if (!spoke && d < 8) {
          spoke = true;
          this.sayCool = now + 4.5;
          a.face(pos.x, pos.z);
          a.say(BELL_LINES[Math.floor(Math.random() * BELL_LINES.length)], 2400);
        }
      } else if (!bell && !spoke && d < 1.45 && r.speed > 3 && !a.seated) {
        spoke = true;
        this.sayCool = now + 6;
        a.say(CLOSE_LINES[Math.floor(Math.random() * CLOSE_LINES.length)], 2400);
      }
    }
    if (bell) return;
    // a dog that is awake goes after a fast cycle for a few metres
    const dogs = g.service<{ dogs?: { dogs?: Dog[] } }>('npc')?.dogs?.dogs;
    if (dogs && r.speed > 4.8) {
      for (const d of dogs) {
        if (d.state === 0 || d.home === 0 || d.state === 3) continue;
        const dd = Math.hypot(d.position.x - pos.x, d.position.z - pos.z);
        if (dd > 8.5 || (this.dogCool.get(d) ?? 0) > now) continue;
        this.dogCool.set(d, now + 28);
        d.state = 3;
        d.follow = 3.4;
        d.path = null;
        g.events.emitAny('sfx', { name: 'bark', x: d.position.x, y: d.position.y + 0.4, z: d.position.z, volume: 0.85 });
        g.events.emitAny('sfx', { name: 'bark', x: d.position.x, y: d.position.y + 0.4, z: d.position.z, volume: 0.8, delay: 0.55 });
      }
    }
  }

  // ------------------------------------------------------------------------------------ the loop

  fixedUpdate(dt: number): void {
    const g = this.game;
    const p = g.player;
    const pos = p.body.position;
    const loud = this.fleet.step(dt, this.clatterAt);
    if (loud > 0) {
      const at = this.clatterAt;
      g.events.emitAny('sfx', { name: loud > 0.5 ? 'clang' : 'thud', x: at.x, y: at.y, z: at.z, volume: 0.4 + loud * 0.7, pitch: 1.1 });
      if (loud > 0.3) g.events.emitAny('sfx', { name: 'chain', x: at.x, y: at.y, z: at.z, volume: loud * 0.7 });
    }
    this.tidyT -= dt;
    if (this.tidyT <= 0) {
      this.tidyT = 0.5;
      this.fleet.tidy(0.5);
      for (let i = this.lanes.length - 1; i >= 0; i--) {
        if (g.elapsed > this.lanes[i].until) {
          this.lanes[i].p.lane = this.lanes[i].lane;
          this.lanes.splice(i, 1);
        }
      }
    }
    if (this.settleT > 0) {
      this.settleT -= dt;
      if (this.settleT <= 0) for (const c of this.fleet.cycles) if (c.state === 'parked' && Math.hypot(c.pos.x - c.home.x, c.pos.z - c.home.z) < 0.6) this.settle(c);
    }

    if (this.phase === 'riding' && this.mounted) {
      if (p.mode !== 'cycle') {
        // somebody else took the player (a seat, a cutscene): the cycle stays here
        const mode = p.mode;
        const ext = p.externalControl;
        this.dismount({ x: pos.x, y: pos.y, z: pos.z, h: this.ride.heading });
        p.mode = mode;
        p.externalControl = ext;
        return;
      }
      const c = this.ctl;
      const s = this.script;
      if (s) {
        c.pedal = s.pedal ?? 0;
        c.back = s.back ?? 0;
        c.steer = s.steer ?? 0;
        c.hard = !!s.hard;
        c.sprint = !!s.sprint;
        if (s.hop) {
          c.hop = true;
          s.hop = false;
        }
      }
      if (this.wantOff) {
        // asked to get off at speed: stop first
        c.hard = true;
        c.pedal = 0;
      }
      this.mountT += dt;
      const crash = this.ride.update(dt, c);
      c.hop = false;
      if (crash) {
        this.startCrash(crash);
        return;
      }
      const r = this.ride;
      if (r.knocked > 0) g.events.emitAny('sfx', { name: r.knocked > 0.6 ? 'clang' : 'thud', x: pos.x, y: pos.y + 0.4, z: pos.z, volume: 0.3 + r.knocked * 0.6 });
      if (r.jolt > 0.5 && this.reactT < 0.1) g.events.emitAny('sfx', { name: 'chain', x: pos.x, y: pos.y + 0.4, z: pos.z, volume: 0.25 + r.jolt * 0.3, pitch: 1.2 });
      // somebody on foot right in front of the wheel: the wheel stops against them (back off, or go round),
      // and at any speed worth the name it is a spill
      const who = r.v > 0.05 ? this.personAhead() : null;
      if (who) {
        if (g.elapsed > this.sayCool - 3) {
          this.sayCool = g.elapsed + 5;
          who.face(pos.x, pos.z);
          who.say(BUMP_LINES[Math.floor(Math.random() * BUMP_LINES.length)], 2400);
        }
        if (r.v > S.CRASH_SPEED + 0.3) {
          this.startCrash({ kind: 'person', impact: r.v, nx: -Math.sin(r.heading), nz: -Math.cos(r.heading) });
          return;
        }
        r.v = 0;
        // a walker gives way once told
        if (!this.lanes.some((l) => l.p === who)) {
          this.lanes.push({ p: who, lane: who.lane, until: g.elapsed + 2.6 });
          who.lane = Math.max(who.lane, 1.35);
        }
      }
      this.edgeCool -= dt;
      if (r.atEdge && c.pedal > 0.2 && this.edgeCool <= 0) {
        this.edgeCool = 5;
        g.events.emit('boundaryHit', { x: pos.x, z: pos.z });
        g.events.emit('toast', { text: BOUNDARY_TOAST, kind: 'warn', ms: 2600 });
      }
      // the first kilometre
      if (!this.keeps.km && this.total + r.distance - this.rideStart > 1000) {
        this.keeps.km = true;
        g.save.set('cycle', this.keeps);
        g.events.emitAny('keepsake', { id: 'cycle:1km', title: 'Ek kilometre', text: 'Poora ek kilometre pedal maar liya. Ab mess ka khana jayaz hai.', place: g.places.nearest(pos.x, pos.z)?.id });
      }
      // rooms are not for cycles: it stays outside the door
      const room = this.roomCam() < 6;
      if (!room) {
        const last = this.outdoor[this.outdoor.length - 1];
        if (!last || Math.hypot(last.x - pos.x, last.z - pos.z) > 0.5) {
          if (this.outdoor.length >= 6) this.outdoor.shift();
          this.outdoor.push({ x: pos.x, y: pos.y, z: pos.z, h: r.heading });
        }
      } else {
        // a few metres back from the door, and to one side of the way in if there is room there
        const back = this.outdoor[0];
        let spot = back;
        if (back) {
          for (const side of [0.9, -0.9]) {
            const tx = back.x + Math.cos(back.h) * side;
            const tz = back.z - Math.sin(back.h) * side;
            const ty = g.physics.groundBelow(tx, back.y + 0.7, tz, 1.4);
            if (ty === null || Math.abs(ty - back.y) > 0.2) continue;
            if (!g.boundary.contains(tx, tz) || g.boundary.distance(tx, tz) < 0.6) continue;
            if (this.blocked(tx, ty, tz, back.h, null)) continue;
            spot = { x: tx, y: ty, z: tz, h: back.h };
            break;
          }
        }
        g.events.emit('toast', { text: 'Cycle bahar hi khadi kar di.', kind: 'info', ms: 2400 });
        this.dismount(spot ?? undefined);
        return;
      }
      if (this.wantOff && Math.abs(r.v) < 1.5 && r.grounded) this.dismount();
      this.reactT -= dt;
      if (this.reactT <= 0) {
        this.reactT = 0.2;
        this.react(false);
      }
      return;
    }
    if (this.phase === 'crash') {
      this.crashStep(dt);
      return;
    }

    // ---- on foot: which cycle is in reach, and running into one knocks it off its stand
    this.near = null;
    if (p.mode !== 'foot' || p.externalControl) return;
    const c = this.fleet.nearest(pos.x, pos.y, pos.z, 2.2);
    if (!c) {
      this.at.set(0, -999, 0);
      return;
    }
    const cp = c.state === 'loose' ? c.curPos : c.pos;
    if (c.state === 'loose') {
      // still tumbling
      const v = c.body?.linvel();
      if (!v || Math.hypot(v.x, v.y, v.z) > 1.2 || c.looseT < 0.8) return;
      this.at.set(cp.x, cp.y + 0.2, cp.z);
    } else {
      this.fleet.point(c, 0, S.SADDLE_Y, S.SADDLE_Z, this.at);
      const dx = pos.x - cp.x;
      const dz = pos.z - cp.z;
      const sin = Math.sin(c.heading);
      const cos = Math.cos(c.heading);
      const across = dx * cos - dz * sin;
      const along = dx * sin + dz * cos;
      const sp = Math.hypot(p.velocity.x, p.velocity.z);
      if (sp > 5.2 && Math.abs(across) < 0.56 && Math.abs(along) < 1.05 && p.velocity.x * -dx + p.velocity.z * -dz > 0) {
        this.fleet.topple(c, p.velocity.x, p.velocity.z);
        g.events.emitAny('sfx', { name: 'clang', x: cp.x, y: cp.y + 0.5, z: cp.z, volume: 0.8 });
        return;
      }
    }
    _v.set(pos.x, pos.y + 1.1, pos.z);
    _v2.set(cp.x, Math.max(cp.y + 0.5, this.at.y), cp.z);
    if (this.fleet.clearBetween(_v, _v2, c.box)) this.near = c;
    else this.at.set(0, -999, 0);
  }

  update(dt: number): void {
    const g = this.game;
    const p = g.player;
    const input = g.input;
    const r = this.ride;
    const c = this.mounted;

    if (this.phase === 'riding' && c) {
      // ---- the keys, latched for the fixed step
      const ctl = this.ctl;
      if (!this.script) {
        ctl.pedal = Math.max(0, input.moveY);
        ctl.back = Math.max(0, -input.moveY);
        ctl.steer = input.moveX;
        ctl.hard = input.isDown('brake');
        ctl.sprint = input.isDown('run');
        if (input.wasPressed('jump') && !input.uiCapture) ctl.hop = true;
      }
      if (input.wasPressed('bell') && !input.uiCapture) this.wantBell = true;
      if (input.wasPressed('mount') && !input.uiCapture && this.mountT > 0.25) {
        input.consume('mount');
        if (Math.abs(r.v) < 2.6) this.dismount();
        else this.wantOff = true;
      }
    }
    if (this.wantBell && this.phase === 'riding') {
      this.wantBell = false;
      g.events.emit('bell', {});
      this.react(true);
    }
    // F beside a cycle also gets on (E does it through the prompt)
    if (this.phase === 'foot' && this.near && p.mode === 'foot' && !p.externalControl && !input.uiCapture && input.wasPressed('mount')) {
      input.consume('mount');
      this.mount(this.near);
    }

    const av = p.avatar;
    if (this.phase === 'riding' && this.mounted) {
      const m = this.mounted;
      const a = g.alpha;
      const pv = r.prev;
      this.mountW = Math.min(1, this.mountW + dt / 0.3);
      const heading = pv.heading + angDiff(pv.heading, r.heading) * a;
      const lean = pv.lean + (r.lean - pv.lean) * a;
      const pitch = pv.pitch + (r.pitch - pv.pitch) * a;
      const shake = pv.shake + (r.shake - pv.shake) * a;
      m.pos.copy(p.renderPos);
      m.pos.y += shake;
      m.heading = heading;
      attitude(m.quat, heading, pitch, lean * this.mountW);
      m.steer = pv.steer + (r.steer - pv.steer) * a;
      m.spinF = r.spinF;
      m.spinR = r.spinR;
      m.crank = r.crankAngle;
      m.stand = S.STAND_UP * Math.min(1, this.mountT / 0.22);
      if (av) {
        av.air = 0;
        av.setLocomotion(0, dt);
        const po = this.pose;
        po.pos.copy(m.pos);
        po.quat.copy(m.quat);
        po.steer = m.steer;
        po.crank = m.crank;
        po.footDown = r.footDown;
        po.effort = r.effort;
        po.braking = r.braking;
        po.lean = lean;
        po.shake = shake;
        poseRider(av, po, this.mountW * this.mountW * (3 - 2 * this.mountW));
      }
      // ---- camera: swings round behind, sits a little further back the faster it goes
      this.lookHold -= dt;
      if (Math.abs(input.lookX) + Math.abs(input.lookY) > 1e-5) this.lookHold = 1.5;
      const f = g.follow;
      if (this.lookHold <= 0 && r.v > 0.8 && !f.override) {
        const want = r.course + Math.PI;
        f.yaw += angDiff(f.yaw, want) * (1 - Math.exp(-dt * (f.firstPerson ? 7 : 1.3 + r.speed * 0.3)));
      }
      const kmh = Math.round(r.speed * 3.6);
      if (kmh !== this.shownKmh) {
        this.shownKmh = kmh;
        this.speedoN.textContent = String(kmh);
      }
      this.sound.update(dt, {
        speed: r.v,
        surface: r.surface,
        wet: g.env.wetness,
        coasting: !r.pedalling && r.grounded,
        braking: r.braking,
        skid: r.skidding,
        slide: r.slide,
        grounded: r.grounded,
        crankRate: r.crankRate,
      });
    } else {
      this.sound.update(dt, null);
      if (this.phase === 'crash' && av) {
        const cr = this.crash;
        av.air = 0;
        av.setLocomotion(0, dt);
        const down = 1.15;
        let fall = Math.min(1, cr.t / 0.26);
        let rise = 0;
        if (cr.land >= 0 && cr.t > cr.land + down) {
          rise = Math.min(1, (cr.t - cr.land - down) / 0.95);
          const e = rise * rise * (3 - 2 * rise);
          fall = 1 - e;
        }
        av.root.position.copy(p.renderPos);
        poseFall(av, cr.heading, cr.way, fall, rise, cr.lie, cr.lift, cr.t);
      }
    }
    const riding = this.phase === 'riding';
    if ((this.speedo.style.display !== 'none') !== riding) this.speedo.style.display = riding ? 'flex' : 'none';
    // the arm of the follow camera: a reversible offset on top of whatever the player has zoomed to
    const extra = riding ? 0.6 + 1.5 * clamp(r.speed / 9, 0, 1) : 0;
    const next = this.camExtra + (extra - this.camExtra) * (1 - Math.exp(-dt * 2.2));
    g.follow.distance += next - this.camExtra;
    this.camExtra = next;
    this.roll += ((riding ? r.lean - r.footDown * 0.085 : 0) * 0.3 - this.roll) * (1 - Math.exp(-dt * 6));

    this.fleet.draw(dt);
  }

  lateUpdate(): void {
    // a touch of roll in the turns
    const f = this.game.follow;
    if (Math.abs(this.roll) > 0.0015 && !f.override) this.game.camera.rotateZ(this.roll);
  }

  pausedUpdate(): void {
    this.fleet.draw(0);
  }
}

export default function install(game: Game): void {
  const cycles = game.add(new Cycles(game));
  game.services.set('cycle', cycles.api);
}
