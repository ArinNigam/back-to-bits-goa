// Peafowl: a cock and two hens that feed along the lawn edges and the woods in the cool hours, walk off when
// someone comes close, and dance under rain clouds. One draw call, three poses written per frame.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { GLSL_LAMPS, GLSL_LOOK, GLSL_OUT, effectMesh, litUniforms } from '../weather/look';
import type { Sites } from './sites';

const COUNT = 3;
const FEATHERS = 23;

const VERT = /* glsl */ `
${GLSL_LOOK}
${GLSL_LAMPS}
attribute vec4 aPart;   // x: 0 body 1 neck and head 2 legs 3 train; y, z: place on the part; w: side
attribute vec4 aPose;   // position, heading
attribute vec4 aState;  // walk phase, head down, fan, size (negative: hen)
varying vec3 vCol, vN, vV;
varying vec3 vEye;
varying float vFog;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float hen = step(aState.w, 0.0), size = abs(aState.w);
  if (size < 0.01) return;
  vec3 p = position, n = normal;
  float ph = aState.x, down = aState.y, fan = aState.z;
  float part = aPart.x;
  vEye = vec3(0.0);
  vec3 c = hen > 0.5 ? vec3(0.15, 0.1, 0.06) : vec3(0.006, 0.035, 0.13);
  if (part < 0.5) {
    p.y += abs(sin(ph)) * 0.012;
    if (hen < 0.5 && position.z < 0.05) c = position.y > 0.5 ? vec3(0.03, 0.07, 0.02) : vec3(0.27, 0.21, 0.14);
    if (hen > 0.5 && position.y < 0.42) c = vec3(0.3, 0.25, 0.18);
    vEye = vec3(position.z, position.y, hen > 0.5 ? -0.4 : -1.0);
  } else if (part < 1.5) {
    // the neck bends to the ground from the chest, and nods with the steps
    float k = aPart.y;
    vec3 low = vec3(p.x, 0.5 - 0.44 * k * k + (p.y - (0.52 + 0.42 * k)) * 0.6, 0.2 + 0.42 * k + (p.z - 0.2 - 0.12 * k));
    p = mix(p, low, down);
    p.z += sin(ph * 2.0) * 0.035 * k * (1.0 - down);
    if (hen > 0.5) { c = mix(vec3(0.03, 0.1, 0.05), vec3(0.24, 0.17, 0.11), smoothstep(0.55, 0.95, k)); p.xz = mix(vec2(0.0, 0.3), p.xz, 0.9); }
    else c = mix(vec3(0.005, 0.035, 0.14), vec3(0.008, 0.06, 0.24), k);
    if (aPart.z > 0.5) c = vec3(0.16, 0.14, 0.11);          // beak
    if (aPart.z > 1.5) c = hen > 0.5 ? vec3(0.1, 0.12, 0.06) : vec3(0.01, 0.12, 0.35); // crest
  } else if (part < 2.5) {
    float s = sin(ph + (aPart.w > 0.0 ? 0.0 : 3.14159));
    p.z += s * 0.16 * aPart.y;
    p.y += max(0.0, cos(ph + (aPart.w > 0.0 ? 0.0 : 3.14159))) * 0.05 * aPart.y;
    c = vec3(0.16, 0.13, 0.1);
  } else {
    float u = aPart.y, v = aPart.z, s = aPart.w;            // feather -1..1, along it 0..1, across it
    float len = (hen > 0.5 ? 0.34 : 1.18) * (1.0 - 0.12 * abs(u));
    float wide = (hen > 0.5 ? 0.03 : 0.035 + 0.05 * v);
    // lying: over the back and trailing just clear of the ground; a hen has a short level tail
    vec3 shut = hen > 0.5 ? vec3(u * (0.03 + 0.05 * v) + s * wide, 0.5 - 0.06 * v - 0.02 * abs(u), -0.2 - len * v)
      : vec3(u * (0.075 + 0.1 * v) + s * wide * 0.8, 0.6 - 0.1 * v - 0.36 * v * v - 0.07 * u * u, 0.02 - len * 1.12 * v);
    float a = u * 1.72;
    float shake = sin(uTime * 34.0 + u * 21.0) * 0.012 * v;
    vec3 open = vec3(sin(a) * (0.08 + len * v) + cos(a) * s * wide * 1.35 + shake, 0.42 + cos(a) * (0.05 + len * v) - sin(a) * s * wide * 1.35, -0.16 - 0.16 * v + 0.12 * v * v);
    p = mix(shut, open, fan);
    n = normalize(mix(vec3(u * 0.7 + s * 0.2, 1.0, -0.1), vec3(0.0, 0.1, 1.0), fan));
    c = hen > 0.5 ? vec3(0.18, 0.12, 0.07) : mix(vec3(0.05, 0.13, 0.03), vec3(0.15, 0.17, 0.035), v);
    vEye = vec3(s, v, hen > 0.5 ? 0.0 : 1.0 + abs(u) * 0.01 + step(0.5, fract(u * float(${FEATHERS - 1}) * 0.25)) * 0.02);
  }
  float cy = cos(aPose.w), sy = sin(aPose.w);
  p = vec3(cy * p.x + sy * p.z, p.y, -sy * p.x + cy * p.z) * size;
  n = vec3(cy * n.x + sy * n.z, n.y, -sy * n.x + cy * n.z);
  vec3 w = aPose.xyz + p;
  float d = distance(w, cameraPosition);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  vCol = c * (1.0 + lampLight(mv.xyz) * 0.4);
  vN = n;
  vV = (cameraPosition - w) / d;
  vFog = fogAt(d);
}`;
const FRAG = /* glsl */ `
uniform vec3 uFogCol, uSunDir, uSunCol, uSkyCol, uGroundCol;
varying vec3 vCol, vN, vV, vEye;
varying float vFog;
void main() {
  vec3 c = vCol;
  if (vEye.z > 0.5) {
    // the eye near the tip of every feather, a smaller one further in
    vec2 q = vec2(vEye.x * 0.8, (vEye.y - (vEye.z > 1.015 ? 0.72 : 0.88)) * 11.0);
    float r = length(q);
    c = mix(c, vec3(0.28, 0.15, 0.02), smoothstep(0.95, 0.75, r));
    c = mix(c, vec3(0.0, 0.26, 0.28), smoothstep(0.62, 0.5, r));
    c = mix(c, vec3(0.008, 0.012, 0.12), smoothstep(0.36, 0.26, r));
    c *= 0.75 + 0.35 * step(0.12, abs(vEye.x));
    if (abs(vEye.x) > 0.35 + 0.65 * smoothstep(0.0, 0.8, vEye.y) * smoothstep(1.06, 0.92, vEye.y)) discard;
  }
  // barred wings and flanks
  if (vEye.z < -0.1 && vEye.x < 0.05 && vEye.y < 0.52) c *= 1.0 + vEye.z * 0.6 * smoothstep(-0.2, 0.5, sin(vEye.x * 150.0 + sin(vEye.y * 90.0)));
  vec3 n = normalize(vN);
  if (dot(n, vV) < 0.0) n = -n;
  vec3 light = mix(uGroundCol, uSkyCol, n.y * 0.5 + 0.5) * 1.9 + uSunCol * max(dot(n, uSunDir), 0.0);
  float sheen = pow(1.0 - max(dot(n, vV), 0.0), 2.0);
  c = c * light + c * sheen * uSkyCol * 1.4;
  gl_FragColor = vec4(mix(c, uFogCol, vFog), 1.0);
  ${GLSL_OUT}
}`;

