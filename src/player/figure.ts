// People: the player, the friends who walk beside them, the crowd, guards, mess staff and shopkeepers.
// Everybody is drawn from one shared figure, generated when the game loads (src/player/body.ts): a purpose-made
// stylised student on the Mixamo skeleton, so the walk, run and idle clips of the Xbot sample character drive it unchanged.
//   - only the skeleton and the clips are used: models/rig.glb is Xbot without its meshes, cut down by
//     tools/strip_rig.mjs to the 22 bones kept here and the five clips (keep KEEP and the clip list in step with it),
//   - one mesh holds every garment and hair style; a person draws the parts their look asks for through
//     their own index buffer, and clothes are vertex colours on ONE shared material: a person is one draw call,
//   - a few accessory bones do the things that move on their own: the eyes (a blink is one squash), the
//     ponytail (it swings), the umbrella (scaled to nothing until it rains).
// Each Figure still is an Avatar (src/player/avatar.ts): same rig, same mixer, same pose layers.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Avatar, loadGLTF } from './avatar';
import { buildBody, EYE_PIVOT, partsFor, R, TAIL_PIVOT, UMB_FORE, UMB_UPPER, type BodyMesh, type V3 } from './body';
import type { Look } from './looks';

export const KEEP = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
];
/** accessory bones: [name, parent] */
const ACC: [string, string][] = [
  ['acc_eyes', 'Head'],
  ['acc_tail', 'Head'],
  ['acc_umb', 'Spine2'],
];
const A_EYES = 0;
const A_TAIL = 1;
const A_UMB = 2;

const bare = (n: string): string => n.replace(/^mixamorig:?/, '');

export interface FigureTemplate {
  gltf: GLTF;
  geometry: THREE.BufferGeometry;
  regions: Uint8Array;
  material: THREE.MeshStandardMaterial;
  /** triangles of a typically dressed student (T-shirt, shorts, slides): what the budget was spent on */
  triangles: number;
  /** garment name -> [start, count, ...] ranges of the index */
  parts: Map<string, number[]>;
  /** the triangle budget that was asked for */
  budget: number;
  /** milliseconds spent generating the mesh (not counting the download of the skeleton) */
  buildMs: number;
}

/** The look the triangle budget is measured on. */
export const REFERENCE_LOOK: Look = {
  skin: 0xb57e55, shirt: 0xd9a02a, sleeve: 0xd9a02a, arm: 0xb57e55, pants: 0x232c47, shin: 0xb57e55, foot: 0xb57e55, sole: 0x18181b,
  hair: 0x15110f, hairStyle: 1, cap: -1, pack: -1, umbrella: 0x17171a, scale: 1, build: 1,
};

/** Triangles a look draws on a template. */
export function lookTriangles(tpl: { parts: Map<string, number[]> }, look: Look, umbrella = false): number {
  let n = 0;
  for (const name of partsFor(look, umbrella)) {
    const r = tpl.parts.get(name);
    if (r) for (let i = 1; i < r.length; i += 2) n += r[i];
  }
  return n / 3;
}

const templates = new Map<number, Promise<FigureTemplate>>();

/** The figure at a given triangle budget. Built once per budget and shared by whoever asks. */
export function buildTemplate(targetTriangles: number): Promise<FigureTemplate> {
  const key = Math.floor(targetTriangles);
  let t = templates.get(key);
  if (!t) {
    t = makeTemplate(key);
    templates.set(key, t);
  }
  return t;
}

/** detail that hits a budget, remembered so the next template of the same size is built in one go */
const DETAIL: Record<number, number> = {};

