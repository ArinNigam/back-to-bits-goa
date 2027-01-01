// Hero models: hand-built GLB buildings (made in Blender, see blender/bgr.py and docs/ENGINE.md) that
// replace the generic extruded OSM boxes. The GLB carries everything the game needs through node
// names and custom properties, so adding a landmark never means touching engine code:
//
//   COL_box_* / COL_ramp_*   collision cuboid (an empty: position, rotation, scale = half extents;
//                            or a mesh: its bounding box). Never rendered.
//   COL_cyl_*                vertical cylinder (empty: scale x = radius, scale up-axis = half height)
//   COL_mesh_*               triangle-mesh collider from the node's geometry. Never rendered.
//   <any mesh> + collide     custom property collide = "box" | "mesh" on a visible mesh
//   MK_<type>_<name>         marker (an empty) with custom properties: spawn, sign, zone, light, npc, seat, ...
//   DOOR_<name>              a door leaf whose origin is the hinge; opens by itself or with E
//   ANIM_spin_<name>         spins about its up axis (ceiling fans)
//   INT_<name>               interior group: hidden when the camera is far away
//   DET_<name>               small detail group: hidden beyond the detail distance
//
// Placement comes from src/heroes/<id>.hero.json (auto-discovered).
import * as THREE from 'three';
import { english } from './label_en';
import type { Game, System } from '../core/game';
import { loadGLTF } from '../player/avatar';
import { json } from '../core/net';
import { RAPIER, WORLD_GROUPS } from '../physics/physics';
import { applyMaterialConvention } from './detail';
import { Merged } from './merged';
import { FarGround } from './ground_one';

export interface HeroCopy {
  id: string;
  x: number;
  z: number;
  /** degrees counter-clockwise from east (north-up map) that the model's local +X points to */
  angle?: number;
  y?: number;
  replaces?: string[];
  /** values for {placeholders} in sign texts */
  vars?: Record<string, string>;
}

export interface HeroSpec extends HeroCopy {
  /** url of the GLB relative to the site root, e.g. "models/ah_hostel.glb" */
  glb: string;
  yOffset?: number;
  /** interiors (INT_ nodes) are drawn only when the camera is within this many metres of the building */
  interiorDistance?: number;
  detailDistance?: number;
  /** exterior-only instanced copies of the same model at other footprints */
  copies?: HeroCopy[];
  /** lower loads first; heroes with priority <= 0 are loaded before the game starts */
  priority?: number;
  disabled?: boolean;
}

export interface Marker {
  hero: string;
  /** id of the copy this marker belongs to (same as hero for the primary placement) */
  placement: string;
  type: string;
  name: string;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** for characters and spawns: radians about +y, 0 faces +z (same as Player.heading) */
  heading: number;
  /** world scale of the empty; zones and colliders use it as half extents */
  scale: THREE.Vector3;
  extras: Record<string, any>;
  /** the scene node (primary placement only) */
  node: THREE.Object3D | null;
}

/** one entry of public/data/heroes.json */
interface PlannedMarker {
  /** node name as the loader will spell it */
  n: string;
  /** column-major 4x4 matrix in the model's frame */
  m: number[];
  e?: Record<string, any>;
  /** 1 = inside an INT_ group (exterior-only copies do not get it) */
  i?: 1;
}

interface Zone {
  id: string;
  name: string;
  inv: THREE.Matrix4;
  volume: number;
  extras: Record<string, any>;
}

interface Door {
  id: string;
  node: THREE.Object3D;
  body: RAPIER.RigidBody;
  base: THREE.Quaternion; // world rotation when closed
  local: THREE.Quaternion; // local rotation when closed
  pivot: THREE.Vector3;
  centre: THREE.Vector3; // world centre of the closed leaf
  normal: THREE.Vector3; // world direction the closed leaf faces
  maxAngle: number;
  swing: number; // 0 = away from the player, +1 / -1 = fixed direction
  auto: boolean;
  locked: boolean | string;
  angle: number;
  target: number;
  closeTimer: number;
}

interface Spinner {
  node: THREE.Object3D;
  speed: number;
}

interface PoolLight {
  position: THREE.Vector3;
  color: THREE.Color;
  power: number;
  range: number;
  always: boolean;
  /** metres of head start when the nearest few are picked (stage lights over path lamps) */
  lead?: number;
}

interface Sign {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _box = new THREE.Box3();
const _sphere = new THREE.Sphere();
const UP = new THREE.Vector3(0, 1, 0);
/** copies nearer than this are always drawn: out of view they can still throw a shadow into it */
const COPY_SHADOW_KEEP = 110;
/** railings, grills and the like on copies are only drawn this close */
const COPY_DETAIL_DISTANCE = 130;
/** a landmark further than this from the camera has nothing moving that could be seen */
const ASLEEP = 150;

function underPrefix(o: THREE.Object3D, prefixes: string[], stop: THREE.Object3D): boolean {
  let n: THREE.Object3D | null = o;
  while (n && n !== stop) {
    for (const p of prefixes) if (n.name.startsWith(p)) return true;
    n = n.parent;
  }
  return false;
}

export class Hero {
  readonly root = new THREE.Group();
  readonly markers: Marker[] = [];
  readonly colliders: RAPIER.Collider[] = [];
  readonly centre = new THREE.Vector3();
  radius = 10;
  interiors: THREE.Object3D[] = [];
  details: THREE.Object3D[] = [];
  /** exterior meshes of the instanced copies */
  instanced: THREE.InstancedMesh[] = [];
  /** per copy: its root matrix and a bounding sphere, used to draw only the copies that can be seen */
  copyMats: THREE.Matrix4[] = [];
  copySpheres: THREE.Sphere[] = [];
  /** per instanced mesh: its matrix inside the model, and whether it is small detail (DET_) */
  copyRel: THREE.Matrix4[] = [];
  copyDetail: boolean[] = [];
  /** the merged forms of the copies (merged.ts), drawn at the same places */
  copyMerged: THREE.InstancedMesh[] = [];
  /** which copies are drawn right now (bit per copy): all meshes, and the detail meshes */
  copyMask = -1;
  copyDetailMask = -1;
  /** how simply each copy is drawn at its distance (merged.ts) */
  copyLevel: number[] = [];
  /** how many of them are near enough to matter for shadows */
  copyNear = -1;
  interiorVisible = true;
  detailVisible = true;

