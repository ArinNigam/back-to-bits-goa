// Thin wrapper around Rapier: one fixed body holds every static collider.
import RAPIER from '@dimforge/rapier3d-compat';
import type { HeightGrid } from '../world/campus';
import { bytes } from '../core/net';

export { RAPIER };

// collision groups: (membership << 16) | filter
export const G_WORLD = 0x0001; // terrain, buildings, trees, props
export const G_PLAYER = 0x0002;
export const G_NPC = 0x0004;
export const G_BOUNDARY = 0x0008; // invisible campus walls (camera ignores these)
export const G_DYNAMIC = 0x0010; // balls and other loose things
export const G_SENSOR = 0x0020;

export function groups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export const WORLD_GROUPS = groups(G_WORLD, G_PLAYER | G_NPC | G_DYNAMIC);
export const BOUNDARY_GROUPS = groups(G_BOUNDARY, G_PLAYER | G_DYNAMIC);
export const PLAYER_GROUPS = groups(G_PLAYER, G_WORLD | G_BOUNDARY | G_DYNAMIC | G_NPC);
export const DYNAMIC_GROUPS = groups(G_DYNAMIC, G_WORLD | G_BOUNDARY | G_DYNAMIC | G_PLAYER | G_NPC);
/** for camera and line-of-sight rays: solid world only */
export const RAY_WORLD = groups(0xffff, G_WORLD);

export interface RayHit {
  toi: number;
  nx: number;
  ny: number;
  nz: number;
  collider: RAPIER.Collider;
}

export class Physics {
  readonly world: RAPIER.World;
  readonly fixed: RAPIER.RigidBody;
  readonly dt = 1 / 60;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -19.6, z: 0 });
    this.world.timestep = this.dt;
    this.fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    // Rapier 0.21 ends EVERY step with World.mapNewSoftBodies(): it walks every collider and body across the
    // WebAssembly border (and builds an array of them all) looking for things a soft body made or tore. This game
    // has no soft bodies, and every body and collider is made and removed through the world's own functions,
    // which keep their maps right themselves (read in the library: RigidBodySet.remove, ColliderSet.remove).
    // With the campus's thousands of fixed colliders that walk was most of the cost of a step, and a slow phone
    // takes several steps a frame. So: skip it while there is no soft body, do it in full as soon as there is one.
    const world = this.world;
    const sweep = world.mapNewSoftBodies.bind(world);
    world.mapNewSoftBodies = () => {
      if (world.softBodies.len() > 0) sweep();
    };
  }

  static async create(): Promise<Physics> {
    // a built game carries the engine's WebAssembly as a file of its own (see splitPhysicsWasm in vite.config.ts)
    if (import.meta.env.PROD) (globalThis as { __rapierWasm?: ArrayBuffer }).__rapierWasm = await bytes('physics/rapier.wasm');
    await RAPIER.init();
    return new Physics();
  }

  step(): void {
    this.world.step();
  }

  // ------------------------------------------------------------ static colliders

  addHeightfield(grid: HeightGrid): RAPIER.Collider {
    const nrows = grid.nz - 1;
    const ncols = grid.nx - 1;
    // Rapier wants column-major: index = col * (nrows + 1) + row, rows along z, columns along x
    const heights = new Float32Array(grid.nx * grid.nz);
    for (let ix = 0; ix < grid.nx; ix++) {
      for (let iz = 0; iz < grid.nz; iz++) heights[ix * grid.nz + iz] = grid.h[iz * grid.nx + ix];
    }
    const desc = RAPIER.ColliderDesc.heightfield(nrows, ncols, heights, { x: grid.width, y: 1, z: grid.depth })
      .setTranslation(grid.x0 + grid.width / 2, 0, grid.z0 + grid.depth / 2)
      .setCollisionGroups(WORLD_GROUPS)
      .setFriction(0.9);
    return this.world.createCollider(desc, this.fixed);
  }

  addBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    rotY = 0,
    collisionGroups = WORLD_GROUPS,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(cx, cy, cz)
      .setRotation({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) })
      .setCollisionGroups(collisionGroups);
    return this.world.createCollider(desc, this.fixed);
  }

  /** Oriented box given a full quaternion (used by GLB collision markers). */
  addBoxQuat(
    c: { x: number; y: number; z: number },
    half: { x: number; y: number; z: number },
    q: { x: number; y: number; z: number; w: number },
    collisionGroups = WORLD_GROUPS,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(Math.max(half.x, 0.01), Math.max(half.y, 0.01), Math.max(half.z, 0.01))
      .setTranslation(c.x, c.y, c.z)
      .setRotation(q)
      .setCollisionGroups(collisionGroups);
    return this.world.createCollider(desc, this.fixed);
  }

  /** Vertical wall segment from (ax, az) to (bx, bz) between y0 and y1. */
  addWall(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    y0: number,
    y1: number,
    thickness = 0.3,
    collisionGroups = WORLD_GROUPS,
  ): RAPIER.Collider | null {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return null;
    const rotY = Math.atan2(-dz, dx);
    return this.addBox((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2, len / 2, (y1 - y0) / 2, thickness / 2, rotY, collisionGroups);
  }

  addCylinder(x: number, y: number, z: number, halfHeight: number, radius: number, collisionGroups = WORLD_GROUPS): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cylinder(halfHeight, radius).setTranslation(x, y, z).setCollisionGroups(collisionGroups);
    return this.world.createCollider(desc, this.fixed);
  }

  addTrimesh(vertices: Float32Array, indices: Uint32Array, collisionGroups = WORLD_GROUPS): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.trimesh(vertices, indices).setCollisionGroups(collisionGroups);
    return this.world.createCollider(desc, this.fixed);
  }

  remove(c: RAPIER.Collider): void {
    this.world.removeCollider(c, false);
  }

  // ------------------------------------------------------------ queries

  /** Ray against the solid world. Returns the hit or null. */
  raycast(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxToi: number,
    filterGroups = RAY_WORLD,
    exclude?: RAPIER.Collider,
  ): RayHit | null {
    this.ray.origin.x = ox;
    this.ray.origin.y = oy;
    this.ray.origin.z = oz;
    this.ray.dir.x = dx;
    this.ray.dir.y = dy;
    this.ray.dir.z = dz;
    const hit = this.world.castRayAndGetNormal(this.ray, maxToi, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, filterGroups, exclude);
    if (!hit) return null;
    return { toi: hit.timeOfImpact, nx: hit.normal.x, ny: hit.normal.y, nz: hit.normal.z, collider: hit.collider };
  }

  /** Height of the first solid surface below (x, y, z), or null. */
  groundBelow(x: number, y: number, z: number, maxDist = 50): number | null {
    const hit = this.raycast(x, y, z, 0, -1, 0, maxDist);
    return hit ? y - hit.toi : null;
  }

  /** The same, looking only at the colliders `keep` accepts (to see the floor under a stool or a table). */
  groundBelowIf(x: number, y: number, z: number, maxDist: number, keep: (c: RAPIER.Collider) => boolean): number | null {
    this.ray.origin.x = x;
    this.ray.origin.y = y;
    this.ray.origin.z = z;
    this.ray.dir.x = 0;
    this.ray.dir.y = -1;
    this.ray.dir.z = 0;
    const hit = this.world.castRay(this.ray, maxDist, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, RAY_WORLD, undefined, undefined, keep);
    return hit ? y - hit.timeOfImpact : null;
  }
}
