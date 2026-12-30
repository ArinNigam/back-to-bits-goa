// Butterflies and dragonflies over the gardens by day, moths around lit lamps at night, fireflies along the
// woods, and leaves coming down under the trees. Fixed pools: an instance is moved to a new spot only when
// the player has walked away from the old one; all motion is in the shaders.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { GLSL_LAMPS, GLSL_LOOK, GLSL_OUT, WIND_DIR, effectMesh, litUniforms, look, quadGeometry } from '../weather/look';
import type { Field } from './field';
import type { Sites } from './sites';

const REACH = 34; // butterflies and moths are invisible beyond this
const GLOW_REACH = 75;
const LEAF_REACH = 46;

const INSECT_VERT = /* glsl */ `
${GLSL_LOOK}
${GLSL_LAMPS}
attribute vec3 aDrag;   // the same vertex in the shape of a dragonfly
attribute vec2 aWing;   // side (0 = body), how far out
attribute vec4 aHome;   // position, birth time
attribute vec4 aKind;   // 0 butterfly 1 dragonfly 2 moth; seed; size; colour
uniform vec3 uLive;     // how many of each kind are about, 0..1
varying vec3 vCol;
varying vec2 vW;
varying float vA, vPat;
vec3 path(float k, float s, float t, vec3 home) {
  if (k < 0.5) {
    return home + vec3(sin(t * 0.37 + s) * 2.0 + sin(t * 0.93 + s * 3.0) * 0.8, sin(t * 1.1 + s * 5.0) * 0.32 + abs(sin(t * 3.7 + s)) * 0.12, cos(t * 0.31 + s * 2.0) * 2.0 + sin(t * 0.81) * 0.7);
  }
  if (k < 1.5) {
    // hold still, then dart
    float b = t * 0.55, i = floor(b), f = smoothstep(0.0, 0.24, fract(b));
    vec3 a = h31(i + s * 57.0) - 0.5, c = h31(i + 1.0 + s * 57.0) - 0.5;
    return home + mix(a, c, f) * vec3(7.0, 1.3, 7.0) + vec3(0.0, sin(t * 7.0) * 0.02, 0.0);
  }
  float a = t * (2.6 + 1.4 * fract(s * 7.0));
  float r = 0.16 + 0.34 * fract(s * 3.3) + 0.12 * sin(t * 2.7 + s);
  return home + vec3(cos(a) * r, 0.22 * sin(t * 3.1 + s * 4.0) - 0.08, sin(a * 0.93) * r);
}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float k = aKind.x, s = aKind.y * 40.0;
  float live = k < 0.5 ? uLive.x : k < 1.5 ? uLive.y : uLive.z;
  if (fract(aKind.y * 13.0) >= live || aHome.w < 0.0) return;
  float t = uTime + s;
  vec3 c = path(k, s, t, aHome.xyz);
  vec3 n = path(k, s, t + 0.06, aHome.xyz) - c;
  float d = distance(c, cameraPosition);
  float fade = clamp((uTime - aHome.w) * 0.7, 0.0, 1.0) * (1.0 - smoothstep(${(REACH - 9).toFixed(1)}, ${REACH.toFixed(1)}, d));
  if (fade < 0.01) return;
  float yaw = atan(n.x, n.z);
  bool drag = k > 0.5 && k < 1.5;
  vec3 p = drag ? aDrag : position;
  float beat = drag ? sin(t * 70.0) * 0.24 : k < 0.5 ? 0.35 + 0.95 * sin(t * 17.0 + sin(t * 0.7) * 5.0) * smoothstep(-0.7, 0.1, sin(t * 0.9 + s)) : 0.9 * sin(t * 41.0);
  if (aWing.x != 0.0) p.xy = vec2(p.x * cos(beat), abs(p.x) * sin(beat) + p.y);
  p *= aKind.z * fade;
  float cy = cos(yaw), sy = sin(yaw);
  p = vec3(cy * p.x + sy * p.z, p.y, -sy * p.x + cy * p.z);
  vec4 mv = viewMatrix * vec4(c + p, 1.0);
  gl_Position = projectionMatrix * mv;
  float hue = aKind.w;
  vec3 col = k > 1.5 ? vec3(0.55, 0.47, 0.34)
    : drag ? (hue < 0.5 ? vec3(0.5, 0.05, 0.02) : hue < 0.8 ? vec3(0.42, 0.3, 0.03) : vec3(0.05, 0.2, 0.32))
    : hue < 0.3 ? vec3(0.85, 0.68, 0.06) : hue < 0.5 ? vec3(0.86, 0.85, 0.78) : hue < 0.7 ? vec3(0.02, 0.022, 0.03) : hue < 0.86 ? vec3(0.8, 0.26, 0.03) : vec3(0.1, 0.32, 0.6);
  vPat = k > 0.5 ? 0.0 : hue < 0.5 ? 0.15 : hue < 0.7 ? 2.0 : 1.0;
  vA = drag && aWing.x != 0.0 ? 0.32 : 1.0;
  if (drag && aWing.x != 0.0) col = vec3(0.55, 0.6, 0.6);
  if (!drag && aWing.x == 0.0) col = vec3(0.03, 0.025, 0.02);
  vW = aWing;
  vec3 light = uSkyCol * 1.6 + uGroundCol * 0.7 + uSunCol * 0.75 + lampLight(mv.xyz) * 0.55;
  vCol = mix(col * light, uFogCol, fogAt(d));
}`;
const INSECT_FRAG = /* glsl */ `
varying vec3 vCol;
varying vec2 vW;
varying float vA, vPat;
void main() {
  vec3 c = vCol;
  // dark wing borders, or pale windows on the black ones
  float rim = smoothstep(0.62, 0.86, vW.y);
  if (vPat > 1.5) c += vec3(0.32, 0.36, 0.34) * (vCol.g * 14.0) * smoothstep(0.3, 0.42, vW.y) * smoothstep(0.75, 0.6, vW.y);
  else c *= 1.0 - 0.88 * rim * vPat;
  gl_FragColor = vec4(c, vA);
  ${GLSL_OUT}
}`;

