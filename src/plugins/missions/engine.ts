// The story missions' engine: one mission runs as an async script (intro scene -> play -> ending scene, or a
// failure scene), written with the helpers of `Ctx`. Everything a mission puts into the world goes through its Ctx
// and is taken out again when the mission ends, however it ends.
//
//   c.cam / c.say / c.wait / c.walk / c.card      scene helpers: they return at once while a scene is being skipped
//   c.objective / c.reach / c.use / c.choice ...  play helpers
//   throw c.fail(reason, text)                    ends the play part: failure scene, then "Mission failed" with Retry
//
// Time: mission time moves in update() only, so a paused game pauses the mission.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { esc, html } from '../ui/dom';
import type { NpcHandle, NpcService, NpcSpawnOptions } from '../npc/types';
import { Sitter } from '../shops/pose';
import { Beacons } from './beacons';
import type { Hud } from './hud';

export type V3 = { x: number; y: number; z: number };
export type Phase = 'idle' | 'intro' | 'play' | 'outro' | 'fail' | 'card';

/** the mission was stopped from outside (quit, retry, reload) */
export class Abort extends Error {}
export class Failed extends Error {
  constructor(
    public reason: string,
    public text: string,
  ) {
    super(reason);
  }
}

export interface MissionDef {
  id: string;
  n: number;
  title: string;
  /** "12 AUGUST" */
  date: string;
  /** one line for the list and for whoever skipped the scene */
  brief: string;
  /** where its start marker stands, in words */
  where: string;
  /** a place id for the guide arrow */
  place?: string;
  /** the clock when it starts */
  hours: number;
  respect: number;
  marker(g: Game): V3 | null;
  /** Opening scene. Must leave everything where play() expects it, also when skipped. */
  intro(c: Ctx): Promise<void>;
  play(c: Ctx): Promise<void>;
  outro(c: Ctx): Promise<void>;
  failScene?(c: Ctx, reason: string): Promise<void>;
  /** lines under "Mission passed" */
  passed: string;
}

interface Waiter {
  test: () => boolean;
  resolve: () => void;
  reject: (e: Error) => void;
  scene: boolean;
}
interface Shot {
  from: THREE.Vector3;
  to: THREE.Vector3 | null;
  look: () => THREE.Vector3;
  t: number;
  dur: number;
  fov: number;
}
type Look = V3 | NpcHandle | 'player' | (() => THREE.Vector3);

const v = (p: V3): THREE.Vector3 => new THREE.Vector3(p.x, p.y, p.z);

export class Ctx {
  readonly g: Game;
  dt = 0;
  /** seconds of play since the play part began */
  t = 0;
  /** the scene is being skipped: scene helpers return at once */
  skipping = false;
  dead = false;
  /** where the player should go now (for the HUD's distance and for tests) */
  goal: (V3 & { label: string }) | null = null;
  /** a goal the player has to work out himself: no distance on the board */
  goalHidden = false;
  /** free for the mission's own notes; tests read it */
  data: Record<string, unknown> = {};
  timeLeft = -1;
  private waiters: Waiter[] = [];
  private frames: { fn: (dt: number) => void; play: boolean }[] = [];
  private undo: (() => void)[] = [];
  private playUndo: (() => void)[] = [];
  private shot: Shot | null = null;
  private cineOn = false;
  private actors: NpcHandle[] = [];
  private timerFail: (() => Failed) | null = null;
  private uid = 0;
  private held = 0;

  constructor(
    g: Game,
    readonly def: MissionDef,
    readonly hud: Hud,
    readonly beacons: Beacons,
  ) {
    this.g = g;
  }

  private sitter: Sitter | null = null;

  private seatFrom: V3 | null = null;

  /** Sits the player on a seat for a scene (`at` = the top of the seat). Ends with unseat() or with the mission. */
  seat(at: V3, heading: number): void {
    if (this.dead) return;
    const p = this.g.player;
    this.unseat();
    // where he stood before sitting: open floor he walked to, so standing up never leaves him inside the bench
    const q = p.body.position;
    this.seatFrom = { x: q.x, y: q.y, z: q.z };
    p.body.teleport(at.x + Math.sin(heading) * 0.22, at.y - 0.42, at.z + Math.cos(heading) * 0.22);
    p.velocity.set(0, 0, 0);
    p.mode = 'foot';
    const s = (this.sitter ??= new Sitter(this.g));
    s.sit({ x: at.x, y: at.y, z: at.z, heading }, () => {});
    s.locked = true;
  }

