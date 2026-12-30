// Route finding: builds the walkable graph of the campus and installs it as game.nav.
// See nav/graph.ts for how the network is made. ?navdebug draws it.
import type { Game } from '../core/game';
import { NavGraph } from './nav/graph';

export const order = 10;

export default async function install(game: Game): Promise<void> {
  const nav = new NavGraph(game);
  game.nav = nav;
  game.services.set('nav', nav);

  // doors of hero buildings
  const connect = (heroId: string): void => {
    const hero = game.heroes.get(heroId);
    if (!hero) return;
    for (const m of hero.markersOf('entrance')) {
      nav.addEntrance(m.position.x, m.position.y, m.position.z, m.placement || heroId, m.extras.place ? String(m.extras.place) : null);
    }
  };
  for (const id of game.heroes.loaded.keys()) connect(id);
  game.events.on('heroLoaded', ({ id }) => {
    connect(id);
    const h = game.heroes.get(id);
    if (h) pending.push({ x: h.centre.x, z: h.centre.z, r: h.radius + 30, at: game.elapsed + 0.5 });
  });

  // Lawn links and shortcuts are tested against the real colliders once the other plugins have
  // put their trees, benches and walls in; then again around the player now and then, because
  // some scenery only appears when the player comes near.
  const pending: { x: number; z: number; r: number; at: number }[] = [{ x: 0, z: 0, r: Infinity, at: 1 }];
  let sweep = 6;
  let rainTimer = 0;
  let debug: { update(dt: number): void } | null = null;
  if (game.url.has('navdebug')) {
    const { NavDebug } = await import('./nav/debug');
    debug = new NavDebug(game, nav);
  }
  game.add({
    update(dt: number): void {
      rainTimer -= dt;
      if (rainTimer <= 0) {
        rainTimer = 1;
        nav.rain = game.env ? game.env.rain : 0;
      }
      for (let i = pending.length - 1; i >= 0; i--) {
        if (game.elapsed >= pending[i].at) {
          nav.queueValidation(pending[i].x, pending[i].z, pending[i].r);
          pending.splice(i, 1);
        }
      }
      sweep -= dt;
      if (sweep <= 0) {
        sweep = 5;
        const p = game.player.body.position;
        nav.queueValidation(p.x, p.z, 70);
      }
      nav.validateSome(60);
      debug?.update(dt);
    },
  });
  if (game.url.has('navdebug')) console.info('[nav]', JSON.stringify(nav.stats));
}
