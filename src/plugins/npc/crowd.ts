// The crowd: students walking between places that make sense for the hour, small groups, chat
// circles, people sitting on lawns and benches, queues at food counters, and the people who stay
// at their posts (shopkeepers, mess staff, the guard, the librarian).
//
// Cost control:
//   - people exist only in a ring around the player (a fixed pool of slots, recycled),
//   - the nearest `quality.npcCount` in view are skinned figures (one draw call each, animated
//     at a rate that drops with distance); the rest are six instanced blocks each (one draw call
//     for all of them),
//   - only the few nearest get a physics capsule (G_NPC); the others move on the nav mask,
//   - no allocation in update(): routes are asked for a few times a second at most.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { gendered, hostelSex, sexOfLine, type Sex } from '../../core/gender';
import { CharacterBody } from '../../physics/character';
import { G_DYNAMIC, G_NPC, G_PLAYER, G_WORLD, groups } from '../../physics/physics';
import { distanceToRing, mulberry32, pointInPolygon, type XZ } from '../../world/campus';
import type { Marker } from '../../world/hero';
import type { NavGraph, Pt } from '../nav/graph';
import { BLOCKED } from '../nav/mask';
import { Blobs, Blocks, putFarPerson, AXIS_Y } from './blocks';
import { type Figure, FigurePool, SIT_BENCH, SIT_GROUND, SIT_NONE } from './figure';
import type { Lines } from './lines';
import { makeLook, type Look } from './looks';
import { busy, pull, Schedule, type Dest, type Want } from './schedule';
import type { NpcHandle, NpcSpawnOptions } from './types';

const S_WALK = 0; // along a route
const S_FOLLOW = 1; // beside a group leader
const S_GOTO = 2; // straight to a spot, then stand / sit / queue
const S_STAND = 3;
const S_SIT = 4;
const S_QUEUE = 5;
const S_STEER = 6; // driven from outside (friends)

const K_CROWD = 0;
const K_POST = 1;
const K_EXT = 2;
const K_SEAT = 3;

const NPC_GROUPS = groups(G_NPC, G_WORLD | G_PLAYER | G_DYNAMIC | G_NPC);

/** one stair riser or a kerb: a rise of more than this between two looks at the ground is looked at twice */
const RISER = 0.22;
/** rise per metre walked on the steepest stairs, with a little to spare */
const STAIR_SLOPE = 0.7;
/** the edge of a porch or a plinth is still taken in one go; a table or a counter is not */
const PLINTH = 0.6;
/** a box or a drum up to this half width is furniture (a stool, a small table, a bucket, a bin, a bench) */
const FURNITURE_HALF = 0.95;

/**
 * The height of a seat's surface. Most models put the seat marker on the surface; the library puts it on the floor
 * under the chair and gives the height as `h`.
 */
function seatTop(m: { position: { y: number }; extras: Record<string, unknown> }): number {
  const h = Number(m.extras.h);
  return m.position.y + (Number.isFinite(h) && h > 0 && h < 1.2 ? h : 0);
}

function isFurniture(c: RAPIER.Collider): boolean {
  const t = c.shapeType();
  if (t === RAPIER.ShapeType.Cuboid) {
    const h = c.halfExtents();
    return !!h && Math.max(h.x, h.z) <= FURNITURE_HALF;
  }
  return (t === RAPIER.ShapeType.Cylinder || t === RAPIER.ShapeType.Ball) && c.radius() <= FURNITURE_HALF;
}
const TICK = 0.2;
const FIG_R = 58; // skinned figures inside this distance from the camera
const FAR_R = 230; // block people inside this
const SPAWN_MIN = 60;
const SPAWN_MAX = 135;
const DESPAWN = 172;
const HIP = 1.04; // standing hip height of the rig, metres
const TWO_PI = Math.PI * 2;

const _v = new THREE.Vector3();
const _moved = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _sphere = new THREE.Sphere();
const _frustum = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const _pt: Pt = { x: 0, z: 0 };

function angDiff(a: number, b: number): number {
  let d = (b - a) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  else if (d < -Math.PI) d += TWO_PI;
  return d;
}

function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

interface PostDef {
  key: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  role: string;
  pose: string;
  line: string | null;
  place: string | null;
  when: string | null;
  fallback: boolean;
  range: number;
  /** seat surface height when the pose is a sitting one */
  seatY: number;
  /** fixed by the hostel the post is in, the marker, or the words of its line; null = by the odds of the role */
  sex: Sex | null;
  agent: Agent | null;
}

interface SeatDef {
  key: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  want: Want;
  place: string | null;
  /** set for a seat inside a hostel: only residents sit there */
  sex: Sex | null;
  agent: Agent | null;
}

interface Queue {
  place: string;
  /** where the counter is: people in the queue face it */
  cx: number;
  cz: number;
  y: number;
  sx: number[];
  sz: number[];
  members: Agent[];
  serve: number;
}

export class Agent implements NpcHandle {
  readonly position = new THREE.Vector3();
  heading = 0;
  headingT = 0;
  name = '';
  alive = false;
  speed = 0;
  arrived = true;
  stuck = false;

  kind = K_CROWD;
  state = S_STAND;
  after = S_STAND;
  role = 'student';
  place: string | null = null;
  look!: Look;
  /** decides the name and the verb forms of what she says */
  woman = false;
  cruise = 1.4;
  path: Pt[] | null = null;
  pi = 0;
  lane = 0.5;
  vx = 0;
  vz = 0;
  timer = 0;
  fidget = 0;
  leader: Agent | null = null;
  followers = 0;
  gside = 0;
  gback = 0;
  dest: Dest | null = null;
  tries = 0;
  figure: Figure | null = null;
  body: CharacterBody | null = null;
  bodySpeed = 0;
  hero = false;
  noMask = false;
  d2 = 0;
  camD = 0;
  inView = false;
  phase = 0;
  seated = SIT_NONE;
  sitK = 0;
  seatY = 0;
  slump = 0;
  /** animation speed for people who move on the spot (treadmill, dance) */
  gait = 0;
  talkT = 0;
  chatter = false;
  blockedT = 0;
  stuckT = 0;
  lastX = 0;
  lastZ = 0;
  yT = 0;
  /** yT came from the colliders (near the player), not from the terrain */
  yReal = false;
  gx = 0;
  gz = 0;
  fx = 0;
  fz = 0;
  hasFace = false;
  lines: string[] | null = null;
  lineI = 0;
  label: string | null = 'Talk';
  onTalk: ((npc: NpcHandle) => void) | null = null;
  umb = false;
  /** nothing but sky overhead, so the umbrella may open (looked up while it rains) */
  open = false;
  /** the tick of the next look up, and how many looks in a row found open sky */
  skyAt = 0;
  skyN = 0;
  dying = false;
  post: PostDef | null = null;
  seat: SeatDef | null = null;
  queue: Queue | null = null;
  phone = 0;
  range = 120;
  steerT = 0;
  steerSpeed = 0;
  wantSit = SIT_NONE;
  /** seconds left of standing still and following something in the sky (life/photo_watch.ts keeps it topped up) */
  watch = 0;
  watchX = 0;
  watchZ = 0;

  constructor(
    private crowd: Crowd,
    readonly id: number,
  ) {}

  goTo(x: number, z: number, opts?: { run?: boolean; speed?: number }): boolean {
    return this.crowd.sendTo(this, x, z, opts?.speed ?? (opts?.run ? 4.6 : 1.5));
  }

  steer(x: number, z: number, speed: number): void {
    if (this.seated !== SIT_NONE) return;
    this.state = S_STEER;
    this.path = null;
    this.gx = x;
    this.gz = z;
    this.steerSpeed = speed;
    this.steerT = 0.25;
    this.arrived = false;
  }

  stop(): void {
    this.path = null;
    this.state = this.seated !== SIT_NONE ? S_SIT : S_STAND;
    this.timer = 1e9;
    this.arrived = true;
    this.vx = this.vz = 0;
  }

  teleport(x: number, z: number, y?: number): void {
    this.crowd.place(this, x, z, y);
  }

  face(x: number, z: number): void {
    this.headingT = Math.atan2(x - this.position.x, z - this.position.z);
  }

  say(text: string, ms?: number): void {
    this.crowd.say(this, text, ms);
  }

  sit(on: boolean, style: 'bench' | 'ground' = 'ground', seatY?: number): void {
    if (on) {
      this.seated = style === 'bench' ? SIT_BENCH : SIT_GROUND;
      this.seatY = seatY ?? this.position.y + (style === 'bench' ? 0.44 : 0);
      this.state = S_SIT;
      this.timer = 1e9;
      this.path = null;
      this.vx = this.vz = 0;
    } else if (this.seated !== SIT_NONE) {
      this.seated = SIT_NONE;
      this.state = S_STAND;
      this.timer = 1e9;
    }
  }

  setPhone(v: number): void {
    this.phone = v;
  }

  setLabel(label: string | null): void {
    this.label = label;
  }
}

function byCamera(a: Agent, b: Agent): number {
  return a.camD - b.camD;
}

export interface CrowdStats {
  /** CPU per rendered frame, ms (smoothed): update + fixed steps */
  ms: number;
  peakMs: number;
  agents: number;
  crowd: number;
  posts: number;
  seats: number;
  figures: number;
  far: number;
  bodies: number;
  casters: number;
  target: number;
  routes: number;
}

export class Crowd {
  readonly agents: Agent[] = [];
  readonly stats: CrowdStats = { ms: 0, peakMs: 0, agents: 0, crowd: 0, posts: 0, seats: 0, figures: 0, far: 0, bodies: 0, casters: 0, target: 0, routes: 0 };
  readonly schedule: Schedule;
  exam = false;
  /** set false to stop the ambient crowd (tests) */
  ambient = true;

  private rand = mulberry32(90210);
  private sorted: Agent[] = [];
  private near: Agent[] = [];
  private bodied: Agent[] = [];
  private freeBodies: CharacterBody[] = [];
  /** where in `near` the hand-out of capsules goes on next frame */
  private capScan = 0;
  private posts: PostDef[] = [];
  private seats: SeatDef[] = [];
  private queues: Queue[] = [];
  private doorCache = new Map<string, Pt>();
  private far: Blocks;
  private blobs: Blobs;
  private tickT = 0;
  private slowT = 0;
  private spawnT = 0;
  private overT = 6;
  private warm = 0.8;
  private lastHours = -1;
  private routeBudget = 0;
  private fixedCost = 0;
  private figMax: number;
  private simMax: number;
  private seatMax: number;
  private postMax = 44;
  private bodyMax: number;
  private casterMax: number;
  private crowdCount = 0;
  private seatCount = 0;
  private postCount = 0;
  private talkTarget: Agent | null = null;
  private talkPos = new THREE.Vector3(0, -999, 0);
  private postsDirty = true;
  private px = 0;
  private py = 0;
  private pz = 0;
  private pvx = 0;
  private pvz = 0;
  private scratch: number[] = [];

