// The far ground in two draw calls (phones). The ground comes as squares of 190 m and the hills around the campus
// as tiles, a draw call each, and forty to sixty of them stand in a phone's view. Those that terrain.ts already
// draws at its simplest level share one material, so their index lists are joined into one mesh per frame that needs
// it: the same corners, the same shader, the same picture. Squares close to the player are left to terrain.ts.
import * as THREE from 'three';
import type { Game } from '../core/game';

interface Piece {
  mesh: THREE.Mesh;
  /** corners of its triangles in the shared vertex buffer */
  list: Uint32Array;
  sphere: THREE.Sphere;
  /** whether it may be drawn from here now */
  ready: () => boolean;
  /** drawn from here now */
  mine: boolean;
  /** in the present index list */
  listed: boolean;
}

/** what terrain.ts keeps of each square */
interface Chunk {
  geo: THREE.BufferGeometry;
  ranges: [number, number][];
  level: number;
}

const _sphere = new THREE.Sphere();
const _frustum = new THREE.Frustum();
const _m = new THREE.Matrix4();

/** Pieces that share a material, drawn as one mesh whose index list holds those in view. */
class Joined {
  readonly mesh: THREE.Mesh;
  private readonly index: THREE.BufferAttribute;

  constructor(private pieces: Piece[], attributes: Record<string, THREE.BufferAttribute>, material: THREE.Material, name: string) {
    const geo = new THREE.BufferGeometry();
    for (const k of Object.keys(attributes)) geo.setAttribute(k, attributes[k]);
    const room = pieces.reduce((a, p) => a + p.list.length, 0);
    this.index = new THREE.BufferAttribute(attributes.position.count > 65535 ? new Uint32Array(room) : new Uint16Array(room), 1);
    this.index.setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(this.index);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false; // piece by piece, below
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = pieces[0].mesh.receiveShadow;
    this.mesh.visible = false;
    pieces[0].mesh.parent!.add(this.mesh);
  }

  update(frustum: THREE.Frustum, on: boolean): void {
    let stale = false;
    for (const p of this.pieces) {
      const mine = on && p.ready();
      if (mine !== p.mine) {
        p.mine = mine;
        p.mesh.layers.mask = mine ? 0 : 1;
        if (p.listed) stale = true;
      }
      if (mine && !p.listed && frustum.intersectsSphere(p.sphere)) stale = true;
    }
    if (!stale) return;
    // a little more than is in view, so that turning the head does not write the list anew every frame
    const a = this.index.array as Uint16Array | Uint32Array;
    let n = 0;
    for (const p of this.pieces) {
      _sphere.copy(p.sphere);
      _sphere.radius *= 1.6;
      p.listed = p.mine && frustum.intersectsSphere(_sphere);
      if (!p.listed) continue;
      a.set(p.list, n);
      n += p.list.length;
    }
    this.index.clearUpdateRanges();
    this.index.addUpdateRange(0, n);
    this.index.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, n);
    this.mesh.visible = n > 0;
  }
}

export class FarGround {
  /** `?ground=0`, and the comparison in tests/perf_views.mjs */
  enabled = true;
  private joined: Joined[] = [];

  constructor(private game: Game) {
    const t = game.terrain;
    const squares = this.squares((t as unknown as { chunks?: Chunk[] }).chunks ?? [], t.group);
    if (squares) this.joined.push(squares);
    const hills = this.hills(t.farMesh);
    if (hills) this.joined.push(hills);
  }

  /** The campus ground: the corners its simplest level uses, taken out of every square into one small buffer. */
  private squares(chunks: Chunk[], group: THREE.Group): Joined | null {
    const meshes = new Map(group.children.map((o) => [(o as THREE.Mesh).geometry, o as THREE.Mesh]));
    const pos: number[] = [];
    const nor: number[] = [];
    const pieces: Piece[] = [];
    for (const c of chunks) {
      const mesh = meshes.get(c.geo);
      const last = c.ranges.length - 1;
      if (!mesh || !c.geo.index || !c.geo.boundingSphere || last < 1) return null;
      const [from, count] = c.ranges[last];
      const P = c.geo.attributes.position.array;
      const N = c.geo.attributes.normal.array;
      const seen = new Map<number, number>();
      const list = new Uint32Array(count);
      for (let i = 0; i < count; i++) {
        const v = c.geo.index.array[from + i];
        let k = seen.get(v);
        if (k === undefined) {
          k = pos.length / 3;
          seen.set(v, k);
          pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
          nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
        }
        list[i] = k;
      }
      pieces.push({ mesh, list, sphere: c.geo.boundingSphere, ready: () => c.level === last, mine: false, listed: false });
    }
    if (pieces.length < 2) return null;
    const attributes = { position: new THREE.Float32BufferAttribute(pos, 3), normal: new THREE.Float32BufferAttribute(nor, 3) };
    return new Joined(pieces, attributes, this.game.terrain.material, 'ground_far');
  }

  /** The hills: their tiles share one vertex buffer already. */
  private hills(far: THREE.Object3D | undefined): Joined | null {
    const tiles = (far?.children ?? []) as THREE.Mesh[];
    if (tiles.length < 2) return null;
    const first = tiles[0].geometry;
    if (tiles.some((m) => m.geometry.attributes.position !== first.attributes.position || m.material !== tiles[0].material || !m.geometry.index || !m.geometry.boundingSphere)) return null;
    const pieces = tiles.map((mesh) => ({ mesh, list: mesh.geometry.index!.array as Uint32Array, sphere: mesh.geometry.boundingSphere!, ready: () => true, mine: false, listed: false }));
    return new Joined(pieces, first.attributes as Record<string, THREE.BufferAttribute>, tiles[0].material as THREE.Material, 'hills');
  }

  /** After the camera has moved. */
  update(): void {
    const cam = this.game.camera;
    cam.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const j of this.joined) j.update(_frustum, this.enabled);
  }
}
