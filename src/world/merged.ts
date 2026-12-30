// Landmarks in one draw call each. A model comes as ten to thirty meshes (one per object and material); this
// joins the meshes of each building, and of each interior group, into one mesh with a table of materials
// (merged_material.ts). The real meshes stay in the scene graph, so plugins go on finding, moving, hiding and
// recolouring them by name; they are only taken out of the camera's sight (layers). What a plugin does to a real
// mesh is noticed here:
//   - it moves (a door, a shutter, the gate's boom): it is drawn on its own until it is back in its place
//   - it is hidden or shown (itself or a parent): it leaves or joins the merged mesh
//   - its material changes colour or glow: copied every frame
//   - it gets another material, or a shader of its own: drawn on its own from then on
// Meshes the merged shader cannot draw exactly (textures of their own, people, spinning fans) are left alone.
//
// Far away a landmark is drawn from simpler lists of the same corners (its "levels"): a level is used only where
// what it loses is smaller than a pixel or so on this screen (SHARP). levels.ts says how they are made.
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Hero } from './hero';
import { canMerge, MergedMaterial } from './merged_material';
import type { LevelsDone, LevelsJob } from './levels.worker';

/** one real mesh inside a merged one */
interface Part {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  side: THREE.Side;
  transparent: boolean;
  /** its place when it was merged (world), and whether it has left it */
  home: Float32Array;
  moved: boolean;
  /** seconds it has been back in its place */
  back: number;
  /** drawn by the merged mesh right now */
  on: boolean;
  cast: boolean;
  /** under a DET_ node */
  detail: boolean;
  /** given up: drawn on its own for good */
  out: boolean;
  /** its pieces of the pack's full index list, one per level */
  from: number[];
  count: number[];
  /** the level it is drawn at, by its own distance: the far end of a long building is simpler than the near one */
  level: number;
  centre: THREE.Vector3;
  radius: number;
}

/** one merged mesh: parts of one group that can share a draw call */
interface Pack {
  mesh: THREE.Mesh;
  mat: MergedMaterial;
  parts: Part[];
  full: Uint32Array;
  index: THREE.BufferAttribute;
  cast: number;
  total: number;
  dirty: boolean;
}

/** the merged meshes of one node: the outside of a building, or one INT_ group */
interface Bundle {
  hero: Hero;
  node: THREE.Object3D;
  interior: boolean;
  packs: Pack[];
  /** the same for the instanced copies */
  copies: { im: THREE.InstancedMesh; hidden: THREE.InstancedMesh[] }[];
  /** meshes that could not join: on a phone they are not drawn while they are only a few pixels tall */
  loose: { mesh: THREE.Mesh; centre: THREE.Vector3; radius: number; tiny: boolean }[];
  bytes: number;
  /** seconds since it was last in use (interiors are given back) */
  idle: number;
  /** seconds until the levels of its parts are looked at again */
  look: number;
}

/** no camera looks at this */
const NOWHERE = 0;
const DEFAULT = 1;
/** a moved part rejoins after this many seconds in its place */
const SETTLE = 1.5;
/** interiors far away for this long give their memory back */
const KEEP_INTERIOR = 45;
/** milliseconds of building work per frame */
const SLICE = 3;
/** wait after a model's arrival: plugins dress it first */
const DRESS = 1.2;

/** the largest error of each level, in metres; level 0 is the model as it was made */
const LEVELS = [0, 0.04, 0.12, 0.3, 0.8];
/** how many pixels that error may be on the screen (what is really lost is half of it, see levels.ts): desktop, phone, phone on the low tier */
const SHARP = [0.7, 2, 2.5];
/** a mesh of its own that is smaller than this many pixels is not worth a phone's draw call */
const TINY = 5;

const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();

const topInterior = (o: THREE.Object3D, stop: THREE.Object3D): THREE.Object3D | null => {
  let found: THREE.Object3D | null = null;
  for (let n: THREE.Object3D | null = o; n && n !== stop; n = n.parent) if (n.name.startsWith('INT_')) found = n;
  return found;
};
const under = (o: THREE.Object3D, prefix: string, stop: THREE.Object3D): boolean => {
  for (let n: THREE.Object3D | null = o; n && n !== stop; n = n.parent) if (n.name.startsWith(prefix)) return true;
  return false;
};