  constructor(
    private game: Game,
    private nav: NavGraph,
    private pool: FigurePool,
    private heroPool: FigurePool,
    private lines: Lines,
    parent: THREE.Object3D,
  ) {
    const q = game.quality;
    this.figMax = q.npcCount;
    this.simMax = Math.round(q.npcCount * 1.5);
    this.seatMax = Math.max(4, Math.round(q.npcCount * 0.3));
    this.bodyMax = q.npcCount <= 14 ? 3 : q.npcCount <= 26 ? 4 : q.npcCount <= 40 ? 6 : 8;
    this.casterMax = !q.shadows ? 0 : q.npcCount <= 14 ? 2 : q.npcCount <= 26 ? 4 : q.npcCount <= 40 ? 8 : 10;
    const slots = this.simMax + this.seatMax + this.postMax + 8;
    for (let i = 0; i < slots; i++) this.agents.push(new Agent(this, i));
    for (let i = 0; i < this.bodyMax; i++) this.freeBodies.push(this.makeBody());
    this.far = new Blocks(parent, slots * 7, false, 'npc_far');
    this.blobs = new Blobs(parent, slots);
    this.schedule = new Schedule(game);
    const now = new Date();
    // end-semester exams fall in the first half of December and of May
    this.exam = game.url.has('exam') ? game.url.get('exam') !== '0' : (now.getMonth() === 11 || now.getMonth() === 4) && now.getDate() <= 16;

    game.interact.add({
      id: 'npc:talk',
      position: this.talkPos,
      radius: 2.3,
      maxDy: 1.6,
      label: () => this.talkTarget?.label ?? null,
      enabled: () => this.talkTarget !== null,
      onUse: () => {
        if (this.talkTarget) this.talk(this.talkTarget);
      },
    });
    game.events.on('heroLoaded', () => {
      this.postsDirty = true;
      this.doorCache.clear();
    });
    game.events.on('teleport', () => {
      this.warm = 0.8;
    });
  }

  private makeBody(): CharacterBody {
    const b = new CharacterBody(this.game.physics, { radius: 0.27, height: 1.7, collisionGroups: NPC_GROUPS, stepHeight: 0.4 });
    b.teleport(0, -500 - this.freeBodies.length * 3, 0);
    return b;
  }

  get count(): number {
    return this.crowdCount + this.seatCount + this.postCount + this.extCount();
  }

  private extCount(): number {
    let n = 0;
    for (const a of this.agents) if (a.alive && a.kind === K_EXT) n++;
    return n;
  }

  // ---------------------------------------------------------------------------- agents

  /**
   * `sex` fixes whether it is a man or a woman. Left out, anybody who appears inside a hostel is one of
   * its residents (hostels are not co-ed), and everybody else follows the odds of the role.
   */
  private alloc(kind: number, x: number, z: number, role: string, y?: number, sex?: Sex | null): Agent | null {
    let a: Agent | null = null;
    for (const c of this.agents) {
      if (!c.alive) {
        a = c;
        break;
      }
    }
    if (!a) return null;
    a.alive = true;
    a.kind = kind;
    a.role = role;
    a.look = makeLook(this.rand, role, sex ?? this.sexAt(x, z) ?? undefined);
    a.woman = !!a.look.woman;
    a.name = role === 'student' || role === 'wingie' || role === 'friend' ? this.lines.name(Math.floor(this.rand() * 997), a.woman) : this.roleName(role, a.woman);
    a.state = S_STAND;
    a.after = S_STAND;
    a.place = null;
    a.cruise = 1.2 + this.rand() * 0.42;
    a.path = null;
    a.pi = 0;
    a.lane = 0.35 + this.rand() * 0.55;
    a.vx = a.vz = 0;
    a.timer = 0;
    a.fidget = 1 + this.rand() * 4;
    a.leader = null;
    a.followers = 0;
    a.gside = a.gback = 0;
    a.dest = null;
    a.tries = 0;
    a.figure = null;
    a.body = null;
    a.bodySpeed = 0;
    a.hero = false;
    a.noMask = false;
    a.speed = 0;
    a.arrived = true;
    a.stuck = false;
    a.phase = this.rand() * 6;
    a.seated = SIT_NONE;
    a.wantSit = SIT_NONE;
    a.sitK = 0;
    a.seatY = 0;
    a.slump = 0;
    a.gait = 0;
    a.talkT = 0;
    a.chatter = false;
    a.blockedT = 0;
    a.stuckT = 0;
    a.hasFace = false;
    a.lines = null;
    a.lineI = 0;
    a.label = 'Talk';
    a.onTalk = null;
    a.umb = role === 'student' ? this.rand() < 0.6 : role !== 'guard';
    a.open = false;
    a.skyAt = 0;
    a.skyN = 0;
    a.dying = false;
    a.post = null;
    a.seat = null;
    a.queue = null;
    a.phone = 0;
    a.watch = 0;
    a.range = 120;
    a.steerT = 0;
    a.heading = a.headingT = this.rand() * TWO_PI;
    const gy = y ?? this.groundAt(x, z, this.game.campus.heightAt(x, z) + 1.5);
    a.position.set(x, gy, z);
    a.yT = gy;
    a.yReal = false;
    a.lastX = x;
    a.lastZ = z;
    const p = this.game.player.body.position;
    a.d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
    a.camD = Math.sqrt(a.d2);
    a.inView = false;
    if (kind === K_CROWD) this.crowdCount++;
    else if (kind === K_SEAT) this.seatCount++;
    else if (kind === K_POST) this.postCount++;
    return a;
  }

  private roleName(role: string, woman = false): string {
    switch (role) {
      case 'guard':
        return woman ? 'Guard didi' : 'Guard bhaiya';
      case 'mess':
        return woman ? 'Mess didi' : 'Mess bhaiya';
      case 'shopkeeper':
        return woman ? 'Didi' : 'Bhaiya';
      case 'librarian':
        return woman ? 'Librarian ma\'am' : 'Librarian sir';
      case 'prof':
        return 'Professor';
      default:
        return 'Staff';
    }
  }

  // ---------------------------------------------------------------------------- whose hostel

  private hostels: { sex: Sex; x: number; z: number; r: number; ring: XZ[] | null }[] | null = null;
  private placementPlace: Map<string, string> | null = null;

  /**
   * 'm' or 'f' when (x, z) is inside a hostel (its footprint and a step around it), null anywhere else.
   * The footprint is the outline in campus.json; a hostel without one counts as a small circle.
   */
  sexAt(x: number, z: number): Sex | null {
    if (!this.hostels) {
      this.hostels = [];
      for (const p of this.game.places.list) {
        const sex = hostelSex(p.id);
        if (!sex) continue;
        const b = p.osm ? this.game.campus.buildingsById.get(p.osm) : undefined;
        let r = p.radius;
        if (b) for (const q of b.outer) r = Math.max(r, Math.hypot(q[0] - p.x, q[1] - p.z));
        this.hostels.push({ sex, x: p.x, z: p.z, r: r + 2, ring: b ? b.outer : null });
      }
    }
    for (const h of this.hostels) {
      const d = Math.hypot(x - h.x, z - h.z);
      if (d > h.r) continue;
      if (!h.ring) {
        if (d < 14) return h.sex;
        continue;
      }
      if (pointInPolygon(x, z, h.ring) || distanceToRing(x, z, h.ring) < 1.2) return h.sex;
    }
    return null;
  }

  /** The hostel a marker of a hand-built model belongs to (the `place` of its placement), as a sex. */
  private sexOfMarker(m: Marker): Sex | null {
    if (!this.placementPlace) {
      this.placementPlace = new Map();
      for (const s of this.game.heroes.specs) {
        if (s.vars?.place) this.placementPlace.set(s.id, s.vars.place);
        for (const c of s.copies ?? []) {
          const place = c.vars?.place ?? s.vars?.place;
          if (place) this.placementPlace.set(c.id, place);
        }
      }
    }
    return hostelSex(this.placementPlace.get(m.placement)) ?? this.sexAt(m.position.x, m.position.z);
  }

  /** Lines about a hostel belong to the people who live there. */
  private ctxFor(a: Agent): string | null {
    const place = this.ctxPlace(a);
    const sex = hostelSex(place);
    return sex && sex !== (a.woman ? 'f' : 'm') ? null : place;
  }

  kill(a: Agent): void {
    if (!a.alive) return;
    a.alive = false;
    if (a.figure) {
      (a.hero ? this.heroPool : this.pool).give(a.figure);
      a.figure = null;
    }
    this.dropBody(a);
    if (a.queue) this.leaveQueue(a);
    if (a.post) a.post.agent = null;
    if (a.seat) a.seat.agent = null;
    if (a.leader) {
      a.leader.followers--;
      a.leader = null;
    }
    if (a.followers > 0) {
      for (const f of this.agents) if (f.alive && f.leader === a) f.leader = null;
      a.followers = 0;
    }
    if (this.talkTarget === a) this.talkTarget = null;
    if (a.kind === K_CROWD) this.crowdCount--;
    else if (a.kind === K_SEAT) this.seatCount--;
    else if (a.kind === K_POST) this.postCount--;
  }

  private dropBody(a: Agent): void {
    if (!a.body) return;
    a.body.teleport(0, -500 - this.freeBodies.length * 3, 0);
    this.freeBodies.push(a.body);
    a.body = null;
  }

  /** True when a capsule (radius 0.27) with its feet at x, y, z would start inside a stool, a table, a post... */
  private inFurniture(x: number, y: number, z: number): boolean {
    // plain short rays from chest height down to 0.3 m above the feet: a filtered ray costs far more
    const ph = this.game.physics;
    for (let i = 0; i < 5; i++) {
      const ox = i === 1 ? 0.25 : i === 2 ? -0.25 : 0;
      const oz = i === 3 ? 0.25 : i === 4 ? -0.25 : 0;
      const hit = ph.raycast(x + ox, y + 1.3, z + oz, 0, -1, 0, 1.0);
      if (hit && isFurniture(hit.collider)) return true;
    }
    return false;
  }

  /**
   * Feet height at (x, z): the first solid thing under a point a little above `from`, except that people do not
   * climb what they brush past. A stool, a small table or a bucket is not ground (the floor it stands on is), and
   * nobody rises through a counter or a pillar they have strayed into.
   * `last` is the height the person had at the previous look (leave it out when they are being put down somewhere),
   * `moved` how far they have walked since.
   */
  private groundAt(x: number, z: number, from: number, last?: number, moved = 0): number {
    const ph = this.game.physics;
    const hit = ph.raycast(x, from, z, 0, -1, 0, 6);
    if (!hit) return this.game.campus.heightAt(x, z);
    const top = from - hit.toi;
    const inside = hit.toi <= 1e-4; // the look started inside something solid
    if (last !== undefined && !inside && top - last <= RISER) return top; // level ground, a step, a kerb, a drop
    const small = isFurniture(hit.collider);
    if (!small && !inside && (last === undefined || top - last <= PLINTH + moved * STAIR_SLOPE)) return top; // stairs at a run, a porch edge
    const first = hit.collider.handle;
    const floor = ph.groundBelowIf(x, from, z, 6, (c) => c.handle !== first && !isFurniture(c));
    if (last === undefined) {
      if (floor === null) return top;
      // put down on furniture: stand on the floor beside it instead (but a step or a platform is ground)
      return inside || (top - floor >= 0.25 && top - floor <= 1.4) ? floor : top;
    }
    // walking: carry on along the floor if it goes on at this level, otherwise simply stay level
    return floor !== null && Math.abs(floor - last) <= RISER + moved * STAIR_SLOPE ? floor : last;
  }

