// The list of named places (public/data/places.json): used by the minimap, the place picker, the
// guide arrow, NPC destinations and the "visited" collection. Also tells everyone which place the
// player is standing in.
import type { Game, System } from '../core/game';
import { pointInPolygon } from './campus';
import { json } from '../core/net';

export interface Place {
  id: string;
  name: string;
  /** short label for the minimap ("Lib", "AH-2") */
  short?: string;
  category: 'hostel' | 'academic' | 'food' | 'shop' | 'sports' | 'landmark' | 'gate' | 'mess' | 'nature' | 'services' | string;
  x: number;
  z: number;
  /** metres; the player is "at" the place inside this radius (or inside the OSM footprint, if `osm` is set) */
  radius: number;
  /** one or two lines of nostalgia shown on the first visit and in the visited list */
  caption?: string;
  aliases?: string[];
  /** id of the building in campus.json ("w123", "r456") */
  osm?: string;
  /** shown in the place picker (default true) */
  listed?: boolean;
  /** has a walk-in interior */
  interior?: boolean;
  /** 0..1: how sure we are about the position */
  confidence?: number;
  /** where the guide should lead (door or front), if different from x, z */
  door?: { x: number; z: number };
}

export class Places implements System {
  readonly list: Place[] = [];
  readonly byId = new Map<string, Place>();
  readonly visited: Set<string>;
  /** the place the player is in right now */
  current: Place | null = null;
  private timer = 0;

  constructor(
    private game: Game,
    data: { places: Place[] },
  ) {
    for (const p of data.places) this.add(p);
    this.visited = new Set(game.save.get<string[]>('visited', []));
  }

  static async load(game: Game, url = 'data/places.json'): Promise<Places> {
    try {
      return new Places(game, await json<{ places: Place[] }>(url));
    } catch (err) {
      console.warn('[places] could not load places.json', err);
      return new Places(game, { places: [] });
    }
  }

  add(p: Place): void {
    if (this.byId.has(p.id)) {
      const i = this.list.findIndex((x) => x.id === p.id);
      this.list[i] = p;
    } else this.list.push(p);
    this.byId.set(p.id, p);
  }

  get(id: string): Place | undefined {
    return this.byId.get(id);
  }

  /** Listed places, optionally of one category, sorted by name. */
  listed(category?: string): Place[] {
    return this.list.filter((p) => p.listed !== false && (!category || p.category === category)).sort((a, b) => a.name.localeCompare(b.name));
  }

  nearest(x: number, z: number, maxDist = Infinity, filter?: (p: Place) => boolean): Place | null {
    let best: Place | null = null;
    let bd = maxDist * maxDist;
    for (const p of this.list) {
      if (filter && !filter(p)) continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  isVisited(id: string): boolean {
    return this.visited.has(id);
  }

  /** Marks a place visited. Returns true if this was the first time. */
  markVisited(id: string): boolean {
    if (this.visited.has(id) || !this.byId.has(id)) return false;
    this.visited.add(id);
    this.game.save.set('visited', [...this.visited]);
    return true;
  }

  resetVisited(): void {
    this.visited.clear();
    this.game.save.set('visited', []);
  }

  private contains(p: Place, x: number, z: number): boolean {
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d2 <= p.radius * p.radius) return true;
    if (p.osm) {
      const b = this.game.campus.buildingsById.get(p.osm);
      if (b && d2 < 200 * 200 && pointInPolygon(x, z, b.outer)) return true;
    }
    return false;
  }

  update(dt: number): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.3;
    const pos = this.game.player.body.position;
    // stay in the current place until we really leave it, otherwise the nearest match wins
    // rooms know their building: inside one, that is the place (the library's hall reaches past its map outline)
    const room = this.game.heroes?.currentPlace;
    let now: Place | null = (room && this.byId.get(room)) || null;
    if (!now) now = this.current && this.contains(this.current, pos.x, pos.z) ? this.current : null;
    if (!now) {
      let bd = Infinity;
      for (const p of this.list) {
        if (!this.contains(p, pos.x, pos.z)) continue;
        const d = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
        if (d < bd) {
          bd = d;
          now = p;
        }
      }
    }
    if (now === this.current) return;
    if (this.current) this.game.events.emit('placeLeave', { id: this.current.id });
    this.current = now;
    if (now) {
      const first = this.markVisited(now.id);
      this.game.events.emit('placeEnter', { id: now.id, name: now.name, first });
    }
  }
}
