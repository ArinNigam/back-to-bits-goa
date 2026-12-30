// Unified input: keyboard + mouse (pointer lock or drag), touch (virtual stick + look drag), gamepad.
// Gameplay code reads actions, never raw keys.

export type Action =
  | 'jump'
  | 'run'
  | 'interact'
  | 'mount'
  | 'bell'
  | 'phone'
  | 'map'
  | 'photo'
  | 'pause'
  | 'camera'
  | 'brake'
  | 'walk';

const KEYMAP: Record<string, Action> = {
  Space: 'jump',
  ShiftLeft: 'run',
  ShiftRight: 'run',
  KeyE: 'interact',
  KeyF: 'mount',
  KeyB: 'bell',
  KeyP: 'phone',
  Tab: 'phone',
  KeyM: 'map',
  KeyC: 'photo',
  Escape: 'pause',
  KeyV: 'camera',
  KeyX: 'brake',
  ControlLeft: 'walk',
};

export class Input {
  /** x: strafe right (+), y: forward (+). Length <= 1. */
  moveX = 0;
  moveY = 0;
  /** look deltas accumulated since last frame, in radians */
  lookX = 0;
  lookY = 0;
  zoom = 0;
  /** true while a UI layer wants the keyboard/mouse (menus, phone) */
  uiCapture = false;
  pointerLocked = false;
  isTouch = false;

  private down = new Set<Action>();
  private pressed = new Set<Action>();
  private keys = new Set<string>();
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  // touch stick supplied by the mobile UI
  private stickX = 0;
  private stickY = 0;
  private virtualDown = new Set<Action>();
  sensitivity = 0.0024;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.releaseAll());
    canvas.addEventListener('mousedown', (e) => {
      if (this.uiCapture) return;
      if (e.button === 0 && !this.isTouch) {
        if (!this.pointerLocked) this.requestLock();
      }
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    window.addEventListener('mouseup', () => (this.dragging = false));
    window.addEventListener('mousemove', (e) => {
      if (this.uiCapture) return;
      if (this.pointerLocked) {
        this.lookX += e.movementX * this.sensitivity;
        this.lookY += e.movementY * this.sensitivity;
      } else if (this.dragging) {
        this.lookX += (e.clientX - this.lastX) * this.sensitivity * 1.6;
        this.lookY += (e.clientY - this.lastY) * this.sensitivity * 1.6;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.uiCapture) return;
        this.zoom += Math.sign(e.deltaY);
        e.preventDefault();
      },
      { passive: false },
    );
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });
    window.addEventListener('touchstart', () => (this.isTouch = true), { once: true, passive: true });
  }

  requestLock(): void {
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* pointer lock can be refused (headless, iframes); drag-look still works */
    }
  }

  exitLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private onKey(e: KeyboardEvent, isDown: boolean): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (isDown) this.keys.add(e.code);
    else this.keys.delete(e.code);
    const a = KEYMAP[e.code];
    if (a) {
      if (isDown) {
        if (!this.down.has(a)) this.pressed.add(a);
        this.down.add(a);
      } else this.down.delete(a);
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    }
    if (e.code.startsWith('Arrow')) e.preventDefault();
  }

  private releaseAll(): void {
    this.keys.clear();
    this.down.clear();
    this.dragging = false;
  }

  // ---- used by the touch UI and by tests
  setStick(x: number, y: number): void {
    this.stickX = x;
    this.stickY = y;
  }
  addLook(dx: number, dy: number): void {
    this.lookX += dx;
    this.lookY += dy;
  }
  setVirtual(a: Action, isDown: boolean): void {
    if (isDown) {
      if (!this.virtualDown.has(a)) this.pressed.add(a);
      this.virtualDown.add(a);
    } else this.virtualDown.delete(a);
  }
  press(a: Action): void {
    this.pressed.add(a);
  }

  isDown(a: Action): boolean {
    return !this.uiCapture && (this.down.has(a) || this.virtualDown.has(a));
  }
  /** true only on the frame the action went down */
  wasPressed(a: Action): boolean {
    return this.pressed.has(a);
  }
  /** like wasPressed, but ignores uiCapture (for pause / closing menus) */
  consume(a: Action): boolean {
    if (this.pressed.has(a)) {
      this.pressed.delete(a);
      return true;
    }
    return false;
  }

  /** Call once per frame before systems read input. */
  poll(): void {
    let x = 0;
    let y = 0;
    if (!this.uiCapture) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
      x += this.stickX;
      y += this.stickY;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (!p) continue;
        const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
        x += dz(p.axes[0] ?? 0);
        y -= dz(p.axes[1] ?? 0);
        this.lookX += dz(p.axes[2] ?? 0) * 0.045;
        this.lookY += dz(p.axes[3] ?? 0) * 0.035;
        const map: [number, Action][] = [
          [0, 'jump'],
          [1, 'brake'],
          [2, 'interact'],
          [3, 'mount'],
          [10, 'run'],
          [5, 'bell'],
        ];
        for (const [bi, act] of map) {
          const b = p.buttons[bi];
          if (!b) continue;
          this.setVirtual(act, b.pressed);
        }
        break;
      }
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.moveX = x;
    this.moveY = y;
  }

  /** Call once per frame after all systems have read input. */
  endFrame(): void {
    this.pressed.clear();
    this.lookX = 0;
    this.lookY = 0;
    this.zoom = 0;
  }
}