async function makeTemplate(targetTriangles: number): Promise<FigureTemplate> {
  const gltf = await loadGLTF('models/rig.glb');
  const t0 = performance.now();
  const src = SkeletonUtils.clone(gltf.scene);
  src.updateMatrixWorld(true);
  const boneByName = new Map<string, THREE.Bone>();
  const meshes: THREE.Object3D[] = [];
  src.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o);
    if ((o as THREE.Bone).isBone) boneByName.set(bare(o.name), o as THREE.Bone);
  });
  // the mannequin itself is not used (rig.glb does not carry it)
  for (const m of meshes) m.removeFromParent();

  // ---- skeleton: the kept bones, plus the accessory bones
  const drop: THREE.Object3D[] = [];
  src.traverse((o) => {
    if ((o as THREE.Bone).isBone && !KEEP.includes(bare(o.name)) && o.parent && KEEP.includes(bare(o.parent.name))) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  const bones: THREE.Bone[] = KEEP.map((n) => {
    const bone = boneByName.get(n);
    if (!bone) throw new Error(`people: bone ${n} missing`);
    return bone;
  });
  const joints: Record<string, V3> = {};
  const v = new THREE.Vector3();
  for (const n of KEEP) {
    boneByName.get(n)!.getWorldPosition(v);
    joints[n] = [v.x, v.y, v.z];
  }
  const head = boneByName.get('Head')!;
  const pivots: (V3 | null)[] = [EYE_PIVOT, TAIL_PIVOT, null];
  ACC.forEach(([name, parent], i) => {
    const bone = new THREE.Bone();
    bone.name = name;
    const p = pivots[i];
    if (p) bone.position.copy(head.worldToLocal(v.set(joints.Head[0] + p[0], joints.Head[1] + p[1], joints.Head[2] + p[2])));
    boneByName.get(parent)!.add(bone);
    bones.push(bone);
  });
  src.updateMatrixWorld(true);
  const index = (name: string): number => {
    const k = KEEP.indexOf(name);
    if (k >= 0) return k;
    const a = ACC.findIndex((x) => x[0] === name);
    if (a < 0) throw new Error(`people: no bone ${name}`);
    return KEEP.length + a;
  };

  // ---- the mesh: generated at a level of detail that lands on the budget
  const tier = targetTriangles >= 9000 ? 2 : targetTriangles >= 5600 ? 1 : 0;
  let detail = DETAIL[targetTriangles] ?? Math.sqrt(targetTriangles / (tier === 2 ? 5200 : tier === 1 ? 4600 : 4300));
  let body: BodyMesh = buildBody(joints, index, detail, tier);
  let tris = lookTriangles(body, REFERENCE_LOOK);
  for (let pass = 0; pass < 3 && Math.abs(tris - targetTriangles) > targetTriangles * 0.02; pass++) {
    const next = detail * Math.sqrt(targetTriangles / tris);
    const b2 = buildBody(joints, index, next, tier);
    const t2 = lookTriangles(b2, REFERENCE_LOOK);
    if (Math.abs(t2 - targetTriangles) < Math.abs(tris - targetTriangles)) {
      body = b2;
      tris = t2;
      detail = next;
    } else break;
  }
  DETAIL[targetTriangles] = detail;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(body.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(body.normal, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(body.skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(body.skinWeight, 4));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(body.position.length).fill(1), 3));
  geometry.setIndex(new THREE.BufferAttribute(body.index, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6);
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -0.1, -1), new THREE.Vector3(1, 2.4, 1));

  const inverses = bones.map((bone) => bone.matrixWorld.clone().invert());
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  material.name = 'npc_people';
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'npc_body';
  src.add(mesh);
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  mesh.boundingSphere = geometry.boundingSphere.clone();

  // ---- clips: rotations of the kept bones, plus the bob of the hips
  const clips = gltf.animations
    .filter((c) => ['idle', 'walk', 'run', 'agree', 'headShake'].includes(c.name))
    .map((c) => {
      const tracks = c.tracks.filter((t) => {
        const dot = t.name.lastIndexOf('.');
        const node = bare(t.name.slice(0, dot));
        const prop = t.name.slice(dot + 1);
        if (!KEEP.includes(node)) return false;
        return prop === 'quaternion' || (prop === 'position' && node === 'Hips');
      });
      return new THREE.AnimationClip(c.name, c.duration, tracks);
    });
  const fake = { scene: src, animations: clips } as unknown as GLTF;
  return { gltf: fake, geometry, regions: body.region, material, triangles: tris, parts: body.parts, budget: targetTriangles, buildMs: performance.now() - t0 };
}

const _c = new THREE.Color();
const _c2 = new THREE.Color();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _pal = new Float32Array(R.COUNT * 3);

export const SIT_NONE = 0;
export const SIT_BENCH = 1;
export const SIT_GROUND = 2;

/** Switches for tests and photo shoots. */
export const people = {
  /** blinking and the swing of ponytails (set false for repeatable screenshots) */
  life: true,
};

