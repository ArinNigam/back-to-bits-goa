// Cheap instanced things: far-away people made of six soft blocks each (one draw call for all of
// them), and the round blob shadows under everybody who does not cast a real shadow.
import * as THREE from 'three';
import type { Look } from './looks';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qy = new THREE.Quaternion();
const _qx = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _v = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Unit box with softened corners (1 x 1 x 1, centred). */
export function softBlock(seg = 2, round = 0.4): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    s.copy(v).normalize().multiplyScalar(0.62);
    v.lerp(s, round);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A pool of instanced soft blocks with per-instance colour. Parts are written by index. */
export class Blocks {
  readonly mesh: THREE.InstancedMesh;
  private dirty = false;
  private colorDirty = false;
  private used = 0;

  constructor(
    parent: THREE.Object3D,
    readonly capacity: number,
    castShadow: boolean,
    name: string,
  ) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.name = name;
    this.mesh = new THREE.InstancedMesh(softBlock(), mat, capacity);
    this.mesh.name = name;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, _c.set(0xffffff));
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    parent.add(this.mesh);
  }

  begin(): void {
    this.used = 0;
  }

  /** Block centred at the origin of (pos, quat) with the given size. */
  put(pos: THREE.Vector3, quat: THREE.Quaternion, sx: number, sy: number, sz: number, hex: number): void {
    if (this.used >= this.capacity) return;
    _m.compose(pos, quat, _s.set(sx, sy, sz));
    this.mesh.setMatrixAt(this.used, _m);
    this.mesh.setColorAt(this.used, _c.setHex(hex));
    this.used++;
  }

  end(): void {
    this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/**
 * Write one far-away person: torso, head, two legs, two arms. `phase` drives the walk swing,
 * `moving` 0..1 scales it, `sit` folds the legs.
 */
export function putFarPerson(b: Blocks, x: number, y: number, z: number, heading: number, look: Look, phase: number, moving: number, sit: number): void {
  const h = look.scale;
  const w = look.build * h;
  _qy.setFromAxisAngle(Y, heading);
  const sw = Math.sin(phase) * 0.55 * moving;
  const drop = sit > 0.5 ? (sit > 1.5 ? 0.82 : 0.48) * h : 0;
  const base = y - drop;
  // torso
  _p.set(0, 1.17 * h, 0).applyQuaternion(_qy);
  _p.x += x;
  _p.y += base;
  _p.z += z;
  b.put(_p, _qy, 0.4 * w, 0.58 * h, 0.24 * w, look.shirt);
  // head
  _p.set(0, 1.62 * h, 0.01).applyQuaternion(_qy);
  _p.x += x;
  _p.y += base;
  _p.z += z;
  b.put(_p, _qy, 0.2 * h, 0.25 * h, 0.22 * h, look.hairStyle >= 0 || look.cap >= 0 ? (look.cap >= 0 ? look.cap : look.hair) : look.skin);
  for (let side = -1; side <= 1; side += 2) {
    // leg, swinging about the hip
    const a = sit > 0.5 ? -1.45 : sw * side;
    _qx.setFromAxisAngle(X, a);
    _q.copy(_qy).multiply(_qx);
    _v.set(0, -0.43 * h, 0).applyQuaternion(_qx);
    _p.set(side * 0.1 * w, 0.88 * h + _v.y, _v.z).applyQuaternion(_qy);
    _p.x += x;
    _p.y += base;
    _p.z += z;
    b.put(_p, _q, 0.15 * w, 0.88 * h, 0.16 * w, look.pants);
    // arm, swinging the other way
    _qx.setFromAxisAngle(X, -sw * side * 0.8);
    _q.copy(_qy).multiply(_qx);
    _v.set(0, -0.3 * h, 0).applyQuaternion(_qx);
    _p.set(side * 0.25 * w, 1.42 * h + _v.y, _v.z).applyQuaternion(_qy);
    _p.x += x;
    _p.y += base;
    _p.z += z;
    b.put(_p, _q, 0.1 * w, 0.62 * h, 0.11 * w, look.arm === look.skin ? look.skin : look.arm);
  }
}

/** Soft round shadows on the ground, one instanced quad each. */
export class Blobs {
  readonly mesh: THREE.InstancedMesh;
  private used = 0;

  constructor(
    parent: THREE.Object3D,
    readonly capacity: number,
  ) {
    const size = 64;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.3)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.name = 'npc_blobs';
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, mat, capacity);
    this.mesh.name = 'npc_blobs';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(this.mesh);
  }

  begin(): void {
    this.used = 0;
  }

  put(x: number, y: number, z: number, radius: number): void {
    if (this.used >= this.capacity) return;
    _m.makeScale(radius * 2, 1, radius * 2);
    _m.setPosition(x, y + 0.04, z);
    this.mesh.setMatrixAt(this.used++, _m);
  }

  end(): void {
    this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export { X as AXIS_X, Y as AXIS_Y, Z as AXIS_Z };
