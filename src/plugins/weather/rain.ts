// Falling streaks and the splashes they make. Both are fixed instance buffers; all motion is in the vertex
// shaders, driven by an offset and a clock.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { GLSL_LAMPS, GLSL_LOOK, GLSL_OUT, WIND_DIR, effectMesh, litUniforms, quadGeometry, rng } from './look';
import { GLSL_ROOF, type RoofMap } from './roofs';

const BOX = new THREE.Vector3(24, 17, 24);
/** the offset wraps after this many boxes, a whole number for every drop's speed step and both box sizes */
const WRAP = 16;
const STREAKS = { low: 2600, medium: 7000, high: 13000, ultra: 18000 };
const SPLASHES = { low: 0, medium: 700, high: 1700, ultra: 2400 };

const RAIN_VERT = /* glsl */ `
${GLSL_LOOK}
${GLSL_LAMPS}
${GLSL_ROOF}
attribute vec4 aSeed;
uniform vec3 uBox, uOff, uAxis, uAhead;
uniform float uPx, uGain;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vUv = position.xy;
  // two drops in five are far, soft ones that fill the distance
  float far = step(0.6, aSeed.w);
  vec3 box = uBox * mix(1.0, 2.0, far);
  float speed = 1.0 + floor(fract(aSeed.w * 37.0) * 3.0) * 0.125;
  vec3 p = aSeed.xyz * box + uOff * speed;
  // the volume sits mostly in front of the camera, where it is seen
  vec3 mid = cameraPosition + uAhead * box;
  p = mod(p - mid + box * 0.5, box) - box * 0.5;
  vec3 off = abs(p) / box;
  p += mid;
  vec3 rel = p - cameraPosition;
  vec3 axis = uAxis * (0.75 + 0.5 * fract(aSeed.w * 91.0)) * mix(1.0, 1.9, far);
  float d = length(rel);
  float edge = 1.0 - smoothstep(0.72, 1.0, max(max(off.x, off.z), off.y) * 2.0);
  float near = smoothstep(0.7, 2.4, d);
  if (edge * near < 0.01) return;
  float top;
  float cover = roofOver(p + axis * 0.5, top);
  if (cover > 0.3) return;
  // water running off the edge of a roof is thicker than the rain around it
  float drip = smoothstep(0.03, 0.26, cover) * step(top - p.y, 6.0);
  vec3 a = (viewMatrix * vec4(p - axis * 0.5, 1.0)).xyz;
  vec3 b = (viewMatrix * vec4(p + axis * 0.5, 1.0)).xyz;
  vec3 c = mix(a, b, position.y * 0.5 + 0.5);
  if (max(a.z, b.z) > -0.25) return;
  vec3 side = normalize(cross(b - a, c));
  float w = mix(0.0065, 0.017, far) * (1.0 + 0.7 * drip) * (0.8 + 0.5 * aSeed.x);
  float px = -c.z * uPx;            // metres per pixel here
  float wide = max(w, px * 0.75);   // never thinner than a pixel and a half; fade instead
  c += side * position.x * wide;
  gl_Position = projectionMatrix * vec4(c, 1.0);
  vec3 dir = normalize(rel);
  float glow = pow(max(dot(dir, uSunDir), 0.0), 6.0);
  vec3 lamp = lampLight(c);
  vec3 col = uFogCol * 1.12 + uSkyCol * 0.4 + uSunCol * glow * 0.8 + lamp * 0.22 + vec3(0.004, 0.005, 0.007);
  float lampA = min(0.5, dot(lamp, vec3(0.3)) * 0.35);
  float al = (mix(0.4, 0.26, far) + lampA + 0.25 * drip) * (w / wide) * edge * near;
  vCol = vec4(col, al * uGain);
}`;

