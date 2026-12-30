// Draws the plants: one instanced mesh per species and detail level, refilled on a timer from a cell grid
// around the camera; everything further away is a two-triangle picture taken from the real model.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { bedGeometry, hedgeGeometry, SPECIES, SP, speciesGeometry } from './geometry';
import { bakeMaterial, impostorMaterial, plantDepthMaterial, plantMaterial, SHEET } from './material';
import type { Block, Plants } from './placement';

const CELL = 32;

/** Items sorted by cell, so a whole cell can be copied at once. */
interface Cells {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  start: Uint32Array;
  /** end of the trees; small plants follow until the next start */
  tall: Uint32Array;
  n: number;
}

class Batch {
  readonly mesh: THREE.InstancedMesh;
  vis = 0;
  extra = 0;
  private m: Float32Array;
  private c: Float32Array;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number, shadow: THREE.Material | null, receive: boolean, name: string) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.m = this.mesh.instanceMatrix.array as Float32Array;
    this.c = this.mesh.instanceColor.array as Float32Array;
    this.mesh.frustumCulled = false; // culled per cell when the buffers are filled
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = receive;
    this.mesh.name = 'veg_' + name;
    this.mesh.count = 0;
    this.mesh.visible = false;
    if (shadow) {
      this.mesh.castShadow = true;
      this.mesh.customDepthMaterial = shadow;
      // plants behind the camera still throw shadows into view: they sit after the visible ones
      this.mesh.onBeforeShadow = () => void (this.mesh.count = this.vis + this.extra);
      this.mesh.onAfterShadow = () => void (this.mesh.count = this.vis);
    }
  }
  reset(): void {
    this.vis = this.extra = 0;
  }
  plant(p: Plants, i: number): void {
    const k = this.vis + this.extra;
    if (k >= this.cap) return;
    const o = k * 16;
    const s = p.pos[i * 4 + 3];
    const cy = Math.cos(p.yaw[i]) * s;
    const sy = Math.sin(p.yaw[i]) * s;
    const m = this.m;
    m[o] = cy;
    m[o + 1] = 0;
    m[o + 2] = -sy;
    m[o + 3] = 0;
    m[o + 4] = 0;
    m[o + 5] = s;
    m[o + 6] = 0;
    m[o + 7] = 0;
    m[o + 8] = sy;
    m[o + 9] = 0;
    m[o + 10] = cy;
    m[o + 11] = 0;
    m[o + 12] = p.pos[i * 4];
    m[o + 13] = p.pos[i * 4 + 1];
    m[o + 14] = p.pos[i * 4 + 2];
    m[o + 15] = 1;
    this.c[k * 3] = p.tint[i * 3];
    this.c[k * 3 + 1] = p.tint[i * 3 + 1];
    this.c[k * 3 + 2] = p.tint[i * 3 + 2];
  }
  copy(m: Float32Array, c: Float32Array, from: number, to: number): void {
    const k = this.vis;
    const n = Math.min(to - from, this.cap - k);
    if (n <= 0) return;
    this.m.set(m.subarray(from * 16, (from + n) * 16), k * 16);
    this.c.set(c.subarray(from * 3, (from + n) * 3), k * 3);
    this.vis += n;
  }
  flush(): void {
    const n = this.vis + this.extra;
    this.mesh.count = this.vis;
    this.mesh.visible = n > 0;
    if (!n) return;
    const a = this.mesh.instanceMatrix;
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * 16);
    a.needsUpdate = true;
    const b = this.mesh.instanceColor!;
    b.clearUpdateRanges();
    b.addUpdateRange(0, n * 3);
    b.needsUpdate = true;
  }
}