/** One pooled person: an Avatar on the shared template, with its own clothes. */
export class Figure {
  readonly avatar: Avatar;
  private readonly rig: Rig;
  readonly root: THREE.Group;
  readonly mesh: THREE.SkinnedMesh;
  private colors: THREE.BufferAttribute;
  private index: THREE.BufferAttribute;
  private idle: THREE.AnimationAction;
  private walk: THREE.AnimationAction;
  private run: THREE.AnimationAction;
  private nod: THREE.AnimationAction | undefined;
  private wIdle = 1;
  private wWalk = 0;
  private wRun = 0;
  private wNod = 0;
  private pending = 0;
  private skip = 0;
  private accBones: (THREE.Bone | undefined)[];
  private bones: (THREE.Bone | undefined)[];
  private headBone: THREE.Bone | undefined;
  private umbShoulder: THREE.Bone | undefined;
  /** 0..1 pose layers */
  sit = 0;
  sitStyle = SIT_NONE;
  umbrella = 0;
  /** 0..1: folded forward over a desk, asleep */
  slump = 0;
  /** play the nodding clip (talking) */
  talking = false;
  /** head turn towards something, radians (positive = to the figure's left) */
  lookYaw = 0;
  private yaw = 0;
  private hasUmbrella = false;
  private hasTail = false;
  inUse = false;
  // blinking and the ponytail
  private blinkAt = 0;
  private blinkEnd = 0;
  private lifeT = 0;
  private lastX = 0;
  private lastZ = 0;
  private swing = 0;
  private swingV = 0;

