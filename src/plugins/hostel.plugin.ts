// AH-2, the player's hostel: room 217, its wing, the washrooms and the way out.
//
// The model (blender/ah_hostel.py) brings the geometry, colliders, zones, lamps, doors, the spawn point and
// the wingmates. This plugin adds what the model cannot say by itself:
//   - the wake-up moment at the start of a new game (hostel/wake.ts)
//   - the light switch and fan regulator that really switch, the room door, and the "E" interactions of the
//     room, the corridor, the washrooms in the corner towers and the coolers beside them (hostel/room.ts)
//   - the room number plates beside every door (hostel/plates.ts)
//   - closed doors where the other five hostels have no interior (hostel/copies.ts)
//   - the common room in the courtyard: its people, lights, TV, table tennis, mattress, carrom (hostel/common.ts)
//
// URL switches: ?wake=1 plays the wake-up even on a test URL, ?wake=0 never plays it. It is skipped by itself
// when the URL pins the spawn or the camera (?at=, ?cam=, ?freeze).
// Other plugins and tests: game.service('hostel') -> { room, scene, plates, common }.
import type { Game } from '../core/game';
import type { Hero } from '../world/hero';
import { buildPlates } from './hostel/plates';
import { CommonRoom } from './hostel/common';
import { shutCopies } from './hostel/copies';
import { BedScene } from './hostel/wake';
import { Room } from './hostel/room';
import { WAKE_HINT, WAKE_HINT_TOUCH, WAKE_LINE, WAKE_WHO } from './hostel/lines';

export const order = 90;

export default function install(game: Game): void {
  const url = game.url;
  // test and screenshot URLs go straight in, and the ui plugin has said so before this one is installed
  let started = url.get('start') !== '1' && (url.has('freeze') || url.has('cam'));
  let startedAt = started ? 0 : -1;
  let onStart: (() => void) | null = null;
  game.events.onAny('start', () => {
    started = true;
    startedAt = game.elapsed;
    onStart?.();
    onStart = null;
  });

  // nothing runs before the model is in (it is among the first, but with ?load=bg it may still be on its way)
  void game.heroes.whenLoaded('ah_hostel').then((hero) => {
    if (!hero) return;
    try {
      setup(hero);
    } catch (err) {
      console.error('[hostel] setup failed', err);
      game.pluginStatus.hostel = 'setup: ' + String(err);
    }
  });

  function setup(hero: Hero): void {
    const plates = buildPlates(game, hero);
    shutCopies(game, hero);
    const scene = game.add(new BedScene(game, hero));
    const room = game.add(new Room(game, hero, scene, plates));
    const common = CommonRoom.in(hero) ? game.add(new CommonRoom(game, hero)) : null;
    game.services.set('hostel', { room, scene, plates, common });

    // ---- the wake-up: only when a game really starts in the room
    const forced = url.get('wake') === '1';
    const off = url.get('wake') === '0' || (!forced && (game.spawnOverride || url.has('at') || url.has('cam') || url.has('freeze')));
    const spawn = hero.marker('spawn', 'player');
    if (off || !spawn) return;
    const p = game.player.body.position;
    const inBedroom = Math.hypot(p.x - spawn.position.x, p.z - spawn.position.z) < 1.2 && Math.abs(p.y - spawn.position.y) < 1;
    if (!inBedroom) return;
    const wake = (): void => {
      // "9 baj gaye": the morning clock, unless the URL sets the time
      if (!url.has('t')) game.env.setTime(8.95);
      game.service<{ prepare(s: { who: string; text: string }): void }>('voice')?.prepare({ who: WAKE_WHO, text: WAKE_LINE });
      scene.wake({ knock: true, say: { who: WAKE_WHO, text: WAKE_LINE }, hint: game.input.isTouch || matchMedia('(pointer: coarse)').matches ? WAKE_HINT_TOUCH : WAKE_HINT });
    };
    // without the ui plugin (?only=...) nobody presses start: begin at once
    const only = url.get('only')?.split(',') ?? null;
    const hasUi = (only ? only.includes('ui') : true) && !(url.get('skip')?.split(',') ?? []).includes('ui');
    if (started || !hasUi) {
      // the model arrived after the player was already walking about: do not pull them back to bed
      if (!started || forced || game.elapsed - startedAt < 1.5) wake();
    } else {
      scene.hold();
      onStart = wake;
    }
  }
}