class Impostors {
  readonly mesh: THREE.Mesh;
  readonly geo = new THREE.InstancedBufferGeometry();
  readonly pos: THREE.InstancedBufferAttribute;
  readonly tint: THREE.InstancedBufferAttribute;
  n = 0;
  constructor(mat: THREE.Material, readonly cap: number, dynamic: boolean, name: string) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.tint = new THREE.InstancedBufferAttribute(new Uint8Array(cap * 4), 4, true);
    if (dynamic) {
      this.pos.setUsage(THREE.DynamicDrawUsage);
      this.tint.setUsage(THREE.DynamicDrawUsage);
    }
    this.geo.setAttribute('iPos', this.pos);
    this.geo.setAttribute('iTint', this.tint);
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.name = 'veg_' + name;
    this.mesh.visible = false;
  }
  copy(pos: Float32Array, tint: Uint8Array, from: number, to: number): void {
    const n = Math.min(to - from, this.cap - this.n);
    if (n <= 0) return;
    (this.pos.array as Float32Array).set(pos.subarray(from * 4, (from + n) * 4), this.n * 4);
    (this.tint.array as Uint8Array).set(tint.subarray(from * 4, (from + n) * 4), this.n * 4);
    this.n += n;
  }
  one(pos: Float32Array, tint: Uint8Array, i: number): void {
    if (this.n >= this.cap) return;
    const a = this.pos.array as Float32Array;
    const b = this.tint.array as Uint8Array;
    const o = this.n * 4;
    const q = i * 4;
    a[o] = pos[q];
    a[o + 1] = pos[q + 1];
    a[o + 2] = pos[q + 2];
    a[o + 3] = pos[q + 3];
    b[o] = tint[q];
    b[o + 1] = tint[q + 1];
    b[o + 2] = tint[q + 2];
    b[o + 3] = tint[q + 3];
    this.n++;
  }
  flush(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.pos, this.tint]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
  }
}

function packTint(p: Plants): Uint8Array {
  const out = new Uint8Array(p.n * 4);
  for (let i = 0; i < p.n; i++) {
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(255, Math.round(Math.sqrt(p.tint[i * 3 + k] / 2) * 255));
    out[i * 4 + 3] = p.sp[i];
  }
  return out;
}

export class Renderer {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshLambertMaterial;
  private lod0: Batch[] = [];
  private lod1: (Batch | null)[] = [];
  private hedge: [Batch, Batch, Batch];
  private near!: Impostors;
  private far: Impostors | null = null;
  private impMat!: THREE.MeshLambertMaterial;
  private p: Plants | null = null;
  private pTint!: Uint8Array;
  private cells: Cells | null = null;
  private bm!: Float32Array;
  private bc!: Float32Array;
  private bBed!: Uint8Array;
  /** colours for the plain far block: flowers mixed with their leaves */
  private bcFar!: Float32Array;
  private bCells: Cells | null = null;
  private frustum = new THREE.Frustum();
  private cam = new THREE.PerspectiveCamera();
  private mat4 = new THREE.Matrix4();
  private sphere = new THREE.Sphere();
  private lastPos = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private timer = 0;
  private dirty = true;
  private hedgesDue = false;
  readonly d0: number;
  readonly d1: number;
  readonly small: number;
  readonly shadowR: number;
  /** cost of the last refill and a running average per frame, ms */
  lastMs = 0;
  refills = 0;

  constructor(private game: Game) {
    const q = game.quality;
    const k = q.tier === 'low' ? 0.55 : q.tier === 'medium' ? 0.8 : q.tier === 'high' ? 1 : 1.3;
    this.d0 = 34 * k;
    this.d1 = 96 * k;
    this.small = 230 * k;
    this.shadowR = q.shadows ? Math.min(q.shadowRange, 85) : 0;
    this.material = plantMaterial(q.antialias);
    const depth = q.shadows ? plantDepthMaterial() : null;
    const cap0 = 260;
    SPECIES.forEach((s, i) => {
      if (i === SP.clump) return;
      this.lod0.push(new Batch(speciesGeometry(i, 0), this.material, s.mid ? cap0 : 700, s.shadow ? depth : null, true, s.name));
      this.lod1.push(s.mid ? new Batch(speciesGeometry(i, 1), this.material, 900, s.shadow ? depth : null, true, s.name + '_mid') : null);
    });
    this.hedge = [
      new Batch(hedgeGeometry(0), this.material, 600, null, true, 'hedge'),
      new Batch(bedGeometry(), this.material, 1000, null, true, 'bed'),
      new Batch(hedgeGeometry(1), this.material, 4200, null, true, 'hedge_far'),
    ];
    for (const b of [...this.lod0, ...this.lod1, ...this.hedge]) if (b) this.group.add(b.mesh);
    this.group.name = 'vegetation';
    this.group.matrixAutoUpdate = false;
  }

