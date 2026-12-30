// Who wears what. A crowd should read as a real mixed batch: T-shirts, shorts, track pants and slides
// (research/raw/youtube_interiors.md section 10), the odd black-and-cream batch jacket, a kurta here and
// there, backpacks on the way to class; and the people at posts should be recognisable from across a lawn
// (guard: uniform and cap; mess: hair net and apron; shopkeeper: shirt and moustache; prof: tucked shirt,
// glasses, grey hair).
//
// Only the first block of `Look` is required. Everything optional has a default, and the cut of the clothes
// follows from the colours when it is not given: bare forearms (arm = skin) mean short sleeves, bare shins
// (shin = skin) mean shorts, bare feet (foot = skin) mean slides. So looks written before people v2, and
// looks saved in a browser, still dress correctly.

export interface Look {
  skin: number;
  /** torso */
  shirt: number;
  /** upper arm: the sleeve of a T-shirt, or the top half of a long sleeve */
  sleeve: number;
  /** forearm: skin under a T-shirt, cloth under a jacket or a full-sleeved shirt */
  arm: number;
  /** hips and thighs */
  pants: number;
  /** below the knee: skin with shorts, cloth with track pants */
  shin: number;
  /** the foot itself: skin in slides, the upper of a shoe */
  foot: number;
  sole: number;
  hair: number;
  /**
   * 0 short crop, 1 fuller with a fringe, 2 long and straight, 3 bun, 4 side parting, 5 curly,
   * 6 ponytail, 7 long and curly, 8 thin on top, -1 none (shaved)
   */
  hairStyle: number;
  /** cap or hair-net colour, -1 for none */
  cap: number;
  /** backpack colour, -1 for none */
  pack: number;
  umbrella: number;
  /** overall height factor */
  scale: number;
  /** shoulder / waist width factor */
  build: number;

  // ---- optional (people v2)
  /** cut of the top: tee (default), polo (tee with a collar), shirt (collar and buttons), kurta (long, slit at the sides), jacket */
  top?: 'tee' | 'polo' | 'shirt' | 'kurta' | 'jacket';
  /** default: short when `arm` is the skin colour, long otherwise */
  sleeves?: 'short' | 'long';
  /** tucked into the waistband, with a belt */
  tuck?: boolean;
  /** a folded collar on a kurta (it has a plain band otherwise) */
  collar?: boolean;
  /** default: shorts when `shin` is the skin colour */
  bottom?: 'shorts' | 'pants';
  /** default: slides when `foot` is the skin colour */
  feet?: 'slides' | 'shoes';
  /** collar, neck rib, hem band, placket, zip. Default: a shade of the shirt */
  trim?: number;
  /** sleeve end. Default: the sleeve itself (short sleeves) or a shade of it (long) */
  cuff?: number;
  /** a band across the chest */
  stripe?: number;
  /** a block of print on the chest */
  print?: number;
  belt?: number;
  /** the band of the slides. Default: the sole colour */
  strap?: number;
  /** socks showing above shoes */
  sock?: number;
  /** frame colour */
  glasses?: number;
  beard?: 'none' | 'stubble' | 'full' | 'tache';
  capStyle?: 'peak' | 'net';
  apron?: number;
  /** iris */
  eye?: number;
  /** the band on a ponytail */
  tie?: number;
  /** a woman: decides the name, the build and the verb forms of what she says (core/gender.ts) */
  woman?: boolean;
}

export type Role = 'student' | 'friend' | 'wingie' | 'guard' | 'mess' | 'shopkeeper' | 'librarian' | 'staff' | 'prof';

