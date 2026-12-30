// Every bird except the peafowl, in one draw call. One low-poly bird is bent into seven species by the vertex
// shader, which also flies it: perched, taking off, landing, in a flock, or circling on a thermal. The CPU
// only decides who sits where, and writes an instance when that changes.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { GLSL_LAMPS, GLSL_LOOK, GLSL_OUT, effectMesh, litUniforms } from '../weather/look';
import type { Sites } from './sites';

/** the numbers index the tables in the shader */
export const Sp = { crow: 0, egret: 1, babbler: 2, bulbul: 3, kite: 4, koel: 5, owlet: 6 } as const;
const LEN = [0.44, 0.52, 0.25, 0.21, 0.62, 0.43, 0.24];
const SPAN = [0.92, 0.98, 0.33, 0.3, 1.55, 0.62, 0.5];
const M = { perch: 0, leave: 1, land: 2, flock: 3, soar: 4, none: 9 };
const AWAY = 9; // seconds a bird that was scared off stays in the air before it is taken back
const COME = 5.5; // seconds a landing takes

const VERT = /* glsl */ `
${GLSL_LOOK}
${GLSL_LAMPS}
attribute vec3 aPart;   // x: 0 body 1 head 2 beak 3 tail 4 legs 5 wing; y: along the wing 0..1; z: side
attribute vec4 aHome;   // position, heading
attribute vec4 aAct;    // mode, start time, seed, flight heading
attribute vec4 aForm;   // length, span, walks on the ground or circle radius, species
uniform vec4 uFlock[2]; // position, heading
uniform vec2 uFlockOn;
uniform float uSoar;
varying vec3 vCol, vN, vV;
varying float vFog;
const vec3 BODY[7] = vec3[7](vec3(0.012, 0.012, 0.016), vec3(0.82, 0.81, 0.77), vec3(0.2, 0.15, 0.1), vec3(0.075, 0.05, 0.036), vec3(0.24, 0.085, 0.032), vec3(0.008, 0.01, 0.02), vec3(0.2, 0.15, 0.1));
const vec3 HEAD[7] = vec3[7](vec3(0.075, 0.068, 0.062), vec3(0.84, 0.82, 0.78), vec3(0.24, 0.19, 0.14), vec3(0.01, 0.01, 0.011), vec3(0.74, 0.7, 0.64), vec3(0.008, 0.01, 0.02), vec3(0.24, 0.19, 0.13));
const vec3 WING[7] = vec3[7](vec3(0.014, 0.014, 0.02), vec3(0.86, 0.85, 0.81), vec3(0.14, 0.1, 0.07), vec3(0.07, 0.05, 0.036), vec3(0.2, 0.068, 0.028), vec3(0.008, 0.011, 0.022), vec3(0.16, 0.115, 0.075));
const vec3 BEAK[7] = vec3[7](vec3(0.012), vec3(0.75, 0.4, 0.05), vec3(0.62, 0.5, 0.2), vec3(0.012), vec3(0.45, 0.44, 0.38), vec3(0.35, 0.4, 0.3), vec3(0.4, 0.4, 0.2));
// leg length, neck length, tail length, head size; shares of the body length
const vec4 MAKE[7] = vec4[7](vec4(0.2, 0.02, 0.32, 1.0), vec4(0.46, 0.34, 0.16, 0.72), vec4(0.18, 0.0, 0.44, 1.12), vec4(0.14, 0.02, 0.4, 1.12), vec4(0.1, 0.02, 0.4, 0.95), vec4(0.12, 0.0, 0.62, 0.95), vec4(0.14, -0.06, 0.16, 1.75));
const float BEAT[7] = float[7](4.2, 2.7, 9.0, 9.5, 2.4, 5.0, 6.0);
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float mode = aAct.x, seed = aAct.z;
  if (mode > 8.5) return;
  int sp = int(aForm.w + 0.5);
  vec4 make = MAKE[sp];
  float len = aForm.x, half_ = aForm.y * 0.5;
  float t = uTime + seed * 50.0;
  vec3 pos = aHome.xyz;
  float yaw = aHome.w, pitch = 0.0, bank = 0.0, air = 0.0, flap = 1.0, size = 1.0, peck = 0.0;

  if (mode < 0.5 || (mode > 1.5 && mode < 2.5) || (mode < 1.5 && uTime < aAct.y)) {
    if (aForm.z > 0.5) {
      // on the lawn: hop to a new spot now and then, peck in between
      float beat = t / (1.6 + 1.7 * seed);
      float i = floor(beat), f = fract(beat);
      vec2 a = h31(i * 1.7 + seed * 91.0).xy - 0.5, b = h31((i + 1.0) * 1.7 + seed * 91.0).xy - 0.5;
      float go = smoothstep(0.62, 0.95, f);
      pos.xz += mix(a, b, go) * 1.5;
      pos.y += abs(sin(go * 9.42)) * len * 0.22 * step(0.001, go * (1.0 - go));
      vec2 h = b - a;
      yaw = atan(h.x, h.y);
      peck = smoothstep(0.1, 0.16, f) * smoothstep(0.5, 0.42, f) * step(0.35, fract(seed * 7.0 + i * 0.37)) * (0.6 + 0.4 * sin(t * 13.0));
    } else yaw += (h11(floor(t * 0.13) + seed * 17.0) - 0.5) * 1.6;
  }
  if (mode > 0.5 && mode < 2.5 && uTime >= aAct.y) {
    float s = uTime - aAct.y;
    float dir = aAct.w;
    if (mode > 1.5) s = max(0.0, ${COME.toFixed(1)} - s);
    float climb = s * s / (s + 1.1);
    float v = sp == 1 ? 7.0 : 9.0;
    vec3 way = vec3(sin(dir), 0.0, cos(dir));
    float out_ = mode > 1.5 ? -1.0 : 1.0;
    pos += way * climb * v * out_;
    pos.y += climb * (1.7 + 0.9 * seed) + sin(s * 1.3 + seed * 6.0) * 0.4 * smoothstep(0.5, 3.0, s);
    air = smoothstep(0.0, 0.22, s);
    yaw = mix(yaw, dir, step(0.02, s));
    pitch = (mode > 1.5 ? -0.12 : 0.34 * exp(-s * 0.5)) * air;
    // braking wings just before it touches down
    if (mode > 1.5) pitch += 0.7 * smoothstep(1.2, 0.2, s) * air;
    flap = mode > 1.5 && s > 2.0 ? step(0.35, fract(s * 0.4 + seed)) : 1.0;
    bank = sin(s * 0.9 + seed * 9.0) * 0.2 * air;
    size = mode < 1.5 ? 1.0 - smoothstep(${(AWAY - 1.6).toFixed(1)}, ${AWAY.toFixed(1)}, s) : 1.0 - smoothstep(${(COME - 0.8).toFixed(1)}, ${COME.toFixed(1)}, s);
  } else if (mode > 2.5 && mode < 3.5) {
    int g = int(aForm.z + 0.5);
    vec4 fl = uFlock[g];
    if (uFlockOn[g] < 0.001) return;
    vec3 o = aHome.xyz;
    o.x += sin(uTime * 0.31 + seed * 20.0) * 0.8 + sin(uTime * 0.11 + o.z * 0.2) * 1.6;
    o.y += sin(uTime * 0.43 + seed * 33.0) * 0.7;
    o.z += sin(uTime * 0.23 + seed * 11.0) * 0.9;
    float c = cos(fl.w), s = sin(fl.w);
    pos = fl.xyz + vec3(c * o.x + s * o.z, o.y, -s * o.x + c * o.z);
    yaw = fl.w + sin(uTime * 0.31 + seed * 20.0) * 0.07;
    air = 1.0;
    flap = smoothstep(0.1, 0.25, fract(uTime * 0.13 + seed));
    size = uFlockOn[g];
  } else if (mode > 3.5) {
    // thermals: slow circles, wings held still
    if (uSoar < 0.01) return;
    float w = 0.2 + 0.07 * seed;
    float a = uTime * w * (seed > 0.5 ? 1.0 : -1.0) + seed * 40.0;
    float r = aForm.z * (0.85 + 0.15 * sin(uTime * 0.05 + seed * 9.0));
    pos += vec3(cos(a) * r, sin(uTime * 0.037 + seed * 12.0) * 9.0, sin(a) * r);
    yaw = seed > 0.5 ? -a : -a + 3.14159;
    bank = seed > 0.5 ? -0.42 : 0.42;
    air = 1.0;
    flap = step(0.93, fract(uTime * 0.045 + seed * 5.0));
    size = uSoar;
  }

  vec3 toCam = cameraPosition - pos;
  float d = length(toCam);
  if (d > 900.0) return;
  float part = aPart.x;
  vec3 p = position;
  vec3 n = normal;
  float fold = 1.0 - air;

  if (part > 4.5) {
    // wing: folded along the back, or spread and beating
    float k = aPart.y, side = aPart.z;
    float beat = uTime * BEAT[sp] * 6.283 + seed * 40.0;
    float up = sin(beat) * 0.62 * flap + mix(0.13, 0.05, flap);
    float tip = sin(beat - 0.9) * 0.5 * flap;
    float a1 = up, a2 = up + tip;
    float x1 = min(k, 0.45), x2 = max(k - 0.45, 0.0);
    vec3 open = vec3(side * (0.05 * len + half_ * (x1 * cos(a1) + x2 * cos(a2))), half_ * (x1 * sin(a1) + x2 * sin(a2)) + 0.06 * len, 0.0);
    float chord = half_ * mix(0.42, 0.36, k) * (k > 0.9 ? 0.45 : 1.0);
    open.z = 0.14 * len + p.z * chord - (k > 0.9 ? half_ * 0.12 : 0.0) + (k > 0.3 && k < 0.6 ? half_ * 0.06 : 0.0);
    vec3 shut = vec3(side * len * (0.14 - 0.07 * k), len * (0.1 - 0.09 * k + p.z * 0.06), len * (0.18 - 0.62 * k + p.z * 0.05));
    p = mix(shut, open, air);
    n = normalize(mix(vec3(side, 0.35, 0.0), vec3(-sin(a1) * side, 1.0, 0.05), air));
  } else {
    if (part > 2.5 && part < 3.5) {
      p.z = -0.36 - (0.5 - p.z) * make.z;
      p.x *= sp == 4 ? 1.7 : 1.0;
      if (sp == 4 && abs(position.x) < 0.02) p.z += 0.09; // the notch
      p.y += fold * (0.36 + p.z) * 0.35;
    }
    if (part > 0.5 && part < 2.5) {
      float neck = make.y * mix(0.3, 1.0, fold);
      p = vec3(0.0, 0.13, 0.36) + (p - vec3(0.0, 0.13, 0.36)) * make.w;
      p += vec3(0.0, neck * fold, neck * mix(1.0, 0.35, fold));
      // quick looks from side to side; down to the grass when it pecks
      float turn = (h11(floor(t * 1.3) + seed * 3.0) - 0.5) * 1.5 * fold * (1.0 - peck);
      p.xz = rot(-turn) * (p.xz - vec2(0.0, 0.3)) + vec2(0.0, 0.3);
      p.yz -= vec2(0.36 + make.x * 0.7 + neck, -0.12) * peck;
      if (sp == 1 && part > 1.5) p.z += (position.z - 0.42) * 1.1;
      if (sp == 6 && part > 1.5) p.z -= 0.1;
    }
    if (part > 3.5) {
      p.y = -0.1 + p.y * (make.x + 0.06);
      // legs trail behind an egret in flight and vanish on the others
      vec3 back = vec3(p.x * 0.5, -0.06, -0.3 + (p.y + 0.1) * 1.1);
      p = mix(p, sp == 1 ? back : vec3(0.0, 0.0, -0.1), air);
    }
    p *= len;
  }
  // a neck for the long-necked: body vertices near the shoulders stretch up to meet the head
  if (part < 0.5 && position.z > 0.3) p += vec3(0.0, make.y * fold * 0.85, make.y * mix(0.6, 0.2, fold)) * len;
  float stand = fold * (make.x + 0.1) * len;
  // perched birds sit up a little
  float sit = fold * (sp == 1 ? 0.35 : sp == 6 ? 0.75 : 0.28) * (1.0 - peck);
  float pt = pitch + sit * (part > 3.5 && part < 4.5 ? 0.0 : 1.0);
  p.zy = rot(-pt) * p.zy; n.zy = rot(-pt) * n.zy;
  p.xy = rot(bank) * p.xy; n.xy = rot(bank) * n.xy;
  float cy = cos(yaw), sy = sin(yaw);
  p = vec3(cy * p.x + sy * p.z, p.y, -sy * p.x + cy * p.z);
  n = vec3(cy * n.x + sy * n.z, n.y, -sy * n.x + cy * n.z);
  pos.y += stand;

  vec4 mv = viewMatrix * vec4(pos + p * size, 1.0);
  gl_Position = projectionMatrix * mv;
  vec3 c = part < 0.5 ? BODY[sp] : part < 1.5 ? HEAD[sp] : part < 2.5 ? BEAK[sp] : part < 3.5 ? WING[sp] : part < 4.5 ? (sp == 1 ? vec3(0.02) : BEAK[sp] * 0.6) : WING[sp];
  if (sp == 0 && part < 0.5 && position.z > 0.2) c = vec3(0.075, 0.068, 0.062);        // the grey collar of a house crow
  if (sp == 3 && part < 0.5 && position.z < -0.3 && position.y < 0.0) c = vec3(0.5, 0.02, 0.015); // red vent
  if (sp == 4 && part < 0.5 && position.z > 0.15) c = HEAD[4];
  if (sp == 4 && part > 4.5 && aPart.y > 0.9) c = vec3(0.02);
  if (sp == 6 && part < 1.5) c *= 0.75 + 0.6 * step(0.5, fract(position.x * 37.0 + position.y * 23.0));
  vN = n;
  vV = toCam / d;
  vCol = c + 0.0;
  vCol += c * lampLight(mv.xyz) * 0.5;
  vFog = fogAt(d);
}`;

