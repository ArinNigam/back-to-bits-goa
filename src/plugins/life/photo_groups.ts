// Small groups of students taking each other's picture. A few on the whole campus at a time (photo_spots.ts says
// where and when); only those near the player really exist.
//
//   come -> pose (one holds the phone up, the others pose, two or three clicks) -> round (everybody looks at the
//   picture) -> pose again with somebody else behind the phone -> off they go, as ordinary passers-by
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { NavGraph } from '../nav/graph';
import type { Agent, Crowd } from '../npc/crowd';
import type { NpcService } from '../npc/types';
import type { Lines } from '../npc/lines';
import { LOOKING, POSING, READY, READY_ELSEWHERE, TALK } from './photo_lines';
import { Poser, type Stance } from './photo_pose';
import type { PhotoProps } from './photo_props';
import { busySpots, GROUP_SPOTS, layout, type GroupSpot, type Layout } from './photo_spots';

const NEAR = 125; // the group exists when the player is this close
const FAR = 160;
const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();

export type Phase = 'come' | 'pose' | 'round';

interface Member {
  a: Agent;
  poser: Poser;
  stance: Stance;
  /** the friend whose shoulders the free arm goes round */
  arm: Member | null;
  goal: THREE.Vector3;
  there: boolean;
  /** on the way to `goal`, pass here first (round a friend who stands in between) */
  via: THREE.Vector3 | null;
  /** the shortest distance to the goal so far, and for how long it has not become shorter */
  best: number;
  held: number;
  /** weight of the pose, eased */
  w: number;
}

/** What the airliner is doing, for people who might look up. */
export interface Sky {
  state: { x: number; y: number; z: number; active: boolean };
  over(x: number, z: number): boolean;
}

export class Group {
  readonly members: Member[] = [];
  phase: Phase = 'come';
  /** index of the one behind the phone */
  shooter = 0;
  clicks = 0;
  private t = 0;
  private next = 0;
  private left = 0;
  private rounds: number;
  private said = 0;
  private wide = false;
  done = false;
  /** the picture just taken needs a flash */
  flash = false;
  /** the aircraft is over them: everybody looks up */
  sky = false;

  constructor(
    private game: Game,
    private crowd: Crowd,
    readonly spot: GroupSpot,
    readonly lay: Layout,
    people: Agent[],
  ) {
    this.rounds = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (const a of people) this.members.push({ a, poser: new Poser(), stance: 'plain', arm: null, goal: new THREE.Vector3(), there: false, via: null, best: 99, held: 0, w: 0 });
    this.arrange();
  }

  get alive(): boolean {
    return this.members.every((m) => m.a.alive);
  }

  /** Who stands where for the next picture, and what they do with their hands. */
  private arrange(): void {
    const row = this.members.filter((_, i) => i !== this.shooter);
    this.members[this.shooter].goal.copy(this.lay.slots[0]);
    row.forEach((m, i) => {
      m.goal.copy(this.lay.slots[i + 1]);
      m.arm = null;
      const r = Math.random();
      m.stance = r < 0.46 ? 'peaceR' : r < 0.62 ? 'peaceL' : r < 0.78 ? 'hip' : r < 0.88 ? 'wave' : 'plain';
    });
    // an arm round a friend's shoulders: boys with boys, girls with girls
    for (let i = 0; i + 1 < row.length; i++) {
      if (row[i].a.woman !== row[i + 1].a.woman || row[i].arm || (i && row[i - 1].arm === row[i]) || Math.random() < 0.15) continue;
      const [m, o] = Math.random() < 0.5 ? [row[i], row[i + 1]] : [row[i + 1], row[i]];
      m.arm = o;
      if (m.stance === 'hip' || m.stance === 'wave') m.stance = 'peaceR';
    }
    // at least one peace sign in every picture
    if (!row.some((m) => m.stance.startsWith('peace'))) row[0].stance = 'peaceR';
    for (const m of row) {
      if (!m.arm) continue;
      // the free hand is the one away from the friend
      const s = (m.arm.goal.x - m.goal.x) * -Math.cos(this.faceOf(m)) + (m.arm.goal.z - m.goal.z) * Math.sin(this.faceOf(m));
      if (m.stance.startsWith('peace')) m.stance = s > 0 ? 'peaceL' : 'peaceR';
    }
    this.wide = Math.random() < 0.6;
    for (const m of this.members) this.send(m);
  }

  private faceOf(m: Member): number {
    const c = this.lay.slots[0];
    return Math.atan2(c.x - m.goal.x, c.z - m.goal.z);
  }

