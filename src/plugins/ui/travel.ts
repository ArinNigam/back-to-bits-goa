// Quick travel: from the map straight to a place that has been found on foot before.
import type { Game } from '../../core/game';
import { pointInPolygon } from '../../world/campus';
import type { Place } from '../../world/places';
import { specDistance } from '../../world/hero';
import type { Marker } from '../../world/hero';
import { html } from './dom';
import type { Shell } from './shell';

const FADE_MS = 280;
/** a slow connection: go anyway after this long, the building then arrives around the player as usual */
const WAIT_MS = 6000;
/** models this close to the arrival point should be there before the picture comes back */
const NEAR = 40;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class Travel {
  /** on the way right now */
  busy = false;
  private veil: HTMLElement;

  constructor(
    private game: Game,
    private shell: Shell,
  ) {
    this.veil = html('<div class="bu-veil" aria-hidden="true"></div>');
    shell.root.appendChild(this.veil);
  }

  /** Why the player cannot leave right now, or null. */
  private blocked(): string | null {
    const g = this.game;
    if (g.service<{ runner?: { run: unknown } }>('modes')?.runner?.run) return 'Pehle challenge khatam karo';
    const scene = g.service<{ scene?: { state?: string } }>('hostel')?.scene;
    if (scene?.state && scene.state !== 'idle') return 'Pehle bistar se toh utho';
    if (g.player.mode === 'cycle') return null;
    if (g.player.mode !== 'foot' || g.follow.override) return 'Pehle yahan se utho, phir chalte hain';
    return null;
  }

  /** The way in; of several (a building with two wings) the one the guide leads to. */
  private door(p: Place, planned: boolean): Marker | undefined {
    const d = p.door ?? p;
    const off = (m: Marker) => Math.hypot(m.position.x - d.x, m.position.z - d.z);
    return this.game.heroes
      .markers('entrance', planned)
      .filter((m) => m.extras.place === p.id)
      .sort((a, b) => off(a) - off(b))[0];
  }

  /** A lawn or a ground: nothing is built on the spot itself. */
  private open(p: Place): boolean {
    const g = this.game;
    if (p.door || p.interior || !g.boundary.contains(p.x, p.z) || g.boundary.distance(p.x, p.z) < 2) return false;
    if (g.campus.json.buildings.some((b) => Math.hypot(b.cx - p.x, b.cz - p.z) < 200 && pointInPolygon(p.x, p.z, b.outer))) return false;
    const h = g.campus.heightAt(p.x, p.z);
    const y = g.physics.groundBelow(p.x, h + 12, p.z, 30);
    return y !== null && Math.abs(y - h) < 0.4;
  }

  async go(p: Place): Promise<boolean> {
    const g = this.game;
    if (this.busy || !g.places.isVisited(p.id)) return false;
    const no = this.blocked();
    if (no) {
      g.events.emit('toast', { text: no, kind: 'warn', ms: 2600 });
      return false;
    }
    this.busy = true;
    try {
      this.veil.classList.add('on');
      await sleep(FADE_MS);
      // the cycle stays where it was left
      if (g.player.mode === 'cycle') g.service<{ dismount(): boolean }>('cycle')?.dismount();
      g.events.emit('guide', { placeId: null });
      const m = this.door(p, true);
      const to = m ? m.position : { x: p.door?.x ?? p.x, z: p.door?.z ?? p.z };
      const near = g.heroes.specs.filter((s) => specDistance(s, to.x, to.z) < NEAR || s.id === m?.hero);
      await Promise.race([Promise.all(near.map((s) => g.heroes.whenLoaded(s.id))), sleep(WAIT_MS)]);
      // something else began while the screen was dark
      if (this.blocked() || g.player.mode !== 'foot') return false;
      this.arrive(p);
      await sleep(250);
      return true;
    } finally {
      this.veil.classList.remove('on');
      this.busy = false;
    }
  }

  /** At the door if the building is there, otherwise on the nearest path; looking at the place. */
  private arrive(p: Place): void {
    const g = this.game;
    const m = this.door(p, false);
    let x = p.door?.x ?? p.x;
    let z = p.door?.z ?? p.z;
    let y: number | undefined;
    if (m) {
      ({ x, y, z } = m.position);
    } else if (!this.open(p)) {
      const n = g.nav?.nearest(x, z);
      if (n) ({ x, z } = n);
    }
    // a place's own point may lie on the ground in front of the door: look at the middle of its building
    const b = p.osm ? g.campus.buildingsById.get(p.osm) : undefined;
    const dx = (b?.cx ?? p.x) - x;
    const dz = (b?.cz ?? p.z) - z;
    const heading = Math.hypot(dx, dz) > 1 ? Math.atan2(dx, dz) : g.player.heading;
    g.events.emit('teleport', { x, y: y ?? g.campus.heightAt(x, z), z });
    g.bot.teleport(x, z, y, heading);
    g.follow.yaw = heading + Math.PI;
    g.events.emitAny('quicktravel', { id: p.id });
  }
}
