// The three ways into the building obey the opening hours: locked from outside when the SAC is closed,
// always free to leave through.
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import type { Halls } from './halls';
import { closedLine, isOpen, weekday } from './hours';

interface Gate {
  name: string;
  leaves: string[];
  /** doorway centre and the outward direction, hero-local */
  x: number;
  y: number;
  ox: number;
  oy: number;
  at: THREE.Vector3;
  open: boolean;
  timer: number;
}

const GATES: [string, string[], number, number, number, number][] = [
  ['main', ['DOOR_main_a', 'DOOR_main_b'], -0.12, -14, 0, -1],
  ['back', ['DOOR_back_a', 'DOOR_back_b'], -0.7, 22.5, 0, 1],
  ['terrace', ['DOOR_terrace_a', 'DOOR_terrace_b'], 29.6, 15.4, 1, 0],
];
const _l = new THREE.Vector3();

export class Doors implements System {
  readonly day: number;
  private gates: Gate[] = [];

  constructor(
    private game: Game,
    private halls: Halls,
  ) {
    this.day = weekday(game.url);
    const m = halls.hero.root.matrixWorld;
    for (const [name, leaves, x, y, ox, oy] of GATES) {
      const at = new THREE.Vector3(x, 1.5, -y).applyMatrix4(m);
      const gate: Gate = { name, leaves, x, y, ox, oy, at, open: false, timer: 0 };
      this.gates.push(gate);
      // the core registers a plain "open" prompt on hand-operated doors; this plugin runs these itself
      for (const l of leaves) game.interact.remove(`sac:${l}`);
      game.interact.add({
        id: `sac:gate:${name}`,
        position: at,
        radius: 2.4,
        label: 'Open the door',
        enabled: () => !this.isOpen && this.outward(gate) > 0,
        onUse: () => {
          const text = closedLine(this.day, game.env.hours);
          game.events.emitAny('sfx', { name: 'thud', x: at.x, y: at.y, z: at.z, volume: 0.5 });
          game.events.emit('toast', { text, kind: 'warn', ms: 3600 });
        },
      });
    }
  }

  get isOpen(): boolean {
    return isOpen(this.day, this.game.env.hours);
  }

  /** how far the player stands in front of (+) or behind (-) a gate */
  private outward(g: Gate): number {
    const l = this.halls.local(this.game.player.body.position, _l);
    return (l.x - g.x) * g.ox + (l.y - g.y) * g.oy;
  }

  update(dt: number): void {
    const p = this.game.player.body.position;
    for (const g of this.gates) {
      const d = Math.hypot(p.x - g.at.x, p.z - g.at.z);
      const near = d < 2.5 && Math.abs(p.y + 0.9 - g.at.y) < 1.7;
      if (near && !g.open && (this.isOpen || this.outward(g) < 0)) this.set(g, true);
      else if (near && g.open) g.timer = 1.1;
      else if (g.open && (g.timer -= dt) <= 0 && d > 3.2) this.set(g, false);
    }
  }

  private set(g: Gate, open: boolean): void {
    g.open = open;
    g.timer = 1.1;
    for (const l of g.leaves) this.game.heroes.door('sac', l, open);
  }
}