  /** Put everybody on the spot at once (nobody was looking). */
  settle(): void {
    for (const m of this.members) {
      m.a.teleport(m.goal.x, m.goal.z, m.goal.y);
      this.face(m);
      m.a.heading = m.a.headingT;
    }
    this.phase = 'pose';
    this.start();
  }

  private start(): void {
    this.t = 0;
    this.left = 2 + (Math.random() < 0.4 ? 1 : 0);
    this.next = 2.4 + Math.random();
    this.said = Math.random() < 0.65 ? 0.6 + Math.random() * 0.6 : -1;
  }

  /** Who goes to which place round the phone: the shortest walk for all together, so that no two paths cross. */
  private gather(walkers: Member[]): void {
    const free = this.lay.round;
    let best = Infinity;
    const pick: number[] = [];
    const tryNext = (i: number, sum: number): void => {
      if (sum >= best) return;
      if (i === walkers.length) {
        best = sum;
        walkers.forEach((m, k) => (m.goal.copy(free[pick[k]]), this.send(m, this.round(free[pick[k]], m.a.position))));
        return;
      }
      for (let k = 1; k < free.length; k++) {
        if (pick.indexOf(k) >= 0 && pick.indexOf(k) < i) continue;
        pick[i] = k;
        tryNext(i + 1, sum + free[k].distanceToSquared(walkers[i].a.position));
      }
      pick.length = i;
    };
    tryNext(0, 0);
  }

  /** Places behind the photographer are reached round the outside of those beside them. */
  private round(goal: THREE.Vector3, from: THREE.Vector3): THREE.Vector3 | null {
    const c = this.lay.slots[0];
    const o = this.lay.middle;
    const l = Math.hypot(c.x - o.x, c.z - o.z) || 1;
    const fx = (c.x - o.x) / l;
    const fz = (c.z - o.z) / l;
    if ((goal.x - c.x) * fx + (goal.z - c.z) * fz < 0.3 || (from.x - c.x) * fx + (from.z - c.z) * fz > 0) return null;
    const s = (goal.x - c.x) * -fz + (goal.z - c.z) * fx > 0 ? 1.5 : -1.5;
    return new THREE.Vector3(c.x + fx * 0.2 - fz * s, goal.y, c.z + fz * 0.2 + fx * s);
  }

  private face(m: Member): void {
    const c = this.lay.slots[0];
    if (this.phase === 'round') {
      // towards the phone, which is held a little in front of its owner
      const o = this.lay.middle;
      const l = Math.hypot(o.x - c.x, o.z - c.z) || 1;
      m.a.face(c.x + ((o.x - c.x) / l) * (m === this.members[this.shooter] ? 3 : 0.55), c.z + ((o.z - c.z) / l) * (m === this.members[this.shooter] ? 3 : 0.55));
    } else if (m === this.members[this.shooter]) m.a.face(this.lay.middle.x, this.lay.middle.z);
    else m.a.face(c.x, c.z);
  }

  private send(m: Member, via: THREE.Vector3 | null = null): void {
    m.there = false;
    m.via = via;
    m.best = 99;
    m.held = 0;
  }

  private walk(m: Member, dt: number): void {
    const a = m.a;
    if (m.via) {
      // the ones beside the photographer go first
      if (this.members.some((o) => o !== m && !o.there && !o.via)) return;
      const d = Math.hypot(m.via.x - a.position.x, m.via.z - a.position.z);
      m.held = d < m.best - 0.02 ? 0 : m.held + dt;
      m.best = Math.min(m.best, d);
      if (d < 0.3 || m.held > 0.8) this.send(m);
      else {
        a.steer(m.via.x, m.via.z, 1.35);
        a.steerT = Math.max(a.steerT, dt + 0.1);
        return;
      }
    }
    const d = Math.hypot(m.goal.x - a.position.x, m.goal.z - a.position.z);
    if (!m.there) {
      m.held = d < m.best - 0.02 ? 0 : m.held + dt;
      m.best = Math.min(m.best, d);
      // somebody is in the way and it is only a step: here is as good as there
      if ((m.held > 2.2 || (m.held > 0.9 && d < 0.85)) && !this.members.some((o) => o !== m && o.a.position.distanceToSquared(a.position) < 0.29)) m.goal.copy(a.position);
    }
    if (d < 0.07 || (m.there && d < 0.3)) {
      if (!m.there || a.speed > 0.2) a.stop();
      m.there = true;
      this.face(m);
    } else {
      m.there = false;
      a.steer(m.goal.x, m.goal.z, THREE.MathUtils.clamp(d * 3, 0.5, 1.45));
      a.steerT = Math.max(a.steerT, dt + 0.1);
    }
  }

