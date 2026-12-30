// Owns "which menu is open": pausing, keyboard capture, pointer lock, focus and the Esc key.
import type { Game } from '../../core/game';
import type { Action } from '../../core/input';
import type { CampusMap } from './mapdraw';

export interface Modal {
  id: string;
  el: HTMLElement;
  /** stop the world while this is open */
  pause?: boolean;
  /** cards are read with the pointer still locked */
  keepLock?: boolean;
  /** pressing this action again closes it */
  keys?: Action[];
  onOpen?(arg?: string): void;
  onClose?(): void;
  /** every rendered frame while on top */
  tick?(dt: number): void;
}

export interface Marker {
  id: string;
  /** read at every redraw, so a live Vector3 follows its owner */
  position: { x: number; z: number };
  kind?: string;
  label?: string;
  color?: string;
}

export interface Settings {
  volume: number;
  muted: boolean;
  /** spoken lines (voice.plugin.ts) */
  voices: boolean;
  sensitivity: number;
}

const GAME_ACTIONS: Action[] = ['jump', 'interact', 'mount', 'bell', 'phone', 'map', 'photo', 'camera', 'brake'];

export class Shell {
  readonly stack: Modal[] = [];
  readonly modals = new Map<string, Modal>();
  readonly markers = new Map<string, Marker>();
  started = false;
  touch = false;
  /** the part of the screen (px from the top) that speech bubbles may use: below the top rows, above the thumbs */
  viewTop = 70;
  viewBottom = Infinity;
  settings: Settings;
  map!: CampusMap;
  private pausedByUs = false;
  private relock = false;
  private selfUnlock = false;
  private lastClose = 0;
  private foreignBefore = false;

  constructor(
    readonly game: Game,
    readonly root: HTMLElement,
  ) {
    this.settings = { volume: 0.8, muted: false, voices: true, sensitivity: 1, ...game.save.get<Partial<Settings>>('settings', {}) };
    game.input.sensitivity = 0.0024 * this.settings.sensitivity;
    root.addEventListener('keydown', (e) => this.onKey(e));
    // the core also cancels the release of Space, which would stop a focused button from firing.
    // Keep the real event here and send the core a copy, so its "held" state still clears.
    root.addEventListener('keyup', (e) => {
      if (e.code !== 'Space') return;
      e.stopPropagation();
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) return;
      if (this.selfUnlock) {
        this.selfUnlock = false;
        return;
      }
      // Esc with a locked pointer only reaches us as a lost lock. Wait a moment: another plugin
      // (the phone) may be releasing the pointer on purpose.
      setTimeout(() => {
        if (performance.now() - this.lastClose < 300) return;
        if (this.top?.keepLock) this.close();
        else if (this.idle) this.open('pause');
      }, 80);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.idle) this.open('pause');
    });
  }

  get top(): Modal | undefined {
    return this.stack[this.stack.length - 1];
  }
  /** playing, with no menu of ours or anyone else's open */
  get idle(): boolean {
    return this.started && !this.stack.length && !this.game.input.uiCapture;
  }

  add(m: Modal): void {
    this.modals.set(m.id, m);
    m.el.classList.add('bu-modal');
    m.el.hidden = true;
    this.root.appendChild(m.el);
  }

  sfx(name: string, volume = 0.6): void {
    this.game.events.emitAny('sfx', { name, volume });
  }

  open(id: string, arg?: string): void {
    const m = this.modals.get(id);
    if (!m || !this.started) return;
    if (this.stack.includes(m)) {
      while (this.top !== m) this.close();
      m.onOpen?.(arg);
      return;
    }
    const g = this.game;
    if (!this.stack.length) this.relock = g.input.pointerLocked;
    else this.top!.el.hidden = true;
    this.stack.push(m);
    if (!m.keepLock && document.pointerLockElement) {
      this.selfUnlock = true;
      g.input.exitLock();
    }
    g.input.uiCapture = true;
    if (m.pause && !g.paused) {
      this.pausedByUs = true;
      g.setPaused(true);
    }
    m.el.hidden = false;
    this.root.dataset.modal = id;
    this.sfx('ui_open');
    m.onOpen?.(arg);
    if (!m.keepLock) m.el.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
  }

  close(): void {
    const m = this.stack.pop();
    if (!m) return;
    const g = this.game;
    m.el.hidden = true;
    m.onClose?.();
    this.lastClose = performance.now();
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    const back = this.top;
    if (back) {
      back.el.hidden = false;
      this.root.dataset.modal = back.id;
      back.onOpen?.();
      back.el.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
      return;
    }
    delete this.root.dataset.modal;
    g.input.uiCapture = false;
    if (this.pausedByUs) {
      this.pausedByUs = false;
      g.setPaused(false);
    }
    this.sfx('ui_click');
    if (this.relock && !g.input.isTouch && !document.pointerLockElement) g.input.requestLock();
  }

  closeAll(): void {
    while (this.stack.length) this.close();
  }

  saveSettings(): void {
    const s = this.settings;
    this.game.save.set('settings', s);
    this.game.input.sensitivity = 0.0024 * s.sensitivity;
    this.announce();
  }

  announce(): void {
    this.game.events.emitAny('settings', { volume: this.settings.volume, muted: this.settings.muted, voices: this.settings.voices });
  }

  /** a phone plugin is installed, so the phone button has something to open */
  get hasPhone(): boolean {
    return this.game.services.has('phone') || Object.keys(this.game.pluginStatus).some((n) => /phone|friend/.test(n));
  }

  /** Every rendered frame, paused or not. */
  tick(dt: number): void {
    const inp = this.game.input;
    const top = this.top;
    if (top) {
      let shut = inp.consume('pause');
      if (top.keys) for (const k of top.keys) if (inp.consume(k)) shut = true;
      if (!shut && top.id === 'pause' && inp.consume('map')) this.open('map');
      for (const a of GAME_ACTIONS) inp.consume(a);
      if (shut) this.close();
      else top.tick?.(dt);
      this.foreignBefore = false;
      return;
    }
    const foreign = inp.uiCapture;
    if (this.started && !foreign && !this.foreignBefore) {
      if (inp.consume('pause')) this.open('pause');
      else if (inp.consume('map')) this.open('map');
      else if (inp.consume('photo')) this.open('photo');
    }
    this.foreignBefore = foreign;
  }

  // The core input swallows Tab and Space for the game; inside a menu they belong to the browser.
  private onKey(e: KeyboardEvent): void {
    const top = this.top;
    if (!top) {
      if (e.code === 'Tab' || e.code === 'Space') e.stopPropagation();
      return;
    }
    const t = e.target as HTMLElement;
    const field = t.tagName === 'INPUT' || t.tagName === 'SELECT';
    if (e.code === 'Escape' && field) {
      this.game.input.press('pause');
      return;
    }
    const step = e.code === 'Tab' ? (e.shiftKey ? -1 : 1) : field ? 0 : e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
    if (step) {
      const list = [...top.el.querySelectorAll<HTMLElement>('button, input, select, a[href], summary, [tabindex="0"]')].filter((x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
      if (list.length) {
        const i = list.indexOf(t);
        list[(i + step + list.length) % list.length].focus();
      }
      e.preventDefault();
      e.stopPropagation();
    } else if (e.code === 'Space') e.stopPropagation();
  }
}
