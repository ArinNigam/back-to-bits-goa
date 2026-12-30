// Rigged humanoid (Mixamo skeleton): loading, cloning for NPCs, and locomotion blending.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { bytes } from '../core/net';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();

export function loadGLTF(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    // through the game's own downloader: prefetched at boot, gzip-packed in production builds
    p = bytes(url).then((b) => loader.parseAsync(b, ''));
    cache.set(url, p);
  }
  return p;
}

export interface AvatarLook {
  /** tint multipliers per body region; see `tintAvatar` */
  shirt?: THREE.ColorRepresentation;
  pants?: THREE.ColorRepresentation;
  skin?: THREE.ColorRepresentation;
}

/** Native ground speeds of the walk and run clips (m/s), used to keep feet from sliding. */
const WALK_SPEED = 1.55;
const RUN_SPEED = 4.6;

export class Avatar {
  readonly root = new THREE.Group();
  readonly mixer: THREE.AnimationMixer;
  readonly actions = new Map<string, THREE.AnimationAction>();
  readonly bones = new Map<string, THREE.Bone>();
  readonly model: THREE.Object3D;
  private wIdle = 1;
  private wWalk = 0;
  private wRun = 0;
  /** 0 on the ground .. 1 fully in the air pose */
  air = 0;
  /** extra procedural pose layers set by gameplay (0..1) */
  phone = 0;
  sit = 0;
  ride = 0;
  private baseQuat = new Map<string, THREE.Quaternion>();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  constructor(gltf: GLTF, clone = true) {
    this.model = clone ? SkeletonUtils.clone(gltf.scene) : gltf.scene;
    this.root.add(this.model);
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = false;
        m.frustumCulled = false; // skinned bounds are wrong once animated
      }
      const b = o as THREE.Bone;
      if (b.isBone) {
        this.bones.set(b.name.replace(/^mixamorig:?/, ''), b);
        this.baseQuat.set(b.name.replace(/^mixamorig:?/, ''), b.quaternion.clone());
      }
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of gltf.animations) {
      const a = this.mixer.clipAction(clip);
      this.actions.set(clip.name, a);
    }
    for (const name of ['idle', 'walk', 'run']) {
      const a = this.actions.get(name);
      if (a) {
        a.enabled = true;
        a.setEffectiveWeight(name === 'idle' ? 1 : 0);
        a.play();
      }
    }
  }

  static async load(url = 'models/rig.glb'): Promise<Avatar> {
    const gltf = await loadGLTF(url);
    return new Avatar(gltf, true);
  }

  /** Recolour the shared material per instance (materials are cloned once per avatar). */
  tint(color: THREE.ColorRepresentation, part: 'surface' | 'joints' = 'surface'): void {
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const isJoints = /joint/i.test(m.name);
      if ((part === 'joints') !== isJoints) return;
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      mat.color.set(color);
      m.material = mat;
    });
  }

  /** Blend idle / walk / run from the ground speed. Call every frame. */
  setLocomotion(speed: number, dt: number): void {
    let ti = 0;
    let tw = 0;
    let tr = 0;
    if (speed < 0.15) ti = 1;
    else if (speed < 2.9) {
      tw = 1;
    } else {
      const k = THREE.MathUtils.clamp((speed - 2.9) / 1.6, 0, 1);
      tw = 1 - k;
      tr = k;
    }
    const k = 1 - Math.exp(-dt * 9);
    this.wIdle += (ti - this.wIdle) * k;
    this.wWalk += (tw - this.wWalk) * k;
    this.wRun += (tr - this.wRun) * k;
    const idle = this.actions.get('idle');
    const walk = this.actions.get('walk');
    const run = this.actions.get('run');
    idle?.setEffectiveWeight(this.wIdle);
    walk?.setEffectiveWeight(this.wWalk);
    run?.setEffectiveWeight(this.wRun);
    if (walk) walk.timeScale = THREE.MathUtils.clamp(speed / WALK_SPEED, 0.6, 1.9);
    if (run) run.timeScale = THREE.MathUtils.clamp(speed / RUN_SPEED, 0.75, 1.6);
  }

  update(dt: number): void {
    this.mixer.update(dt);
    this.applyProcedural();
  }

  private rot(name: string, x: number, y: number, z: number, w: number): void {
    const b = this.bones.get(name);
    if (!b || w <= 0.001) return;
    this.q.setFromEuler(this.e.set(x, y, z));
    // layer on top of whatever the clips produced
    const target = b.quaternion.clone().multiply(this.q);
    b.quaternion.slerp(target, w);
  }

  /** Small pose layers on top of the clips: airborne tuck and holding a phone to the ear. */
  private applyProcedural(): void {
    const a = this.air;
    if (a > 0.01) {
      this.rot('LeftUpLeg', -0.5, 0, 0, a);
      this.rot('RightUpLeg', 0.25, 0, 0, a);
      this.rot('LeftLeg', 0.9, 0, 0, a);
      this.rot('RightLeg', 0.5, 0, 0, a);
      this.rot('LeftArm', 0, 0, -0.5, a);
      this.rot('RightArm', 0, 0, 0.5, a);
      this.rot('Spine', 0.12, 0, 0, a);
    }
    const p = this.phone;
    if (p > 0.01) {
      this.rot('RightArm', -0.2, 0.3, 1.05, p);
      this.rot('RightForeArm', 0.1, 0.3, 2.1, p);
      this.rot('Head', 0.05, 0, -0.12, p);
    }
  }
}
