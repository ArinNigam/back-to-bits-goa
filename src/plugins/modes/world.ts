// What the modes put into the 3D world: light columns over challenge beacons and targets, a slowly turning
// ring at each beacon, the fluttering pages of notes and the glints of the collectibles.
// Four draw calls at most (three instanced meshes and one set of points); nothing is allocated per frame.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Target } from './challenges';
import { ITEMS } from './items';

const MAX_COLS = 48;
const MAX_RINGS = 12;
const MAX_PAGES = 32;
const GOLD = new THREE.Color(0xffc54a);
const WHITE = new THREE.Color(0xfff6dc);
const PINK = new THREE.Color(0xff5fae);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

const GLINT_VERT = /* glsl */ `
uniform float uTime;
uniform float uScale;
attribute float aPhase;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(0.5, -mv.z);
  float tw = 0.5 + 0.5 * sin(uTime * 2.6 + aPhase * 6.2832);
  vA = (0.45 + 0.55 * tw) * (1.0 - smoothstep(42.0, 70.0, d)) * smoothstep(0.6, 2.2, d);
  gl_PointSize = clamp(uScale * (0.62 + 0.16 * tw) / d, 4.0, 96.0);
  gl_Position = projectionMatrix * mv;
}`;
const GLINT_FRAG = /* glsl */ `
varying float vA;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  float rays = max(0.0, 1.0 - abs(p.x) * abs(p.y) * 26.0) * max(0.0, 1.0 - r);
  float core = smoothstep(0.34, 0.0, r);
  float a = (rays * 0.75 + core) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(1.0, 0.92, 0.62, a);
}`;

export class World {
  /** false on test and screenshot URLs, and while photo mode is open */
  show = true;
  private columns: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private pages: THREE.InstancedMesh;
  private glints: THREE.Points;
  private glintMat: THREE.ShaderMaterial;
  private beacons: { x: number; y: number; z: number }[] = [];
  private targets: Target[] | null = null;
  private asPages = false;
  private dirty = true;
  private timer = 0;

