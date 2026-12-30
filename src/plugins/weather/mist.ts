// Ground mist over the low sports fields and the lawns: flat veils that lie on the slope, which read as a
// blanket from the hostels above, and soft standing banks, which give it depth at eye level. Dense just after
// sunrise, burnt off by about half past eight; a thin veil comes back when the sun hits wet grass.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { pointInPolygon, type Area } from '../../world/campus';
import { GLSL_LAMPS, GLSL_LOOK, GLSL_OUT, WIND_DIR, effectMesh, litUniforms, quadGeometry, rng } from './look';

const VERT = /* glsl */ `
${GLSL_LOOK}
${GLSL_LAMPS}
attribute vec4 aSite;  // foot x, y, z, seed
attribute vec3 aSize;  // half width, height, strength
attribute vec3 aLie;   // slope along x and z, 1 = flat veil, 0 = standing bank
uniform vec2 uDrift;
uniform float uMist;
varying vec2 vUv, vN;
varying vec4 vCol;
varying float vLie;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec3 foot = aSite.xyz;
  float wander = uTime * 0.021 + aSite.w * 40.0;
  if (aLie.z < 0.5) foot.xz += vec2(sin(wander), cos(wander * 0.83)) * 7.0;
  vec3 to = foot + vec3(0.0, aSize.y * 0.4, 0.0) - cameraPosition;
  float d = length(to);
  // walking into a bank opens it up instead of cutting through a flat card
  float a = uMist * aSize.z * smoothstep(6.0, 34.0, d) * (1.0 - smoothstep(420.0, 640.0, d));
  if (a < 0.003) return;
  vec3 dir = to / d;
  vec3 side = normalize(vec3(-dir.z, 0.0, dir.x) + vec3(1e-4, 0.0, 0.0));
  vec3 w;
  if (aLie.z > 0.5) {
    vec2 o = position.xy * aSize.x;
    w = foot + vec3(o.x, aSize.y + dot(aLie.xy, o), o.y);
    // edge-on it would be a line; fade it as the eye reaches its level
    a *= 1.15 * smoothstep(0.1, 0.8, abs(cameraPosition.y - foot.y - aSize.y));
  } else {
    w = foot + side * position.x * aSize.x + vec3(0.0, (position.y * 0.5 + 0.45) * aSize.y, 0.0);
    a *= 1.7 * (1.0 - smoothstep(0.1, 0.38, -dir.y)); // from above the banks give way to the veils
  }
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  vUv = position.xy;
  vLie = aLie.z;
  vN = aLie.z > 0.5 ? (w.xz - uDrift) * 0.035 + aSite.w * 31.0
    : vec2(position.x * aSize.x * 0.045 + aSite.w * 57.0 - dot(uDrift, side.xz) * 0.045, position.y * aSize.y * 0.11 + aSite.w * 13.0);
  float sun = pow(max(dot(dir, uSunDir), 0.0), 5.0);
  vec3 col = uFogCol * 0.82 + uSkyCol * 0.45 + uSunCol * (0.07 + 0.5 * sun) + lampLight(mv.xyz) * 0.12;
  vCol = vec4(mix(col, uFogCol, fogAt(d) * 0.8), a);
}`;

const FRAG = /* glsl */ `
varying vec2 vUv, vN;
varying vec4 vCol;
varying float vLie;
float hh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float nn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + 1.0), f.x), f.y);
}
void main() {
  float y = vUv.y * 0.5 + 0.5;
  // nothing at the edges of a card, so no card is ever seen
  float shape = vLie > 0.5 ? smoothstep(1.0, 0.25, length(vUv)) : (1.0 - vUv.x * vUv.x) * smoothstep(0.0, 0.6, y) * (1.0 - y) * 2.4;
  float n = nn(vN) * 0.65 + nn(vN * 2.6 + 9.0) * 0.35;
  float a = vCol.a * shape * smoothstep(0.12, 0.85, n + 0.1);
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol.rgb, min(a, 0.85));
  ${GLSL_OUT}
}`;

export class Mist {
  readonly mesh: THREE.Mesh | null = null;
  /** current strength, 0..1 */
  strength = 0;
  private u: Record<string, THREE.IUniform> | null = null;
  private drift = new THREE.Vector2();

