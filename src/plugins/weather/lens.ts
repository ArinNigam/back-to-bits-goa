// A few drops on the lens while you stand in the rain: they land, slide, and dry. One small overlay quad
// per drop, placed in screen space by the vertex shader.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { GLSL_LOOK, GLSL_OUT, effectMesh, look, quadGeometry, rng } from './look';

const COUNT = 26;

const VERT = /* glsl */ `
${GLSL_LOOK}
attribute vec3 aSeed;
uniform float uAspect, uWet;
varying vec2 vUv;
varying float vA, vRun, vSeed;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float life = 7.0 + 8.0 * aSeed.z;
  float t = uTime / life + aSeed.y * 7.0;
  float age = fract(t);
  vec3 r = h31(floor(mod(t, 2048.0)) * 3.1 + aSeed.x * 700.0);
  float grow = smoothstep(0.0, 0.015, age);
  float dry = 1.0 - smoothstep(0.72, 1.0, age);
  float slide = step(0.5, r.z);                          // half of them hold on
  float s = max(0.0, age - 0.25 - 0.3 * r.x);
  float run = slide * (s * 0.5 + s * s * 1.7);
  float size = (0.008 + 0.016 * r.z * r.z) * grow * (0.55 + 0.45 * dry);
  vec2 c = vec2(r.x * 2.0 - 1.0 + 0.012 * sin(run * 26.0 + r.y * 6.0) * slide, r.y * 2.1 - 0.95 - run * 1.6);
  // the middle of the picture stays mostly clear
  float mid = smoothstep(0.25, 0.75, length(c * vec2(0.9, 1.0)));
  vA = dry * grow * uWet * mix(0.25, 1.0, mid) * step(aSeed.x, uWet + 0.15);
  if (vA < 0.01) return;
  vRun = smoothstep(0.0, 0.05, run) * dry;
  vec2 q = position.xy;
  q.y = q.y > 0.0 ? q.y * (1.0 + 1.5 * vRun) : q.y;
  vUv = q;
  vSeed = r.y;
  gl_Position = vec4(c + q * size * vec2(1.0 / uAspect, 1.0) * 2.0, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec3 uFogCol, uGroundCol, uSkyCol;
varying vec2 vUv;
varying float vA, vRun, vSeed;
void main() {
  vec2 p = vUv;
  // a round head; when it runs it leaves a thin wet line above
  float a1 = atan(p.y, p.x);
  float r = length(p) * (1.0 + 0.06 * sin(a1 * 3.0 + vSeed * 20.0) + 0.04 * sin(a1 * 2.0 - vSeed * 9.0));
  float body = smoothstep(1.0, 0.82, r);
  float up = clamp((p.y - 0.5) / 2.0, 0.0, 1.0);
  float trail = vRun * step(0.5, p.y) * smoothstep(0.24 * (1.0 - 0.6 * up), 0.0, abs(p.x + 0.1 * sin(p.y * 3.0 + vSeed * 9.0))) * (1.0 - up);
  if (max(body, trail) < 0.01) discard;
  float rim = smoothstep(0.45, 0.98, r) * body;
  // a drop shows the world upside down: sky at the bottom, ground at the top
  float v = smoothstep(-0.7, 0.75, p.y + 0.2 * p.x);
  vec3 col = mix(uFogCol * 1.25 + uSkyCol * 0.35, uGroundCol * 0.5 + uFogCol * 0.18, v);
  float spec = smoothstep(0.24, 0.05, length(p - vec2(-0.34, 0.36)));
  col += (uFogCol + uSkyCol) * spec * 0.9;
  float a = max((0.12 + 0.36 * rim * rim + 0.5 * spec) * body, trail * 0.13) * vA;
  gl_FragColor = vec4(col, a);
  ${GLSL_OUT}
}`;

export class LensDrops {
  readonly mesh: THREE.Mesh;
  private u: Record<string, THREE.IUniform>;
  private wet = 0;
  private photo = false;

  constructor(private game: Game) {
    const g = quadGeometry();
    const rand = rng(4242);
    const s = new Float32Array(COUNT * 3);
    for (let i = 0; i < s.length; i++) s[i] = rand();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 3));
    g.instanceCount = COUNT;
    this.u = { ...look, uAspect: { value: 1.6 }, uWet: { value: 0 } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false });
    this.mesh = effectMesh(g, m, 'weather_lens', 1000);
    this.mesh.visible = false;
    game.scene.add(this.mesh);
    game.events.on('photoMode', ({ on }) => {
      this.photo = on;
      if (on) this.mesh.visible = false;
    });
  }

  /** @param exposed true when the camera stands under open sky */
  update(dt: number, exposed: boolean): void {
    const e = this.game.env;
    const inside = e.indoor > 0.3;
    // looking up catches more; under a roof the glass dries in a few seconds
    const want = exposed && !inside ? Math.min(1, e.rain * 1.1) * (0.7 + 0.5 * Math.max(0, -this.game.follow.pitch)) : 0;
    const k = inside ? 3 : want > this.wet ? 0.35 : 0.22;
    this.wet += (Math.min(1, want) - this.wet) * (1 - Math.exp(-dt * k));
    this.mesh.visible = !this.photo && this.wet > 0.03 && !(inside && this.game.follow.firstPerson);
    this.u.uWet.value = this.wet;
    this.u.uAspect.value = this.game.camera.aspect;
  }
}
