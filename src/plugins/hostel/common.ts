// The common room of AH-2: who is in it at which hour, its lights, TV and fans, and what the player can do there
// (table tennis against a wingie, a seat on the mattress, a shot at carrom, the TV whose remote is never there).
// Every position is an MK_common_* marker of the model (blender/ah_hostel.py, common_room()).
//
//   17:00 - 21:00  two at the table          21:00 - 02:00  six: cards, a phone, the table, the carrom board
//   the rest of the day it is empty; the tube lights burn while somebody (the player counts) is in there
//
// Nothing is built until the player first comes out of room 217, so the start of the game does not pay for it.
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import { G_DYNAMIC, G_NPC, G_PLAYER, groups } from '../../physics/physics';
import type { Avatar } from '../../player/avatar';
import type { Hero, Marker } from '../../world/hero';
import { reach } from '../mess/pose';
import type { NpcHandle, NpcService } from '../npc/types';
import { Session } from '../sac/session';
import { TableTennis } from '../sac/tt';
import { Carrom, type ShotResult } from './carrom';
import { Glow, Halo, Props } from './common_props';
import * as L from './lines';

const ZONE = 'ah_hostel:common';
const FAR = 9000;
/** hips above the seat when cross-legged, less the standing hip height (as in npc/crowd.ts) */
const CROSS_DROP = 0.13 - 1.04;
const UP = new THREE.Vector3(0, 1, 0);

type Who = 'cards_a' | 'cards_b' | 'phone' | 'tt_w' | 'tt_e' | 'striker';
/** made-up first names, one each, so that two at one mattress are never namesakes */
const NAMES: Record<Who, string> = { cards_a: 'Vivaan', cards_b: 'Nakul', phone: 'Tejas', tt_w: 'Kartik', tt_e: 'Dhruv', striker: 'Mihir' };
interface Person {
  who: Who;
  m: Marker;
  sits: boolean;
  h: NpcHandle | null;
  /** a seated person has no capsule of their own: this keeps the player from standing in them */
  body: ReturnType<Game['physics']['addCylinder']> | null;
  /** hand positions, eased */
  hand: THREE.Vector3;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _f = new THREE.Vector3();
const _s = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _col = new THREE.Color();
const _white = new THREE.Color(0.55, 0.62, 0.7);

const within = (h: number, a: number, b: number): boolean => (a < b ? h >= a && h < b : h >= a || h < b);

export class CommonRoom implements System {
  /** drawn and running (the player is out of room 217 and near enough) */
  live = false;
  lights = false;
  tvOn = false;
  seated = false;
  readonly people: Person[] = [];
  tt: TableTennis | null = null;
  carrom: Carrom | null = null;
  shots = 0;

  private table: Marker;
  private centre = new THREE.Vector3();
  private along = new THREE.Vector3(1, 0, 0);
  private side = new THREE.Vector3(0, 0, -1);
  private floor = 0;
  private props: Props | null = null;
  private glow: Glow | null = null;
  private halo: Halo | null = null;
  private fans: { i: number; p: THREE.Vector3 }[] = [];
  private fanAngle = 0;
  private fanSpeed = 0;
  private bats: number[] = [];
  private batP = [new THREE.Vector3(), new THREE.Vector3()];
  private ballI = 0;
  private dealI = 0;
  private hands: number[] = [];
  private phoneI = 0;
  private paint: THREE.Mesh | null = null;
  private leaves: THREE.Object3D[] = [];
  private lamps: { m: Marker; y: number }[] = [];
  private sounds: { m: Marker; y: number }[] = [];
  private slow = 0;
  private tvT = 0;
  private hours = -1;
  private jump = true;
  private turn = new Map<string, number>();
  private sitW = 0;
  private sitT = 0;
  private headHeight = 1.58;
  private back = new THREE.Vector3();
  private npcShot = 5;
  private rally = { t: 1, T: 0.7, away: false, from: new THREE.Vector3(), to: new THREE.Vector3() };
  private patches: { p: THREE.Vector3; w: number; d: number }[] = [];
  private playSpot = new THREE.Vector3(0, -999, 0);
  private matSpot = new THREE.Vector3(0, -999, 0);
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private session: Session | null = null;