  unseat(): void {
    if (!this.sitter?.seat) return;
    this.sitter.stand();
    const f = this.seatFrom;
    this.seatFrom = null;
    if (f) {
      this.g.player.body.teleport(f.x, f.y, f.z);
      this.g.player.velocity.set(0, 0, 0);
    }
    if (this.cineOn && this.g.player.mode === 'foot') this.g.player.mode = 'frozen';
  }

  // ------------------------------------------------------------------ plumbing

  update(dt: number): void {
    this.dt = dt;
    this.sitter?.update(dt);
    for (const f of this.frames.slice()) f.fn(dt);
    if (this.timeLeft >= 0 && !this.cineOn) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      this.hud.setTimer(this.timeLeft);
      if (this.timeLeft === 0 && this.timerFail) {
        const make = this.timerFail;
        this.timerFail = null;
        this.timeLeft = -1;
        this.throwAll(make());
        return;
      }
    }
    if (!this.cineOn) this.t += dt;
    for (let i = this.waiters.length - 1; i >= 0; i--) {
      const w = this.waiters[i];
      let ok = false;
      try {
        ok = w.test();
      } catch (err) {
        this.waiters.splice(i, 1);
        w.reject(err as Error);
        continue;
      }
      if (ok) {
        this.waiters.splice(i, 1);
        w.resolve();
      }
    }
    if (this.held > 0) this.g.input.uiCapture = true; // the pause screen gives the keys back when it closes
    if (this.goal && !this.goalHidden) this.hud.setDistance(Math.hypot(this.goal.x - this.me.x, this.goal.z - this.me.z));
  }

  /** Every waiting helper throws this (a failure seen by a frame hook, or the mission being stopped). */
  throwAll(e: Error): void {
    const list = this.waiters;
    this.waiters = [];
    for (const w of list) w.reject(e);
  }

  get me(): THREE.Vector3 {
    return this.g.player.body.position as unknown as THREE.Vector3;
  }

  /** Wait until `test` is true. A scene wait ends at once when the scene is skipped. */
  until(test: () => boolean, scene = false): Promise<void> {
    if (this.dead) return Promise.reject(new Abort());
    if (scene && this.skipping) return Promise.resolve();
    return new Promise((resolve, reject) => this.waiters.push({ test, resolve, reject, scene }));
  }

  /** Scene pause. */
  wait(sec: number): Promise<void> {
    let t = 0;
    return this.until(() => (t += this.dt) >= sec, true);
  }

  /** A pause that cannot be skipped (inside play). */
  delay(sec: number): Promise<void> {
    let t = 0;
    return this.until(() => (t += this.dt) >= sec);
  }

  skip(): void {
    if (!this.cineOn || this.skipping) return;
    this.skipping = true;
    this.voice?.hush();
    const list = this.waiters.filter((w) => w.scene);
    this.waiters = this.waiters.filter((w) => !w.scene);
    for (const w of list) w.resolve();
  }

  /** Run `fn` every frame until the returned function is called (or the play part / the mission ends). */
  every(fn: (dt: number) => void, play = true): () => void {
    const f = { fn, play };
    this.frames.push(f);
    return () => {
      const i = this.frames.indexOf(f);
      if (i >= 0) this.frames.splice(i, 1);
    };
  }

  /** Something to take back when the mission ends (`play`: already when its play part ends). */
  onEnd(fn: () => void, play = false): void {
    (play ? this.playUndo : this.undo).push(fn);
  }

  /** The play part is over: objectives, timers, play hooks and play interactions go. */
  endPlay(): void {
    this.frames = this.frames.filter((f) => !f.play);
    for (const fn of this.playUndo.splice(0).reverse()) {
      try {
        fn();
      } catch (err) {
        console.warn('[missions] undo', err);
      }
    }
    this.timeLeft = -1;
    this.timerFail = null;
    this.goal = null;
    this.hud.clear();
    this.g.events.emit('guide', { placeId: null });
  }

  dispose(): void {
    this.dead = true;
    window.removeEventListener('keydown', this.onEsc, true);
    this.voice?.hush();
    this.throwAll(new Abort());
    this.endPlay();
    this.frames = [];
    this.unseat();
    if (this.cineOn) this.cine(false);
    for (const fn of this.undo.splice(0).reverse()) {
      try {
        fn();
      } catch (err) {
        console.warn('[missions] undo', err);
      }
    }
    const n = this.g.service<NpcService>('npc');
    for (const a of this.actors) if (a.alive) n?.remove(a);
    this.actors = [];
  }

  fail(reason: string, text: string): Failed {
    return new Failed(reason, text);
  }

  /** Fail from inside a frame hook: whatever the mission is waiting for throws. */
  lose(reason: string, text: string): void {
    this.throwAll(new Failed(reason, text));
  }

  // ------------------------------------------------------------------ people

  /** Wait for far models. A mission that was stopped meanwhile does not go on. */
  async need(...ids: string[]): Promise<void> {
    await Promise.all(ids.map((id) => this.g.heroes.whenLoaded(id)));
    if (this.dead) throw new Abort();
  }

  npc(o: NpcSpawnOptions): NpcHandle {
    if (this.dead) throw new Abort();
    const n = this.g.service<NpcService>('npc');
    if (!n) throw new Error('no npc service');
    const h = n.spawn({ free: true, range: 90, label: null, ...o });
    this.actors.push(h);
    return h;
  }

  remove(h: NpcHandle | null | undefined): void {
    if (!h) return;
    const i = this.actors.indexOf(h);
    if (i >= 0) this.actors.splice(i, 1);
    if (h.alive) this.g.service<NpcService>('npc')?.remove(h);
  }

  /** Somebody walks to a point. In a skipped scene they are simply put there. */
  walk(h: NpcHandle, to: V3, speed = 1.5, tol = 0.35): Promise<void> {
    if (this.skipping) {
      h.teleport(to.x, to.z, to.y);
      return Promise.resolve();
    }
    let t = 0;
    const limit = Math.hypot(to.x - h.position.x, to.z - h.position.z) / Math.max(0.3, speed) + 4;
    const off = this.every(() => {
      if (h.alive) h.steer(to.x, to.z, speed);
    }, false);
    const done = (): void => {
      off();
      if (h.alive) h.steer(to.x, to.z, 0);
    };
    const p = this.until(() => {
      t += this.dt;
      if (this.skipping || t > limit) {
        h.teleport(to.x, to.z, to.y);
        return true;
      }
      return !h.alive || Math.hypot(to.x - h.position.x, to.z - h.position.z) < tol;
    }).then(done, (e) => {
      done();
      throw e;
    });
    // scenes start walks they do not wait for; a mission that ends meanwhile must not leave an unhandled rejection
    p.catch(() => undefined);
    return p;
  }

  /** Somebody keeps following the player (or another person) until the returned function is called. */
  follow(h: NpcHandle, of: () => V3 = () => this.me, gap = 1.3, side = 0.7): () => void {
    return this.every(() => {
      if (!h.alive) return;
      const p = of();
      const head = this.g.player.heading;
      const tx = p.x - Math.sin(head) * gap * 0.6 + Math.cos(head) * side;
      const tz = p.z - Math.cos(head) * gap * 0.6 - Math.sin(head) * side;
      const d = Math.hypot(tx - h.position.x, tz - h.position.z);
      if (d > 14 || Math.abs(p.y - h.position.y) > 2.2) h.teleport(tx, tz, p.y);
      else if (d > 0.5) h.steer(tx, tz, Math.min(6.2, 1.4 + d * 1.6));
      else {
        h.steer(tx, tz, 0);
        h.face(p.x, p.z);
      }
    }, false);
  }

  // ------------------------------------------------------------------ the player, the clock

  /** Put the player somewhere. */
  tp(p: V3, heading?: number): void {
    if (this.dead) throw new Abort();
    const g = this.g;
    g.bot.stop();
    g.bot.teleport(p.x, p.z, p.y, heading);
    g.player.velocity.set(0, 0, 0);
    if (heading !== undefined) g.follow.snapBehind(heading);
  }

  clock(h: number): void {
    this.g.env.setTime(h);
  }

  // ------------------------------------------------------------------ scenes

  /** Scene mode: black bars, no HUD, the player stands still, a Skip button. */
  cine(on: boolean): void {
    if (on === this.cineOn) return;
    this.cineOn = on;
    const g = this.g;
    const p = g.player;
    document.body.classList.toggle('bu-cine', on);
    document.body.classList.toggle('ms-cine', on);
    this.hud.cine(on, () => this.skip());
    if (on) {
      if (p.mode === 'cycle') g.service<{ dismount(): boolean }>('cycle')?.dismount();
      if (p.mode === 'foot') p.mode = 'frozen';
      g.bot.stop();
      p.velocity.set(0, 0, 0);
      p.speed = 0;
      g.follow.override = (cam, dt) => this.drive(cam, dt);
    } else {
      this.shot = null;
      g.follow.override = null;
      g.follow.snapBehind(p.heading);
      if (p.mode === 'frozen') p.mode = 'foot';
      this.skipping = false;
    }
  }

  private drive(cam: THREE.PerspectiveCamera, dt: number): void {
    // the follow camera may have hidden the body (pushed up against a wall) just before the scene took over
    const av = this.g.player.avatar;
    if (av && !av.root.visible) av.root.visible = true;
    // a frozen player keeps the animation of the moment he was stopped in: bring him to a stand
    if (av && this.g.player.mode === 'frozen') {
      av.setLocomotion(0, dt);
      av.air += (0 - av.air) * (1 - Math.exp(-dt * 12));
    }
    const s = this.shot;
    if (!s) return;
    s.t = Math.min(s.dur, s.t + dt);
    const k = s.dur > 0 ? s.t / s.dur : 1;
    const e = k * k * (3 - 2 * k);
    if (s.to) cam.position.lerpVectors(s.from, s.to, e);
    else cam.position.copy(s.from);
    const at = s.look();
    // a wall or a pillar between the subject and the camera: the camera comes in front of it
    const dx = cam.position.x - at.x;
    const dy = cam.position.y - at.y;
    const dz = cam.position.z - at.z;
    const d = Math.hypot(dx, dy, dz);
    const OFF = 0.4; // the subject may stand against a door or a wall itself
    if (d > 1.4) {
      const hit = this.g.physics.raycast(at.x + (dx / d) * OFF, at.y + (dy / d) * OFF, at.z + (dz / d) * OFF, dx / d, dy / d, dz / d, d - OFF + 0.25);
      if (hit) {
        const k = Math.max(0.8, OFF + hit.toi - 0.3) / d;
        cam.position.set(at.x + dx * k, at.y + dy * k, at.z + dz * k);
      }
    }
    cam.lookAt(at);
    if (cam.fov !== s.fov) {
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
    }
  }

  private lookOf(l: Look): () => THREE.Vector3 {
    const out = new THREE.Vector3();
    if (typeof l === 'function') return l;
    if (l === 'player') return () => out.copy(this.me).setY(this.me.y + 1.45);
    if ('alive' in l) return () => out.copy(l.position).setY(l.position.y + 1.45);
    const fixed = v(l);
    return () => fixed;
  }

  /** A camera shot: from a point, looking at a point or a person; optionally travelling to `to` in `dur` seconds. */
  cam(from: V3, look: Look, o: { to?: V3; dur?: number; fov?: number } = {}): void {
    const base = this.g.camera.fov;
    if (!this.baseFov) this.baseFov = base;
    this.shot = { from: v(from), to: o.to ? v(o.to) : null, look: this.lookOf(look), t: 0, dur: o.dur ?? 0, fov: o.fov ?? this.baseFov };
    if (!this.fovUndo) {
      this.fovUndo = true;
      this.onEnd(() => {
        this.g.camera.fov = this.baseFov;
        this.g.camera.updateProjectionMatrix();
      });
    }
  }
  private baseFov = 0;
  private fovUndo = false;

  /** A shot that circles a subject: `yaw` where the camera stands (0 = north of it... the +z side), `dist`, `h` above it. */
  orbit(subject: V3, o: { yaw: number; dist: number; h?: number; lookH?: number; turn?: number; dur?: number; fov?: number }): void {
    const h = o.h ?? 1.6;
    const at = new THREE.Vector3(subject.x, subject.y + (o.lookH ?? 1.3), subject.z);
    const pos = (yaw: number): V3 => ({ x: subject.x + Math.sin(yaw) * o.dist, y: subject.y + h, z: subject.z + Math.cos(yaw) * o.dist });
    this.cam(pos(o.yaw), at, { to: o.turn ? pos(o.yaw + o.turn) : undefined, dur: o.dur ?? 6, fov: o.fov });
  }

  /** A spoken line with its subtitle; waits for it. */
  say(who: string, text: string, extra = 0): Promise<void> {
    if (this.skipping || this.dead) return this.dead ? Promise.reject(new Abort()) : Promise.resolve();
    const secs = 1.5 + text.length * 0.058 + extra;
    const s = { who, text, ms: secs * 1000, story: true };
    this.g.events.emit('say', s);
    // with a clip the scene waits for the voice, not for the reading time
    let need = secs + 0.25;
    void this.voice?.story(s).then((len) => {
      if (len > 0) need = Math.max(len + 0.4, Math.min(need, len + 1.1));
    });
    let t = 0;
    return this.until(() => (t += this.dt) >= need, true);
  }

  /** A line during play: does not wait. With `at` it is a bubble over that person. */
  line(who: string, text: string, at?: NpcHandle | V3, ms?: number): void {
    if (at) {
      const p = 'alive' in at ? at.position : at;
      const s = { who, text, x: p.x, y: p.y + 1.85, z: p.z, ms, story: true };
      this.g.events.emit('say', s);
      void this.voice?.story(s);
    } else {
      const s = { who, text, ms, story: true };
      this.g.events.emit('say', s);
      void this.voice?.story(s);
    }
  }

  private get voice(): { story(s: { who: string; text: string }): Promise<number>; hush(): void } | undefined {
    return this.g.service('voice');
  }

  /** Black screen with a date or a title on it. */
  async card(small: string, big: string, secs = 2.6): Promise<void> {
    if (this.skipping) return;
    this.hud.titleCard(small, big, true);
    try {
      await this.wait(secs);
    } finally {
      this.hud.titleCard('', '', false);
    }
  }

  async fade(toBlack: boolean, secs = 0.5): Promise<void> {
    this.hud.fade(toBlack, this.skipping ? 0 : secs);
    await this.wait(secs);
  }

  sfx(name: string, volume = 0.6, at?: V3, pitch = 1): void {
    if (this.skipping) return;
    this.g.events.emitAny('sfx', at ? { name, volume, pitch, x: at.x, y: at.y, z: at.z } : { name, volume, pitch });
  }

  toast(text: string, ms = 3600): void {
    this.g.events.emit('toast', { text, kind: 'info', ms });
  }

  // ------------------------------------------------------------------ play

  objective(text: string, sub = ''): void {
    this.hud.setObjective(text, sub);
  }

  /** A countdown. When it runs out the mission fails with `text`. */
  timer(sec: number, reason: string, text: string): void {
    this.timeLeft = sec;
    this.timerFail = () => new Failed(reason, text);
    this.hud.setTimer(sec);
  }

  stopTimer(): void {
    this.timeLeft = -1;
    this.timerFail = null;
    this.hud.setTimer(-1);
  }

  meter(label: string, value: number, danger = false): void {
    this.hud.setMeter(label, value, danger);
  }

  /** A light column and a dot on the map at a point; returns the function that removes them. */
  mark(p: V3, label: string, o: { tall?: number; color?: number; map?: boolean } = {}): () => void {
    const id = `ms:t:${this.uid++}`;
    const off = this.beacons.add(p, o.color ?? 0xff5fae, o.tall ?? 14);
    if (o.map !== false) this.g.events.emitAny('marker', { id, position: { x: p.x, z: p.z }, label, color: '#d62f86', kind: 'target' });
    let gone = false;
    const remove = (): void => {
      if (gone) return;
      gone = true;
      off();
      this.g.events.emitAny('marker', { id, remove: true });
    };
    this.onEnd(remove, true);
    return remove;
  }

  /** Walk into a circle. */
  async reach(p: V3, label: string, o: { r?: number; dy?: number; tall?: number; guide?: string } = {}): Promise<void> {
    const r = o.r ?? 2.2;
    const off = this.mark(p, label, { tall: o.tall });
    this.goal = { ...p, label };
    if (o.guide) this.g.events.emit('guide', { placeId: o.guide });
    try {
      await this.until(() => Math.hypot(p.x - this.me.x, p.z - this.me.z) <= r && Math.abs(this.me.y - p.y) <= (o.dy ?? 2.6));
    } finally {
      off();
      if (this.goal?.label === label) this.goal = null;
      if (o.guide) this.g.events.emit('guide', { placeId: null });
    }
    this.g.events.emitAny('sfx', { name: 'coin', volume: 0.45 });
  }

  /** An "E" point that stays until removed. `label` may return null to hide it. */
  point(p: V3, label: string | (() => string | null), onUse: () => void, o: { r?: number; dy?: number; priority?: number } = {}): () => void {
    const id = `ms:${this.uid++}`;
    const off = this.g.interact.add({ id, position: p, radius: o.r ?? 1.5, maxDy: o.dy ?? 1.8, priority: o.priority ?? 3, label, onUse });
    this.onEnd(off, true);
    return off;
  }

  /** Go to a point and press E there. */
  async use(p: V3, label: string, o: { r?: number; dy?: number; mark?: boolean; tall?: number; goal?: string } = {}): Promise<void> {
    let used = false;
    const off = this.point(p, label, () => (used = true), o);
    const unmark = o.mark === false ? null : this.mark(p, o.goal ?? label, { tall: o.tall ?? 3 });
    this.goal = { ...p, label: o.goal ?? label };
    try {
      await this.until(() => used);
    } finally {
      off();
      unmark?.();
      this.goal = null;
    }
  }

  /** A question with buttons. Resolves with the index chosen. */
  choice(o: { who?: string; title: string; text?: string; options: string[] }): Promise<number> {
    if (this.dead) return Promise.reject(new Abort());
    const g = this.g;
    let picked = -1;
    this.hold(true);
    const close = this.hud.choice(o, (i) => (picked = i));
    this.data.choice = { options: o.options, pick: (i: number) => (picked = i) };
    const done = (): void => {
      close();
      this.hold(false);
      delete this.data.choice;
      g.events.emitAny('sfx', { name: 'tick', volume: 0.5 });
    };
    return this.until(() => picked >= 0).then(
      () => {
        done();
        return picked;
      },
      (e) => {
        done();
        throw e;
      },
    );
  }

  /** The player's keys and sticks are taken away while a card or a mini-game is up. */
  hold(on: boolean): void {
    const g = this.g;
    if (on && this.held === 0) {
      this.relock = g.input.pointerLocked;
      window.addEventListener('keydown', this.onEsc, true);
    }
    this.held += on ? 1 : -1;
    if (this.held > 0) {
      g.input.uiCapture = true;
      g.input.exitLock();
      g.player.setWish(0, 0);
    } else {
      this.held = 0;
      g.input.uiCapture = false;
      window.removeEventListener('keydown', this.onEsc, true);
      if (this.relock && !this.dead) g.input.requestLock();
      this.relock = false;
    }
  }

  private relock = false;
  /** Esc pauses the game also while a card or a mini-game has the keys (the shell does not see Esc then). */
  private onEsc = (e: KeyboardEvent): void => {
    if (e.code !== 'Escape' || e.repeat || this.g.paused || document.getElementById('ui')?.dataset.modal) return;
    e.stopPropagation();
    e.preventDefault();
    this.g.service<{ open(id: string): void }>('ui')?.open('pause');
  };

  /** A mini-game drawn over the world (missions/games/*). */
  async minigame<R>(play: (host: HTMLElement) => { done: Promise<R>; stop(): void }): Promise<R> {
    if (this.dead) throw new Abort();
    const host = this.hud.host(true);
    this.hold(true);
    const h = play(host);
    this.data.minigame = h;
    let result: R | undefined;
    let over = false;
    void h.done.then((r) => {
      result = r;
      over = true;
    });
    try {
      await this.until(() => over);
    } finally {
      if (!over) h.stop();
      this.hud.host(false);
      this.hold(false);
      delete this.data.minigame;
    }
    return result as R;
  }

  /** `text` in a small card at the top, for a few seconds (a hint, a remark). */
  note(kicker: string, title: string, text: string): void {
    const box = document.querySelector('#ui > .toasts');
    if (!box) return;
    const card = html(`<div class="toast bu-postcard ms-note"><span class="bu-post-t"><small>${esc(kicker)}</small><b>${esc(title)}</b><em>${esc(text)}</em></span></div>`);
    box.querySelectorAll('.ms-note').forEach((x) => x.remove());
    box.appendChild(card);
    setTimeout(() => card.classList.add('out'), 5200);
    setTimeout(() => card.remove(), 5700);
  }
}
