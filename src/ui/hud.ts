// Always-on overlay: toasts, the contextual hint, and a debug readout (toggle with the ` key).
import type { Game, System } from '../core/game';
import { lowerTier, saveTier } from '../core/quality';

export class Hud implements System {
  readonly root: HTMLElement;
  private toasts: HTMLElement;
  private hint: HTMLElement;
  private debug: HTMLElement;
  private debugOn = false;
  private hintId: string | undefined;
  /** what a plugin asked the hint to say, or null */
  private prompt: string | null = null;
  /** the prompt showing is itself the way out of the seat */
  private promptExits = false;
  private seated = false;
  /** the text in the hint element right now */
  private shown = '';
  /** touch screens: the prompt handed to the context button instead of being shown in the bar (null = none) */
  private action: string | null = null;
  private tick = 0;

  constructor(private game: Game) {
    this.root = document.getElementById('ui')!;
    this.toasts = this.el('div', 'toasts');
    this.hint = this.el('div', 'hint');
    this.debug = this.el('div', 'debug');
    const url = new URLSearchParams(location.search);
    if (url.has('debug')) this.setDebug(true);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote') this.setDebug(!this.debugOn);
    });
    game.events.on('toast', (t) => this.toast(t.text, t.kind ?? 'info', t.ms ?? 3200));
    game.events.on('hint', (h) => this.setHint(h.text, h.id, h.exit === true));
    game.events.onAny('slowDevice', () => this.offerLowerTier());
    // the touch controls came on (at the first touch): the prompt moves from the bar to the context button
    game.events.onAny('touchOn', () => this.showHint());
  }

  /**
   * The game has been running badly for a while: one tap (or G, since the mouse is held by the game on a
   * computer) takes the graphics a tier down. The page reloads.
   */
  private offerLowerTier(): void {
    const lower = lowerTier(this.game.quality.tier);
    if (!lower) return;
    const t = document.createElement('div');
    t.className = 'toast warn action';
    const keys = !matchMedia('(pointer: coarse)').matches;
    t.innerHTML = `<span>Game atak raha hai?</span><button type="button" data-go>${keys ? '<kbd>G</kbd> ' : ''}Lower graphics</button><button type="button" data-no aria-label="Cancel">\u00d7</button>`;
    const go = (): void => {
      saveTier(lower);
      const u = new URL(location.href);
      u.searchParams.set('q', lower);
      location.href = u.href;
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.code === 'KeyG' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target instanceof HTMLInputElement)) go();
    };
    const close = (): void => {
      window.removeEventListener('keydown', onKey);
      t.classList.add('out');
      setTimeout(() => t.remove(), 450);
    };
    t.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if ('go' in b.dataset) go();
      else close();
    });
    // shown once the player can see it (the title screen hides the messages) and for long enough to be read
    const show = (): void => {
      if (getComputedStyle(this.toasts).visibility === 'hidden' || this.game.paused) {
        setTimeout(show, 1500);
        return;
      }
      this.toasts.appendChild(t);
      if (keys) window.addEventListener('keydown', onKey);
      setTimeout(close, 25000);
    };
    show();
  }

  private el(tag: string, cls: string): HTMLElement {
    const e = document.createElement(tag);
    e.className = cls;
    this.root.appendChild(e);
    return e;
  }

  setDebug(on: boolean): void {
    this.debugOn = on;
    this.debug.classList.toggle('show', on);
  }

  toast(text: string, kind: string, ms: number): void {
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.innerHTML = text;
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 3) this.toasts.firstElementChild?.remove();
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => t.remove(), ms + 450);
  }

  setHint(text: string | null, id?: string, exit = false): void {
    if (text === null) {
      if (id && this.hintId && id !== this.hintId) return; // someone else owns the hint now
      this.hintId = undefined;
      this.prompt = null;
      this.promptExits = false;
    } else {
      this.hintId = id;
      this.prompt = text;
      this.promptExits = exit;
    }
    this.showHint();
  }

  /**
   * The hint as shown: the prompt a plugin asked for, and, whenever the player is sitting, how to get up again
   * (every seat lets go on a move or a jump; nothing said so, and players sat there wondering).
   */
  private showHint(): void {
    let text = this.prompt ?? '';
    // On a touch screen a prompt that starts with its key ("<b>Tap</b> Open the door") is not shown down here:
    // it becomes the one context button beside the right thumb (src/plugins/ui/touch.ts), with the same words.
    let action: string | null = null;
    if (text && document.body.classList.contains('bu-istouch')) {
      const m = /^\s*<(b|kbd)>[^<]*<\/\1>\s*([\s\S]+)$/.exec(text);
      if (m) {
        action = m[2];
        text = '';
      }
    }
    if (action !== this.action) {
      this.action = action;
      this.game.events.emitAny('touchAction', { label: action });
    }
    if (this.seated && !this.promptExits) {
      const up = matchMedia('(pointer: coarse)').matches ? 'Move to get up' : '<kbd>W</kbd> Get up';
      text = text ? `${text}<i class="hint-or"></i>${up}` : up;
    }
    if (!text) {
      this.hint.classList.remove('show');
      return;
    }
    if (this.shown !== text) {
      this.shown = text;
      this.hint.innerHTML = text;
    }
    this.hint.classList.add('show');
  }

  update(): void {
    const seated = this.game.player.mode === 'seated';
    if (seated !== this.seated) {
      this.seated = seated;
      this.showHint();
    }
    if (!this.debugOn) return;
    if (this.tick++ % 10) return;
    const g = this.game;
    const p = g.player;
    const info = g.renderer.info;
    const pos = p.body.position;
    this.debug.textContent =
      `fps ${g.fps.toFixed(0)}  calls ${info.render.calls}  tris ${(info.render.triangles / 1000).toFixed(0)}k\n` +
      `pos ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}  spd ${p.speed.toFixed(1)}  ${p.body.grounded ? 'ground' : 'air'}  ${p.mode}\n` +
      `time ${g.env.hours.toFixed(2)}  ${g.env.weather}  q=${g.quality.tier}  geo ${info.memory.geometries} tex ${info.memory.textures}`;
  }
}
