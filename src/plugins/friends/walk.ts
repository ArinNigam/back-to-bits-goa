import { Frustum, Matrix4, Sphere, Vector3 } from 'three';
import type { Game } from '../../core/game';
import { gendered, hostelSex } from '../../core/gender';
import type { NavGraph } from '../nav/graph';
import type { NpcHandle, NpcService } from '../npc/types';
import type { Contact } from './banter';

export type State = 'coming' | 'following' | 'waiting' | 'leaving';

export class Buddy {
  state: State = 'coming';
  nextLine = 0;
  checkAt = 0;
  goal = new Vector3(Infinity, 0, 0);
  routed = false;
  direct = false;
  sideClear = true;
  detour = new Vector3();
  detourUntil = 0;
  retryAt = 0;
  dodgeUntil = 0;
  dodge = new Vector3();
  departAt = 0;
  /** waiting at the gate of a hostel that is not theirs to enter */
  barred = false;
  /** when the last few metres to that gate began (the path network ends short of the door); 0 = not yet */
  gateLeg = 0;
  constructor(readonly data: Contact, readonly npc: NpcHandle) {}
  get id() { return this.data.id; }
  get name() { return this.data.name; }
  get position() { return this.npc.position; }
}

const run = { speed: 5.5 };
const hurry = { speed: 7.5 };
const walk = { speed: 2.5 };

export class Walk {
  private view = new Frustum();
  private matrix = new Matrix4();
  private bounds = new Sphere(new Vector3(), 1.6);
  private nodes: number[] = [];
  // A short trail lets the second and third walkers take the same corner as the player.
  private trail = Array.from({ length: 36 }, () => new Vector3());
  private head = 0;
  private samples = 0;
  private outside = new Vector3();
  private indoors = false;
  private target = new Vector3();
  private link = new Vector3();
  private probe = new Vector3();
  private end = new Vector3();
  private gate = new Vector3();
  private nextCheck = 0;

  constructor(private g: Game, private nav: NavGraph, private people: NpcService) {}

