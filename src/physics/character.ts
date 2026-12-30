// Kinematic capsule driven by Rapier's character controller: slopes, auto-step, snap-to-ground.
import { Vector3 } from 'three';
import { Physics, RAPIER, PLAYER_GROUPS } from './physics';

export interface CharacterOptions {
  radius?: number;
  height?: number;
  stepHeight?: number;
  collisionGroups?: number;
  maxSlopeDeg?: number;
  /** check every step for having been let into a wall, and step back out (the player; not worth it for a crowd) */
  wallGuard?: boolean;
}

const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
/** how deep into solid, fixed geometry counts as "let into a wall" */
const SUNK = 0.012;

export class CharacterBody {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly controller: RAPIER.KinematicCharacterController;
  readonly radius: number;
  readonly height: number;
  /** capsule centre to feet */
  readonly footOffset: number;
  /** feet position */
  readonly position = new Vector3();
  readonly prevPosition = new Vector3();
  grounded = false;
  /** normal of the ground under the feet (valid when grounded) */
  readonly groundNormal = new Vector3(0, 1, 0);
  /** the gap the mover keeps to everything it touches */
  readonly skin = 0.03;
  /**
   * Optional exact limit applied to every step, after the physics engine has had its say (the campus
   * boundary sets this for the player). Gets the new feet position, to correct in place, and the one
   * before the step; returns true if it changed anything.
   */
  limit: ((pos: Vector3, prev: Vector3) => boolean) | null = null;
  /** steps in which the wall guard had to act (diagnostics, tests) */
  guardHits = 0;
  private snap = 0.4;
  private filterGroups: number;
  private readonly tmp = { x: 0, y: 0, z: 0 };
  private readonly centre = { x: 0, y: 0, z: 0 };
  private readonly push = { x: 0, z: 0 };
  private readonly touching: RAPIER.Collider[] = [];
  /** tests switch this off to see the engine's mover on its own */
  wallGuard: boolean;
  /** already overlapping something when the last step ended (a spawn point inside furniture, a door swung into us) */
  private wasSunk = true;

