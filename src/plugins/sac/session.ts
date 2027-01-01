// What the three small games share: taking over the player and camera, the score panel, ways to stop,
// and an arm that really holds the bat.
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import type { Avatar } from '../../player/avatar';
import type { PlayerMode } from '../../player/player';

const CSS = `
.sac-g{position:absolute;left:50%;top:calc(18px + env(safe-area-inset-top,0px));transform:translateX(-50%);min-width:290px;max-width:92vw;padding:10px 14px 12px;border-radius:8px;
 color:var(--cream,#fff3da);background:linear-gradient(180deg,var(--board-2,#1b6148),var(--board,#14503b));box-shadow:0 0 0 2px var(--cream,#fff3da) inset,0 6px 18px rgba(0,0,0,.35);
 font-family:var(--ui-font,system-ui,sans-serif);text-align:center;pointer-events:none;z-index:15;box-sizing:border-box}
.sac-g[hidden]{display:none}
.sac-g b{display:block;font-size:30px;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:.02em}
.sac-g small{display:block;font-size:13px;font-weight:700;opacity:.86}
.sac-g p{margin:6px 0 8px;font-size:15px;font-weight:600;min-height:20px}
.sac-g i{position:relative;display:block;height:14px;margin:0 0 10px;border-radius:7px;background:rgba(0,0,0,.35);overflow:hidden}
.sac-g i[hidden]{display:none}
.sac-g i u{position:absolute;top:0;bottom:0;background:var(--marigold,#f4b13e);border-radius:7px}
.sac-g i s{position:absolute;top:0;bottom:0;width:5px;margin-left:-2.5px;background:#fff;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.45)}
.sac-g button{pointer-events:auto;cursor:pointer;border:0;border-radius:6px;padding:7px 14px;font:700 14px/1.2 var(--ui-font,system-ui,sans-serif);color:var(--ink,#2c1a12);background:var(--plaster,#f7e9cb);touch-action:manipulation}
.sac-g button:focus-visible{outline:3px solid var(--marigold,#f4b13e);outline-offset:2px}
@media (max-height:480px){.sac-g{padding:6px 12px 8px;top:6px}.sac-g b{font-size:22px}.sac-g p{margin:3px 0 5px;font-size:13px}}
`;

export class Panel {
  readonly el = document.createElement('div');
  private score: HTMLElement;
  private sub: HTMLElement;
  private msg: HTMLElement;
  private bar: HTMLElement;
  private zone: HTMLElement;
  private dot: HTMLElement;
  private btn: HTMLButtonElement;
  private shown = '';

  constructor(game: Game, onExit: () => void) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.el.className = 'sac-g';
    this.el.hidden = true;
    this.el.innerHTML = '<small></small><b></b><p aria-live="polite"></p><i><u></u><s></s></i><button type="button"></button>';
    [this.sub, this.score, this.msg, this.bar, this.btn] = [...this.el.children] as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLButtonElement];
    [this.zone, this.dot] = [...this.bar.children] as HTMLElement[];
    this.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.btn.blur();
      onExit();
    });
    game.ui.appendChild(this.el);
  }

  open(touch: boolean): void {
    this.btn.textContent = touch ? 'Stop' : 'Stop (E)';
    this.shown = '';
    this.el.hidden = false;
  }
  close(): void {
    this.el.hidden = true;
  }
  text(sub: string, score: string, msg: string): void {
    const key = sub + '\n' + score + '\n' + msg;
    if (key === this.shown) return;
    this.shown = key;
    this.sub.textContent = sub;
    this.score.textContent = score;
    this.msg.textContent = msg;
  }
  /** timing bar: the marigold part is the moment to tap; all values 0..1, null hides the bar */
  timing(from: number | null, to = 0, at = 0): void {
    this.bar.hidden = from === null;
    if (from === null) return;
    this.zone.style.left = `${from * 100}%`;
    this.zone.style.width = `${(to - from) * 100}%`;
    this.dot.style.left = `${THREE.MathUtils.clamp(at, 0, 1) * 100}%`;
  }
}

export interface Play {
  /** put the player and the camera in place */
  start(): void;
  fixed?(dt: number): void;
  frame(dt: number): void;
  camera(cam: THREE.PerspectiveCamera, dt: number): void;
  /** the player tapped (Space, click or touch) */
  tap(): void;
  stop(): void;
  /** where the player stands afterwards */
  readonly exit: THREE.Vector3;
}

/** Runs at most one small game at a time. */
export class Session implements System {
  current: Play | null = null;
  readonly panel: Panel;
  /** pointer position across the screen, -1 left .. 1 right */
  pointer = 0;
  pointerMoved = false;
  touch = false;
  private tapped = false;
  private saved: { mode: PlayerMode; heading: number; fov: number; arm: [THREE.Bone, THREE.Quaternion][] } | null = null;