const FRAG = /* glsl */ `
uniform vec3 uFogCol, uSunDir, uSunCol, uSkyCol, uGroundCol;
varying vec3 vCol, vN, vV;
varying float vFog;
void main() {
  vec3 n = normalize(vN);
  if (dot(n, vV) < 0.0) n = -n;
  float s = dot(n, uSunDir);
  vec3 light = mix(uGroundCol, uSkyCol, n.y * 0.5 + 0.5) * 1.9 + uSunCol * (max(s, 0.0) + 0.18 * max(-s, 0.0));
  gl_FragColor = vec4(mix(vCol * light, uFogCol, vFog), 1.0);
  ${GLSL_OUT}
}`;

/** One bird, beak towards +z, body length 1. */
function birdGeometry(): THREE.InstancedBufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const part: number[] = [];
  const idx: number[] = [];
  /** a tube through rings of [z, y, half width, half height] */
  const tube = (rings: number[][], sides: number, id: number) => {
    const base = pos.length / 3;
    for (const [z, y, w, h] of rings) {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        pos.push(Math.cos(a) * w, y + Math.sin(a) * h, z);
        nor.push(Math.cos(a), Math.sin(a), 0);
        part.push(id, 0, 0);
      }
    }
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < sides; i++) {
        const a = base + r * sides + i;
        const b = base + r * sides + ((i + 1) % sides);
        idx.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
  };
  tube([[-0.42, 0.03, 0.02, 0.02], [-0.22, 0, 0.12, 0.11], [0.02, 0, 0.17, 0.155], [0.22, 0.04, 0.13, 0.13], [0.36, 0.12, 0.075, 0.08]], 6, 0);
  tube([[0.28, 0.12, 0.05, 0.05], [0.36, 0.15, 0.095, 0.095], [0.45, 0.14, 0.075, 0.075], [0.5, 0.125, 0.03, 0.03]], 6, 1);
  tube([[0.45, 0.135, 0.032, 0.03], [0.6, 0.11, 0.004, 0.004]], 4, 2);
  const flat = (v: number[][], tris: number[], id: number, n: number[]) => {
    const base = pos.length / 3;
    for (const [x, y, z, k = 0, s = 0] of v) {
      pos.push(x, y, z);
      nor.push(n[0], n[1], n[2]);
      part.push(id, k, s);
    }
    for (const t of tris) idx.push(base + t);
  };
  // tail: z runs from 0.5 at the root to -0.5 at the end, stretched by the species
  flat([[-0.05, 0.03, 0.5], [0, 0.04, 0.5], [0.05, 0.03, 0.5], [-0.11, 0.02, -0.5], [0, 0.03, -0.5], [0.11, 0.02, -0.5]], [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5], 3, [0, 1, 0]);
  // legs: y from 0 at the body to -1 at the ground
  for (const s of [-1, 1]) flat([[s * 0.05 - 0.012, 0, 0], [s * 0.05 + 0.012, 0, 0], [s * 0.06 + 0.012, -1, 0.02], [s * 0.06 - 0.012, -1, 0.02], [s * 0.06, -1, 0.12]], [0, 2, 1, 0, 3, 2, 3, 4, 2], 4, [0, 0, 1]);
  // wings: three stations, leading and trailing edge in z
  for (const s of [-1, 1]) flat([[0, 0, 0.5, 0, s], [0, 0, -0.5, 0, s], [0, 0, 0.5, 0.45, s], [0, 0, -0.5, 0.45, s], [0, 0, 0.3, 0.75, s], [0, 0, -0.55, 0.75, s], [0, 0, 0.25, 1, s], [0, 0, -0.5, 1, s]], [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6, 6, 5, 7], 5, [0, 1, 0]);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 3));
  g.setIndex(idx);
  return g;
}

