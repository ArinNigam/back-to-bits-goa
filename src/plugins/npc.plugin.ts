// Everybody on campus who is not the player: the crowd, the people at their posts, and the dogs.
// See npc/crowd.ts (who goes where and how they are drawn), npc/figure.ts (the cheap skinned
// person) and npc/dogs.ts. Other plugins spawn their own people through the 'npc' service.
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { NavGraph } from './nav/graph';
import { Crowd } from './npc/crowd';
import { Dogs } from './npc/dogs';
import { buildTemplate, FigurePool } from './npc/figure';
import { Lines } from './npc/lines';
import type { NpcHandle, NpcService, NpcSpawnOptions } from './npc/types';

export const order = 60;

export default async function install(game: Game): Promise<void> {
  const nav = game.service<NavGraph>('nav');
  if (!nav) {
    console.warn('[npc] the nav plugin is not loaded: no crowd');
    return;
  }
  const tier = game.quality.npcCount;
  // triangles per person: the crowd model, and a finer one for friends who walk beside the player
  const crowdTris = tier <= 14 ? 2400 : tier <= 26 ? 3200 : tier <= 40 ? 4200 : 5200;
  const [lines, lo, hi] = await Promise.all([Lines.load('data/lines.json'), buildTemplate(crowdTris), buildTemplate(tier <= 14 ? 6000 : 13000)]);

  const root = new THREE.Group();
  root.name = 'npc';
  game.scene.add(root);
  const pool = new FigurePool(lo, root, tier);
  const heroPool = new FigurePool(hi, root, 4);
  heroPool.warm(2);
  const crowd = new Crowd(game, nav, pool, heroPool, lines, root);
  const dogs = new Dogs(game, nav, lines, root);

  // build the pooled figures a few per frame, so the first crowd does not cost a long frame
  let toWarm = tier;
  game.add({
    update(dt: number): void {
      if (toWarm > 0) {
        pool.warm(3);
        toWarm -= 3;
      }
      crowd.update(dt);
      dogs.update(dt);
    },
    fixedUpdate(dt: number): void {
      crowd.fixedUpdate(dt);
    },
  });

  const service: NpcService & Record<string, unknown> = {
    spawn: (o: NpcSpawnOptions): NpcHandle => crowd.spawn(o),
    remove: (h: NpcHandle): void => crowd.remove(h),
    get count(): number {
      return crowd.count;
    },
    line: (kind: 'talk' | 'overheard', place?: string | null, role?: string | null): string => crowd.line(kind, place, role),
    // for tests, the HUD and other plugins that are curious
    lines,
    crowd,
    dogs,
    get stats() {
      return { ...crowd.stats, dogs: dogs.count, dogMs: dogs.ms, lines: lines.count(), crowdTriangles: lo.triangles, friendTriangles: hi.triangles };
    },
  };
  game.services.set('npc', service);
}
