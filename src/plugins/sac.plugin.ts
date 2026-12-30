// Student Activity Centre: draws only the halls that can be seen, lights them, locks the doors outside the
// opening hours, and offers three small games: table tennis, shuttle keep-ups and the treadmill.
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Hero } from '../world/hero';
import { BOUNDARY_GROUPS } from '../physics/physics';
import { Doors } from './sac/doors';
import { Halls } from './sac/halls';
import { KeepUps } from './sac/keepups';
import { Mirrors } from './sac/mirror';
import { Rallies } from './sac/rally';
import { DIRECTORY } from './sac/boards';
import { Session } from './sac/session';
import { TableTennis } from './sac/tt';
import { Treadmill } from './sac/treadmill';

/** before the interface (20), so that Esc leaves a game instead of opening the menu */
export const order = 5;

export default async function install(game: Game): Promise<void> {
  if (!game.heroes.available.has('sac')) return;
  // The session (and its Esc handling) is set up now, in plugin order; the building is far from the hostel,
  // so its model usually arrives after the game has started and the rest is wired up then.
  const session = new Session(game);
  // the hostel's common room has a table too (hostel/common.ts): one session for the whole campus
  game.services.set('sac-session', session);
  void game.heroes.whenLoaded('sac').then((hero) => {
    if (hero) setup(game, hero, session);
  });
}

function setup(game: Game, hero: Hero, session: Session): void {
  const halls = new Halls(game, hero);
  const doors = new Doors(game, halls);
  const mirrors = new Mirrors(game, halls);
  const gear = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  halls.patch(gear);
  const rallies = new Rallies(game, halls, gear);
  // Parapets and railings can be looked over but not jumped over (cameras ignore these guards).
  // Model frame: [x, y, half x, half y, from height, to height].
  const turn = THREE.MathUtils.degToRad(hero.spec.angle ?? 0);
  const GUARDS = [
    // the roof top
    [17.1, 24.95, 12.7, 0.12, 4.6, 8.6],
    [29.65, 14.2, 0.12, 10.9, 4.6, 8.6],
    [25.8, 3.45, 3.95, 0.12, 4.6, 8.6],
    // first floor: the gallery in front of the gym and the bridge, both open to the lobby below
    [2.3, -1.44, 0.1, 12.44, 4.75, 8.5],
    [-1.29, 11, 3.6, 0.1, 4.75, 8.5],
    // the stairwell, from the foot of the stairs to the roof of the tower, and its fence on the second floor
    [-1.48, 16.16, 0.06, 2.56, 0.55, 11.7],
    [-2.32, 13.6, 0.88, 0.06, 8.95, 11.7],
  ];
  for (const [x, y, hx, hy, z0, z1] of GUARDS) {
    const c = new THREE.Vector3(x, (z0 + z1) / 2, -y).applyMatrix4(hero.root.matrixWorld);
    game.physics.addBox(c.x, c.y, c.z, hx, (z1 - z0) / 2, hy, turn, BOUNDARY_GROUPS);
  }
  const along = new THREE.Vector3(1, 0, 0).transformDirection(hero.root.matrixWorld);
  const tables: TableTennis[] = [];
  const courts: KeepUps[] = [];
  const treads: Treadmill[] = [];

  for (const m of hero.markersOf('play')) {
    const id = `sac:play:${m.name}`;
    const at = m.position.clone();
    at.y += 0.9;
    let play: () => TableTennis | KeepUps | Treadmill;
    let label = 'Play table tennis';
    if (m.extras.kind === 'tt') {
      const top = m.position.clone().addScaledVector(along, 2);
      top.y += 0.76;
      play = () => (tables[Number(m.extras.table)] ??= new TableTennis(session, gear, top, along, Number(m.extras.table)));
    } else if (m.extras.kind === 'shuttle') {
      label = 'Shuttle keep-ups';
      play = () => (courts[Number(m.extras.court)] ??= new KeepUps(session, gear, m.position, m.heading));
    } else {
      label = 'Run on the treadmill';
      const i = Number(m.name.replace(/\D/g, ''));
      play = () => (treads[i] ??= new Treadmill(session, m.position, m.heading, m.position.clone().addScaledVector(along, -1.25).setY(m.position.y - 0.17)));
    }
    game.interact.add({ id, position: at, radius: 1.5, label, enabled: () => !session.current, onUse: () => session.begin(play()) });
  }

  game.services.set('sac', { halls, doors, session, tables, courts, treads, rallies, directory: DIRECTORY });
  game.add(doors);
  game.add(session);
  game.add({
    update(dt) {
      halls.update(dt, doors.isOpen || halls.isInside({ x: game.player.body.position.x, y: game.player.body.position.y + 0.9, z: game.player.body.position.z }));
      mirrors.update(dt);
      rallies.update(dt);
    },
  });
}