function geometry(): THREE.InstancedBufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const part: number[] = [];
  const idx: number[] = [];
  /** rings of [x, y, z, radius a, radius b], swept roughly along the path between them */
  const tube = (rings: number[][], sides: number, id: number, ks: number[], kind = 0, side = 0, upright = false) => {
    const base = pos.length / 3;
    rings.forEach(([x, y, z, a, b], r) => {
      for (let i = 0; i < sides; i++) {
        const t = (i / sides) * Math.PI * 2;
        const c = Math.cos(t);
        const s = Math.sin(t);
        pos.push(x + c * a, y + (upright ? 0 : s * b), z + (upright ? s * b : 0));
        nor.push(c, upright ? 0 : s, upright ? s : 0);
        part.push(id, ks[r], kind, side);
      }
    });
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < sides; i++) {
        const a = base + r * sides + i;
        const b = base + r * sides + ((i + 1) % sides);
        idx.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
  };
  tube([[0, 0.5, -0.36, 0, 0], [0, 0.49, -0.3, 0.05, 0.045], [0, 0.47, -0.18, 0.105, 0.095], [0, 0.455, -0.02, 0.135, 0.135], [0, 0.475, 0.12, 0.12, 0.13], [0, 0.52, 0.21, 0.08, 0.095], [0, 0.56, 0.265, 0, 0]], 10, 0, [0, 0, 0, 0, 0, 0, 0]);
  tube([[0, 0.5, 0.17, 0.085, 0.08], [0, 0.62, 0.23, 0.05, 0.05], [0, 0.78, 0.25, 0.034, 0.036], [0, 0.9, 0.26, 0.033, 0.04], [0, 0.95, 0.27, 0.036, 0.05], [0, 0.985, 0.27, 0.012, 0.02]], 7, 1, [0, 0.3, 0.65, 0.9, 1, 1.05], 0, 0, true);
  tube([[0, 0.94, 0.3, 0.016, 0.014], [0, 0.93, 0.37, 0.002, 0.002]], 4, 1, [1, 1], 1);
  const flat = (v: number[][], tris: number[]) => {
    const base = pos.length / 3;
    for (const q of v) {
      pos.push(q[0], q[1], q[2]);
      nor.push(0, 0.3, 1);
      part.push(q[3], q[4], q[5], q[6]);
    }
    for (const t of tris) idx.push(base + t);
  };
  // crest: a little fan of spatula feathers
  for (let i = -2; i <= 2; i++) flat([[0, 0.98, 0.265, 1, 1, 2, 0], [i * 0.004, 1.055 - Math.abs(i) * 0.004, 0.247 + i * 0.02, 1, 1, 2, 0], [i * 0.004, 1.055 - Math.abs(i) * 0.004, 0.259 + i * 0.02, 1, 1, 2, 0]], [0, 1, 2]);
  for (const s of [-1, 1]) {
    tube([[s * 0.06, 0.36, -0.02, 0.028, 0.03], [s * 0.06, 0.2, 0, 0.011, 0.011], [s * 0.06, 0.015, 0, 0.01, 0.01]], 5, 2, [0, 0.45, 1], 0, s, true);
    flat([[s * 0.06 - 0.03, 0.012, 0.09, 2, 1, 0, s], [s * 0.06 + 0.03, 0.012, 0.09, 2, 1, 0, s], [s * 0.06, 0.02, -0.04, 2, 1, 0, s]], [0, 1, 2]);
  }
  // the train: strips from root to tip, bent by the shader
  for (let f = 0; f < FEATHERS; f++) {
    const u = (f / (FEATHERS - 1)) * 2 - 1;
    const v: number[][] = [];
    const t: number[] = [];
    for (let k = 0; k <= 5; k++) {
      v.push([0, 0, 0, 3, u, k / 5, -1], [0, 0, 0, 3, u, k / 5, 1]);
      if (k < 5) t.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3);
    }
    flat(v, t);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 4));
  g.setIndex(idx);
  return g;
}