  /** Photograph every species from two heights; the pictures stand in for the models far away. */
  bake(): void {
    const { cols, rows, px, elevations } = SHEET;
    const size = this.game.quality.tier === 'low' ? px / 2 : px;
    const rt = new THREE.WebGLRenderTarget(cols * size, rows * size, { samples: this.game.quality.antialias ? 4 : 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2 });
    const r = this.game.renderer;
    const mat = bakeMaterial();
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const cards: THREE.Vector2[] = [];
    const old = { target: r.getRenderTarget(), auto: r.autoClear, color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), info: r.info.autoReset };
    r.setClearColor(0x5a7040, 0);
    r.setRenderTarget(rt);
    r.clear();
    r.autoClear = false;
    rt.texture.generateMipmaps = false;
    const jobs: [number, number][] = [];
    SPECIES.forEach((_, i) => elevations.forEach((_e, k) => jobs.push([i, k])));
    const geos = SPECIES.map((s, i) => {
      const half = Math.max(s.height / 2 + 0.2, s.radius) * 1.04;
      cards.push(new THREE.Vector2(half, s.height / 2));
      return i === SP.clump ? speciesGeometry(i, 0) : this.lod0[i].mesh.geometry;
    });
    jobs.forEach(([i, k], n) => {
      const half = cards[i].x;
      const cy = cards[i].y;
      const e = elevations[k];
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.updateProjectionMatrix();
      cam.position.set(0, cy + Math.sin(e) * 45, Math.cos(e) * 45);
      cam.lookAt(0, cy, 0);
      const mesh = new THREE.Mesh(geos[i], mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      const t = i * 2 + k;
      rt.viewport.set((t % cols) * size, Math.floor(t / cols) * size, size, size);
      if (n === jobs.length - 1) rt.texture.generateMipmaps = true;
      r.setRenderTarget(rt);
      r.render(scene, cam);
      scene.remove(mesh);
    });
    geos[SP.clump].dispose();
    mat.dispose();
    r.setRenderTarget(old.target);
    r.autoClear = old.auto;
    r.setClearColor(old.color, old.alpha);
    this.impMat = impostorMaterial(rt.texture, cards, this.game.quality.antialias);
    this.near = new Impostors(this.impMat, 26000, true, 'impostors');
    this.group.add(this.near.mesh);
  }

  setPlants(p: Plants): void {
    const x = new Float32Array(p.n);
    const z = new Float32Array(p.n);
    const y = new Float32Array(p.n);
    const small = new Uint8Array(p.n);
    for (let i = 0; i < p.n; i++) {
      x[i] = p.pos[i * 4];
      y[i] = p.pos[i * 4 + 1];
      z[i] = p.pos[i * 4 + 2];
      small[i] = SPECIES[p.sp[i]].small ? 1 : 0;
    }
    const { order, cells } = makeCells(x, y, z, small);
    const q = { n: p.n, pos: new Float32Array(p.n * 4), yaw: new Float32Array(p.n), sp: new Uint8Array(p.n), tint: new Float32Array(p.n * 3) } as unknown as Plants;
    for (let k = 0; k < p.n; k++) {
      const i = order[k];
      for (let a = 0; a < 4; a++) q.pos[k * 4 + a] = p.pos[i * 4 + a];
      for (let a = 0; a < 3; a++) q.tint[k * 3 + a] = p.tint[i * 3 + a];
      q.yaw[k] = p.yaw[i];
      q.sp[k] = p.sp[i];
    }
    this.p = q;
    this.pTint = packTint(q);
    this.cells = cells;
    this.dirty = true;
  }

