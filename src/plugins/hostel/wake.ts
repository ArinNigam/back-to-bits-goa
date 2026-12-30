// The view from the bed: waking up at the start of a new game, and sleeping on the bed later.
//
//   hold()   lie in bed looking at the fan (behind the title screen, before the player presses start)
//   wake()   eyes open, a wingmate knocks and shouts, the camera sits up and turns to the door
//   sleep()  eyes close where you stand, the clock jumps, then the same waking up
//
// The camera is taken with game.follow.override and handed back at the end; the player is 'frozen' meanwhile.
// Any key, click or tap skips it (after a short moment, so the click on the start button does not).
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import type { Hero } from '../../world/hero';

/** piecewise-linear keyframes: [time, value] pairs, sorted by time */
type Keys = readonly (readonly [number, number])[];

function at(keys: Keys, t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const a = keys[i - 1];
      const b = keys[i];
      const k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * k * k * (3 - 2 * k);
    }
  }
  return keys[keys.length - 1][1];
}

// how far the eyes are open (0 shut .. 1 open), the blur in pixels, and how far the body has sat up
const EYES: Keys = [[0, 0], [0.35, 0], [1.5, 0.34], [1.95, 0.08], [2.2, 0.08], [3.0, 1], [4.75, 1], [4.95, 0], [5.1, 0], [5.45, 1]];
const BLUR: Keys = [[0, 7], [1.5, 5], [2.2, 4], [3.3, 0]];
const SIT: Keys = [[0, 0], [2.5, 0], [4.6, 1]];
const T_KNOCK = 0.45;
const T_LINE = 0.95;
const T_HANDOVER = 5.02;
const T_END = 5.5;
const T_SKIP_TO = 4.75;
const SKIP_AFTER = 0.7;
const T_DOWN = 0.75;

export interface WakeOptions {
  /** two knocks on the door before the line */
  knock?: boolean;
  /** a line shouted from the corridor (speech subtitle) */
  say?: { who: string; text: string };
  /** a line shown as a toast once the eyes are open */
  toast?: string;
  /** shown after the camera is handed back */
  hint?: string;
  /** runs while the eyes are shut (sleep: move the clock) */
  onDark?: () => void;
}

export class BedScene implements System {
  /** 'hold' lying in bed, 'down' eyes closing, 'up' waking */
  state: 'idle' | 'hold' | 'down' | 'up' = 'idle';
  private t = 0;
  private opts: WakeOptions = {};
  private fired = 0;
  private readonly lie = new THREE.Vector3();
  private readonly sit = new THREE.Vector3();
  private readonly lookFan = new THREE.Vector3();
  private readonly lookDoor = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly knockAt = new THREE.Vector3();
  private readonly eyes: HTMLDivElement;
  private readonly top: HTMLDivElement;
  private readonly bottom: HTMLDivElement;
  private shownOpen = -1;
  private shownBlur = -1;
  private readonly ok: boolean;
  private readonly onSkip = (): void => {
    if (this.state === 'up' && this.t > SKIP_AFTER && this.t < T_SKIP_TO) this.t = T_SKIP_TO;
  };
  private readonly drive = (cam: THREE.PerspectiveCamera): void => {
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
  };

  constructor(
    private game: Game,
    hero: Hero,
  ) {
    const pillow = hero.marker('hostel', 'pillow');
    const bed = hero.marker('hostel', 'bed');
    const fan = hero.marker('hostel', 'fan');
    const door = hero.marker('hostel', 'door');
    this.ok = !!(pillow && bed && fan && door);
    if (pillow && bed && fan && door) {
      this.lie.copy(pillow.position);
      this.lie.y += 0.13;
      // sitting up: the head comes forward along the bed and up, a little towards the room
      this.sit.copy(pillow.position).lerp(bed.position, 0.55);
      this.sit.y = bed.position.y + 0.68;
      this.sit.addScaledVector(this.pos.copy(door.position).sub(bed.position).setY(0).normalize(), 0.12);
      this.lookFan.copy(fan.position);
      this.lookFan.y -= 0.12;
      this.lookDoor.copy(door.position);
      this.lookDoor.y += 0.45;
      this.knockAt.copy(door.position);
    }
    const lid = 'position:absolute;left:-10%;width:120%;height:56%;background:#000;will-change:transform;';
    this.eyes = document.createElement('div');
    this.eyes.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;display:none';
    this.top = document.createElement('div');
    this.top.style.cssText = lid + 'top:0;border-radius:0 0 50% 50%/0 0 22% 22%;box-shadow:0 0 46px 34px #000';
    this.bottom = document.createElement('div');
    this.bottom.style.cssText = lid + 'bottom:0;border-radius:50% 50% 0 0/22% 22% 0 0;box-shadow:0 0 46px 34px #000';
    this.eyes.append(this.top, this.bottom);
    // first child of the overlay root: subtitles, toasts and the title screen stay above the eyelids
    game.ui.prepend(this.eyes);
  }

  get active(): boolean {
    return this.state !== 'idle';
  }

  /** Lie in bed looking up at the fan until wake() is called. */
  hold(): void {
    if (!this.ok || this.state !== 'idle') return;
    this.state = 'hold';
    this.t = 0;
    this.takeCamera();
  }