  constructor(readonly spec: HeroSpec) {
    this.root.name = `hero:${spec.id}`;
  }

  get id(): string {
    return this.spec.id;
  }

  markersOf(type: string): Marker[] {
    return this.markers.filter((m) => m.type === type);
  }

  marker(type: string, name?: string): Marker | undefined {
    return this.markers.find((m) => m.type === type && (name === undefined || m.name === name));
  }

  /** A named node of the primary placement (for plugin-specific behaviour). */
  node(name: string): THREE.Object3D | undefined {
    return this.root.getObjectByName(name);
  }
}

// lazy on purpose: one malformed placement file must not take the whole game down
const specModules = import.meta.glob<HeroSpec>('../heroes/*.hero.json', { import: 'default' });
let specLoads: Promise<(HeroSpec | null)[]> | null = null;

/** Start reading the placement files. The boot calls this in its first moment; `probe()` picks the result up. */
export function preloadSpecs(): Promise<(HeroSpec | null)[]> {
  specLoads ??= Promise.all(
    Object.entries(specModules).map(async ([path, load]) => {
      try {
        return await load();
      } catch (err) {
        console.error(`[hero] bad placement file ${path}`, err);
        return null;
      }
    }),
  );
  return specLoads;
}

/** Distance from (x, z) to the nearest placement of a model (its copies count). */
export function specDistance(s: HeroSpec, x: number, z: number): number {
  let d = Math.hypot(s.x - x, s.z - z);
  for (const c of s.copies ?? []) d = Math.min(d, Math.hypot(c.x - x, c.z - z));
  return d;
}

/** True for the models that must be in place before the first frame: near the start point, or priority <= 0. */
export function isFirstWave(s: HeroSpec, x: number, z: number, radius: number): boolean {
  return (s.priority ?? 50) <= 0 || specDistance(s, x, z) <= radius;
}

export class Heroes implements System {
  specs: HeroSpec[] = [];
  readonly loaded = new Map<string, Hero>();
  readonly group = new THREE.Group();
  /** draws each building with one call per kind instead of one per mesh (merged.ts); `?merge=0` turns it off */
  readonly merged: Merged;
  /** the far ground in one draw call, on phones (ground_one.ts) */
  ground: FarGround | null = null;
  /** ids of the GLBs that exist on the server (filled by probe()) */
  readonly available = new Set<string>();
  private waiters = new Map<string, ((h: Hero | null) => void)[]>();
  private failed = new Set<string>();
  private doors: Door[] = [];
  private spinners: Spinner[] = [];
  private zones: Zone[] = [];
  private lights: PoolLight[] = [];
  private signs: Sign[] = [];
  private night: THREE.MeshStandardMaterial[] = [];
  private pool: THREE.PointLight[] = [];
  private slow = 0;
  private zone: Zone | null = null;
  private zoneToastAt = new Map<string, number>();
  private savedFirstPerson: boolean | null = null;
  private indoorTarget = 0;
  private camMax = 14;
  private frustum = new THREE.Frustum();
  /** while a model is being prepared off-scene its nodes collect here instead of in `group` */
  private holder: THREE.Group | null = null;
  private background = false;
  /** set by the plugin loader: told when somebody starts waiting for a model that is not in yet */
  onWait: ((id: string) => void) | null = null;
  /** markers of every model in its own frame, from public/data/heroes.json (tools/hero_manifest.mjs) */
  private manifest: Record<string, { markers: PlannedMarker[] }> = {};
  /** markers of the models that are still on their way: hero id -> "placement|node name" -> marker */
  private planned = new Map<string, Map<string, Marker>>();