  constructor(private game: Game) {
    if (game.quality.tier === 'low') return;
    const k = game.quality.tier === 'medium' ? 0.6 : 1;
    const rand = rng(911);
    const site: number[] = [];
    const size: number[] = [];
    const lie: number[] = [];
    const c = game.campus;
    /** cards over an area, one per `per` square metres */
    const cover = (a: Area | undefined, per: number, half: number, high: number, strength: number) => {
      if (!a) return;
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (const [x, z] of a.outer) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      const want = Math.max(2, Math.round((a.area / per) * k));
      for (let n = 0, tries = 0; n < want && tries < 900; tries++) {
        const x = x0 + rand() * (x1 - x0);
        const z = z0 + rand() * (z1 - z0);
        if (!pointInPolygon(x, z, a.outer)) continue;
        site.push(x, c.heightAt(x, z), z, rand());
        // a veil lies on the slope if the ground is even enough there; otherwise it is a bank
        const wide = half * (0.75 + 0.5 * rand());
        const r = half * 0.6;
        const sx = (c.heightAt(x + r, z) - c.heightAt(x - r, z)) / (2 * r);
        const sz = (c.heightAt(x, z + r) - c.heightAt(x, z - r)) / (2 * r);
        const y = c.heightAt(x, z);
        let bump = 0;
        for (let i = 0; i < 24; i++) {
          const q = wide * (i % 2 ? 0.95 : 0.55);
          const ox = Math.cos(i * 0.524) * q;
          const oz = Math.sin(i * 0.524) * q;
          bump = Math.max(bump, c.heightAt(x + ox, z + oz) - y - sx * ox - sz * oz);
        }
        const flat = n % 2 === 0 && bump < 0.8;
        size.push(wide, flat ? bump + 0.3 + rand() * rand() * 1.6 : high * (0.75 + 0.6 * rand()), strength * (0.75 + 0.5 * rand()));
        lie.push(sx, sz, flat ? 1 : 0);
        n++;
      }
    };
    const areas = c.json.areas.filter((a) => a.inside);
    const named = (n: string) => areas.find((a) => a.name === n);
    cover(named('Cricket Ground') ?? named('Cricket Grounds'), 340, 27, 5.2, 1);
    cover(named('Football Ground'), 340, 25, 5, 1);
    for (const a of areas) if (a.kind === 'pitch' && a.area < 2500) cover(a, 700, 20, 4, 0.8);
    cover(named('Central Lawns'), 1500, 20, 3, 0.6);
    cover(named('Flag Lawns'), 600, 17, 2.8, 0.6);
    for (const a of areas) if (a.kind === 'wood') cover(a, 1400, 22, 5, 0.6);
    if (!site.length) return;
    const g = quadGeometry();
    g.setAttribute('aSite', new THREE.InstancedBufferAttribute(new Float32Array(site), 4));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 3));
    g.setAttribute('aLie', new THREE.InstancedBufferAttribute(new Float32Array(lie), 3));
    g.instanceCount = site.length / 4;
    this.u = litUniforms({ uMist: { value: 0 }, uDrift: { value: this.drift } });
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, lights: true, side: THREE.DoubleSide, forceSinglePass: true });
    this.mesh = effectMesh(g, m, 'weather_mist', 10);
    this.mesh.visible = false;
    game.scene.add(this.mesh);
  }

  update(dt: number): void {
    if (!this.mesh || !this.u) return;
    const e = this.game.env;
    const h = e.hours;
    const S = THREE.MathUtils.smoothstep;
    const dawn = S(h, 4.2, 5.9) * (1 - S(h, 7.2, 8.7));
    const steam = 0.3 * S(e.wetness, 0.35, 0.9) * (1 - S(e.rain, 0, 0.1)) * (1 - S(e.cloud, 0.4, 0.8)) * (1 - e.night);
    const fog = e.weather === 'fog' ? 0.75 : 0;
    // wind and rain tear it apart
    const calm = (1 - 0.75 * S(e.wind, 0.35, 0.8)) * (1 - 0.8 * S(e.rain, 0.05, 0.4));
    const want = Math.max(dawn, steam, fog) * calm * (1 - e.indoor);
    this.strength += (want - this.strength) * (dt > 0 ? 1 - Math.exp(-dt * 1.2) : 1);
    this.mesh.visible = this.strength > 0.015;
    this.u.uMist.value = this.strength * 0.55;
    this.drift.x += WIND_DIR.x * (0.35 + e.wind * 1.6) * dt;
    this.drift.y += WIND_DIR.z * (0.35 + e.wind * 1.6) * dt;
  }
}