  private hidden(x: number, y: number, z: number) {
    const c = this.g.camera;
    this.view.setFromProjectionMatrix(this.matrix.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    this.bounds.center.set(x, y + 1, z);
    return !this.view.intersectsSphere(this.bounds);
  }

  private corridor(a: Vector3, b: Vector3) {
    const dx = b.x - a.x, dz = b.z - a.z, scale = .36 / (Math.hypot(dx, dz) || 1);
    const x = dz * scale, z = -dx * scale;
    return this.clear(a, b) &&
      this.nav.physicsClear(a.x + x, a.y, a.z + z, b.x + x, b.y, b.z + z) &&
      this.nav.physicsClear(a.x - x, a.y, a.z - z, b.x - x, b.y, b.z - z);
  }

  // A snapped node can be across a railing from the requested point. Find the
  // last network node with a clear, capsule-wide crossing to the player's side.
  private approach(p: Vector3) {
    const n = this.nav, nodes = this.nodes;
    let distance = 26;
    this.end.copy(p);
    nodes.length = 0;
    n.nodesWithin(p.x, p.z, 0, distance, nodes);
    for (const i of nodes) {
      const a = this.link.set(n.nx[i], n.ny[i], n.nz[i]);
      const d = a.distanceTo(p);
      if (d >= distance || !n.clear(a.x, a.z, p.x, p.z) || !this.corridor(a, p)) continue;
      this.end.copy(a);
      distance = d;
    }
    return this.end;
  }

  // Prefer an unobstructed route over one through a tree or covered path post.
  private start(min: number, max: number, behind: boolean) {
    const n = this.nav, p = this.g.player.body.position, h = this.g.player.heading;
    const dest = this.approach(p);
    const nodes = this.nodes;
    nodes.length = 0;
    n.nodesWithin(p.x, p.z, min, max, nodes);
    let best = -1, score = Infinity;
    for (const i of nodes) {
      const x = n.nx[i], z = n.nz[i], y = n.ny[i];
      const dx = x - p.x, dz = z - p.z;
      if (behind && dx * Math.sin(h) + dz * Math.cos(h) >= 0) continue;
      const dist = Math.hypot(dx, dz);
      if (dist >= score || !this.hidden(x, y, z)) continue;
      const path = n.route(x, z, dest.x, dest.z);
      if (!path) continue;
      let cost = dest.distanceTo(p);
      for (let k = 1; k < path.length; k++) {
        const a = path[k - 1], b = path[k];
        const ay = this.g.campus.heightAt(a.x, a.z), by = this.g.campus.heightAt(b.x, b.z);
        cost += Math.hypot(b.x - a.x, b.z - a.z);
        if (cost > score) break;
        if (!this.corridor(this.link.set(a.x, ay, a.z), this.probe.set(b.x, by, b.z))) cost += 35;
      }
      if (cost < score) { best = i; score = cost; }
    }
    return best;
  }

  spawn(f: Contact) {
    const i = this.start(40, 90, false), n = this.nav;
    if (i < 0) return null;
    const npc = this.people.spawn({
      name: f.name, x: n.nx[i], z: n.nz[i], hero: true, role: 'friend', label: null, sex: f.sex ?? 'm',
      look: {
        shirt: f.shirt, sleeve: f.shirt, pants: f.pants, skin: f.skin, shin: f.shorts ? f.skin : f.pants,
        hairStyle: f.hair, hair: 0x221812, pack: f.pack, arm: f.skin, foot: 0x262429, sole: 0xeae2cf,
      },
    });
    return new Buddy(f, npc);
  }

  sample() {
    const g = this.g, p = g.player.body.position;
    if (this.samples && p.distanceToSquared(this.trail[this.head]) > 20 ** 2) this.samples = 0;
    if (!this.samples || p.distanceToSquared(this.trail[this.head]) > .49) {
      this.head = (this.head + 1) % this.trail.length;
      this.trail[this.head].copy(p);
      this.samples = Math.min(this.samples + 1, this.trail.length);
    }
    if (!g.heroes.currentZone) {
      this.outside.copy(p);
      this.indoors = false;
    } else if (!this.indoors) {
      // Stop short of the door, back along the path the player actually took.
      if (this.samples > 5) this.outside.copy(this.trail[(this.head + this.trail.length - 5) % this.trail.length]);
      else {
        const i = this.nav.snap(p.x, p.z);
        if (i >= 0) this.outside.set(this.nav.nx[i], this.nav.ny[i], this.nav.nz[i]);
        else this.outside.copy(p);
      }
      this.indoors = true;
    }
  }

  private clear(a: Vector3, b: Vector3) {
    return this.nav.physicsClear(a.x, a.y, a.z, b.x, b.y, b.z);
  }

  // Short cuts on the graph can predate a hedge or some furniture. Search for a
  // gap beside the obstruction, with room for the capsule on both legs.
  private around(b: Buddy, p: Vector3, d: number) {
    const a = b.position, now = this.g.elapsed;
    if (now < b.detourUntil && a.distanceToSquared(b.detour) > .36) return true;
    b.detourUntil = 0;
    if (now < b.retryAt || d < 1 || d > 16 || Math.abs(p.y - a.y) > 1.6) return false;
    b.retryAt = now + 1.2;
    const lx = (p.z - a.z) / d, lz = (a.x - p.x) / d;
    for (let offset = 1.5; offset <= 12; offset += 1.5) {
      for (let side = -1; side <= 1; side += 2) {
        const q = this.probe.lerpVectors(a, p, .5);
        q.x += lx * side * offset;
        q.z += lz * side * offset;
        if (!this.corridor(a, q) || !this.corridor(q, p)) continue;
        b.detour.copy(q);
        b.detourUntil = now + 3;
        return true;
      }
    }
    return false;
  }

  private yieldToPlayer(b: Buddy, d: number) {
    const p = this.g.player, a = b.position, q = p.body.position, v = p.velocity;
    const dx = a.x - q.x, dz = a.z - q.z, speed = Math.hypot(v.x, v.z);
    if (Math.abs(a.y - q.y) > 1.65 || d > 3.6) return false;
    if (this.g.elapsed >= b.dodgeUntil) {
      const ahead = dx * v.x + dz * v.z;
      const cross = dx * v.z - dz * v.x;
      if (d > .95 && (speed < .4 || ahead < 0 || Math.abs(cross) > .92 * speed || d > 1.3 + .35 * speed)) return false;
      let sx = dx / (d || 1), sz = dz / (d || 1);
      if (speed > .4 && ahead > 0) {
        const k = (cross < 0 ? -1 : 1) / speed;
        sx = k * v.z;
        sz = -k * v.x;
      }
      b.dodge.set(a.x + sx * 1.25, a.y, a.z + sz * 1.25);
      if (!this.clear(a, b.dodge)) {
        b.dodge.set(a.x - sx * 1.25, a.y, a.z - sz * 1.25);
        if (!this.clear(a, b.dodge)) b.dodge.set(a.x + dx, a.y, a.z + dz);
      }
      b.dodgeUntil = this.g.elapsed + .34;
      b.routed = false;
    }
    b.npc.steer(b.dodge.x, b.dodge.z, 4.8);
    return true;
  }

  // Hostels are not co-ed. When the player is inside one that this friend does not live in the
  // kind of (a woman and a boys' hostel), the friend goes to its gate and waits there.
  private gateFor(b: Buddy) {
    if (!this.indoors) return null;
    const place = this.g.places.current, sex = hostelSex(place?.id);
    if (!place || !sex || sex === (b.data.sex ?? 'm')) return null;
    const e = this.nav.entranceOf(place.id);
    return e ? this.gate.set(e.x, e.y, e.z) : this.gate.copy(this.outside);
  }

  private waitAtGate(b: Buddy, gate: Vector3): 'arrive' | undefined {
    const g = this.g, a = b.position, p = g.player.body.position;
    if (!b.barred) {
      b.barred = true;
      b.routed = false;
      b.gateLeg = 0;
      const here = g.places.current?.name ?? 'hostel';
      if (b.state === 'following' && a.distanceToSquared(p) < 144) b.npc.say('Andar nahi aa {sakta|sakti}. Gate pe wait {karta|karti} hoon.');
      g.events.emit('toast', { text: gendered(`${b.name} ${here} ke gate pe wait kar {raha|rahi} hai.`, b.data.sex === 'f'), kind: 'friend', ms: 3200 });
    }
    const gap = Math.hypot(gate.x - a.x, gate.z - a.z);
    // another hostel's gate now: start again
    if (b.gateLeg && gate.distanceToSquared(b.goal) > 4) b.gateLeg = 0;
    // there, or as near as the steps and walls let them get
    if (gap < 1.7 || (b.npc.stuck && gap < 12) || (b.gateLeg && g.elapsed - b.gateLeg > 6)) {
      b.npc.stop();
      b.npc.face(p.x, p.z);
      b.routed = false;
      return b.state === 'coming' ? 'arrive' : undefined;
    }
    if (b.gateLeg) {
      // the path network ends a few metres short of the door: the rest is a straight walk
      b.npc.steer(gate.x, gate.z, 2.5);
      return;
    }
    if (g.elapsed < b.checkAt && b.routed) return;
    b.checkAt = g.elapsed + .4;
    if (b.routed && b.npc.arrived && gap < 25) {
      b.gateLeg = g.elapsed;
      return;
    }
    if (!b.routed || b.npc.stuck || b.npc.arrived || gate.distanceToSquared(b.goal) > 4) {
      b.goal.copy(gate);
      b.routed = b.npc.goTo(gate.x, gate.z, b.state === 'coming' ? run : walk);
    }
    if (!b.routed && gap < 30) b.npc.steer(gate.x, gate.z, 2.5);
  }

  depart(b: Buddy) {
    b.state = 'leaving';
    b.departAt = this.g.elapsed;
    b.checkAt = 0;
    b.routed = false;
    b.npc.setPhone(0);
    // Leave by an open path before asking the graph for the long route home.
    // The nearest node alone may be on the wrong side of a fence.
    const a = b.position, p = this.g.player.body.position, n = this.nav;
    const home = n.entranceOf(b.data.hostel) ?? this.g.places.get(b.data.hostel);
    const nodes = this.nodes;
    nodes.length = 0;
    n.nodesWithin(a.x, a.z, 9, 28, nodes);
    let best = Infinity;
    b.goal.set(Infinity, 0, 0);
    for (const i of nodes) {
      const q = this.link.set(n.nx[i], n.ny[i], n.nz[i]);
      if ((q.x - a.x) * (a.x - p.x) + (q.z - a.z) * (a.z - p.z) < 0) continue;
      const cost = (home ? Math.hypot(q.x - home.x, q.z - home.z) : 0) + (this.hidden(q.x, q.y, q.z) ? 0 : 30);
      if (cost < best && this.corridor(a, q)) {
        b.goal.copy(q);
        best = cost;
      }
    }
  }

  // Walk towards home and retire the detailed body only once the entire figure is out of frame.
  private home(b: Buddy, d: number) {
    const a = b.position, now = this.g.elapsed;
    if (now < b.checkAt) return false;
    b.checkAt = now + .4;
    if (now - b.departAt > 1 && d > 4 && this.hidden(a.x, a.y, a.z)) return true;
    if (Number.isFinite(b.goal.x) && a.distanceTo(b.goal) > .6 && !b.npc.stuck && now - b.departAt < 12) {
      b.npc.steer(b.goal.x, b.goal.z, 2.5);
      b.checkAt = now + .15;
      return false;
    }
    b.goal.x = Infinity;
    if (b.routed && !b.npc.stuck && !b.npc.arrived) return false;
    const home = this.nav.entranceOf(b.data.hostel) ?? this.g.places.get(b.data.hostel);
    if (home && !b.routed && Math.hypot(home.x - a.x, home.z - a.z) > 10) {
      b.routed = b.npc.goTo(home.x, home.z, walk);
    } else {
      const i = this.start(15, 42, false);
      if (i >= 0) b.routed = b.npc.goTo(this.nav.nx[i], this.nav.nz[i], walk);
    }
    return false;
  }

  step(b: Buddy, slot: number): 'remove' | 'arrive' | undefined {
    const g = this.g, player = g.player, p = player.body.position, a = b.position;
    const d = Math.hypot(p.x - a.x, p.z - a.z);
    if (this.yieldToPlayer(b, d)) return;
    if (b.state === 'leaving') return this.home(b, d) ? 'remove' : undefined;
    if (b.state === 'waiting') {
      b.npc.stop();
      if (d < 5) b.npc.face(p.x, p.z);
      return;
    }
    const gate = this.gateFor(b);
    if (gate) return this.waitAtGate(b, gate);
    if (b.barred) {
      b.barred = false;
      b.routed = false;
      b.gateLeg = 0;
      b.checkAt = 0;
    }
    const h = player.heading, fx = Math.sin(h), fz = Math.cos(h);
    const side = slot === 0 ? 1.43 : slot === 1 ? -1.52 : .45;
    const back = slot === 0 ? .35 : slot === 1 ? .6 : 2.18;
    const t = this.target.set(p.x + side * fz - back * fx, p.y, p.z - side * fx - back * fz);
    const check = g.elapsed >= b.checkAt;
    if (check) {
      b.checkAt = g.elapsed + .18;
      if (d > (b.state === 'coming' ? 95 : 58) && !this.indoors && this.hidden(a.x, a.y, a.z) && g.elapsed >= this.nextCheck) {
        this.nextCheck = g.elapsed + .5;
        const i = this.start(9, 22, true);
        if (i >= 0) {
          b.npc.teleport(this.nav.nx[i], this.nav.nz[i]);
          b.routed = false;
          return;
        }
      }
      b.sideClear = this.clear(p, t);
      b.direct = d < 27 && Math.abs(p.y - a.y) < 3.5 &&
        (d < 8 ? this.clear(a, p) : this.nav.clear(a.x, a.z, p.x, p.z) && this.corridor(a, p));
      if (b.npc.stuck) b.sideClear = false;
      if (b.direct) b.detourUntil = 0;
    }
    if (!b.sideClear || (this.indoors && (!b.direct || g.follow.maxDistance < 3))) {
      if (this.indoors) {
        t.copy(this.outside);
        t.x += side * .7;
        t.z -= back * .6;
      } else {
        t.copy(this.trail[(this.head + this.trail.length - Math.min(this.samples - 1, 2 + slot)) % this.trail.length]);
      }
    }
    const gap = Math.hypot(t.x - a.x, t.z - a.z);
    if (b.state === 'coming' && ((d < 2.35 && b.direct) || (this.indoors && gap < 1.5))) return 'arrive';
    if (b.state !== 'coming' && (gap < .23 || (gap < .45 && player.speed < .3))) {
      b.npc.stop();
      b.npc.face(p.x, p.z);
      b.routed = false;
      return;
    }
    if (!b.direct && !(this.indoors && gap < 5 && this.clear(a, t))) {
      if (!check && b.routed) return;
      if (check && !this.indoors && this.around(b, p, d)) {
        b.npc.steer(b.detour.x, b.detour.z, player.speed > 4 ? 7 : 4.5);
        b.routed = true;
        b.goal.x = Infinity;
        return;
      }
      if (check && b.state === 'following' && d < 20 && !this.indoors) {
        for (let k = 1; k < this.samples; k += 2) {
          const prev = this.trail[(this.head + this.trail.length - k) % this.trail.length];
          if (a.distanceToSquared(prev) > 1 && this.clear(a, prev)) {
            b.npc.steer(prev.x, prev.z, 7);
            b.routed = true;
            b.goal.set(Infinity, 0, 0);
            return;
          }
        }
      }
      if (!b.routed || b.npc.stuck || b.npc.arrived || t.distanceToSquared(b.goal) > 36) {
        b.goal.copy(t);
        const dest = b.state === 'coming' && !this.indoors ? this.approach(p) : t;
        b.routed = b.npc.goTo(dest.x, dest.z, b.state === 'coming' && player.speed < 4 ? run : hurry);
      }
      if (b.routed) return;
    }
    b.routed = false;
    // Move round the player's capsule instead of walking through it on a U-turn.
    const dx = a.x - p.x, dz = a.z - p.z;
    if (d > .01 && d < 3 && dx * (t.x - p.x) + dz * (t.z - p.z) < 0) {
      const sign = dx * (t.z - p.z) > dz * (t.x - p.x) ? 1 : -1;
      t.x = p.x + (dx * .85 - sign * dz) / d;
      t.z = p.z + (dz * .85 + sign * dx) / d;
    }
    const speed = Math.min(b.state === 'coming' && player.speed < 4 ? 5.5 : 7.8, gap * 4.5, Math.max(2.1, player.speed + (gap - .35) * 1.8));
    b.npc.steer(t.x, t.z, speed);
  }
}