  wake(opts: WakeOptions = {}): void {
    if (!this.ok || this.state === 'up' || this.state === 'down') return;
    this.opts = opts;
    this.takeCamera();
    this.begin();
  }

  /** Close the eyes where the player stands, then wake up in bed. */
  sleep(opts: WakeOptions = {}): void {
    if (!this.ok || this.state !== 'idle') return;
    this.opts = opts;
    this.state = 'down';
    this.t = 0;
    this.game.player.mode = 'frozen';
    this.game.player.velocity.set(0, 0, 0);
    this.eyes.style.display = 'block';
    this.setEyes(1, 0);
  }

  private takeCamera(): void {
    const g = this.game;
    g.player.mode = 'frozen';
    g.player.velocity.set(0, 0, 0);
    if (g.player.avatar) g.player.avatar.root.visible = false;
    this.pos.copy(this.lie);
    this.look.copy(this.lookFan);
    g.follow.override = this.drive;
    // lying in bed there is no map or compass to look at: the picture and the spoken line only (ui.css)
    document.body.classList.add('bu-cine');
  }

  private begin(): void {
    this.state = 'up';
    this.t = 0;
    this.fired = 0;
    this.eyes.style.display = 'block';
    this.setEyes(0, 7);
    window.addEventListener('keydown', this.onSkip);
    window.addEventListener('pointerdown', this.onSkip);
  }

  private setEyes(open: number, blur: number): void {
    const o = Math.round(open * 200) / 200;
    if (o !== this.shownOpen) {
      this.shownOpen = o;
      this.top.style.transform = `translateY(${(-o * 118).toFixed(1)}%)`;
      this.bottom.style.transform = `translateY(${(o * 118).toFixed(1)}%)`;
    }
    const b = Math.round(blur * 2) / 2;
    if (b !== this.shownBlur) {
      this.shownBlur = b;
      this.game.canvas.style.filter = b > 0 ? `blur(${b}px)` : '';
    }
  }

  private finish(): void {
    this.state = 'idle';
    document.body.classList.remove('bu-cine');
    this.eyes.style.display = 'none';
    this.setEyes(1, 0);
    window.removeEventListener('keydown', this.onSkip);
    window.removeEventListener('pointerdown', this.onSkip);
  }

  private handOver(): void {
    const g = this.game;
    if (g.follow.override === this.drive) g.follow.override = null;
    document.body.classList.remove('bu-cine');
    g.follow.snapBehind(g.player.heading);
    g.follow.pitch = 0.16;
    if (g.player.avatar) g.player.avatar.root.visible = true;
    if (g.player.mode === 'frozen') g.player.mode = 'foot';
    if (this.opts.hint) g.events.emit('toast', { text: this.opts.hint, kind: 'info', ms: 5200 });
  }

  update(dt: number): void {
    if (this.state === 'idle') return;
    const g = this.game;
    this.t += dt;
    const t = this.t;
    if (this.state === 'hold') {
      // slow breathing while the title screen is up
      this.pos.copy(this.lie);
      this.pos.y += Math.sin(t * 1.3) * 0.004;
      this.look.copy(this.lookFan);
      return;
    }
    if (this.state === 'down') {
      this.setEyes(1 - Math.min(1, t / (T_DOWN - 0.15)), 0);
      if (t >= T_DOWN) {
        try {
          this.opts.onDark?.();
        } catch (err) {
          console.error('[hostel] sleep', err);
        }
        const spawn = g.heroes.marker('ah_hostel', 'spawn', 'player');
        if (spawn) {
          g.player.respawnAt(spawn.position.x, spawn.position.y + 0.05, spawn.position.z);
          g.player.heading = spawn.heading;
        }
        this.takeCamera();
        this.begin();
      }
      return;
    }
    // ---- waking up
    const o = this.opts;
    if (this.fired < 1 && t >= T_KNOCK) {
      this.fired = 1;
      if (o.knock) {
        const k = this.knockAt;
        g.events.emitAny('sfx', { name: 'thud', x: k.x, y: k.y, z: k.z, volume: 0.9, pitch: 1.15 });
        setTimeout(() => g.events.emitAny('sfx', { name: 'thud', x: k.x, y: k.y, z: k.z, volume: 1, pitch: 1.1 }), 190);
        setTimeout(() => g.events.emitAny('sfx', { name: 'thud', x: k.x, y: k.y, z: k.z, volume: 0.8, pitch: 1.2 }), 370);
      }
    }
    if (this.fired < 2 && t >= T_LINE) {
      this.fired = 2;
      if (o.say) g.events.emit('say', { who: o.say.who, text: o.say.text, ms: 3600 });
      if (o.toast) g.events.emit('toast', { text: o.toast, kind: 'info', ms: 3800 });
    }
    if (this.fired < 3 && t >= T_HANDOVER) {
      this.fired = 3;
      this.handOver();
    }
    const s = at(SIT, t);
    this.pos.lerpVectors(this.lie, this.sit, s);
    this.pos.y += Math.sin(t * 1.3) * 0.004 * (1 - s) + Math.sin(s * Math.PI) * 0.05;
    this.look.lerpVectors(this.lookFan, this.lookDoor, s);
    this.setEyes(at(EYES, t), at(BLUR, t));
    if (t >= T_END) this.finish();
  }
}
