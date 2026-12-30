// The three mess halls: food in the trays at meal times, the board of the day, a thali to carry, a chair to
// sit on, a window to return the plate to. The buildings come from blender/mess_{a,c,d}.py; the parts live in ./mess/.
//
// Offered to other plugins:
//   event 'crowd' { place, level 0..1, meal }                     how full a hall is (sent on change and every few seconds nearby)
//   event 'mess'  { place, phase: plate|serve|eat|done, ... }     what the player is doing with their thali
//   event 'keepsake' { id, title, text, place }                   the first meal finished at each mess
//   service 'mess' { meal(), next(), crowd(), menu(place) }
import type { Game } from '../core/game';
import { HALLS, Mess } from './mess/meal';
import { crowdAt, dayMenu, mealAt, nextMeal } from './mess/menu';

export const order = 60;

export default function install(game: Game): void {
  let mess: Mess | null = null;
  const add = (id: string) => {
    const hero = HALLS[id] && game.heroes.get(id);
    if (!hero) return;
    if (!mess) {
      mess = new Mess(game);
      game.add(mess);
      game.services.set('mess', {
        meal: () => mealAt(game.env.hours),
        next: () => nextMeal(game.env.hours),
        crowd: () => crowdAt(game.env.hours),
        menu: (place: string) => dayMenu(place, new Date().getDay()),
        state: mess,
      });
    }
    mess.addHall(hero);
  };
  game.events.on('heroLoaded', (e) => add(e.id));
  for (const id of Object.keys(HALLS)) add(id);
}
