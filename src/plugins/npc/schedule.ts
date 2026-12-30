// Where people want to be at each hour. Timings follow the research (hostels.md section 5,
// food_shops.md "Messes"): breakfast 7:30-9:30, lunch 12:00-2:15, snacks 4:30-6:00, dinner
// 7:30-9:30, night canteens 11 pm-2 am, SAC and the grounds in the evening, class slots on the hour
// from 8 to 5.
import type { Game } from '../../core/game';
import type { Place } from '../../world/places';

export type Want = 'class' | 'mess' | 'food' | 'sports' | 'hostel' | 'lawn' | 'shop' | 'library' | 'gate';

export interface Dest {
  place: Place;
  want: Want;
}

const CLASS_RE = /^(lt_?\d+|dlt_?\d+|main_building|main_academic_building|nab|cc_labs|chemistry_laboratory|b_dome|d_spine|auditorium|workshop)$/;
const SPORTS_RE = /^(sac|gym|cricket_ground|cricket_nets|football_ground|volleyball|basketball_old|basketball_new|tennis)/;
const LAWN_RE = /lawns|childrens_park/;
const SHOP_RE = /^(shopping_complex|supermarket|sbi|laundry|hair_salon)/;

export function wantOf(p: Place): Want | null {
  if (p.category === 'hostel') return 'hostel';
  if (p.category === 'mess') return 'mess';
  if (p.category === 'food') return 'food';
  if (p.id === 'library') return 'library';
  if (CLASS_RE.test(p.id)) return 'class';
  if (SPORTS_RE.test(p.id) || p.category === 'sports') return 'sports';
  if (LAWN_RE.test(p.id)) return 'lawn';
  if (SHOP_RE.test(p.id) || p.category === 'shop') return 'shop';
  if (p.id === 'main_gate') return 'gate';
  return null;
}

/** smooth bump: 1 between a and b, fading over `f` hours outside */
function win(h: number, a: number, b: number, f = 0.4): number {
  if (h >= a && h <= b) return 1;
  if (h < a) return Math.max(0, 1 - (a - h) / f);
  return Math.max(0, 1 - (h - b) / f);
}

/** How much each kind of destination pulls at hour h (0..24). */
export function pull(h: number, rain: number): Record<Want, number> {
  const meal = Math.max(win(h, 7.5, 9.4), win(h, 12, 14.2), win(h, 16.6, 18, 0.3) * 0.45, win(h, 19.5, 21.5));
  // night canteen: 11 pm to 2 am
  const nc = Math.max(win(h, 23, 24, 0.3), win(h, 0, 2, 0.3));
  // class slots on the hour, 8 to 5, with a rush in the ten minutes before each
  const day = Math.max(win(h, 7.7, 12.1, 0.2), win(h, 13.7, 17.1, 0.2));
  const frac = h - Math.floor(h);
  const rush = frac > 0.8 || frac < 0.08 ? 1 : 0.35;
  const evening = win(h, 16.5, 20.5, 0.6);
  const night = Math.max(win(h, 20.5, 24, 0.5), win(h, 0, 1.5, 0.5));
  const late = Math.max(win(h, 22.3, 24, 0.5), win(h, 0, 5.5, 0.3));
  const dry = 1 - rain * 0.85;
  return {
    class: day * rush * 3.2,
    library: day * 0.5 + win(h, 18, 23.3, 0.5) * 0.6,
    mess: meal * 3 + nc * 2.2,
    food: 0.25 + win(h, 10, 18, 1) * 0.35 + evening * 0.9 + night * 2.1 + nc * 0.8,
    sports: (win(h, 6, 8.3, 0.4) * 0.9 + evening * 2.6) * dry,
    hostel: 0.5 + late * 2.4 + win(h, 14, 16, 0.5) * 0.4,
    lawn: (evening * 0.9 + night * 0.9 + 0.1) * dry,
    shop: win(h, 10, 20, 1) * 0.3 + evening * 0.3,
    gate: win(h, 17, 22.4, 0.5) * 0.12,
  };
}

/** Share of the full crowd that is out and about at hour h. */
export function busy(h: number): number {
  if (h < 5.5 && h >= 2.2) return 0.1;
  if (h < 2.2) return 0.42;
  if (h < 7.3) return 0.1 + ((h - 5.5) / 1.8) * 0.45;
  if (h >= 23) return 0.6;
  return 1;
}

export class Schedule {
  readonly dests: Dest[] = [];
  private w = new Float32Array(0);

  constructor(private game: Game) {
    this.refresh();
  }

  refresh(): void {
    this.dests.length = 0;
    for (const p of this.game.places.list) {
      const want = wantOf(p);
      if (want) this.dests.push({ place: p, want });
    }
    this.w = new Float32Array(this.dests.length);
  }

  /**
   * Pick a destination. Places near (x, z) are preferred a little (people mostly walk to things
   * close by); `exclude` avoids going back to where one just was; `allow` leaves places out (a hostel
   * is only for its residents).
   */
  pick(h: number, rain: number, x: number, z: number, rand: () => number, exclude?: string, allow?: (d: Dest) => boolean): Dest | null {
    const pl = pull(h, rain);
    let total = 0;
    for (let i = 0; i < this.dests.length; i++) {
      const d = this.dests[i];
      let w = pl[d.want];
      if (d.place.id === exclude || (allow && w > 0 && !allow(d))) w = 0;
      const dist = Math.hypot(d.place.x - x, d.place.z - z);
      w *= 1 / (1 + dist / 260);
      if (dist < 25) w *= 0.15;
      this.w[i] = w;
      total += w;
    }
    if (total <= 0) return null;
    let r = rand() * total;
    for (let i = 0; i < this.dests.length; i++) {
      r -= this.w[i];
      if (r <= 0) return this.dests[i];
    }
    return this.dests[this.dests.length - 1];
  }

  /** How crowded the surroundings of a place should be right now (0..1). */
  crowding(d: Dest, h: number, rain: number): number {
    const pl = pull(h, rain);
    const base = pl[d.want];
    const k = d.want === 'hostel' ? 0.16 : d.want === 'class' ? 0.3 : 0.36;
    return Math.min(1, base * k);
  }
}
