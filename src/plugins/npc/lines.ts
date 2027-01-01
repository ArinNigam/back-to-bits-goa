// Dialogue lines (public/data/lines.json): grouped by place, role, time of day, rain and exam
// season. The picker avoids repeating itself.
export interface LinesData {
  greet: string[];
  generic: string[];
  time: Record<string, string[]>;
  rain: string[];
  exam: string[];
  place: Record<string, string[]>;
  role: Record<string, string[]>;
  overheard: string[];
  friend: {
    answer: string[];
    arrive: string[];
    idle: string[];
    place: Record<string, string[]>;
    rain: string[];
    time: Record<string, string[]>;
    suggest: string[];
    lead: string[];
    wait: string[];
    reached: string[];
    bye: string[];
    sit: string[];
    busy: string[];
    lost: string[];
    decline: string[];
    noanswer: string[];
    /** places a friend may propose, with the hours (0..27, past midnight = 24+) when it makes sense */
    suggestions: { place: string; text: string; from?: number; to?: number }[];
  };
  /** the people in the phone */
  friends: FriendData[];
  dog: { pet: string[]; bark: string[] };
  names: string[];
  /** the names in `names` that are women's: a name always goes with the right look and verb forms */
  girls?: string[];
}

export interface FriendData {
  id: string;
  name: string;
  about: string;
  /** place id of the hostel they come from */
  hostel: string;
  shirt: number;
  pants: number;
  shorts: boolean;
  /** hair style, see looks.ts */
  hair: number;
  /** backpack colour, -1 for none */
  pack: number;
  /** 'f' for a woman; decides the look, the hostel rules and the verb forms of the shared lines */
  sex?: 'm' | 'f';
  answer: string[];
  idle: string[];
  likes: string[];
}

export interface LineContext {
  place?: string | null;
  role?: string | null;
  hour: number;
  rain: number;
  exam?: boolean;
}

export function timeKey(h: number): string {
  if (h < 5) return 'late';
  if (h < 11) return 'morning';
  if (h < 16) return 'noon';
  if (h < 20) return 'evening';
  return 'night';
}

const EMPTY: LinesData = {
  greet: ['Aur bhai, kya haal?'],
  generic: ['Lite le yaar.'],
  time: {},
  rain: [],
  exam: [],
  place: {},
  role: {},
  overheard: [],
  friend: { answer: ['Haan bol!'], arrive: ['Aa gaya!'], idle: [], place: {}, rain: [], time: {}, suggest: [], lead: [], wait: [], reached: [], bye: ['Chal, milte hain.'], sit: [], busy: [], lost: [], decline: [], noanswer: [], suggestions: [] },
  friends: [],
  dog: { pet: ['Bhow!'], bark: ['Bhow!'] },
  names: ['Dost'],
};

export class Lines {
  private recent: string[] = [];
  private pool: string[] = [];
  private men: string[];
  private women: string[];

  constructor(readonly data: LinesData) {
    const girls = new Set(data.girls ?? []);
    this.men = data.names.filter((n) => !girls.has(n));
    this.women = data.names.filter((n) => girls.has(n));
    if (!this.men.length) this.men = data.names;
    if (!this.women.length) this.women = data.names;
  }

  static async load(url = 'data/lines.json'): Promise<Lines> {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as Partial<LinesData>;
      return new Lines({ ...EMPTY, ...d, friend: { ...EMPTY.friend, ...(d.friend ?? {}) }, dog: { ...EMPTY.dog, ...(d.dog ?? {}) } });
    } catch (err) {
      console.warn('[npc] lines.json missing, using the built-in few', err);
      return new Lines(EMPTY);
    }
  }

  count(): number {
    let n = 0;
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) n += v.length;
      else if (v && typeof v === 'object') for (const k of Object.values(v)) walk(k);
    };
    const d = this.data;
    walk([d.greet, d.generic, d.time, d.rain, d.exam, d.place, d.role, d.overheard, d.dog]);
    for (const [k, v] of Object.entries(d.friend)) if (k !== 'suggestions') walk(v);
    for (const s of d.friend.suggestions) if (s.text) n++;
    for (const f of d.friends) n += f.answer.length + f.idle.length;
    return n;
  }

  /** One line out of several lists, never one of the last dozen said. */
  from(...lists: (string[] | undefined)[]): string {
    const pool = this.pool;
    pool.length = 0;
    for (const l of lists) if (l) for (const s of l) if (!this.recent.includes(s)) pool.push(s);
    if (!pool.length) for (const l of lists) if (l) for (const s of l) if (l.length < 2 || s !== this.recent[this.recent.length - 1]) pool.push(s);
    if (!pool.length) return 'Lite.';
    const s = pool[Math.floor(Math.random() * pool.length)];
    this.recent.push(s);
    if (this.recent.length > 14) this.recent.shift();
    return s;
  }

  /** What someone says when you walk up and talk. */
  talk(c: LineContext): string {
    const d = this.data;
    const r = Math.random();
    if (c.role && d.role[c.role]?.length) {
      // people at work (guards, librarians, professors...) only ever say their own lines: the lists for places,
      // hours and rain are written for students
      if (c.role !== 'wingie') return this.from(d.role[c.role]);
      if (r < 0.8) return this.from(d.role[c.role], c.place ? d.place[c.place] : undefined);
    }
    if (c.rain > 0.3 && r < 0.4) return this.from(d.rain);
    if (c.exam && r < 0.5) return this.from(d.exam);
    if (c.place && d.place[c.place]?.length && r < 0.72) return this.from(d.place[c.place]);
    if (r < 0.82) return this.from(d.time[timeKey(c.hour)], d.generic);
    if (r < 0.9) return this.from(d.greet);
    return this.from(d.generic, d.exam);
  }

  /** A line caught in passing. */
  overheard(c: LineContext): string {
    const d = this.data;
    const r = Math.random();
    if (c.rain > 0.3 && r < 0.35) return this.from(d.rain);
    if (c.place && d.place[c.place]?.length && r < 0.5) return this.from(d.place[c.place]);
    if (r < 0.65) return this.from(d.time[timeKey(c.hour)]);
    return this.from(d.overheard, c.exam ? d.exam : undefined);
  }

  /**
   * True when a name on a speech bubble is a woman's (a student's first name, or a friend in the phone).
   * For lines that reach the screen without going through the speaker: "{raha|rahi}" still has to match.
   */
  isWoman(name: string): boolean {
    if (this.women !== this.data.names && this.women.includes(name)) return true;
    for (const f of this.data.friends) if (f.name === name) return f.sex === 'f';
    return false;
  }

  /** A first name for a student: a man's for a man, a woman's for a woman. */
  name(i: number, woman = false): string {
    const n = woman ? this.women : this.men;
    return n[((i % n.length) + n.length) % n.length];
  }
}
