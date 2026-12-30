// The machine: an Indian roadster built in code (no download). Black enamel gone dull, chrome that has seen
// ten monsoons, a sprung brown saddle, a carrier, a full chain case, rod brakes, a bell and the back stand.
// Six parts, each one merged geometry with vertex colours on one shared material, so that every cycle on
// campus is one instanced draw per part: frame, fork (with handlebar and front mudguard), wheel, crank, pedal, stand.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as S from './spec';

type V3 = [number, number, number];

const ENAMEL = 0x0b0b0d;
const ENAMEL_WORN = 0x17130f;
const CHROME = 0x9a9c9e;
const CHROME_DULL = 0x6f6a62;
const RUST = 0x5b3320;
const RUBBER = 0x101011;
const TYRE = 0x161616;
const LEATHER = 0x4a2c18;
const STEEL = 0x3b3c40;

const Y = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3(1, 1, 1);
const _c = new THREE.Color();
const _c2 = new THREE.Color();

/** a cheap repeatable noise in 0..1 */
function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

class Kit {
  private list: THREE.BufferGeometry[] = [];

  /** Add a geometry with one colour; `wear` mixes in dull patches so nothing looks new. */
  add(g: THREE.BufferGeometry, color: number, m?: THREE.Matrix4, wear = 0.35, wornTo = RUST): void {
    if (m) g.applyMatrix4(m);
    if (g.index === null) g.setIndex([...Array(g.attributes.position.count).keys()]);
    g.deleteAttribute('uv');
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    _c.setHex(color);
    _c2.setHex(wornTo);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // patches a hand wide, more of them low down where the mud goes
      const patch = hash(Math.round(x * 9), Math.round(y * 9), Math.round(z * 9));
      const k = wear * Math.max(0, patch - 0.55) * 2.2 * (y < 0.45 ? 1.3 : 0.8);
      const shade = 0.86 + 0.28 * hash(x * 31, y * 31, z * 31);
      col[i * 3] = (_c.r + (_c2.r - _c.r) * k) * shade;
      col[i * 3 + 1] = (_c.g + (_c2.g - _c.g) * k) * shade;
      col[i * 3 + 2] = (_c.b + (_c2.b - _c.b) * k) * shade;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.list.push(g);
  }

  tube(a: V3, b: V3, r: number, color: number, sides = 8, caps = false, r2 = r, wear = 0.35): void {
    _a.set(...a);
    _b.set(...b);
    const len = _a.distanceTo(_b);
    const g = new THREE.CylinderGeometry(r2, r, len, sides, 1, !caps);
    _q.setFromUnitVectors(Y, _b.clone().sub(_a).normalize());
    _m.compose(_a.clone().add(_b).multiplyScalar(0.5), _q, _s);
    this.add(g, color, _m, wear);
  }

  /** a run of tubes through points */
  pipe(pts: V3[], r: number, color: number, sides = 8, wear = 0.35): void {
    for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, color, sides, false, r, wear);
  }

  box(c: V3, size: V3, color: number, rotX = 0, wear = 0.35): void {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
    _m.compose(_a.set(...c), _q.setFromAxisAngle(_b.set(1, 0, 0), rotX), _s);
    this.add(g, color, _m, wear);
  }

  /** a disc or drum whose axis lies along x */
  drum(c: V3, r: number, width: number, color: number, sides = 12, wear = 0.35): void {
    const g = new THREE.CylinderGeometry(r, r, width, sides);
    _m.compose(_a.set(...c), _q.setFromAxisAngle(_b.set(0, 0, 1), Math.PI / 2), _s);
    this.add(g, color, _m, wear);
  }

  ball(c: V3, r: V3, color: number, w = 8, h = 6, wear = 0.2): THREE.BufferGeometry {
    const g = new THREE.SphereGeometry(1, w, h);
    g.scale(r[0], r[1], r[2]);
    g.translate(c[0], c[1], c[2]);
    this.add(g, color, undefined, wear);
    return g;
  }

  /** a ring in the y-z plane around (cy, cz) */
  ring(cy: number, cz: number, radius: number, tube: number, color: number, radial = 6, around = 32, x = 0, wear = 0.3): void {
    const g = new THREE.TorusGeometry(radius, tube, radial, around);
    g.rotateY(Math.PI / 2);
    g.translate(x, cy, cz);
    this.add(g, color, undefined, wear);
  }

  /**
   * A mudguard: a shallow channel that follows the wheel from angle a0 to a1 (radians from straight ahead,
   * going up and over), `gap` above the tyre.
   */
  guard(cy: number, cz: number, a0: number, a1: number, color: number, gap = 0.028, half = 0.03): void {
    const n = 16;
    const r = S.WHEEL_R + gap;
    const pos: number[] = [];
    const idx: number[] = [];
    // cross-section: skirt, shoulder, crown, shoulder, skirt
    const prof: [number, number][] = [[-half, -0.02], [-half * 0.85, -0.004], [0, 0.004], [half * 0.85, -0.004], [half, -0.02]];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      for (const [x, dr] of prof) pos.push(x, cy + Math.sin(a) * (r + dr), cz + Math.cos(a) * (r + dr));
    }
    const w = prof.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < w - 1; j++) {
        const p = i * w + j;
        idx.push(p, p + w, p + 1, p + 1, p + w, p + w + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.add(g, color, undefined, 0.5);
  }

  build(name: string): THREE.BufferGeometry {
    const g = mergeGeometries(this.list, false)!;
    for (const p of this.list) p.dispose();
    g.name = name;
    g.computeBoundingSphere();
    S.stats.triangles += g.index!.count / 3 * (name === 'cycle_wheel' || name === 'cycle_pedal' ? 2 : 1);
    return g;
  }
}

