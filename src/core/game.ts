// The game context every system receives, plus the main loop.
import * as THREE from 'three';
import { Events } from './events';
import { Input } from './input';
import type { QualitySettings } from './quality';
import type { Physics } from '../physics/physics';
import type { Campus } from '../world/campus';
import type { Environment } from '../world/sky';
import type { Player } from '../player/player';
import type { FollowCamera } from '../player/camera';
import type { Terrain } from '../world/terrain';
import type { Boundary } from '../world/boundary';
import type { Buildings } from '../world/buildings';
import type { Interact } from './interact';
import type { Places } from '../world/places';
import type { Heroes } from '../world/hero';
import { Save } from './save';
import { Bot } from './bot';

/** Route finding over campus roads and footpaths. Installed by the nav plugin; may be absent. */
export interface Nav {
  /** Shortest walkable route between two points as a polyline (world x, z), or null. */
  route(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] | null;
  /** Closest point on the path network. */
  nearest(x: number, z: number): { x: number; z: number } | null;
  /** A random point on the network inside the campus, for wandering NPCs. */
  randomPoint(rand?: () => number): { x: number; z: number };
}

export interface System {
  /** once per rendered frame, before physics-dependent visuals are placed */
  update?(dt: number): void;
  /** fixed 60 Hz step, before the physics world steps */
  fixedUpdate?(dt: number): void;
  /** once per rendered frame after the camera has moved */
  lateUpdate?(dt: number): void;
  /** called instead of update() while the game is paused (menus, photo mode) */
  pausedUpdate?(dt: number): void;
}

export class Game {
  readonly events = new Events();
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly input: Input;
  readonly systems: System[] = [];
  readonly timer = new THREE.Timer();

  physics!: Physics;
  campus!: Campus;
  env!: Environment;
  player!: Player;
  follow!: FollowCamera;
  terrain!: Terrain;
  boundary!: Boundary;
  buildings!: Buildings;
  interact!: Interact;
  places!: Places;
  heroes!: Heroes;
  /** set by the nav plugin; use `game.nav?.route(...)` */
  nav: Nav | null = null;
  readonly save = new Save('bgr');
  /** scripted player movement for tests, cutscenes and trailers */
  readonly bot = new Bot(this);
  /** DOM root for all overlay UI (pointer-events: none; children opt in) */
  readonly ui: HTMLElement = document.getElementById('ui')!;
  /** loose registry so plugins can offer services to each other without importing each other */
  readonly services = new Map<string, unknown>();
  readonly url = new URLSearchParams(location.search);
  /** true when the URL pins the spawn point (?at=x,z): plugins must then leave the spawn alone */
  spawnOverride = false;
  /** name -> 'ok' or the error message, filled by the plugin loader */
  readonly pluginStatus: Record<string, string> = {};

  /** seconds since start (not counting pauses) */
  elapsed = 0;
  frame = 0;
  /** interpolation factor between the last two physics states */
  alpha = 0;
  paused = false;
  /** measured frames per second (smoothed) */
  fps = 60;
  /** optional hook that replaces the default renderer.render call (post-processing) */
  renderOverride: ((dt: number) => void) | null = null;
  /**
   * Dynamic resolution: 1 draws at the quality tier's pixel ratio. While the frame rate stays poor the
   * picture is drawn a little smaller and stretched (the cheapest way to win frames back on a phone),
   * and it returns to full size when there is room again. `?res=fixed` turns it off; so do test browsers.
   */
  resScale = 1;

  private acc = 0;
  private running = false;
  private res = {
    on: true,
    time: 0,
    frames: 0,
    low: 0,
    high: 0,
    hold: 0,
    /** never go below this */
    floor: 0,
    /** seconds to wait after a descent that bought nothing (the display is capped, or the CPU is the limit); doubles each time */
    retry: 20,
    /** seconds of good frame rate needed before stepping back up; doubles when a step up had to be undone */
    upWait: 6,
    sinceUp: 99,
    /** set while stepping down: where it started, to judge at the end whether it helped */
    descent: null as { fps: number; from: number } | null,
    /** seconds of really poor frame rate; at twelve the player is offered the next graphics tier down, once */
    slow: 0,
    told: false,
  };

