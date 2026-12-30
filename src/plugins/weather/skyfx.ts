// Things that happen in the sky: lightning (flash, forked bolt, delayed thunder) and the rainbow after rain.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { GLSL_OUT, effectMesh } from './look';

const MAX_SEG = 190;
const SOUND = 343;

const BOLT_VERT = /* glsl */ `
attribute vec2 aAcross; // -1..1 across the ribbon, 0..1 how far down the bolt
varying vec2 vA;
void main() {
  vA = aAcross;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w * 0.999999; // behind every hill and roof
}`;
const BOLT_FRAG = /* glsl */ `
uniform float uPower, uGrow;
varying vec2 vA;
void main() {
  float x = abs(vA.x);
  float core = smoothstep(0.17, 0.05, x);
  float halo = pow(1.0 - x, 3.0) * 0.4;
  float a = (core + halo) * uPower * step(vA.y, uGrow) * smoothstep(0.0, 0.12, vA.y);
  gl_FragColor = vec4(mix(vec3(0.5, 0.58, 1.0), vec3(1.0, 0.98, 1.0), core) * a * 1.7, 1.0);
  ${GLSL_OUT}
}`;

const BOW_VERT = /* glsl */ `
varying vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w * 0.999998;
}`;
const BOW_FRAG = /* glsl */ `
uniform float uBow, uLift;
uniform vec3 uTint;
varying vec3 vP;
vec3 spectrum(float t) { // 0 red .. 1 violet, soft at both rims
  vec3 c = exp(-pow((vec3(t) - vec3(0.2, 0.47, 0.76)) / vec3(0.24, 0.22, 0.2), vec3(2.0)));
  c.r += 0.35 * exp(-pow((t - 0.95) / 0.12, 2.0));
  return c * step(-0.3, t) * step(t, 1.3);
}
void main() {
  vec3 d = normalize(vP);
  float ang = degrees(acos(clamp(d.z, -1.0, 1.0)));
  vec3 c = spectrum((42.5 - ang) / 2.3);
  c += spectrum((ang - 50.4) / 3.2) * 0.3;                         // the second bow, colours reversed
  c += vec3(0.16) * smoothstep(42.0, 39.5, ang) * smoothstep(24.0, 39.0, ang); // brighter sky inside
  float up = d.y * cos(uLift) + d.z * sin(uLift);                  // height above the horizon
  c *= smoothstep(0.0, 0.09, up) * uBow;
  c *= c; // the blend happens after the display curve: square it back to a gentle ramp
  gl_FragColor = vec4(c * uTint, 1.0);
  ${GLSL_OUT}
}`;