  private say(m: Member, lines: string[], within = 13): void {
    const p = this.game.player.body.position;
    if (m.a.position.distanceToSquared(p) > within * within || this.game.input.uiCapture) return;
    m.a.say(lines[Math.floor(Math.random() * lines.length)], 2600);
  }

  update(dt: number, sky: Sky): void {
    const busy = this.members.some((m) => m.a.talkT > 0);
    const shooter = this.members[this.shooter];
    this.sky = this.phase !== 'come' && !this.spot.roof && sky.over(this.lay.middle.x, this.lay.middle.z);
    if (this.phase === 'come') {
      this.t += dt;
      let all = true;
      for (const m of this.members) {
        const d = Math.hypot(m.goal.x - m.a.position.x, m.goal.z - m.a.position.z);
        if (d < 9 || (m.a.arrived && d < 26)) {
          m.a.path = null;
          this.walk(m, dt);
        }
        all &&= m.there;
      }
      if (all) {
        this.phase = 'pose';
        this.start();
      } else if (this.t > 75) this.done = true; // they never found the way: let them go elsewhere
      return;
    }
    if (this.sky) {
      for (const m of this.members) {
        if (!m.there) this.walk(m, dt);
        else m.a.face(sky.state.x, sky.state.z);
      }
      return;
    }
    let all = true;
    for (const m of this.members) {
      this.walk(m, dt);
      all &&= m.there;
    }
    if (busy) return; // the player is talking to one of them
    if (this.phase === 'pose') {
      if (!all && this.t < 0.05) {
        this.next -= dt; // (somebody cannot get there: do not wait for ever)
        if (this.next > -9) return;
        this.done = true;
        return;
      }
      this.t += dt;
      if (this.said > 0 && this.t > this.said) {
        this.said = -1;
        if (Math.random() < 0.7) this.say(shooter, this.spot.id.startsWith('dome') ? READY : READY_ELSEWHERE);
        else this.say(this.members[(this.shooter + 1) % this.members.length], POSING);
      }
      if (this.t > this.next && this.left > 0) {
        this.left--;
        this.clicks++;
        this.next = this.t + 1.5 + Math.random() * 1.3;
        this.onClick?.(this, shooter);
      }
      if (this.left === 0 && this.t > this.next - 0.4) {
        this.phase = 'round';
        this.t = 0;
        // everybody comes to the one with the phone, each to the nearest free place
        shooter.goal.copy(this.lay.round[0]);
        this.gather(this.members.filter((m) => m !== shooter));
        this.said = 0.7;
        this.next = 16;
      }
      return;
    }
    // round the phone
    if (all) this.t += dt;
    this.next -= dt; // (not for ever, if somebody cannot get there)
    if (all && this.said > 0 && this.t > this.said) {
      this.said = -1;
      if (Math.random() < 0.7) this.say(this.members[(this.shooter + 1) % this.members.length], LOOKING);
    }
    if (this.t > 3.6 || this.next < 0) {
      if (--this.rounds <= 0) {
        this.done = true;
        return;
      }
      this.shooter = (this.shooter + 1) % this.members.length;
      this.phase = 'pose';
      this.arrange();
      this.start();
    }
  }

  onClick: ((g: Group, m: Member) => void) | null = null;

