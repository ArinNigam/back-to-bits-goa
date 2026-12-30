// The challenges and the thing that runs one: start point, clock, targets to touch, medals, best results.
//
// All of the run's logic lives in fixedUpdate (exact 60 Hz steps), so a result never depends on the frame rate
// and a test can play a whole challenge with `game.bot.simPath` while the game is paused.
import type { Game } from '../../core/game';
import { today, type Best, type Medal, type Store } from './store';
import { PAGES } from './items';

export interface Target {
  x: number;
  y: number;
  z: number;
  /** horizontal reach, metres */
  r: number;
  /** vertical tolerance, metres (a floor above must not count) */
  dy: number;
  label: string;
  done: boolean;
  /** seconds the player has to stay inside (an order being packed) */
  hold?: number;
  held?: number;
  /** height of the light column drawn over it */
  tall: number;
  /** id of a named place, for the map marker's colour and the daily set */
  place?: string;
}

export interface Run {
  def: ChallengeDef;
  /** seconds since "go" */
  t: number;
  /** seconds until "go"; the player stands still meanwhile */
  countdown: number;
  targets: Target[];
  /** targets must be touched in the order given */
  ordered: boolean;
  done: number;
  /** bronze, silver, gold */
  medals: [number, number, number];
  limit: number;
  /** the count so far for counted challenges */
  value: number;
  /** 0..1 bar under the timer (the Maggi's warmth); -1 = none */
  meter: number;
  meterLabel: string;
  /** one extra line for the HUD, set by a challenge's own step */
  note: string;
  /** no result card, no toasts (tests and the bot) */
  quiet: boolean;
  data: Record<string, any>;
}

export interface Outcome {
  id: string;
  title: string;
  kind: 'time' | 'count';
  value: number;
  medal: Medal;
  /** finished inside the limit (a medal is not needed for that) */
  won: boolean;
  newBest: boolean;
  /** the best before this run, if any */
  prev: Best | null;
  reason: 'done' | 'time' | 'cold' | 'quit';
  medals: [number, number, number];
  line: string;
  done: number;
  total: number;
}

export interface ChallengeDef {
  id: string;
  /** challenges of one group share a beacon and are offered as variants on its card */
  group: string;
  title: string;
  /** English label for the beacon and challenge picker when it differs from the title. */
  prompt?: string;
  /** short name of the variant ("LT-1") */
  short: string;
  tagline: string;
  goal: string;
  tip: string;
  kind: 'time' | 'count';
  /** bronze, silver, gold: seconds at most, or a count at least. May be replaced in setup(). */
  medals: [number, number, number];
  limit: number;
  /** game clock at the start and at the limit */
  clock?: [number, number];
  /** a service that must exist (the cycle) */
  needs?: string;
  /** where its glowing beacon stands; only the first of a group has one */
  beacon?: (g: Game) => { x: number; y: number; z: number };
  start(g: Game): { x: number; y: number; z: number; heading: number };
  /** medal marks that depend on the day or the map, worked out without starting anything (for the card) */
  plan?(g: Game): { medals: [number, number, number]; limit: number };
  setup(run: Run, g: Game): void;
  step?(run: Run, g: Game, dt: number, runner: Runner): void;
  /** a target was touched */
  touched?(run: Run, t: Target, g: Game): void;
  /** the challenge's own button (keep-ups on a touch screen) */
  action?(run: Run, g: Game): void;
  actionLabel?: string;
  cleanup?(run: Run, g: Game): void;
  /** lines for bronze, silver, gold, and for not making it */
  lines: [string, string, string];
  fail: string;
}

// ---------------------------------------------------------------- helpers

const RUN_SPEED = 6.3;

function ground(g: Game, x: number, z: number): number {
  const h = g.campus.heightAt(x, z);
  return g.physics.groundBelow(x, h + 1.4, z, 3) ?? h;
}

/** The spot outside a place's main door: the landmark's own marker when its model is in, a measured point otherwise. */
function entrance(g: Game, place: string, fx: number, fy: number, fz: number): { x: number; y: number; z: number } {
  for (const m of g.heroes.markers('entrance')) if (m.extras.place === place) return { x: m.position.x, y: m.position.y, z: m.position.z };
  return { x: fx, y: fy, z: fz };
}

function room(g: Game): { x: number; y: number; z: number; heading: number } {
  const m = g.heroes.marker('ah_hostel', 'spawn', 'player');
  return m ? { x: m.position.x, y: m.position.y, z: m.position.z, heading: m.heading } : { x: 17.26, y: 73.01, z: -76.14, heading: -0.779 };
}

function counter(g: Game): { x: number; y: number; z: number } {
  const m = g.heroes.marker('mess_a', 'mess', 'plates');
  return m ? { x: m.position.x, y: m.position.y, z: m.position.z } : { x: -17.23, y: 70.78, z: -43.94 };
}