  constructor(private tpl: FigureTemplate) {
    this.avatar = this.rig = new Rig(tpl.gltf, true);
    this.root = this.avatar.root;
    let mesh: THREE.SkinnedMesh | null = null;
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
    });
    this.mesh = mesh!;
    // own geometry: the vertex buffers are shared with the template; the colours and the choice of garments are this person's
    const g = new THREE.BufferGeometry();
    const t = tpl.geometry;
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(name, t.attributes[name]);
    this.colors = new THREE.BufferAttribute(new Float32Array(t.attributes.position.count * 3), 3);
    g.setAttribute('color', this.colors);
    this.index = new THREE.BufferAttribute(new Uint16Array(capacity(tpl)), 1);
    g.setIndex(this.index);
    g.setDrawRange(0, 0);
    g.boundingSphere = t.boundingSphere!.clone();
    g.boundingBox = t.boundingBox!.clone();
    this.mesh.geometry = g;
    this.mesh.frustumCulled = true;
    this.mesh.boundingSphere = t.boundingSphere!.clone();
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.onBeforeRender = (_r, _s, camera) => this.alive(camera);
    const a = this.avatar.actions;
    this.idle = a.get('idle')!;
    this.walk = a.get('walk')!;
    this.run = a.get('run')!;
    this.nod = a.get('agree');
    if (this.nod) {
      this.nod.enabled = true;
      this.nod.setEffectiveWeight(0);
      this.nod.play();
    }
    this.accBones = ACC.map(([n]) => this.avatar.bones.get(n));
    this.bones = ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'Spine', 'Neck', 'Head', 'RightArm', 'RightForeArm', 'LeftArm', 'LeftForeArm', 'Spine1', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftHand', 'Hips', 'Spine2', 'LeftShoulder'].map((n) => this.avatar.bones.get(n));
    this.headBone = this.avatar.bones.get('Head');
    this.umbShoulder = this.avatar.bones.get('RightShoulder');
    this.accBones[A_UMB]?.scale.setScalar(0.0001);
    this.blinkAt = performance.now() + 500 + Math.random() * 4000;
    this.root.visible = false;
  }

  /** Dress the figure. */
  setLook(l: Look, withUmbrella: boolean): void {
    const put = (region: number, c: THREE.Color): void => {
      _pal[region * 3] = c.r;
      _pal[region * 3 + 1] = c.g;
      _pal[region * 3 + 2] = c.b;
    };
    const hex = (region: number, h: number): void => put(region, _c.setHex(h < 0 ? 0 : h));
    /** a colour mixed towards another (in linear light) and dimmed */
    const tone = (region: number, h: number, towards: number, k: number, dim = 1): void => {
      _c.setHex(h < 0 ? 0 : h).lerp(_c2.setHex(towards < 0 ? 0 : towards), k).multiplyScalar(dim);
      put(region, _c);
    };
    const parts = partsFor(l, withUmbrella);
    const long = parts.includes('sleeveL');
    const slides = parts.includes('slides');
    hex(R.SKIN, l.skin);
    hex(R.TORSO, l.shirt);
    hex(R.SLEEVE, l.sleeve);
    hex(R.ARM, long && l.arm === l.skin ? l.sleeve : l.arm);
    hex(R.PANTS, l.pants);
    hex(R.SHIN, l.shin === l.skin ? l.pants : l.shin);
    hex(R.FOOT, slides ? l.skin : l.foot);
    hex(R.SOLE, l.sole);
    hex(R.HAIR, l.hair);
    tone(R.SHINE, l.hair, 0x8f8478, 0.2);
    hex(R.CAP, l.cap);
    hex(R.PACK, l.pack);
    hex(R.STRAP, 0x242427);
    hex(R.UMB, l.umbrella);
    hex(R.SHAFT, 0x2a2a2e);
    hex(R.WHITE, 0xf3efe6);
    hex(R.IRIS, l.eye ?? 0x1c110b);
    hex(R.LASH, 0x140d0a);
    tone(R.BROW, l.hair, 0x0d0a09, 0.35);
    tone(R.LIP, l.skin, 0x7d2b2c, 0.42, 0.9);
    tone(R.SHADE, l.skin, 0x2a1208, 0.3, 0.82);
    tone(R.JAW, l.skin, l.hair, l.beard === 'stubble' ? 0.34 : l.beard === 'full' ? 0.7 : 0);
    if (l.trim !== undefined) hex(R.TRIM, l.trim);
    else tone(R.TRIM, l.shirt, 0x000000, 0, 0.78);
    const sleeveEnd = long ? (l.arm === l.skin ? l.sleeve : l.arm) : l.sleeve;
    if (l.cuff !== undefined) hex(R.CUFF, l.cuff);
    else if (long) tone(R.CUFF, sleeveEnd, 0x000000, 0, 0.8);
    else hex(R.CUFF, sleeveEnd);
    tone(R.TORSO_IN, l.shirt, 0x000000, 0, 0.42);
    tone(R.SLEEVE_IN, sleeveEnd, 0x000000, 0, 0.42);
    tone(R.PANTS_IN, l.shin === l.skin ? l.pants : l.shin, 0x000000, 0, 0.42);
    hex(R.STRIPE, l.stripe ?? l.shirt);
    hex(R.PRINT, l.print ?? l.shirt);
    hex(R.BELT, l.belt ?? 0x1a1512);
    hex(R.SLIDE, l.strap ?? l.sole);
    hex(R.SOCK, slides ? l.skin : (l.sock ?? (l.shin === l.skin ? l.skin : l.foot)));
    hex(R.GLASS, l.glasses ?? 0x121214);
    hex(R.TIE, l.tie ?? l.hair);
    tone(R.METAL, 0xc9c4b8, l.shirt, 0.25);
    hex(R.APRON, l.apron ?? 0xe6e2d6);
    tone(R.PACK2, l.pack, 0x000000, 0, 0.7);
    tone(R.UMB_IN, l.umbrella, 0x000000, 0, 0.55);
    tone(R.CAP2, l.cap, 0x000000, 0, 0.6);
    const reg = this.tpl.regions;
    const arr = this.colors.array as Float32Array;
    for (let i = 0; i < reg.length; i++) {
      const r = reg[i] * 3;
      arr[i * 3] = _pal[r];
      arr[i * 3 + 1] = _pal[r + 1];
      arr[i * 3 + 2] = _pal[r + 2];
    }
    this.colors.needsUpdate = true;

    // the garments this person wears: their ranges of the shared index, copied end to end
    const src = this.tpl.geometry.index!.array as Uint16Array;
    const dst = this.index.array as Uint16Array;
    let n = 0;
    for (const name of parts) {
      const r = this.tpl.parts.get(name);
      if (!r) continue;
      for (let k = 0; k < r.length; k += 2) {
        if (n + r[k + 1] > dst.length) break;
        dst.set(src.subarray(r[k], r[k] + r[k + 1]), n);
        n += r[k + 1];
      }
    }
    this.index.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, n);

    this.hasUmbrella = withUmbrella;
    this.hasTail = parts.includes('tail');
    this.accBones[A_UMB]?.scale.setScalar(0.0001);
    this.accBones[A_EYES]?.scale.set(1, 1, 1);
    this.accBones[A_TAIL]?.rotation.set(0, 0, 0);
    this.root.scale.set(l.scale * l.build, l.scale, l.scale * l.build);
    // a broad build widens the shoulders, not the face
    const hs = Math.pow(l.build, -0.75);
    this.headBone?.scale.set(hs, 1, hs);
    // everybody starts at a different moment of the idle sway
    this.idle.time = Math.random() * 2.4;
    this.walk.time = Math.random() * 0.9;
    this.sit = 0;
    this.sitStyle = SIT_NONE;
    this.umbrella = 0;
    this.slump = 0;
    this.talking = false;
    this.lookYaw = 0;
    this.yaw = 0;
    this.avatar.phone = 0;
    this.wIdle = 1;
    this.wWalk = this.wRun = this.wNod = 0;
    this.skip = 0;
    this.pending = 0;
    this.swing = this.swingV = 0;
  }

  /** The umbrella opens only for people who carry one. */
  setRain(on: boolean): void {
    const want = on && this.hasUmbrella && this.sitStyle === SIT_NONE ? 1 : 0;
    if (want !== this.umbrella) {
      this.umbrella = want;
      this.accBones[A_UMB]?.scale.setScalar(want ? 1 : 0.0001);
    }
  }

  /**
   * The little signs of life, run just before the figure is drawn (so they cost nothing for people who are
   * culled, and next to nothing for people too far away to see them): a blink, and the swing of a ponytail.
   */
  private alive(camera: THREE.Camera): void {
    if (!people.life) return;
    const p = this.root.position;
    const dx = camera.position.x - p.x;
    const dz = camera.position.z - p.z;
    if (dx * dx + dz * dz > 18 * 18) return;
    const now = performance.now();
    const eyes = this.accBones[A_EYES];
    if (eyes) {
      if (now > this.blinkAt) {
        eyes.scale.y = 0.1;
        this.blinkEnd = now + 110;
        this.blinkAt = now + 1800 + Math.random() * 4200;
      } else if (this.blinkEnd && now > this.blinkEnd) {
        eyes.scale.y = 1;
        this.blinkEnd = 0;
      }
    }
    const tail = this.accBones[A_TAIL];
    if (tail && this.hasTail) {
      const dt = Math.min(0.05, (now - this.lifeT) / 1000);
      this.lifeT = now;
      if (dt > 0) {
        // a damped pendulum, pushed by how fast the person moves
        const v = Math.hypot(p.x - this.lastX, p.z - this.lastZ) / dt;
        this.lastX = p.x;
        this.lastZ = p.z;
        const push = Math.min(v, 7) * 0.05 + Math.sin(now * 0.011) * Math.min(v, 5) * 0.03;
        this.swingV += ((push - this.swing) * 60 - this.swingV * 7) * dt;
        this.swing += this.swingV * dt;
        tail.rotation.x = THREE.MathUtils.clamp(this.swing, -0.15, 0.6);
      }
    }
  }

  private rot(i: number, x: number, y: number, z: number): void {
    const bone = this.bones[i];
    if (bone) bone.quaternion.multiply(_q.setFromEuler(_e.set(x, y, z)));
  }

  /**
   * Advance the animation. `every` = update only on every Nth call (far and idle people animate
   * at a lower rate); the skipped time is not lost.
   */
  update(dt: number, speed: number, every: number): void {
    this.pending += dt;
    if (--this.skip > 0) return;
    this.skip = every;
    const step = Math.min(this.pending, 0.25);
    this.pending = 0;

    let ti = 0;
    let tw = 0;
    let tr = 0;
    if (speed < 0.12) ti = 1;
    else if (speed < 2.9) tw = 1;
    else {
      tr = THREE.MathUtils.clamp((speed - 2.9) / 1.6, 0, 1);
      tw = 1 - tr;
    }
    const tn = this.talking && ti === 1 && this.nod ? 0.75 : 0;
    ti -= tn;
    const k = 1 - Math.exp(-step * 9);
    this.wIdle += (ti - this.wIdle) * k;
    this.wWalk += (tw - this.wWalk) * k;
    this.wRun += (tr - this.wRun) * k;
    this.wNod += (tn - this.wNod) * k;
    // exact zeros let the mixer skip the clip altogether
    if (this.wWalk < 0.01 && tw === 0) this.wWalk = 0;
    if (this.wRun < 0.01 && tr === 0) this.wRun = 0;
    if (this.wNod < 0.01 && tn === 0) this.wNod = 0;
    if (this.wIdle < 0.01 && ti === 0) this.wIdle = 0;
    const sum = this.wIdle + this.wWalk + this.wRun + this.wNod || 1;
    this.idle.setEffectiveWeight(this.wIdle / sum);
    this.walk.setEffectiveWeight(this.wWalk / sum);
    this.run.setEffectiveWeight(this.wRun / sum);
    this.nod?.setEffectiveWeight(this.wNod / sum);
    this.walk.timeScale = THREE.MathUtils.clamp(speed / 1.55, 0.6, 1.9);
    this.run.timeScale = THREE.MathUtils.clamp(speed / 4.6, 0.75, 1.6);
    this.rig.stance = 1 - this.sit;
    this.avatar.update(step);

    // pose layers on top of the clips
    const s = this.sit;
    if (s > 0.01) {
      if (this.sitStyle === SIT_GROUND) {
        // cross-legged on the grass: knees out, shins folded across in front, each foot tucked under the other thigh
        this.bones[0]?.quaternion.slerp(CROSS_L[0], s);
        this.bones[2]?.quaternion.slerp(CROSS_L[1], s);
        this.bones[1]?.quaternion.slerp(CROSS_R[0], s);
        this.bones[3]?.quaternion.slerp(CROSS_R[1], s);
        this.bones[13]?.quaternion.slerp(CROSS_FOOT_L, s);
        this.bones[14]?.quaternion.slerp(CROSS_FOOT_R, s);
        this.rot(4, 0.16 * s, 0, 0);
      } else {
        this.rot(0, -1.48 * s, 0, -0.06 * s);
        this.rot(1, -1.48 * s, 0, 0.06 * s);
        this.rot(2, 1.5 * s, 0, 0);
        this.rot(3, 1.5 * s, 0, 0);
        this.rot(4, 0.07 * s, 0, 0);
        // hands on the thighs: the collar bones are turned to cancel the chest, so the arms can be placed outright
        const b = this.bones;
        if (b[16] && b[4] && b[11] && b[17]) {
          _q2.copy(b[16].quaternion).multiply(b[4].quaternion).multiply(b[11].quaternion).multiply(b[17].quaternion).invert();
          const r = s * (1 - this.avatar.phone);
          this.umbShoulder?.quaternion.slerp(_q2, r);
          b[7]?.quaternion.slerp(LAP_R[0], r);
          b[8]?.quaternion.slerp(LAP_R[1], r);
          b[12]?.quaternion.slerp(LAP_HAND_R, r);
          b[18]?.quaternion.slerp(_q2, s);
          b[9]?.quaternion.slerp(LAP_L[0], s);
          b[10]?.quaternion.slerp(LAP_L[1], s);
          b[15]?.quaternion.slerp(LAP_HAND_L, s);
        }
      }
    }
    if (this.slump > 0.01) {
      this.rot(4, 0.55 * this.slump, 0, 0);
      this.rot(11, 0.5 * this.slump, 0, 0);
      this.rot(5, 0.45 * this.slump, 0, 0.2 * this.slump);
      // the arms come forward onto the desk, forearms folded in under the head
      this.bones[7]?.quaternion.slerp(SLUMP_R[0], this.slump);
      this.bones[8]?.quaternion.slerp(SLUMP_R[1], this.slump);
      this.bones[9]?.quaternion.slerp(SLUMP_L[0], this.slump);
      this.bones[10]?.quaternion.slerp(SLUMP_L[1], this.slump);
    }
    if (this.umbrella > 0) {
      // the right arm holds the shaft: a fixed pose (not a layer on the clip), so the hand stays on it
      this.umbShoulder?.quaternion.identity();
      this.bones[7]?.quaternion.copy(UMB_Q_UPPER);
      this.bones[8]?.quaternion.copy(UMB_Q_FORE);
      this.bones[12]?.quaternion.identity();
    }
    this.yaw += (this.lookYaw - this.yaw) * Math.min(1, step * 5);
    if (Math.abs(this.yaw) > 0.01) {
      this.rot(5, 0, this.yaw * 0.4, 0);
      this.rot(6, 0, this.yaw * 0.6, 0);
    }
  }
}