export class Merged {
  private bundles: Bundle[] = [];
  private queue: { hero: Hero; node: THREE.Object3D; interior: boolean; after: number }[] = [];
  private job: Generator<void, Bundle | null> | null = null;
  private jobFor: { hero: Hero; node: THREE.Object3D } | null = null;
  private compiling = 0;
  private clock = 0;
  private turn = 0;
  private on = true;
  /** milliseconds the longest single step of building work took, and which it was (for the checks) */
  longest = 0;
  longestOf = '';
  private step = 0;
  /** makes the levels; false when there is none: then everything is drawn as it was made */
  private worker: Worker | null | false = null;
  private answers = new Map<number, (lists: Uint32Array[][] | null) => void>();
  private asked = 0;
  /** the job under way waits for the worker */
  private waiting = false;
  /** metres of distance per metre of error at which that error is too small to see */
  private reach = 1e9;
  /** height in pixels of a thing one metre tall, one metre away */
  private pixels = 1;

  constructor(private game: Game) {}

  /** The level a thing `d` metres away is drawn at; `now` is its present one (a little slack before going finer). */
  levelAt(d: number, now: number): number {
    let level = 0;
    while (level < LEVELS.length - 1 && LEVELS[level + 1] * this.reach < d * (level + 1 <= now ? 1.12 : 1)) level++;
    return level;
  }