type Where = 'lawn' | 'food' | 'roof';
interface Party {
  sp: number;
  first: number;
  count: number;
  where: Where;
  /** how close the player may come */
  shy: number;
  night: boolean;
  spread: number;
  sound: string | null;
  x: number;
  y: number;
  z: number;
  here: boolean;
  wait: number;
}
interface Skein {
  on: number;
  live: boolean;
  x: number;
  y: number;
  z: number;
  h: number;
  left: number;
  wait: number;
}

const FOOD = ['a_mess', 'c_mess', 'd_mess', 'gaza', 'food_king', 'ice_n_spice', 'red_chillies', 'subspot', 'dominos', 'shopping_complex'];
/** thermals: over the sports fields, the south wood, the academic block and the open ground in the east */
const THERMALS = [[-150, -250, 34], [-40, -205, 26], [110, 235, 30], [250, -130, 38], [420, 40, 32]];

export class Birds {
  readonly mesh: THREE.Mesh;
  /** birds sitting where they can be seen right now */
  seated = 0;
  private home: THREE.InstancedBufferAttribute;
  private act: THREE.InstancedBufferAttribute;
  private form: THREE.InstancedBufferAttribute;
  private parties: Party[] = [];
  private skeins: Skein[] = [];
  private flock = [new THREE.Vector4(), new THREE.Vector4()];
  private flockOn = new THREE.Vector2();
  private u: Record<string, THREE.IUniform>;
  private tick = 0;
  private turn = 0;
  private call = 5;
  private dirty = false;
  private sound = { name: '', x: 0, y: 0, z: 0, volume: 1 };