// ---------------------------------------------------------------------------------------------- fixed poses
// Poses that must put a hand or a foot in a known place are set outright (blended in by their weight), not
// layered on whatever the clip is doing. Every bone of this skeleton is axis-aligned in the bind pose (a
// T-pose: arms along x, legs down, facing +z), so a limb is posed by saying where its two bones point.

type Q = THREE.Quaternion;
const vec = (v: V3): THREE.Vector3 => new THREE.Vector3(...v);

/**
 * A limb of two bones that rests along `rest`: the first bone is turned to point along `upper`, the second
 * along `lower` (a pure bend at the joint between them). Returns the local rotations of both bones, and the
 * world rotation of the second (to hang a hand or a foot on).
 */
function limb(rest: V3, upper: V3, lower: V3): [Q, Q, Q] {
  const u = vec(upper).normalize();
  const l = vec(lower).normalize();
  const qu = new THREE.Quaternion().setFromUnitVectors(vec(rest).normalize(), u);
  const ql = new THREE.Quaternion().setFromUnitVectors(u, l).multiply(qu);
  return [qu, qu.clone().invert().multiply(ql), ql];
}
/** Where the two bones of a limb must point for its end to reach `target`: the middle joint is pushed towards `pole`. */
function reach(root: V3, target: V3, pole: V3, l1: number, l2: number): [V3, V3] {
  const r = vec(root);
  const d = vec(target).sub(r);
  const dist = Math.min(d.length(), l1 + l2 - 0.002);
  const u = d.normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const n = vec(pole).addScaledVector(u, -vec(pole).dot(u)).normalize();
  const joint = r.clone().addScaledVector(u, a).addScaledVector(n, h);
  const end = r.clone().addScaledVector(u, dist);
  return [joint.clone().sub(r).toArray() as V3, end.sub(joint).toArray() as V3];
}
/** The rotation that takes the x, y and z axes to the given directions (y and z are squared up against the first one given). */
function frame(x: V3 | null, y: V3, z: V3 | null): Q {
  const Y = vec(y);
  let X: THREE.Vector3;
  let Z: THREE.Vector3;
  if (x) {
    X = vec(x).normalize();
    Z = X.clone().cross(Y).normalize();
    Y.copy(Z).cross(X);
  } else {
    Z = vec(z!).normalize();
    X = Y.clone().cross(Z).normalize();
    Y.copy(Z).cross(X);
  }
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}
/** local rotation of a bone whose parent has the world rotation `parent` */
const under = (parent: Q, world: Q): Q => parent.clone().invert().multiply(world);
const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
const mirror = (v: V3): V3 => [-v[0], v[1], v[2]];
/** a direction given in the world, for a chest that leans forward by `a` */
const leaning = (v: V3, a: number): V3 => [v[0], v[1] * Math.cos(a) + v[2] * Math.sin(a), -v[1] * Math.sin(a) + v[2] * Math.cos(a)];