const SKIN = [0x8d5a3b, 0xa06b45, 0xb57e55, 0xc68e63, 0x7a4a2e, 0xd2a074, 0x96603f, 0xab7450, 0x8a5636, 0xbf8a60];
// T-shirts seen on campus: lots of black, white, grey and navy, then the loud ones
const TEES = [
  0xe8e4da, 0xe8e4da, 0x1f1f23, 0x1f1f23, 0x1f1f23, 0x27375e, 0x27375e, 0x8a8d91, 0x8a8d91, 0x3b4a6b, 0x7a2331, 0xd19a2b, 0x5d6b3a,
  0x2c7a7b, 0xb8322a, 0x7fb2d9, 0x5b3f8c, 0xd9682b, 0x1f5d45, 0xc9c2b2, 0xe0b9a0, 0x4f8a5b, 0xa9a39a, 0xdcc56a, 0x9fb8a0, 0xd98f9f,
];
const PRINTS = [0xf2efe6, 0x16161a, 0xe2b93b, 0xd9542b, 0x8fd0e0, 0xe8e4da];
const SHORTS = [0x1c1c20, 0x1c1c20, 0x27324f, 0x6f7277, 0xb7a57a, 0x4b5433, 0x7b2b33, 0x3d3f44, 0x2a4a6b];
const TRACKS = [0x18181b, 0x33363b, 0x1f2a44, 0x5a5d62, 0x2d2f33];
const JEANS = [0x2f4466, 0x3c5a85, 0x23324a, 0x4a4f57, 0x5b7aa3];
const SLIDES = [0x141416, 0x141416, 0x1d2a4a, 0xe6e2d8, 0x7a1f26, 0x2e2e33];
const SHOES = [0xe9e6df, 0xe9e6df, 0x8d9094, 0x1b1b1e, 0x9a4b2b, 0x2a3b63];
const HAIR = [0x15110f, 0x15110f, 0x2a1a12, 0x0d0c0c, 0x1d1512, 0x3a2418];
const GREY = [0x4a4744, 0x6b6763, 0x8a8782, 0x2d2a28];
const PACKS = [0x1a1a1d, 0x1a1a1d, 0x1f2d4d, 0x8a2b2b, 0x55595f, 0x4d5a36, 0x30527a, 0xc2572a];
const UMBRELLAS = [0x17171a, 0x1e2f55, 0x7a1f2b, 0x1f5b4a, 0x5a5f66, 0xc9a23a];
const KURTAS = [0xd9a441, 0xb23a48, 0x2c6e7a, 0xe6dccb, 0x6b4a8c, 0xd9765a, 0x3f7a4f, 0x24345c, 0xe7b7c2, 0xf0ead8];
const SHIRTS = [0xd8d2c4, 0x9db3c8, 0xc7b58e, 0x8f9a7c, 0xb9a9a0, 0x6f86a8, 0xe6e9ee, 0xa8c0d6, 0xd9c3b0];
const TROUSERS = [0x2c2e33, 0x4a4033, 0x33405a, 0x5b5348, 0x1f2126, 0x6a6258];
const FRAMES = [0x121214, 0x121214, 0x3a2a1c, 0x5a5f66, 0x1d2a4a];
const CREAM = 0xe9dcc0;
const JACKET_BLACK = 0x17171a;

function pick<T>(list: T[], rand: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
}

/**
 * Dress one person. `rand` gives 0..1; the same sequence dresses the same person. `sex` fixes whether it is
 * a man or a woman (people inside a hostel, a named friend); without it the role decides the odds.
 */