export class Peafowl {
  readonly mesh: THREE.Mesh;
  private pose: THREE.InstancedBufferAttribute;
  private state: THREE.InstancedBufferAttribute;
  private x = new Float32Array(COUNT);
  private z = new Float32Array(COUNT);
  private yaw = new Float32Array(COUNT);
  private goal = new Float32Array(COUNT);
  private speed = new Float32Array(COUNT);
  private left = new Float32Array(COUNT);
  private down = new Float32Array(COUNT);
  private phase = new Float32Array(COUNT);
  private here = false;
  private wait = 3;
  private fan = 0;
  private dance = 0;
  private grow = 0;
  /** seconds spent running from someone */
  private fright = 0;

  constructor(
    private game: Game,
    private sites: Sites,
  ) {
    const g = geometry();
    this.pose = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPose', this.pose);
    g.setAttribute('aState', this.state);
    g.instanceCount = COUNT;
    this.mesh = effectMesh(g, new THREE.ShaderMaterial({ uniforms: litUniforms(), vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, lights: true }), 'life_peafowl', 0);
    this.mesh.visible = false;
    game.scene.add(this.mesh);
  }

  private free(x: number, z: number): boolean {
    const g = this.game;
    if (!g.boundary.contains(x, z)) return false;
    const s = g.terrain.surfaceAt(x, z);
    if (s === 'asphalt') return false;
    const y = g.campus.heightAt(x, z);
    const hit = g.physics.raycast(x, y + 30, z, 0, -1, 0, 29.6);
    return hit === null;
  }

  /** Put the party down at (x, z) (used by the plugin and the tests). */
  place(x: number, z: number): void {
    for (let i = 0; i < COUNT; i++) {
      this.x[i] = x + (i ? Math.cos(i * 2.4) * 2.4 : 0);
      this.z[i] = z + (i ? Math.sin(i * 2.4) * 2.4 : 0);
      this.yaw[i] = this.goal[i] = Math.random() * 6.28;
      this.left[i] = Math.random() * 3;
      this.speed[i] = 0;
    }
    this.here = true;
    this.grow = 0;
    this.fan = 0;
    this.fright = 0;
    this.dance = 4 + Math.random() * 5;
  }