const RAIN_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
void main() {
  float a = 1.0 - abs(vUv.x);
  float t = vUv.y * 0.5 + 0.5; // 1 at the leading end
  a *= smoothstep(0.0, 0.55, t) * smoothstep(1.0, 0.9, t);
  gl_FragColor = vec4(vCol.rgb, vCol.a * a);
  ${GLSL_OUT}
}`;

const SPLASH_VERT = /* glsl */ `
${GLSL_LOOK}
${GLSL_LAMPS}
${GLSL_ROOF}
attribute vec3 aSeed;
attribute float aKind;          // 0 the ring on the ground, 1 the little crown above it
uniform float uArea, uRain;
varying vec3 vUv;
varying vec4 vCol;
varying float vSeed;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float life = 0.42 + 0.3 * aSeed.z;
  float t = uTime / life + aSeed.z * 13.0;
  float age = fract(t);
  float n = mod(floor(t), 4096.0);
  vec3 r = h31(n * 1.37 + aSeed.x * 911.0 + aSeed.y * 5237.0);
  // more of them close by, where they can be seen
  float area = uArea * (aSeed.z < 0.45 ? 0.42 : 1.0);
  vec2 p = mod(r.xy * area - cameraPosition.xz, area) - area * 0.5;
  float d = length(p);
  p += cameraPosition.xz;
  vec2 q = p - 0.5;
  vec2 c = floor(q);
  vec2 f = q - c;
  vec4 c00 = roofCell(c), c10 = roofCell(c + vec2(1.0, 0.0)), c01 = roofCell(c + vec2(0.0, 1.0)), c11 = roofCell(c + vec2(1.0));
  if (c00.w * c10.w * c01.w * c11.w < 0.5) return;
  vec4 me = f.x < 0.5 ? (f.y < 0.5 ? c00 : c01) : (f.y < 0.5 ? c10 : c11);
  if (r.z > me.z) return;
  float hx0 = mix(c00.x, c10.x, f.x), hx1 = mix(c01.x, c11.x, f.x);
  float y = mix(hx0, hx1, f.y);
  vec2 slope = vec2(mix(c10.x - c00.x, c11.x - c01.x, f.y), hx1 - hx0);
  // on a plinth, a step or a roof the splash sits on that instead
  if (me.y > me.x + 0.12) {
    if (min(min(c00.y, c10.y), min(c01.y, c11.y)) < me.y - 0.1) return; // too close to its edge
    y = me.y;
    slope = vec2(0.0);
  }
  float hard = smoothstep(0.55, 0.85, me.z); // rings need a film of water: tarmac, pavers, slabs
  float fade = 1.0 - smoothstep(0.3, 0.5, d / uArea);
  float size = mix(0.045, 0.06 + 0.07 * r.z, hard) + 0.035 * uRain;
  vec3 w = vec3(p.x, y + 0.018, p.y);
  if (aKind < 0.5) {
    vec2 o = position.xy * size * (0.35 + 1.1 * age);
    w += vec3(o.x, dot(slope, o), o.y);
  } else {
    if (age > 0.6) return;
    vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
    w += side * position.x * size * 0.75 + vec3(0.0, (position.y + 1.0) * size * 0.62, 0.0);
  }
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z -= 0.0004 * gl_Position.w;
  vUv = vec3(position.xy, age);
  vSeed = r.x;
  vec3 lamp = lampLight(mv.xyz);
  vec3 col = uFogCol * 0.95 + uSkyCol * 0.7 + uSunCol * 0.12 + lamp * 0.3;
  vCol = vec4(col, fade * (aKind < 0.5 ? -max(0.02, hard) : mix(0.6, 1.0, hard)));
}`;

const SPLASH_FRAG = /* glsl */ `
varying vec3 vUv;
varying vec4 vCol;
varying float vSeed;
void main() {
  float age = vUv.z;
  float a = 0.0;
  if (vCol.a < 0.0) {
    float r = length(vUv.xy);
    float w = 0.16 + 0.1 * age;
    a = smoothstep(w, 0.0, abs(r - 0.78)) + 0.5 * smoothstep(w, 0.0, abs(r - 0.4)) * step(0.35, age);
    a *= (1.0 - age) * 0.5;
  } else {
    // four droplets thrown up and out
    float k = age / 0.6;
    for (int i = 0; i < 4; i++) {
      float q = fract(vSeed * 17.0 + float(i) * 0.618);
      float s = (q - 0.5) * 1.9;
      float hgt = 2.2 + 4.6 * fract(q * 7.3 + vSeed * 3.0);
      vec2 c = vec2(s * k, -1.0 + hgt * k * (1.0 - k));
      a = max(a, smoothstep(0.17, 0.04, length((vUv.xy - c) * vec2(1.0, 0.75))) * (0.55 + 0.45 * q));
    }
    // and the short white burst where it hit
    a = max(a, smoothstep(0.55, 0.0, length((vUv.xy + vec2(0.0, 1.0)) * vec2(1.0, 1.5))) * (1.0 - smoothstep(0.0, 0.35, k)));
    a *= 0.6 * (1.0 - k * k);
  }
  a *= abs(vCol.a);
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol.rgb, a);
  ${GLSL_OUT}
}`;

export class Rain {
  readonly streaks: THREE.Mesh;
  readonly splashes: THREE.Mesh | null = null;
  private u: Record<string, THREE.IUniform>;
  private us: Record<string, THREE.IUniform> | null = null;
  private max: number;
  private maxSplash: number;
  private off = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private last = new THREE.Vector3();
  private camVel = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  constructor(
    private game: Game,
    roofs: RoofMap,
  ) {
    const tier = game.quality.tier;
    const rand = rng(77);
    this.max = STREAKS[tier];
    const g = quadGeometry();
    const seed = new Float32Array(this.max * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = rand();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    this.u = litUniforms({ ...roofs.uniforms, uBox: { value: BOX }, uOff: { value: this.off }, uAxis: { value: new THREE.Vector3(0, -0.5, 0) }, uAhead: { value: new THREE.Vector3() }, uPx: { value: 0.001 }, uGain: { value: 1 } });
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false, lights: true, side: THREE.DoubleSide, forceSinglePass: true });
    this.streaks = effectMesh(g, mat, 'weather_rain', 40);
    this.streaks.visible = false;
    game.scene.add(this.streaks);

    this.maxSplash = SPLASHES[tier];
    if (this.maxSplash) {
      const s = new THREE.InstancedBufferGeometry();
      s.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
      s.setAttribute('aKind', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
      s.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
      const a = new Float32Array(this.maxSplash * 3);
      for (let i = 0; i < a.length; i++) a[i] = rand();
      s.setAttribute('aSeed', new THREE.InstancedBufferAttribute(a, 3));
      this.us = litUniforms({ ...roofs.uniforms, uArea: { value: 30 }, uRain: { value: 0 } });
      const m = new THREE.ShaderMaterial({ uniforms: this.us, vertexShader: SPLASH_VERT, fragmentShader: SPLASH_FRAG, transparent: true, depthWrite: false, lights: true, side: THREE.DoubleSide, forceSinglePass: true });
      this.splashes = effectMesh(s, m, 'weather_splashes', 20);
      this.splashes.visible = false;
      game.scene.add(this.splashes);
    }
  }

  /** @param open 1 outdoors, 0 deep inside a building */
  update(dt: number, open: number): void {
    const e = this.game.env;
    const cam = this.game.camera;
    const amount = e.rain * open;
    const on = amount > 0.015;
    this.streaks.visible = on;
    if (this.splashes) this.splashes.visible = on && e.rain > 0.04;
    if (!on) {
      this.last.copy(cam.position);
      return;
    }
    // gusts swing the slant about
    const t = this.game.elapsed;
    const gust = 0.75 + 0.35 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1.3) + 0.12 * Math.sin(t * 2.1);
    const blow = e.wind * e.wind * 5.2 * gust;
    this.vel.copy(WIND_DIR).multiplyScalar(blow);
    this.vel.y = -(7.2 + 2.6 * e.rain);
    this.off.addScaledVector(this.vel, dt);
    this.off.x %= BOX.x * WRAP;
    this.off.y %= BOX.y * WRAP;
    this.off.z %= BOX.z * WRAP;
    // running into the rain tilts it towards you
    if (dt > 0) {
      this.tmp.copy(cam.position).sub(this.last).divideScalar(dt);
      if (this.tmp.lengthSq() > 400) this.tmp.set(0, 0, 0);
      this.camVel.lerp(this.tmp, 1 - Math.exp(-dt * 6));
    }
    this.last.copy(cam.position);
    (this.u.uAxis.value as THREE.Vector3).copy(this.vel).addScaledVector(this.camVel, -0.7).multiplyScalar(0.04 + 0.032 * e.rain);
    this.look();
    this.u.uGain.value = open * Math.min(1, 0.45 + e.rain * 0.7);
    (this.streaks.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(this.max * Math.min(1, Math.pow(amount, 1.25)));
    if (this.splashes && this.us) {
      this.us.uRain.value = e.rain;
      (this.splashes.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(this.maxSplash * Math.min(1, amount));
    }
  }

  /** the size of a pixel follows the field of view, in photo mode too */
  look(): void {
    const g = this.game;
    // looking straight up or down, the volume moves back over the camera
    (this.u.uAhead.value as THREE.Vector3).set(0, 0, -1).applyQuaternion(g.camera.quaternion).multiplyScalar(0.36).setY(0);
    this.u.uPx.value = (2 * Math.tan((g.camera.fov * Math.PI) / 360)) / Math.max(1, g.renderer.domElement.height);
  }
}