export class SkyFx {
  readonly bolt: THREE.Mesh;
  readonly bow: THREE.Mesh;
  /** brightness of the current rainbow, 0..1 */
  rainbow = 0;
  /** strength of the ground mist, set by the plugin */
  haze = 0;
  private bu = { uPower: { value: 0 }, uGrow: { value: 0 } };
  private wu = { uBow: { value: 0 }, uLift: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) } };
  private pos: THREE.BufferAttribute;
  private across: THREE.BufferAttribute;
  private seg = 0;
  private age = 99;
  private power = 1;
  private drawn = false;
  private lastFlash = 0;
  private claps = new Float32Array(8 * 2).fill(-1); // time left, distance
  private wetFor = 0;
  private bowLeft = 0;
  private bowSaid = false;
  private fwd = new THREE.Vector3();
  private skyFlash: THREE.IUniform | null;
  private sky: Record<string, THREE.IUniform>;
  private soft = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private flashCol = new THREE.Color(0.62, 0.68, 0.86);
  /** called when a rainbow starts to show */
  onRainbow: (() => void) | null = null;

  constructor(private game: Game) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(MAX_SEG * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.across = new THREE.BufferAttribute(new Float32Array(MAX_SEG * 4 * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('aAcross', this.across);
    const idx = new Uint16Array(MAX_SEG * 6);
    for (let i = 0; i < MAX_SEG; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.ShaderMaterial({ uniforms: this.bu, vertexShader: BOLT_VERT, fragmentShader: BOLT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true });
    this.bolt = effectMesh(g, m, 'weather_bolt', -20);
    this.bolt.visible = false;
    game.scene.add(this.bolt);

    // a band of the sky around the point opposite the sun, from 22 to 56 degrees
    const ring: number[] = [];
    const ri: number[] = [];
    const N = 72;
    const R = [22, 33, 44, 56].map((a) => (a * Math.PI) / 180);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      for (const r of R) ring.push(Math.cos(a) * Math.sin(r) * 50, Math.sin(a) * Math.sin(r) * 50, Math.cos(r) * 50);
      if (i < N) for (let k = 0; k < 3; k++) ri.push(i * 4 + k, i * 4 + k + 1, i * 4 + k + 5, i * 4 + k, i * 4 + k + 5, i * 4 + k + 4);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
    bg.setIndex(ri);
    const bm = new THREE.ShaderMaterial({ uniforms: this.wu, vertexShader: BOW_VERT, fragmentShader: BOW_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true });
    this.bow = effectMesh(bg, bm, 'weather_rainbow', -30);
    this.bow.visible = false;
    game.scene.add(this.bow);

    const sky = game.env.skyMesh.material as THREE.ShaderMaterial;
    this.sky = sky.uniforms ?? {};
    this.skyFlash = this.sky.uFlash ?? null;
  }

  // ------------------------------------------------------------------ lightning

  /** One stroke. Bearing and distance are optional; with none given it lands somewhere the player may see it. */
  strike(distance = 450 + Math.random() * Math.random() * 5200, bearing?: number, forked = Math.random() < 0.55): void {
    this.age = 0;
    this.power = Math.min(1, 0.45 + 700 / (distance + 500)) * (this.soft ? 0.35 : 1);
    this.drawn = forked;
    if (forked) {
      this.game.camera.getWorldDirection(this.fwd);
      const view = Math.atan2(this.fwd.x, this.fwd.z);
      const b = bearing ?? (Math.random() < 0.7 ? view + (Math.random() - 0.5) * 1.1 : Math.random() * Math.PI * 2);
      this.fork(distance, b);
    }
    for (let i = 0; i < this.claps.length; i += 2) {
      if (this.claps[i] >= 0) continue;
      this.claps[i] = distance / SOUND;
      this.claps[i + 1] = distance;
      break;
    }
  }

  private fork(distance: number, bearing: number): void {
    const cam = this.game.camera.position;
    const far = Math.max(1500, distance * 1.15); // near strokes are drawn further out so they stay on the horizon
    const x = cam.x + Math.sin(bearing) * far;
    const z = cam.z + Math.cos(bearing) * far;
    const top = far * (0.34 + Math.random() * 0.12);
    this.bolt.position.set(x, cam.y - far * 0.03, z);
    this.bolt.rotation.set(0, bearing + Math.PI, 0);
    this.bolt.updateMatrix();
    this.seg = 0;
    const w = far * 0.0042;
    this.limb((Math.random() - 0.5) * top * 0.5, top, (Math.random() - 0.5) * top * 0.25, 0, 44, w, 0, 4);
    this.bolt.geometry.setDrawRange(0, this.seg * 6);
    this.pos.needsUpdate = true;
    this.across.needsUpdate = true;
  }

  private limb(x0: number, y0: number, x1: number, y1: number, steps: number, width: number, t0: number, kids: number): void {
    let x = x0;
    let y = y0;
    const len = Math.hypot(x1 - x0, y1 - y0);
    let lean = 0;
    for (let i = 1; i <= steps && this.seg < MAX_SEG; i++) {
      const f = i / steps;
      lean = lean * 0.72 + (Math.random() - 0.5) * (len / steps) * 1.9;
      const nx = i === steps ? x1 + lean : x0 + (x1 - x0) * f + lean + (x - x0 - (x1 - x0) * ((i - 1) / steps)) * 0.55;
      const ny = y0 + (y1 - y0) * f + (Math.random() - 0.5) * (len / steps) * 0.35;
      this.ribbon(x, y, nx, ny, width * (1 - f * 0.45), t0 + (1 - t0) * ((i - 1) / steps), t0 + (1 - t0) * f);
      if (kids > 0 && i > 5 && i < steps - 6 && Math.random() < 0.2) {
        kids--;
        const l = len * (0.16 + Math.random() * 0.24);
        const s = Math.random() < 0.5 ? -1 : 1;
        this.limb(nx, ny, nx + s * l * (0.45 + Math.random() * 0.5), ny - l * (0.5 + Math.random() * 0.4), 14, width * 0.5, t0 + (1 - t0) * f, 1);
      }
      x = nx;
      y = ny;
    }
  }

  private ribbon(ax: number, ay: number, bx: number, by: number, w: number, ta: number, tb: number): void {
    if (this.seg >= MAX_SEG) return;
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const nx = (-(by - ay) / l) * w;
    const ny = ((bx - ax) / l) * w;
    const ex = ((bx - ax) / l) * w * 0.12;
    const ey = ((by - ay) / l) * w * 0.12;
    const i = this.seg * 4;
    this.pos.setXYZ(i, ax - nx - ex, ay - ny - ey, 0);
    this.pos.setXYZ(i + 1, ax + nx - ex, ay + ny - ey, 0);
    this.pos.setXYZ(i + 2, bx + nx + ex, by + ny + ey, 0);
    this.pos.setXYZ(i + 3, bx - nx + ex, by - ny + ey, 0);
    this.across.setXY(i, -1, ta);
    this.across.setXY(i + 1, 1, ta);
    this.across.setXY(i + 2, 1, tb);
    this.across.setXY(i + 3, -1, tb);
    this.seg++;
  }

  // ------------------------------------------------------------------ rainbow

  /** Start a rainbow now (also used by the tests). It fades by itself. */
  startRainbow(seconds = 210): void {
    this.bowLeft = seconds;
    this.bowSaid = false;
  }

  /**
   * Heavy rain takes more daylight than plain overcast, and a night storm is properly dark. Runs after the
   * environment has written this frame's light, so nothing accumulates.
   */
  private gloom(haze: number): void {
    const e = this.game.env;
    e.fog.density *= 1 + haze * 1.6; // the valley air is milky while the ground mist stands
    const wet = THREE.MathUtils.smoothstep(e.rain, 0.2, 1);
    if (wet <= 0) return;
    const k = 1 - wet * (0.42 + 0.26 * e.night);
    e.sun.intensity *= 1 - wet * 0.35;
    e.hemi.intensity *= 1 - wet * 0.2;
    e.fog.color.multiplyScalar(k);
    e.fog.density *= 1 + wet * 1.5; // a downpour hides the far side of the lawns
    if (this.sky.uSunVis) this.sky.uSunVis.value *= 1 - wet;
    for (const n of GRADED) (this.sky[n]?.value as THREE.Color | undefined)?.multiplyScalar(k);
  }

  update(dt: number): void {
    const e = this.game.env;
    this.gloom(this.haze);

    // ---- the core decides when it flashes; each new flash becomes a stroke
    if (e.flash > this.lastFlash + 0.3) this.strike();
    this.lastFlash = e.flash;
    if (this.age < 1.2) {
      this.age += dt;
      const a = this.age;
      // two pulses, never more: gentle on the eyes and close to the real thing
      let f = Math.exp(-a * 11);
      if (!this.soft && a > 0.16) f = Math.max(f, 0.85 * Math.exp(-(a - 0.16) * 6));
      f *= this.power;
      const out = 1 - e.indoor * 0.75;
      e.sun.intensity += f * (0.9 + 1.7 * e.night) * out;
      e.hemi.intensity += f * (0.5 + 2.2 * e.night) * out;
      e.fog.color.lerp(this.flashCol, f * 0.55);
      if (this.skyFlash) this.skyFlash.value = Math.max(this.skyFlash.value, f * 0.42);
      this.bolt.visible = this.drawn && f > 0.02 && a < 0.75;
      this.bu.uPower.value = Math.min(1, f * 1.5);
      this.bu.uGrow.value = a / 0.05;
    } else if (this.bolt.visible) this.bolt.visible = false;

    // ---- thunder arrives later
    const c = this.claps;
    for (let i = 0; i < c.length; i += 2) {
      if (c[i] < 0) continue;
      c[i] -= dt;
      if (c[i] >= 0) continue;
      const d = c[i + 1];
      this.game.events.emitAny('sfx', { name: 'thunder', volume: THREE.MathUtils.clamp(1.1 - d / 9000, 0.4, 1), pitch: THREE.MathUtils.clamp(1.15 - d / 9000, 0.6, 1.15), distance: d });
    }

    // ---- a real shower that ends while the sun is up leaves a rainbow
    if (e.rain > 0.35) this.wetFor += dt;
    else if (e.rain < 0.12) {
      if (this.wetFor > 12 && e.night < 0.1 && e.weather !== 'overcast') this.startRainbow();
      this.wetFor = 0;
    }
    if (this.bowLeft > 0) this.bowLeft -= dt;
    this.look(dt);
  }

  /** Placement and brightness; also runs while the game is paused, so photo mode's clock moves the bow. */
  look(dt: number): void {
    const e = this.game.env;
    if (this.game.paused) this.gloom(this.haze);
    const S = THREE.MathUtils.smoothstep;
    const el = Math.asin(THREE.MathUtils.clamp(e.sunDir.y, -1, 1));
    const sun = S(el, 0.02, 0.12) * (1 - S(el, 0.78, 0.92)) * (1 - S(e.cloud, 0.55, 0.95));
    const want = this.bowLeft > 0 ? Math.min(1, this.bowLeft / 40) * sun * (1 - S(e.rain, 0.25, 0.6)) : 0;
    this.rainbow = dt > 0 ? this.rainbow + (want - this.rainbow) * (1 - Math.exp(-dt * 0.35)) : this.bowLeft > 0 ? want : 0;
    const on = this.rainbow > 0.01;
    this.bow.visible = on;
    if (!on) return;
    if (!this.bowSaid && this.rainbow > 0.35) {
      this.bowSaid = true;
      this.onRainbow?.();
    }
    // opposite the sun; a high sun would push the arc under the horizon, so it is held just above it
    const lift = -Math.min(el, 0.5);
    this.bow.rotation.set(-lift, Math.atan2(-e.sunDir.x, -e.sunDir.z), 0, 'YXZ');
    this.bow.updateMatrix();
    this.wu.uLift.value = lift;
    this.wu.uBow.value = this.rainbow * 0.21;
    this.wu.uTint.value.copy(e.sunColor).lerp(WHITE, 0.55);
  }
}
const GRADED = ['uZenith', 'uHorizon', 'uCloudLit', 'uCloudDark', 'uFogColor'];
const WHITE = new THREE.Color(1, 1, 1);
