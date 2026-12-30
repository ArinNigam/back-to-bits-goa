import { Quaternion, Vector3 } from 'three';
import { DYNAMIC_GROUPS, G_PLAYER, G_SENSOR, RAPIER } from '../../physics/physics';

// h is centre height above the support. r bounds the horizontal footprint.
function kind(
  label: string,
  r: number,
  h: number,
  kg: number,
  friction: number,
  bounce: number,
  drag: number,
  spinDrag: number,
  sound: string,
  pitch: number,
  ball = false,
) {
  return { label, r, h, kg, friction, bounce, drag, spinDrag, sound, pitch, ball };
}

export const kinds = {
  football: kind('Football', 0.11, 0.11, 0.43, 0.58, 0.61, 0.14, 2.3, 'bounce', 0.83, true),
  basketball: kind('Basketball', 0.12, 0.12, 0.62, 0.68, 0.84, 0.065, 1.4, 'bounce', 0.95, true),
  volleyball: kind('Volleyball', 0.105, 0.105, 0.27, 0.52, 0.69, 0.22, 1.7, 'bounce', 1.16, true),
  tennis: kind('Tennis ball', 0.034, 0.034, 0.058, 0.57, 0.74, 0.32, 2.1, 'bounce', 1.8, true),
  cricketball: kind('Cricket ball', 0.036, 0.036, 0.158, 0.49, 0.53, 0.08, 2, 'thud', 1.6, true),
  chair: kind('Chair', 0.32, 0.44, 2.7, 0.62, 0.09, 0.3, 0.9, 'chair', 1),
  bucket: kind('Bucket', 0.16, 0.165, 0.48, 0.46, 0.26, 0.31, 1.6, 'clang', 1.55),
  cone: kind('Cone', 0.19, 0.24, 1.1, 0.88, 0.12, 0.34, 1.2, 'thud', 1.16),
  bottle: kind('Bottle', 0.041, 0.13, 0.33, 0.4, 0.19, 0.32, 1.9, 'thud', 1.65),
  box: kind('Box', 0.265, 0.14, 0.85, 0.64, 0.08, 0.39, 0.8, 'paper', 0.82),
  dustbin: kind('Dustbin', 0.26, 0.4, 5, 0.77, 0.1, 0.22, 1.4, 'clang', 0.7),
  stumps: kind('Stumps', 0.133, 0.356, 0.91, 0.84, 0.12, 0.24, 1.1, 'thud', 1.32),
  mug: kind('Mug', 0.065, 0.065, 0.11, 0.5, 0.24, 0.45, 1.7, 'clang', 1.85),
  glass: kind('Glass', 0.039, 0.06, 0.09, 0.43, 0.22, 0.28, 1.5, 'clang', 1.8),
  plate: kind('Plate', 0.14, 0.016, 0.3, 0.6, 0.12, 0.45, 1.1, 'plates', 1),
  duster: kind('Duster', 0.083, 0.025, 0.095, 0.79, 0.05, 0.5, 1.8, 'thud', 1.4),
  chalk: kind('Chalk', 0.037, 0.008, 0.012, 0.65, 0.09, 0.52, 2, 'chalk', 1),
  dumbbell: kind('Dumbbell', 0.16, 0.08, 5, 0.8, 0.06, 0.25, 1.4, 'thud', 0.7),
};
export type Kind = keyof typeof kinds;
export function known(k: string): k is Kind {
  return Object.hasOwn(kinds, k);
}

export class Prop {
  readonly spec;
  readonly home = new Vector3();
  readonly upright = new Quaternion();
  readonly pos = new Vector3();
  readonly prev = new Vector3();
  readonly rot = new Quaternion();
  readonly oldRot = new Quaternion();
  readonly velocity = new Vector3();
  readonly shot = new Vector3();
  readonly sweep;
  body: RAPIER.RigidBody | null = null;
  slot = -1;
  visible = false;
  sleeping = false;
  quiet = 0;
  cooldown = 0;
  lastSound = 0;
  touches = 0;
  returnIn = 0;
  invalid = false;
  scored = false;
  bowled = false;
  constructor(
    readonly id: number,
    readonly kind: Kind,
    x: number,
    y: number,
    z: number,
    yaw: number,
    readonly source: string,
  ) {
    this.spec = kinds[kind];
    this.home.set(x, y, z);
    this.pos.copy(this.home);
    this.shot.copy(this.pos);
    this.prev.copy(this.pos);
    this.upright.setFromAxisAngle(UP, yaw);
    this.rot.copy(this.upright);
    this.oldRot.copy(this.rot);
    this.sweep = new RAPIER.Ball(this.spec.ball ? this.spec.r : Math.hypot(this.spec.h, this.spec.r));
  }
}
// Private contact layer for the ball deflector on the player.
export const BALL_CONTACT = 0x40;
const UP = new Vector3(0, 1, 0);

// Share immutable shape descriptors across activations. The player has a one-way
// contact shell, so loose props never become walkable ground for the controller.
export function shapes(k: Kind) {
  const d = RAPIER.ColliderDesc;
  const s = kinds[k];
  const parts: RAPIER.ColliderDesc[] = [];
  function part(c: RAPIER.ColliderDesc, mass = 1, x = 0, y = 0, z = 0) {
    parts.push(
      c
        .setMass(s.kg * mass)
        .setTranslation(x, y, z)
        .setCollisionGroups((DYNAMIC_GROUPS & ~G_PLAYER) | (s.ball ? G_SENSOR | BALL_CONTACT : 0))
        .setFriction(s.friction)
        .setRestitution(s.bounce)
        .setRestitutionCombineRule(s.ball ? RAPIER.CoefficientCombineRule.Max : RAPIER.CoefficientCombineRule.Average),
    );
  }
  if (s.ball) part(d.ball(s.r));
  else
    switch (k) {
      case 'chair':
        part(d.cuboid(0.227, 0.035, 0.22), 0.45);
        part(d.cuboid(0.218, 0.198, 0.025), 0.25, 0, 0.218, -0.195);
        for (const x of [-0.188, 0.188]) part(d.cuboid(0.025, 0.205, 0.205), 0.15, x, -0.235);
        break;
      case 'cone':
        part(d.cuboid(0.147, 0.022, 0.147), 0.7, 0, -0.218);
        part(d.cone(0.218, 0.12), 0.3, 0, 0.022);
        break;
      case 'stumps':
        for (const x of [-0.114, 0, 0.114]) part(d.cylinder(s.h, 0.019), 1 / 3, x);
        break;
      case 'box':
        part(d.cuboid(0.21, 0.14, 0.16));
        break;
      case 'duster':
      case 'chalk':
      case 'dumbbell':
        part(d.cuboid(s.r * 0.92, s.h, s.h));
        break;
      default:
        part(d.cylinder(s.h, s.r));
    }
  return parts;
}