function target(p: { x: number; y: number; z: number }, label: string, r: number, extra: Partial<Target> = {}): Target {
  return { x: p.x, y: p.y, z: p.z, r, dy: 2.2, label, done: false, tall: 40, ...extra };
}

function outdoors(g: Game, x: number, z: number, heading: number): { x: number; y: number; z: number; heading: number } {
  return { x, y: ground(g, x, z), z, heading };
}

/** mulberry32: the same numbers for the same seed on every machine */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function medalFor(kind: 'time' | 'count', value: number, m: [number, number, number]): Medal {
  if (kind === 'time') return value <= m[2] ? 3 : value <= m[1] ? 2 : value <= m[0] ? 1 : 0;
  return value >= m[2] ? 3 : value >= m[1] ? 2 : value >= m[0] ? 1 : 0;
}

export function formatValue(kind: 'time' | 'count', v: number, tenths = true): string {
  if (kind === 'count') return String(Math.round(v));
  const m = Math.floor(v / 60);
  const s = v - m * 60;
  return tenths ? `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}` : `${m}:${String(Math.floor(s)).padStart(2, '0')}`;
}

export const MEDAL_NAME = ['', 'Bronze', 'Silver', 'Gold'];

// ---------------------------------------------------------------- late for class

function late(id: string, short: string, title: string, clock: [number, number], dest: (g: Game) => { x: number; y: number; z: number }, text: { tagline: string; goal: string; lines: [string, string, string]; fail: string }, medals: [number, number, number], limit: number, r = 3.6): ChallengeDef {
  return {
    id,
    group: 'late',
    title,
    short,
    kind: 'time',
    medals,
    limit,
    clock,
    tip: 'Naksha ka raasta lamba hai. Lawns aur shortcuts tumhe yaad honge.',
    start: room,
    setup(run, g) {
      run.targets = [target(dest(g), short, r, { dy: 3 })];
    },
    ...text,
  };
}

const LATE: ChallengeDef[] = [
  {
    ...late(
      'late_lt1',
      'LT-1',
      'Late for class',
      [7 + 52 / 60, 8],
      (g) => entrance(g, 'lt1', 330.98, 63.69, -144.09),
      {
        tagline: '7:52 ho gaye. Tut 8:00 baje LT-1 mein hai.',
        goal: 'Room 217 se LT-1 ke darwaze tak, 8 bajne se pehle. Raasta tumhara.',
        lines: ['Sir ne ghoor ke dekha, par attendance lag gayi.', 'Last bench mil gayi. Saans abhi tak phool rahi hai.', 'Sir se pehle pahunch gaye. Aaj kuch toh gadbad hai.'],
        fail: '8:00 baj gaye. Darwaza band, attendance gayi. Proxy bhi nahi lagi.',
      },
      // the bot (perfect line, down the stairs at a run) takes 69.8 s
      [125, 95, 80],
      125,
    ),
    beacon: (g) => {
      const e = entrance(g, 'ah2', 13.83, 69.44, -68.52);
      return { x: e.x + 2.6, y: e.y, z: e.z + 2.2 };
    },
  },
  late(
    'late_dlt',
    'DLT-9',
    'Late for class: D side',
    [8 + 51 / 60, 9],
    (g) => {
      const n = g.nav?.nearest(438, -110) ?? { x: 432.6, z: -128.5 };
      return { x: n.x, y: ground(g, n.x, n.z), z: n.z };
    },
    {
      tagline: '8:51. Nau baje ka lecture DLT-9 mein, poora campus paar.',
      goal: 'Room 217 se D-Spine ke DLT-9 tak, 9 bajne se pehle.',
      lines: ['Pahunch gaye. Aadha lecture toh saans lene mein gaya.', 'D side tak daud ke aaye, phir bhi time pe. Respect.', 'AH-2 se DLT, itni jaldi? Cycle waale bhi peeche reh gaye.'],
      fail: 'Nau baj gaye. D side door hai, sabko pata hai. Agli baar jaldi uthna.',
    },
    // bot: 86.0 s
    [150, 116, 98],
    150,
    5,
  ),
  late(
    'late_lib',
    'Library',
    'Lib ki seat',
    [8 + 53 / 60, 9],
    (g) => entrance(g, 'library', 250.27, 70.83, -56.63),
    {
      tagline: 'Compre season. Lib 9 baje khulti hai aur AC ke neeche ek hi seat hai.',
      goal: 'Room 217 se library ke darwaze tak, 9 bajne se pehle.',
      lines: ['Seat mili, par pankhe ke neeche. Chalega.', 'Khidki wali seat. Bag rakh diya, ab chai.', 'AC ke neeche wali seat tumhari. Ghotu log dekhte reh gaye.'],
      fail: 'Lib khul gayi aur saari seats pe bag rakhe hain. Wapas room.',
    },
    // bot: 54.3 s
    [100, 74, 62],
    100,
  ),
];