// the joints of the bind pose that the poses below are measured from (metres; the right side is the mirror image)
const SHOULDER_R: V3 = [-0.152, 1.438, -0.05];
const UPPER_ARM = 0.278;
const FOREARM = 0.283;
const HIP_L: V3 = [0.082, 0.972, 0.005];
const THIGH = 0.443;
const SHIN = 0.446;

// the arm that holds the umbrella (see UMB_UPPER in body.ts, which builds the shaft through this hand)
const [UMB_Q_UPPER, UMB_Q_FORE] = limb([-1, 0, 0], UMB_UPPER, UMB_FORE);

// phone to the right ear: elbow down and forward, forearm folded up, the palm against the ear
const PHONE = limb([-1, 0, 0], ...reach(SHOULDER_R, [-0.128, 1.578, 0.012], [-0.3, -1, 0.35], UPPER_ARM, FOREARM));
// (the hand at rest points along -x with the palm down: here the fingers point up and the palm faces the head)
const PHONE_HAND = under(PHONE[2], frame(neg([0.02, 0.99, -0.12]), neg([1, 0, 0.1]), null));

// cross-legged on the ground: knees out, the left ankle in front of the body, the right shin in front of that
const at = (x: number, y: number, z: number): V3 => [x, HIP_L[1] + y, HIP_L[2] + z];
const CROSS_L = limb([0, -1, 0], ...reach(HIP_L, at(-0.07, -0.02, 0.33), [1, 0.22, 0.3], THIGH, SHIN));
const CROSS_R = limb([0, -1, 0], ...reach(mirror(HIP_L), at(0.09, -0.02, 0.47), [-1, 0.22, 0.3], THIGH, SHIN));
// the feet lie on their outer edges, toes along the shin (a foot at rest points along +z, sole down)
const CROSS_FOOT_L = under(CROSS_L[2], frame(null, neg([0.1, 0.25, -0.96]), [-0.95, -0.08, -0.15]));
const CROSS_FOOT_R = under(CROSS_R[2], frame(null, neg([-0.1, 0.25, -0.96]), [0.93, -0.08, 0.3]));