  /** The simpler lists of a set of parts, made by the worker; null when they cannot be had. */
  private ask(job: Omit<LevelsJob, 'id'>): Promise<Uint32Array[][] | null> {
    if (this.worker === null) {
      try {
        if (this.game.url.get('levels') === '0') throw new Error('switched off');
        const w = new Worker(new URL('./levels.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<LevelsDone>) => {
          this.answers.get(e.data.id)?.(e.data.lists);
          this.answers.delete(e.data.id);
        };
        w.onerror = () => {
          this.worker = false;
          for (const f of this.answers.values()) f(null);
          this.answers.clear();
        };
        this.worker = w;
      } catch {
        this.worker = false;
      }
    }
    const w = this.worker;
    if (!w) return Promise.resolve(null);
    const id = ++this.asked;
    return new Promise((done) => {
      this.answers.set(id, done);
      w.postMessage({ id, ...job }, [job.pos.buffer, job.nor.buffer]);
    });
  }

  /** Off: every landmark is drawn mesh by mesh again (`?merge=0`, and the comparison in tests/perf_views.mjs). */
  get enabled(): boolean {
    return this.on;
  }
  set enabled(v: boolean) {
    if (v === this.on) return;
    this.on = v;
    for (const b of this.bundles) this.show(b, v);
  }

  /** True when nothing is waiting to be merged. */
  get settled(): boolean {
    return !this.on || (!this.queue.length && !this.job && !this.compiling);
  }

  /** What it holds: merged meshes, the real meshes they stand for, and megabytes. */
  stats(): { bundles: number; meshes: number; parts: number; megabytes: number; longestMs: number; longestOf: string } {
    const packs = this.bundles.flatMap((b) => b.packs);
    return {
      bundles: this.bundles.length,
      meshes: packs.length + this.bundles.reduce((a, b) => a + b.copies.length, 0),
      parts: packs.reduce((a, p) => a + p.parts.length, 0),
      megabytes: +(this.bundles.reduce((a, b) => a + b.bytes, 0) / 1e6).toFixed(1),
      longestMs: +this.longest.toFixed(1),
      longestOf: this.longestOf,
    };
  }

  /** A model has arrived: its outside is merged as soon as the plugins have had their turn with it. */
  add(hero: Hero): void {
    this.queue.push({ hero, node: hero.root, interior: false, after: this.clock + DRESS });
  }

  /** Something is about to move this node (a door): draw it on its own from this frame on. */
  wake(node: THREE.Object3D): void {
    for (const b of this.bundles) {
      for (const p of b.packs) {
        for (const part of p.parts) {
          if (part.moved) continue;
          for (let n: THREE.Object3D | null = part.mesh; n && n !== b.node; n = n.parent) {
            if (n !== node) continue;
            part.moved = true;
            part.back = 0;
            this.settle(p, part);
            break;
          }
        }
        if (p.dirty) this.emit(p);
      }
    }
  }

  // ------------------------------------------------------------------ per frame

  /** `near`: the landmarks with their interior on show. Runs before the frame is drawn. */
  update(dt: number): void {
    this.clock += dt;
    if (!this.on) return;
    this.build();
    const cam = this.game.camera.position;
    const n = this.bundles.length;
    if (!n) return;
    const g = this.game;
    const q = g.quality;
    const pixels = (window.innerHeight * q.pixelRatio) / 2 / Math.tan((g.camera.fov * Math.PI) / 360);
    this.pixels = pixels;
    this.reach = pixels / SHARP[q.phone ? (q.tier === 'low' ? 2 : 1) : 0];
    this.turn = (this.turn + 1) % n;
    for (let i = n - 1; i >= 0; i--) {
      const b = this.bundles[i];
      if (b.interior) {
        if (b.hero.interiorVisible) b.idle = 0;
        else if ((b.idle += dt) > KEEP_INTERIOR) {
          this.drop(b);
          continue;
        }
        if (!b.hero.interiorVisible) continue;
      }
      // close by, changes are looked for every frame; far away each building gets its turn
      const d = cam.distanceTo(b.hero.centre) - b.hero.radius;
      const close = d < 45;
      if ((b.look -= dt) <= 0) {
        b.look = 0.25;
        for (const o of b.loose) {
          const tall = (2 * o.radius * this.pixels) / Math.max(1, cam.distanceTo(o.centre));
          const tiny = tall < (o.tiny ? TINY * 1.2 : TINY);
          if (tiny === o.tiny) continue;
          o.tiny = tiny;
          o.mesh.layers.mask = tiny ? NOWHERE : DEFAULT;
        }
        for (const p of b.packs) {
          for (const part of p.parts) {
            const level = this.levelAt(cam.distanceTo(part.centre) - part.radius, part.level);
            if (level === part.level) continue;
            part.level = level;
            if (part.on) p.dirty = true;
          }
        }
      }
      if (close || i === this.turn) this.check(b, close ? dt : dt * n);
      else for (const p of b.packs) if (p.dirty) this.emit(p);
    }
  }

  /** An interior is wanted from now on (called when its group is switched on). */
  wantInterior(hero: Hero): void {
    if (!this.on) return;
    for (const node of hero.interiors) {
      if (this.bundles.some((b) => b.node === node) || this.queue.some((q) => q.node === node) || this.jobFor?.node === node) continue;
      // not before the outside: that waits for the plugins
      const outside = this.queue.find((q) => q.hero === hero && !q.interior);
      this.queue.push({ hero, node, interior: true, after: outside ? outside.after : this.clock });
    }
  }

  /** Look at every part of a bundle for what plugins did to it since. */
  private check(b: Bundle, dt: number): void {
    for (const p of b.packs) {
      for (const part of p.parts) {
        if (part.out) continue;
        const { mesh, mat } = part;
        if (mesh.material !== mat || mat.transparent !== part.transparent || mat.side !== part.side || !canMerge(mat) || !this.belongs(mesh, b.node)) {
          part.out = true;
        } else {
          const e = mesh.matrixWorld.elements;
          const h = part.home;
          let away = false;
          for (let k = 0; k < 16; k++) if (Math.abs(e[k] - h[k]) > 2e-4) away = true;
          if (away) {
            part.moved = true;
            part.back = 0;
          } else if (part.moved && (part.back += dt) > SETTLE) part.moved = false;
          if (part.cast !== mesh.castShadow) {
            part.cast = mesh.castShadow;
            p.dirty = true;
          }
        }
        this.settle(p, part);
      }
      if (p.dirty) this.emit(p);
    }
  }

  private belongs(o: THREE.Object3D, node: THREE.Object3D): boolean {
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n === node) return true;
    return false;
  }