// ---------------------------------------------------------------- mess before it shuts

const MESS: ChallengeDef = {
  id: 'mess_run',
  group: 'mess',
  title: 'Mess before it shuts',
  prompt: 'Lunch rush',
  short: 'A-Mess',
  tagline: 'D side ka lecture 2:07 pe chhoota. A-Mess 2:15 pe band.',
  goal: 'DLT ke bahar se A-Mess ke plate counter tak, lunch band hone se pehle.',
  tip: 'Andar ghus ke plates tak jaana hai. Darwaze pe rukna nahi.',
  kind: 'time',
  // bot: 86.6 s, all the way in to the plates
  medals: [150, 116, 98],
  limit: 150,
  clock: [14 + 7 / 60, 14.25],
  beacon: (g) => outdoors(g, 488.5, -144.8, 0),
  start: (g) => outdoors(g, 488.5, -144.8, -Math.PI / 2),
  setup(run, g) {
    run.targets = [target(counter(g), 'Plate counter', 1.9, { dy: 1.6, tall: 9 })];
  },
  lines: ['Thali mil gayi. Dal thandi hai, par mili toh.', 'Roti abhi garam hai. Mess wale bhaiya bhi impressed.', 'Counter khula, line khaali. Aaj paneer bhi bacha hai.'],
  fail: '2:15. Shutter gir gaya. "Kal aana beta." Ab Gaza hi sahara hai.',
};

// ---------------------------------------------------------------- ANC run

/** seconds the Maggi stays warm after it is packed (the bot is back in the room 20.4 s after the counter) */
const COOL = 34;

const ANC: ChallengeDef = {
  id: 'anc_run',
  group: 'anc',
  title: 'ANC run',
  short: 'ANC',
  tagline: 'Raat ke 11:40. Wing ne bola: "Bhai, ANC se Maggi le aa."',
  goal: 'Room 217 se A-Mess ke night canteen counter tak, aur Maggi thandi hone se pehle wapas room mein.',
  tip: 'Counter pe order pack hone tak ruko. Uske baad Maggi thandi hoti jaati hai.',
  kind: 'time',
  // bot: 42.2 s for the whole round
  medals: [72, 58, 49],
  limit: 95,
  clock: [23 + 40 / 60, 23 + 52 / 60],
  beacon: (g) => {
    const e = entrance(g, 'a_mess', 4.75, 70.33, -58.18);
    return { x: e.x + 2.4, y: e.y, z: e.z - 2.4 };
  },
  start: room,
  setup(run, g) {
    const r = room(g);
    run.ordered = true;
    run.targets = [target(counter(g), 'ANC counter', 1.9, { dy: 1.6, hold: 1.2, tall: 9 }), target(r, 'Room 217', 1.5, { dy: 1.2, tall: 3 })];
  },
  touched(run, t, g) {
    if (t.label !== 'ANC counter') return;
    run.data.pick = run.t;
    run.meterLabel = 'Maggi';
    if (!run.quiet) {
      g.events.emit('say', { who: 'ANC wale bhaiya', text: 'Cheese Maggi, parcel. Bhaago, thandi ho jayegi!', x: t.x, y: t.y + 1.7, z: t.z, ms: 2600 });
      g.events.emitAny('sfx', { name: 'paper', volume: 0.6 });
    }
  },
  step(run, _g, _dt, runner) {
    if (run.data.pick === undefined) {
      const t = run.targets[0];
      run.note = t.held ? 'Pack ho rahi hai...' : '';
      return;
    }
    run.note = '';
    run.meter = Math.max(0, 1 - (run.t - run.data.pick) / COOL);
    if (run.meter <= 0) runner.finish('cold');
  },
  lines: ['Maggi gunguni hai. Wing ne phir bhi do minute mein khatam kar di.', 'Garam Maggi, khush wing. Aaj ke hero tum.', 'Bhaap abhi tak nikal rahi hai. Wing ne khade hoke taali bajayi.'],
  fail: 'Maggi thandi aur chipki hui. Wing ne dekha, phir tumhe dekha. Lite.',
};

// ---------------------------------------------------------------- campus darshan

/** Places a darshan may ask for. The day's five are drawn from here, the same for everybody on that date. */
const DARSHAN_POOL = ['library', 'lt1', 'lt3', 'a_mess', 'gaza', 'ice_n_spice', 'food_king', 'sac', 'shopping_complex', 'ah1', 'ah3', 'ic', 'subspot', 'flag_lawns', 'central_lawns', 'c_mess', 'football_ground', 'volleyball', 'dlt9', 'auditorium', 'medical_centre', 'ch3', 'red_chillies', 'cricket_ground'];
const DOME = { x: 226.95, y: 68.06, z: -160.08, heading: 2.339 };