  setBlocks(list: Block[]): void {
    const { order, cells } = makeCells(Float32Array.from(list, (b) => b.x), Float32Array.from(list, (b) => b.y), Float32Array.from(list, (b) => b.z), new Uint8Array(list.length));
    this.bm = new Float32Array(list.length * 16);
    this.bc = new Float32Array(list.length * 3);
    this.bBed = new Uint8Array(list.length);
    this.bcFar = new Float32Array(list.length * 3);
    order.forEach((i, k) => {
      const b = list[i];
      const len = Math.hypot(b.hx, b.hz) || 1;
      this.bm.set([b.hx * 2, b.hy * 2, b.hz * 2, 0, 0, b.h, 0, 0, (-b.hz / len) * b.w, 0, (b.hx / len) * b.w, 0, b.x, b.y - 0.04, b.z, 1], k * 16);
      this.bc.set(b.tint, k * 3);
      this.bBed[k] = b.sharp ? 2 : b.bed ? 1 : 0;
      for (let a = 0; a < 3; a++) this.bcFar[k * 3 + a] = b.bed ? b.tint[a] * 0.46 + [0.24, 0.42, 0.1][a] * 0.42 : b.tint[a];
    });
    this.bCells = cells;
    this.dirty = true;
  }

  setHills(p: Plants): void {
    const f = new Impostors(this.impMat, p.n, false, 'hills');
    f.copy(p.pos, packTint(p), 0, p.n);
    f.flush();
    this.far = f;
    this.group.add(f.mesh);
  }

  /** Remove a plant for good (something solid turned out to stand there). */
  kill(x: number, z: number): void {
    const p = this.p;
    if (!p) return;
    for (let i = 0; i < p.n; i++) if (Math.abs(p.pos[i * 4] - x) < 0.01 && Math.abs(p.pos[i * 4 + 2] - z) < 0.01) p.pos[i * 4 + 3] = 0;
    this.dirty = true;
  }

  update(dt: number): void {
    const cam = this.game.camera;
    cam.getWorldDirection(this.dir);
    this.timer += dt;
    // hedges follow one frame after the plants, to keep each frame short
    if (this.hedgesDue) {
      this.hedgesDue = false;
      this.refillHedges(cam.position);
      return;
    }
    const turned = this.dir.dot(this.lastDir);
    const moved = cam.position.distanceToSquared(this.lastPos);
    const due = this.dirty || turned < 0.991 || moved > 36 || (this.timer > 0.3 && (moved > 1 || turned < 0.9995));
    if (!due) return;
    const first = this.dirty;
    this.timer = 0;
    this.dirty = false;
    this.lastPos.copy(cam.position);
    this.lastDir.copy(this.dir);
    const t = performance.now();
    this.refill(cam);
    if (first) this.refillHedges(cam.position);
    else this.hedgesDue = true;
    this.lastMs = performance.now() - t;
    this.refills++;
  }

  private refill(cam: THREE.PerspectiveCamera): void {
    // a wider lens than the real one, so quick turns never show an empty edge
    this.cam.fov = Math.min(150, cam.fov + 18);
    this.cam.aspect = cam.aspect;
    this.cam.near = 0.1;
    this.cam.far = Math.max(1200, this.game.quality.viewDistance);
    this.cam.updateProjectionMatrix();
    this.mat4.multiplyMatrices(this.cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert());
    this.frustum.setFromProjectionMatrix(this.mat4);
    const cx = cam.position.x;
    const cy = cam.position.y;
    const cz = cam.position.z;
    for (const b of this.lod0) b.reset();
    for (const b of this.lod1) b?.reset();
    this.near.n = 0;
    const c = this.cells;
    const p = this.p;
    const d0 = this.d0 * this.d0;
    const d1 = this.d1 * this.d1;
    const sh = this.shadowR * this.shadowR;
    const sm = (this.small * 0.36) ** 2;
    if (c && p) {
      for (let pass = 0; pass < 2; pass++) {
        // pass 0: in view; pass 1: out of view but close enough to throw a shadow
        for (let k = 0; k < c.n; k++) {
          const dx = c.x[k] - cx;
          const dy = c.y[k] - cy;
          const dz = c.z[k] - cz;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (pass && (d > this.shadowR + CELL || !sh)) continue;
          this.sphere.center.set(c.x[k], c.y[k] + 5, c.z[k]);
          this.sphere.radius = CELL * 0.75 + 9;
          const seen = d < 26 || this.frustum.intersectsSphere(this.sphere);
          if (seen === (pass === 1)) continue;
          const a = c.start[k];
          const e = c.start[k + 1];
          if (d - CELL * 0.72 > this.d1) {
            if (pass) continue;
            this.near.copy(p.pos, this.pTint, a, d < this.small ? e : c.tall[k]);
            continue;
          }
          for (let i = a; i < e; i++) {
            const o = i * 4;
            if (p.pos[o + 3] === 0) continue;
            const s = SPECIES[p.sp[i]];
            const q = (p.pos[o] - cx) ** 2 + (p.pos[o + 1] + 3 - cy) ** 2 + (p.pos[o + 2] - cz) ** 2;
            if (pass) {
              if (!s.shadow || q > sh) continue;
              const b = q < d0 ? this.lod0[p.sp[i]] : this.lod1[p.sp[i]]!;
              b.plant(p, i);
              b.extra++;
            } else if (s.mid ? q < d0 : q < sm) {
              this.lod0[p.sp[i]].plant(p, i);
              this.lod0[p.sp[i]].vis++;
            } else if (s.mid && q < d1) {
              this.lod1[p.sp[i]]!.plant(p, i);
              this.lod1[p.sp[i]]!.vis++;
            } else this.near.one(p.pos, this.pTint, i);
          }
        }
      }
    }
    for (const b of this.lod0) b.flush();
    for (const b of this.lod1) b?.flush();
    this.near.flush();
  }

