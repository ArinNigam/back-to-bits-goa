// "Press E to ..." interactions. Anything can register a point in the world; the closest enabled
// one within reach shows a hint and fires when the player presses the interact action.
import type { Game, System } from './game';

export interface Interactable {
  id: string;
  /** world position (read every frame, so a moving object can pass its own Vector3) */
  position: { x: number; y: number; z: number };
  /** reach in metres, measured horizontally from the player's feet */
  radius: number;
  /** text after the key, e.g. "Darwaza kholo". Return null to hide without unregistering. */
  label: string | (() => string | null);
  onUse: () => void;
  enabled?: () => boolean;
  /** vertical tolerance in metres (default 1.8), so the floor above does not trigger it */
  maxDy?: number;
  /** higher wins when two are in reach (default 0) */
  priority?: number;
}

export class Interact implements System {
  private items = new Map<string, Interactable>();
  current: Interactable | null = null;
  private shown: string | null = null;
  /** key name shown in the hint; the mobile UI changes this to "Tap" */
  keyLabel = 'E';
  /** things that stand back for now (true = no prompt): with food in hand, chatting and buckets wait */
  mute: ((id: string) => boolean) | null = null;

  constructor(private game: Game) {}

  add(item: Interactable): () => void {
    this.items.set(item.id, item);
    return () => this.remove(item.id);
  }

  remove(id: string): void {
    if (this.current?.id === id) this.current = null;
    this.items.delete(id);
  }

  has(id: string): boolean {
    return this.items.has(id);
  }

  update(): void {
    const g = this.game;
    const p = g.player.body.position;
    let best: Interactable | null = null;
    let bestScore = Infinity;
    let bestLabel: string | null = null;
    if (!g.input.uiCapture && (g.player.mode === 'foot' || g.player.mode === 'cycle')) {
      for (const it of this.items.values()) {
        const dx = it.position.x - p.x;
        const dz = it.position.z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > it.radius * it.radius) continue;
        if (Math.abs(it.position.y - (p.y + 0.9)) > (it.maxDy ?? 1.8)) continue;
        if (it.enabled && !it.enabled()) continue;
        if (this.mute?.(it.id)) continue;
        const label = typeof it.label === 'function' ? it.label() : it.label;
        if (!label) continue;
        const score = Math.sqrt(d2) - (it.priority ?? 0) * 10;
        if (score < bestScore) {
          bestScore = score;
          best = it;
          bestLabel = label;
        }
      }
    }
    this.current = best;
    const text = best ? `<b>${this.keyLabel}</b> ${bestLabel}` : null;
    if (text !== this.shown) {
      this.shown = text;
      g.events.emit('hint', { text, id: 'interact' });
    }
    if (best && g.input.wasPressed('interact')) {
      g.input.consume('interact');
      g.events.emit('interact', { id: best.id });
      try {
        best.onUse();
      } catch (err) {
        console.error(`[interact] ${best.id} threw`, err);
      }
    }
  }
}
