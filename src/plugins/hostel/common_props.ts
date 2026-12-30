// What moves or glows in the common room, in three draw calls:
//   Props - one BatchedMesh: ceiling fans, bats, ball, playing cards, the carrom men (vertex colours)
//   Glow  - one unlit mesh with one small canvas: tube lights, the AC's green light, the TV picture (drawn here,
//           no real channel), phone screens, the string of fairy lights along the corridor across the courtyard
//   Halo  - soft additive discs: the TV's flicker on its wall, the light of a phone on a face
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ballGeometry, batGeometry } from '../sac/gear';

function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string): THREE.BufferGeometry => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);

/** ceiling fan hanging from its origin, spinning about y */
function fanGeometry(): THREE.BufferGeometry {
  const parts = [
    paint(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6).translate(0, -0.14, 0), '#d9d5c8'),
    paint(new THREE.CylinderGeometry(0.05, 0.035, 0.05, 8).translate(0, -0.03, 0), '#e9e4d4'),
    paint(new THREE.CylinderGeometry(0.1, 0.075, 0.09, 12).translate(0, -0.32, 0), '#e9e4d4'),
  ];
  for (let k = 0; k < 3; k++) parts.push(paint(new THREE.BoxGeometry(0.52, 0.01, 0.13).rotateX(0.16).translate(0.36, -0.32, 0).rotateY((k * Math.PI * 2) / 3), '#e4dfd0'));
  return mergeGeometries(parts, false)!;
}

const RED = '#b3262b';
const INK = '#1c1c1f';
/** one playing card lying flat, face up, or its red back */
function card(x: number, z: number, y: number, turn: number, face: boolean, red: boolean): THREE.BufferGeometry[] {
  const at = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(turn).translate(x, y, z);
  const out = [paint(at(new THREE.BoxGeometry(0.063, 0.0012, 0.088)), '#f4f1e6')];
  out.push(paint(at(new THREE.PlaneGeometry(face ? 0.02 : 0.053, face ? 0.026 : 0.078).rotateX(-Math.PI / 2).translate(0, 0.0012, 0)), face ? (red ? RED : INK) : '#8e2430'));
  return out;
}
/** the tricks on the mattress: the stock, the open cards and somebody's won pile */
function dealGeometry(): THREE.BufferGeometry {
  const list: [number, number, number, number, boolean, boolean][] = [
    [0.02, 0.0, 0.001, 0.4, true, true], [0.06, 0.05, 0.003, -0.5, true, false], [-0.05, 0.04, 0.002, 1.2, true, true],
    [0.17, -0.12, 0.001, 0.2, false, false], [0.172, -0.122, 0.004, 0.24, false, false], [0.17, -0.118, 0.007, 0.15, false, false],
    [-0.2, -0.1, 0.001, -0.8, false, false], [-0.19, -0.11, 0.004, -0.6, false, false], [-0.13, 0.17, 0.001, 2.0, true, false],
  ];
  return mergeGeometries(list.flatMap((c) => card(...c)), false)!;
}
/** five cards held in a fan: faces towards +z, the grip at the origin */
function handGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * -0.24;
    const put = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.translate(0, 0.055, i * 0.0016).rotateZ(a);
    parts.push(paint(put(new THREE.PlaneGeometry(0.063, 0.088)), '#f4f1e6'));
    parts.push(paint(put(new THREE.PlaneGeometry(0.013, 0.017).translate(-0.02, 0.03, 0.0006)), i % 2 ? RED : INK));
    parts.push(paint(put(new THREE.PlaneGeometry(0.063, 0.088).rotateY(Math.PI)), '#8e2430'));
  }
  return mergeGeometries(parts, false)!;
}
const disc = (r: number, h: number, c: string, ring: string): THREE.BufferGeometry =>
  mergeGeometries([paint(new THREE.CylinderGeometry(r, r, h, 12).translate(0, h / 2, 0), c), paint(new THREE.CircleGeometry(r * 0.55, 10).rotateX(-Math.PI / 2).translate(0, h + 0.0006, 0), ring)], false)!;