  place(a: Agent, x: number, z: number, y?: number): void {
    const gy = y ?? this.groundAt(x, z, this.game.campus.heightAt(x, z) + 1.5);
    a.position.set(x, gy, z);
    a.yT = gy;
    a.yReal = false;
    a.lastX = x;
    a.lastZ = z;
    a.stuckT = 0;
    a.stuck = false;
    a.body?.teleport(x, gy + 0.03, z);
  }

  say(a: Agent, text: string, ms?: number): void {
    text = gendered(text, a.woman);
    const p = a.position;
    const head = a.seated === SIT_GROUND ? 1.05 : a.seated === SIT_BENCH ? 1.35 : 1.9 * a.look.scale;
    this.game.events.emit('say', { who: a.name, text, x: p.x, y: (a.seated === SIT_BENCH ? a.seatY - 0.44 : p.y) + head, z: p.z, ms });
    a.chatter = true;
    a.fidget = 2.5;
  }

  // ---------------------------------------------------------------------------- service

  spawn(o: NpcSpawnOptions): NpcHandle {
    const role = o.role ?? 'student';
    const sex = o.sex ?? (o.look?.woman === undefined ? undefined : o.look.woman ? 'f' : 'm');
    let a = this.alloc(K_EXT, o.x, o.z, role, o.y, sex);
    if (!a) {
      // make room: the farthest member of the ambient crowd goes
      let worst: Agent | null = null;
      for (const c of this.agents) if (c.alive && c.kind === K_CROWD && (!worst || c.d2 > worst.d2)) worst = c;
      // a small pool (phones) can be all staff and seated people: then the farthest of those goes
      if (!worst) for (const c of this.agents) if (c.alive && c.kind !== K_EXT && (!worst || c.d2 > worst.d2)) worst = c;
      if (!worst) for (const c of this.agents) if (c.alive && !c.hero && (!worst || c.d2 > worst.d2)) worst = c;
      if (worst) this.kill(worst);
      a = this.alloc(K_EXT, o.x, o.z, role, o.y, sex)!;
    }
    if (o.look) Object.assign(a.look, o.look);
    a.look.woman = a.woman;
    if (o.name) a.name = o.name;
    if (o.heading !== undefined) a.heading = a.headingT = o.heading;
    a.lines = o.lines ?? null;
    a.place = o.place ?? null;
    a.label = o.label === undefined ? 'Talk' : o.label;
    a.onTalk = o.onTalk ?? null;
    a.hero = !!o.hero;
    a.range = o.range ?? 120;
    a.timer = 1e9;
    a.noMask = !!o.free;
    if (o.pose === 'sit') a.seated = SIT_GROUND;
    if (a.hero) {
      a.body = new CharacterBody(this.game.physics, { radius: 0.27, height: 1.7, collisionGroups: NPC_GROUPS, stepHeight: 0.42 });
      a.body.teleport(a.position.x, a.position.y + 0.03, a.position.z);
      a.noMask = true;
    }
    return a;
  }

  remove(h: NpcHandle): void {
    const a = h as Agent;
    if (!a.alive) return;
    if (a.hero && a.body) {
      a.body.dispose();
      a.body = null;
    }
    this.kill(a);
  }

  /**
   * People another plugin spawned become ordinary passers-by: a group with the first of them leading, off to
   * wherever people go at this hour. The caller must not touch them afterwards.
   */
  release(list: NpcHandle[]): void {
    let lead: Agent | null = null;
    for (const h of list) {
      const a = h as Agent;
      if (!a.alive || a.kind !== K_EXT || a.hero) continue;
      a.kind = K_CROWD;
      this.crowdCount++;
      a.lines = null;
      a.onTalk = null;
      a.noMask = false;
      a.phone = 0;
      a.path = null;
      a.state = S_STAND;
      a.arrived = true;
      if (!lead) {
        lead = a;
        a.timer = 0.1;
      } else {
        a.leader = lead;
        lead.followers++;
        a.gside = lead.followers % 2 ? -0.85 : 0.85;
        a.gback = lead.followers > 2 ? 1.2 : lead.followers === 2 ? 0.45 : 0.1;
      }
    }
  }

  /** Route an agent to a point. */
  sendTo(a: Agent, x: number, z: number, speed: number): boolean {
    const path = this.nav.route(a.position.x, a.position.z, x, z);
    this.stats.routes++;
    if (!path || !path.length) return false;
    a.seated = SIT_NONE;
    a.path = path;
    a.pi = path.length > 1 ? 1 : 0;
    a.state = S_WALK;
    a.cruise = speed;
    a.arrived = false;
    a.stuckT = 0;
    a.stuck = false;
    return true;
  }

  // ---------------------------------------------------------------------------- talk

  private ctxPlace(a: Agent): string | null {
    if (a.place) return a.place;
    const cur = this.game.places.current;
    return cur ? cur.id : null;
  }

  /** Whose list of lines somebody speaks from; null = the students' ones. */
  private speaksAs(a: Agent): string | null {
    if (a.role === 'student') return null;
    return a.role === 'staff' && a.place === 'library' ? 'librarian' : a.role;
  }

  /**
   * People whose job has no list of its own: parents, the trainer, the barber, the auto driver, the bank. They
   * repeat the line of their marker instead of borrowing a professor's, a cook's or a student's.
   */
  private ownLinesOnly(a: Agent): boolean {
    const p = a.post;
    if (!p || !p.line) return false;
    if (/^(parent|trainer|barber|auto_driver|delivery)$/.test(p.role)) return true;
    if (a.role !== 'shopkeeper' && a.role !== 'mess') return false;
    const kind = p.place ? this.game.places.get(p.place)?.category : null;
    return kind !== 'food' && kind !== 'mess';
  }

  talk(a: Agent): void {
    const p = this.game.player.body.position;
    a.headingT = Math.atan2(p.x - a.position.x, p.z - a.position.z);
    a.talkT = 3.4;
    if (a.onTalk) {
      a.onTalk(a);
      return;
    }
    let text: string;
    if (a.lines && a.lines.length && (a.lineI < a.lines.length || a.kind === K_EXT || this.ownLinesOnly(a))) text = a.lines[a.lineI++ % a.lines.length];
    else {
      a.lineI++;
      text = this.lines.talk({ place: this.ctxFor(a), role: this.speaksAs(a), hour: this.game.env.hours, rain: this.game.env.rain, exam: this.exam });
    }
    this.say(a, text, 3400);
  }

  line(kind: 'talk' | 'overheard', place?: string | null, role?: string | null): string {
    const c = { place: place ?? this.game.places.current?.id ?? null, role: role ?? null, hour: this.game.env.hours, rain: this.game.env.rain, exam: this.exam };
    return kind === 'talk' ? this.lines.talk(c) : this.lines.overheard(c);
  }

  private overhear(): void {
    // somebody close who is in company says something
    let pick: Agent | null = null;
    let n = 0;
    for (const a of this.near) {
      if (a.kind === K_EXT || a.d2 > 13 * 13 || a.d2 < 2.5 * 2.5 || a.talkT > 0) continue;
      const company = a.leader !== null || a.followers > 0 || a.queue !== null;
      if (!company && a.kind !== K_SEAT) continue;
      if (a.role !== 'student' && a.role !== 'wingie') continue; // the chatter is students' chatter
      n++;
      if (this.rand() * n < 1) pick = a;
    }
    if (!pick) return;
    this.say(pick, this.lines.overheard({ place: this.ctxFor(pick), hour: this.game.env.hours, rain: this.game.env.rain, exam: this.exam }), 3000);
  }

  // ---------------------------------------------------------------------------- places

  private doorOf(d: Dest): Pt {
    const p = d.place;
    let c = this.doorCache.get(p.id);
    if (c) return c;
    const e = this.nav.entranceOf(p.id);
    let x = e ? e.x : p.door ? p.door.x : p.x;
    let z = e ? e.z : p.door ? p.door.z : p.z;
    if (!e && this.nav.ground(x, z) === BLOCKED) {
      const n = this.nav.nearest(x, z);
      if (n) {
        x = n.x;
        z = n.z;
      }
    }
    c = { x, z };
    this.doorCache.set(p.id, c);
    return c;
  }

  /** Where exactly somebody heading for a place walks to. */
  private destPoint(d: Dest, out: Pt): Pt {
    const p = d.place;
    if ((d.want === 'lawn' || d.want === 'sports') && !p.osm) {
      const r = Math.min(40, Math.max(6, p.radius * 0.6));
      for (let i = 0; i < 8; i++) {
        const a = this.rand() * TWO_PI;
        const k = Math.sqrt(this.rand()) * r;
        const x = p.x + Math.cos(a) * k;
        const z = p.z + Math.sin(a) * k;
        if (this.nav.ground(x, z) !== BLOCKED) {
          out.x = x;
          out.z = z;
          return out;
        }
      }
    }
    const c = this.doorOf(d);
    out.x = c.x;
    out.z = c.z;
    return out;
  }

  private inFrustum(x: number, y: number, z: number, r: number): boolean {
    _sphere.center.set(x, y + 0.9, z);
    _sphere.radius = r;
    return _frustum.intersectsSphere(_sphere);
  }

  /** Is there a stool, a small table or a bucket where somebody standing at (x, z) would be? */
  private furnitureAt(x: number, z: number): boolean {
    const ph = this.game.physics;
    for (let i = 0; i < 5; i++) {
      const px = x + (i === 1 ? 0.3 : i === 2 ? -0.3 : 0);
      const pz = z + (i === 3 ? 0.3 : i === 4 ? -0.3 : 0);
      const from = this.game.campus.heightAt(px, pz) + 2;
      const hit = ph.raycast(px, from, pz, 0, -1, 0, 6);
      if (!hit || !isFurniture(hit.collider)) continue;
      const first = hit.collider.handle;
      const floor = ph.groundBelowIf(px, from, pz, 6, (c) => c.handle !== first && !isFurniture(c));
      if (floor !== null && from - hit.toi - floor >= 0.25) return true;
    }
    return false;
  }

