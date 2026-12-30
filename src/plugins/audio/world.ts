import type { Game } from '../../core/game';
import type { Marker } from '../../world/hero';
import { emitters } from './catalog';
import { Loop, Mixer, clamp } from './mixer';
import { Conditions, Scape, type Plane } from './scape';

interface Emitter {
  marker: Marker;
  kind: string;
  radius: number;
  from: number;
  to: number;
  distance: number;
  loop?: Loop;
}
const aliases: Record<string, string> = { tt: 'ttball', mixer: 'blender' };
type Plant = [string, number, number, number];
type Flight = Plane & { position?: Plane; pos?: Plane };

export class World {
  readonly state = new Conditions();
  readonly levels = new Map<string, number>();
  private readonly zones = new Map<string, number>();
  private readonly known = new Set<Marker>();
  private readonly markers: Emitter[] = [];
  private readonly closest: Emitter[] = [];
  private readonly trees: Plant[] = [];
  private readonly scape: Scape;
  private plantsLoaded = false;
  private interiorId: string | null = null;
  count = 0;

  constructor(private game: Game, private m: Mixer) {
    this.scape = new Scape(m);
    this.scan();
    this.interiorId = game.heroes.currentZone;
  }

  scan() {
    for (const marker of this.game.heroes.markers('sound')) {
      if (this.known.has(marker)) continue;
      this.known.add(marker);
      const e = marker.extras;
      const kind = aliases[e.kind] ?? e.kind;
      if (!Object.hasOwn(emitters, kind)) continue;
      const [from, to] = String(e.hours ?? '0-24').split('-').map(Number);
      this.markers.push({ marker, kind, from, to, radius: Number(e.radius ?? 12), distance: 0 });
    }
    for (const z of this.game.heroes.markers('zone')) {
      this.zones.set(z.placement + ':' + z.name, 8 * z.scale.x * z.scale.y * z.scale.z);
    }
  }

  interior(id: string | null) { this.interiorId = id; }

  private emit() {
    const s = this.state, nearest = this.closest;
    nearest.length = 0;
    const camera = this.game.camera.position;
    const h = s.hours;
    // Same service windows as the mess boards, including the night canteen.
    const meal = (h >= 7.5 && h < 9.5) || (h >= 12 && h < 14.25) || (h >= 17 && h < 18)
      || (h >= 19.5 && h < 21.5) || h >= 23 || h < 2;
    for (let i = 0; !this.m.paused && i < this.markers.length; i++) {
      const a = this.markers[i], p = a.marker.position;
      if (a.marker.extras.when === 'meal' && !meal) continue;
      if (a.from < a.to ? s.hours < a.from || s.hours >= a.to : s.hours < a.from && s.hours >= a.to) continue;
      const d2 = (p.x - camera.x) ** 2 + (p.z - camera.z) ** 2 + (p.y - camera.y) ** 2;
      if (d2 >= a.radius ** 2 || (nearest.length === 8 && d2 >= nearest[7].distance)) continue;
      a.distance = d2;
      let j = Math.min(7, nearest.length);
      while (j > 0 && d2 < nearest[j - 1].distance) {
        if (j < 8) nearest[j] = nearest[j - 1];
        j--;
      }
      nearest[j] = a;
    }
    for (let i = 0; i < this.markers.length; i++) {
      const a = this.markers[i];
      if (a.loop && !nearest.includes(a)) { a.loop.stop(); a.loop = undefined; }
    }
    this.count = nearest.length;
    for (let i = 0; i < nearest.length; i++) {
      const a = nearest[i], p = a.marker.position;
      if (!a.loop) {
        const music = a.kind === 'music' || a.kind === 'radio';
        a.loop = new Loop(this.m.context, this.m.bank, 'loop/' + a.kind, music ? this.m.music : this.m.voices, true, .96 + Math.random() * .08);
        a.loop.move(p.x, p.y, p.z);
      }
      const level = a.kind === 'chatter' ? .18 : a.kind === 'music' || a.kind === 'radio' ? .065 : .123;
      a.loop.setVolume(level * (1 - Math.sqrt(a.distance) / a.radius) ** 1.3, .073);
    }
  }

  update() {
    const g = this.game, s = this.state, p = g.player.renderPos;
    s.x = p.x; s.y = p.y; s.z = p.z;
    s.hours = g.env.hours; s.wind = g.env.wind; s.rain = g.env.rain; s.wetness = g.env.wetness;
    const zone = g.heroes.currentZone ?? this.interiorId;
    s.indoor = Math.max(g.env.indoor, zone ? .72 : 0);
    s.hall = !!zone && (this.zones.get(zone) ?? 0) > 510;
    s.roof = !!zone?.startsWith('walkway:') || !!g.service<{sheltered: boolean}>('weather')?.sheltered;
    const plane = g.service<{plane?: Flight}>('ambient')?.plane;
    s.plane = plane?.active === false ? undefined : plane?.position ?? plane?.pos ?? plane;

    if (!this.plantsLoaded && g.services.has('vegetation')) {
      this.plantsLoaded = true;
      const plants = g.service<{plants(): Plant[]}>('vegetation')?.plants();
      if (plants) for (const tree of plants) {
        if (tree[3] > 0 && /^(royal|coconut|rain|round|airy|flowering)$/.test(tree[0])) this.trees.push(tree);
      }
    }
    s.palms = 0;
    s.trees = false;
    for (let i = 0; i < this.trees.length; i++) {
      const tree = this.trees[i], d2 = (p.x - tree[1]) ** 2 + (p.z - tree[2]) ** 2;
      if (d2 > 576) continue;
      if (tree[0] === 'royal' || tree[0] === 'coconut') s.palms = Math.max(s.palms, clamp(1 - Math.sqrt(d2) / 22));
      else s.trees = true;
    }
    s.food = false;
    s.crowd = this.levels.get('*') ?? 0;
    for (let i = 0; i < g.places.list.length; i++) {
      const place = g.places.list[i];
      const d2 = (place.x - s.x) ** 2 + (place.z - s.z) ** 2;
      if ((place.category === 'food' || place.category === 'mess') && d2 < (place.radius + 24) ** 2) s.food = true;
      const level = this.levels.get(place.id);
      if (level) s.crowd = Math.max(s.crowd, level * clamp(1 - Math.sqrt(d2) / (place.radius + 18)));
    }
    this.emit();
    this.scape.mix(s);
  }
}