  constructor(
    private game: Game,
    private hero: Hero,
  ) {
    this.table = this.mk('table')!;
    this.along.transformDirection(hero.root.matrixWorld);
    this.side.transformDirection(hero.root.matrixWorld);
    this.centre.copy(this.table.position);
    this.floor = this.mk('tt_w')!.position.y;
    for (const who of ['cards_a', 'cards_b', 'phone', 'tt_w', 'tt_e', 'striker'] as Who[]) {
      const m = this.mk(who);
      if (m) this.people.push({ who, m, sits: who.startsWith('cards') || who === 'phone', h: null, body: null, hand: m.position.clone() });
    }
    for (const m of hero.markersOf('light')) if (m.name.startsWith('common')) this.lamps.push({ m, y: m.position.y });
    for (const m of hero.markersOf('sound')) if (m.name.startsWith('common_')) this.sounds.push({ m, y: m.position.y });
    hero.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (mesh.isMesh && mat?.name === 'plaster_common_vc') {
        this.paint = mesh;
        mat.emissive.set('#fff1da');
        mat.emissiveIntensity = 0;
      }
      if (/^DOOR_common_[lr]$/.test(o.name)) this.leaves.push(o);
    });
    this.applyLights(false);
    this.show(false);
    this.interactions();
  }

  static in(hero: Hero): boolean {
    return !!hero.marker('common', 'table');
  }

  private mk(name: string): Marker | undefined {
    return this.hero.marker('common', name);
  }

  get playing(): boolean {
    return !!this.tt && this.session?.current === this.tt;
  }

  private next(key: string, lines: readonly string[]): string {
    const i = this.turn.get(key) ?? 0;
    this.turn.set(key, i + 1);
    return lines[i % lines.length];
  }

  private toast(text: string, ms = 3400): void {
    this.game.events.emit('toast', { text, kind: 'info', ms });
  }

  private sfx(name: string, p: THREE.Vector3, volume: number, pitch = 1): void {
    this.game.events.emitAny('sfx', { name, x: p.x, y: p.y, z: p.z, volume, pitch });
  }

  // ------------------------------------------------------------------ building what is drawn here

  private build(): void {
    const g = this.game;
    const props = (this.props = new Props(28));
    const none = _q.identity();
    for (const k of ['fan0', 'fan1']) {
      const m = this.mk(k);
      if (m) this.fans.push({ i: props.add('fan'), p: m.position });
    }
    this.bats = [props.add('bat'), props.add('bat')];
    this.ballI = props.add('ball');
    const deal = this.mk('deal')!;
    this.dealI = props.add('deal');
    props.put(this.dealI, deal.position, deal.quaternion);
    this.hands = [props.add('hand'), props.add('hand')];
    this.phoneI = props.add('phone');
    for (const i of [...this.hands, this.phoneI]) props.put(i, this.centre, none);
    const board = this.mk('carrom')!;
    this.carrom = new Carrom(props, board.position, board.quaternion);
    g.scene.add(props.mesh);

    const glow = (this.glow = new Glow());
    for (const k of ['tube0', 'tube1', 'tube2']) {
      const m = this.mk(k);
      if (!m) continue;
      _f.set(0, 0, 1).applyQuaternion(m.quaternion);
      glow.quad(_a.copy(m.position).addScaledVector(_f, -0.018), m.quaternion, 1.26, 0.075, 'case');
      glow.quad(_a.copy(m.position).addScaledVector(_f, 0.02), m.quaternion, 1.18, 0.034, 'tube');
      // the round of the tube, seen from below and from above
      _q.copy(m.quaternion).multiply(_q2.setFromEuler(_e.set(Math.PI / 2, 0, 0)));
      glow.quad(_a.copy(m.position).addScaledVector(_f, 0.003).addScaledVector(UP, -0.017), _q, 1.18, 0.034, 'tube');
      glow.quad(_a.copy(m.position).addScaledVector(_f, 0.003).addScaledVector(UP, 0.017), _q, 1.18, 0.034, 'tube');
    }
    const led = this.mk('acled');
    if (led) glow.quad(led.position, led.quaternion, 0.022, 0.022, 'led');
    const tv = this.mk('tv');
    if (tv) glow.quad(tv.position, tv.quaternion, tv.scale.x * 2, tv.scale.y * 2, 'tv');
    // the festival lights: a string sagging from door to door on the corridor across the courtyard
    const a = this.mk('fairy_a');
    const b = this.mk('fairy_b');
    if (a && b) {
      const n = 46;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const w = (t * 5) % 1;
        _a.lerpVectors(a.position, b.position, t);
        _a.y -= 0.24 * 4 * w * (1 - w) * 0.9 + ((i * 7) % 3) * 0.012;
        glow.quad(_a, this.south(_q), 0.07, 0.08, i % 2 ? 'bulbA' : 'bulbB');
        if (i % 2 === 0) glow.quad(_a, this.south(_q).multiply(_q2.setFromAxisAngle(UP, Math.PI / 2)), 0.07, 0.08, 'bulbB');
      }
    }
    // the phone's screen: it lies in the hand of whoever sits in the corner (see poses())
    const ph = this.people.find((p) => p.who === 'phone');
    if (ph) {
      this.phoneAt(ph, _a, _q);
      _f.set(0, 0, 1).applyQuaternion(_q);
      glow.quad(_a.addScaledVector(_f, 0.0058), _q, 0.066, 0.14, 'phone');
    }
    const mesh = glow.finish();
    g.scene.add(mesh);
    this.halo = new Halo(7);
    this.spill();
    g.scene.add(this.halo.mesh);
    this.applyLights(this.lights);
  }

  /** at night the windows and the door throw light on the grass outside: three flat patches, off by day */
  private spill(): void {
    // (from the middle of the table, x along the long corridor, y across: outside the north and south window and the door)
    const at = [[0.65, 6.0, 6.4, 3.6], [-2.0, -6.0, 6.4, 3.6], [-6.4, -2.4, 3.6, 3.6]];
    this.patches = at.map(([x, y, w, d]) => {
      const p = this.centre.clone().addScaledVector(this.along, x).addScaledVector(this.side, y);
      const g = this.game.physics.groundBelow(p.x, this.floor + 0.6, p.z, 4) ?? this.floor - 0.28;
      return { p: p.setY(g + 0.035), w, d };
    });
  }

  /** where the phone is held: in front of the chest, tilted up at the face */
  private phoneAt(p: Person, out: THREE.Vector3, q: THREE.Quaternion): void {
    const h = p.m.heading;
    out.copy(p.m.position);
    out.x += Math.sin(h) * 0.33;
    out.z += Math.cos(h) * 0.33;
    out.y += 0.44;
    // facing back at the reader and up
    q.setFromEuler(_e.set(-0.75, h + Math.PI, 0, 'YXZ'));
  }

  // ------------------------------------------------------------------ switches

  private applyLights(on: boolean): void {
    this.lights = on;
    for (const l of this.lamps) l.m.position.y = on ? l.y : l.y - FAR;
    this.glow?.swatch('tube', on ? '#ffffff' : '#8d908e');
    this.glow?.swatch('case', on ? '#dcdcd6' : '#8b8c88');
  }

  private sound(name: string, on: boolean): void {
    for (const s of this.sounds) if (s.m.name === name) s.m.position.y = on ? s.y : s.y - FAR;
  }

  private show(on: boolean): void {
    this.live = on;
    for (const o of this.leaves) o.visible = on;
    if (this.paint) this.paint.visible = on;
    if (this.props) this.props.mesh.visible = on;
    if (this.glow?.mesh) this.glow.mesh.visible = on;
    if (this.halo) this.halo.mesh.visible = on;
    if (!on) for (const p of this.people) this.leave(p);
  }

  // ------------------------------------------------------------------ people

  private wanted(who: Who): boolean {
    const h = this.game.env.hours;
    const night = within(h, 21, 2);
    if (who === 'tt_w' || who === 'tt_e') return (night || within(h, 17, 21)) && !this.playing;
    return night;
  }

  private leave(p: Person): void {
    if (p.h) this.game.service<NpcService>('npc')?.remove(p.h);
    if (p.body) this.game.physics.world.removeCollider(p.body, false);
    p.h = p.body = null;
  }

  private arrive(p: Person, svc: NpcService): void {
    const m = p.m;
    const h = svc.spawn({
      x: m.position.x, y: m.position.y, z: m.position.z, heading: m.heading, role: 'wingie', sex: 'm', pose: 'stand',
      name: NAMES[p.who], lines: L.COMMON_PEOPLE[p.who], place: 'ah2', range: 60, free: true, look: { pack: -1, cap: -1 },
    });
    // nobody opens an umbrella indoors
    (h as unknown as { umb: boolean }).umb = false;
    if (p.sits) {
      h.sit(true, 'ground', m.position.y);
      (h as unknown as { sitK: number }).sitK = 1;
      p.body = this.game.physics.addCylinder(m.position.x, m.position.y + 0.45, m.position.z, 0.45, 0.24, groups(G_NPC, G_PLAYER | G_DYNAMIC));
    }
    p.h = h;
  }

  /** People come and go while nobody is looking at their spot (or when the clock was moved). */
  private muster(): void {
    const g = this.game;
    const svc = g.service<NpcService>('npc');
    if (!svc) return;
    const pp = g.player.body.position;
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(g.camera.projectionMatrix, g.camera.matrixWorldInverse));
    const near = g.heroes.currentZone === ZONE || pp.distanceTo(this.centre) < 11;
    for (const p of this.people) {
      if (p.h && !p.h.alive) this.leave(p);
      const want = this.wanted(p.who);
      if (want === !!p.h) continue;
      _a.copy(p.m.position).setY(p.m.position.y + 0.8);
      const free = this.jump || !near || !this.frustum.containsPoint(_a);
      if (!want) {
        if (free || this.playing) this.leave(p);
      } else if (free && (Math.hypot(pp.x - _a.x, pp.z - _a.z) > 1.1 || Math.abs(pp.y - p.m.position.y) > 2)) this.arrive(p, svc);
    }
    this.jump = false;
  }

  // ------------------------------------------------------------------ what the player can do

  private interactions(): void {
    const g = this.game;
    const foot = (): boolean => g.player.mode === 'foot' && !this.session?.current;
    g.interact.add({
      id: 'hostel:common:tt',
      position: this.playSpot,
      radius: 1.0,
      maxDy: 1.0,
      priority: 0.02,
      label: 'Play table tennis',
      enabled: foot,
      onUse: () => this.play(),
    });
    g.interact.add({
      id: 'hostel:common:mattress',
      position: this.matSpot,
      radius: 1.05,
      maxDy: 1.0,
      priority: 0.05,
      label: 'Sit on the mattress',
      enabled: foot,
      onUse: () => this.sit(),
    });
    const tv = this.mk('tv')!;
    const tvSpot = tv.position.clone().addScaledVector(_f.set(0, 0, 1).applyQuaternion(tv.quaternion), 0.5);
    g.interact.add({
      id: 'hostel:common:tv',
      position: tvSpot.setY(this.floor + 0.9),
      radius: 1.6,
      maxDy: 1.0,
      label: () => (this.tvOn ? 'Change the channel' : 'Turn on the TV'),
      enabled: foot,
      onUse: () => {
        this.sfx('switch', tvSpot, 0.5, 1.2);
        this.toast(this.next('tv', this.tvOn ? L.TV_REMOTE : L.TV_OFF));
      },
    });
    const board = this.mk('carrom')!;
    g.interact.add({
      id: 'hostel:common:carrom',
      position: _a.copy(board.position).setY(this.floor + 0.9).clone(),
      radius: 1.15,
      maxDy: 1.0,
      priority: 0.03,
      label: () => (this.carrom?.moving ? null : 'Take a shot at carrom'),
      enabled: () => foot() && !!this.carrom,
      onUse: () => this.strike(),
    });
  }

  private play(): void {
    const g = this.game;
    if (!this.session) {
      // the SAC's session (one at a time everywhere, and Esc leaves it); its own when the SAC is not in this game
      this.session = g.service<Session>('sac-session') ?? null;
      if (!this.session) this.session = g.add(new Session(g));
    }
    if (!this.tt) {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
      this.tt = new TableTennis(this.session, mat, this.table.position, this.along, 1);
    }
    const e = this.people.find((p) => p.who === 'tt_e');
    const who = e?.h?.name ?? 'Wingie';
    this.session.begin(this.tt);
    for (const p of this.people) if (p.who === 'tt_w' || p.who === 'tt_e') this.leave(p);
    _a.copy(this.centre).addScaledVector(this.along, 2.1);
    g.events.emit('say', { who, text: this.next('tt', L.TT_INVITE), x: _a.x, y: this.floor + 1.9, z: _a.z, ms: 2600 });
    this.slow = 0;
  }

  private strike(): void {
    const c = this.carrom;
    if (!c) return;
    const p = this.game.player.body.position;
    const board = this.mk('carrom')!;
    // shoot from the side the player stands on
    _a.copy(p).sub(board.position).applyQuaternion(_q.copy(board.quaternion).invert());
    const side = Math.round(Math.atan2(_a.x, _a.z) / (Math.PI / 2));
    if (!c.shoot((side + 4) % 4, 0.45, (r) => this.told(r))) return;
    this.shots++;
    this.npcShot = 9;
    this.sfx('ttball', board.position, 0.7, 0.55);
  }

  private told(r: ShotResult): void {
    const at = this.mk('carrom')!.position;
    if (r.potted) this.sfx('coin', at, 0.5, 0.8);
    if (r.cleared) this.toast(L.CARROM_CLEAR);
    else if (r.foul) this.toast(L.CARROM_FOUL);
    else if (r.potted > 1) this.toast(L.CARROM_MANY);
    else this.toast(r.potted ? this.next('pot', L.CARROM_POT) : this.next('miss', L.CARROM_MISS), 2400);
  }

  sit(): void {
    const g = this.game;
    const pl = g.player;
    const seat = this.mk('player')!;
    if (this.seated || pl.mode !== 'foot') return;
    this.seated = true;
    this.sitT = 0;
    this.back.copy(pl.body.position);
    pl.velocity.set(0, 0, 0);
    pl.speed = 0;
    pl.mode = 'seated';
    pl.body.teleport(seat.position.x, seat.position.y + 0.02, seat.position.z);
    pl.heading = seat.heading;
    if (this.sitW < 0.01) this.headHeight = g.follow.headHeight;
    this.sfx('thud', seat.position, 0.25, 0.8);
    const a = this.people.find((p) => p.who === 'cards_a')?.h;
    if (a) a.say(this.next('mat', L.MAT_NIGHT));
    else this.toast(this.next('matday', L.MAT_DAY));
  }

  stand(): void {
    if (!this.seated) return;
    this.seated = false;
    const pl = this.game.player;
    if (pl.mode === 'seated') pl.mode = 'foot';
    pl.velocity.set(0, 0, 0);
  }

  // ------------------------------------------------------------------ per frame

  update(dt: number): void {
    const g = this.game;
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.25;
      this.look();
    }
    if (!this.live) return;
    const p = g.player.body.position;

    // the prompt sits on the table's edge, nearest to the player
    _a.copy(p).sub(this.centre);
    const u = THREE.MathUtils.clamp(_a.dot(this.along), -1.37, 1.37);
    const s = THREE.MathUtils.clamp(_a.dot(this.side), -0.76, 0.76);
    this.playSpot.copy(this.centre).addScaledVector(this.along, u).addScaledVector(this.side, s).setY(this.floor + 0.9);

    // and the mattress's on the mattress, likewise
    const mat = this.mk('mat')!;
    _a.copy(p).sub(mat.position);
    const mu = THREE.MathUtils.clamp(_a.dot(this.along), -mat.scale.x, mat.scale.x);
    const ms = THREE.MathUtils.clamp(_a.dot(this.side), -mat.scale.z, mat.scale.z);
    this.matSpot.copy(mat.position).addScaledVector(this.along, mu).addScaledVector(this.side, ms).setY(this.floor + 0.9);

    if (this.seated) {
      this.sitT += dt;
      const i = g.input;
      const wants = this.sitT > 0.35 && !i.uiCapture && (Math.abs(i.moveX) > 0.2 || Math.abs(i.moveY) > 0.2 || i.wasPressed('jump') || i.wasPressed('interact'));
      if (wants) {
        i.consume('interact');
        i.consume('jump');
      }
      if (wants || g.player.mode !== 'seated' || p.distanceToSquared(this.mk('player')!.position) > 1) this.stand();
    }

    // fans run while the lights are on; they take a while to stop
    this.fanSpeed += ((this.lights ? 11 : 0) - this.fanSpeed) * (1 - Math.exp(-dt * 0.7));
    this.fanAngle = (this.fanAngle + this.fanSpeed * dt) % (Math.PI * 2);
    this.fans.forEach((f, i) => this.props!.put(f.i, f.p, _q.setFromAxisAngle(UP, this.fanAngle + i * 1.1)));

    this.rallyOn(dt);
    this.carrom?.update(dt);
    const player = this.people.find((x) => x.who === 'striker');
    if (player?.h && this.carrom && (this.npcShot -= dt) <= 0) {
      this.npcShot = 5 + Math.random() * 5;
      if (this.carrom.shoot(3, 0.7, () => {})) this.sfx('ttball', this.mk('carrom')!.position, 0.35, 0.55);
    }

    // the TV: twelve pictures a second are plenty
    this.tvT -= dt;
    if (this.tvT <= 0) {
      this.tvT = 1 / 12;
      this.glow!.picture(this.tvOn && !!g.camera && g.camera.position.distanceToSquared(this.centre) < 30 * 30, g.elapsed);
      const tw = Math.floor(g.elapsed * 1.4) % 2;
      const night = g.env.night > 0.25;
      this.glow!.swatch('bulbA', !night ? '#8f7b58' : tw ? '#ffd27a' : '#a8701f');
      this.glow!.swatch('bulbB', !night ? '#8f7b58' : tw ? '#b87c26' : '#ffdf9a');
      this.halos();
    }
  }

  /** four times a second: is the room worth drawing, who should be in it, which switches are on */
  private look(): void {
    const g = this.game;
    const p = g.player.body.position;
    const h = g.env.hours;
    const dh = Math.abs(h - this.hours);
    if (this.hours >= 0 && Math.min(dh, 24 - dh) > 0.4) this.jump = true;
    this.hours = h;
    const zone = g.heroes.currentZone;
    const d = g.camera.position.distanceTo(this.centre);
    const live = this.hero.interiorVisible && zone !== 'ah_hostel:room217' && (d < 44 || p.distanceTo(this.centre) < 44);
    if (live && !this.props) this.build();
    if (live !== this.live) {
      this.show(live);
      if (live) this.jump = true;
    }
    if (!live) return;
    this.muster();
    const people = this.people.some((x) => x.h) || this.playing;
    const inside = zone === ZONE;
    const lights = people || inside;
    if (lights !== this.lights) this.applyLights(lights);
    this.tvOn = within(h, 18, 2);
    this.glow!.swatch('led', this.tvOn ? '#4dff86' : '#2b4a35');
    const phone = this.people.find((x) => x.who === 'phone')?.h;
    this.glow!.swatch('phone', phone ? '#cfe0ff' : '');
    this.sound('common_fan', lights);
    const rally = !!this.people.find((x) => x.who === 'tt_w')?.h && !!this.people.find((x) => x.who === 'tt_e')?.h;
    this.sound('common_tt', rally);
    this.sound('common_chat', people);
    if (this.paint) {
      // white walls hand the tube light round the room; four lamps alone cannot
      const mat = this.paint.material as THREE.MeshStandardMaterial;
      // (from the dark courtyard the lit room is the brightest thing there is)
      mat.emissiveIntensity = lights ? 0.05 + (inside ? 0.12 : 0.5) * g.env.night : 0;
    }
    const pr = this.props!;
    pr.show(this.dealI, !!this.people.find((x) => x.who === 'cards_a')?.h);
    pr.show(this.hands[0], !!this.people.find((x) => x.who === 'cards_a')?.h);
    pr.show(this.hands[1], !!this.people.find((x) => x.who === 'cards_b')?.h);
    pr.show(this.phoneI, !!phone);
    for (const i of [...this.bats, this.ballI]) pr.show(i, !this.playing);
  }

  private halos(): void {
    const halo = this.halo!;
    const tv = this.mk('tv')!;
    const g = this.game;
    const dark = 0.25 + 0.75 * g.env.night;
    _f.set(0, 0, 1).applyQuaternion(tv.quaternion);
    // the flicker on the wall round the set, and on the floor in front of it
    const k = this.tvOn ? (0.2 + 0.05 * Math.sin(g.elapsed * 9) + 0.035 * Math.sin(g.elapsed * 23)) * dark : 0;
    halo.put(0, _a.copy(tv.position).addScaledVector(_f, -0.058), tv.quaternion, 2.7, 2.0, this.tint(k));
    _q.setFromAxisAngle(UP, tv.heading).multiply(_q2.setFromEuler(_e.set(-Math.PI / 2, 0, 0)));
    halo.put(1, _a.copy(tv.position).addScaledVector(_f, 1.25).setY(this.floor + 0.006), _q, 1.9, 1.7, this.tint(k * 0.3));
    // light on the grass outside the windows and the door
    this.south(_q).multiply(_q2.setFromEuler(_e.set(-Math.PI / 2, 0, 0)));
    this.patches.forEach((o, i) => halo.put(3 + i, o.p, _q, o.w, o.d, _col.setRGB(0.15, 0.14, 0.1).multiplyScalar(this.lights ? g.env.night : 0)));
    // the warm shine of the fairy lights on the corridor wall behind them
    const fa = this.mk('fairy_a');
    const fb = this.mk('fairy_b');
    if (fa && fb) {
      _a.lerpVectors(fa.position, fb.position, 0.5).addScaledVector(this.side, 0.03);
      halo.put(6, _a, this.south(_q), fa.position.distanceTo(fb.position) * 1.15, 2.6, _col.setRGB(0.5, 0.3, 0.1).multiplyScalar(0.55 * g.env.night));
    }
    const ph = this.people.find((x) => x.who === 'phone');
    if (!ph) return;
    // on the face, turned to the camera
    const h = ph.m.heading;
    _a.copy(ph.m.position);
    _a.x += Math.sin(h) * 0.24;
    _a.z += Math.cos(h) * 0.24;
    _a.y += 0.6;
    const reel = 0.8 + 0.2 * Math.sin(Math.floor(g.elapsed * 0.7) * 2.4);
    _col.setRGB(0.3, 0.42, 0.7).multiplyScalar(ph.h ? 0.17 * dark * reel : 0);
    halo.put(2, _a, g.camera.quaternion, 0.24, 0.28, _col);
  }

  /** facing from the corridor across the courtyard to the room's wide window */
  private south(q: THREE.Quaternion): THREE.Quaternion {
    return q.setFromAxisAngle(UP, Math.atan2(-this.side.x, -this.side.z));
  }

  /** the picture's average colour, washed out as light on a wall is */
  private tint(k: number): THREE.Color {
    return _col.copy(this.glow!.tv).lerp(_white, 0.45).multiplyScalar(k);
  }

  /** the ball between the two at the table: over the net, one bounce, onto the other bat */
  private rallyOn(dt: number): void {
    const pr = this.props!;
    const w = this.people.find((x) => x.who === 'tt_w');
    const e = this.people.find((x) => x.who === 'tt_e');
    const top = this.centre.y;
    if (!w?.h || !e?.h) {
      // nobody plays: the bats lie on the table, the ball beside them
      [0, 1].forEach((i) => {
        this.batP[i].copy(this.centre).addScaledVector(this.along, -0.95 + i * 0.24).addScaledVector(this.side, 0.35 - i * 0.12).setY(top + 0.009);
        pr.put(this.bats[i], this.batP[i], _q.setFromEuler(_e.set(-Math.PI / 2, 0.9 + i * 0.7, 0, 'YXZ')));
      });
      pr.put(this.ballI, _a.copy(this.centre).addScaledVector(this.along, -0.78).addScaledVector(this.side, 0.05).setY(top + 0.023), _q.identity());
      return;
    }
    const r = this.rally;
    r.t += dt / r.T;
    if (r.t >= 1) {
      r.t = 0;
      r.away = !r.away;
      r.from.copy(r.to);
      const to = r.away ? 1 : -1;
      r.to.copy(this.centre).addScaledVector(this.along, to * 1.52).addScaledVector(this.side, (Math.random() - 0.5) * 0.44 + to * 0.16).setY(top + 0.2 + Math.random() * 0.1);
      if (r.from.distanceToSquared(this.centre) > 16) r.from.copy(this.centre).addScaledVector(this.along, -to * 1.52).setY(top + 0.24);
      r.T = 0.66 + Math.random() * 0.12;
    }
    const k = r.t;
    _a.lerpVectors(r.from, r.to, k);
    const b = 0.7;
    _a.y = k < b ? THREE.MathUtils.lerp(r.from.y, top + 0.022, k / b) + 0.5 * (k / b) * (1 - k / b) : THREE.MathUtils.lerp(top + 0.022, r.to.y, (k - b) / (1 - b)) + 0.1 * ((k - b) / (1 - b)) * (1 - (k - b) / (1 - b));
    pr.put(this.ballI, _a, _q.identity());
    for (const [i, side] of [-1, 1].entries()) {
      const coming = r.away === side > 0;
      const p = this.batP[i];
      _b.copy(this.centre).addScaledVector(this.along, side * 1.62).addScaledVector(this.side, side * 0.2).setY(top + 0.16);
      if (coming) _b.lerp(r.to, THREE.MathUtils.smoothstep(k, 0.25, 0.9));
      else _b.addScaledVector(this.along, -side * 0.3 * Math.max(0, 1 - k * 3)); // the follow-through
      if (p.distanceToSquared(_b) > 1) p.copy(_b);
      else p.lerp(_b, 1 - Math.exp(-dt * 16));
    }
  }

  // ------------------------------------------------------------------ poses, after every clip has been applied

  private arm(av: Avatar, right: boolean, goal: THREE.Vector3, heading: number, out: number): void {
    const n = right ? 'Right' : 'Left';
    const k = right ? 1 : -1;
    // (the character's right-hand side is -x of a figure that faces +z)
    _pole.set(-Math.cos(heading) * k * out, -1, Math.sin(heading) * k * out);
    reach(av, `${n}Arm`, `${n}ForeArm`, `${n}Hand`, goal, _pole);
  }

  /** a point in front of somebody: forward, to their right, up from their seat or floor */
  private from(p: { x: number; y: number; z: number }, h: number, f: number, r: number, y: number, out: THREE.Vector3): THREE.Vector3 {
    const sx = Math.sin(h);
    const cx = Math.cos(h);
    return out.set(p.x + sx * f - cx * r, p.y + y, p.z + cx * f + sx * r);
  }

  private nod(av: Avatar, spine: number, neck: number): void {
    av.bones.get('Spine')?.quaternion.setFromEuler(_e.set(spine, 0, 0));
    av.bones.get('Neck')?.quaternion.setFromEuler(_e.set(neck, 0, 0));
  }

  lateUpdate(dt: number): void {
    if (!this.live) return;
    const g = this.game;
    if (g.camera.position.distanceToSquared(this.centre) < 26 * 26) for (const p of this.people) this.pose(p, dt);
    this.playerPose(dt);
  }

  private pose(p: Person, dt: number): void {
    const fig = (p.h as unknown as { figure: { avatar: Avatar } | null } | null)?.figure;
    if (!p.h || !fig) return;
    const av = fig.avatar;
    const h = p.h.heading;
    const at = p.m.position;
    const t = this.game.elapsed;
    const pr = this.props!;
    if (p.who === 'cards_a' || p.who === 'cards_b') {
      const second = p.who === 'cards_b';
      this.nod(av, 0.14, 0.3);
      this.from(at, h, 0.27, -0.07, 0.42, _a);
      this.arm(av, false, _a, h, 0.5);
      // now and then a card goes down on the pile, turn by turn
      const k = Math.sin(Math.PI * THREE.MathUtils.clamp(((t + (second ? 3.2 : 0)) % 6.4) / 1.5, 0, 1));
      this.from(at, h, 0.24, 0.1, 0.39, _b);
      _c.copy(this.mk('deal')!.position).setY(at.y + 0.13);
      _b.lerp(_c, k * 0.86);
      this.arm(av, true, _b, h, 0.6);
      this.from(at, h, 0.29, -0.04, 0.45, _a);
      pr.put(this.hands[second ? 1 : 0], _a, _q.setFromEuler(_e.set(-0.45, h + Math.PI, 0, 'YXZ')));
    } else if (p.who === 'phone') {
      this.nod(av, 0.1, 0.42);
      this.phoneAt(p, _a, _q);
      pr.put(this.phoneI, _a, _q);
      this.from(_a, h, -0.035, 0.03, -0.075, _b);
      this.arm(av, true, _b, h, 0.45);
      this.from(at, h, 0.22, -0.2, 0.17, _b);
      this.arm(av, false, _b, h, 0.7);
    } else if (p.who === 'striker') {
      this.nod(av, 0.42, 0.2);
      const c = this.mk('carrom')!.position;
      const flick = this.carrom?.moving ? 0.05 : 0;
      this.from(c, h, -0.3 + flick, 0.06, 0.045, _a);
      p.hand.lerp(_a, 1 - Math.exp(-dt * 10));
      this.arm(av, true, p.hand, h, 0.5);
      this.from(c, h, -0.42, -0.24, 0.04, _b);
      this.arm(av, false, _b, h, 0.5);
    } else {
      const i = p.who === 'tt_w' ? 0 : 1;
      this.nod(av, 0.16, 0.05);
      // the hand goes where the bat is wanted, then the bat goes into the palm: the handle never leaves the fist
      this.from(this.batP[i], h, -0.12, 0.05, -0.1, _a);
      this.arm(av, true, _a, h, 0.7);
      const hand = av.bones.get('RightHand');
      const elbow = av.bones.get('RightForeArm');
      if (!hand || !elbow) return;
      hand.getWorldPosition(_a);
      _c.copy(_a).sub(elbow.getWorldPosition(_b)).normalize();
      _f.set(Math.sin(h), 0, Math.cos(h)); // the red or black face looks over the net
      _s.copy(_c).addScaledVector(UP, 0.75).addScaledVector(_b.set(Math.cos(h), 0, -Math.sin(h)), 0.55); // the blade, up and across
      _s.addScaledVector(_f, -_s.dot(_f)).normalize();
      _b.crossVectors(_s, _f);
      _q.setFromRotationMatrix(this.pm.makeBasis(_b, _s, _f));
      pr.put(this.bats[i], _a.addScaledVector(_c, 0.075).addScaledVector(_s, 0.115), _q);
    }
  }

  /** the player cross-legged on the mattress, hands on the knees */
  private playerPose(dt: number): void {
    const goal = this.seated ? 1 : 0;
    if (!goal && this.sitW === 0) return;
    this.sitW += (goal - this.sitW) * (1 - Math.exp(-dt * 9));
    if (Math.abs(goal - this.sitW) < 0.01) this.sitW = goal;
    const w = this.sitW;
    const g = this.game;
    g.follow.headHeight = this.headHeight + (0.92 - this.headHeight) * w;
    const av = g.player.avatar;
    if (!av || !this.seated) return;
    const seat = this.mk('player')!;
    const h = g.player.heading;
    av.root.position.y = seat.position.y + CROSS_DROP * w;
    av.root.updateMatrixWorld(true);
    const s = CROSS_DROP; // the figure's own zero lies this far below the seat
    _s.copy(seat.position).setY(seat.position.y + s);
    for (const left of [true, false]) {
      const n = left ? 'Left' : 'Right';
      const k = left ? -1 : 1;
      this.from(_s, h, left ? 0.335 : 0.475, left ? 0.07 : -0.09, 0.952, _a);
      _pole.set(-Math.cos(h) * k + Math.sin(h) * 0.3, 0.22, Math.sin(h) * k + Math.cos(h) * 0.3);
      reach(av, `${n}UpLeg`, `${n}Leg`, `${n}Foot`, _a, _pole, w);
      this.from(_s, h, 0.26, k * 0.27, 1.17, _b);
      _pole.set(-Math.cos(h) * k * 0.6, -1, Math.sin(h) * k * 0.6);
      reach(av, `${n}Arm`, `${n}ForeArm`, `${n}Hand`, _b, _pole, w);
    }
  }
}