export interface CycleParts {
  frame: THREE.BufferGeometry;
  fork: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  crank: THREE.BufferGeometry;
  pedal: THREE.BufferGeometry;
  stand: THREE.BufferGeometry;
}

/** frame: everything that does not move on the cycle. Bike frame (see spec.ts). */
function frame(): THREE.BufferGeometry {
  const k = new Kit();
  const bb: V3 = [0, S.BB_Y, S.BB_Z];
  const cluster: V3 = [0, 0.86, -0.26];
  const headLo: V3 = [0, S.HEAD_B_Y, S.HEAD_B_Z];
  const headHi: V3 = [0, S.HEAD_T_Y, S.HEAD_T_Z];
  k.tube(bb, cluster, 0.0165, ENAMEL);
  k.tube(cluster, [0, 0.925, -0.282], 0.012, CHROME_DULL, 6);
  k.tube([0, 0.855, -0.257], [0, 0.915, 0.317], 0.0155, ENAMEL);
  k.tube([0, 0.775, 0.376], bb, 0.0175, ENAMEL);
  k.tube(headLo, headHi, 0.021, ENAMEL, 8, true);
  k.drum(bb, 0.026, 0.075, ENAMEL_WORN, 8);
  for (const s of [-1, 1]) {
    k.tube([s * 0.036, S.BB_Y, S.BB_Z], [s * 0.062, S.WHEEL_R, S.AXLE_R], 0.0105, ENAMEL, 6);
    k.tube([s * 0.022, 0.845, -0.262], [s * 0.062, S.WHEEL_R, S.AXLE_R], 0.009, ENAMEL, 6);
    // carrier: rails, and the stays down to the axle
    k.tube([s * 0.07, 0.765, -0.4], [s * 0.07, 0.765, -0.98], 0.0065, STEEL, 5);
    k.tube([s * 0.07, 0.765, -0.9], [s * 0.066, S.WHEEL_R, S.AXLE_R], 0.0055, STEEL, 5);
    k.tube([s * 0.07, 0.765, -0.4], [s * 0.022, 0.8, -0.275], 0.0055, STEEL, 5);
    // mudguard stays
    k.tube([s * 0.03, S.WHEEL_R + 0.37 * Math.sin(2.75), S.AXLE_R + 0.37 * Math.cos(2.75)], [s * 0.064, S.WHEEL_R, S.AXLE_R], 0.003, CHROME_DULL, 3);
    // saddle springs
    k.tube([s * 0.055, 0.875, -0.395], [s * 0.055, 0.925, -0.395], 0.016, CHROME_DULL, 6, true);
  }
  for (const z of [-0.4, -0.59, -0.78, -0.98]) k.tube([-0.07, 0.765, z], [0.07, 0.765, z], 0.0055, STEEL, 5);
  // the spring clip that holds a bag down, and the cloth somebody tied there years ago
  k.box([0, 0.78, -0.53], [0.1, 0.008, 0.26], STEEL, -0.07);
  k.box([0.05, 0.775, -0.93], [0.05, 0.02, 0.07], 0x8a2f25, 0, 0.1);
  k.guard(S.WHEEL_R, S.AXLE_R, 0.28, 3.62, ENAMEL);
  // rear reflector and the white tail patch
  k.box([0, S.WHEEL_R + 0.375 * Math.sin(3.4), S.AXLE_R + 0.375 * Math.cos(3.4) - 0.004], [0.04, 0.05, 0.012], 0xa81b14, -0.3, 0);
  k.box([0, S.WHEEL_R + 0.376 * Math.sin(3.56), S.AXLE_R + 0.376 * Math.cos(3.56)], [0.056, 0.07, 0.006], 0xb9b4a6, -0.45, 0.2);
  // chain case on the right (-x): a long box, the round cover over the chainring, the nose at the back sprocket
  k.box([-0.062, 0.312, -0.31], [0.016, 0.115, 0.47], ENAMEL_WORN, 0.135, 0.6);
  k.drum([-0.064, S.BB_Y, S.BB_Z], 0.118, 0.018, ENAMEL_WORN, 14, 0.6);
  k.drum([-0.064, S.WHEEL_R, S.AXLE_R], 0.062, 0.018, ENAMEL_WORN, 10, 0.6);
  // saddle: wide at the back, a nose in front
  const sad = new THREE.SphereGeometry(1, 10, 6);
  const sp = sad.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const z = sp.getZ(i);
    const t = (1 - z) / 2; // 0 nose .. 1 back
    sp.setX(i, sp.getX(i) * (0.03 + 0.105 * Math.pow(t, 0.8)));
    sp.setY(i, sp.getY(i) * (sp.getY(i) > 0 ? 0.026 : 0.04) - 0.012 * (1 - t));
    sp.setZ(i, z * 0.142);
  }
  sad.computeVertexNormals();
  sad.translate(0, S.SADDLE_Y - 0.026, S.SADDLE_Z + 0.012);
  k.add(sad, LEATHER, undefined, 0.3, 0x2a1a10);
  // a cable lock looped round the seat tube
  k.ring(0.62, -0.2, 0.07, 0.006, 0x4c5a66, 4, 12, 0.02, 0);
  // pump clipped under the top tube
  k.tube([0.018, 0.842, -0.16], [0.018, 0.878, 0.2], 0.011, CHROME_DULL, 6, true);
  return k.build('cycle_frame');
}