  constructor(
    private physics: Physics,
    opts: CharacterOptions = {},
  ) {
    this.radius = opts.radius ?? 0.3;
    this.height = opts.height ?? 1.75;
    this.footOffset = this.height / 2;
    this.filterGroups = opts.collisionGroups ?? PLAYER_GROUPS;
    this.wallGuard = opts.wallGuard ?? false;
    const halfCyl = Math.max(0.01, this.height / 2 - this.radius);
    const world = physics.world;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(halfCyl, this.radius).setCollisionGroups(this.filterGroups).setFriction(0),
      this.body,
    );
    const c = world.createCharacterController(this.skin);
    c.setUp({ x: 0, y: 1, z: 0 });
    c.setMaxSlopeClimbAngle(((opts.maxSlopeDeg ?? 52) * Math.PI) / 180);
    c.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    c.enableAutostep(opts.stepHeight ?? 0.42, 0.12, false);
    c.enableSnapToGround(this.snap);
    c.setApplyImpulsesToDynamicBodies(true);
    c.setCharacterMass(70);
    c.setSlideEnabled(true);
    this.controller = c;
  }

  setShape(radius: number, height: number): void {
    const halfCyl = Math.max(0.01, height / 2 - radius);
    this.collider.setShape(new RAPIER.Capsule(halfCyl, radius));
  }

  /** Place the feet at (x, y, z) immediately. */
  teleport(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
    this.prevPosition.copy(this.position);
    const t = { x, y: y + this.footOffset, z };
    this.body.setTranslation(t, true);
    this.body.setNextKinematicTranslation(t);
    // the collider only follows its body at the next physics step: without this the first move after a
    // teleport would be worked out at the old place
    this.physics.world.propagateModifiedBodyPositionsToColliders();
    this.grounded = false;
    this.wasSunk = true;
  }

  /**
   * Try to move by `delta` this physics step. Returns the movement that actually happened.
   * Call once per fixed step, before Physics.step().
   */
  move(delta: Vector3, allowSnap: boolean, out: Vector3): Vector3 {
    if (allowSnap) this.controller.enableSnapToGround(this.snap);
    else this.controller.disableSnapToGround();
    this.tmp.x = delta.x;
    this.tmp.y = delta.y;
    this.tmp.z = delta.z;
    this.controller.computeColliderMovement(this.collider, this.tmp, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, this.filterGroups);
    const m = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();
    this.prevPosition.copy(this.position);
    this.position.x += m.x;
    this.position.y += m.y;
    this.position.z += m.z;
    if (this.wallGuard) this.guard();
    if (this.limit) this.limit(this.position, this.prevPosition);
    this.body.setNextKinematicTranslation({ x: this.position.x, y: this.position.y + this.footOffset, z: this.position.z });
    return out.set(this.position.x - this.prevPosition.x, this.position.y - this.prevPosition.y, this.position.z - this.prevPosition.z);
  }

  /**
   * The engine's mover now and then lets a whole step through a wall it is resting against (its sweep
   * misses when it starts exactly at the skin distance) and never steps back out, so the error adds up.
   * After each move: if the capsule has just been let into fixed geometry, push it straight back out.
   * An overlap that was already there (spawned inside furniture, a door swung into us) is left alone.
   */
  private guard(): void {
    let sunk = this.sunk();
    if (sunk && !this.wasSunk) {
      this.guardHits++;
      for (let pass = 0; pass < 2 && sunk; pass++) {
        const len = Math.hypot(this.push.x, this.push.z);
        const k = len > 0.25 ? 0.25 / len : 1;
        this.position.x += this.push.x * k;
        this.position.z += this.push.z * k;
        sunk = this.sunk();
      }
    }
    this.wasSunk = sunk;
  }

  /** Is the capsule, at `position`, inside fixed walls? Leaves the way out in `push`. */
  private sunk(): boolean {
    const c = this.centre;
    c.x = this.position.x;
    c.y = this.position.y + this.footOffset;
    c.z = this.position.z;
    const shape = this.collider.shape;
    const hits = this.touching;
    hits.length = 0;
    const F = RAPIER.QueryFilterFlags;
    this.physics.world.intersectionsWithShape(
      c,
      UPRIGHT,
      shape,
      (col) => {
        hits.push(col);
        return true;
      },
      F.EXCLUDE_SENSORS | F.EXCLUDE_DYNAMIC | F.EXCLUDE_KINEMATIC,
      this.filterGroups,
    );
    this.push.x = 0;
    this.push.z = 0;
    let found = false;
    for (const col of hits) {
      if (col.shape.type === RAPIER.ShapeType.HeightField) continue;
      const ct = col.contactShape(shape, c, UPRIGHT, 0);
      if (!ct || ct.distance > -SUNK) continue;
      // floors, steps and ceilings are the mover's own business; this is about walls
      const n = ct.normal1;
      if (Math.abs(n.y) > 0.6) continue;
      const h = Math.hypot(n.x, n.z);
      if (h < 1e-4) continue;
      // back to the full skin distance, where the mover's own sweeps work best
      const depth = -ct.distance + this.skin + 0.002;
      this.push.x += (n.x / h) * depth;
      this.push.z += (n.z / h) * depth;
      found = true;
    }
    hits.length = 0;
    return found;
  }

  /** Number of things hit during the last move, and the horizontal normal of the firmest one. */
  lastWallNormal(out: Vector3): boolean {
    const n = this.controller.numComputedCollisions();
    let found = false;
    let best = 1;
    for (let i = 0; i < n; i++) {
      const col = this.controller.computedCollision(i);
      if (!col) continue;
      const ny = col.normal1.y;
      if (Math.abs(ny) < best) {
        best = Math.abs(ny);
        out.set(col.normal1.x, col.normal1.y, col.normal1.z);
        found = true;
      }
    }
    return found && best < 0.5;
  }

  dispose(): void {
    this.physics.world.removeCharacterController(this.controller);
    this.physics.world.removeRigidBody(this.body);
  }
}
