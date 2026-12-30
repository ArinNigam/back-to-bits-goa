// Small living things and the low flights: birds, peafowl, butterflies, dragonflies, moths, fireflies, falling
// leaves and the airliner on its way in to land. Seven draw calls at the very most, animated in shaders.
// And the people who take pictures of it all (life/photo_*.ts): groups in front of the sights, those who film the
// airliner, and the player's own photo spots. Two draw calls more (phones, the player's sign), three during a flash.
// Service `photos { groups, watch, player, props, memories() }`; listens to `photoTaken` from photo mode.
import type { Game } from '../core/game';
import { Birds } from './life/birds';
import { Flyers } from './life/flyers';
import { Peafowl } from './life/peafowl';
import { Groups } from './life/photo_groups';
import { PlayerPhotos } from './life/photo_player';
import { PhotoProps } from './life/photo_props';
import { Watch } from './life/photo_watch';
import { Plane } from './life/plane';
import { Sites } from './life/sites';
import { updateLook } from './weather/look';

export const order = 115;

export default function install(game: Game): void {
  const low = game.quality.tier === 'low';
  updateLook(game);
  const sites = new Sites(game);
  const birds = new Birds(game, sites);
  // the low tier keeps a few birds and nothing else
  const flyers = low ? null : new Flyers(game, sites);
  const peafowl = low ? null : new Peafowl(game, sites);
  const plane = low ? null : new Plane(game);
  const build = sites.build();
  const props = new PhotoProps(game.scene);
  const watch = new Watch(game, plane?.state ?? { x: 0, y: 0, z: 0, active: false }, props);
  const groups = new Groups(game, props, watch);
  const photos = new PlayerPhotos(game, props, watch, plane ? (from) => plane.pass(from) : null);

  game.add({
    name: 'life',
    update(dt: number) {
      if (!sites.ready) {
        // the map is searched for lawns, woods and roofs in slivers once the game is running
        const end = performance.now() + 1.2;
        while (!build.next().done && performance.now() < end);
      }
      birds.update(dt);
      peafowl?.update(dt);
      plane?.update(dt);
      watch.update(dt);
      groups.update(dt);
      photos.update(dt);
    },
    lateUpdate(dt: number) {
      updateLook(game);
      flyers?.update();
      props.begin();
      groups.lateUpdate(dt);
      watch.lateUpdate(dt);
      props.end();
      props.updateFlash(dt, game.camera);
    },
    pausedUpdate() {
      updateLook(game);
      if (!photos.active) return;
      // photo mode at a photo spot: the world stands still, the player and his friends hold their pose
      props.begin();
      groups.lateUpdate(0);
      watch.lateUpdate(0);
      photos.pose();
      props.end();
    },
  } as { name: string; update(dt: number): void; lateUpdate(dt: number): void; pausedUpdate(): void });
  game.services.set('photos', { groups, watch, player: photos, props, memories: () => photos.list() });

  game.services.set('ambient', {
    plane: plane?.state ?? { x: 0, y: 0, z: 0, active: false },
    birds,
    sites,
    peafowl,
    passPlane: (from?: number, side?: number) => plane?.pass(from, side),
  });
}