  /** After every clip has been applied: arms, heads, phones. */
  pose(dt: number, props: PhotoProps, sky: Sky): void {
    const k = 1 - Math.exp(-dt * 7);
    const shooter = this.members[this.shooter];
    const cam = this.lay.slots[0];
    for (const m of this.members) {
      const f = m.a.figure;
      const still = m.there && m.a.speed < 0.35 && m.a.talkT <= 0 && this.phase !== 'come';
      m.w += ((still ? 1 : 0) - m.w) * k;
      if (m.w < 0.01) m.w = 0;
      if (!f || m.a.camD > 70) {
        m.poser.drop();
        continue;
      }
      const s = m.a.look.scale;
      const p = m.poser;
      p.begin(f.avatar, m.a.heading, s);
      const w = m.w;
      if (m === shooter) {
        if (this.sky) _v.set(sky.state.x, sky.state.y, sky.state.z);
        else if (this.phase === 'round') _v.set(m.a.position.x + Math.sin(p.h) * 0.4, m.a.position.y + 1.2 * s, m.a.position.z + Math.cos(p.h) * 0.4);
        else _v.copy(this.lay.middle);
        p.look(_v, w);
        if (w > 0) {
          const low = this.phase === 'round' && !this.sky;
          _d.copy(_v).sub(p.eyes()).normalize();
          p.phone(_d, low ? 0.46 : 0.37, this.wide && !this.sky, w);
        }
        if (p.inHand(_p, _q)) props.phone(_p, _q);
      } else if (w > 0) {
        if (this.sky) {
          _v.set(sky.state.x, sky.state.y, sky.state.z);
          p.look(_v, w);
        } else if (this.phase === 'round') {
          // the picture on the phone
          if (shooter.poser.inHand(_v, _q)) p.look(_v, w);
        } else {
          _v.set(cam.x, cam.y + 1.55, cam.z);
          p.look(_v, w);
          if (m.arm && m.arm.there) p.shoulder(m.arm.a.position, m.arm.a.look.scale, w);
          if (m.stance === 'peaceR' || m.stance === 'peaceL') {
            if (p.peace(m.stance === 'peaceR', w, _p, _q)) props.peace(_p, _q, m.a.look.skin, s);
          } else if (m.stance === 'hip') p.hip(m.a.id % 2 === 0, w);
          else if (m.stance === 'wave') p.wave(m.a.id % 2 === 0, this.game.elapsed + m.a.id, w);
        }
      }
      p.end();
    }
  }

  /** They walk off and are from now on ordinary passers-by. */
  leave(): void {
    for (const m of this.members) m.poser.drop();
    this.crowd.release(this.members.map((m) => m.a).filter((a) => a.alive));
  }

  remove(svc: NpcService): void {
    for (const m of this.members) {
      m.poser.drop();
      if (m.a.alive) svc.remove(m.a);
    }
  }
}

export class Groups {
  readonly live = new Map<string, Group>();
  /** spots kept busy whatever the hour says (tests) */
  readonly forced = new Set<string>();
  wanted = new Set<string>();
  private rest = new Map<string, number>();
  private look = 0;
  private hours = -1;
  private day = 0;
  private jump = true;
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private ball = new THREE.Sphere(new THREE.Vector3(), 3.5);
  private nodes: number[] = [];

  constructor(
    private game: Game,
    private props: PhotoProps,
    private sky: Sky,
  ) {
    game.events.on('teleport', () => {
      this.jump = true;
      this.look = 0;
    });
  }

  private seen(x: number, y: number, z: number): boolean {
    this.ball.center.set(x, y + 1, z);
    return this.frustum.intersectsSphere(this.ball);
  }

