// The roadster's measurements (metres) and the numbers of its ride, in one place.
// Bike frame: origin on the ground under the middle of the cycle, +z forward, +y up, +x to the rider's LEFT
// (the same frame as a person with heading 0 facing +z).

/** outer radius of the tyres (a 28 inch roadster wheel) */
export const WHEEL_R = 0.345;
/** rear and front axle, along z */
export const AXLE_R = -0.52;
export const AXLE_F = 0.6;
export const WHEELBASE = AXLE_F - AXLE_R;
/** bottom bracket (crank axle) */
export const BB_Y = 0.285;
export const BB_Z = -0.085;
export const CRANK = 0.165;
/** sideways distance of the middle of a pedal from the centre plane */
export const PEDAL_X = 0.14;
/** top of the saddle */
export const SADDLE_Y = 0.955;
export const SADDLE_Z = -0.3;
/** the steering axis runs through the head tube: bottom and top (y, z) */
export const HEAD_B_Y = 0.735;
export const HEAD_B_Z = 0.393;
export const HEAD_T_Y = 0.955;
export const HEAD_T_Z = 0.3;
/** left grip (the right one is its mirror image), handlebar straight */
export const GRIP_X = 0.25;
export const GRIP_Y = 1.04;
export const GRIP_Z = 0.125;
/** the stand lifts the back wheel this far when the cycle is parked */
export const STAND_LIFT = 0.03;
/** the stand folded up for riding (radians about the back axle) */
export const STAND_UP = 1.66;
/** triangles are counted by model.ts; kept here so the test can print it */
export const stats = { triangles: 0 };

// ---------------------------------------------------------------------------------------- the ride
/** rider and cycle, kg */
export const MASS = 88;
/** gravity used along slopes (the world's own -19.6 is for jumps; a hill should feel like a real hill) */
export const G = 9.81;
/** height of the centre of mass, and how far it sits in front of the back axle */
export const COM_H = 1.0;
export const COM_REAR = 0.45;
/** air drag: 0.5 * rho * CdA */
export const DRAG = 0.36;
/** where the legs settle: 20 km/h, and 27 km/h standing on the pedals */
export const CRUISE = 20 / 3.6;
export const SPRINT = 28 / 3.6;
/** what the legs can hold all day, what they can hold while sprinting, and the short burst away from rest (watts) */
export const POWER_CRUISE = 115;
export const POWER_SPRINT = 250;
export const POWER_BURST = 420;
/** hardest push on the pedals at low speed, newtons at the tyre */
export const PUSH_MAX = 195;
/** the legs cannot add anything above this speed (spun out) */
export const SPIN_OUT = 9.6;
/** metres travelled per turn of the cranks (44 x 18 on a 28 inch wheel) */
export const DEVELOPMENT = 5.3;
/** into something solid faster than this and the rider goes over the bars (m/s, measured into the obstacle) */
export const CRASH_SPEED = 4.1;
/** kerbs the cycle rolls up while ridden; the walker's 0.42 is restored on getting off */
export const STEP_UP = 0.12;
/** ground steeper than this (rise over run) is stairs, or as good as: not ridden up, bumped down */
export const STAIR_GRADE = 0.3;
/** how much the front wheel may gain on such ground before it stops (a kerb ramp is less) */
export const STAIR_RISE = 0.14;
/** hop on the jump key (m/s up; the world's gravity is 19.6) */
export const HOP = 3.5;

export type Surface = 'asphalt' | 'paver' | 'grass' | 'dirt' | 'soil';

export interface Ground {
  /** rolling resistance coefficient */
  roll: number;
  /** grip dry, grip soaked */
  dry: number;
  wet: number;
  /** how much the surface shakes the cycle, 0..1 */
  rough: number;
}

export const GROUND: Record<Surface, Ground> = {
  asphalt: { roll: 0.008, dry: 0.82, wet: 0.44, rough: 0.02 },
  paver: { roll: 0.013, dry: 0.74, wet: 0.36, rough: 0.16 },
  dirt: { roll: 0.024, dry: 0.58, wet: 0.36, rough: 0.5 },
  soil: { roll: 0.034, dry: 0.55, wet: 0.3, rough: 0.7 },
  grass: { roll: 0.044, dry: 0.5, wet: 0.28, rough: 0.6 },
};
