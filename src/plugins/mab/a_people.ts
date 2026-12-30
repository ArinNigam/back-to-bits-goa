// Who is about on the A side: students walking the lower passage between the Placement Unit and the cafeteria, some
// standing about, one waiting at Pragati. They exist only while the player is near, more by day, hardly any at night.
import type { Game } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';
import type { NpcHandle, NpcService } from '../npc/types';
import { People } from './people';

/** The passage in plan coordinates of blender/mab_a.py [u into the block, v towards the dome]: west arch to the cafeteria. */
export const PASSAGE: [number, number][] = [
  [15.9, 1.6], [15.9, 12.0], [15.9, 25.0], [15.9, 38.0], [15.9, 49.5], [15.9, 61.0], [18.0, 64.6], [24.2, 68.4], [29.6, 71.6], [30.6, 73.6], [30.6, 76.6],
];

const LINES = [
  ['Pragati se printout, IC se chai. Assignment ka full process.'],
  ['Placement Unit ke saamne se seedha chalo, awaaz bhi formal kar lo.'],
  ['Barish mein yahi raasta best hai. Joote bhi sookhe, attendance bhi.'],
  ['Upar B-Dome hai aur hum neeche shortcut mein. VIP entry.'],
  ['Do rupaye ka printout, pandrah minute ki line.'],
];

export type ToWorld = (u: number, v: number) => { x: number; z: number };

interface Stander { m: Marker; at: number; npc: NpcHandle | null }
interface Walker { npc: NpcHandle; k: number; dir: 1 | -1; side: number; speed: number }

export class PassagePeople {
  readonly walkers: Walker[] = [];
  readonly standers: Stander[];
  private slow = 0;
  private next = 0;
  private centre: { x: number; z: number };

  constructor(private game: Game, hero: Hero, private toWorld: ToWorld, private floor: number, private shopOpen: () => boolean) {
    this.standers = hero.markersOf('person').map((m, i) => ({ m, at: i, npc: null }));
    this.centre = toWorld(18, 36);
  }

  private refresh(npc: NpcService): void {
    const busy = People.busy(this.game.env.hours);
    const p = this.game.player.body.position;
    for (const s of this.standers) {
      const q = s.m.position;
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      const want = s.m.extras.shop ? this.shopOpen() && busy >= 0.5 : ((s.at * 3 + 2) % 10) / 10 < busy;
      if (s.npc && (!s.npc.alive || d > 72 || !want)) {
        if (s.npc.alive) npc.remove(s.npc);
        s.npc = null;
      } else if (!s.npc && d < 60 && want) {
        const e = s.m.extras;
        s.npc = npc.spawn({ x: q.x, y: q.y, z: q.z, heading: s.m.heading, role: 'student', sex: e.sex === 'm' || e.sex === 'f' ? e.sex : undefined, lines: [String(e.line)], range: 70, free: true });
      }
    }
    const near = Math.hypot(p.x - this.centre.x, p.z - this.centre.z) < 80;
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
      const k = [2, 6, 4, 8, 1][n % 5];
      const a = this.point(k, dir * 0.6);
      if (Math.hypot(a.x - p.x, a.z - p.z) < 6) break; // never pop up in front of the player
      const h = npc.spawn({ x: a.x, y: this.floor, z: a.z, role: 'student', lines: LINES[n % LINES.length], range: 75, free: true });
      this.walkers.push({ npc: h, k: k + dir, dir, side: dir * (0.45 + 0.2 * (n % 3)), speed: 1.15 + 0.12 * (n % 4) });
    }
  }

  /** route point k, moved sideways so that people keep clear of each other */
  private point(k: number, side: number): { x: number; z: number } {
    const a = PASSAGE[Math.max(0, k - 1)];
    const b = PASSAGE[Math.min(PASSAGE.length - 1, k + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const s = k >= PASSAGE.length - 2 ? side * 0.4 : side; // the cafeteria door is narrow
    return this.toWorld(PASSAGE[k][0] - ((b[1] - a[1]) / l) * s, PASSAGE[k][1] + ((b[0] - a[0]) / l) * s);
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
      if (w.k < 0 || w.k >= PASSAGE.length) {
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