  update(dt: number): void {
    const g = this.game;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.5;
      this.muster();
    }
    for (const [id, o] of this.live) {
      if (!o.alive) {
        // somebody was taken out of the world: the rest go their way
        o.leave();
        this.live.delete(id);
        continue;
      }
      o.update(dt, this.sky);
      if (o.done) {
        o.leave();
        this.live.delete(id);
        this.rest.set(id, g.elapsed + 14 + Math.random() * 22);
      }
    }
  }

  lateUpdate(dt: number): void {
    for (const o of this.live.values()) {
      o.pose(dt, this.props, this.sky);
      // (now, with the arms up: during update the hand still hangs where the clip has it)
      if (o.flash && o.members[o.shooter].poser.inHand(_p, _q)) this.props.flash(_p, o.lay.middle);
      o.flash = false;
    }
  }

  /** twice a second: which spots are in use, and which of them are near enough to be real */
  private muster(): void {
    const g = this.game;
    const svc = g.service<NpcService & { crowd: Crowd; lines: Lines }>('npc');
    if (!svc) return;
    const h = g.env.hours;
    const dh = Math.abs(h - this.hours);
    if (this.hours >= 0) {
      if (h < this.hours - 12) this.day++;
      if (Math.min(dh, 24 - dh) > 0.4) {
        // the clock was moved: a new crowd for the new hour
        this.jump = true;
        for (const o of this.live.values()) o.remove(svc);
        this.live.clear();
        this.rest.clear();
      }
    }
    this.hours = h;
    this.wanted = busySpots(h, g.env.rain, this.day);
    for (const id of this.forced) this.wanted.add(id);
    const p = g.player.body.position;
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(g.camera.projectionMatrix, g.camera.matrixWorldInverse));
    let made = false;
    for (const s of GROUP_SPOTS) {
      const d = Math.hypot(s.at[0] - p.x, s.at[1] - p.z);
      const o = this.live.get(s.id);
      if (o) {
        if (d > FAR) {
          o.remove(svc);
          this.live.delete(s.id);
        } else if (!this.wanted.has(s.id) && (g.env.rain > 0.25 || o.phase === 'come')) o.done = true;
        continue;
      }
      if (made || d > NEAR || !this.wanted.has(s.id) || (this.rest.get(s.id) ?? 0) > g.elapsed) continue;
      made = true;
      if (!this.create(s, svc)) this.rest.set(s.id, g.elapsed + 6);
    }
    if (!made) this.jump = false;
  }

  private create(s: GroupSpot, svc: NpcService & { crowd: Crowd; lines: Lines }): boolean {
    const g = this.game;
    const n = Math.random() < 0.55 ? 4 : 3;
    const lay = layout(g, s, n);
    if (!lay) return false;
    const p = g.player.body.position;
    for (const v of lay.slots) if (v.distanceToSquared(p) < 1) return false; // the player stands there
    const m = lay.middle;
    const far = Math.hypot(m.x - p.x, m.z - p.z) > 85;
    let from: THREE.Vector3 | null = null;
    if (!this.jump && !far && this.seen(m.x, m.y - 1.3, m.z)) {
      from = this.hidden(lay);
      if (!from) return false;
    }
    const mix = Math.random(); // boys, girls or both
    const people: Agent[] = [];
    const names = new Set<string>();
    for (let i = 0; i < n; i++) {
      const sex = mix < 0.36 ? 'm' : mix < 0.66 ? 'f' : i % 2 ? 'f' : 'm';
      const at = from ? _v.set(from.x + (i % 2) * 0.8, from.y, from.z + (i >> 1) * 0.8) : lay.slots[i];
      const a = svc.spawn({ x: at.x, z: at.z, y: from ? undefined : at.y, role: 'student', sex, lines: TALK[s.place], place: s.place, range: FAR, free: true }) as Agent;
      for (let k = 0; k < 8 && names.has(a.name); k++) a.name = svc.lines.name(Math.floor(Math.random() * 997), a.woman);
      names.add(a.name);
      people.push(a);
    }
    const o = new Group(g, svc.crowd, s, lay, people);
    o.onClick = (group, who) => this.click(group, who);
    if (from) for (const a of people) a.goTo(m.x, m.z, { speed: 1.35 + (a.id % 5) * 0.03 });
    else o.settle();
    this.live.set(s.id, o);
    return true;
  }

  /** A path node out of the player's sight from where they can come walking. */
  private hidden(lay: Layout): THREE.Vector3 | null {
    const g = this.game;
    const nav = g.nav as NavGraph | null;
    if (!nav) return null;
    this.nodes.length = 0;
    nav.nodesWithin(lay.middle.x, lay.middle.z, 18, 70, this.nodes);
    const p = g.player.body.position;
    for (let k = 0; k < 14 && this.nodes.length; k++) {
      const i = this.nodes[Math.floor(Math.random() * this.nodes.length)];
      if (this.seen(nav.nx[i], nav.ny[i], nav.nz[i]) || Math.hypot(nav.nx[i] - p.x, nav.nz[i] - p.z) < 14) continue;
      if (!nav.route(nav.nx[i], nav.nz[i], lay.middle.x, lay.middle.z)) return null;
      return new THREE.Vector3(nav.nx[i], nav.ny[i], nav.nz[i]);
    }
    return null;
  }

  private click(o: Group, m: Member): void {
    const g = this.game;
    const at = m.a.position;
    if (at.distanceToSquared(g.camera.position) > 45 * 45) return;
    // the shutter of a phone: two soft ticks of the game's own switch sound
    g.events.emitAny('sfx', { name: 'tick', x: at.x, y: at.y + 1.5, z: at.z, volume: 0.55, pitch: 1.5 });
    g.events.emitAny('sfx', { name: 'switch', x: at.x, y: at.y + 1.5, z: at.z, volume: 0.35, pitch: 1.8, delay: 0.06 });
    o.flash = g.env.night > 0.3;
  }

  /** Everybody goes; for tests. */
  clear(): void {
    const svc = this.game.service<NpcService>('npc');
    if (svc) for (const o of this.live.values()) o.remove(svc);
    this.live.clear();
    this.rest.clear();
    this.jump = true;
    this.look = 0;
  }
}
