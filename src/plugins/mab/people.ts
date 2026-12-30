// Who is about in the C wing: students walking the street between the D-Spine and the B-Dome, some standing in
// the verandahs, a class in C301. They exist only while the player is near, more by day and hardly any at night.
import type { Game } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';
import type { NpcHandle, NpcService } from '../npc/types';

/** The covered way in the wing's own frame (see blender/mab_c.py): [x, y] from the arch to the cafeteria's side door. */
export const STREET: [number, number][] = [
  [5.75, -1.2], [6.9, 2.4], [7.4, 9.2], [8.8, 11.0], [14.2, 10.6], [15.9, 13.5], [15.9, 50.0], [15.9, 58.0], [16.3, 67.6], [19.6, 71.2], [31.0, 77.3],
];

const WALK_LINES = [
  ['Is raaste se dhoop nahi lagti. Barish mein bhi yahi.'],
  ['IC chal rahe ho? Main bhi.'],
  ['D-Spine se B-Dome, bina chhaate ke. Engineering.'],
  ['Class C wing mein thi, main LT mein baitha tha. Classic.'],
  ['Attendance ke liye daudna padta hai yaar.'],
];
const CLASS_LINES = [['Shh. Prof dekh rahe hain.'], ['Notes baad mein bhej dena.'], ['Yeh wala tut section kaunsa hai?'], ['Aakhri bench full thi, isliye yahan.']];

export type ToWorld = (x: number, y: number) => { x: number; z: number };

interface Stander { m: Marker; at: number; npc: NpcHandle | null }
interface Walker { npc: NpcHandle; k: number; dir: 1 | -1; side: number; speed: number }

export class People {
  readonly walkers: Walker[] = [];
  private standers: Stander[];
  private pupils: Stander[];
  private slow = 0;
  private next = 0;
  private centre: { x: number; z: number };

  constructor(private game: Game, hero: Hero, private toWorld: ToWorld, private floor: number) {
    this.standers = hero.markersOf('person').map((m, i) => ({ m, at: i, npc: null }));
    const seats = hero.markersOf('cseat');
    this.pupils = seats.filter((_, i) => (i * 7) % 5 === 0).map((m, i) => ({ m, at: i, npc: null }));
    this.centre = toWorld(24, 28);
  }

  /** 0..1: how busy the wing is */
  static busy(h: number): number {
    if (h >= 8 && h < 17.5) return 1;
    if ((h >= 7 && h < 8) || (h >= 17.5 && h < 21)) return 0.5;
    return h >= 21 || h < 1 ? 0.2 : 0.1;
  }

  /** is there a class in C301 now? */
  static classOn(h: number): boolean {
    return h >= 8 && h < 17 && !(h >= 13 && h < 14);
  }

  taken(m: Marker): boolean {
    return this.pupils.some((p) => p.m === m && !!p.npc?.alive);
  }

  private keep(list: Stander[], want: (s: Stander) => boolean, near: number, make: (s: Stander, n: NpcService) => NpcHandle, npc: NpcService): void {
    const p = this.game.player.body.position;
    for (const s of list) {
      const d = Math.hypot(p.x - s.m.position.x, p.z - s.m.position.z);
      if (s.npc && (!s.npc.alive || d > near + 12 || !want(s))) {
        if (s.npc.alive) npc.remove(s.npc);
        s.npc = null;
      } else if (!s.npc && d < near && want(s)) s.npc = make(s, npc);
    }
  }

  private refresh(npc: NpcService): void {
    const h = this.game.env.hours;
    const busy = People.busy(h);
    this.keep(this.standers, (s) => ((s.at * 3) % 10) / 10 < busy, 60, (s, n) => {
      const e = s.m.extras;
      return n.spawn({ x: s.m.position.x, y: s.m.position.y, z: s.m.position.z, heading: s.m.heading, role: 'student', sex: e.sex === 'm' || e.sex === 'f' ? e.sex : undefined, lines: [String(e.line)], range: 75, free: true });
    }, npc);
    this.keep(this.pupils, () => People.classOn(h), 26, (s, n) => {
      const q = s.m.position;
      const a = n.spawn({ x: q.x, y: q.y - 0.46, z: q.z, heading: s.m.heading, role: 'student', pose: 'sit', lines: CLASS_LINES[s.at % CLASS_LINES.length], range: 40, free: true });
      a.sit(true, 'bench', q.y);
      return a;
    }, npc);

    const p = this.game.player.body.position;
    const near = Math.hypot(p.x - this.centre.x, p.z - this.centre.z) < 85;
    const want = near ? Math.round(5 * busy) : 0;
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      if (w.npc.alive && i < want) continue;
      if (w.npc.alive) npc.remove(w.npc);
      this.walkers.splice(i, 1);
    }
    while (this.walkers.length < want) {
      const n = this.next++;
      const dir: 1 | -1 = n % 2 ? -1 : 1;
      // spread along the street, never right in front of the player
      const k = [5, 7, 3, 6, 8][n % 5];
      const a = this.point(k, dir * 0.6);
      if (Math.hypot(a.x - p.x, a.z - p.z) < 6) break;
      const h2 = npc.spawn({ x: a.x, y: this.floor, z: a.z, role: 'student', lines: WALK_LINES[n % WALK_LINES.length], sex: n % 5 === 3 ? 'm' : undefined, range: 80, free: true });
      this.walkers.push({ npc: h2, k: k + dir, dir, side: dir * (0.45 + 0.25 * (n % 3)), speed: 1.15 + 0.12 * (n % 4) });
    }
  }

  /** route point k, moved sideways so that people keep left of each other */
  private point(k: number, side: number): { x: number; z: number } {
    const a = STREET[Math.max(0, k - 1)];
    const b = STREET[Math.min(STREET.length - 1, k + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return this.toWorld(STREET[k][0] - ((b[1] - a[1]) / l) * side, STREET[k][1] + ((b[0] - a[0]) / l) * side);
  }

  update(dt: number): void {
    const npc = this.game.service<NpcService>('npc');
    if (!npc) return;
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.6;
      this.refresh(npc);
    }
    for (const w of this.walkers) {
      if (!w.npc.alive) continue;
      if (w.k < 0 || w.k >= STREET.length) {
        w.dir = -w.dir as 1 | -1;
        w.side = -w.side;
        w.k += w.dir * 2;
      }
      const t = this.point(w.k, w.side);
      if (Math.hypot(t.x - w.npc.position.x, t.z - w.npc.position.z) < 0.5) w.k += w.dir;
      else w.npc.steer(t.x, t.z, w.speed);
    }
  }
}
