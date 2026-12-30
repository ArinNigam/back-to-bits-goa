// Roll-down shutters: one instanced mesh for the whole complex, a collider behind each.
import * as THREE from 'three';
import { RAPIER, WORLD_GROUPS } from '../../physics/physics';
import type { Game } from '../../core/game';
import type { Marker } from '../../world/hero';

const TIME = 1.5; // seconds to roll

export interface Shutter {
  name: string;
  /** middle of the opening, at the sill's height plus half the opening */
  mid: THREE.Vector3;
  w: number;
  h: number;
  /** 0 = rolled up, 1 = down */
  down: number;
  want: number;
  fx: number;
  fz: number;
  top: THREE.Vector3;
  q: THREE.Quaternion;
  col: RAPIER.Collider;
}

/** Corrugated sheet, one metre wide and high, hanging down from the origin, with a bottom rail. */
function sheet(): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const RIBS = 26;
  const profile: [number, number][] = [];
  for (let i = 0; i < RIBS; i++) {
    const y = -(i / RIBS) * 0.965;
    const d = 0.965 / RIBS;
    profile.push([y, 0], [y - d * 0.35, 0.016], [y - d * 0.8, 0.016]);
  }
  profile.push([-0.965, 0], [-0.966, 0.03], [-1, 0.03], [-1, -0.01]);
  for (const [y, z] of profile) pos.push(-0.5, y, z, 0.5, y, z);
  for (let i = 0; i + 1 < profile.length; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

export class Shutters {
  readonly list: Shutter[] = [];
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private s = new THREE.Vector3();

  constructor(game: Game, markers: Marker[], down: (name: string) => boolean) {
    const mat = new THREE.MeshStandardMaterial({ color: '#8d989e', roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(sheet(), mat, markers.length);
    this.mesh.name = 'shops_shutters';
    this.mesh.receiveShadow = true;
    const tint = new THREE.Color();
    markers.forEach((mk, i) => {
      const w = Number(mk.extras.w ?? 2);
      const h = Number(mk.extras.h ?? 2.2);
      const q = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, mk.heading);
      const mid = mk.position.clone();
      mid.y -= h / 2;
      const col = game.physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(w / 2, h / 2, 0.06).setTranslation(mid.x, mid.y, mid.z).setRotation(q).setCollisionGroups(WORLD_GROUPS),
        game.physics.fixed,
      );
      const d = down(mk.name) ? 1 : 0;
      col.setEnabled(d === 1);
      this.list.push({ name: mk.name, mid, w, h, down: d, want: d, fx: Math.sin(mk.heading), fz: Math.cos(mk.heading), top: mk.position, q, col });
      this.mesh.setColorAt(i, tint.set(['#ffffff', '#e9dcc6', '#cfdcea', '#dfe8dc'][i % 4]));
      this.write(i, 1);
    });
    this.mesh.computeBoundingSphere(); // with every shutter down: the largest it ever gets
    this.list.forEach((s, i) => this.write(i, s.down));
    this.show();
    game.scene.add(this.mesh);
  }

  private write(i: number, down: number): void {
    const s = this.list[i];
    this.m.compose(s.top, s.q, this.s.set(s.w, Math.max(0.001, s.h * down), 1));
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private show(): void {
    this.mesh.visible = this.list.some((s) => s.down > 0);
  }

  /** Is the player in the doorway? Then it must not come down. */
  under(s: Shutter, x: number, z: number): boolean {
    const dx = x - s.mid.x;
    const dz = z - s.mid.z;
    return Math.abs(dx * s.fx + dz * s.fz) < 0.6 && Math.abs(dx * s.fz - dz * s.fx) < s.w / 2 + 0.45;
  }

  update(dt: number, x: number, z: number): void {
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (s.down === s.want) continue;
      if (s.want === 1 && s.down < 0.55 && this.under(s, x, z)) continue;
      s.down = s.want ? Math.min(1, s.down + dt / TIME) : Math.max(0, s.down - dt / TIME);
      s.col.setEnabled(s.down > 0.5);
      this.write(i, s.down);
      this.show();
    }
  }
}
