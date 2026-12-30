import type { Game } from '../core/game';
import { Flow } from './traffic/flow';
import { Fleet } from './traffic/render';

export default function install(game: Game) {
  void game.heroes.whenLoaded('main_gate').then((gate) => {
    if (!gate) return;
    const flow = game.add(new Flow(game, gate));
    const fleet = game.add(new Fleet(game, flow));
    game.services.set('traffic', { flow, fleet });
  });
}