function domeStart(g: Game): { x: number; y: number; z: number; heading: number } {
  const m = g.heroes.marker('b_dome', 'spawn', 'porch');
  return m ? { x: m.position.x, y: m.position.y, z: m.position.z, heading: m.heading } : { ...DOME };
}

function touchPoint(g: Game, id: string): { x: number; y: number; z: number } | null {
  const p = g.places.get(id);
  if (!p) return null;
  for (const m of g.heroes.markers('entrance')) if (m.extras.place === id) return { x: m.position.x, y: m.position.y, z: m.position.z };
  const n = g.nav?.nearest(p.door?.x ?? p.x, p.door?.z ?? p.z) ?? { x: p.x, z: p.z };
  return { x: n.x, y: ground(g, n.x, n.z), z: n.z };
}

/** Length of the shortest open tour from `from` through every point (straight lines). */
function tour(from: { x: number; z: number }, pts: { x: number; z: number }[]): number {
  let best = Infinity;
  const used = pts.map(() => false);
  const go = (x: number, z: number, left: number, len: number): void => {
    if (len >= best) return;
    if (!left) {
      best = len;
      return;
    }
    for (let i = 0; i < pts.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      go(pts[i].x, pts[i].z, left - 1, len + Math.hypot(pts[i].x - x, pts[i].z - z));
      used[i] = false;
    }
  };
  go(from.x, from.z, pts.length, 0);
  return best;
}

/** The five places of a date. Draws from the pool with the date as the seed until the round is a fair length. */
export function darshanSet(g: Game, day = today()): string[] {
  const seed = Number(day.replace(/-/g, ''));
  const ids = DARSHAN_POOL.filter((id) => g.places.get(id));
  let pick: string[] = ids.slice(0, 5);
  for (let k = 0; k < 40; k++) {
    const rand = rng(seed * 31 + k);
    const bag = ids.slice();
    pick = [];
    while (pick.length < 5 && bag.length) pick.push(bag.splice(Math.floor(rand() * bag.length), 1)[0]);
    // judged on the catalogue's own coordinates, so the set does not depend on which models have loaded
    const len = tour(DOME, pick.map((id) => g.places.get(id)!));
    if (len > 820 && len < 1500) break;
  }
  return pick;
}

// The bot's round comes to about 1.05 x this par (164.5 s against 156.5 on the day it was tuned).
const DARSHAN_PAR = 1.12;
/** bronze, silver, gold and the limit, as multiples of par */
const DARSHAN_MARKS = [2.0, 1.5, 1.2, 2.6];

function darshanTargets(g: Game): Target[] {
  const out: Target[] = [];
  for (const id of darshanSet(g)) {
    const p = touchPoint(g, id);
    const pl = g.places.get(id);
    if (p && pl) out.push(target(p, pl.short ?? pl.name, 5, { dy: 4, place: id }));
  }
  return out;
}

const DARSHAN: ChallengeDef = {
  id: 'darshan',
  group: 'darshan',
  title: 'Campus darshan',
  prompt: 'Campus tour',
  short: 'Aaj ka',
  tagline: 'Paanch jagah, koi bhi order. Aaj ki list sabke liye ek hi hai.',
  goal: 'B-Dome se shuru karke aaj ki paanch jagah chhoo aao. Sabse chhota raasta jeetega.',
  tip: 'Daudne se pehle naksha dekh lo: order hi sab kuch hai. List roz badalti hai.',
  kind: 'time',
  medals: [420, 320, 260],
  limit: 520,
  beacon: (g) => {
    const s = domeStart(g);
    return { x: s.x, y: s.y, z: s.z };
  },
  start: domeStart,
  plan(g) {
    // par: the shortest round at a flat-out run, with room for the buildings in the way
    const par = (tour(domeStart(g), darshanTargets(g)) / RUN_SPEED) * DARSHAN_PAR;
    return { medals: [Math.round(par * DARSHAN_MARKS[0]), Math.round(par * DARSHAN_MARKS[1]), Math.round(par * DARSHAN_MARKS[2])], limit: Math.round(par * DARSHAN_MARKS[3]) };
  },
  setup(run, g) {
    run.targets = darshanTargets(g);
    const plan = this.plan!(g);
    run.medals = plan.medals;
    run.limit = plan.limit;
    run.data.day = today();
  },
  lines: ['Paanchon jagah ho gayi. Thoda ghoom ke, par ho gayi.', 'Badhiya route. Campus ab bhi pairon ko yaad hai.', 'Ekdum seedha raasta. Tum naksha nahi dekhte, naksha tumhe dekhta hai.'],
  fail: 'Time khatam. Campus bada hai, order soch ke phir try karo.',
};

