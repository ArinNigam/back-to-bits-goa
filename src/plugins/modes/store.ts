// Everything the modes plugin remembers between visits: one object under the save key `modes`.
import type { Game } from '../../core/game';

/** 0 none, 1 bronze, 2 silver, 3 gold */
export type Medal = 0 | 1 | 2 | 3;

export interface Best {
  /** seconds for timed challenges, a count for counted ones */
  value: number;
  /** the best medal ever won here (it stays when a daily challenge moves on) */
  medal: Medal;
  runs: number;
  wins: number;
  /** real date of the best result, YYYY-MM-DD */
  day: string;
}

export interface Keepsake {
  id: string;
  title: string;
  text: string;
  place?: string;
}

export interface ModesSave {
  v: 1;
  best: Record<string, Best>;
  /** ids of the collectibles found */
  found: string[];
  /** index of the next step of the first-ten-minutes thread; -1 = finished or skipped */
  thread: number;
  /** metres moved by the player */
  walked: number;
  /** seconds spent in each place, for the favourite spot */
  stay: Record<string, number>;
  /** moments announced by other plugins with the `keepsake` event */
  keepsakes: Keepsake[];
  postcards: number;
  /** times the player came back through the gate after 10:30 pm */
  lateNights: number;
  /** what the player typed on the campus card; never leaves this browser */
  name: string;
}

const KEY = 'modes';

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "30 Dec 2026" */
export function prettyDate(d = new Date()): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function blank(): ModesSave {
  return { v: 1, best: {}, found: [], thread: 0, walked: 0, stay: {}, keepsakes: [], postcards: 0, lateNights: 0, name: '' };
}

export class Store {
  data: ModesSave;
  private dirty = false;
  private since = 0;

  constructor(private game: Game) {
    const raw = game.save.get<Partial<ModesSave> | null>(KEY, null);
    this.data = { ...blank(), ...(raw && raw.v === 1 ? raw : {}) };
  }

  /** Write now (after something the player would hate to lose). */
  save(): void {
    this.dirty = false;
    this.since = 0;
    this.game.save.set(KEY, this.data);
  }

  /** Mark changed; written at most every few seconds (distance walked, time spent). */
  touch(): void {
    this.dirty = true;
  }

  tick(dt: number): void {
    if (!this.dirty) return;
    this.since += dt;
    if (this.since > 8) this.save();
  }

  reset(): void {
    this.data = blank();
    this.save();
  }

  medals(): [number, number, number] {
    const n: [number, number, number] = [0, 0, 0];
    for (const b of Object.values(this.data.best)) if (b.medal > 0) n[b.medal - 1]++;
    return n;
  }

  /** The place the player has spent the most time in (at least a minute), or null. */
  favourite(): string | null {
    let best: string | null = null;
    let most = 60;
    for (const [id, s] of Object.entries(this.data.stay)) {
      if (s > most) {
        most = s;
        best = id;
      }
    }
    return best;
  }
}