export type PropKind = 'fan' | 'bat' | 'ball' | 'deal' | 'hand' | 'phone' | 'white' | 'black' | 'queen' | 'striker';

export class Props {
  readonly mesh: THREE.BatchedMesh;
  private geo = new Map<PropKind, number>();
  private m = new THREE.Matrix4();
  private one = new THREE.Vector3(1, 1, 1);

  constructor(max: number) {
    const g: Record<PropKind, THREE.BufferGeometry> = {
      fan: fanGeometry(),
      bat: batGeometry(),
      ball: ballGeometry(0.022),
      deal: dealGeometry(),
      hand: handGeometry(),
      phone: box(0.074, 0.155, 0.009, 0, 0, 0, '#17181b'),
      white: disc(0.0165, 0.008, '#ecd9ae', '#d2b982'),
      black: disc(0.0165, 0.008, '#2a2422', '#4a413c'),
      queen: disc(0.0165, 0.008, '#c22d3a', '#8e1f2a'),
      striker: disc(0.0215, 0.009, '#f3f1ea', '#2f6fb7'),
    };
    let n = 0;
    for (const k in g) n += g[k as PropKind].attributes.position.count;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
    mat.name = 'common_props';
    this.mesh = new THREE.BatchedMesh(max, n, 0, mat);
    for (const k in g) {
      this.geo.set(k as PropKind, this.mesh.addGeometry(g[k as PropKind]));
      g[k as PropKind].dispose();
    }
    this.mesh.name = 'hostel:common:props';
    this.mesh.sortObjects = false;
    this.mesh.frustumCulled = false; // every instance is tested by itself
    this.mesh.matrixAutoUpdate = false;
  }

  add(kind: PropKind): number {
    return this.mesh.addInstance(this.geo.get(kind)!);
  }
  put(i: number, p: THREE.Vector3, q: THREE.Quaternion): void {
    this.mesh.setMatrixAt(i, this.m.compose(p, q, this.one));
  }
  show(i: number, on: boolean): void {
    if (this.mesh.getVisibleAt(i) !== on) this.mesh.setVisibleAt(i, on);
  }
}

// ---------------------------------------------------------------------------------------------- glow

const W = 256;
const PH = 144;
const H = 160;
export type Swatch = 'tube' | 'led' | 'bulbA' | 'bulbB' | 'phone' | 'case';
const SW: Swatch[] = ['tube', 'led', 'bulbA', 'bulbB', 'phone', 'case'];

const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _n = new THREE.Vector3();