// ---------------------------------------------------------------- notes before compre

const NOTES: ChallengeDef = {
  id: 'notes',
  group: 'notes',
  title: 'Notes before compre',
  prompt: 'Find your notes',
  short: 'Lawns',
  tagline: 'Hawa chali aur Thermo ke notes poore Central Lawns pe ud gaye.',
  goal: `Saare ${PAGES.length} panne ikatthe karo, compre ki ghanti bajne se pehle.`,
  tip: 'Har panne pe safed roshni hai. Jhaadiyon ke upar se kood sakte ho.',
  kind: 'time',
  // bot: 83.9 s with the best order it could find
  medals: [150, 116, 97],
  limit: 150,
  beacon: (g) => outdoors(g, 26.75, 36.74, 0),
  start: (g) => outdoors(g, 26.75, 36.74, Math.PI),
  setup(run, g) {
    run.targets = PAGES.map(([x, z], i) => target({ x, y: g.campus.heightAt(x, z), z }, `Panna ${i + 1}`, 1.35, { dy: 2.5, tall: 7 }));
  },
  touched(run, _t, g) {
    if (!run.quiet) g.events.emitAny('sfx', { name: 'paper', volume: 0.55, pitch: 1 + run.done * 0.02 });
  },
  lines: ['Saare panne mil gaye. Order baad mein dekhenge.', 'Notes poore, time bhi bacha. Ab bas padhna baaki hai.', 'Itni tezi compre mein dikhao toh CG ten.'],
  fail: 'Ghanti baj gayi. Baaki panne ab juniors ko milenge.',
};

// ---------------------------------------------------------------- keep-ups

interface Ball {
  touches: number;
  pos: { x: number; y: number; z: number };
  velocity: { y: number };
  cooldown: number;
  body: unknown;
}
interface PropsApi {
  spawn(kind: string, x: number, y: number, z: number, yaw?: number, source?: string): Ball;
  remove(a: Ball): void;
  place(a: Ball, p: { x: number; y: number; z: number }): void;
  kick(a: Ball, power?: number): boolean;
}

const KEEP_HEIGHT = 1.05;

function dropBall(run: Run, g: Game): void {
  const props = g.service<PropsApi>('props');
  const ball = run.data.ball as Ball | undefined;
  if (!props || !ball) return;
  const p = g.player.body.position;
  const f = g.follow.yaw;
  run.data.at = { x: p.x - Math.sin(f) * 0.55, y: p.y + 0.14, z: p.z - Math.cos(f) * 0.55 };
  props.place(ball, run.data.at);
  run.data.seen = 0;
  run.data.streak = 0;
}

const KEEPUPS: ChallengeDef = {
  id: 'keepups',
  group: 'keepups',
  title: 'Keep-ups',
  short: 'Football',
  tagline: 'Football ground, ek ball, saath second.',
  goal: 'Ball ko zameen pe girne mat do. Lagataar sabse zyada keep-ups ginti mein aayenge.',
  tip: 'Neeche dekho aur ball girte waqt F tap karo. Hawa mein upar jaati ball ko dobara maara toh ginti zero.',
  kind: 'count',
  medals: [6, 14, 26],
  limit: 60,
  needs: 'props',
  beacon: (g) => outdoors(g, -77.1, -259.9, 0),
  start: (g) => outdoors(g, -77.1, -259.9, 0),
  actionLabel: 'Kick',
  setup(run, g) {
    const props = g.service<PropsApi>('props');
    if (!props) return;
    const p = g.player.body.position;
    run.data.ball = props.spawn('football', p.x, p.y + 0.14, p.z - 0.55, 0, 'modes');
    run.data.seen = 0;
    run.data.streak = 0;
    run.data.falling = false;
    run.data.h = 0;
    run.data.away = 0;
    g.follow.pitch = 0.66;
    g.follow.distance = Math.min(g.follow.distance, 3.6);
    run.note = 'Lagataar 0';
  },
  action(run, g) {
    const ball = run.data.ball as Ball | undefined;
    if (ball) g.service<PropsApi>('props')?.kick(ball, 0);
  },
  step(run, g, dt) {
    const ball = run.data.ball as Ball | undefined;
    if (!ball) return;
    const d = run.data;
    if (!d.placed) {
      // the pool gives a new ball its body a step or two after spawn()
      if (!ball.body) return;
      d.placed = true;
      dropBall(run, g);
    }
    const p = g.player.body.position;
    if (ball.touches > d.seen) {
      const clean = d.seen === 0 || (d.falling && d.h < KEEP_HEIGHT);
      if (clean) d.streak++;
      else {
        d.streak = 1;
        if (!run.quiet && run.t - (d.told ?? -9) > 4) {
          d.told = run.t;
          g.events.emit('toast', { text: 'Hawa mein do baar! Ball ko girne do, phir maaro.', kind: 'warn', ms: 2200 });
        }
      }
      if (d.streak > run.value) run.value = d.streak;
    } else if (ball.touches < d.seen) d.streak = 0;
    d.seen = ball.touches;
    d.falling = ball.velocity.y < -0.4;
    d.h = ball.pos.y - p.y;
    run.note = `Lagataar ${d.streak}`;
    // a ball that ran away comes back to the feet
    const far = Math.hypot(ball.pos.x - p.x, ball.pos.z - p.z) > 5 || !ball.body;
    d.away = far ? d.away + dt : 0;
    if (d.away > 1.6 && ball.body) {
      d.away = 0;
      dropBall(run, g);
    }
  },
  cleanup(run, g) {
    const ball = run.data.ball as Ball | undefined;
    if (ball) g.service<PropsApi>('props')?.remove(ball);
  },
  lines: ['Chhe se zyada. Shaam ke game mein jagah pakki.', 'Ball pair se chipki hui hai. Inter-hostel ke liye naam likhwa do.', 'Yeh keep-ups nahi, jaadu hai. Spree ki team dhoondh rahi hai tumhe.'],
  fail: 'Ball zyada der zameen pe rahi. "Bas last try" ek baar aur?',
};

