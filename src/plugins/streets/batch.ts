// One BatchedMesh per material: every prop, sign and road tile that shares a material is one draw call,
// culled object by object on the CPU, with a cheaper model for things further away.
import * as THREE from 'three';

interface Item {
  geo: number;
  lod: number;
  m: THREE.Matrix4;
  x: number;
  z: number;
  far: number;
  near: number;
  color: THREE.Color | null;
  id: number;
  state: number;
}

export interface PutOptions {
  /** hidden beyond this many metres (default: always drawn) */
  far?: number;
  /** cheaper geometry used beyond `near` metres */
  lod?: number;
  near?: number;
  color?: THREE.ColorRepresentation;
  scale?: number;
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export class Batch {
  private geos: THREE.BufferGeometry[] = [];
  private items: Item[] = [];
  mesh: THREE.BatchedMesh | null = null;
  shown = 0;
  triangles = 0;

  constructor(
    readonly name: string,
    readonly material: THREE.Material,
    readonly cast: boolean,
    readonly receive = true,
  ) {}

  geo(g: THREE.BufferGeometry): number {
    this.geos.push(g);
    return this.geos.length - 1;
  }

  put(geo: number, x: number, y: number, z: number, ry = 0, o: PutOptions = {}): void {
    const s = o.scale ?? 1;
    const m = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(s, s, s));
    this.items.push({ geo, lod: o.lod ?? -1, m, x, z, far: o.far ?? 1e9, near: o.near ?? 1e9, color: o.color === undefined ? null : new THREE.Color(o.color), id: -1, state: -1 });
  }

  /** A one-off already in world space, positioned for culling at its own centre. */
  world(g: THREE.BufferGeometry, far?: number): void {
    const c = g.boundingSphere!.center.clone();
    g.translate(-c.x, -c.y, -c.z);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    this.put(this.geo(g), c.x, c.y, c.z, 0, { far });
  }

  get count(): number {
    return this.items.length;
  }

  /** Creates the mesh in small steps. Added to the scene by the caller when finished. */
  *build(): Generator<void> {
    if (!this.items.length) return;
    let nv = 0;
    let ni = 0;
    for (const g of this.geos) {
      nv += g.attributes.position.count;
      ni += g.index!.count;
    }
    const mesh = new THREE.BatchedMesh(this.items.length, nv, ni, this.material);
    mesh.name = `streets_${this.name}`;
    mesh.sortObjects = false;
    mesh.perObjectFrustumCulled = true;
    mesh.frustumCulled = false;
    mesh.castShadow = this.cast;
    mesh.receiveShadow = this.receive;
    mesh.matrixAutoUpdate = false;
    yield;
    const ids: number[] = [];
    let work = 0;
    for (const g of this.geos) {
      ids.push(mesh.addGeometry(g));
      work += g.attributes.position.count;
      if (work > 4000) {
        work = 0;
        yield;
      }
    }
    const white = new THREE.Color(1, 1, 1);
    const colored = this.items.some((i) => i.color);
    let n = 0;
    for (const it of this.items) {
      it.geo = ids[it.geo];
      if (it.lod >= 0) it.lod = ids[it.lod];
      it.id = mesh.addInstance(it.geo);
      mesh.setMatrixAt(it.id, it.m);
      if (colored) mesh.setColorAt(it.id, it.color ?? white);
      mesh.setVisibleAt(it.id, false);
      if (++n % 200 === 0) yield;
    }
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    this.mesh = mesh;
  }

  /** Hide what is too far and swap models. Cheap: runs a few times a second. */
  cull(cx: number, cz: number, scale: number): void {
    const mesh = this.mesh;
    if (!mesh) return;
    let shown = 0;
    for (const it of this.items) {
      const dx = it.x - cx;
      const dz = it.z - cz;
      const d2 = dx * dx + dz * dz;
      const far = it.far * scale;
      const near = it.near * scale;
      const s = d2 > far * far ? 0 : it.lod >= 0 && d2 > near * near ? 2 : 1;
      if (s) shown++;
      if (s === it.state) continue;
      if (s === 0) mesh.setVisibleAt(it.id, false);
      else {
        mesh.setVisibleAt(it.id, true);
        if (it.lod >= 0) mesh.setGeometryIdAt(it.id, s === 2 ? it.lod : it.geo);
      }
      it.state = s;
    }
    this.shown = shown;
    mesh.visible = shown > 0;
  }
}