  /** A spot off the path near (x, z) where people can stand about. */
  private standSpot(x: number, z: number, rmin: number, rmax: number, out: Pt): boolean {
    for (let i = 0; i < 10; i++) {
      const a = this.rand() * TWO_PI;
      const k = rmin + this.rand() * (rmax - rmin);
      const sx = x + Math.cos(a) * k;
      const sz = z + Math.sin(a) * k;
      if (this.nav.ground(sx, sz) === BLOCKED) continue;
      if (!this.nav.clear(x, z, sx, sz)) continue;
      if (this.furnitureAt(sx, sz)) continue;
      let open = true;
      for (let q = 0; q < 6 && open; q++) {
        const b = (q / 6) * TWO_PI;
        if (this.nav.ground(sx + Math.cos(b) * 1.1, sz + Math.sin(b) * 1.1) === BLOCKED) open = false;
      }
      if (!open) continue;
      const n = this.nav.nearest(sx, sz);
      if (n && Math.hypot(n.x - sx, n.z - sz) < 1.5 && i < 7) continue;
      if (Math.hypot(sx - this.px, sz - this.pz) < 2.2) continue;
      out.x = sx;
      out.z = sz;
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------- spawning

  private target(): number {
    const h = this.game.env.hours;
    const rain = this.game.env.rain;
    const pl = pull(h, rain);
    // busier where the things that pull people right now are close
    let local = 0;
    for (const d of this.schedule.dests) {
      const dist = Math.hypot(d.place.x - this.px, d.place.z - this.pz);
      if (dist < 240) local += pl[d.want] * (1 - dist / 240) * (d.want === 'hostel' ? 0.35 : 1);
    }
    const density = THREE.MathUtils.clamp(0.4 + local * 0.11, 0.4, 1);
    return Math.round(this.simMax * busy(h) * density * (1 - rain * 0.35));
  }

  private spawnUnit(warm: boolean): boolean {
    const h = this.game.env.hours;
    const rain = this.game.env.rain;
    const pl = pull(h, rain);
    const hangShare = THREE.MathUtils.clamp(0.16 + (pl.lawn + pl.food * 0.5) * 0.1, 0.16, 0.42);
    return this.rand() < hangShare ? this.spawnHangout(warm, pl) : this.spawnTraveller(warm);
  }

  private spawnTraveller(warm: boolean): boolean {
    if (this.routeBudget <= 0) return false;
    const h = this.game.env.hours;
    const rain = this.game.env.rain;
    let ox = 0;
    let oz = 0;
    let from: string | null = null;
    let found = false;
    if (this.rand() < 0.4) {
      // somebody coming out of a building near by
      let n = 0;
      let pick: Dest | null = null;
      for (const d of this.schedule.dests) {
        if (d.want === 'lawn' || d.want === 'sports' || d.want === 'food') continue;
        const dist = Math.hypot(d.place.x - this.px, d.place.z - this.pz);
        if (dist < (warm ? 18 : 30) || dist > SPAWN_MAX) continue;
        n++;
        if (this.rand() * n < 1) pick = d;
      }
      if (pick) {
        const c = this.doorOf(pick);
        const dist = Math.hypot(c.x - this.px, c.z - this.pz);
        if (dist > (warm ? 12 : 28) && dist < SPAWN_MAX + 20) {
          ox = c.x;
          oz = c.z;
          from = pick.place.id;
          found = true;
        }
      }
    }
    if (!found) {
      const n = this.nav.randomNodeNear(this.px, this.pz, warm ? 14 : SPAWN_MIN, SPAWN_MAX, this.rand);
      if (n < 0) return false;
      ox = this.nav.nx[n];
      oz = this.nav.nz[n];
      if (!warm && Math.hypot(ox - this.px, oz - this.pz) < 88 && this.inFrustum(ox, this.game.campus.heightAt(ox, oz), oz, 2)) return false;
    }
    // of two possible trips, take the one that passes closer to the player.
    // Somebody who comes out of a hostel lives there, and goes to no hostel of the other sex.
    const fromSex = hostelSex(from) ?? this.sexAt(ox, oz);
    const allow = fromSex ? (d: Dest): boolean => (hostelSex(d.place.id) ?? fromSex) === fromSex : undefined;
    let best: Dest | null = null;
    let bx = 0;
    let bz = 0;
    let bd = Infinity;
    for (let i = 0; i < 2; i++) {
      const d = this.schedule.pick(h, rain, ox, oz, this.rand, from ?? undefined, allow);
      if (!d) continue;
      const t = this.destPoint(d, _pt);
      const dx = t.x - ox;
      const dz = t.z - oz;
      const l2 = dx * dx + dz * dz || 1;
      const u = THREE.MathUtils.clamp(((this.px - ox) * dx + (this.pz - oz) * dz) / l2, 0, 1);
      const pass = Math.hypot(ox + dx * u - this.px, oz + dz * u - this.pz);
      if (pass < bd) {
        bd = pass;
        best = d;
        bx = t.x;
        bz = t.z;
      }
    }
    if (!best) return false;
    this.routeBudget--;
    this.stats.routes++;
    const path = this.nav.route(ox, oz, bx, bz);
    if (!path || path.length < 2) return false;
    // a group on its way to a hostel is a group of its residents
    const sex = fromSex ?? hostelSex(best.place.id);
    const lead = this.alloc(K_CROWD, path[0].x, path[0].z, 'student', undefined, sex);
    if (!lead) return false;
    lead.dest = best;
    lead.path = path;
    lead.pi = 1;
    lead.state = S_WALK;
    lead.heading = lead.headingT = Math.atan2(path[1].x - path[0].x, path[1].z - path[0].z);
    const pl = pull(h, rain);
    if (best.want === 'class' && pl.class > 2 && this.rand() < 0.18) lead.cruise = 3.3; // late for class
    else if (rain > 0.4 && !lead.umb) lead.cruise = 3.1; // caught in the rain
    const r = this.rand();
    const mates = lead.cruise > 2.5 ? 0 : r < 0.56 ? 0 : r < 0.88 ? 1 : 2;
    for (let i = 0; i < mates && this.crowdCount < this.simMax; i++) {
      const side = i === 0 ? -0.85 : 0.85;
      const back = i === 0 ? 0.1 : 0.45;
      const fwx = Math.sin(lead.heading);
      const fwz = Math.cos(lead.heading);
      let fx = lead.position.x + fwz * side - fwx * back;
      let fz = lead.position.z - fwx * side - fwz * back;
      if (this.nav.ground(fx, fz) === BLOCKED) {
        fx = lead.position.x - fwx * (0.9 + i * 0.8);
        fz = lead.position.z - fwz * (0.9 + i * 0.8);
        if (this.nav.ground(fx, fz) === BLOCKED) continue;
      }
      const f = this.alloc(K_CROWD, fx, fz, 'student', undefined, sex);
      if (!f) break;
      f.leader = lead;
      lead.followers++;
      f.gside = side;
      f.gback = back;
      f.state = S_FOLLOW;
      f.heading = f.headingT = lead.heading;
      f.dest = best;
    }
    return true;
  }

  private spawnHangout(warm: boolean, pl: Record<Want, number>): boolean {
    // a place near by where people would be standing or sitting about right now
    let total = 0;
    let pick: Dest | null = null;
    for (const d of this.schedule.dests) {
      const dist = Math.hypot(d.place.x - this.px, d.place.z - this.pz);
      if (dist > 150) continue;
      let w = pl[d.want];
      if (d.want === 'hostel') w *= 0.25;
      else if (d.want === 'class' || d.want === 'library') w *= 0.35;
      else if (d.want === 'lawn') w *= 1.6;
      if (w <= 0) continue;
      total += w;
      if (this.rand() * total < w) pick = d;
    }
    if (!pick) return false;
    const lawn = pick.want === 'lawn' || (pick.want === 'sports' && !pick.place.osm);
    let ok = false;
    if (lawn) {
      const t = this.destPoint(pick, _pt);
      const n = this.nav.nearest(t.x, t.z);
      ok = this.nav.ground(t.x, t.z) !== BLOCKED && (!n || Math.hypot(n.x - t.x, n.z - t.z) > 1.6) && Math.hypot(t.x - this.px, t.z - this.pz) > 3;
    } else {
      const c = this.doorOf(pick);
      ok = this.standSpot(c.x, c.z, 3, 9, _pt);
    }
    if (!ok) return false;
    const cx = _pt.x;
    const cz = _pt.z;
    const dist = Math.hypot(cx - this.px, cz - this.pz);
    if (dist > SPAWN_MAX + 10) return false;
    const gy = this.game.campus.heightAt(cx, cz);
    if (!warm && dist < 90 && this.inFrustum(cx, gy, cz, 2.5)) return false;
    const n = 2 + Math.floor(this.rand() * (lawn ? 3.4 : 2.6));
    const sitting = lawn && this.game.env.wetness < 0.3 && this.rand() < 0.72;
    const r = 0.5 + n * 0.14 + (sitting ? 0.25 : 0);
    const a0 = this.rand() * TWO_PI;
    let lead: Agent | null = null;
    for (let i = 0; i < n && this.crowdCount < this.simMax; i++) {
      const ang = a0 + (i / n) * TWO_PI + (this.rand() - 0.5) * 0.3;
      const x = cx + Math.sin(ang) * r;
      const z = cz + Math.cos(ang) * r;
      if (this.nav.ground(x, z) === BLOCKED) continue;
      const a = this.alloc(K_CROWD, x, z, 'student', undefined, hostelSex(pick.place.id));
      if (!a) break;
      a.dest = pick;
      a.place = pick.place.id;
      a.heading = a.headingT = ang + Math.PI;
      a.state = sitting ? S_SIT : S_STAND;
      a.seated = sitting ? SIT_GROUND : SIT_NONE;
      a.sitK = sitting ? 1 : 0;
      a.seatY = a.position.y;
      if (!lead) {
        lead = a;
        a.timer = 40 + this.rand() * (sitting ? 200 : 110);
      } else {
        a.leader = lead;
        lead.followers++;
        a.gside = Math.sin(ang - a0) * 0.9;
        a.gback = 0.6 + Math.abs(Math.cos(ang - a0)) * 0.5;
      }
    }
    return lead !== null;
  }

  // ---------------------------------------------------------------------------- behaviour

  /** A group (or one person) gathers round a point and stays a while. */
  private hang(lead: Agent, cx: number, cz: number, secs: number, sit: number): void {
    const n = lead.followers + 1;
    const r = n === 1 ? 0 : 0.5 + n * 0.14 + (sit ? 0.25 : 0);
    const a0 = this.rand() * TWO_PI;
    let i = 0;
    for (const a of this.agents) {
      if (!a.alive || (a !== lead && a.leader !== lead)) continue;
      if (a.queue) continue;
      const ang = a0 + (i++ / n) * TWO_PI;
      let x = cx + Math.sin(ang) * r;
      let z = cz + Math.cos(ang) * r;
      if (this.nav.ground(x, z) === BLOCKED) {
        x = cx;
        z = cz;
      }
      // not on a stool or in a table: a little further round the circle, then further out
      for (let k = 1; k <= 8 && this.furnitureAt(x, z); k++) {
        const r2 = Math.max(r, 0.6) + (k > 4 ? 0.55 : 0);
        const tx = cx + Math.sin(ang + k * 0.8) * r2;
        const tz = cz + Math.cos(ang + k * 0.8) * r2;
        if (this.nav.ground(tx, tz) !== BLOCKED) {
          x = tx;
          z = tz;
        }
      }
      a.gx = x;
      a.gz = z;
      a.fx = cx;
      a.fz = cz;
      a.hasFace = n > 1;
      a.state = S_GOTO;
      a.after = sit ? S_SIT : S_STAND;
      a.wantSit = sit;
      a.path = null;
      a.noMask = false;
    }
    lead.timer = secs;
  }

  private newTrip(a: Agent): void {
    if (this.routeBudget <= 0) {
      a.timer = 0.2 + this.rand() * 0.5;
      a.state = a.seated !== SIT_NONE ? S_SIT : S_STAND;
      return;
    }
    const h = this.game.env.hours;
    const rain = this.game.env.rain;
    // a hostel is a destination only for a group made up of its residents
    let sex: Sex | null = a.woman ? 'f' : 'm';
    if (a.followers > 0) for (const f of this.agents) if (f.alive && f.leader === a && f.woman !== a.woman) sex = null;
    const d = this.schedule.pick(h, rain, a.position.x, a.position.z, this.rand, a.dest?.place.id, (c) => {
      const s = hostelSex(c.place.id);
      return !s || s === sex;
    });
    let path: Pt[] | null = null;
    if (d) {
      const t = this.destPoint(d, _pt);
      this.routeBudget--;
      this.stats.routes++;
      path = this.nav.route(a.position.x, a.position.z, t.x, t.z);
    }
    if (!d || !path || path.length < 2) {
      a.tries++;
      a.timer = 6 + this.rand() * 6;
      a.state = a.seated !== SIT_NONE ? S_SIT : S_STAND;
      if (a.tries > 2) a.dying = true;
      return;
    }
    a.tries = 0;
    a.dest = d;
    a.place = null;
    a.path = path;
    a.pi = 1;
    a.state = S_WALK;
    a.seated = SIT_NONE;
    a.hasFace = false;
    a.noMask = false;
    a.stuckT = 0;
    if (rain > 0.4 && !a.umb) a.cruise = 3.1;
    else if (a.cruise > 2.5) a.cruise = 1.3 + this.rand() * 0.3;
    if (a.followers > 0) {
      for (const f of this.agents) {
        if (f.alive && f.leader === a && !f.queue) {
          f.state = S_FOLLOW;
          f.seated = SIT_NONE;
          f.hasFace = false;
          f.noMask = false;
          f.dest = d;
          f.place = null;
        }
      }
    }
  }

  private arrive(a: Agent): void {
    a.path = null;
    if (a.kind === K_EXT) {
      a.arrived = true;
      a.state = S_STAND;
      a.timer = 1e9;
      return;
    }
    const d = a.dest;
    if (!d) {
      this.newTrip(a);
      return;
    }
    a.place = d.place.id;
    const x = a.position.x;
    const z = a.position.z;
    switch (d.want) {
      case 'food': {
        const q = this.queueFor(d.place.id, x, z);
        if (q && q.members.length < q.sx.length) {
          this.joinQueue(a, q);
          for (const f of this.agents) if (f.alive && f.leader === a && q.members.length < q.sx.length) this.joinQueue(f, q);
          a.timer = 1e9;
          return;
        }
        if (this.standSpot(x, z, 2, 6, _pt)) this.hang(a, _pt.x, _pt.z, 30 + this.rand() * 70, SIT_NONE);
        else this.hang(a, x, z, 12 + this.rand() * 20, SIT_NONE);
        return;
      }
      case 'lawn':
        this.hang(a, x, z, 60 + this.rand() * 180, this.game.env.wetness < 0.3 && this.rand() < 0.75 ? SIT_GROUND : SIT_NONE);
        return;
      case 'sports':
        this.hang(a, x, z, 25 + this.rand() * 60, SIT_NONE);
        return;
      default:
        // goes in: out of sight they simply leave the world; in plain view they dawdle at the door first
        if (a.d2 > 20 * 20 || !a.inView) this.killGroup(a);
        else if (this.standSpot(x, z, 1.5, 4, _pt)) this.hang(a, _pt.x, _pt.z, 6 + this.rand() * 10, SIT_NONE);
        else this.hang(a, x, z, 4 + this.rand() * 5, SIT_NONE);
    }
  }

  private killGroup(a: Agent): void {
    if (a.followers > 0) for (const f of this.agents) if (f.alive && f.leader === a) this.kill(f);
    this.kill(a);
  }

  // ---------------------------------------------------------------------------- queues

  private buildQueues(): void {
    this.queues.length = 0;
    const orders = this.game.heroes.markers('order');
    const npcs = this.game.heroes.markers('npc');
    for (const m of orders) {
      // the counter is where the nearest shopkeeper of the same building stands
      let c: Marker | null = null;
      let cd = 6 * 6;
      for (const n of npcs) {
        if (n.hero !== m.hero || n.extras.pose !== 'counter') continue;
        const d = n.position.distanceToSquared(m.position);
        if (d < cd) {
          cd = d;
          c = n;
        }
      }
      let dx = c ? m.position.x - c.position.x : -Math.sin(m.heading);
      let dz = c ? m.position.z - c.position.z : -Math.cos(m.heading);
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      // the place it belongs to: the nearest food joint
      let place: string | null = null;
      let pd = 40;
      for (const p of this.game.places.list) {
        if (p.category !== 'food') continue;
        const d = Math.hypot(p.x - m.position.x, p.z - m.position.z);
        const named = p.id === String(m.extras.joint ?? m.name);
        if (named || d < pd) {
          pd = named ? -1 : d;
          place = p.id;
        }
      }
      if (!place) continue;
      const y = m.position.y;
      const q: Queue = { place, cx: m.position.x - dx * 1.2, cz: m.position.z - dz * 1.2, y, sx: [], sz: [], members: [], serve: 8 };
      // the line forms beside the spot where the player orders, going away from the counter
      for (const side of [1, -1]) {
        q.sx.length = q.sz.length = 0;
        let lx = m.position.x;
        let lz = m.position.z;
        for (let i = 0; i < 5; i++) {
          const x = m.position.x + dz * side * 0.95 + dx * (0.15 + i * 0.85);
          const z = m.position.z - dx * side * 0.95 + dz * (0.15 + i * 0.85);
          const g = this.game.physics.groundBelow(x, y + 0.9, z, 2);
          if (g === null || Math.abs(g - y) > 0.45) break;
          if (!this.nav.physicsClear(lx, y, lz, x, g, z)) break;
          q.sx.push(x);
          q.sz.push(z);
          lx = x;
          lz = z;
        }
        if (q.sx.length >= 3) break;
      }
      if (q.sx.length >= 2) this.queues.push(q);
    }
  }

  private queueFor(place: string, x: number, z: number): Queue | null {
    for (const q of this.queues) if (q.place === place && Math.hypot(q.sx[0] - x, q.sz[0] - z) < 28) return q;
    return null;
  }

  private joinQueue(a: Agent, q: Queue): void {
    a.queue = q;
    q.members.push(a);
    this.toSlot(a, q, q.members.length - 1);
  }

  private toSlot(a: Agent, q: Queue, i: number): void {
    a.gx = q.sx[i];
    a.gz = q.sz[i];
    a.fx = i === 0 ? q.cx : q.sx[i - 1];
    a.fz = i === 0 ? q.cz : q.sz[i - 1];
    a.hasFace = true;
    a.state = S_GOTO;
    a.after = S_QUEUE;
    a.wantSit = SIT_NONE;
    a.noMask = true;
    a.path = null;
  }

  private leaveQueue(a: Agent): void {
    const q = a.queue;
    if (!q) return;
    a.queue = null;
    const i = q.members.indexOf(a);
    if (i >= 0) q.members.splice(i, 1);
    for (let k = Math.max(0, i); k < q.members.length; k++) this.toSlot(q.members[k], q, k);
  }

  private serveQueues(dt: number): void {
    for (const q of this.queues) {
      const first = q.members[0];
      if (!first) continue;
      if (first.state !== S_QUEUE) continue;
      q.serve -= dt;
      if (q.serve > 0) continue;
      q.serve = 6 + this.rand() * 9;
      this.leaveQueue(first);
      first.noMask = false;
      // food in hand: stand about with the others, or head off
      const lead = first.leader ?? first;
      if (first.leader && first.leader.queue === null && first.leader.state !== S_WALK) {
        first.state = S_GOTO;
        first.after = S_STAND;
        first.gx = lead.position.x + (this.rand() - 0.5) * 1.6;
        first.gz = lead.position.z + (this.rand() - 0.5) * 1.6;
        if (this.nav.ground(first.gx, first.gz) === BLOCKED) {
          first.gx = lead.position.x;
          first.gz = lead.position.z;
        }
        first.fx = lead.position.x;
        first.fz = lead.position.z;
        first.hasFace = true;
      } else if (this.standSpot(first.position.x, first.position.z, 2.5, 7, _pt)) {
        first.state = S_GOTO;
        first.after = S_STAND;
        first.gx = _pt.x;
        first.gz = _pt.z;
        first.hasFace = false;
        first.noMask = true;
        if (!first.leader) first.timer = 30 + this.rand() * 60;
      } else {
        first.state = S_STAND;
        if (!first.leader) first.timer = 4;
      }
    }
  }

  // ---------------------------------------------------------------------------- posts and seats

  private postRole(role: string): string {
    switch (role) {
      case 'cook':
      case 'shopkeeper':
      case 'waiter':
      case 'barber':
        return 'shopkeeper';
      case 'server':
      case 'worker':
        return 'mess';
      case 'guard':
        return 'guard';
      case 'librarian':
        return 'librarian';
      case 'professor':
      case 'parent':
        return 'prof';
      case 'staff':
      case 'trainer':
        return 'staff';
      default:
        return 'student';
    }
  }

  private rebuildPosts(): void {
    for (const p of this.posts) if (p.agent) this.kill(p.agent);
    for (const s of this.seats) if (s.agent) this.kill(s.agent);
    this.posts.length = 0;
    this.seats.length = 0;
    const g = this.game;
    const seatMarkers = g.heroes.markers('seat');
    const npcMarkers = g.heroes.markers('npc');
    const nearestPlace = (x: number, z: number, max: number): string | null => {
      let best: string | null = null;
      let bd = max;
      for (const p of g.places.list) {
        const d = Math.hypot(p.x - x, p.z - z) - p.radius * 0.5;
        if (d < bd) {
          bd = d;
          best = p.id;
        }
      }
      return best;
    };
    for (const m of npcMarkers) {
      const role = String(m.extras.role ?? 'student');
      const pose = String(m.extras.pose ?? 'stand');
      let seatY = m.position.y;
      if (pose === 'sit' || pose === 'sleep') {
        let found = false;
        for (const s of seatMarkers) {
          if (s.hero !== m.hero) continue;
          if (Math.abs(s.position.x - m.position.x) < 0.75 && Math.abs(s.position.z - m.position.z) < 0.75 && Math.abs(s.position.y - m.position.y) < 0.9) {
            seatY = seatTop(s);
            found = true;
            break;
          }
        }
        if (!found) {
          const gb = g.physics.groundBelow(m.position.x, m.position.y + 0.2, m.position.z, 1.5);
          seatY = gb !== null && m.position.y - gb > 0.22 ? m.position.y : m.position.y + 0.44;
        }
      }
      const joint = m.extras.joint ? String(m.extras.joint) : null;
      const line = m.extras.line ? String(m.extras.line) : null;
      // the hostel decides first (nobody of the other sex is inside one), then the marker, then the words
      const said = m.extras.sex === 'f' || m.extras.sex === 'm' ? (m.extras.sex as Sex) : role === 'barber' ? 'm' : sexOfLine(line);
      this.posts.push({
        key: `${m.placement}:${m.name}`,
        x: m.position.x,
        y: m.position.y,
        z: m.position.z,
        heading: m.heading,
        role,
        pose,
        line,
        place: joint && g.places.get(joint) ? joint : nearestPlace(m.position.x, m.position.z, 30),
        when: m.extras.when ? String(m.extras.when) : null,
        fallback: false,
        range: 62,
        seatY,
        sex: this.sexOfMarker(m) ?? said,
        agent: null,
      });
    }
    // until the hand-built models arrive: a guard at the main gate and somebody at every food joint
    const has = (x: number, z: number, r: number, roles: RegExp): boolean => this.posts.some((p) => !p.fallback && roles.test(p.role) && Math.hypot(p.x - x, p.z - z) < r);
    for (const p of g.places.list) {
      const gate = p.id === 'main_gate';
      if (!gate && p.category !== 'food') continue;
      if (has(p.x, p.z, gate ? 45 : 26, gate ? /guard/ : /cook|shopkeeper/)) continue;
      const door = p.door ?? p;
      const n = this.nav.nearest(door.x, door.z);
      if (!n) continue;
      // beside the path, on the side of the building, looking at the path
      let x = n.x;
      let z = n.z;
      let dx = door.x - n.x;
      let dz = door.z - n.z;
      let l = Math.hypot(dx, dz);
      if (l < 0.5) {
        dx = 1;
        dz = 0;
        l = 1;
      }
      dx /= l;
      dz /= l;
      for (const off of gate ? [3.2, 2.4, 1.6] : [1.9, 1.3, 0.8]) {
        const tx = n.x + dx * off;
        const tz = n.z + dz * off;
        if (this.nav.ground(tx, tz) !== BLOCKED && this.nav.clear(n.x, n.z, tx, tz)) {
          x = tx;
          z = tz;
          break;
        }
      }
      this.posts.push({ key: `fallback:${p.id}`, x, y: NaN, z, heading: Math.atan2(-dx, -dz), role: gate ? 'guard' : 'shopkeeper', pose: 'stand', line: null, place: p.id, when: null, fallback: true, range: 130, seatY: 0, sex: null, agent: null });
    }

    // places to sit: benches in the covered walkways and the seats of the hand-built models
    let key = 1;
    const walk = g.service<{ benches: { x: number; y: number; z: number; heading: number; length: number; seat: number; floorY: number }[] }>('walkways');
    if (walk?.benches) {
      for (const b of walk.benches) {
        const n = b.length >= 1.5 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const off = n === 1 ? 0 : (i - 0.5) * b.length * 0.5;
          // along the bench = to the sitter's left / right
          this.seats.push({ key: key++, x: b.x + Math.cos(b.heading) * off, y: b.floorY + b.seat, z: b.z - Math.sin(b.heading) * off, heading: b.heading, want: 'lawn', place: null, sex: null, agent: null });
        }
      }
    }
    for (const s of seatMarkers) {
      let taken = false;
      for (const m of npcMarkers) {
        if (m.hero === s.hero && Math.abs(m.position.x - s.position.x) < 0.75 && Math.abs(m.position.z - s.position.z) < 0.75) {
          taken = true;
          break;
        }
      }
      if (taken) continue;
      const pid = nearestPlace(s.position.x, s.position.z, 40);
      const place = pid ? g.places.get(pid) : undefined;
      const want: Want = !place ? 'lawn' : place.category === 'food' ? 'food' : place.category === 'mess' ? 'mess' : place.id === 'library' ? 'library' : place.category === 'sports' ? 'sports' : place.category === 'academic' ? 'class' : 'shop';
      this.seats.push({ key: key++, x: s.position.x, y: seatTop(s), z: s.position.z, heading: s.heading, want, place: pid, sex: this.sexOfMarker(s), agent: null });
    }
    this.buildQueues();
    this.schedule.refresh();
  }

  private postWanted(p: PostDef, pl: Record<Want, number>): boolean {
    if (p.when === 'meal') return pl.mess > 0.8;
    if (p.when === 'weekend') return false;
    if (p.when === 'night') return this.game.env.hours >= 20 || this.game.env.hours < 3;
    return true;
  }

  private refreshPosts(): void {
    const pl = pull(this.game.env.hours, this.game.env.rain);
    for (const p of this.posts) {
      const d = Math.hypot(p.x - this.px, p.z - this.pz);
      const dy = Number.isNaN(p.y) ? 0 : Math.abs(p.y - this.py);
      if (p.agent) {
        if (d > p.range + 10 || dy > 9 || !this.postWanted(p, pl)) this.kill(p.agent);
        continue;
      }
      if (d > p.range || dy > 7 || this.postCount >= this.postMax || !this.postWanted(p, pl)) continue;
      const role = this.postRole(p.role);
      const a = this.alloc(K_POST, p.x, p.z, role, Number.isNaN(p.y) ? undefined : p.y, p.sex);
      if (!a) break;
      a.post = p;
      p.agent = a;
      a.place = p.place;
      a.heading = a.headingT = p.heading;
      a.timer = 1e9;
      a.lines = p.line ? [p.line] : null;
      a.umb = false;
      if (p.role === 'professor') a.name = 'Professor';
      else if (p.role === 'trainer') a.name = 'Trainer';
      else if (p.role === 'parent') a.name = a.woman ? 'Aunty' : 'Uncle';
      else if (p.role === 'auto_driver') a.name = 'Auto wale bhaiya';
      else if (p.role === 'delivery') a.name = 'Delivery bhaiya';
      else if (p.role === 'barber') a.name = 'Barber bhaiya';
      else if (p.role === 'cook' || p.role === 'waiter') a.name = a.woman ? 'Didi' : 'Bhaiya';
      switch (p.pose) {
        case 'sit':
        case 'sleep':
          a.seated = SIT_BENCH;
          a.sitK = 1;
          a.seatY = p.seatY;
          a.state = S_SIT;
          a.slump = p.pose === 'sleep' ? 1 : 0;
          break;
        case 'run':
          a.gait = 3.4;
          break;
        case 'dance':
          a.gait = 1.2;
          break;
        default:
          break;
      }
    }
  }

  private refreshSeats(): void {
    const h = this.game.env.hours;
    const pl = pull(h, this.game.env.rain);
    const epoch = Math.floor(h * 2);
    for (const s of this.seats) {
      const d = Math.hypot(s.x - this.px, s.z - this.pz);
      const dy = Math.abs(s.y - this.py);
      if (s.agent) {
        if (d > 64 || dy > 9) this.kill(s.agent);
        continue;
      }
      if (d > 52 || d < 1.6 || dy > 7 || this.seatCount >= this.seatMax) continue;
      const p = s.want === 'lawn' ? busy(h) * (0.07 + 0.09 * Math.min(1.4, pl.lawn + pl.food * 0.3)) : Math.min(0.4, 0.13 * pl[s.want]);
      if (hash01(s.key, epoch) >= p) continue;
      // never pop into a seat the player is looking at from close by
      if (this.warm <= 0 && d < 40 && this.inFrustum(s.x, s.y, s.z, 1.5)) continue;
      const a = this.alloc(K_SEAT, s.x, s.z, 'student', s.y - 0.44, s.sex);
      if (!a) break;
      a.seat = s;
      s.agent = a;
      a.place = s.place;
      a.heading = a.headingT = s.heading;
      a.seated = SIT_BENCH;
      a.sitK = 1;
      a.seatY = s.y;
      a.state = S_SIT;
      a.timer = 1e9;
      a.umb = false;
      a.look.pack = -1;
    }
  }

  // ---------------------------------------------------------------------------- per-frame thinking

  private steerTo(a: Agent, tx: number, tz: number, speed: number, avoid: boolean): number {
    const x = a.position.x;
    const z = a.position.z;
    let dx = tx - x;
    let dz = tz - z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) {
      a.vx = a.vz = 0;
      return dist;
    }
    dx /= dist;
    dz /= dist;
    let slow = 1;
    if (avoid && a.d2 < 34 * 34) {
      const lx = dz;
      const lz = -dx;
      let sx = 0;
      let sz = 0;
      for (const b of this.near) {
        if (b === a) continue;
        const bx = b.position.x - x;
        const bz = b.position.z - z;
        const d2 = bx * bx + bz * bz;
        if (d2 > 5.3 || d2 < 1e-6) continue;
        if (Math.abs(b.position.y - a.position.y) > 1.5) continue;
        const d = Math.sqrt(d2);
        const mate = b.leader === a || a.leader === b || (a.leader !== null && a.leader === b.leader);
        if (d < 0.72) {
          const k = ((0.72 - d) / d) * 3.2;
          sx -= bx * k;
          sz -= bz * k;
        }
        if (mate) continue;
        const ahead = bx * dx + bz * dz;
        if (ahead <= 0 || ahead > 2.1) continue;
        const lat = bx * lx + bz * lz;
        if (Math.abs(lat) > 0.62) continue;
        const along = b.vx * dx + b.vz * dz;
        if (along > speed * 0.85) continue;
        // keep left of people coming the other way; go round the free side of slower ones
        const side = along < -0.2 ? 1 : lat > 0 ? -1 : 1;
        const k = (2.1 - ahead) * 0.55;
        sx += lx * side * k;
        sz += lz * side * k;
        if (ahead < 0.95) slow = Math.min(slow, along > 0 ? along / speed : 0.2);
      }
      // the player
      const bx = this.px - x;
      const bz = this.pz - z;
      const d2 = bx * bx + bz * bz;
      if (d2 < 16 && Math.abs(this.py - a.position.y) < 1.6) {
        const d = Math.sqrt(d2) || 1e-3;
        const ahead = bx * dx + bz * dz;
        const lat = bx * lx + bz * lz;
        const pspeed = Math.hypot(this.pvx, this.pvz);
        if (d < 0.85) {
          const k = ((0.85 - d) / d) * 3;
          sx -= bx * k;
          sz -= bz * k;
        }
        if (ahead > 0 && ahead < 1.5 && Math.abs(lat) < 0.6) {
          a.blockedT += this.dt;
          if (a.blockedT < 1.4) slow = Math.min(slow, ahead < 1.0 ? 0 : 0.4);
          else {
            const side = lat > 0 ? -1 : 1;
            sx += lx * side * 1.5;
            sz += lz * side * 1.5;
            slow = Math.min(slow, 0.6);
          }
        } else a.blockedT = Math.max(0, a.blockedT - this.dt * 2);
        if (pspeed > 3.2) {
          // somebody running or cycling this way: step out of their line
          const ux = this.pvx / pspeed;
          const uz = this.pvz / pspeed;
          const t = -(bx * ux + bz * uz);
          if (t > 0 && t < pspeed * 1.4) {
            const cx = -bx - ux * t;
            const cz = -bz - uz * t;
            const off = Math.hypot(cx, cz);
            if (off < 1.1) {
              const k = (1.1 - off) * 2.2;
              if (off > 0.05) {
                sx += (cx / off) * k;
                sz += (cz / off) * k;
              } else {
                sx += -uz * k;
                sz += ux * k;
              }
            }
          }
        }
      }
      dx += sx * 0.8;
      dz += sz * 0.8;
      const l = Math.hypot(dx, dz);
      if (l > 1e-4) {
        dx /= l;
        dz /= l;
      }
    }
    const v = Math.min(speed, dist / Math.max(this.dt, 1e-3)) * slow;
    a.vx = dx * v;
    a.vz = dz * v;
    return dist;
  }