// ---------------------------------------------------------------- cycle time trial (only when a cycle plugin exists)

interface CycleApi {
  riding?: boolean;
  spawn?: (x: number, z: number, heading: number) => number;
  mount?: (id?: number) => boolean;
  dismount?: () => boolean;
  /** the cycle plugin shows these "for tests and the curious": used to put the time-trial cycle back at the start */
  cycles?: unknown[];
  fleet?: { park?: (c: unknown, x: number, z: number, heading: number) => void };
}

/** A lap of the A side. The checkpoints are in order; the way between them is the rider's own. */
const LAP: [string, number, number][] = [
  ['Shopping complex', -153.03, -88.76],
  ['Gaza', -63.07, -35.99],
  ['A-Mess', 4.75, -58.18],
  ['SAC', -249.5, -80.5],
];
// The test's rider (no hops, wide berth, two falls) takes 203 s: that is bronze. A walker's bot would cover the
// same checkpoints in about 100 s, so silver and gold assume a rider who hops kerbs and knows the lanes.
/** m/s over the straight lines between checkpoints that a very good lap averages */
const LAP_SPEED = 4.2;
/** bronze, silver, gold and the limit, as multiples of par */
const LAP_MARKS = [1.9, 1.35, 1.05, 2.4];
/** the cycle the time trial put down; the same one is wheeled back for every run */
let lapCycle = -1;

function lapStart(g: Game): { x: number; y: number; z: number; heading: number } {
  const n = g.nav?.nearest(-249.5, -80.5) ?? { x: -249.5, z: -80.5 };
  return outdoors(g, n.x, n.z, Math.PI / 2);
}

/** The checkpoints, each on the nearest path, and the length of the lap in straight lines. */
function lap(g: Game): { targets: Target[]; length: number } {
  const s = lapStart(g);
  let length = 0;
  let px = s.x;
  let pz = s.z;
  const targets = LAP.map(([label, x, z]) => {
    const n = g.nav?.nearest(x, z) ?? { x, z };
    length += Math.hypot(n.x - px, n.z - pz);
    px = n.x;
    pz = n.z;
    return target({ x: n.x, y: ground(g, n.x, n.z), z: n.z }, label, 7, { dy: 4 });
  });
  return { targets, length };
}