  private refillHedges({ x: cx, y: cy, z: cz }: THREE.Vector3): void {
    for (const b of this.hedge) b.reset();
    const h = this.bCells;
    if (h) {
      const nearH = (this.d0 * 1.25) ** 2;
      const nearB = (this.d0 * 1.7) ** 2;
      for (let k = 0; k < h.n; k++) {
        const d = Math.hypot(h.x[k] - cx, h.y[k] - cy, h.z[k] - cz);
        if (d > 950) continue;
        this.sphere.center.set(h.x[k], h.y[k], h.z[k]);
        this.sphere.radius = CELL * 0.75 + 2;
        if (d > 26 && !this.frustum.intersectsSphere(this.sphere)) continue;
        const a = h.start[k];
        const e = h.start[k + 1];
        if (d - CELL * 0.72 > this.d0 * 1.7) {
          this.hedge[2].copy(this.bm, this.bcFar, a, e);
          continue;
        }
        for (let i = a; i < e; i++) {
          const q = (this.bm[i * 16 + 12] - cx) ** 2 + (this.bm[i * 16 + 13] - cy) ** 2 + (this.bm[i * 16 + 14] - cz) ** 2;
          const bed = this.bBed[i];
          const close = bed < 2 && q < (bed ? nearB : nearH);
          this.hedge[close ? bed : 2].copy(this.bm, close ? this.bc : this.bcFar, i, i + 1);
        }
      }
    }
    for (const b of this.hedge) b.flush();
  }

  counts(): Record<string, number> {
    const o: Record<string, number> = { impostors: this.near.n, hills: this.far?.n ?? 0 };
    for (const m of this.group.children) if ((m as THREE.InstancedMesh).isInstancedMesh && m.visible) o[m.name] = (m as THREE.InstancedMesh).count;
    return o;
  }
}

function makeCells(x: Float32Array, y: Float32Array, z: Float32Array, last: Uint8Array): { order: number[]; cells: Cells } {
  const map = new Map<number, number[]>();
  for (let i = 0; i < x.length; i++) {
    const k = (Math.floor(x[i] / CELL) + 512) * 1024 + Math.floor(z[i] / CELL) + 512;
    const l = map.get(k);
    if (l) l.push(i);
    else map.set(k, [i]);
  }
  const n = map.size;
  const c: Cells = { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), start: new Uint32Array(n + 1), tall: new Uint32Array(n) };
  const order: number[] = [];
  let k = 0;
  for (const [key, l] of map) {
    c.x[k] = (Math.floor(key / 1024) - 512 + 0.5) * CELL;
    c.z[k] = ((key % 1024) - 512 + 0.5) * CELL;
    c.start[k] = order.length;
    let sy = 0;
    for (const i of l) {
      sy += y[i];
      if (!last[i]) order.push(i);
    }
    c.tall[k] = order.length;
    for (const i of l) if (last[i]) order.push(i);
    c.y[k] = sy / l.length;
    k++;
  }
  c.start[n] = order.length;
  return { order, cells: c };
}