function insectGeometry(): THREE.InstancedBufferGeometry {
  const a: number[] = [];
  const b: number[] = [];
  const w: number[] = [];
  const idx: number[] = [];
  const quad = (fly: number[][], drag: number[][], side: number, out: number[]) => {
    const n = a.length / 3;
    for (let i = 0; i < 4; i++) {
      a.push(...fly[i]);
      b.push(...drag[i]);
      w.push(side, out[i]);
    }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (const s of [-1, 1]) {
    // forewing, hindwing: root front, tip front, tip back, root back
    quad([[0, 0, 0.12], [s * 0.5, 0, 0.42], [s * 0.46, 0, 0.04], [0, 0, 0]], [[0, 0.02, 0.2], [s * 0.62, 0.02, 0.27], [s * 0.6, 0.02, 0.15], [0, 0.02, 0.13]], s, [0, 1, 1, 0]);
    quad([[0, 0, 0.03], [s * 0.42, 0, 0.02], [s * 0.3, 0, -0.34], [0, 0, -0.14]], [[0, 0.01, 0.09], [s * 0.57, 0.01, 0.1], [s * 0.54, 0.01, -0.05], [0, 0.01, 0.0]], s, [0, 1, 0.95, 0]);
  }
  quad([[-0.02, 0, 0.2], [0.02, 0, 0.2], [0.015, 0, -0.18], [-0.015, 0, -0.18]], [[-0.045, 0, 0.3], [0.045, 0, 0.3], [0.014, 0, -0.62], [-0.014, 0, -0.62]], 0, [0, 0, 0, 0]);
  quad([[0, -0.02, 0.2], [0, 0.02, 0.2], [0, 0.015, -0.18], [0, -0.015, -0.18]], [[0, -0.045, 0.3], [0, 0.045, 0.3], [0, 0.014, -0.62], [0, -0.014, -0.62]], 0, [0, 0, 0, 0]);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
  g.setAttribute('aDrag', new THREE.Float32BufferAttribute(b, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(w, 2));
  g.setIndex(idx);
  return g;
}

const GLOW_VERT = /* glsl */ `
${GLSL_LOOK}
attribute vec4 aHome;  // position, birth
uniform float uGlow, uPx;
varying float vB;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  float s = position.x * 60.0;
  if (position.y >= uGlow || aHome.w < 0.0) return;
  float t = uTime * 0.6 + s;
  vec3 p = aHome.xyz + vec3(sin(t * 0.7 + s) * 1.3, sin(t * 0.9 + s * 2.0) * 0.45, cos(t * 0.6 + s * 3.0) * 1.3);
  float d = distance(p, cameraPosition);
  // neighbours flash nearly together, in slow waves through the trees
  float wave = uTime * 0.42 + dot(aHome.xz, vec2(0.011, 0.017)) + position.z * 0.17;
  float f = fract(wave);
  float on = smoothstep(0.0, 0.05, f) * smoothstep(0.42, 0.08, f) * step(0.25, h11(floor(wave) + s));
  vB = (on + 0.02) * clamp((uTime - aHome.w) * 0.5, 0.0, 1.0) * (1.0 - smoothstep(${(GLOW_REACH - 20).toFixed(1)}, ${GLOW_REACH.toFixed(1)}, d)) * (1.0 - 0.6 * fogAt(d * 3.0));
  if (vB < 0.01) return;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_PointSize = clamp(0.34 / (max(d, 0.6) * uPx), 4.0, 90.0);
}`;
const GLOW_FRAG = /* glsl */ `
varying float vB;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(0.24, 0.04, r) + 0.22 * pow(max(0.0, 1.0 - r), 2.4);
  gl_FragColor = vec4(mix(vec3(0.38, 0.95, 0.09), vec3(0.95, 1.0, 0.5), smoothstep(0.3, 0.0, r)) * a * vB, 1.0);
  ${GLSL_OUT}
}`;

const LEAF_VERT = /* glsl */ `
${GLSL_LOOK}
attribute vec4 aHome;  // ground position, birth
attribute vec3 aSeed;
uniform float uFall;
uniform vec2 uWindV;
varying vec3 vCol;
varying vec2 vUv;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (aSeed.x >= uFall || aHome.w < 0.0) return;
  float life = 7.0 + 5.0 * aSeed.y;
  float t = uTime / life + aSeed.z * 9.0;
  float age = fract(t);
  vec3 r = h31(floor(t) * 1.9 + aSeed.z * 311.0);
  float fall = min(1.0, age / 0.72);
  float top = 2.8 + 3.2 * r.z;
  float air = 1.0 - smoothstep(0.96, 1.0, fall);
  float sway = uTime * 2.1 + aSeed.y * 30.0;
  vec3 p = aHome.xyz;
  p.xz += (r.xy - 0.5) * 5.5 + uWindV * (fall - 0.5) * (2.2 + top * 0.4) + vec2(sin(sway), cos(sway * 0.8)) * 0.32 * air;
  p.y += top * (1.0 - fall) + 0.03 + 0.1 * sin(sway * 2.0) * air * (1.0 - fall);
  float d = distance(p, cameraPosition);
  float size = (0.045 + 0.035 * aSeed.y) * smoothstep(0.0, 0.05, age) * smoothstep(1.0, 0.93, age) * (1.0 - smoothstep(${(LEAF_REACH - 14).toFixed(1)}, ${LEAF_REACH.toFixed(1)}, d));
  if (size < 0.002) return;
  float a = sway * 1.3 * air + aSeed.z * 6.28, b = sin(sway) * 1.1 * air;
  vec3 u = vec3(cos(a), 0.0, sin(a)), v = vec3(-sin(a) * cos(b), sin(b), cos(a) * cos(b));
  gl_Position = projectionMatrix * viewMatrix * vec4(p + (u * position.x * 0.55 + v * position.y) * size, 1.0);
  vUv = position.xy;
  vec3 col = aSeed.y < 0.4 ? vec3(0.42, 0.26, 0.05) : aSeed.y < 0.7 ? vec3(0.25, 0.12, 0.045) : vec3(0.2, 0.25, 0.05);
  vec3 n = cross(u, v);
  vCol = mix(col * (uSkyCol * 1.5 + uGroundCol * 0.8 + uSunCol * (0.35 + 0.65 * abs(dot(n, uSunDir)))), uFogCol, fogAt(d));
}`;
const LEAF_FRAG = /* glsl */ `
varying vec3 vCol;
varying vec2 vUv;
void main() {
  // a pointed oval with a darker rib
  float w = (1.0 - vUv.y * vUv.y) * (0.95 - 0.25 * vUv.y);
  if (abs(vUv.x) > w) discard;
  gl_FragColor = vec4(vCol * (0.72 + 0.28 * smoothstep(0.02, 0.12, abs(vUv.x))), 1.0);
  ${GLSL_OUT}
}`;

interface Pool {
  home: THREE.InstancedBufferAttribute | THREE.BufferAttribute;
  n: number;
  at: number;
}

export class Flyers {
  readonly insects: THREE.Mesh;
  readonly glow: THREE.Points;
  readonly leaves: THREE.Mesh;
  private kind: THREE.InstancedBufferAttribute;
  private pi: Pool;
  private pg: Pool;
  private pl: Pool;
  private live = new THREE.Vector3();
  private wind = new THREE.Vector2();
  private ug: Record<string, THREE.IUniform>;
  private ul: Record<string, THREE.IUniform>;
  private lamps: THREE.PointLight[] | null = null;
  private moths = false;

  constructor(
    private game: Game,
    private sites: Sites,
  ) {
    const k = game.quality.tier === 'medium' ? 0.55 : game.quality.tier === 'ultra' ? 1.3 : 1;
    const scene = game.scene;
    const blank = (n: number) => {
      const a = new Float32Array(n * 4).fill(-1);
      return a;
    };
    // ---- insects
    {
      const n = Math.round(54 * k);
      const g = insectGeometry();
      const home = new THREE.InstancedBufferAttribute(blank(n), 4).setUsage(THREE.DynamicDrawUsage);
      this.kind = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aHome', home);
      g.setAttribute('aKind', this.kind);
      g.instanceCount = n;
      this.pi = { home, n, at: 0 };
      this.dress(false);
      const m = new THREE.ShaderMaterial({ uniforms: litUniforms({ uLive: { value: this.live } }), vertexShader: INSECT_VERT, fragmentShader: INSECT_FRAG, side: THREE.DoubleSide, transparent: true, forceSinglePass: true, lights: true });
      this.insects = effectMesh(g, m, 'life_insects', 5);
      scene.add(this.insects);
    }
    // ---- fireflies
    {
      const n = Math.round(190 * k);
      const g = new THREE.BufferGeometry();
      const s = new Float32Array(n * 3);
      for (let i = 0; i < s.length; i++) s[i] = Math.random();
      g.setAttribute('position', new THREE.BufferAttribute(s, 3)); // three random numbers, not a place
      const home = new THREE.BufferAttribute(blank(n), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aHome', home);
      this.pg = { home, n, at: 0 };
      this.ug = { ...look, uGlow: { value: 0 }, uPx: { value: 0.001 } };
      const m = new THREE.ShaderMaterial({ uniforms: this.ug, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      this.glow = new THREE.Points(g, m);
      this.glow.name = 'life_fireflies';
      this.glow.frustumCulled = false;
      this.glow.matrixAutoUpdate = false;
      this.glow.renderOrder = 6;
      scene.add(this.glow);
    }
    // ---- leaves
    {
      const n = Math.round(150 * k);
      const g = quadGeometry();
      const home = new THREE.InstancedBufferAttribute(blank(n), 4).setUsage(THREE.DynamicDrawUsage);
      const s = new Float32Array(n * 3);
      for (let i = 0; i < s.length; i++) s[i] = Math.random();
      g.setAttribute('aHome', home);
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 3));
      g.instanceCount = n;
      this.pl = { home, n, at: 0 };
      this.ul = { ...look, uFall: { value: 0 }, uWindV: { value: this.wind } };
      this.leaves = effectMesh(g, new THREE.ShaderMaterial({ uniforms: this.ul, vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, side: THREE.DoubleSide }), 'life_leaves', 0);
      scene.add(this.leaves);
    }
    this.insects.visible = this.glow.visible = this.leaves.visible = false;
  }

  /** Turn the insect pool into moths at dusk and back into butterflies and dragonflies in the morning. */
  private dress(night: boolean): void {
    this.moths = night;
    for (let i = 0; i < this.pi.n; i++) {
      const drag = !night && i % 3 === 2;
      this.kind.setXYZW(i, night ? 2 : drag ? 1 : 0, Math.random(), night ? 0.05 + Math.random() * 0.04 : drag ? 0.085 + Math.random() * 0.03 : 0.085 + Math.random() * 0.065, Math.random());
      this.pi.home.setW(i, -1);
    }
    this.kind.needsUpdate = true;
    this.pi.home.needsUpdate = true;
  }

  /** Check a few instances per frame and move the ones the player has left behind. */
  private tend(p: Pool, field: Field, checks: number, near: number, reach: number, low: number, high: number): void {
    const c = this.game.camera.position;
    let moved = false;
    for (let n = 0; n < checks; n++) {
      p.at = (p.at + 1) % p.n;
      const i = p.at;
      const d = (p.home.getX(i) - c.x) ** 2 + (p.home.getZ(i) - c.z) ** 2;
      if (p.home.getW(i) >= 0 && d < reach * reach) continue;
      const k = field.pick(c.x, c.z, near, reach * 0.94, 5);
      if (k < 0) continue;
      const x = field.x[k] + (Math.random() - 0.5) * 5;
      const z = field.z[k] + (Math.random() - 0.5) * 5;
      p.home.setXYZW(i, x, this.game.campus.heightAt(x, z) + low + Math.random() * (high - low), z, this.game.elapsed);
      moved = true;
    }
    if (moved) p.home.needsUpdate = true;
  }

  private tendMoths(): void {
    if (!this.lamps) {
      // the light pool never changes size, so one look at the scene is enough
      this.lamps = [];
      this.game.scene.traverse((o) => {
        if ((o as THREE.PointLight).isPointLight) this.lamps!.push(o as THREE.PointLight);
      });
    }
    const l = this.lamps;
    if (!l.length) return;
    const p = this.pi;
    p.at = (p.at + 1) % p.n;
    const i = p.at;
    const lamp = l[i % l.length];
    const h = p.home;
    if (lamp.intensity < 0.5) {
      if (h.getW(i) >= 0) {
        h.setW(i, -1);
        h.needsUpdate = true;
      }
      return;
    }
    const q = lamp.position;
    if (h.getW(i) >= 0 && Math.abs(h.getX(i) - q.x) + Math.abs(h.getY(i) - q.y) + Math.abs(h.getZ(i) - q.z) < 0.05) return;
    h.setXYZW(i, q.x, q.y, q.z, this.game.elapsed);
    h.needsUpdate = true;
  }

  update(): void {
    const g = this.game;
    const e = g.env;
    const S = THREE.MathUtils.smoothstep;
    const h = e.hours;
    const dry = 1 - S(e.rain, 0.02, 0.22);
    const day = S(h, 6.9, 8.2) * (1 - S(h, 17.2, 18.4));
    const out = 1 - e.indoor;
    // dragonflies fill the air just after rain
    const damp = Math.min(1, 0.45 + e.wetness * 0.8);
    const night = S(e.night, 0.55, 0.9);
    const wantMoths = night > 0.01;
    if (wantMoths !== this.moths) this.dress(wantMoths);
    this.live.set(day * dry * (1 - 0.6 * S(e.cloud, 0.5, 1)), day * dry * damp, night * (1 - 0.75 * S(e.rain, 0.1, 0.6)));
    this.insects.visible = this.live.x + this.live.y + this.live.z > 0.02;

    const glow = night * dry * out * (h > 12 ? 1 : 1 - S(h, 1.5, 4)) * (1 - 0.5 * S(e.wind, 0.5, 0.9));
    this.ug.uGlow.value = glow;
    this.ug.uPx.value = (2 * Math.tan((g.camera.fov * Math.PI) / 360)) / Math.max(1, g.renderer.domElement.height);
    this.glow.visible = glow > 0.02;

    const fall = (0.16 + 0.95 * S(e.wind, 0.2, 0.75)) * (1 - 0.7 * S(e.rain, 0.3, 0.9));
    this.ul.uFall.value = fall;
    this.wind.set(WIND_DIR.x, WIND_DIR.z).multiplyScalar(0.4 + e.wind * 1.6);
    this.leaves.visible = out > 0.3 && e.night < 0.97;

    if (!this.sites.ready) return;
    if (this.insects.visible) {
      if (this.moths) this.tendMoths();
      else this.tend(this.pi, this.sites.lawn, 2, 2, REACH, 0.45, 1.5);
    }
    if (this.glow.visible) this.tend(this.pg, this.sites.wood, 4, 5, GLOW_REACH, 0.4, 2.6);
    if (this.leaves.visible) this.tend(this.pl, this.sites.tree, 3, 0, LEAF_REACH, 0, 0);
  }
}
