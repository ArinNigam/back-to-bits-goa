// Photo mode: the world stops, the camera flies free, and the shutter saves a PNG.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { clock12, html, icon, setText, $ } from './dom';
import type { Modal, Shell } from './shell';

const FILTERS = [
  { id: 'none', label: 'None', css: '' },
  { id: 'dhoop', label: 'Sunny', css: 'sepia(0.28) saturate(1.45) contrast(1.05) brightness(1.04)' },
  { id: 'monsoon', label: 'Monsoon', css: 'saturate(0.8) hue-rotate(12deg) contrast(1.12) brightness(0.96)' },
  { id: 'purani', label: 'Vintage', css: 'sepia(0.62) contrast(0.92) brightness(1.08) saturate(1.1)' },
  { id: 'digicam', label: 'Digicam 2010', css: 'contrast(1.28) saturate(1.3) brightness(1.06)' },
  { id: 'bw', label: 'Black & white', css: 'grayscale(1) contrast(1.18)' },
];
const CREDIT = 'Back to BITS Goa · unofficial';
const LEASH = 45;

type M = number[]; // 3 x 4 colour matrix
function matrixOf(fn: string, v: number): M {
  const lum = (s: number, r = 0.213, g = 0.715, b = 0.072): M => [r + (1 - r) * s, g - g * s, b - b * s, 0, r - r * s, g + (1 - g) * s, b - b * s, 0, r - r * s, g - g * s, b + (1 - b) * s, 0];
  if (fn === 'brightness') return [v, 0, 0, 0, 0, v, 0, 0, 0, 0, v, 0];
  if (fn === 'contrast') return [v, 0, 0, 0.5 - v / 2, 0, v, 0, 0.5 - v / 2, 0, 0, v, 0.5 - v / 2];
  if (fn === 'saturate') return lum(v);
  if (fn === 'grayscale') return lum(1 - v, 0.2126, 0.7152, 0.0722);
  if (fn === 'sepia') {
    const k = 1 - v;
    return [0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k, 0, 0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k, 0, 0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k, 0];
  }
  const a = (v * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0, 0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283, 0, 0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0];
}
/** The CSS filter done by hand, for browsers whose 2D canvas has no `filter` (Safari). */
export function applyByHand(ctx: CanvasRenderingContext2D, w: number, h: number, css: string): void {
  const steps = [...css.matchAll(/([a-z-]+)\(([\d.]+)/g)].map((m) => matrixOf(m[1], Number(m[2])));
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] / 255;
    let g = d[i + 1] / 255;
    let b = d[i + 2] / 255;
    for (const m of steps) {
      const nr = m[0] * r + m[1] * g + m[2] * b + m[3];
      const ng = m[4] * r + m[5] * g + m[6] * b + m[7];
      const nb = m[8] * r + m[9] * g + m[10] * b + m[11];
      r = Math.min(1, Math.max(0, nr));
      g = Math.min(1, Math.max(0, ng));
      b = Math.min(1, Math.max(0, nb));
    }
    d[i] = r * 255;
    d[i + 1] = g * 255;
    d[i + 2] = b * 255;
  }
  ctx.putImageData(img, 0, 0);
}

export class PhotoMode implements Modal {
  readonly id = 'photo';
  readonly pause = true;
  readonly keys = ['photo' as const];
  readonly el: HTMLElement;
  /** the last picture taken (tests read it) */
  lastBlob: Blob | null = null;
  lastSize = { w: 0, h: 0 };
  private stage: HTMLElement;
  private frame: HTMLElement;
  private strip: HTMLElement;
  private shot: HTMLElement;
  private url = '';
  private pos = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private side = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private fov = 55;
  private depth = 0;
  private filter = FILTERS[0];
  private story = false;
  private caption = true;
  private keysDown = new Set<string>();
  private pts = new Map<number, { x: number; y: number }>();
  private spread = 0;
  private before = { fov: 62, hours: 0, avatar: true, override: null as Game['follow']['override'] };