  /** Decide who draws a part: the merged mesh, or the real one. */
  private settle(p: Pack, part: Part): void {
    let shown = part.mesh.visible && part.mat.visible;
    for (let n = part.mesh.parent; shown && n && n !== p.mesh.parent; n = n.parent) if (!n.visible) shown = false;
    const own = part.out || part.moved;
    const on = shown && !own;
    if (on !== part.on) {
      part.on = on;
      p.dirty = true;
    }
    part.mesh.layers.mask = own ? DEFAULT : NOWHERE;
  }

  /** Write the index list of the parts that are on: first those that cast a shadow, then the others. */
  private emit(p: Pack): void {
    p.dirty = false;
    const a = p.index.array as Uint32Array;
    let n = 0;
    for (const cast of [true, false]) {
      for (const part of p.parts) {
        if (!part.on || part.cast !== cast) continue;
        const l = part.level;
        a.set(p.full.subarray(part.from[l], part.from[l] + part.count[l]), n);
        n += part.count[l];
      }
      if (cast) p.cast = n;
    }
    p.total = n;
    p.index.clearUpdateRanges();
    p.index.addUpdateRange(0, n);
    p.index.needsUpdate = true;
    p.mesh.geometry.setDrawRange(0, n);
    p.mesh.visible = this.on && n > 0;
    p.mesh.castShadow = p.cast > 0;
  }

  private show(b: Bundle, on: boolean): void {
    for (const p of b.packs) {
      for (const part of p.parts) part.mesh.layers.mask = on && !part.out && !part.moved ? NOWHERE : DEFAULT;
      p.mesh.visible = on && p.total > 0;
    }
    for (const o of b.loose) {
      o.mesh.layers.mask = DEFAULT;
      o.tiny = false;
    }
    b.look = 0;
    for (const c of b.copies) {
      c.im.layers.mask = on ? DEFAULT : NOWHERE;
      for (const im of c.hidden) im.layers.mask = on ? NOWHERE : DEFAULT;
    }
  }

  private drop(b: Bundle): void {
    this.show(b, false);
    for (const p of b.packs) {
      p.mesh.removeFromParent();
      p.mesh.geometry.dispose();
      p.mat.dispose();
    }
    this.bundles.splice(this.bundles.indexOf(b), 1);
  }

  // ------------------------------------------------------------------ building, a slice per frame

  private build(): void {
    const t0 = performance.now();
    while (performance.now() - t0 < SLICE && !this.waiting) {
      if (!this.job) {
        const i = this.queue.findIndex((q) => q.after <= this.clock);
        if (i < 0) break;
        const [q] = this.queue.splice(i, 1);
        this.jobFor = q;
        this.job = this.make(q.hero, q.node, q.interior);
        this.step = 0;
      }
      const t1 = performance.now();
      const what = this.jobFor?.hero.id ?? '';
      try {
        const r = this.job.next();
        if (r.done) {
          this.job = this.jobFor = null;
          if (r.value) void this.install(r.value);
        }
      } catch (err) {
        console.error('[merged] a landmark stays in pieces', this.jobFor?.hero.id, err);
        this.job = this.jobFor = null;
      }
      const ms = performance.now() - t1;
      if (ms > this.longest) {
        this.longest = ms;
        this.longestOf = `${what}, step ${this.step}`;
      }
      this.step++;
    }
  }

  /** Shaders first, then the merged meshes take over from the real ones between two frames. */
  private async install(b: Bundle): Promise<void> {
    this.compiling++;
    const g = this.game;
    const holder = new THREE.Group();
    for (const p of b.packs) holder.add(p.mesh);
    for (const c of b.copies) holder.add(c.im);
    try {
      await g.renderer.compileAsync(holder, g.camera, g.scene);
    } catch {
      /* compiled on first draw instead */
    }
    this.compiling--;
    for (const p of b.packs) {
      b.node.add(p.mesh);
      p.mesh.updateMatrixWorld(true);
    }
    for (const c of b.copies) {
      b.hero.copyMerged.push(c.im);
      g.heroes.group.add(c.im);
    }
    b.hero.copyMask = -1; // the copies' list of places is written again, now for the merged ones too
    this.bundles.push(b);
    this.show(b, this.on);
    this.check(b, 0);
    for (const p of b.packs) {
      this.emit(p);
      // the real buffers leave the graphics card (they come back by themselves if a part is drawn again)
      for (const part of p.parts) if (part.on) part.mesh.geometry.dispose();
    }
  }