export class Glow {
  mesh: THREE.Mesh | null = null;
  readonly canvas = document.createElement('canvas');
  readonly tex: THREE.CanvasTexture;
  /** average colour of the TV picture right now */
  readonly tv = new THREE.Color(0, 0, 0);
  private ctx: CanvasRenderingContext2D;
  private pos: number[] = [];
  private uv: number[] = [];
  private shown = new Map<Swatch, string>();
  private wasOn = true;

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
  }

  /** a rectangle at `c`, facing local +z of `q`; what: a swatch or the TV picture */
  quad(c: THREE.Vector3, q: THREE.Quaternion, w: number, h: number, what: Swatch | 'tv'): void {
    _r.set(w / 2, 0, 0).applyQuaternion(q);
    _u.set(0, h / 2, 0).applyQuaternion(q);
    let u0 = 0.5 / W;
    let u1 = 1 - u0;
    let v0 = 1 - (PH - 0.5) / H;
    let v1 = 1 - 0.5 / H;
    if (what !== 'tv') {
      u0 = u1 = (SW.indexOf(what) * 16 + 8) / W;
      v0 = v1 = 1 - (PH + 8) / H;
    }
    const at = (sx: number, sy: number, u: number, v: number): void => {
      _n.copy(c).addScaledVector(_r, sx).addScaledVector(_u, sy);
      this.pos.push(_n.x, _n.y, _n.z);
      this.uv.push(u, v);
    };
    at(-1, -1, u0, v0);
    at(1, -1, u1, v0);
    at(1, 1, u1, v1);
    at(-1, -1, u0, v0);
    at(1, 1, u1, v1);
    at(-1, 1, u0, v1);
  }

  finish(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    this.pos = [];
    this.uv = [];
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.DoubleSide, alphaTest: 0.5, toneMapped: false }));
    this.mesh.name = 'hostel:common:glow';
    this.mesh.matrixAutoUpdate = false;
    return this.mesh;
  }

  /** '' = not drawn at all */
  swatch(s: Swatch, color: string): void {
    if (this.shown.get(s) === color) return;
    this.shown.set(s, color);
    this.ctx.clearRect(SW.indexOf(s) * 16, PH, 16, 16);
    this.tex.needsUpdate = true;
    if (!color) return;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(SW.indexOf(s) * 16, PH, 16, 16);
    this.tex.needsUpdate = true;
  }

  /** The TV: a made-up hostel cricket match, then a made-up film song, and so on. */
  picture(on: boolean, t: number): void {
    const x = this.ctx;
    if (!on) {
      if (this.wasOn) {
        x.fillStyle = '#08090b';
        x.fillRect(0, 0, W, PH);
        this.tv.setRGB(0, 0, 0);
        this.tex.needsUpdate = true;
      }
      this.wasOn = false;
      return;
    }
    this.wasOn = true;
    const scene = t % 34;
    x.save();
    x.beginPath();
    x.rect(0, 0, W, PH);
    x.clip();
    if (scene < 20) this.cricket(x, scene);
    else this.song(x, scene - 20, t);
    x.restore();
    this.tex.needsUpdate = true;
  }

  private cricket(x: CanvasRenderingContext2D, t: number): void {
    const ball = t % 5; // one ball every five seconds
    const wide = ball > 2.1;
    x.fillStyle = '#2f7f36';
    x.fillRect(0, 0, W, PH);
    if (!wide) {
      for (let i = 0; i < 6; i++) {
        x.fillStyle = i % 2 ? '#348a3c' : '#2c7633';
        x.fillRect(0, 34 + i * 16, W, 16);
      }
      x.fillStyle = '#27435f';
      x.fillRect(0, 0, W, 34);
      for (let i = 0; i < 70; i++) {
        x.fillStyle = ['#d8b34a', '#c8514a', '#e6e2d4', '#4a7ec2'][i % 4];
        x.fillRect((i * 37) % W, 6 + ((i * 13) % 24) + Math.sin(t * 6 + i) * 1.2, 3, 4);
      }
      x.fillStyle = '#c9ae78';
      x.beginPath();
      x.moveTo(112, 40);
      x.lineTo(144, 40);
      x.lineTo(176, PH);
      x.lineTo(80, PH);
      x.fill();
      const man = (px: number, py: number, s: number, c: string): void => {
        x.fillStyle = c;
        x.fillRect(px - 3 * s, py - 14 * s, 6 * s, 9 * s);
        x.fillRect(px - 3 * s, py - 5 * s, 2.4 * s, 6 * s);
        x.fillRect(px + 0.6 * s, py - 5 * s, 2.4 * s, 6 * s);
        x.fillStyle = '#8a5a3c';
        x.fillRect(px - 2 * s, py - 18 * s, 4 * s, 4 * s);
      };
      x.fillStyle = '#f0e6c8';
      for (let i = -1; i < 2; i++) x.fillRect(127 + i * 4, 32, 2, 12);
      man(118, 50, 1, '#e8c23a');
      const run = Math.min(1, ball / 1.3);
      man(150 - run * 12, 136 - run * 30, 1.7, '#3a62b8');
      if (ball > 1.3) {
        const k = (ball - 1.3) / 0.8;
        x.fillStyle = '#ffffff';
        x.beginPath();
        x.arc(138 - 14 * k, 92 - 46 * k + Math.sin(k * Math.PI) * 9, 2.6 - k, 0, 7);
        x.fill();
      }
    } else {
      // the ball races away to the rope
      const k = (ball - 2.1) / 2.9;
      const pan = k * 150;
      for (let i = -2; i < 14; i++) {
        x.fillStyle = i % 2 ? '#348a3c' : '#2c7633';
        x.fillRect(i * 34 - (pan % 68), 0, 34, PH);
      }
      x.fillStyle = '#f4f1e6';
      x.fillRect(300 - pan, 0, 5, PH);
      x.fillStyle = '#e8c23a';
      x.fillRect(90 - k * 20, 70, 9, 18);
      x.fillStyle = '#ffffff';
      x.beginPath();
      x.arc(110 + k * 44, 66 - k * 10, 3.4, 0, 7);
      x.fill();
    }
    x.fillStyle = '#14233f';
    x.fillRect(0, PH - 18, W, 18);
    x.fillStyle = '#e0a526';
    x.fillRect(0, PH - 18, 62, 18);
    x.font = '700 11px system-ui, sans-serif';
    x.textBaseline = 'middle';
    x.fillStyle = '#14233f';
    x.fillText('A SIDE', 10, PH - 8.5);
    x.fillStyle = '#ffffff';
    const n = Math.floor(t / 5);
    x.fillText(`${138 + n * 4}/3    OV 17.${n + 1}    v  C SIDE`, 72, PH - 8.5);
    this.tv.setRGB(0.16, 0.42, 0.2).multiplyScalar(wide ? 1.15 : 0.9);
  }

  private song(x: CanvasRenderingContext2D, t: number, seed: number): void {
    const beat = Math.floor(seed * 2.2);
    const hue = (beat * 47) % 360;
    const g = x.createLinearGradient(0, 0, 0, PH);
    g.addColorStop(0, `hsl(${hue} 65% 30%)`);
    g.addColorStop(1, `hsl(${(hue + 50) % 360} 70% 55%)`);
    x.fillStyle = g;
    x.fillRect(0, 0, W, PH);
    x.fillStyle = 'rgba(255,240,200,.85)';
    x.beginPath();
    x.arc(128 + Math.sin(t * 0.5) * 60, 40, 17, 0, 7);
    x.fill();
    for (let i = 0; i < 5; i++) {
      const sway = Math.sin(t * 6.9 + (i % 2) * 0.4) * 7;
      const cx = 36 + i * 46 + sway;
      const s = i === 2 ? 1.25 : 1;
      x.fillStyle = i === 2 ? '#1a1016' : '#2a1a26';
      x.strokeStyle = x.fillStyle;
      x.lineWidth = 6 * s;
      x.beginPath();
      x.arc(cx, 76 - (s - 1) * 26, 8 * s, 0, 7);
      x.fill();
      x.fillRect(cx - 8 * s, 84 - (s - 1) * 20, 16 * s, 34 * s);
      x.beginPath();
      const up = Math.sin(t * 6.9 + i) > 0 ? -22 : 8;
      x.moveTo(cx - 6, 90);
      x.lineTo(cx - 22, 90 + up);
      x.moveTo(cx + 6, 90);
      x.lineTo(cx + 22, 90 - up * 0.6);
      x.moveTo(cx - 4, 116);
      x.lineTo(cx - 8 - sway * 0.6, PH);
      x.moveTo(cx + 4, 116);
      x.lineTo(cx + 8 - sway * 0.6, PH);
      x.stroke();
    }
    this.tv.setHSL(hue / 360, 0.6, 0.42);
  }
}

// ---------------------------------------------------------------------------------------------- halo

export class Halo {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private s = new THREE.Vector3();

  constructor(n: number) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,.42)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, n);
    this.mesh.name = 'hostel:common:halo';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 3;
    const black = new THREE.Color(0, 0, 0);
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, black);
    }
  }

  put(i: number, p: THREE.Vector3, q: THREE.Quaternion, w: number, h: number, c: THREE.Color): void {
    this.mesh.setMatrixAt(i, this.m.compose(p, q, this.s.set(w, h, 1)));
    this.mesh.setColorAt(i, c);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