const CYCLE: ChallengeDef = {
  id: 'cycle_tt',
  group: 'cycle',
  title: 'Cycle time trial',
  short: 'A side lap',
  tagline: 'SAC se ek lap: shops, Gaza, A-Mess aur wapas SAC. Beech ka raasta tumhara.',
  goal: 'Cycle pe saare checkpoint order mein paar karo. Paidal chhua toh nahi ginega.',
  tip: 'Dhalaan pe speed milti hai, mod se pehle brake. Gir gaye toh cycle uthao aur chalte raho.',
  kind: 'time',
  medals: [240, 180, 150],
  limit: 320,
  needs: 'cycle',
  beacon: (g) => {
    const s = lapStart(g);
    return { x: s.x, y: s.y, z: s.z };
  },
  start: lapStart,
  plan(g) {
    const par = lap(g).length / LAP_SPEED;
    return { medals: [Math.round(par * LAP_MARKS[0]), Math.round(par * LAP_MARKS[1]), Math.round(par * LAP_MARKS[2])], limit: Math.round(par * LAP_MARKS[3]) };
  },
  setup(run, g) {
    run.ordered = true;
    run.targets = lap(g).targets;
    const plan = this.plan!(g);
    run.medals = plan.medals;
    run.limit = plan.limit;
    const c = g.service<CycleApi>('cycle');
    const s = lapStart(g);
    try {
      const old = lapCycle >= 0 ? c?.cycles?.[lapCycle] : undefined;
      if (old && c?.fleet?.park) c.fleet.park(old, s.x, s.z + 1.1, s.heading);
      else lapCycle = c?.spawn?.(s.x, s.z + 1.1, s.heading) ?? -1;
    } catch (err) {
      console.warn('[modes] cycle for the lap', err);
    }
  },
  step(run, g) {
    const c = g.service<CycleApi>('cycle');
    if (!run.data.mounted) {
      // on the saddle at the whistle
      run.data.mounted = true;
      try {
        if (c && !c.riding && lapCycle >= 0) c.mount?.(lapCycle);
      } catch (err) {
        console.warn('[modes] cycle.mount', err);
      }
    }
    const riding = !c || c.riding === undefined || !!c.riding || g.player.mode === 'cycle';
    run.data.riding = riding;
    run.note = riding ? '' : 'Cycle pe baitho (E)';
  },
  lines: ['Lap poora. Chain ek baar utri thi, kisi ko batana mat.', 'Saaf lap. SAC waale bhaiya ne cycle wapas maangi hi nahi.', 'Itni tez lap? Guard ne seeti bajayi, par tum nikal chuke the.'],
  fail: 'Time nikal gaya. Cycle theek hai, tangein thak gayi.',
};

export const CHALLENGES: ChallengeDef[] = [...LATE, MESS, ANC, DARSHAN, NOTES, KEEPUPS, CYCLE];

// ---------------------------------------------------------------- the runner

export class Runner {
  run: Run | null = null;
  last: Outcome | null = null;
  /** something the HUD shows has changed (a target touched, a run started or ended) */
  onChange: (() => void) | null = null;
  onEnd: ((o: Outcome, quiet: boolean) => void) | null = null;

  constructor(
    private game: Game,
    private store: Store,
  ) {}

  /** Challenges that can be played right now (the cycle lap needs a cycle). */
  list(): ChallengeDef[] {
    return CHALLENGES.filter((c) => !c.needs || this.game.services.has(c.needs));
  }

  get(id: string): ChallengeDef | undefined {
    return this.list().find((c) => c.id === id);
  }

  best(id: string): Best | null {
    return this.store.data.best[id] ?? null;
  }

  /** The best that still counts: a daily challenge's time is only good for its own date. */
  current(id: string): Best | null {
    const b = this.best(id);
    if (!b || !b.wins) return null;
    if (id === 'darshan' && b.day !== today()) return null;
    return b;
  }

  /** Medal marks for the card before a run exists (the daily one works them out from today's set). */
  medalsOf(def: ChallengeDef): [number, number, number] {
    try {
      return def.plan ? def.plan(this.game).medals : def.medals;
    } catch {
      return def.medals;
    }
  }

  private blank(def: ChallengeDef, quiet: boolean): Run {
    return { def, t: 0, countdown: 0, targets: [], ordered: false, done: 0, medals: [...def.medals], limit: def.limit, value: 0, meter: -1, meterLabel: '', note: '', quiet, data: {} };
  }

  start(id: string, opts: { instant?: boolean; quiet?: boolean } = {}): boolean {
    const g = this.game;
    const def = this.get(id);
    if (!def) return false;
    if (this.run) this.end('quit', true);
    const p = g.player;
    const cycle = g.service<CycleApi>('cycle');
    try {
      if (cycle?.riding) cycle.dismount?.();
    } catch (err) {
      console.warn('[modes] cycle.dismount', err);
    }
    if (p.mode !== 'foot' || p.externalControl) {
      g.events.emit('toast', { text: 'Pehle uth jao, phir challenge.', kind: 'warn' });
      return false;
    }
    const run = this.blank(def, !!opts.quiet);
    const s = def.start(g);
    g.bot.stop();
    g.bot.teleport(s.x, s.z, s.y, s.heading);
    p.velocity.set(0, 0, 0);
    g.follow.snapBehind(s.heading);
    g.follow.pitch = 0.2;
    if (def.clock) g.env.setTime(def.clock[0]);
    try {
      def.setup(run, g);
    } catch (err) {
      console.error('[modes] setup', id, err);
      return false;
    }
    run.countdown = opts.instant ? 0 : 1.5;
    if (run.countdown > 0 && p.mode === 'foot') {
      p.mode = 'frozen';
      run.data.frozen = true;
    }
    this.run = run;
    g.events.emit('guide', { placeId: null });
    g.events.emitAny('challenge', { type: 'start', id });
    this.onChange?.();
    return true;
  }

  restart(): boolean {
    const id = this.run?.def.id ?? this.last?.id;
    return id ? this.start(id) : false;
  }