  private *make(hero: Hero, node: THREE.Object3D, interior: boolean): Generator<void, Bundle | null> {
    const groups = new Map<string, THREE.Mesh[]>();
    node.updateWorldMatrix(true, true);
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
      if (!canMerge(mesh.material) || mesh.renderOrder !== 0 || mesh.customDepthMaterial || !mesh.frustumCulled || mesh.layers.mask !== DEFAULT) return;
      const g = mesh.geometry;
      if (!g.attributes.position || !g.attributes.normal || Object.keys(g.morphAttributes).length || g.groups.length) return;
      if (under(mesh, 'ANIM_', hero.root)) return;
      if (!interior && topInterior(mesh, hero.root)) return;
      const m = mesh.material;
      const key = m.transparent ? `t${m.side}${m.depthWrite}${m.forceSinglePass}` : `o${mesh.receiveShadow}`;
      const list = groups.get(key);
      if (list) list.push(mesh);
      else groups.set(key, [mesh]);
    });
    const b: Bundle = { hero, node, interior, packs: [], copies: [], loose: [], bytes: 0, idle: 0, look: 0 };
    for (const list of groups.values()) {
      if (list.length < 2 && !hero.instanced.length) continue;
      let rest = list;
      while (rest.length) {
        const mat = new MergedMaterial(rest[0].material as THREE.MeshStandardMaterial);
        const fit = rest.filter((q) => mat.slotFor(q.material as THREE.MeshStandardMaterial) >= 0);
        rest = rest.filter((q) => !fit.includes(q));
        yield* this.pack(b, fit, mat);
      }
    }
    if (!interior && this.game.quality.phone) {
      const joined = new Set(b.packs.flatMap((p) => p.parts.map((q) => q.mesh)));
      node.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || joined.has(mesh) || mesh.layers.mask !== DEFAULT || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh || !mesh.frustumCulled || topInterior(mesh, hero.root)) return;
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        const ball = mesh.geometry.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld);
        b.loose.push({ mesh, centre: ball.center, radius: ball.radius, tiny: false });
      });
    }
    return b.packs.length ? b : null;
  }

  private *pack(b: Bundle, list: THREE.Mesh[], mat: MergedMaterial): Generator<void> {
    const flip = (m: THREE.Mesh): boolean => !mat.transparent && (m.material as THREE.Material).side === THREE.DoubleSide;
    let verts = 0;
    let idx = 0;
    for (const m of list) {
      const k = flip(m) ? 2 : 1;
      const n = m.geometry.attributes.position.count;
      verts += n * k;
      idx += (m.geometry.index?.count ?? n) * k;
    }
    const pos = new Float32Array(verts * 3);
    const nor = new Int16Array(verts * 4);
    const uv = new Float32Array(verts * 2);
    const mix = new Uint8Array(verts * 4);
    let full = new Uint32Array(idx);
    /** the parts as the worker wants them */
    const plain: { v0: number; n: number; list: Uint32Array; twice: boolean }[] = [];
    const parts: Part[] = [];
    _inv.copy(b.node.matrixWorld).invert();
    const toNode = _inv.clone();
    let v0 = 0;
    let i0 = 0;
    for (const mesh of list) {
      const g = mesh.geometry;
      const m = mesh.material as THREE.MeshStandardMaterial;
      const P = g.attributes.position;
      const N = g.attributes.normal;
      const U = g.attributes.uv;
      const C = m.vertexColors ? g.attributes.color : undefined;
      const slot = mat.slotFor(m);
      const n = P.count;
      const twice = flip(mesh);
      _m.multiplyMatrices(toNode, mesh.matrixWorld);
      _n.getNormalMatrix(_m);
      const mirrored = _m.determinant() < 0;
      const e = _m.elements.slice();
      const home = Float32Array.from(mesh.matrixWorld.elements); // (it may move while this goes on)
      const ne = _n.elements.slice();
      for (let i = 0; i < n; i++) {
        const x = P.getX(i);
        const y = P.getY(i);
        const z = P.getZ(i);
        const o = v0 + i;
        pos[o * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        pos[o * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        pos[o * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const a = N.getX(i);
        const c = N.getY(i);
        const d = N.getZ(i);
        _v.set(ne[0] * a + ne[3] * c + ne[6] * d, ne[1] * a + ne[4] * c + ne[7] * d, ne[2] * a + ne[5] * c + ne[8] * d).normalize();
        nor[o * 4] = Math.round(_v.x * 32767);
        nor[o * 4 + 1] = Math.round(_v.y * 32767);
        nor[o * 4 + 2] = Math.round(_v.z * 32767);
        if (U) {
          uv[o * 2] = U.getX(i);
          uv[o * 2 + 1] = U.getY(i);
        }
        mix[o * 4] = C ? Math.round(Math.sqrt(Math.min(1, C.getX(i))) * 255) : 255;
        mix[o * 4 + 1] = C ? Math.round(Math.sqrt(Math.min(1, C.getY(i))) * 255) : 255;
        mix[o * 4 + 2] = C ? Math.round(Math.sqrt(Math.min(1, C.getZ(i))) * 255) : 255;
        mix[o * 4 + 3] = slot;
        if ((i & 8191) === 8191) yield;
      }
      const I = g.index;
      const count = I ? I.count : n;
      for (let i = 0; i < count; i += 3) {
        const p = v0 + (I ? I.getX(i) : i);
        const q = v0 + (I ? I.getX(i + 1) : i + 1);
        const r = v0 + (I ? I.getX(i + 2) : i + 2);
        full[i0 + i] = p;
        full[i0 + i + 1] = mirrored ? r : q;
        full[i0 + i + 2] = mirrored ? q : r;
      }
      let total = count;
      if (twice) {
        // a surface seen from both sides: the same again, facing the other way
        pos.copyWithin((v0 + n) * 3, v0 * 3, (v0 + n) * 3);
        uv.copyWithin((v0 + n) * 2, v0 * 2, (v0 + n) * 2);
        mix.copyWithin((v0 + n) * 4, v0 * 4, (v0 + n) * 4);
        for (let k = v0 * 4; k < (v0 + n) * 4; k++) nor[k + n * 4] = -nor[k];
        for (let i = 0; i < count; i += 3) {
          full[i0 + count + i] = full[i0 + i] + n;
          full[i0 + count + i + 1] = full[i0 + i + 2] + n;
          full[i0 + count + i + 2] = full[i0 + i + 1] + n;
        }
        total *= 2;
      }
      if (!g.boundingSphere) g.computeBoundingSphere();
      const ball = g.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld);
      parts.push({
        mesh, mat: m, side: m.side, transparent: m.transparent, home, moved: false, back: 0,
        on: false, cast: mesh.castShadow, detail: under(mesh, 'DET_', b.hero.root), out: false, from: [i0], count: [total], level: 0, centre: ball.center, radius: ball.radius,
      });
      const start = v0;
      plain.push({ v0, n, list: full.slice(i0, i0 + count).map((i) => i - start), twice });
      v0 += n * (twice ? 2 : 1);
      i0 += total;
      yield;
    }
    yield;
    const errors = LEVELS.slice(1);
    let lists: Uint32Array[][] | null = null;
    this.waiting = true;
    void this.ask({ pos: pos.slice(), nor: nor.slice(), parts: plain.map(({ v0, n, list }) => ({ v0, n, list })), errors }).then((r) => {
      lists = r;
      this.waiting = false;
    });
    yield;
    const made = lists as Uint32Array[][] | null;
    if (made) {
      const size = made.reduce((a, l, k) => a + l.reduce((b, q) => b + q.length, 0) * (plain[k].twice ? 2 : 1), 0);
      const all = new Uint32Array(idx + size);
      all.set(full);
      full = all;
    }
    for (let k = 0; k < parts.length; k++) {
      const { v0: start, n, twice } = plain[k];
      for (let level = 0; level < errors.length; level++) {
        const list = made?.[k][level];
        if (!list) {
          // no worker: every level is the model as it was made
          parts[k].from.push(parts[k].from[0]);
          parts[k].count.push(parts[k].count[0]);
          continue;
        }
        const m = list.length;
        for (let i = 0; i < m; i++) full[i0 + i] = list[i] + start;
        if (twice) {
          for (let i = 0; i < m; i += 3) {
            full[i0 + m + i] = full[i0 + i] + n;
            full[i0 + m + i + 1] = full[i0 + i + 2] + n;
            full[i0 + m + i + 2] = full[i0 + i + 1] + n;
          }
        }
        parts[k].from.push(i0);
        parts[k].count.push(twice ? m * 2 : m);
        i0 += twice ? m * 2 : m;
      }
      if (k % 8 === 7) yield;
    }
    const index = new THREE.BufferAttribute(new Uint32Array(idx), 1);
    index.setUsage(THREE.DynamicDrawUsage);
    const attrs: Record<string, THREE.BufferAttribute> = {
      position: new THREE.BufferAttribute(pos, 3),
      normal: new THREE.BufferAttribute(nor, 4, true),
      uv: new THREE.BufferAttribute(uv, 2),
      aMix: new THREE.BufferAttribute(mix, 4, true),
    };
    const geometry = (ix: THREE.BufferAttribute): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      for (const k of Object.keys(attrs)) g.setAttribute(k, attrs[k]);
      g.setIndex(ix);
      return g;
    };
    const geo = geometry(index);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `merged:${b.hero.id}`;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = list[0].receiveShadow;
    const pack: Pack = { mesh, mat, parts, full, index, cast: 0, total: 0, dirty: true };
    this.wire(mesh, mat, () => pack.cast, () => pack.total);
    b.packs.push(pack);
    b.bytes += pos.byteLength + nor.byteLength + uv.byteLength + mix.byteLength + full.byteLength + index.array.byteLength;

    // the copies: the same vertices with lists of their own, one for the building and one for its small detail
    if (b.interior || !b.hero.instanced.length) return;
    for (const detail of [false, true]) {
      const mine: { part: Part; im: THREE.InstancedMesh }[] = [];
      for (const part of parts) {
        if (part.detail !== detail || under(part.mesh, 'DOOR_', b.hero.root)) continue;
        const im = b.hero.instanced.find((q) => q.geometry === part.mesh.geometry && q.material === part.mat && !mine.some((o) => o.im === q));
        if (im) mine.push({ part, im });
      }
      if (!mine.length) continue;
      for (let level = 0; level < LEVELS.length; level++) {
        const a = new Uint32Array(mine.reduce((s, o) => s + o.part.count[level], 0));
        if (!a.length) break;
        let n = 0;
        let cast = 0;
        for (const c of [true, false]) {
          for (const o of mine) {
            if (o.im.castShadow !== c) continue;
            a.set(full.subarray(o.part.from[level], o.part.from[level] + o.part.count[level]), n);
            n += o.part.count[level];
          }
          if (c) cast = n;
        }
        const cg = geometry(new THREE.BufferAttribute(a, 1));
        cg.boundingSphere = geo.boundingSphere;
        const im = new THREE.InstancedMesh(cg, mat, b.hero.copyMats.length);
        im.name = `merged:${b.hero.id}:copies`;
        im.userData.detail = detail;
        im.userData.level = level;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.count = 0;
        im.visible = false;
        im.frustumCulled = false;
        im.matrixAutoUpdate = false;
        im.castShadow = cast > 0;
        im.receiveShadow = mesh.receiveShadow;
        const casters = cast;
        const whole = n;
        this.wire(im, mat, () => casters, () => whole);
        b.copies.push({ im, hidden: level ? [] : mine.map((o) => o.im) });
        b.bytes += a.byteLength;
      }
    }
  }

  /** The colour pass draws everything with this frame's material values; the shadow pass only what casts. */
  private wire(mesh: THREE.Mesh, mat: MergedMaterial, cast: () => number, total: () => number): void {
    mesh.onBeforeRender = () => mat.refresh();
    const im = mesh as THREE.InstancedMesh;
    let all = 0;
    mesh.onBeforeShadow = () => {
      mesh.geometry.setDrawRange(0, cast());
      if (!im.isInstancedMesh) return;
      all = im.count;
      im.count = im.userData.near ?? all;
    };
    mesh.onAfterShadow = () => {
      mesh.geometry.setDrawRange(0, total());
      if (im.isInstancedMesh) im.count = all;
    };
  }
}