  constructor(
    readonly renderer: THREE.WebGLRenderer,
    readonly canvas: HTMLCanvasElement,
    public quality: QualitySettings,
  ) {
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.12, 14000);
    this.input = new Input(canvas);
    this.res.on = this.url.get('res') !== 'fixed' && !(navigator.webdriver && this.url.get('res') !== 'auto');
    // not smaller than two thirds of a CSS pixel; on a phone (three device pixels to a CSS pixel, held close) not
    // below one, where the picture is already soft
    this.res.floor = Math.min(1, (quality.phone ? 1 : 0.66) / Math.max(0.1, quality.pixelRatio));
    window.addEventListener('resize', () => this.resize());
    // A phone being turned, or its browser bars sliding in and out, does not always send `resize` (or sends it
    // before the new size is known): ask again on the next frame and once more after the turn has settled.
    const check = (): void => {
      if (window.innerWidth !== this.seenW || window.innerHeight !== this.seenH) this.resize();
    };
    const later = (): void => {
      requestAnimationFrame(check);
      setTimeout(check, 350);
    };
    window.addEventListener('orientationchange', later);
    window.visualViewport?.addEventListener('resize', later);
    this.resize();
  }

  /** the window size the picture was last laid out for */
  private seenW = 0;
  private seenH = 0;

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.seenW = w;
    this.seenH = h;
    this.renderer.setPixelRatio(this.quality.pixelRatio * this.resScale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.onResize?.(w, h);
  }
  onResize: ((w: number, h: number) => void) | null = null;

  add<T extends System>(s: T): T {
    this.systems.push(s);
    return s;
  }

  service<T>(name: string): T | undefined {
    return this.services.get(name) as T | undefined;
  }

  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    this.events.emit('pause', { paused: p });
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer.connect(document);
    this.renderer.setAnimationLoop(() => {
      if (!this.manual) this.tick();
    });
  }

  /**
   * Set to stop the frame loop; `advance(dt)` then draws exactly one frame that is `dt` seconds after the
   * last. For recording a trailer frame by frame, and for tests that must not depend on the machine's speed.
   */
  manual = false;
  private manualDt: number | null = null;

  advance(dt: number): void {
    this.manualDt = dt;
    try {
      this.tick();
    } finally {
      this.manualDt = null;
    }
  }

  /** Advance the simulation by exactly `n` fixed steps (tests use this for determinism). */
  stepFixed(n: number): void {
    const dt = this.physics.dt;
    for (let i = 0; i < n; i++) {
      for (const s of this.systems) s.fixedUpdate?.(dt);
      this.physics.step();
    }
  }

  /**
   * One-second windows of frame rate decide whether the picture is drawn smaller or larger. A display shows
   * whole frames only (60, 30, 20 a second), so one small step rarely shows a gain: a descent keeps stepping
   * until the frame rate is good or the floor is reached, and is judged as a whole.
   */
  private governResolution(raw: number): void {
    const r = this.res;
    if (!r.on || this.paused || raw <= 0 || raw > 0.25 || document.hidden) {
      r.time = 0;
      r.frames = 0;
      return;
    }
    r.time += raw;
    r.frames++;
    if (r.time < 1) return;
    const fps = r.frames / r.time;
    r.time = 0;
    r.frames = 0;
    r.sinceUp++;
    // a capped display shows 30: that is steady and fine. Below that the game is hard to play.
    r.slow = fps < 27 ? r.slow + 1 : Math.max(0, r.slow - 2);
    if (r.slow >= 12 && !r.told && this.elapsed > 20) {
      r.told = true;
      this.events.emitAny('slowDevice', { fps });
    }
    if (r.hold > 0) {
      r.hold--;
      return;
    }
    const smaller = (): number => Math.max(r.floor, this.resScale * (fps < 36 ? 0.76 : 0.86));
    const d = r.descent;
    if (d) {
      if (fps >= 50) {
        r.descent = null;
        r.retry = 20;
        r.low = 0;
        r.high = 0;
      } else if (this.resScale > r.floor + 0.01) {
        this.setResScale(smaller());
        r.hold = 1;
      } else {
        // at the floor and still slow
        r.descent = null;
        r.low = 0;
        if (fps < d.fps * 1.15) {
          // drawing smaller bought nothing: back to where it was, and leave it alone for a while
          this.setResScale(d.from);
          r.hold = r.retry;
          r.retry = Math.min(600, r.retry * 2);
        } else r.retry = 20;
      }
      return;
    }
    r.low = fps < 50 ? r.low + 1 : 0;
    r.high = fps > 57.5 ? r.high + 1 : 0;
    if (r.low >= 2 && this.resScale > r.floor + 0.01) {
      if (r.sinceUp < 12) r.upWait = Math.min(120, r.upWait * 2);
      r.descent = { fps, from: this.resScale };
      this.setResScale(smaller());
      r.low = 0;
      r.hold = 1; // the first second after a change includes the buffer reallocation
    } else if (r.high >= r.upWait && this.resScale < 1) {
      this.setResScale(Math.min(1, this.resScale / 0.93));
      r.high = 0;
      r.sinceUp = 0;
      r.hold = 1;
    }
  }

  private setResScale(v: number): void {
    if (Math.abs(v - this.resScale) < 1e-4) return;
    this.resScale = v;
    this.resize();
  }

  private tick(): void {
    this.timer.update();
    const raw = this.manualDt ?? this.timer.getDelta();
    const dt = Math.min(raw, 0.1);
    if (raw > 0) this.fps += (1 / raw - this.fps) * 0.05;
    this.governResolution(raw);
    this.input.poll();
    if (!this.paused) {
      this.elapsed += dt;
      const fdt = this.physics.dt;
      this.acc += dt;
      let steps = 0;
      while (this.acc >= fdt && steps < 6) {
        for (const s of this.systems) s.fixedUpdate?.(fdt);
        this.physics.step();
        this.acc -= fdt;
        steps++;
      }
      if (this.acc > fdt) this.acc = 0; // we fell behind; drop the backlog instead of spiralling
      this.alpha = this.acc / fdt;
      for (const s of this.systems) s.update?.(dt);
      for (const s of this.systems) s.lateUpdate?.(dt);
    } else {
      // menus and photo mode still need a few systems; they opt in through update(0)
      for (const s of this.systems) s.pausedUpdate?.(dt);
    }
    if (this.renderOverride) this.renderOverride(dt);
    else this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
    this.frame++;
  }
}