  constructor(
    private game: Game,
    private shell: Shell,
  ) {
    const range = (id: string, label: string, min: number, max: number, step: number) => `<label class="bu-range"><span>${label}</span><input type="range" data-r="${id}" min="${min}" max="${max}" step="${step}" /><output></output></label>`;
    this.el = html(`<section class="bu-photo" role="dialog" aria-label="Photo mode"><div class="bu-ph-stage"></div>
      <div class="bu-ph-frame"><div class="bu-ph-strip"><b>${CREDIT}</b><span></span></div></div>
      <div class="bu-ph-panel bu-board">
        <header><h2>Photo mode</h2><button type="button" class="bu-x" data-fold aria-label="Toggle panel" aria-expanded="true">${icon('minus')}</button><button type="button" class="bu-x" data-close aria-label="Close">${icon('close')}</button></header>
        <div class="bu-ph-body">
          ${range('fov', 'Zoom', 18, 95, 1)}${range('time', 'Time', 0, 23.9, 0.1)}${range('depth', 'Depth', -12, 12, 0.1)}
          <div class="bu-ph-filters">${FILTERS.map((f) => `<button type="button" class="bu-chip" data-f="${f.id}" aria-pressed="${f.id === 'none'}">${f.label}</button>`).join('')}</div>
          <p class="bu-ph-help"></p></div>
        <div class="bu-ph-foot"><div class="bu-ph-opts"><button type="button" class="bu-switch" data-t="story" role="switch" aria-checked="false">9:16 story</button><button type="button" class="bu-switch" data-t="caption" role="switch" aria-checked="true">Caption</button></div><button type="button" class="bu-btn bu-shutter" data-shoot data-focus>${icon('camera')}Shoot</button></div></div>
      <div class="bu-ph-shot" hidden><img alt="Tumhari photo" /><div><b>Photo save ho gayi</b><button type="button" class="bu-btn" data-share>${icon('share')}Share</button><button type="button" class="bu-btn alt" data-again>${icon('save')}Save again</button></div></div></section>`);
    this.stage = $(this.el, '.bu-ph-stage');
    this.frame = $(this.el, '.bu-ph-frame');
    this.strip = $(this.el, '.bu-ph-strip');
    this.shot = $(this.el, '.bu-ph-shot');
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      const v = Number(t.value);
      if (t.dataset.r === 'fov') this.fov = v;
      else if (t.dataset.r === 'depth') this.depth = v;
      else if (t.dataset.r === 'time') game.env.setTime(v);
      this.labels();
    });
    const move = (e: PointerEvent) => {
      const p = this.pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.pts.size === 1) {
        const k = (0.0042 * this.fov) / 60;
        this.yaw += dx * k;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k, -1.45, 1.45);
      } else {
        // two fingers: slide the camera, pinch to move in and out
        this.pan(-dx * 0.012, dy * 0.012, 0);
        const [a, b] = [...this.pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.spread) this.setDepth(this.depth + (d - this.spread) * 0.02);
        this.spread = d;
      }
    };
    this.stage.addEventListener('pointerdown', (e) => {
      this.stage.setPointerCapture(e.pointerId);
      this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.spread = 0;
    });
    this.stage.addEventListener('pointermove', move);
    const up = (e: PointerEvent) => {
      this.pts.delete(e.pointerId);
      this.spread = 0;
    };
    this.stage.addEventListener('pointerup', up);
    this.stage.addEventListener('pointercancel', up);
    this.stage.addEventListener('wheel', (e) => this.setDepth(this.depth - Math.sign(e.deltaY) * 0.5), { passive: true });
    window.addEventListener('keydown', (e) => {
      if (shell.top === this) this.keysDown.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keysDown.delete(e.code));
    window.addEventListener('blur', () => this.keysDown.clear());
    window.addEventListener('resize', () => this.layout());
  }

  onOpen(): void {
    const g = this.game;
    const cam = g.camera;
    this.before = { fov: cam.fov, hours: g.env.hours, avatar: g.player.avatar?.root.visible ?? true, override: g.follow.override };
    this.pos.copy(cam.position);
    cam.getWorldDirection(this.dir);
    this.pitch = Math.asin(THREE.MathUtils.clamp(this.dir.y, -1, 1));
    this.yaw = Math.atan2(-this.dir.x, -this.dir.z);
    this.fov = Math.round(cam.fov);
    this.depth = 0;
    this.keysDown.clear();
    if (g.player.avatar) g.player.avatar.root.visible = true;
    g.follow.override = (c, dt) => this.drive(c, dt);
    document.body.classList.add('bu-shooting');
    this.shot.hidden = true;
    $(this.el, '.bu-ph-help').textContent = this.shell.touch ? 'One finger to look, two to move.' : 'Drag to look. W A S D to move, Q down, E up.';
    this.setFilter(this.filter.id);
    this.labels();
    this.layout();
    g.events.emit('photoMode', { on: true });
  }

  onClose(): void {
    const g = this.game;
    g.follow.override = this.before.override;
    g.env.setTime(this.before.hours);
    g.camera.fov = this.before.fov;
    g.camera.updateProjectionMatrix();
    if (g.player.avatar) g.player.avatar.root.visible = this.before.avatar;
    g.canvas.style.filter = '';
    document.body.classList.remove('bu-shooting');
    g.events.emit('photoMode', { on: false });
  }

  tick(dt: number): void {
    // the game is paused, so the follow camera is not running: drive the camera from here
    this.drive(this.game.camera, dt);
  }

  /** Put the camera somewhere and point it (after opening; the photo spots use it). Angles as in this class. */
  aim(pos: THREE.Vector3, yaw: number, pitch: number, fov = this.fov): void {
    this.pos.copy(pos);
    this.yaw = yaw;
    this.pitch = THREE.MathUtils.clamp(pitch, -1.45, 1.45);
    this.fov = fov;
    this.depth = 0;
    this.labels();
  }

  private pan(right: number, up: number, fwd: number): void {
    this.side.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.dir.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    this.pos.addScaledVector(this.side, right).addScaledVector(this.dir, fwd);
    this.pos.y += up;
  }

  private drive(cam: THREE.PerspectiveCamera, dt: number): void {
    const k = this.keysDown;
    const v = (k.has('ShiftLeft') || k.has('ShiftRight') ? 14 : 5) * dt;
    const ax = (p: string, n: string) => (k.has(p) ? v : 0) - (k.has(n) ? v : 0);
    if (k.size) this.pan(ax('KeyD', 'KeyA'), ax('KeyE', 'KeyQ'), ax('KeyW', 'KeyS'));
    const c = this.game.player.renderPos;
    const off = this.side.copy(this.pos).sub(c);
    if (off.lengthSq() > LEASH * LEASH) this.pos.copy(c).add(off.setLength(LEASH));
    this.dir.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    cam.position.copy(this.pos).addScaledVector(this.dir, this.depth);
    const floor = this.game.campus.heightAt(cam.position.x, cam.position.z) + 0.25;
    if (cam.position.y < floor) cam.position.y = floor;
    this.side.copy(cam.position).add(this.dir);
    cam.lookAt(this.side);
    if (cam.fov !== this.fov) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }

  private setDepth(d: number): void {
    this.depth = THREE.MathUtils.clamp(d, -12, 12);
    this.labels();
  }

  private setFilter(id: string): void {
    this.filter = FILTERS.find((f) => f.id === id) ?? FILTERS[0];
    this.game.canvas.style.filter = this.filter.css;
    this.el.querySelectorAll<HTMLElement>('[data-f]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === this.filter.id)));
  }

  private where(): string {
    const p = this.game.places.current;
    return `${p ? p.name + ', ' : ''}${clock12(this.game.env.hours)}`;
  }

  private labels(): void {
    const set = (id: string, v: number, text: string) => {
      const i = $<HTMLInputElement>(this.el, `[data-r="${id}"]`);
      if (Number(i.value) !== v) i.value = String(v);
      i.style.setProperty('--p', `${((v - Number(i.min)) / (Number(i.max) - Number(i.min))) * 100}%`);
      setText(i.nextElementSibling as HTMLElement, text);
    };
    set('fov', this.fov, `${Math.round(this.fov)}°`);
    set('time', this.game.env.hours, clock12(this.game.env.hours));
    set('depth', this.depth, `${this.depth > 0 ? '+' : ''}${this.depth.toFixed(1)} m`);
    setText($(this.strip, 'span'), this.where());
  }

  /** The part of the screen that ends up in the picture, in CSS pixels. */
  private rect(): { w: number; h: number } {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!this.story) return { w, h };
    return w / h > 9 / 16 ? { w: (h * 9) / 16, h } : { w, h: (w * 16) / 9 };
  }

  private layout(): void {
    if (this.shell.top !== this) return;
    const r = this.rect();
    this.frame.style.width = `${r.w}px`;
    this.frame.style.height = `${r.h}px`;
    this.frame.classList.toggle('story', this.story);
    this.frame.style.setProperty('--fs', `${Math.max(10, r.w * (this.story || r.w < 600 ? 0.032 : 0.0125))}px`);
    this.strip.hidden = !this.caption;
  }

  private click(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    const d = t.dataset;
    if ('close' in d) this.shell.close();
    else if ('fold' in d) {
      const open = !$(this.el, '.bu-ph-panel').classList.toggle('folded');
      t.setAttribute('aria-expanded', String(open));
      t.innerHTML = icon(open ? 'minus' : 'plus');
    } else if (d.f) this.setFilter(d.f);
    else if (d.t === 'story' || d.t === 'caption') {
      const on = (this[d.t] = !this[d.t]);
      t.setAttribute('aria-checked', String(on));
      this.layout();
    } else if ('shoot' in d) void this.shoot();
    else if ('again' in d) this.download();
    else if ('share' in d) void this.share();
  }

  private render(): void {
    const g = this.game;
    if (g.renderOverride) g.renderOverride(0);
    else g.renderer.render(g.scene, g.camera);
  }

  async shoot(): Promise<Blob | null> {
    const g = this.game;
    const r = this.rect();
    const long = g.quality.tier === 'low' ? 1600 : 1920;
    const k = Math.max(long / Math.max(r.w, r.h), Math.min(2, window.devicePixelRatio || 1) * (g.quality.tier === 'low' ? 0 : 1));
    const W = Math.round(r.w * k);
    const H = Math.round(r.h * k);
    const cam = g.camera;
    // draw at the size of the picture, read it back in the same task, then restore the screen
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d')!;
    const fov = cam.fov;
    const view = new THREE.Matrix4();
    const at = new THREE.Vector3();
    try {
      g.renderer.setPixelRatio(1);
      g.renderer.setSize(W, H, false);
      cam.aspect = W / H;
      cam.fov = (Math.atan(Math.tan((fov * Math.PI) / 360) * (r.h / window.innerHeight)) * 360) / Math.PI;
      cam.updateProjectionMatrix();
      g.onResize?.(W, H);
      this.render();
      view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      cam.getWorldPosition(at);
      const native = typeof ctx.filter === 'string';
      if (native && this.filter.css) ctx.filter = this.filter.css;
      ctx.drawImage(g.renderer.domElement, 0, 0, W, H);
      if (native) ctx.filter = 'none';
      else if (this.filter.css) applyByHand(ctx, W, H, this.filter.css);
    } finally {
      cam.fov = fov;
      g.resize();
      this.render();
    }
    if (this.caption) this.drawStrip(ctx, W, H);
    const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/png'));
    if (!blob) {
      g.events.emit('toast', { text: 'Photo nahi ban payi. Ek baar phir try karo.', kind: 'warn' });
      return null;
    }
    this.lastBlob = blob;
    this.lastSize = { w: W, h: H };
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(blob);
    $<HTMLImageElement>(this.shot, 'img').src = this.url;
    this.shot.hidden = false;
    this.shot.classList.remove('pop');
    requestAnimationFrame(() => this.shot.classList.add('pop'));
    const file = this.file();
    $(this.shot, '[data-share]').hidden = !(file && navigator.canShare?.({ files: [file] }));
    this.shell.sfx('ui_click');
    this.download();
    // `view` = projection x view of the picture: whoever listens can tell what is in it
    g.events.emitAny('photoTaken', { canvas: out, view, pos: at });
    return blob;
  }

  private drawStrip(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const fs = Math.max(16, W * (this.story || W < H ? 0.032 : 0.0125));
    const h = fs * 2.3;
    ctx.fillStyle = '#f4e3c1';
    ctx.fillRect(0, H - h, W, h);
    ctx.fillStyle = '#c9603f';
    ctx.fillRect(0, H - h, W, fs * 0.2);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#2c1a12';
    ctx.font = `800 ${fs}px "Avenir Next","Segoe UI",system-ui,sans-serif`;
    const y = H - h / 2 + fs * 0.12;
    ctx.fillText(CREDIT, fs, y);
    const left = ctx.measureText(CREDIT).width + fs * 2;
    ctx.font = `600 ${fs}px "Avenir Next","Segoe UI",system-ui,sans-serif`;
    ctx.textAlign = 'right';
    let text = this.where();
    if (left + ctx.measureText(text).width + fs > W) text = clock12(this.game.env.hours);
    ctx.fillText(text, W - fs, y);
  }

  private fileName(): string {
    const p = this.game.places.current?.id ?? 'campus';
    return `back-to-bits-goa-${p}-${clock12(this.game.env.hours).replace(/[: ]/g, '').toLowerCase()}.png`;
  }
  private file(): File | null {
    return this.lastBlob ? new File([this.lastBlob], this.fileName(), { type: 'image/png' }) : null;
  }
  private download(): void {
    const a = document.createElement('a');
    a.href = this.url;
    a.download = this.fileName();
    a.click();
  }
  private async share(): Promise<void> {
    const file = this.file();
    if (!file) return;
    try {
      await navigator.share({ files: [file], text: 'Back to BITS Goa (unofficial)' });
    } catch {
      /* the share sheet was dismissed */
    }
  }
}