// on a bench: the hands rest on the thighs (the arms of the idle clip would hang through the seat). These are
// directions in the figure's own frame: Figure.update squares the collar bones up against the chest first.
const LAP = reach([-0.152, 1.437, -0.02], [-0.13, 1.08, 0.215], [-0.5, 0, -1], UPPER_ARM, FOREARM); // (to the wrist)
const LAP_R = limb([-1, 0, 0], LAP[0], LAP[1]);
const LAP_L = limb([1, 0, 0], mirror(LAP[0]), mirror(LAP[1]));
// (fingers forward and a little inward, palms down)
const LAP_HAND_R = under(LAP_R[2], frame(neg([0.18, -0.07, 0.98]), [0, 1, 0], null));
const LAP_HAND_L = under(LAP_L[2], frame([-0.18, -0.07, 0.98], [0, 1, 0], null));

// asleep on a desk: the chest leans about 60 degrees, the arms reach forward along the desk top
const SLUMP_R = limb([-1, 0, 0], leaning([-0.25, -0.2, 0.95], 1.05), leaning([0.92, 0.05, 0.38], 1.05));
const SLUMP_L = limb([1, 0, 0], mirror(leaning([-0.25, -0.2, 0.95], 1.05)), mirror(leaning([0.92, 0.05, 0.38], 1.05)));

/**
 * The skeleton and clips of a figure. It is an Avatar, except that the phone goes to the ear: the layer in
 * Avatar (a turn added to the idle arm) leaves the hand behind the neck.
 */