  constructor(
    private game: Game,
    private sites: Sites,
  ) {
    const low = game.quality.tier === 'low';
    const k = { low: 0, medium: 0.7, high: 1, ultra: 1.2 }[game.quality.tier];
    const n = (v: number) => Math.max(1, Math.round(v * k));
    let first = 0;
    const party = (sp: number, count: number, where: Where, shy: number, spread: number, sound: string | null, night = false) => {
      this.parties.push({ sp, first, count, where, shy, night, spread, sound, x: 0, y: 0, z: 0, here: false, wait: first * 0.05 });
      first += count;
    };
    if (low) {
      party(Sp.crow, 3, 'food', 5.5, 4, 'crow');
      party(Sp.egret, 3, 'lawn', 9, 5, null);
    } else {
      party(Sp.crow, n(5), 'food', 5.5, 4.5, 'crow');
      party(Sp.babbler, n(7), 'lawn', 6.5, 1.8, 'bird_chirp'); // always seven together
      party(Sp.egret, n(5), 'lawn', 9, 6, null);
      party(Sp.crow, n(3), 'roof', 8, 1.4, 'crow');
      party(Sp.bulbul, n(3), 'roof', 7, 0.8, 'bird_chirp');
      party(Sp.koel, 1, 'roof', 9, 1, 'koel');
      party(Sp.owlet, 2, 'roof', 7, 0.45, null, true);
    }
    const perFlock = low ? 8 : n(19);
    const flocks = low ? 1 : 2;
    const kites = low ? 2 : THERMALS.length;
    const total = first + perFlock * flocks + kites;

    const geo = birdGeometry();
    const attr = () => new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aHome', (this.home = attr()));
    geo.setAttribute('aAct', (this.act = attr()));
    geo.setAttribute('aForm', (this.form = attr()));
    geo.instanceCount = total;
    for (let i = 0; i < first; i++) this.act.setXYZW(i, M.none, 0, Math.random(), 0);
    for (const p of this.parties) for (let i = 0; i < p.count; i++) this.form.setXYZW(p.first + i, LEN[p.sp] * (0.92 + Math.random() * 0.16), SPAN[p.sp], p.where === 'roof' ? 0 : 1, p.sp);
    let i = first;
    for (let g = 0; g < flocks; g++) {
      this.skeins.push({ on: 0, live: false, x: 0, y: 0, z: 0, h: 0, left: 0, wait: 4 + g * 17 });
      for (let b = 0; b < perFlock; b++, i++) {
        // a loose V with one long arm, the way egrets go home
        const arm = b % 3 === 0 ? -1 : 1;
        const back = arm > 0 ? Math.ceil((b * 2) / 3) : Math.ceil(b / 3);
        this.home.setXYZW(i, arm * back * (1.5 + Math.random() * 0.5), (Math.random() - 0.5) * 1.6 + back * 0.12, -back * (1.7 + Math.random() * 0.7), 0);
        this.act.setXYZW(i, M.flock, 0, Math.random(), 0);
        this.form.setXYZW(i, LEN[Sp.egret], SPAN[Sp.egret], g, Sp.egret);
      }
    }
    for (let c = 0; c < kites; c++, i++) {
      const [x, z, r] = THERMALS[c];
      this.home.setXYZW(i, x, game.campus.heightAt(x, z) + 52 + 16 * (c % 3), z, 0);
      this.act.setXYZW(i, M.soar, 0, (c * 0.618 + 0.13) % 1, 0);
      this.form.setXYZW(i, LEN[Sp.kite], SPAN[Sp.kite], r, Sp.kite);
    }

    this.u = litUniforms({ uFlock: { value: this.flock }, uFlockOn: { value: this.flockOn }, uSoar: { value: 0 } });
    this.mesh = effectMesh(geo, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, lights: true }), 'life_birds', 0);
    game.scene.add(this.mesh);
  }

  /** Send a skein over now, passing `side` metres beside the player (also used by the tests). */
  fly(side = (Math.random() - 0.5) * 120, high = 34 + Math.random() * 26, lead = 330): void {
    const s = this.skeins.find((k) => !k.live) ?? this.skeins[0];
    const p = this.game.player.renderPos;
    // home to the river mangroves in the north at dusk, out to the fields in the south-east at dawn
    s.h = (this.game.env.hours > 12 ? 2.75 : -0.45) + (Math.random() - 0.5) * 0.5;
    const fx = Math.sin(s.h);
    const fz = Math.cos(s.h);
    s.x = p.x - fx * lead + fz * side;
    s.z = p.z - fz * lead - fx * side;
    s.y = this.game.campus.heightAt(p.x, p.z) + high;
    s.left = lead + 480;
    s.live = true;
  }

  update(dt: number): void {
    const g = this.game;
    const e = g.env;
    const h = e.hours;
    const S = THREE.MathUtils.smoothstep;

    // ---- skeins at dawn and dusk
    const commute = (h > 5.8 && h < 7.9) || (h > 17.3 && h < 19.05);
    for (let i = 0; i < this.skeins.length; i++) {
      const s = this.skeins[i];
      if (s.live) {
        const v = 10.5 * dt;
        s.x += Math.sin(s.h) * v;
        s.z += Math.cos(s.h) * v;
        s.left -= v;
        s.on = Math.min(1, s.on + dt * 0.6);
        if (s.left < 40) s.on = Math.min(s.on, Math.max(0, s.left / 40));
        if (s.left <= 0) {
          s.live = false;
          s.on = 0;
          s.wait = 14 + Math.random() * 26;
        }
        this.flock[i].set(s.x, s.y, s.z, s.h);
      } else if (commute && e.rain < 0.25) {
        s.wait -= dt;
        if (s.wait <= 0) this.fly();
      }
      if (i === 0) this.flockOn.x = s.on;
      else this.flockOn.y = s.on;
    }
    this.u.uSoar.value = S(h, 9.2, 10.2) * (1 - S(h, 16.2, 17.2)) * (1 - S(e.rain, 0.02, 0.2));

    // ---- everyone who sits somewhere
    this.tick -= dt;
    if (this.tick > 0 || !this.sites.ready) return;
    this.tick = 0.12;
    this.dirty = false;
    let seated = 0;
    const p = g.player.renderPos;
    const now = g.elapsed;
    const rush = 1 + Math.min(1, g.player.speed / 6) * 0.6;
    for (let k = 0; k < this.parties.length; k++) {
      const q = this.parties[k];
      const time = q.night ? e.night > 0.75 : h > 6 && h < 18.75;
      if (!q.here) {
        q.wait -= 0.12;
        if (q.wait <= 0 && time && e.rain < 0.35 && k === this.turn % this.parties.length) q.wait = this.settle(q) ? 0 : 0.3;
        continue;
      }
      let gone = 0;
      let startled = false;
      const leave = !time || e.rain > 0.5;
      for (let i = q.first; i < q.first + q.count; i++) {
        const mode = this.act.getX(i);
        const t0 = this.act.getY(i);
        if (mode === M.none || (mode === M.leave && now - t0 > AWAY)) {
          gone++;
          continue;
        }
        if (mode === M.leave) continue;
        seated++;
        const dx = this.home.getX(i) - p.x;
        const dy = this.home.getY(i) - p.y - 1;
        const dz = this.home.getZ(i) - p.z;
        const near = dx * dx + dy * dy * 0.6 + dz * dz;
        const r = q.shy * rush;
        if (near < r * r || (leave && Math.random() < 0.04)) {
          if (mode === M.land && now - t0 < COME * 0.8) continue;
          startled = startled || near < r * r;
          this.leave(i, Math.atan2(dx, dz) + (Math.random() - 0.5) * 1.1, now + Math.random() * 0.3);
        }
      }
      if (startled) {
        this.emit('wings', q.first, Math.min(1, 0.45 + q.count * 0.08));
        // the others notice
        for (let i = q.first; i < q.first + q.count; i++) {
          if (this.act.getX(i) === M.perch && Math.random() < 0.75) this.leave(i, Math.atan2(this.home.getX(i) - p.x, this.home.getZ(i) - p.z) + (Math.random() - 0.5) * 1.3, now + 0.15 + Math.random() * 0.8);
        }
      }
      const far = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
      if (gone === q.count || far > 150 * 150) {
        q.here = false;
        q.wait = gone === q.count ? 5 + Math.random() * 9 : 0.4;
        for (let i = q.first; i < q.first + q.count; i++) this.act.setX(i, M.none);
        this.dirty = true;
      }
    }
    this.turn++;
    this.seated = seated;

    // ---- a call now and then, from a bird that is really there
    this.call -= 0.12;
    if (this.call <= 0) {
      this.call = 1.2;
      const q = this.parties[Math.floor(Math.random() * this.parties.length)];
      const i = q.first + Math.floor(Math.random() * q.count);
      const m = this.act.getX(i);
      if (q.here && q.sound && (m === M.perch || m === M.land) && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 75 * 75) {
        this.emit(q.sound, i, 0.8);
        this.call = (h < 8.5 ? 6 : 10) + Math.random() * 12;
      }
    }
    if (this.dirty) {
      this.home.needsUpdate = true;
      this.act.needsUpdate = true;
    }
  }

  private leave(i: number, dir: number, at: number): void {
    this.act.setX(i, M.leave);
    this.act.setY(i, at);
    this.act.setW(i, dir);
    this.dirty = true;
  }

  private emit(name: string, i: number, volume: number): void {
    const s = this.sound;
    s.name = name;
    s.x = this.home.getX(i);
    s.y = this.home.getY(i);
    s.z = this.home.getZ(i);
    s.volume = volume;
    this.game.events.emitAny('sfx', s);
  }

  /** Bring a party down somewhere near the player but not on top of them. */
  private settle(q: Party): boolean {
    const g = this.game;
    const p = g.player.renderPos;
    let x = 0;
    let z = 0;
    let a = 0;
    if (q.where === 'food') {
      let best = 120 * 120;
      let found = false;
      for (const id of FOOD) {
        const f = g.places.get(id);
        if (!f) continue;
        const d = (f.x - p.x) ** 2 + (f.z - p.z) ** 2;
        if (d < best) {
          best = d;
          x = f.x;
          z = f.z;
          a = Math.min(f.radius ?? 8, 34);
          found = true;
        }
      }
      if (!found) return false;
      const w = Math.random() * Math.PI * 2;
      x += Math.cos(w) * (a + 3 + Math.random() * 7);
      z += Math.sin(w) * (a + 3 + Math.random() * 7);
      if ((x - p.x) ** 2 + (z - p.z) ** 2 < 100) return false;
      // on bare ground, where the scraps are, not in the flower beds
      const s = g.terrain.surfaceAt(x, z);
      if (s === 'grass' || s === 'soil') return false;
    } else {
      const f = q.where === 'roof' ? this.sites.roof : q.sp === Sp.egret ? this.sites.lawn : this.sites.edge;
      const i = f.pick(p.x, p.z, q.where === 'roof' ? 12 : 16, q.sp === Sp.egret ? 85 : 60);
      if (i < 0) return false;
      x = f.x[i];
      z = f.z[i];
      a = f.a[i];
    }
    const ground = g.campus.heightAt(x, z);
    const top = this.top(x, z);
    if (q.where === 'roof' ? top < ground + 2.2 : top > ground + 0.35) return false;
    q.x = x;
    q.y = top;
    q.z = z;
    q.here = true;
    const now = g.elapsed;
    const from = Math.random() * Math.PI * 2;
    for (let n = 0; n < q.count; n++) {
      const i = q.first + n;
      let bx = x;
      let bz = z;
      if (q.where === 'roof') {
        const s = (n - (q.count - 1) / 2) * q.spread * (0.7 + Math.random() * 0.6);
        bx += Math.sin(a) * s;
        bz += Math.cos(a) * s;
      } else {
        const r = Math.sqrt(Math.random()) * q.spread;
        const w = Math.random() * Math.PI * 2;
        bx += Math.cos(w) * r;
        bz += Math.sin(w) * r;
      }
      const by = this.top(bx, bz);
      const ok = Math.abs(by - top) < 0.7;
      this.home.setXYZW(i, bx, by + (q.where === 'roof' ? 0.02 : 0.01), bz, q.where === 'roof' ? a + Math.PI / 2 + (Math.random() - 0.5) * 0.8 : Math.random() * 6.28);
      this.act.setXYZW(i, ok ? M.land : M.none, now + Math.random() * 1.6, Math.random(), from + (Math.random() - 0.5) * 0.4);
    }
    this.dirty = true;
    return true;
  }

  private top(x: number, z: number): number {
    const g = this.game.campus.heightAt(x, z);
    const hit = this.game.physics.raycast(x, g + 45, z, 0, -1, 0, 44.9);
    return hit ? Math.max(g, g + 45 - hit.toi) : g;
  }
}