/** fork: everything that turns with the handlebar. Bike frame, handlebar straight. */
function fork(): THREE.BufferGeometry {
  const k = new Kit();
  const ax = S.HEAD_T_Z - S.HEAD_B_Z;
  const ay = S.HEAD_T_Y - S.HEAD_B_Y;
  const along = (t: number): V3 => [0, S.HEAD_B_Y + ay * t, S.HEAD_B_Z + ax * t];
  // crown and blades: straight down the steering axis, then raked forward to the axle
  const crown = along(-0.13);
  k.box(crown, [0.13, 0.03, 0.04], CHROME_DULL, -0.4);
  const knee = along(-1.2);
  for (const s of [-1, 1]) {
    k.pipe([[s * 0.056, crown[1], crown[2]], [s * 0.058, knee[1], knee[2]], [s * 0.06, S.WHEEL_R + 0.05, S.AXLE_F - 0.03], [s * 0.06, S.WHEEL_R, S.AXLE_F]], 0.0105, ENAMEL, 6);
    k.tube([s * 0.03, S.WHEEL_R + 0.37 * Math.sin(2.9), S.AXLE_F + 0.37 * Math.cos(2.9)], [s * 0.064, S.WHEEL_R, S.AXLE_F], 0.003, CHROME_DULL, 3);
  }
  // stem and the swept-back bar
  const top = along(1);
  const clamp: V3 = [0, 1.055, 0.268];
  k.tube(top, clamp, 0.012, CHROME, 6);
  k.drum(clamp, 0.016, 0.05, CHROME, 6);
  for (const s of [-1, 1]) {
    k.pipe([clamp, [s * 0.13, 1.062, 0.262], [s * 0.215, 1.052, 0.215], [s * S.GRIP_X, S.GRIP_Y, S.GRIP_Z + 0.045]], 0.0105, CHROME, 6, 0.5);
    k.tube([s * S.GRIP_X, S.GRIP_Y, S.GRIP_Z + 0.05], [s * S.GRIP_X, S.GRIP_Y - 0.004, S.GRIP_Z - 0.062], 0.0155, RUBBER, 7, true, 0.0155, 0);
    // rod brake: the lever under the grip and the rod that runs down to the rim
    k.tube([s * (S.GRIP_X - 0.012), S.GRIP_Y - 0.036, S.GRIP_Z - 0.05], [s * 0.15, 1.022, 0.235], 0.0045, CHROME_DULL, 4);
    k.pipe([[s * 0.15, 1.022, 0.235], [s * 0.05, 1.005, 0.3], [s * 0.044, 0.72, 0.425]], 0.0035, CHROME_DULL, 3);
  }
  // the bell on the left, and its thumb lever
  k.ball([0.165, 1.088, 0.243], [0.03, 0.022, 0.03], CHROME, 8, 5, 0.25);
  k.box([0.197, 1.075, 0.25], [0.018, 0.006, 0.012], STEEL);
  // headlamp on its bracket, lens a tired yellow
  k.tube(along(0.55), [0, 0.86, 0.43], 0.005, CHROME_DULL, 4);
  k.tube([0, 0.86, 0.405], [0, 0.862, 0.468], 0.036, CHROME, 10, true, 0.047);
  k.tube([0, 0.862, 0.468], [0, 0.862, 0.471], 0.045, 0xc9b877, 10, true, 0.045, 0);
  k.guard(S.WHEEL_R, S.AXLE_F, 0.82, 3.75, ENAMEL);
  // the flap at the bottom of the front mudguard
  k.box([0, S.WHEEL_R + 0.37 * Math.sin(3.83), S.AXLE_F + 0.37 * Math.cos(3.83)], [0.058, 0.07, 0.004], RUBBER, -0.85, 0);
  return k.build('cycle_fork');
}

