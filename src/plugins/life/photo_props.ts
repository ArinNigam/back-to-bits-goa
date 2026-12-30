// What people hold and what flashes: every phone on the campus and the raised fingers of every peace sign in one
// draw call, the flash in one more (drawn only while something flashes).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
}

/** upright, screen towards +z. The screen is the only thing here bright enough in blue to glow (see the material). */
function phoneGeometry(): THREE.BufferGeometry {
  return mergeGeometries([
    paint(new THREE.BoxGeometry(0.076, 0.158, 0.0095), '#17181b'),
    paint(new THREE.PlaneGeometry(0.068, 0.146).translate(0, 0, 0.0054), '#c9dcff'),
    paint(new THREE.BoxGeometry(0.026, 0.026, 0.004).translate(0.02, 0.058, -0.006), '#3a3d44'),
  ], false)!;
}
/** two fingers from the origin upwards, the inside towards +z; white, tinted with the skin */
function fingersGeometry(): THREE.BufferGeometry {
  const one = (a: number): THREE.BufferGeometry => paint(new THREE.CapsuleGeometry(0.0098, 0.07, 2, 6).translate(0, 0.036, 0).rotateZ(a), '#ffffff');
  return mergeGeometries([one(0.24), one(-0.24)], false)!;
}

const _m = new THREE.Matrix4();
const _one = new THREE.Vector3(1, 1, 1);
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _white = new THREE.Color(1, 1, 1);

export class PhotoProps {
  readonly mesh: THREE.BatchedMesh;
  readonly flashMesh: THREE.InstancedMesh;
  private phones: number[] = [];
  private fingers: number[] = [];
  private np = 0;
  private nf = 0;
  private flashes: { p: THREE.Vector3; to: THREE.Vector3; t: number }[] = [];
  /** for tests: where the phones drawn in this frame are (the first `count`) */
  readonly at: THREE.Vector3[] = [];

  constructor(scene: THREE.Object3D, maxPhones = 26, maxFingers = 20) {
    const a = phoneGeometry();
    const b = fingersGeometry();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 });
    mat.name = 'life_photo_props';
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * smoothstep(0.93, 0.98, vColor.b) * step(vColor.r, 0.75) * 0.85;');
    };
    this.mesh = new THREE.BatchedMesh(maxPhones + maxFingers, a.attributes.position.count + b.attributes.position.count, 0, mat);
    const ga = this.mesh.addGeometry(a);
    const gb = this.mesh.addGeometry(b);
    for (let i = 0; i < maxPhones; i++) this.phones.push(this.mesh.addInstance(ga));
    for (let i = 0; i < maxFingers; i++) this.fingers.push(this.mesh.addInstance(gb));
    for (const i of this.phones) this.mesh.setColorAt(i, _white);
    for (const i of [...this.phones, ...this.fingers]) this.mesh.setVisibleAt(i, false);
    a.dispose();
    b.dispose();
    this.mesh.name = 'life_photo_props';
    this.mesh.sortObjects = false;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    scene.add(this.mesh);

    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const x = cv.getContext('2d')!;
    const g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(255,255,255,.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    const fm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    fm.name = 'life_photo_flash';
    this.flashMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), fm, 12);
    this.flashMesh.name = 'life_photo_flash';
    this.flashMesh.setColorAt(0, _white);
    this.flashMesh.frustumCulled = false;
    this.flashMesh.matrixAutoUpdate = false;
    this.flashMesh.renderOrder = 6;
    this.flashMesh.visible = false;
    scene.add(this.flashMesh);
  }

  begin(): void {
    this.np = this.nf = 0;
  }
  phone(p: THREE.Vector3, q: THREE.Quaternion): void {
    if (this.np >= this.phones.length) return;
    (this.at[this.np] ??= new THREE.Vector3()).copy(p);
    this.put(this.phones[this.np++], p, q);
  }
  peace(p: THREE.Vector3, q: THREE.Quaternion, skin: number, scale: number): void {
    if (this.nf >= this.fingers.length) return;
    const i = this.fingers[this.nf++];
    this.put(i, p, q, scale);
    this.mesh.setColorAt(i, _c.setHex(skin));
  }
  private put(i: number, p: THREE.Vector3, q: THREE.Quaternion, scale = 1): void {
    this.mesh.setMatrixAt(i, _m.compose(p, q, scale === 1 ? _one : _s.setScalar(scale)));
    if (!this.mesh.getVisibleAt(i)) this.mesh.setVisibleAt(i, true);
  }
  end(): void {
    for (let i = this.np; i < this.phones.length; i++) if (this.mesh.getVisibleAt(this.phones[i])) this.mesh.setVisibleAt(this.phones[i], false);
    for (let i = this.nf; i < this.fingers.length; i++) if (this.mesh.getVisibleAt(this.fingers[i])) this.mesh.setVisibleAt(this.fingers[i], false);
    this.mesh.visible = this.np + this.nf > 0;
  }

  /** A flash at `p`, lighting what stands at `to`. */
  flash(p: THREE.Vector3, to: THREE.Vector3): void {
    if (this.flashes.length < 6) this.flashes.push({ p: p.clone(), to: to.clone(), t: 0 });
  }
  get count(): number {
    return this.np;
  }
  get flashing(): boolean {
    return this.flashes.length > 0;
  }

  updateFlash(dt: number, camera: THREE.Camera): void {
    const f = this.flashes;
    const mesh = this.flashMesh;
    for (let i = f.length - 1; i >= 0; i--) if ((f[i].t += dt) > 0.2) f.splice(i, 1);
    mesh.visible = f.length > 0;
    if (!f.length) return;
    let n = 0;
    for (const o of f) {
      const k = o.t < 0.05 ? 1 : 1 - (o.t - 0.05) / 0.15;
      mesh.setMatrixAt(n, _m.compose(o.p, camera.quaternion, _s.setScalar(1.5)));
      mesh.setColorAt(n++, _c.setRGB(1, 0.98, 0.94).multiplyScalar(1.6 * k));
      // the light that falls on the people in front of it
      _p.copy(camera.position).sub(o.to).setLength(1.1).add(o.to); // between them and whoever looks on: it covers all alike
      mesh.setMatrixAt(n, _m.compose(_p, camera.quaternion, _s.set(4.6, 3.6, 1)));
      mesh.setColorAt(n++, _c.setRGB(1, 0.97, 0.9).multiplyScalar(0.26 * k));
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
}