  constructor(readonly game: Game) {
    this.panel = new Panel(game, () => this.stop());
    window.addEventListener('pointermove', (e) => {
      if (!this.current || game.input.pointerLocked) return;
      this.pointer = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      this.pointerMoved = true;
      this.touch = e.pointerType === 'touch';
    });
    window.addEventListener('pointerdown', (e) => {
      if (!this.current || game.paused || this.panel.el.contains(e.target as Node) || (e.target as HTMLElement).closest?.('button')) return;
      this.touch = e.pointerType === 'touch';
      if (this.touch) {
        this.pointer = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        this.pointerMoved = true;
      }
      this.tapped = true;
    });
    document.addEventListener('pointerlockchange', () => {
      if (!this.current || document.pointerLockElement || game.paused || game.input.uiCapture) return;
      // Esc with a captured mouse arrives only as a lost lock: it ends the game instead of opening the menu
      this.stop();
      game.input.uiCapture = true;
      setTimeout(() => {
        if (!game.paused && !document.querySelector('.bu[data-modal]')) game.input.uiCapture = false;
      }, 160);
    });
    game.events.on('teleport', () => this.stop(false));
  }

  begin(p: Play): void {
    if (this.current) return;
    const g = this.game;
    const pl = g.player;
    const arm: [THREE.Bone, THREE.Quaternion][] = [];
    for (const n of ['RightArm', 'RightForeArm']) {
      const b = pl.avatar?.bones.get(n);
      if (b) arm.push([b, b.quaternion.clone()]);
    }
    this.saved = { mode: pl.mode, heading: pl.heading, fov: g.camera.fov, arm };
    this.current = p;
    this.tapped = false;
    this.pointerMoved = false;
    this.touch = g.input.isTouch;
    pl.mode = 'frozen';
    pl.velocity.set(0, 0, 0);
    pl.speed = 0;
    this.panel.open(this.touch);
    this.panel.timing(null);
    p.start();
    g.follow.override = (cam, dt) => p.camera(cam, dt);
    g.events.emitAny('minigame', { on: true });
  }

  stop(restore = true): void {
    const p = this.current;
    if (!p || !this.saved) return;
    const g = this.game;
    const pl = g.player;
    this.current = null;
    p.stop();
    this.panel.close();
    g.follow.override = null;
    g.camera.fov = this.saved.fov;
    g.camera.updateProjectionMatrix();
    for (const [b, q] of this.saved.arm) b.quaternion.copy(q);
    if (pl.avatar) pl.avatar.root.visible = true;
    pl.mode = 'foot';
    pl.speed = 0;
    if (restore) {
      pl.respawnAt(p.exit.x, p.exit.y, p.exit.z);
      g.follow.snapBehind(pl.heading);
    }
    this.saved = null;
    g.events.emitAny('minigame', { on: false });
  }

  fixedUpdate(dt: number): void {
    this.current?.fixed?.(dt);
  }

  update(dt: number): void {
    const p = this.current;
    if (!p) return;
    const inp = this.game.input;
    if (this.game.player.mode !== 'frozen') return this.stop(false); // something else took the player over
    if (inp.consume('interact') || inp.consume('pause')) return this.stop();
    if (inp.consume('jump')) this.tapped = true;
    // nothing else may react while a game is on
    for (const a of ['mount', 'bell', 'phone', 'map', 'photo', 'camera'] as const) inp.consume(a);
    if (this.tapped) {
      this.tapped = false;
      p.tap();
    }
    p.frame(dt);
  }
}

const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _h = new THREE.Vector3();
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _wq = new THREE.Quaternion();

function aim(b: THREE.Bone, from: THREE.Vector3, tip: THREE.Vector3, to: THREE.Vector3): void {
  _q.setFromUnitVectors(_d.copy(tip).sub(from).normalize(), _p.copy(to).sub(from).normalize());
  b.getWorldQuaternion(_wq).premultiply(_q);
  b.parent!.getWorldQuaternion(_pq).invert();
  b.quaternion.copy(_pq.multiply(_wq));
  b.updateWorldMatrix(false, true);
}

/** Two-bone reach: bend the right arm so that the hand lands on (or as near as it can to) a world point. */
export function reach(a: Avatar, target: THREE.Vector3): void {
  const up = a.bones.get('RightArm');
  const fore = a.bones.get('RightForeArm');
  const hand = a.bones.get('RightHand');
  if (!up || !fore || !hand) return;
  a.root.updateMatrixWorld(true);
  up.getWorldPosition(_s);
  fore.getWorldPosition(_e);
  hand.getWorldPosition(_h);
  const l1 = _s.distanceTo(_e);
  const l2 = _e.distanceTo(_h);
  const dir = target.clone().sub(_s);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.985);
  dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const pole = new THREE.Vector3(0, -1, 0).addScaledVector(dir, dir.y).normalize(); // elbow hangs down
  const elbow = _s.clone().addScaledVector(dir, along).addScaledVector(pole, off);
  const wrist = _s.clone().addScaledVector(dir, d);
  aim(up, _s, _e, elbow);
  fore.getWorldPosition(_e);
  hand.getWorldPosition(_h);
  aim(fore, _e, _h, wrist);
}