/** wheel: axle at the origin, turning about x */
function wheel(): THREE.BufferGeometry {
  const k = new Kit();
  const R = S.WHEEL_R;
  k.ring(0, 0, R - 0.019, 0.019, TYRE, 8, 36, 0, 0.25);
  k.ring(0, 0, R - 0.044, 0.0085, CHROME, 5, 30, 0, 0.6);
  k.drum([0, 0, 0], 0.021, 0.1, CHROME_DULL, 8);
  for (const s of [-1, 1]) k.drum([s * 0.036, 0, 0], 0.03, 0.004, CHROME_DULL, 8);
  const n = 18;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const a = (i / n) * Math.PI * 2;
    // laced, not radial: each spoke leaves the hub a little round the circle from where it meets the rim
    const b = a + side * 0.55;
    k.tube([side * 0.036, Math.sin(b) * 0.03, Math.cos(b) * 0.03], [0, Math.sin(a) * (R - 0.047), Math.cos(a) * (R - 0.047)], 0.0024, CHROME, 3, false, 0.0024, 0.2);
  }
  // valve, and the orange reflector that shows the wheel turning
  k.tube([0, R - 0.05, 0], [0, R - 0.095, 0], 0.004, STEEL, 4);
  k.box([0, -(R - 0.13), 0], [0.008, 0.075, 0.03], 0xc65a12, 0, 0);
  return k.build('cycle_wheel');
}

/** crank: axle at the origin, right arm (-x) pointing down, left arm up */
function crank(): THREE.BufferGeometry {
  const k = new Kit();
  k.drum([0, 0, 0], 0.011, 0.2, STEEL, 6);
  k.drum([-0.078, 0, 0], 0.1, 0.004, CHROME_DULL, 16);
  for (const s of [-1, 1]) {
    const x = s * 0.1;
    // the right arm (-x) hangs down, the left one stands up
    const end = s < 0 ? -S.CRANK : S.CRANK;
    k.box([x, end / 2, 0], [0.013, S.CRANK + 0.03, 0.024], CHROME_DULL);
    k.tube([x, end, 0], [s * (S.PEDAL_X + 0.03), end, 0], 0.006, STEEL, 5);
  }
  return k.build('cycle_crank');
}

/** pedal: spindle at the origin, a rubber block each side */
function pedal(): THREE.BufferGeometry {
  const k = new Kit();
  for (const z of [-0.028, 0.028]) k.box([0, 0, z], [0.088, 0.022, 0.024], RUBBER, 0, 0);
  k.box([0, 0, 0], [0.09, 0.008, 0.03], STEEL);
  for (const x of [-0.046, 0.046]) k.box([x, 0, 0], [0.004, 0.02, 0.084], STEEL);
  return k.build('cycle_pedal');
}

/** stand: hinge on the back axle at the origin, legs straight down (the parked position) */
function stand(): THREE.BufferGeometry {
  const k = new Kit();
  const len = S.WHEEL_R + S.STAND_LIFT;
  for (const s of [-1, 1]) k.pipe([[s * 0.075, 0, 0], [s * 0.1, -len * 0.5, 0.01], [s * 0.125, -len + 0.01, 0.02]], 0.0075, STEEL, 5);
  k.tube([-0.14, -len + 0.008, 0.02], [0.14, -len + 0.008, 0.02], 0.008, STEEL, 5, true);
  return k.build('cycle_stand');
}

export function buildParts(): CycleParts {
  S.stats.triangles = 0;
  return { frame: frame(), fork: fork(), wheel: wheel(), crank: crank(), pedal: pedal(), stand: stand() };
}

/** one material for every part: dull enamel and tired chrome are both just vertex colours on it */
export function buildMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25, side: THREE.DoubleSide });
  m.name = 'cycle_enamel';
  return m;
}