export function makeLook(rand: () => number, role: Role | string = 'student', sex?: 'm' | 'f'): Look {
  const skin = pick(SKIN, rand);
  const l: Look = {
    skin,
    shirt: pick(TEES, rand),
    sleeve: 0,
    arm: skin,
    pants: 0,
    shin: skin,
    foot: skin,
    sole: pick(SLIDES, rand),
    hair: pick(HAIR, rand),
    hairStyle: 0,
    cap: -1,
    pack: -1,
    umbrella: pick(UMBRELLAS, rand),
    scale: 0.95 + rand() * 0.1,
    build: 0.93 + rand() * 0.15,
  };
  l.sleeve = l.shirt;
  // the draw is taken even when the sex is given, so the rest of the look does not depend on it
  const draw = rand() < (role === 'student' || role === 'wingie' ? 0.27 : role === 'librarian' ? 0.6 : role === 'prof' ? 0.3 : role === 'shopkeeper' || role === 'staff' ? 0.15 : 0);
  const woman = sex ? sex === 'f' : draw;
  l.woman = woman;
  if (woman) {
    l.scale = 0.89 + rand() * 0.08;
    l.build = 0.86 + rand() * 0.12;
  }
  const older = (grey: number, thin: number): void => {
    if (rand() < grey) l.hair = pick(GREY, rand);
    if (!woman && rand() < thin) l.hairStyle = 8;
  };
  const shoes = (c: number, sole = 0x101012): void => {
    l.foot = c;
    l.sole = sole;
  };
  switch (role) {
    case 'guard':
      // security: pale blue shirt tucked into navy trousers, belt, cap, black shoes
      l.top = 'shirt';
      l.tuck = true;
      l.shirt = l.sleeve = 0x9fb4c9;
      l.trim = 0x8ea3b9;
      l.pants = l.shin = 0x1f2a44;
      l.belt = 0x121214;
      shoes(0x17171a);
      l.cap = 0x1f2a44;
      l.hairStyle = 0;
      l.beard = rand() < 0.65 ? 'tache' : rand() < 0.3 ? 'stubble' : 'none';
      l.scale = 0.98 + rand() * 0.05;
      l.build = 1.03 + rand() * 0.07;
      if (woman) {
        // the lady guard at a girls' hostel: the same uniform, hair in a bun under the cap
        l.hairStyle = 3;
        l.beard = 'none';
        l.scale = 0.9 + rand() * 0.06;
        l.build = 0.92 + rand() * 0.1;
      }
      older(0.25, 0);
      return l;
    case 'mess':
      // mess staff: blue shirt, hair net, apron (research/raw/food_shops.md, messes)
      l.top = 'polo';
      l.shirt = l.sleeve = 0x3f6fae;
      l.trim = 0x355f96;
      l.pants = l.shin = 0x2a2c31;
      l.cap = 0xdfe6ea;
      l.capStyle = 'net';
      l.apron = rand() < 0.5 ? 0xe6e2d6 : 0xd9d4c4;
      if (rand() < 0.5) shoes(0x1c1c1f);
      else l.sole = 0x141416;
      l.beard = rand() < 0.4 ? 'tache' : rand() < 0.3 ? 'stubble' : 'none';
      if (woman) {
        l.beard = 'none';
        l.hairStyle = 3;
      }
      return l;
    case 'shopkeeper':
    case 'staff':
      if (woman) {
        l.top = 'kurta';
        l.shirt = l.sleeve = pick(KURTAS, rand);
        l.trim = pick([0xe2b93b, 0xf0ead8, 0x7a1f2b], rand);
        l.pants = l.shin = pick([0xe6dccb, 0x2c2e33, 0x33405a, 0x7a2331], rand);
        l.hairStyle = rand() < 0.6 ? 3 : 6;
        l.sole = pick([0x3a2a20, 0x141416], rand);
        older(0.25, 0);
        return l;
      }
      l.top = 'shirt';
      l.shirt = l.sleeve = pick(SHIRTS, rand);
      l.tuck = rand() < 0.35;
      l.pants = l.shin = pick(TROUSERS, rand);
      l.belt = 0x2a1c14;
      if (rand() < 0.45) shoes(pick([0x2a1c14, 0x17171a], rand));
      else l.sole = pick([0x3a2a20, 0x141416], rand);
      l.hairStyle = rand() < 0.5 ? 4 : 0;
      l.beard = rand() < 0.5 ? 'tache' : rand() < 0.3 ? 'stubble' : rand() < 0.2 ? 'full' : 'none';
      if (rand() < 0.25) l.glasses = pick(FRAMES, rand);
      l.build = 1.02 + rand() * 0.16;
      older(0.4, 0.3);
      return l;
    case 'librarian':
    case 'prof':
      if (woman) {
        l.top = 'kurta';
        l.shirt = l.sleeve = pick(KURTAS, rand);
        l.trim = pick([0xe2b93b, 0xf0ead8, 0x24345c], rand);
        l.pants = l.shin = pick([0xe6dccb, 0x2c2e33, 0x33405a], rand);
        l.hairStyle = rand() < 0.6 ? 3 : rand() < 0.5 ? 6 : 2;
        l.sole = pick([0x3a2a20, 0x141416], rand);
      } else {
        l.top = 'shirt';
        l.tuck = true;
        l.shirt = l.sleeve = pick(SHIRTS, rand);
        if (rand() < 0.45) l.arm = l.shirt; // full sleeves
        l.pants = l.shin = pick(TROUSERS, rand);
        l.belt = pick([0x2a1c14, 0x121214], rand);
        shoes(pick([0x3a2a20, 0x17171a], rand));
        l.hairStyle = rand() < 0.6 ? 4 : 0;
        l.beard = rand() < 0.3 ? 'tache' : rand() < 0.25 ? 'full' : 'none';
        l.build = 0.98 + rand() * 0.16;
      }
      if (rand() < 0.62) l.glasses = pick(FRAMES, rand);
      older(0.55, 0.35);
      return l;
  }

  // ---- students
  const plain = role === 'friend'; // a friend's look is filled in by whoever spawns them: keep it neutral
  if (woman) l.hairStyle = pick([2, 2, 2, 6, 6, 6, 3, 7, 5], rand);
  else l.hairStyle = pick([0, 0, 0, 1, 1, 1, 1, 4, 4, 5], rand);
  if (!woman && !plain) {
    const r = rand();
    l.beard = r < 0.5 ? 'none' : r < 0.8 ? 'stubble' : r < 0.95 ? 'full' : 'tache';
    if (rand() < 0.05) l.cap = pick([0x1f1f23, 0x27375e, 0xb8322a, 0xe8e4da], rand);
  }
  if (!plain && rand() < 0.3) l.glasses = pick(FRAMES, rand);
  if (woman && rand() < 0.6) l.tie = pick([0x16161a, 0xc23b4a, 0xe2b93b, 0x2c7a7b], rand);

  // bottoms
  const r = rand();
  const shortsP = woman ? 0.25 : 0.55;
  if (r < shortsP) {
    l.pants = pick(SHORTS, rand);
    l.shin = skin;
  } else if (r < shortsP + (woman ? 0.3 : 0.28)) l.pants = l.shin = pick(TRACKS, rand);
  else l.pants = l.shin = pick(JEANS, rand);
  // feet: slides go with shorts more often than with jeans
  if (rand() < (l.shin === skin ? 0.78 : 0.48)) {
    l.sole = pick(SLIDES, rand);
    if (rand() < 0.35) l.strap = pick([0xe6e2d8, 0x1d2a4a, 0xb8322a, 0x141416], rand);
  } else {
    shoes(pick(SHOES, rand), pick([0xe9e6df, 0xe9e6df, 0x1b1b1e], rand));
    if (rand() < 0.5) l.sock = pick([0xe9e6df, 0x1b1b1e, 0x8d9094], rand);
  }
  // tops
  const t = plain ? 0.3 : rand();
  if (t < 0.055) {
    // the batch jacket: black body, cream sleeves
    l.top = 'jacket';
    l.shirt = JACKET_BLACK;
    l.sleeve = l.arm = CREAM;
    l.trim = 0x2a2a2e;
    l.cuff = 0x1c1c20;
  } else if (t < (woman ? 0.3 : 0.085)) {
    l.top = 'kurta';
    l.shirt = l.sleeve = pick(KURTAS, rand);
    l.trim = pick([0xe2b93b, 0xf0ead8, 0x7a1f2b, 0x24345c], rand);
    if (rand() < (woman ? 0.45 : 0.9)) l.arm = l.shirt;
    if (l.shin === skin) l.pants = l.shin = pick(woman ? [0xe6dccb, 0x2c2e33, 0x33405a, 0x7a2331] : JEANS, rand);
  } else if (t < (woman ? 0.36 : 0.16)) {
    l.top = 'polo';
    if (rand() < 0.5) l.trim = pick(PRINTS, rand);
  } else if (t < (woman ? 0.42 : 0.24)) {
    l.top = 'shirt';
    l.shirt = l.sleeve = pick(SHIRTS, rand);
    if (rand() < 0.4) l.arm = l.shirt;
  } else {
    const k = rand();
    if (k < 0.22) l.print = pick(PRINTS.filter((c) => c !== l.shirt), rand);
    else if (k < 0.34) l.stripe = pick(PRINTS.filter((c) => c !== l.shirt), rand);
    else if (k < 0.44) l.trim = l.cuff = pick(PRINTS.filter((c) => c !== l.shirt), rand); // ringer tee
    else if (k < 0.5) l.arm = l.shirt; // full sleeves
    else if (k < 0.56) l.sleeve = pick(TEES, rand); // raglan
  }
  if (rand() < (role === 'wingie' ? 0.05 : 0.4)) l.pack = pick(PACKS, rand);
  return l;
}