  private dt = 0.016;

  private think(a: Agent): void {
    const dt = this.dt;
    a.vx = a.vz = 0;
    if (a.talkT > 0) {
      a.talkT -= dt;
      if (a.seated === SIT_NONE || a.kind === K_CROWD) a.headingT = Math.atan2(this.px - a.position.x, this.pz - a.position.z);
      return;
    }
    if (a.watch > 0) {
      a.watch -= dt;
      if (a.seated === SIT_NONE) a.headingT = Math.atan2(a.watchX - a.position.x, a.watchZ - a.position.z);
      return;
    }
    switch (a.state) {
      case S_WALK: {
        const path = a.path;
        if (!path || a.pi >= path.length) {
          this.arrive(a);
          return;
        }
        const last = path.length - 1;
        let tx = path[a.pi].x;
        let tz = path[a.pi].z;
        if (a.pi < last && a.pi > 0 && a.kind === K_CROWD) {
          // keep to the left of the way
          const sx = tx - path[a.pi - 1].x;
          const sz = tz - path[a.pi - 1].z;
          const l = Math.hypot(sx, sz);
          if (l > 0.5) {
            const ox = (sz / l) * a.lane;
            const oz = (-sx / l) * a.lane;
            if (this.nav.ground(tx + ox * 1.6, tz + oz * 1.6) !== BLOCKED) {
              tx += ox;
              tz += oz;
            }
          }
        }
        const dist = this.steerTo(a, tx, tz, a.cruise, true);
        if (dist < (a.pi === last ? 0.3 : 0.95)) {
          a.pi++;
          if (a.pi > last) this.arrive(a);
        }
        return;
      }
      case S_FOLLOW: {
        const l = a.leader;
        if (!l || !l.alive) {
          a.leader = null;
          this.newTrip(a);
          return;
        }
        if (l.state !== S_WALK && l.state !== S_GOTO && l.state !== S_FOLLOW) {
          // the leader stopped (blocked, talking): stand with them
          if (l.talkT <= 0 && l.state !== S_WALK) a.state = S_STAND;
          return;
        }
        const fwx = Math.sin(l.heading);
        const fwz = Math.cos(l.heading);
        let tx = l.position.x + fwz * a.gside - fwx * a.gback;
        let tz = l.position.z - fwx * a.gside - fwz * a.gback;
        if (this.nav.ground(tx, tz) === BLOCKED || !this.nav.clear(l.position.x, l.position.z, tx, tz)) {
          tx = l.position.x - fwx * (0.9 + a.gback);
          tz = l.position.z - fwz * (0.9 + a.gback);
        }
        const gap = Math.hypot(tx - a.position.x, tz - a.position.z);
        if (gap > 14) {
          a.leader = null;
          l.followers--;
          this.newTrip(a);
          return;
        }
        // aim a little ahead of the slot so the walk is steady
        const lead = l.speed * 0.6;
        this.steerTo(a, tx + fwx * lead, tz + fwz * lead, gap < 0.25 ? l.speed : Math.min(l.cruise * 1.6, l.speed + gap * 1.4), true);
        return;
      }
      case S_GOTO: {
        const dist = this.steerTo(a, a.gx, a.gz, Math.min(a.cruise, 1.4), !a.queue);
        if (dist < 0.22 || a.stuckT > 2.5) {
          a.vx = a.vz = 0;
          a.state = a.after;
          a.stuckT = 0;
          if (a.after === S_SIT) {
            a.seated = a.wantSit || SIT_GROUND;
            a.seatY = a.position.y;
          }
          if (a.hasFace) a.headingT = Math.atan2(a.fx - a.position.x, a.fz - a.position.z);
        }
        return;
      }
      case S_STEER: {
        a.steerT -= dt;
        if (a.steerT <= 0 || a.steerSpeed <= 0) {
          a.state = S_STAND;
          a.timer = 1e9;
          return;
        }
        this.steerTo(a, a.gx, a.gz, a.steerSpeed, false);
        return;
      }
      case S_QUEUE:
        if (a.hasFace) a.headingT = Math.atan2(a.fx - a.position.x, a.fz - a.position.z);
        return;
      default: {
        // standing or sitting about
        if (a.kind === K_CROWD) {
          if (a.leader) {
            const l = a.leader;
            if (!l.alive) {
              a.leader = null;
              a.timer = 1 + this.rand() * 3;
            } else if (l.state === S_WALK && !a.queue) {
              a.state = S_FOLLOW;
              a.seated = SIT_NONE;
            }
          } else {
            a.timer -= dt;
            if (a.timer <= 0) this.newTrip(a);
          }
        }
        a.fidget -= dt;
        if (a.fidget <= 0) {
          a.fidget = 2 + this.rand() * 5;
          const company = a.leader !== null || a.followers > 0;
          a.chatter = company && this.rand() < 0.5;
          if (!company && a.kind === K_CROWD && a.seated === SIT_NONE) a.headingT = a.heading + (this.rand() - 0.5) * 1.6;
          if (a.post && a.post.pose === 'walk' && a.seated === SIT_NONE) a.headingT = a.post.heading + (this.rand() - 0.5) * 2.4;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------- tick (5 Hz)

  private ticks = 0;

  /**
   * Who stands under the open sky: umbrellas stay shut in rooms, corridors, porches and covered walkways.
   * One look up per person about twice a second, the nearest people first, at most 24 a tick. An umbrella shuts
   * at the first roof and opens after two looks at the sky, so it does not flap in doorways.
   */
  private lookUp(people: Agent[]): void {
    const now = ++this.ticks;
    let rays = 24;
    for (const a of people) {
      if (!a.umb || a.seated !== SIT_NONE || a.skyAt > now) continue;
      if (rays-- <= 0) break;
      const first = a.skyAt === 0;
      a.skyAt = now + 2;
      const p = a.position;
      const hit = this.game.physics.raycast(p.x, p.y + 1.7, p.z, 0, 1, 0, 40);
      // thin round things are trunks and pillars, no shelter (the dome is a wide one)
      const sky = (!hit || (hit.collider.shapeType() === RAPIER.ShapeType.Cylinder && hit.collider.radius() < 1)) && !this.game.heroes.indoorsAt(p.x, p.y + 0.9, p.z);
      a.skyN = sky ? a.skyN + 1 : 0;
      a.open = sky && (first || a.skyN > 1);
    }
  }

  private tick(): void {
    const g = this.game;
    const cam = g.camera;
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    const cx = cam.position.x;
    const cy = cam.position.y;
    const cz = cam.position.z;
    const sorted = this.sorted;
    const near = this.near;
    sorted.length = 0;
    near.length = 0;
    let talk: Agent | null = null;
    let talkD = 2.2 * 2.2;
    const raining = g.env.rain > 0.3;
    const fh = g.player.heading;
    const pfx = Math.sin(fh);
    const pfz = Math.cos(fh);
    for (const a of this.agents) {
      if (!a.alive) continue;
      const p = a.position;
      const dx = p.x - this.px;
      const dz = p.z - this.pz;
      a.d2 = dx * dx + dz * dz;
      a.camD = Math.hypot(p.x - cx, p.y - cy, p.z - cz);
      a.inView = a.camD < FAR_R && this.inFrustum(p.x, p.y, p.z, 1.7);
      // leaving the world
      if (a.kind === K_CROWD) {
        if (a.d2 > DESPAWN * DESPAWN || (a.dying && (!a.inView || a.d2 > 90 * 90))) {
          this.kill(a);
          continue;
        }
      } else if (a.kind === K_EXT && !a.hero && a.d2 > (a.range + 40) ** 2) {
        // ordinary spawned people are simply not drawn when far away (see below)
      }
      // progress check for walkers
      const moving = a.state === S_WALK || a.state === S_GOTO || a.state === S_FOLLOW || a.state === S_STEER;
      if (moving && a.talkT <= 0) {
        const want = Math.hypot(a.vx, a.vz);
        const got = Math.hypot(p.x - a.lastX, p.z - a.lastZ);
        if (want > 0.4 && got < want * TICK * 0.18) a.stuckT += TICK;
        else a.stuckT = Math.max(0, a.stuckT - TICK * 2);
        a.stuck = a.stuckT > 1.4;
        if (a.kind === K_CROWD && a.state === S_WALK) {
          if (a.stuckT > 7) {
            a.dying = true;
            a.stuckT = 0;
            if (a.inView && a.d2 < 90 * 90) {
              // turn round and go somewhere else instead of walking on the spot
              a.dest = null;
              this.newTrip(a);
            }
          } else if (a.stuckT > 3 && a.stuckT < 3 + TICK * 1.5 && a.path && this.routeBudget > 0) {
            const end = a.path[a.path.length - 1];
            this.routeBudget--;
            this.stats.routes++;
            const r = this.nav.route(p.x, p.z, end.x, end.z);
            if (r && r.length > 1) {
              a.path = r;
              a.pi = 1;
            }
          }
        }
      } else {
        a.stuckT = 0;
        a.stuck = false;
      }
      // feet height: real colliders close by, the terrain further out
      if (!a.body && a.seated === SIT_NONE && a.kind !== K_POST) {
        if (a.d2 < 62 * 62) {
          a.yT = this.groundAt(p.x, p.z, p.y + 0.9, a.yReal ? a.yT : undefined, Math.hypot(p.x - a.lastX, p.z - a.lastZ));
          a.yReal = true;
        } else {
          a.yT = g.campus.heightAt(p.x, p.z);
          a.yReal = false;
        }
      } else a.yReal = false;
      a.lastX = p.x;
      a.lastZ = p.z;
      if (a.d2 < 34 * 34) near.push(a);
      if (a.inView || a.hero) sorted.push(a);
      else if (a.figure) {
        this.pool.give(a.figure);
        a.figure = null;
      }
      // who the E prompt talks to: the nearest, a little in favour of whoever is in front
      if (a.label !== null && a.d2 < talkD && Math.abs(p.y - this.py) < 1.6) {
        const front = dx * pfx + dz * pfz > -0.3 ? 1 : 1.8;
        if (a.d2 * front < talkD) {
          talkD = a.d2 * front;
          talk = a;
        }
      }
    }
    this.talkTarget = talk;
    if (talk) this.talkPos.set(talk.position.x, talk.position.y + 0.9, talk.position.z);
    else this.talkPos.set(0, -999, 0);

    // ---- who is drawn how
    sorted.sort(byCamera);
    let figs = 0;
    let casters = 0;
    let added = 0;
    if (raining) this.lookUp(sorted);
    for (const a of sorted) {
      const wantFig = a.hero || (a.camD < (a.figure ? FIG_R + 6 : FIG_R) && figs < this.figMax);
      if (wantFig) {
        if (!a.figure && (added < 6 || a.hero)) {
          const f = (a.hero ? this.heroPool : this.pool).take();
          if (f) {
            f.setLook(a.look, a.umb);
            f.sit = a.sitK;
            f.sitStyle = a.seated;
            a.figure = f;
            added++;
          }
        }
        if (a.figure) {
          if (!a.hero) figs++;
          const cast = casters < this.casterMax && a.camD < 26;
          if (cast) casters++;
          if (a.figure.mesh.castShadow !== cast) a.figure.mesh.castShadow = cast;
          a.figure.setRain(raining && a.umb && a.open);
        }
      } else if (a.figure) {
        this.pool.give(a.figure);
        a.figure = null;
      }
    }

    // ---- physics capsules for the nearest few
    const bodied = this.bodied;
    bodied.length = 0;
    let wantBodies = 0;
    for (const a of this.agents) {
      if (!a.alive) continue;
      if (a.hero) {
        bodied.push(a);
        continue;
      }
      const ok = a.d2 < 13 * 13 && a.seated === SIT_NONE && !(a.post && a.post.pose === 'counter') && Math.abs(a.position.y - this.py) < 3;
      if (a.body && (!ok || a.d2 > 11 * 11 + 40)) this.dropBody(a);
      if (ok) wantBodies++;
    }
    if (wantBodies > 0) {
      // Nearest first. The pool is small, and in a crowd (the Gaza porch at tea time) it used to go
      // to whoever came first in the list, one of them seated, so the people next to the player
      // could be left without a capsule. Now a seated person never takes one, and when the pool
      // is empty the farthest capsule moves to somebody clearly nearer (1.5 m, so that two people
      // at the same distance do not swap for ever; two moves a frame at most).
      // Two furniture checks a frame at most, and the scan goes on next frame where it stopped,
      // so somebody standing in a stall does not keep the others waiting.
      let swaps = 2;
      let checks = 2;
      let next = 0;
      const n = near.length;
      for (let k = 0; k < n; k++) {
        const i = (this.capScan + k) % n;
        const a = near[i];
        if (a.body || a.hero || a.seated !== SIT_NONE || a.d2 > 11 * 11 || (a.post && a.post.pose === 'counter') || Math.abs(a.position.y - this.py) > 3) continue;
        // never drop a capsule on top of the player
        if (a.d2 < 0.75 * 0.75) continue;
        let far: Agent | null = null;
        if (this.freeBodies.length === 0) {
          if (swaps <= 0) break;
          for (const o of near) if (o.body && !o.hero && (far === null || o.d2 > far.d2)) far = o;
          if (far === null || Math.sqrt(far.d2) - Math.sqrt(a.d2) < 1.5) continue;
        }
        // People without a capsule walk through stools and tables. A capsule born inside one is
        // pushed up onto it, so wait until this person is clear of the furniture.
        if (checks <= 0) {
          next = i;
          break;
        }
        checks--;
        if (this.inFurniture(a.position.x, a.position.y, a.position.z)) continue;
        if (far !== null) {
          swaps--;
          this.dropBody(far);
        }
        const b = this.freeBodies.pop();
        if (!b) break;
        b.teleport(a.position.x, a.position.y + 0.03, a.position.z);
        a.body = b;
      }
      this.capScan = next;
    }
    for (const a of this.agents) if (a.alive && a.body && !a.hero) bodied.push(a);

    const s = this.stats;
    s.agents = this.crowdCount + this.seatCount + this.postCount;
    s.crowd = this.crowdCount;
    s.posts = this.postCount;
    s.seats = this.seatCount;
    s.figures = this.pool.inUse + this.heroPool.inUse;
    s.bodies = bodied.length;
    s.casters = casters;
  }

  // ---------------------------------------------------------------------------- frame

  fixedUpdate(dt: number): void {
    const t0 = performance.now();
    for (const a of this.bodied) {
      const b = a.body;
      if (!a.alive || !b) continue;
      if (a.seated !== SIT_NONE) {
        a.bodySpeed = 0;
        continue;
      }
      let vx = a.vx;
      let vz = a.vz;
      if (!a.noMask && (vx !== 0 || vz !== 0) && this.nav.ground(b.position.x + vx * 0.12, b.position.z + vz * 0.12) === BLOCKED) vx = vz = 0;
      _d.set(vx * dt, -3.2 * dt, vz * dt);
      b.move(_d, true, _moved);
      a.bodySpeed = Math.hypot(_moved.x, _moved.z) / dt;
    }
    this.fixedCost += performance.now() - t0;
  }

  update(dt: number): void {
    const t0 = performance.now();
    const g = this.game;
    const pp = g.player.body.position;
    if (dt > 0) {
      this.pvx = (pp.x - this.px) / dt;
      this.pvz = (pp.z - this.pz) / dt;
    }
    const jumped = Math.hypot(pp.x - this.px, pp.z - this.pz) > 25;
    this.px = pp.x;
    this.py = pp.y;
    this.pz = pp.z;
    this.dt = Math.max(dt, 1e-4);
    this.routeBudget = 2;
    const h = g.env.hours;
    const dh = Math.abs(h - this.lastHours);
    if (this.lastHours >= 0 && Math.min(dh, 24 - dh) > 0.4) {
      // the clock was moved: a new crowd for the new hour
      for (const a of this.agents) if (a.alive && (a.kind === K_CROWD || a.kind === K_SEAT)) this.kill(a);
      this.warm = 0.8;
    } else if (jumped) {
      this.pvx = this.pvz = 0;
      this.warm = 0.8;
    }
    this.lastHours = h;

    if (this.postsDirty) {
      this.postsDirty = false;
      this.rebuildPosts();
      this.slowT = 0;
    }
    this.slowT -= dt;
    if (this.slowT <= 0) {
      this.slowT = 1;
      this.refreshPosts();
      if (this.ambient) this.refreshSeats();
      this.stats.target = this.target();
    }

    // ---- population
    if (this.ambient) {
      if (this.warm > 0) {
        this.warm -= dt;
        this.routeBudget = 10;
        for (let i = 0; i < 14 && this.crowdCount < this.stats.target; i++) this.spawnUnit(true);
        this.routeBudget = 2;
      } else {
        this.spawnT -= dt;
        if (this.spawnT <= 0) {
          this.spawnT = 0.3;
          if (this.crowdCount < this.stats.target) this.spawnUnit(false);
          else if (this.crowdCount > this.stats.target + 3) {
            // the hour got quieter: somebody out of sight goes home
            for (const a of this.agents) {
              if (a.alive && a.kind === K_CROWD && !a.inView && a.d2 > 50 * 50 && !a.leader && a.followers === 0) {
                this.kill(a);
                break;
              }
            }
          }
        }
      }
    }

    this.tickT -= dt;
    if (this.tickT <= 0) {
      this.tickT = TICK;
      this.tick();
    }
    this.serveQueues(dt);
    this.overT -= dt;
    if (this.overT <= 0) {
      this.overT = 7 + this.rand() * 9;
      this.overhear();
    }

    // ---- move
    const alpha = g.alpha;
    const kTurn = Math.min(1, dt * 7);
    const kY = Math.min(1, dt * 9);
    for (const a of this.agents) {
      if (!a.alive) continue;
      this.think(a);
      if (!a.alive) continue;
      const p = a.position;
      if (a.body) {
        p.lerpVectors(a.body.prevPosition, a.body.position, alpha);
        a.speed += (a.bodySpeed - a.speed) * Math.min(1, dt * 10);
        a.yT = p.y;
      } else {
        let nx = p.x + a.vx * dt;
        let nz = p.z + a.vz * dt;
        if ((a.vx !== 0 || a.vz !== 0) && !a.noMask && this.nav.ground(nx, nz) === BLOCKED) {
          // slide along whatever is in the way
          if (this.nav.ground(nx, p.z) !== BLOCKED) nz = p.z;
          else if (this.nav.ground(p.x, nz) !== BLOCKED) nx = p.x;
          else {
            nx = p.x;
            nz = p.z;
          }
        }
        const sp = Math.hypot(nx - p.x, nz - p.z) / this.dt;
        a.speed += (sp - a.speed) * Math.min(1, dt * 10);
        p.x = nx;
        p.z = nz;
        p.y += (a.yT - p.y) * kY;
      }
      if (a.speed > 0.25 && a.talkT <= 0 && (a.vx !== 0 || a.vz !== 0)) a.headingT = Math.atan2(a.vx, a.vz);
      a.heading += angDiff(a.heading, a.headingT) * kTurn;
      a.phase += a.speed * dt * 4.2;
      const sitT = a.seated !== SIT_NONE ? 1 : 0;
      a.sitK += (sitT - a.sitK) * Math.min(1, dt * 4);
    }

    // ---- draw
    this.far.begin();
    this.blobs.begin();
    let farN = 0;
    const night = g.env.night ?? 0;
    for (const a of this.agents) {
      if (!a.alive) continue;
      const p = a.position;
      const f = a.figure;
      const s = a.look.scale;
      if (f) {
        const moving = a.speed > 0.12 || a.gait > 0;
        const d = a.camD;
        let every = d < 15 ? 1 : d < 30 ? 2 : d < 46 ? 3 : 4;
        if (!moving) every *= 2;
        if (a.hero) every = 1;
        f.sit = a.sitK;
        if (a.seated !== SIT_NONE) f.sitStyle = a.seated;
        f.slump = a.slump;
        f.talking = a.talkT > 0 || a.chatter;
        f.avatar.phone = a.phone;
        // look at the player when they come close
        let look = 0;
        if (a.d2 < 9 && a.slump === 0) {
          const want = angDiff(a.heading, Math.atan2(this.px - p.x, this.pz - p.z));
          if (Math.abs(want) < 1.3) look = want;
        }
        f.lookYaw = look;
        f.update(dt, a.gait > 0 ? a.gait : a.speed, every);
        const k = a.sitK;
        let y = p.y;
        let bx = 0;
        let bz = 0;
        if (k > 0.001) {
          const st = a.seated !== SIT_NONE ? a.seated : f.sitStyle;
          const sy = st === SIT_BENCH ? a.seatY + (0.09 - HIP) * s : a.seatY + (0.13 - HIP) * s;
          y += (sy - y) * k;
          if (st === SIT_BENCH) {
            bx = -Math.sin(a.heading) * 0.1 * k;
            bz = -Math.cos(a.heading) * 0.1 * k;
          }
        }
        f.root.position.set(p.x + bx, y, p.z + bz);
        f.root.rotation.y = a.heading;
        if (!f.mesh.castShadow && d < 70 && a.seated !== SIT_BENCH) this.blobs.put(p.x, a.seated === SIT_GROUND ? a.seatY : p.y, p.z, 0.42 * s * (a.seated === SIT_GROUND ? 1.25 : 1));
      } else if (a.inView && a.camD < FAR_R && (a.kind !== K_EXT || a.d2 < a.range * a.range)) {
        const sit = a.seated === SIT_BENCH ? 1 : a.seated === SIT_GROUND ? 2 : 0;
        const y = a.seated === SIT_BENCH ? a.seatY - 0.3 * s : p.y;
        putFarPerson(this.far, p.x, y, p.z, a.heading, a.look, a.phase, Math.min(1, a.speed / 1.4), sit);
        if (a.umb && a.open && g.env.rain > 0.3 && a.seated === SIT_NONE) {
          _v.set(p.x, p.y + 2.02 * s, p.z);
          this.far.put(_v, _q.setFromAxisAngle(AXIS_Y, a.heading), 1.05, 0.1, 1.05, a.look.umbrella);
        }
        if (a.camD < 80 && a.seated !== SIT_BENCH) this.blobs.put(p.x, p.y, p.z, 0.42 * s);
        farN++;
      }
    }
    this.far.end();
    this.blobs.end();
    (this.blobs.mesh.material as THREE.MeshBasicMaterial).opacity = 0.78 - night * 0.45 - g.env.rain * 0.2;
    this.stats.far = farN;

    const cost = performance.now() - t0 + this.fixedCost;
    this.fixedCost = 0;
    this.stats.ms += (cost - this.stats.ms) * 0.04;
    if (cost > this.stats.peakMs) this.stats.peakMs = cost;
  }

  /** For tests: every walking member of the crowd, as [x, z, kind]. */
  snapshot(): { x: number; y: number; z: number; kind: number; state: number; sit: number; name: string; woman: boolean; role: string }[] {
    const out = [];
    for (const a of this.agents) if (a.alive) out.push({ x: a.position.x, y: a.position.y, z: a.position.z, kind: a.kind, state: a.state, sit: a.seated, name: a.name, woman: a.woman, role: a.role });
    return out;
  }

  /** For tests and screenshots: drop the crowd and build a fresh one around the player now. */
  rewarm(): void {
    for (const a of this.agents) if (a.alive && (a.kind === K_CROWD || a.kind === K_SEAT)) this.kill(a);
    this.warm = 0.8;
    this.slowT = 0;
  }
}
