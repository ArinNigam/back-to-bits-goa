// The airliner comes over: some of the people outdoors stop, look up and follow it, a few of them with their
// phones, until it has passed. Nobody under a roof does, and nobody who is busy.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Agent, Crowd } from '../npc/crowd';
import type { NpcService } from '../npc/types';
import { PLANE } from './photo_lines';
import type { Sky } from './photo_groups';
import { Poser, turn } from './photo_pose';
import type { PhotoProps } from './photo_props';
import { hash } from './photo_spots';

const NEAR = 85; // people this close to the player (further out nobody can see what they do)
const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();

interface Watcher {
  a: Agent;
  films: boolean;
  poser: Poser;
  w: number;
  on: boolean;
}

export class Watch implements Sky {
  readonly watchers = new Map<number, Watcher>();
  /** a running number: every pass picks other people */
  private pass = 0;
  private was = false;
  private tick = 0;
  private lastX = 0;
  private lastZ = 0;
  private dirX = 0;
  private dirZ = 0;
  private told = false;

  constructor(
    private game: Game,
    readonly state: { x: number; y: number; z: number; active: boolean },
    private props: PhotoProps,
  ) {}

  /** Is it worth looking up from (x, z)? From half a kilometre before it is overhead until it has gone by. */
  over(x: number, z: number): boolean {
    const s = this.state;
    if (!s.active || (!this.dirX && !this.dirZ)) return false;
    const dx = x - s.x;
    const dz = z - s.z;
    const ahead = dx * this.dirX + dz * this.dirZ; // + = still coming
    const off = Math.abs(dx * this.dirZ - dz * this.dirX);
    return off < 420 && ahead < 560 && ahead > -330;
  }

  /** Under the open sky: one ray upwards. Asked again each time (people walk in and out, ids are used again). */
  outdoors(a: Agent): boolean {
    const p = a.position;
    return this.game.physics.raycast(p.x, p.y + 1.85, p.z, 0, 1, 0, 60) === null;
  }

  update(dt: number): void {
    const s = this.state;
    if (s.active) {
      if (!this.was) {
        this.pass++;
        this.told = false;
        this.dirX = this.dirZ = 0;
      } else {
        const dx = s.x - this.lastX;
        const dz = s.z - this.lastZ;
        const l = Math.hypot(dx, dz);
        if (l > 0.01 && l < 40) {
          this.dirX = dx / l;
          this.dirZ = dz / l;
        }
      }
      this.lastX = s.x;
      this.lastZ = s.z;
    }
    this.was = s.active;
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.2;
    if (!s.active && !this.watchers.size) return;
    const g = this.game;
    const crowd = g.service<NpcService & { crowd: Crowd }>('npc')?.crowd;
    if (!crowd) return;
    for (const w of this.watchers.values()) w.on = false;
    const rain = g.env.rain > 0.25;
    if (s.active && !rain) {
      for (const a of crowd.agents) {
        // (2 = people other plugins look after: friends, wingies, the photo groups themselves)
        if (!a.alive || a.kind === 2 || a.d2 > NEAR * NEAR || a.talkT > 0 || a.queue || a.gait > 0 || a.slump > 0) continue;
        if (a.post && (a.post.pose === 'counter' || a.post.pose === 'sleep')) continue;
        if (a.cruise > 2.5 && a.seated === 0) continue; // late for class
        if (!this.over(a.position.x, a.position.z)) continue;
        // a group stops together, or not at all
        if (hash((a.leader ?? a).id + 11, this.pass) > 0.5) continue;
        // (some of those who came along with somebody have seen enough planes)
        if (a.leader && hash(a.id + 23, this.pass) > 0.7) continue;
        // somebody sitting turns only their head
        if (a.seated !== 0 && Math.abs(turn(a.heading, Math.atan2(s.x - a.position.x, s.z - a.position.z))) > 1.5) continue;
        if (!this.outdoors(a)) continue;
        let w = this.watchers.get(a.id);
        if (!w || w.a !== a) {
          this.watchers.set(a.id, (w = { a, films: hash(a.id + 47, this.pass) < 0.5, poser: new Poser(), w: 0, on: true }));
        }
        w.on = true;
        a.watch = 0.45;
        a.watchX = s.x;
        a.watchZ = s.z;
      }
      if (!this.told) this.remark();
    }
  }

  /** one of them says something, once a pass */
  private remark(): void {
    const g = this.game;
    let best: Watcher | null = null;
    for (const w of this.watchers.values()) if (w.on && w.w > 0.6 && w.a.d2 < 22 * 22 && (!best || w.a.d2 < best.a.d2)) best = w;
    if (!best || g.input.uiCapture) return;
    this.told = true;
    best.a.say(PLANE[this.pass % PLANE.length], 3200);
  }

  lateUpdate(dt: number): void {
    const k = 1 - Math.exp(-dt * 6);
    const s = this.state;
    for (const [id, o] of this.watchers) {
      const a = o.a;
      if (o.on && a.watch > 0 && a.alive) {
        a.watchX = s.x;
        a.watchZ = s.z;
      }
      o.w += ((o.on && a.alive && a.speed < 0.4 ? 1 : 0) - o.w) * k;
      if (!a.alive || (!o.on && o.w < 0.02)) {
        o.poser.drop();
        this.watchers.delete(id);
        continue;
      }
      const f = a.figure;
      if (!f || a.camD > 70) {
        o.poser.drop();
        continue;
      }
      const p = o.poser;
      p.begin(f.avatar, a.heading, a.look.scale);
      _v.set(s.x, s.y, s.z);
      p.look(_v, o.w);
      if (o.films) {
        _d.copy(_v).sub(p.eyes()).normalize();
        // the arms follow what the shoulders can do: not behind the back, not straight overhead
        const flat = Math.hypot(_d.x, _d.z) || 1e-3;
        const yaw = THREE.MathUtils.clamp(turn(p.h, Math.atan2(_d.x, _d.z)), -0.9, 0.9);
        const up = Math.min(Math.atan2(_d.y, flat), 1.2);
        _d.set(Math.sin(p.h + yaw) * Math.cos(up), Math.sin(up), Math.cos(p.h + yaw) * Math.cos(up));
        p.phone(_d, 0.4, false, o.w);
        if (p.inHand(_p, _q)) this.props.phone(_p, _q);
      }
      p.end();
    }
  }
}