  constructor(private game: Game) {
    this.group.name = 'heroes';
    game.scene.add(this.group);
    // three.js works out the world matrix of every object below a parent that updates itself, and the scene always
    // does: thousands of multiplications a frame for buildings that never move. Here only what changed is worked
    // out (doors, fans, whatever a plugin adds or moves), and everything once in a while, in case something was
    // moved without saying so. Landmarks far from the camera ("asleep") are looked at only then.
    const group = this.group;
    let count = -1;
    let frame = 0;
    group.matrixAutoUpdate = false;
    group.updateMatrixWorld = () => {
      const all = group.children.length !== count || ++frame % 30 === 0;
      count = group.children.length;
      for (const o of group.children) if (all || !o.userData.asleep) o.updateMatrixWorld(all);
    };
    this.merged = new Merged(game);
    this.merged.enabled = game.url.get('merge') !== '0';
    // a fixed number of lights from the start: changing the light count later would recompile every shader
    const n = { low: 0, medium: 2, high: 4, ultra: 6 }[game.quality.tier] ?? 2;
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffe2b0, 0, 14, 1.6);
      l.castShadow = false;
      this.pool.push(l);
      this.group.add(l);
    }
  }

  // ------------------------------------------------------------------ loading

  /** Find out which hero GLBs exist, so missing ones fall back to the generic building. */
  async probe(): Promise<void> {
    // ?heroes=a,b loads only those models (faster test runs); ?heroes=none loads no hero at all
    const only = this.game.url.get('heroes')?.split(',').filter(Boolean) ?? null;
    const specs = await preloadSpecs();
    this.specs = specs.filter((s): s is HeroSpec => !!s && !s.disabled && !!s.id && !!s.glb && (!only || only.includes(s.id)));
    try {
      this.manifest = (await json<Record<string, { markers: PlannedMarker[] }>>('data/heroes.json')) ?? {};
    } catch {
      /* no manifest: far models are simply unknown until they arrive */
    }
    await Promise.all(
      this.specs.map(async (s) => {
        // A built game ships the manifest made from its own models, so a model listed there exists: no need to ask.
        if (import.meta.env.PROD && this.manifest[s.glb.replace(/^.*\//, '').replace(/\.glb$/, '')]) {
          this.available.add(s.id);
          return;
        }
        try {
          const r = await fetch(s.glb, { method: 'HEAD' });
          const type = r.headers.get('content-type') ?? '';
          if (r.ok && !type.includes('text/html')) this.available.add(s.id);
        } catch {
          /* missing: keep the generic building */
        }
      }),
    );
  }

  /** OSM building ids that hero models replace (only for GLBs that exist). */
  replacedIds(): Set<string> {
    const out = new Set<string>();
    for (const s of this.specs) {
      if (!this.available.has(s.id)) continue;
      for (const id of s.replaces ?? []) out.add(id);
      for (const c of s.copies ?? []) for (const id of c.replaces ?? []) out.add(id);
    }
    return out;
  }

  /**
   * Work out where the markers of every model will be, from the manifest, before any model is downloaded.
   * `markers(type, true)` then also returns those of models that have not arrived yet (their `node` is null),
   * so plugins can keep doors, seats and signs clear from the first frame. Call once places exist.
   */
  plan(): void {
    const root = new THREE.Object3D();
    const local = new THREE.Matrix4();
    const world = new THREE.Matrix4();
    for (const spec of this.specs) {
      const entry = this.manifest[spec.glb.replace(/^.*\//, '').replace(/\.glb$/, '')];
      if (!entry || !this.available.has(spec.id) || this.loaded.has(spec.id)) continue;
      const map = new Map<string, Marker>();
      const placements: HeroCopy[] = [spec, ...(spec.copies ?? [])];
      placements.forEach((p, i) => {
        this.place(root, p, spec);
        for (const k of entry.markers) {
          if (i > 0 && k.i) continue;
          world.multiplyMatrices(root.matrixWorld, local.fromArray(k.m));
          const marker = this.fillMarker(null, spec.id, p, spec, k.n, world, k.e ?? {});
          map.set(`${p.id}|${k.n}`, marker);
          if (marker.type === 'entrance') this.applyEntrance(marker, i === 0);
        }
      });
      this.planned.set(spec.id, map);
    }
  }

  /** Distance from (x, z) to the nearest placement of a model (its copies count). */
  private distanceTo(s: HeroSpec, x: number, z: number): number {
    return specDistance(s, x, z);
  }

  /** The models that must be in place before the first frame: those near the start point and any with priority <= 0. */
  planFirst(x: number, z: number, radius: number): HeroSpec[] {
    return this.specs.filter((s) => this.available.has(s.id) && isFirstWave(s, x, z, radius));
  }

  /** OSM building ids replaced by the given models. */
  replacedBy(list: HeroSpec[]): Set<string> {
    const out = new Set<string>();
    for (const s of list) {
      for (const id of s.replaces ?? []) out.add(id);
      for (const c of s.copies ?? []) for (const id of c.replaces ?? []) out.add(id);
    }
    return out;
  }

  /** Load a set of models now (before the game starts). */
  async loadFirst(list: HeroSpec[], onProgress?: (done: number, total: number) => void): Promise<void> {
    let done = 0;
    await Promise.all(
      list.map(async (s) => {
        await this.load(s);
        onProgress?.(++done, list.length);
      }),
    );
  }

  /**
   * Load every model that is not in yet, one at a time, nearest to the player first, while the game runs.
   * Each is built off-scene, its shaders are compiled without blocking, and only then does it replace the
   * generic building, so arriving models do not cause a hitch.
   */
  async loadRest(): Promise<void> {
    if (this.background) return;
    this.background = true;
    for (;;) {
      const p = this.game.player?.body.position;
      const px = p?.x ?? 0;
      const pz = p?.z ?? 0;
      const todo = this.specs.filter((s) => this.available.has(s.id) && !this.loaded.has(s.id) && !this.failed.has(s.id));
      if (!todo.length) break;
      todo.sort((a, b) => (a.priority ?? 50) - (b.priority ?? 50) || this.distanceTo(a, px, pz) - this.distanceTo(b, px, pz));
      await this.load(todo[0], true);
      // leave the frame loop some air between models
      await new Promise<void>((r) => setTimeout(r, 60));
    }
    this.background = false;
    this.game.events.emitAny('heroesReady', { count: this.loaded.size });
  }

  /** True once no model is still on its way. */
  get settled(): boolean {
    return !this.specs.some((s) => this.available.has(s.id) && !this.loaded.has(s.id) && !this.failed.has(s.id));
  }

  /** Load everything before returning (tests and tools that want the whole campus at once). */
  async loadAll(onProgress?: (done: number, total: number) => void): Promise<void> {
    const list = this.specs.filter((s) => this.available.has(s.id) && !this.loaded.has(s.id)).sort((a, b) => (a.priority ?? 50) - (b.priority ?? 50));
    await this.loadFirst(list, onProgress);
  }

  get(id: string): Hero | undefined {
    return this.loaded.get(id);
  }

  /** Resolves with the hero once it is in the scene, or null if it is missing or failed. */
  whenLoaded(id: string): Promise<Hero | null> {
    const h = this.loaded.get(id);
    if (h) return Promise.resolve(h);
    if (this.failed.has(id) || !this.specs.some((s) => s.id === id && this.available.has(id))) return Promise.resolve(null);
    this.onWait?.(id);
    return new Promise((resolve) => {
      const list = this.waiters.get(id) ?? [];
      list.push(resolve);
      this.waiters.set(id, list);
    });
  }

  /**
   * Every marker of a type across all loaded heroes. With `planned`, also those of models that are still on
   * their way (position and properties are known from the manifest, `node` is null): use that for layout
   * (keeping doors and seats clear), not for things that need the model to be there.
   */
  markers(type: string, planned = false): Marker[] {
    const out: Marker[] = [];
    for (const h of this.loaded.values()) for (const m of h.markers) if (m.type === type) out.push(m);
    if (planned) for (const map of this.planned.values()) for (const m of map.values()) if (m.type === type) out.push(m);
    return out;
  }

  marker(heroId: string, type: string, name?: string): Marker | undefined {
    return this.loaded.get(heroId)?.marker(type, name);
  }

  /**
   * World transform of one placement of a model (the primary one, or a copy by its id), loaded or not.
   * For things that are positioned in the model's own coordinates. Null for an id nobody has.
   */
  frameOf(placement: string): THREE.Matrix4 | null {
    for (const spec of this.specs) {
      const p = spec.id === placement ? spec : spec.copies?.find((c) => c.id === placement);
      if (!p) continue;
      const o = new THREE.Object3D();
      this.place(o, p, spec);
      return o.matrixWorld.clone();
    }
    return null;
  }

  /**
   * Call `fn` for every marker of a type: those already here, and those of models that arrive later.
   * Use this instead of reading `markers(type)` once, because far models load while the game runs.
   */
  eachMarker(type: string, fn: (m: Marker, hero: Hero) => void): void {
    const run = (hero: Hero) => {
      for (const m of hero.markers) {
        if (m.type !== type) continue;
        try {
          fn(m, hero);
        } catch (err) {
          console.error(`[hero] eachMarker(${type}) handler failed on ${hero.spec.id}:${m.name}`, err);
        }
      }
    };
    for (const h of this.loaded.values()) run(h);
    this.game.events.on('heroLoaded', ({ id }) => {
      const h = this.loaded.get(id);
      if (h) run(h);
    });
  }

  private settle(id: string, hero: Hero | null): void {
    if (!hero) this.failed.add(id);
    for (const fn of this.waiters.get(id) ?? []) fn(hero);
    this.waiters.delete(id);
  }

  async load(spec: HeroSpec, offScene = false): Promise<Hero | null> {
    if (this.loaded.has(spec.id)) return this.loaded.get(spec.id)!;
    try {
      const gltf = await loadGLTF(spec.glb);
      // the same GLB may be used by several specs: clone the node tree, share geometry and materials
      const scene = gltf.scene.userData.heroUsed ? gltf.scene.clone(true) : gltf.scene;
      gltf.scene.userData.heroUsed = true;
      const holder = offScene ? new THREE.Group() : null;
      this.holder = holder;
      let hero: Hero;
      try {
        hero = this.build(spec, scene);
      } finally {
        this.holder = null;
      }
      if (holder) {
        try {
          await this.game.renderer.compileAsync(holder, this.game.camera, this.game.scene);
        } catch {
          /* compiled on first draw instead */
        }
        for (const c of [...holder.children]) this.group.add(c);
      }
      // the generic stand-in (if it was built) makes way
      const b = this.game.buildings;
      if (b) for (const id of this.replacedBy([spec])) b.remove(id);
      this.loaded.set(spec.id, hero);
      this.planned.delete(spec.id);
      this.settle(spec.id, hero);
      this.game.events.emit('heroLoaded', { id: spec.id });
      this.merged.add(hero);
      if (hero.interiorVisible) this.merged.wantInterior(hero);
      return hero;
    } catch (err) {
      console.error(`[hero] ${spec.id} failed`, err);
      this.planned.delete(spec.id);
      this.settle(spec.id, null);
      return null;
    }
  }

  private baseY(p: HeroCopy, spec: HeroSpec): number {
    if (typeof p.y === 'number') return p.y + (spec.yOffset ?? 0);
    const c = this.game.campus;
    const b = p.replaces?.length ? c.buildingsById.get(p.replaces[0]) : undefined;
    return (b?.base ?? c.heightAt(p.x, p.z)) + (spec.yOffset ?? 0);
  }

  private place(root: THREE.Object3D, p: HeroCopy, spec: HeroSpec): void {
    root.position.set(p.x, this.baseY(p, spec), p.z);
    root.rotation.set(0, THREE.MathUtils.degToRad(p.angle ?? 0), 0);
    root.updateMatrixWorld(true);
  }

  private build(spec: HeroSpec, scene: THREE.Object3D): Hero {
    const g = this.game;
    const hero = new Hero(spec);
    const root = hero.root;
    root.add(scene);
    this.place(root, spec, spec);

    const colNodes: THREE.Object3D[] = [];
    const markerNodes: THREE.Object3D[] = [];
    const doorNodes: THREE.Object3D[] = [];
    const spinNodes: THREE.Object3D[] = [];
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      const n = o.name;
      // child meshes inherit their parent's prefix in the name ("DOOR_x__wood"): only the top node counts
      const top = (prefix: string) => !o.parent || !underPrefix(o.parent, [prefix], root);
      if (n.startsWith('COL_')) colNodes.push(o);
      else if (n.startsWith('MK_')) markerNodes.push(o);
      else if (n.startsWith('DOOR_')) top('DOOR_') && doorNodes.push(o);
      else if (n.startsWith('ANIM_spin')) top('ANIM_') && spinNodes.push(o);
      else if (n.startsWith('INT_')) top('INT_') && hero.interiors.push(o);
      else if (n.startsWith('DET_')) top('DET_') && hero.details.push(o);
      if ((o as THREE.Mesh).isMesh && !n.startsWith('COL_')) meshes.push(o as THREE.Mesh);
    });
    const collideMeshes = meshes.filter((m) => m.userData.collide && !underPrefix(m, ['DOOR_', 'ANIM_'], root));

    // bounds of the visible model (before the collider nodes are removed they would not matter anyway)
    _box.makeEmpty();
    for (const m of meshes) _box.expandByObject(m);
    if (_box.isEmpty()) _box.setFromCenterAndSize(root.position, _v.set(10, 10, 10));
    _box.getCenter(hero.centre);
    hero.radius = _box.getSize(_v).length() / 2;

    // ---- materials and shadows
    for (const m of meshes) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      let transparent = false;
      for (const mat of mats) {
        applyMaterialConvention(mat, this.night);
        if (mat.transparent) transparent = true;
      }
      const interior = underPrefix(m, ['INT_'], root);
      const detail = underPrefix(m, ['DET_'], root);
      const wanted = m.userData.shadow;
      m.castShadow = wanted === true || (wanted !== false && !transparent && !interior && !detail);
      m.receiveShadow = !transparent;
    }

    // ---- primary placement: colliders, markers, doors
    const placements: HeroCopy[] = [spec, ...(spec.copies ?? [])];
    const exteriorCols = colNodes.filter((n) => !underPrefix(n, ['INT_'], root));
    const exteriorCollideMeshes = collideMeshes.filter((n) => !underPrefix(n, ['INT_'], root));
    const exteriorMarkers = markerNodes.filter((n) => !underPrefix(n, ['INT_'], root));
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const primary = i === 0;
      if (!primary) this.place(root, p, spec);
      for (const n of primary ? colNodes : exteriorCols) this.addCollider(hero, n);
      for (const n of primary ? collideMeshes : exteriorCollideMeshes) this.addCollider(hero, n, String(n.userData.collide));
      for (const n of primary ? markerNodes : exteriorMarkers) this.addMarker(hero, n, p, spec, primary);
    }
    if (placements.length > 1) {
      // exterior shell of every copy as instanced meshes: the copies cost one draw call per material in total
      const copies = placements.slice(1);
      const exterior = meshes.filter((m) => !underPrefix(m, ['INT_', 'DOOR_', 'ANIM_', 'MK_'], root));
      const inv = new THREE.Matrix4();
      this.place(root, spec, spec);
      inv.copy(root.matrixWorld).invert();
      const rel = exterior.map((m) => new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const copyMats = copies.map((c) => {
        const o = new THREE.Object3D();
        this.place(o, c, spec);
        return o.matrixWorld.clone();
      });
      const localCentre = hero.centre.clone().applyMatrix4(inv);
      hero.copyMats = copyMats;
      hero.copySpheres = copyMats.map((cm) => new THREE.Sphere(localCentre.clone().applyMatrix4(cm), hero.radius));
      exterior.forEach((m, k) => {
        const im = new THREE.InstancedMesh(m.geometry, m.material, copies.length);
        im.name = `${spec.id}:copies:${m.name}`;
        copyMats.forEach((cm, j) => im.setMatrixAt(j, _m.multiplyMatrices(cm, rel[k])));
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = m.castShadow;
        im.receiveShadow = m.receiveShadow;
        // which copies are drawn is decided per copy in cullCopies(), not by one sphere around all of them
        im.frustumCulled = false;
        im.matrixAutoUpdate = false;
        hero.instanced.push(im);
        hero.copyRel.push(rel[k]);
        hero.copyDetail.push(underPrefix(m, ['DET_'], root));
        (this.holder ?? this.group).add(im);
      });
    }
    this.place(root, spec, spec);

    for (const n of doorNodes) this.addDoor(hero, n);
    for (const n of spinNodes) this.spinners.push({ node: n, speed: Number(n.userData.speed ?? 9) });
    for (const n of colNodes) n.removeFromParent();

    // ---- everything that never moves stops recomputing its matrix every frame
    root.traverse((o) => {
      if (underPrefix(o, ['DOOR_', 'ANIM_'], root)) return;
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
    (this.holder ?? this.group).add(root);
    root.updateMatrixWorld(true);
    return hero;
  }

  // ------------------------------------------------------------------ colliders

  private addCollider(hero: Hero, n: THREE.Object3D, forced?: string): void {
    const phys = this.game.physics;
    const kind = forced ?? n.name.split('_')[1] ?? 'box';
    const mesh = n as THREE.Mesh;
    const geo = mesh.isMesh ? mesh.geometry : null;
    n.updateWorldMatrix(true, false);
    n.matrixWorld.decompose(_v, _q, _s);
    _s.set(Math.abs(_s.x), Math.abs(_s.y), Math.abs(_s.z));
    if (kind === 'mesh' && geo) {
      const pos = geo.attributes.position;
      const verts = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) _v2.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld).toArray(verts, i * 3);
      const idx = geo.index ? Uint32Array.from(geo.index.array) : Uint32Array.from({ length: pos.count }, (_, i) => i);
      hero.colliders.push(phys.addTrimesh(verts, idx));
      return;
    }
    // box or cylinder: from the mesh's bounding box, or from the empty's scale (a unit cube of half size 1)
    const half = new THREE.Vector3(1, 1, 1);
    const centre = _v.clone();
    if (geo) {
      if (!geo.boundingBox) geo.computeBoundingBox();
      geo.boundingBox!.getSize(half).multiplyScalar(0.5);
      geo.boundingBox!.getCenter(centre).applyMatrix4(n.matrixWorld);
    }
    half.multiply(_s);
    if (kind === 'cyl') {
      const desc = RAPIER.ColliderDesc.cylinder(Math.max(half.y, 0.01), Math.max(half.x, half.z, 0.01))
        .setTranslation(centre.x, centre.y, centre.z)
        .setRotation(_q)
        .setCollisionGroups(WORLD_GROUPS);
      hero.colliders.push(phys.world.createCollider(desc, phys.fixed));
      return;
    }
    hero.colliders.push(phys.addBoxQuat(centre, half, _q));
  }

  // ------------------------------------------------------------------ markers

  private addMarker(hero: Hero, n: THREE.Object3D, p: HeroCopy, spec: HeroSpec, primary: boolean): void {
    n.updateWorldMatrix(true, false);
    // the marker may already be known from the manifest: keep that object, so whoever holds it sees the model arrive
    const known = this.planned.get(hero.id)?.get(`${p.id}|${n.name}`) ?? null;
    const marker = this.fillMarker(known, hero.id, p, spec, n.name, n.matrixWorld, n.userData as Record<string, any>);
    marker.node = primary ? n : null;
    hero.markers.push(marker);
    const { type, name, position, quaternion, scale, extras } = marker;
    if (type === 'sign') this.addSign(marker);
    else if (type === 'zone') {
      const mat = new THREE.Matrix4().compose(position, quaternion, scale);
      this.zones.push({ id: `${p.id}:${name}`, name, inv: mat.invert(), volume: scale.x * scale.y * scale.z, extras });
    } else if (type === 'entrance') {
      this.applyEntrance(marker, primary);
    } else if (type === 'light') {
      this.lights.push({
        position,
        color: new THREE.Color(extras.color ?? '#ffe2b0'),
        power: Number(extras.power ?? 14),
        range: Number(extras.range ?? 12),
        always: !!extras.always,
        lead: Number(extras.lead ?? 0),
      });
    }
  }

  /** tells the guide arrow and NPCs where the way in is */
  private applyEntrance(m: Marker, primary: boolean): void {
    const place = this.game.places?.get(String(m.extras.place ?? ''));
    if (place && (primary || !place.door)) place.door = { x: m.position.x, z: m.position.z };
  }

  /** Make a marker (or refresh one that was planned from the manifest) from a node name, world matrix and properties. */
  private fillMarker(into: Marker | null, heroId: string, p: HeroCopy, spec: HeroSpec, nodeName: string, matrixWorld: THREE.Matrix4, userData: Record<string, any>): Marker {
    const parts = nodeName.split('_');
    const type = parts[1] ?? 'misc';
    // Blender appends .001 to duplicate names: strip it
    const name = parts.slice(2).join('_').replace(/\.\d+$/, '');
    const position = into?.position ?? new THREE.Vector3();
    const quaternion = into?.quaternion ?? new THREE.Quaternion();
    const scale = into?.scale ?? new THREE.Vector3();
    matrixWorld.decompose(position, quaternion, scale);
    scale.set(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
    const fwd = _v2.set(0, 0, 1).applyQuaternion(quaternion);
    const extras = { ...userData };
    const vars = { id: p.id, ...(spec.vars ?? {}), ...(p.vars ?? {}) } as Record<string, string>;
    for (const k of Object.keys(extras)) {
      if (typeof extras[k] === 'string') extras[k] = (extras[k] as string).replace(/\{(\w+)\}/g, (all, key) => vars[key] ?? all);
    }
    // prompts are English (label_en.ts); the name of a zone is shown at the top of the screen and stays as written
    if (type !== 'zone' && typeof extras.label === 'string') extras.label = english(extras.label);
    const heading = Math.atan2(fwd.x, fwd.z);
    if (into) {
      into.heading = heading;
      into.extras = extras;
      return into;
    }
    return { hero: heroId, placement: p.id, type, name, position, quaternion, heading, scale, extras, node: null };
  }

  // ------------------------------------------------------------------ signs (runtime text, no image files)

  private addSign(m: Marker): void {
    const e = m.extras;
    const text = String(e.text ?? m.name);
    const w = Number(e.w ?? 2);
    const h = Number(e.h ?? 0.5);
    const lines = text.split(/\||\n/);
    // px: longest side of the drawing in pixels (a long line of lettering asks for more than the usual 900)
    const px = THREE.MathUtils.clamp(Number(e.px ?? 900), 256, 2048);
    const ppm = THREE.MathUtils.clamp(px / Math.max(w, h), 48, 420);
    const cw = Math.max(16, Math.round(w * ppm));
    const ch = Math.max(16, Math.round(h * ppm));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d')!;
    const bg = e.bg ?? '#35BA88';
    const clear = bg === 'none';
    if (!clear) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cw, ch);
    }
    if (e.border) {
      const bw = Math.max(2, ch * 0.04);
      ctx.strokeStyle = e.border;
      ctx.lineWidth = bw;
      ctx.strokeRect(bw / 2, bw / 2, cw - bw, ch - bw);
    }
    const family =
      e.font === 'serif' ? 'Georgia, "Times New Roman", serif' : e.font === 'mono' ? 'ui-monospace, Menlo, monospace' : e.font === 'hand' ? '"Comic Sans MS", "Marker Felt", cursive' : '"Helvetica Neue", Arial, sans-serif';
    const weight = e.weight ?? 700;
    let size = (ch / (lines.length * 1.28)) * Number(e.size ?? 1);
    // narrow: letters squeezed sideways (0.65 = the tall condensed capitals painted on walls); same on every device,
    // whatever fonts it has
    const narrow = THREE.MathUtils.clamp(Number(e.narrow ?? 1), 0.4, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let guard = 0; guard < 40; guard++) {
      ctx.font = `${weight} ${size}px ${family}`;
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width)) * narrow;
      if (widest <= cw * 0.9) break;
      size *= 0.93;
    }
    ctx.fillStyle = e.fg ?? '#ffffff';
    const lh = size * 1.22;
    ctx.save();
    ctx.translate(cw / 2, 0);
    ctx.scale(narrow, 1);
    lines.forEach((l, i) => ctx.fillText(l, 0, ch / 2 + (i - (lines.length - 1) / 2) * lh));
    ctx.restore();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.game.quality.anisotropy;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0, transparent: clear, alphaTest: clear ? 0.35 : 0 });
    if (e.lit) {
      mat.emissiveMap = tex;
      mat.emissive.set(0xffffff);
      mat.emissiveIntensity = Number(e.lit === true ? 0.9 : e.lit);
    }
    if (e.double) mat.side = THREE.DoubleSide;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -2;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.name = `sign:${m.placement}:${m.name}`;
    mesh.position.copy(m.position);
    mesh.quaternion.copy(m.quaternion);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    (this.holder ?? this.group).add(mesh);
    this.signs.push({ mesh, position: m.position });
  }

  // ------------------------------------------------------------------ doors

  private addDoor(hero: Hero, n: THREE.Object3D): void {
    const phys = this.game.physics;
    n.updateWorldMatrix(true, true);
    const pivot = new THREE.Vector3();
    const base = new THREE.Quaternion();
    n.matrixWorld.decompose(pivot, base, _s);
    // bounding box of the leaf in the door's own frame
    const inv = _m.copy(n.matrixWorld).invert();
    const box = new THREE.Box3();
    n.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
      box.union(b);
    });
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(0.45, 1.05, 0), new THREE.Vector3(0.9, 2.1, 0.05));
    const lc = box.getCenter(new THREE.Vector3());
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).multiply(_s);
    half.z = Math.max(half.z, 0.04);
    lc.multiply(_s);
    const body = phys.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pivot.x, pivot.y, pivot.z).setRotation(base));
    const desc = RAPIER.ColliderDesc.cuboid(Math.max(half.x, 0.02), Math.max(half.y, 0.02), half.z).setTranslation(lc.x, lc.y, lc.z).setCollisionGroups(WORLD_GROUPS);
    phys.world.createCollider(desc, body);
    const e = n.userData as Record<string, any>;
    const id = `${hero.id}:${n.name}`;
    const door: Door = {
      id,
      node: n,
      body,
      base,
      local: n.quaternion.clone(),
      pivot,
      centre: lc.clone().applyQuaternion(base).add(pivot),
      normal: new THREE.Vector3(0, 0, 1).applyQuaternion(base),
      maxAngle: THREE.MathUtils.degToRad(Math.abs(Number(e.open ?? 98))),
      swing: Number(e.swing ?? 0),
      auto: e.auto === undefined ? true : !!e.auto,
      locked: e.locked ?? false,
      angle: 0,
      target: 0,
      closeTimer: 0,
    };
    this.doors.push(door);
    if (!door.auto || door.locked) {
      const pos = door.centre.clone();
      // the prompt a model gives its door, in English like every other prompt
      const prompt = typeof e.label === 'string' && e.label ? english(e.label) : null;
      this.game.interact.add({
        id,
        position: pos,
        radius: Number(e.reach ?? 1.9),
        label: () => (door.locked ? (prompt ?? 'Door is locked') : door.target !== 0 ? 'Close the door' : (prompt ?? 'Open the door')),
        onUse: () => {
          if (door.locked) {
            this.game.events.emit('toast', { text: typeof door.locked === 'string' ? door.locked : 'Yeh darwaza lock hai.', kind: 'info' });
            return;
          }
          this.setDoor(door, door.target === 0);
        },
      });
    }
  }

  private setDoor(d: Door, open: boolean): void {
    if (!open) {
      d.target = 0;
    } else {
      let dir = d.swing;
      if (!dir) {
        // swing away from the player so the leaf never sweeps through them
        const p = this.game.player.body.position;
        const side = (p.x - d.pivot.x) * d.normal.x + (p.z - d.pivot.z) * d.normal.z;
        dir = side >= 0 ? 1 : -1;
      }
      d.target = d.maxAngle * dir;
    }
    this.merged.wake(d.node);
    this.game.events.emit('door', { id: d.id, open });
  }

  /** Register a lamp position from code (street lamps, shop lights). The nearest few are lit at night. */
  addLight(position: THREE.Vector3, color: THREE.ColorRepresentation = '#ffe2b0', power = 14, range = 12, always = false): void {
    this.lights.push({ position: position.clone(), color: new THREE.Color(color), power, range, always });
  }

  /** Register an interior or sheltered volume from code (a covered walkway, a shed). Same extras as MK_zone. */
  addZone(id: string, centre: THREE.Vector3, half: THREE.Vector3, rotY = 0, extras: Record<string, any> = {}): void {
    const mat = new THREE.Matrix4().compose(centre, new THREE.Quaternion().setFromAxisAngle(UP, rotY), half);
    this.zones.push({ id, name: id, inv: mat.invert(), volume: half.x * half.y * half.z, extras });
  }

  /** Open or close a door by its node name, e.g. heroes.door('ah2', 'DOOR_room217', true). */
  door(heroId: string, nodeName: string, open: boolean): void {
    const d = this.doors.find((x) => x.id === `${heroId}:${nodeName}`);
    if (d) this.setDoor(d, open);
  }

  // ------------------------------------------------------------------ per-frame

  fixedUpdate(dt: number): void {
    for (const d of this.doors) {
      if (d.angle === d.target) continue;
      const step = 3.6 * dt;
      d.angle = Math.abs(d.target - d.angle) <= step ? d.target : d.angle + Math.sign(d.target - d.angle) * step;
      _q.setFromAxisAngle(UP, d.angle);
      d.node.quaternion.copy(d.local).multiply(_q);
      d.body.setNextKinematicRotation(_q.premultiply(d.base));
    }
  }

  /**
   * Draw only the copies of a model that can be seen (or are near enough to throw a shadow into view), and
   * their small detail only when close. Rewrites the instance list when that set changes, not every frame.
   */
  private cullCopies(h: Hero, cam: THREE.Vector3): void {
    const detail = Math.min(h.spec.detailDistance ?? 170, COPY_DETAIL_DISTANCE) * this.game.quality.nearScale;
    let mask = 0;
    let dmask = 0;
    let turned = false;
    // those near enough to throw a shadow into view come first in the lists: the shadow pass draws only them
    const near: number[] = [];
    const rest: number[] = [];
    for (let j = 0; j < h.copySpheres.length; j++) {
      const sp = h.copySpheres[j];
      const d = cam.distanceTo(sp.center) - sp.radius;
      _sphere.center.copy(sp.center);
      _sphere.radius = sp.radius + 12;
      if (d < COPY_SHADOW_KEEP || this.frustum.intersectsSphere(_sphere)) {
        mask |= 1 << j;
        if (d < detail) dmask |= 1 << j;
        (d < COPY_SHADOW_KEEP ? near : rest).push(j);
        const level = this.merged.levelAt(d, h.copyLevel[j] ?? 0);
        if (level !== h.copyLevel[j]) {
          h.copyLevel[j] = level;
          turned = true;
        }
      }
    }
    if (near.length !== h.copyNear) turned = true;
    if (mask === h.copyMask && dmask === h.copyDetailMask && !turned) return;
    h.copyNear = near.length;
    h.copyMask = mask;
    h.copyDetailMask = dmask;
    for (let k = 0; k < h.instanced.length; k++) {
      const im = h.instanced[k];
      const want = h.copyDetail[k] ? dmask : mask;
      let n = 0;
      for (let j = 0; j < h.copyMats.length; j++) {
        if (want & (1 << j)) im.setMatrixAt(n++, _m.multiplyMatrices(h.copyMats[j], h.copyRel[k]));
      }
      im.count = n;
      im.visible = n > 0;
      im.instanceMatrix.needsUpdate = true;
    }
    for (const im of h.copyMerged) {
      const want = im.userData.detail ? dmask : mask;
      let n = 0;
      for (const list of [near, rest]) {
        for (const j of list) if (want & (1 << j) && h.copyLevel[j] === im.userData.level) im.setMatrixAt(n++, h.copyMats[j]);
        if (list === near) im.userData.near = n;
      }
      im.count = n;
      im.visible = n > 0;
      im.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt: number): void {
    const g = this.game;
    const cam = g.camera.position;
    for (const s of this.spinners) s.node.rotateY(s.speed * dt);
    this.merged.update(dt);

    // copies: per-copy culling (the camera matrices are those of the last frame, hence the margin in cullCopies)
    this.frustum.setFromProjectionMatrix(_m.multiplyMatrices(g.camera.projectionMatrix, g.camera.matrixWorldInverse));
    for (const h of this.loaded.values()) if (h.copyMats.length) this.cullCopies(h, cam);

    // automatic doors
    const p = g.player.body.position;
    for (const d of this.doors) {
      if (!d.auto || d.locked) continue;
      const dx = p.x - d.centre.x;
      const dz = p.z - d.centre.z;
      const near = dx * dx + dz * dz < 2.3 * 2.3 && Math.abs(p.y + 0.9 - d.centre.y) < 1.6;
      if (near) {
        d.closeTimer = 1.2;
        if (d.target === 0) this.setDoor(d, true);
      } else if (d.target !== 0) {
        d.closeTimer -= dt;
        if (d.closeTimer <= 0 && dx * dx + dz * dz > 3.2 * 3.2) this.setDoor(d, false);
      }
    }

    // night glow
    const env = g.env;
    if (env) {
      const k = THREE.MathUtils.smoothstep(env.night, 0.25, 0.6);
      for (const m of this.night) m.emissiveIntensity = m.userData.nightEmit * k;
      env.indoor += (this.indoorTarget - env.indoor) * (1 - Math.exp(-dt * 4));
    }

    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.2;

    for (const h of this.loaded.values()) {
      const d = Math.max(0, cam.distanceTo(h.centre) - h.radius);
      h.root.userData.asleep = d > ASLEEP;
      const near = g.quality.nearScale;
      const inner = h.spec.interiorDistance ?? 45;
      const showInt = d < Math.max(Math.min(inner, 8), inner * near);
      if (showInt !== h.interiorVisible) {
        h.interiorVisible = showInt;
        if (showInt) this.merged.wantInterior(h);
        for (const o of h.interiors) o.visible = showInt;
      }
      const showDet = d < (h.spec.detailDistance ?? 170) * near;
      if (showDet !== h.detailVisible) {
        h.detailVisible = showDet;
        for (const o of h.details) o.visible = showDet;
      }
    }
    for (const s of this.signs) s.mesh.visible = cam.distanceToSquared(s.position) < 90 * 90;

    // which interior zone is the player in (the smallest one wins)
    let best: Zone | null = null;
    _v.set(p.x, p.y + 0.9, p.z);
    for (const z of this.zones) {
      _v2.copy(_v).applyMatrix4(z.inv);
      if (Math.abs(_v2.x) <= 1 && Math.abs(_v2.y) <= 1 && Math.abs(_v2.z) <= 1 && (!best || z.volume < best.volume)) best = z;
    }
    if (best !== this.zone) this.enterZone(best);

    // lights: the nearest few markers get the real point lights
    if (this.pool.length) {
      const dark = env ? Math.max(THREE.MathUtils.smoothstep(env.night, 0.25, 0.6), env.indoor * 0.55) : 0;
      const near = this.lights
        .map((l) => ({ l, d: l.position.distanceToSquared(_v) }))
        .filter((x) => x.d < 45 * 45)
        .sort((a, b) => a.d - b.d);
      if (near.some((x) => x.l.lead)) near.sort((a, b) => Math.sqrt(a.d) - (a.l.lead ?? 0) - Math.sqrt(b.d) + (b.l.lead ?? 0));
      this.pool.forEach((light, i) => {
        const n = near[i];
        if (!n) {
          light.intensity = 0;
          return;
        }
        light.position.copy(n.l.position);
        light.color.copy(n.l.color);
        light.distance = n.l.range;
        light.intensity = n.l.power * (n.l.always ? Math.max(dark, 0.35) : dark);
      });
    }
  }

  /** After the camera has moved: the far ground in view. */
  lateUpdate(): void {
    if (!this.game.quality.phone || !this.game.terrain) return;
    if (!this.ground) {
      this.ground = new FarGround(this.game);
      this.ground.enabled = this.game.url.get('ground') !== '0';
    }
    this.ground.update();
  }

  pausedUpdate(): void {
    this.lateUpdate();
  }

  private enterZone(z: Zone | null): void {
    const g = this.game;
    this.zone = z;
    g.events.emit('interior', { id: z ? z.id : null });
    const follow = g.follow;
    if (z) {
      const cam = z.extras.cam === undefined ? 2.8 : Number(z.extras.cam);
      if (cam <= 0) {
        if (this.savedFirstPerson === null) this.savedFirstPerson = follow.firstPerson;
        follow.firstPerson = true;
      } else {
        if (this.savedFirstPerson !== null) {
          follow.firstPerson = this.savedFirstPerson;
          this.savedFirstPerson = null;
        }
        follow.maxDistance = cam;
      }
      this.indoorTarget = z.extras.indoor === undefined ? 1 : Number(z.extras.indoor);
      if (z.extras.label) {
        const last = this.zoneToastAt.get(z.id) ?? -999;
        if (g.elapsed - last > 25) {
          this.zoneToastAt.set(z.id, g.elapsed);
          g.events.emit('toast', { text: String(z.extras.label), kind: 'place', ms: 2600 });
        }
      }
      if (z.extras.place) g.places?.markVisited(String(z.extras.place));
    } else {
      if (this.savedFirstPerson !== null) {
        follow.firstPerson = this.savedFirstPerson;
        this.savedFirstPerson = null;
      }
      follow.maxDistance = this.camMax;
      this.indoorTarget = 0;
    }
  }

  private roofed: { z: Zone; x: number; y: number; zz: number; r2: number }[] = [];
  private roofedOf = -1;

  /**
   * Is this point (chest height) inside a room, a corridor or a covered way? Many ceilings are drawn without a
   * collider, so a ray up does not find them. Courtyards and atria open to the sky carry no `indoor` value, or 0.
   */
  indoorsAt(x: number, y: number, z: number): boolean {
    if (this.roofedOf !== this.zones.length) {
      this.roofedOf = this.zones.length;
      this.roofed = this.zones
        .filter((q) => Number(q.extras.indoor ?? 0) >= 0.2 || q.id === 'mess_d:hall')
        .map((q) => {
          const m = q.inv.clone().invert();
          const c = new THREE.Vector3().setFromMatrixPosition(m);
          const s = new THREE.Vector3().setFromMatrixScale(m);
          return { z: q, x: c.x, y: c.y, zz: c.z, r2: s.lengthSq() };
        });
    }
    for (const q of this.roofed) {
      if ((x - q.x) ** 2 + (y - q.y) ** 2 + (z - q.zz) ** 2 > q.r2) continue;
      _v2.set(x, y, z).applyMatrix4(q.z.inv);
      if (Math.abs(_v2.x) <= 1 && Math.abs(_v2.y) <= 1 && Math.abs(_v2.z) <= 1) return true;
    }
    return false;
  }

  /** id of the interior zone the player is in ("placement:zone"), or null outdoors */
  get currentZone(): string | null {
    return this.zone ? this.zone.id : null;
  }

  /** id of the place (places.json) the player's interior zone belongs to, if the model says so */
  get currentPlace(): string | null {
    const p = this.zone?.extras.place;
    return p ? String(p) : null;
  }
}