  /** Give up the run in progress. */
  quit(): void {
    if (this.run) this.end('quit', false);
  }

  /** The challenge's own button (keep-ups on a touch screen). */
  action(): void {
    const run = this.run;
    if (run && run.countdown <= 0) run.def.action?.(run, this.game);
  }

  finish(reason: Outcome['reason']): void {
    this.end(reason, false);
  }

  private thaw(run: Run): void {
    if (run.data.frozen) {
      run.data.frozen = false;
      if (this.game.player.mode === 'frozen') this.game.player.mode = 'foot';
    }
  }

  private end(reason: Outcome['reason'], silent: boolean): void {
    const run = this.run;
    if (!run) return;
    const g = this.game;
    const def = run.def;
    this.run = null;
    this.thaw(run);
    try {
      def.cleanup?.(run, g);
    } catch (err) {
      console.error('[modes] cleanup', err);
    }
    const value = def.kind === 'time' ? Math.round(run.t * 10) / 10 : run.value;
    const finished = reason === 'done';
    const medal = finished ? medalFor(def.kind, value, run.medals) : 0;
    const won = finished && (def.kind === 'time' || medal > 0);
    const prev = this.best(def.id);
    const day = today();
    const b: Best = prev ? { ...prev } : { value: 0, medal: 0, runs: 0, wins: 0, day };
    let newBest = false;
    if (reason !== 'quit' || run.t > 3) b.runs++;
    if (won) {
      const stale = def.id === 'darshan' && prev !== null && prev.day !== day;
      newBest = !prev || !prev.wins || stale || (def.kind === 'time' ? value < prev.value : value > prev.value);
      b.wins++;
      if (newBest) {
        b.value = value;
        b.day = day;
      }
      if (medal > b.medal) b.medal = medal;
    }
    if (reason !== 'quit' || prev || b.runs) this.store.data.best[def.id] = b;
    this.store.save();
    const line = medal > 0 ? def.lines[medal - 1] : won ? 'Poora kiya, par medal ke liye thoda aur tez.' : reason === 'quit' ? 'Chhod diya. Koi nahi, lite.' : def.fail;
    const o: Outcome = { id: def.id, title: def.title, kind: def.kind, value, medal, won, newBest, prev: prev && prev.wins ? prev : null, reason, medals: run.medals, line, done: run.done, total: run.targets.length };
    this.last = o;
    if (medal === 3 && (!prev || prev.medal < 3)) g.events.emitAny('keepsake', { id: `modes:gold:${def.id}`, title: `Gold: ${def.title}`, text: `${formatValue(def.kind, value)}. ${def.lines[2]}`, place: g.places.current?.id });
    g.events.emitAny('challenge', { type: 'end', ...o });
    this.onChange?.();
    if (!silent) this.onEnd?.(o, run.quiet);
  }

  fixedUpdate(dt: number): void {
    const run = this.run;
    if (!run) return;
    const g = this.game;
    const def = run.def;
    if (run.countdown > 0) {
      run.countdown -= dt;
      if (run.countdown > 0) return;
      this.thaw(run);
      if (!run.quiet) g.events.emitAny('sfx', { name: 'whistle', volume: 0.5 });
      this.onChange?.();
    }
    run.t += dt;
    if (def.clock) g.env.setTime(def.clock[0] + (def.clock[1] - def.clock[0]) * Math.min(1, run.t / def.limit));
    const p = g.player.body.position;
    const blocked = run.data.riding === false;
    for (let i = 0; i < run.targets.length && !blocked; i++) {
      const t = run.targets[i];
      if (t.done) continue;
      const dx = t.x - p.x;
      const dz = t.z - p.z;
      const inside = dx * dx + dz * dz <= t.r * t.r && Math.abs(p.y - t.y) <= t.dy;
      if (inside) {
        if (t.hold) {
          t.held = (t.held ?? 0) + dt;
          if (t.held < t.hold) break;
        }
        t.done = true;
        run.done++;
        if (!run.quiet && !def.touched) g.events.emitAny('sfx', { name: 'coin', volume: 0.5, pitch: 1 + run.done * 0.04 });
        def.touched?.(run, t, g);
        if (!run.quiet && run.done < run.targets.length && run.targets.length <= 8) g.events.emit('toast', { text: `${t.label} ho gaya. ${run.targets.length - run.done} baaki.`, kind: 'friend', ms: 1800 });
        this.onChange?.();
      } else if (t.hold) t.held = 0;
      if (run.ordered) break;
    }
    def.step?.(run, g, dt, this);
    if (this.run !== run) return;
    if (run.targets.length && run.done === run.targets.length) this.end('done', false);
    else if (run.t >= run.limit) this.end(def.kind === 'count' ? 'done' : 'time', false);
  }
}