  constructor(private game: Game) {
    // light column: opaque-ish at the foot, gone at the top
    const col = new THREE.CylinderGeometry(0.42, 0.7, 1, 14, 1, true);
    col.translate(0, 0.5, 0);
    const cp = col.attributes.position;
    const rgba = new Float32Array(cp.count * 4);
    for (let i = 0; i < cp.count; i++) rgba.set([1, 1, 1, cp.getY(i) > 0.5 ? 0 : 0.55], i * 4);
    col.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    this.columns = new THREE.InstancedMesh(col, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }), MAX_COLS);
    this.columns.name = 'modes_columns';
    this.columns.renderOrder = 5;

    this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(0.46, 0.085, 8, 22), new THREE.MeshStandardMaterial({ color: 0xf2b53c, roughness: 0.35, metalness: 0.5, emissive: 0xc77a10, emissiveIntensity: 0.7 }), MAX_RINGS);
    this.rings.name = 'modes_rings';

    const page = new THREE.PlaneGeometry(0.3, 0.42);
    this.pages = new THREE.InstancedMesh(page, new THREE.MeshBasicMaterial({ color: 0xfffbea, side: THREE.DoubleSide }), MAX_PAGES);
    this.pages.name = 'modes_pages';

    for (const m of [this.columns, this.rings, this.pages]) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = false;
      m.receiveShadow = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      game.scene.add(m);
    }

    const pos = new Float32Array(ITEMS.length * 3);
    const phase = new Float32Array(ITEMS.length);
    ITEMS.forEach((it, i) => {
      pos.set([it.x, game.campus.heightAt(it.x, it.z) + 0.42, it.z], i * 3);
      phase[i] = (i * 0.618) % 1;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    this.glintMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uScale: { value: 600 } }, vertexShader: GLINT_VERT, fragmentShader: GLINT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.glints = new THREE.Points(geo, this.glintMat);
    this.glints.name = 'modes_glints';
    this.glints.frustumCulled = false;
    this.glints.renderOrder = 6;
    game.scene.add(this.glints);
  }

  setBeacons(list: { x: number; y: number; z: number }[]): void {
    this.beacons = list;
    this.dirty = true;
  }

  /** The targets of the run in progress (null when there is none). Pages get a sheet of paper each. */
  setTargets(targets: Target[] | null, asPages = false): void {
    this.targets = targets;
    this.asPages = asPages;
    this.dirty = true;
  }

  /** A target was touched or the beacons changed: rebuild at the next frame. */
  refresh(): void {
    this.dirty = true;
  }

  /** Apply what changed right now: the game may be paused (photo mode), when update() does not run. */
  sync(): void {
    if (this.dirty) this.rebuild();
  }

  /** Put a collectible's glint on the ground it really stands on (called once the physics there is in). */
  placeItem(i: number, y: number): void {
    const a = this.glints.geometry.attributes.position as THREE.BufferAttribute;
    a.setY(i, y);
    a.needsUpdate = true;
  }

  hideItem(i: number): void {
    this.placeItem(i, -9999);
  }

  private rebuild(): void {
    this.dirty = false;
    let n = 0;
    let rings = 0;
    let pages = 0;
    const col = (x: number, y: number, z: number, tall: number, wide: number, c: THREE.Color): void => {
      if (n >= MAX_COLS) return;
      _m.compose(_p.set(x, y - 0.1, z), _q.identity(), _s.set(wide, tall, wide));
      this.columns.setMatrixAt(n, _m);
      this.columns.setColorAt(n, c);
      n++;
    };
    if (this.show) {
      if (this.targets) {
        for (const t of this.targets) {
          if (t.done) continue;
          col(t.x, t.y, t.z, t.tall, t.tall > 12 ? 1.5 : 0.6, this.asPages ? WHITE : PINK);
          if (this.asPages && pages < MAX_PAGES) pages++;
        }
      } else {
        for (const b of this.beacons) {
          col(b.x, b.y, b.z, 30, 1, GOLD);
          if (rings < MAX_RINGS) rings++;
        }
      }
    }
    this.columns.count = n;
    this.rings.count = rings;
    this.pages.count = pages;
    this.columns.instanceMatrix.needsUpdate = true;
    if (this.columns.instanceColor) this.columns.instanceColor.needsUpdate = true;
    this.glints.visible = this.show;
  }

  update(dt: number): void {
    if (this.dirty) this.rebuild();
    if (!this.show) return;
    const g = this.game;
    const time = g.elapsed;
    // the glints keep their size on screen whatever the drawing buffer is (dynamic resolution)
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.5;
      this.glintMat.uniforms.uScale.value = g.renderer.domElement.height / (2 * Math.tan((g.camera.fov * Math.PI) / 360));
    }
    this.glintMat.uniforms.uTime.value = time;
    if (this.rings.count) {
      for (let i = 0; i < this.rings.count; i++) {
        const b = this.beacons[i];
        _m.compose(_p.set(b.x, b.y + 1.75 + Math.sin(time * 2 + i) * 0.12, b.z), _q.setFromEuler(_e.set(0, time * 1.6 + i, 0)), _s.set(1, 1, 1));
        this.rings.setMatrixAt(i, _m);
      }
      this.rings.instanceMatrix.needsUpdate = true;
    }
    if (this.pages.count && this.targets) {
      let i = 0;
      for (let k = 0; k < this.targets.length && i < this.pages.count; k++) {
        const t = this.targets[k];
        if (t.done) continue;
        const f = time * 2.3 + k * 1.7;
        _m.compose(_p.set(t.x + Math.sin(f * 0.6) * 0.12, t.y + 0.55 + Math.sin(f) * 0.16, t.z), _q.setFromEuler(_e.set(-1.1 + Math.sin(f * 1.3) * 0.5, k + time * 0.8, Math.sin(f * 0.9) * 0.4)), _s.set(1, 1, 1));
        this.pages.setMatrixAt(i++, _m);
      }
      this.pages.instanceMatrix.needsUpdate = true;
    }
  }
}