/** how far each leg comes in from the idle clip's wide stance (radians): slim legs make that stance read as a pose */
const STANCE = 0.085;
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const _d = new THREE.Quaternion();
const _ul = new THREE.Quaternion();
const _k = new THREE.Quaternion();

class Rig extends Avatar {
  /** 0 while something else places the legs (sitting) */
  stance = 1;
  private arm: (THREE.Bone | undefined)[] | null = null;
  private legs: (THREE.Bone | undefined)[] | null = null;

  override update(dt: number): void {
    const p = this.phone;
    this.phone = 0;
    super.update(dt);
    this.phone = p;
    const w = (this.actions.get('idle')?.getEffectiveWeight() ?? 0) * this.stance * (1 - this.air);
    if (w > 0.01) {
      const l = (this.legs ??= ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'].map((n) => this.bones.get(n)));
      for (let i = 0; i < 2; i++) {
        const up = l[i];
        const lo = l[2 + i];
        const ft = l[4 + i];
        if (!up || !lo || !ft) continue;
        _d.setFromAxisAngle(AXIS_Z, (i ? STANCE : -STANCE) * w);
        // the foot keeps the direction it had: undo the swing in its own frame
        _ul.copy(up.quaternion).multiply(lo.quaternion);
        _k.copy(_ul).invert().multiply(_q.copy(_d).invert()).multiply(_ul);
        ft.quaternion.premultiply(_k);
        up.quaternion.premultiply(_d);
      }
    }
    if (p <= 0.01) return;
    const b = (this.arm ??= ['RightArm', 'RightForeArm', 'RightHand', 'Head'].map((n) => this.bones.get(n)));
    b[0]?.quaternion.slerp(PHONE[0], p);
    b[1]?.quaternion.slerp(PHONE[1], p);
    b[2]?.quaternion.slerp(PHONE_HAND, p);
    b[3]?.quaternion.multiply(_q.setFromEuler(_e.set(0.05 * p, 0, -0.12 * p)));
  }
}

/** Room for the most heavily dressed person: the largest garment of each kind, and every extra. */
function capacity(tpl: FigureTemplate): number {
  const size = (name: string): number => {
    const r = tpl.parts.get(name);
    let n = 0;
    if (r) for (let i = 1; i < r.length; i += 2) n += r[i];
    return n;
  };
  const most = (...groups: string[][]): number => Math.max(...groups.map((g) => g.reduce((a, n) => a + size(n), 0)));
  let n = 0;
  for (const name of ['head', 'eyes', 'neck', 'hands', 'pelvis', 'collar', 'placketL', 'print', 'apron', 'beard', 'tache', 'glasses', 'pack', 'umb']) n += size(name);
  n += most(['tee'], ['tuck'], ['kurta'], ['jacket']);
  n += most(['sleeveL'], ['sleeveS', 'armUp', 'armLo']);
  n += most(['shorts', 'shin', 'ankle'], ['pants', 'ankle']);
  n += most(['slides'], ['shoes']);
  n += most(['cap', 'hair6', 'fall', 'tail'], ['net'], ['hair0'], ['hair1'], ['hair2', 'fall'], ['hair6', 'bun'], ['hair4'], ['hair5'], ['hair7', 'fall'], ['hair6', 'tail'], ['hair8']);
  return n;
}

/** A grow-on-demand pool of figures sharing one template. */
export class FigurePool {
  readonly all: Figure[] = [];
  private free: Figure[] = [];

  constructor(
    private tpl: FigureTemplate,
    private parent: THREE.Object3D,
    readonly max: number,
  ) {}

  get triangles(): number {
    return this.tpl.triangles;
  }

  get inUse(): number {
    return this.all.length - this.free.length;
  }

  /** Make up to n figures ahead of time (spread over frames by the caller). */
  warm(n: number): void {
    while (n-- > 0 && this.all.length < this.max) {
      const f = new Figure(this.tpl);
      this.all.push(f);
      this.free.push(f);
    }
  }

  take(): Figure | null {
    let f = this.free.pop();
    if (!f) {
      if (this.all.length >= this.max) return null;
      f = new Figure(this.tpl);
      this.all.push(f);
    }
    f.inUse = true;
    f.root.visible = true;
    // parked figures stay out of the scene graph, so their bones cost nothing
    this.parent.add(f.root);
    return f;
  }

  give(f: Figure): void {
    if (!f.inUse) return;
    f.inUse = false;
    f.root.visible = false;
    f.mesh.castShadow = false;
    this.parent.remove(f.root);
    this.free.push(f);
  }
}