  update(dt: number): void {
    const g = this.game;
    const e = g.env;
    const h = e.hours;
    const p = g.player.renderPos;
    const clouds = e.cloud > 0.45 && e.rain < 0.3;
    const time = (h > 6.1 && h < 10) || (h > 15.8 && h < 18.8) || (clouds && h > 6.1 && h < 18.8);
    if (!this.here) {
      this.wait -= dt;
      if (this.wait > 0 || !time || e.rain > 0.5 || !this.sites.ready) return;
      this.wait = 1.5;
      const f = Math.random() < 0.6 ? this.sites.edge : this.sites.wood;
      const i = f.pick(p.x, p.z, 24, 62, 8);
      if (i < 0 || !this.free(f.x[i], f.z[i])) return;
      this.place(f.x[i], f.z[i]);
    }
    const far = (this.x[0] - p.x) ** 2 + (this.z[0] - p.z) ** 2;
    const leaving = far > 120 * 120 || (!time && far > 30 * 30) || this.fright > 7;
    this.grow = Math.max(0, Math.min(1, this.grow + (leaving ? -dt : dt) * 1.2));
    if (leaving && this.grow === 0) {
      this.here = false;
      this.mesh.visible = false;
      this.wait = 25 + Math.random() * 45;
      return;
    }
    this.mesh.visible = true;

    // rain clouds make him dance, if nobody crowds him
    const calm = far > 8 * 8;
    if (clouds && calm) this.dance -= dt;
    const show = clouds && calm && this.dance < 0 && this.dance > -26;
    if (this.dance < -40) this.dance = 6;
    this.fan += ((show ? 1 : 0) - this.fan) * (1 - Math.exp(-dt * 1.6));

    for (let i = 0; i < COUNT; i++) {
      const dx = this.x[i] - p.x;
      const dz = this.z[i] - p.z;
      const d2 = dx * dx + dz * dz;
      const run = d2 < 7.5 * 7.5;
      this.left[i] -= dt;
      if (run) {
        this.goal[i] = Math.atan2(dx, dz) + (i - 1) * 0.35;
        this.speed[i] = 3.1;
        this.left[i] = 1.6;
        if (i === 0) this.fright += dt;
      } else if (this.left[i] <= 0) {
        const walk = Math.random() < 0.5 && !(i === 0 && this.fan > 0.1);
        this.speed[i] = walk ? 0.42 + Math.random() * 0.25 : 0;
        this.left[i] = 1.6 + Math.random() * (walk ? 4 : 5);
        // hens stay with him
        const back = i > 0 && (this.x[i] - this.x[0]) ** 2 + (this.z[i] - this.z[0]) ** 2 > 25;
        if (walk) this.goal[i] = back ? Math.atan2(this.x[0] - this.x[i], this.z[0] - this.z[i]) : this.yaw[i] + (Math.random() - 0.5) * 2.4;
      } else if (this.speed[i] > 2) this.speed[i] = 0.5;
      if (i === 0 && this.fan > 0.1 && !run) {
        this.speed[i] = 0;
        // a slow turn on the spot
        this.goal[i] = this.yaw[i] + 0.35 * Math.sin(g.elapsed * 0.25);
      }
      if (this.speed[i] > 0) {
        const nx = this.x[i] + Math.sin(this.yaw[i]) * this.speed[i] * dt;
        const nz = this.z[i] + Math.cos(this.yaw[i]) * this.speed[i] * dt;
        // look before each stride, not every frame
        if (Math.floor(this.phase[i]) !== Math.floor(this.phase[i] + dt * (2 + this.speed[i] * 5)) && !this.free(nx + Math.sin(this.yaw[i]) * 0.7, nz + Math.cos(this.yaw[i]) * 0.7)) {
          this.goal[i] = this.yaw[i] + 1.9;
        } else {
          this.x[i] = nx;
          this.z[i] = nz;
        }
        this.phase[i] += dt * (2 + this.speed[i] * 5);
      }
      let t = this.goal[i] - this.yaw[i];
      t = Math.atan2(Math.sin(t), Math.cos(t));
      this.yaw[i] += t * (1 - Math.exp(-dt * (run ? 7 : 2.2)));
      const feed = this.speed[i] === 0 && this.left[i] > 1 && !(i === 0 && this.fan > 0.05) ? 0.92 + 0.08 * Math.sin(g.elapsed * 6 + i) : 0;
      this.down[i] += (feed - this.down[i]) * (1 - Math.exp(-dt * 3.4));
      this.pose.setXYZW(i, this.x[i], g.campus.heightAt(this.x[i], this.z[i]), this.z[i], this.yaw[i]);
      this.state.setXYZW(i, this.phase[i], this.down[i], i === 0 ? this.fan : 0, (i === 0 ? 1.12 : -0.9) * Math.max(0.011, this.grow));
    }
    this.pose.needsUpdate = true;
    this.state.needsUpdate = true;
  }
}
