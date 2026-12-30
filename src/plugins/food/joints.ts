// The seven counters: what they sell, when they open and what gets said across them.
// Items come from the research (food_shops.md and the menu boards in the 2020 and 2026 footage).
// Prices are believable guesses except the Red Chilly Cool Cafe sheet, which was readable.
import type { DishKind } from './dishes';

export interface Item {
  id: string;
  name: string;
  price: number;
  dish: DishKind;
  /** the thing this joint is remembered for */
  sig?: boolean;
  /** sound while it is being made */
  sound?: 'sizzle' | 'blender' | 'pour' | 'plates' | 'paper';
}

export interface Joint {
  id: string;
  hero: string;
  /** full name on the order sheet */
  name: string;
  /** what everyone calls it, used in "X ka cheese palti pav" */
  nick: string;
  /** opening and closing hour; closing past midnight is written as 24 + h */
  open: number;
  close: number;
  /** colours of the order sheet's header board */
  bg: string;
  fg: string;
  cook: string;
  /** suffix of the SHUT_ node in the model */
  shutter: string;
  greet: string[];
  making: string[];
  ready: string[];
  closed: string[];
  items: Item[];
}

const it = (name: string, price: number, dish: DishKind, o: Partial<Item> = {}): Item => ({
  id: name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
  name,
  price,
  dish,
  ...o,
});
const sig = { sig: true };

export const JOINTS: Joint[] = [
  {
    id: 'gaza',
    hero: 'food_gaza',
    name: 'Shree Gajalaxmi Snacks',
    nick: 'Gaja',
    open: 12,
    close: 26.5,
    bg: '#b3151d',
    fg: '#fff6e0',
    cook: 'Gaja wale bhaiya',
    shutter: 'gaza',
    greet: ['Bolo bhai, cheese palti ya bhurjee?', 'Haan bhai, kya banau?', 'Mess chhod ke aaye ho na? Bolo.'],
    making: ['Do minute, tawa garam hai!', 'Butter zyada ya normal? Zyada hi daal deta hoon.', 'Bas ban gaya, line mein raho.'],
    ready: ['Lo bhai, garam hai, sambhal ke!', 'Pav ready! Chutney side mein hai.'],
    closed: ['Dhakkan band. Gaja dopahar 12 baje khulega, raat 2:30 tak.'],
    items: [
      it('Vada pav', 20, 'pav', { sound: 'sizzle' }),
      it('Alu pav', 20, 'pav', { sound: 'sizzle' }),
      it('Mirchi pav', 20, 'pav', { sound: 'sizzle' }),
      it('Butter cheese alu pav', 45, 'pav', { sound: 'sizzle' }),
      it('Omelette pav', 40, 'omelette', { sound: 'sizzle' }),
      it('Palti pav', 45, 'omelette', { sound: 'sizzle' }),
      it('Cheese palti pav', 60, 'omelette', { ...sig, sound: 'sizzle' }),
      it('Bhurjee pav', 50, 'bhurji', { ...sig, sound: 'sizzle' }),
      it('French toast', 40, 'toast', { sound: 'sizzle' }),
      it('Cheese french toast', 55, 'toast', { sound: 'sizzle' }),
      it('Mirchi pakoda', 30, 'samosa', { sound: 'sizzle' }),
      it('Chai', 12, 'chai', { sound: 'pour' }),
    ],
  },
  {
    id: 'ice_n_spice',
    hero: 'food_ins',
    name: "Ice 'n' Spice",
    nick: 'InS',
    open: 9.5,
    close: 23,
    bg: '#c4202b',
    fg: '#ffffff',
    cook: 'InS counter',
    shutter: 'ins',
    greet: ['Aao aao, shawarma ya Maggi?', 'Kya loge? Oreo shake abhi abhi bana hai.', 'Table number bolo... achha, khade ho. Order bolo.'],
    making: ['Paanch minute... matlab do minute.', 'Shawarma counter pe line hai, bas aa raha hai.', 'Cheese extra daal diya hai.'],
    ready: ['Aapka order! Tissue wahan rakha hai.', 'Ready hai, le jao!'],
    closed: ['InS band hai. Subah 9:30 se raat 11 tak aana.'],
    items: [
      it('Chicken shawarma', 90, 'roll', { ...sig, sound: 'sizzle' }),
      it('Paneer shawarma', 90, 'roll', { sound: 'sizzle' }),
      it('Cheese Maggi', 60, 'maggi', { ...sig, sound: 'sizzle' }),
      it('Oreo shake', 80, 'shake', { ...sig, sound: 'blender' }),
      it('Cold coffee', 60, 'coldcoffee', { sound: 'blender' }),
      it('Veg momos', 70, 'momos', { sound: 'plates' }),
      it('Masala cheese fries', 80, 'fries', { sound: 'sizzle' }),
      it('Veg cheese burger', 70, 'burger', { sound: 'sizzle' }),
      it('Grilled sandwich', 60, 'sandwich', { sound: 'sizzle' }),
      it('Chicken puff', 35, 'puff', { sound: 'paper' }),
      it('Chocolate eclair', 40, 'puff', { sound: 'paper' }),
      it('Fresh lime juice', 40, 'icedtea', { sound: 'pour' }),
    ],
  },
  {
    id: 'food_king',
    hero: 'food_fk',
    name: 'Food King',
    nick: 'FK',
    open: 9,
    close: 23,
    bg: '#c01f26',
    fg: '#ffe9a8',
    cook: 'FK wale bhaiya',
    shutter: 'fk',
    greet: ['Bolo, dosa lagau ya fried Maggi?', 'Library se seedha aaye? Bolo kya chahiye.', 'Order bolo, table pe bhej deta hoon.'],
    making: ['Dosa tawe pe hai, plate se lamba banega.', 'Teekha zyada ya kam? Zyada hi theek hai.', 'Tray leke ruko, aa raha hai.'],
    ready: ['Lo, garam garam!', 'Tray utha lo, order ready!'],
    closed: ['FK band ho gaya. Subah 9 se raat 11 tak khulta hai.'],
    items: [
      it('Cheese Mysore masala dosa', 90, 'dosa', { ...sig, sound: 'sizzle' }),
      it('Masala dosa', 60, 'dosa', { sound: 'sizzle' }),
      it('Fried Maggi', 60, 'maggi', { ...sig, sound: 'sizzle' }),
      it('Cheese Maggi', 60, 'maggi', { sound: 'sizzle' }),
      it('Aloo paratha', 45, 'paratha', { sound: 'sizzle' }),
      it('Egg roll', 50, 'roll', { sound: 'sizzle' }),
      it('Chicken roll', 70, 'roll', { sound: 'sizzle' }),
      it('Paneer roll', 65, 'roll', { sound: 'sizzle' }),
      it('Cold chocolate', 60, 'shake', { sound: 'blender' }),
      it('Frappe', 60, 'coldcoffee', { sound: 'blender' }),
      it('Iced tea', 35, 'icedtea', { sound: 'pour' }),
    ],
  },
  {
    id: 'nescafe',
    hero: 'food_fk',
    name: 'Coffee Kiosk',
    nick: 'Coffee kiosk',
    open: 10.5,
    close: 18,
    bg: '#b8141c',
    fg: '#ffffff',
    cook: 'Coffee wale bhaiya',
    shutter: 'coffee',
    greet: ['Garam ya thandi?', 'Attendance ho gayi? Toh coffee lo.'],
    making: ['Machine garam ho rahi hai.', 'Jhaag wali banata hoon.'],
    ready: ['Coffee ready. Lecture mein mat girana.'],
    closed: ['Kiosk band. Coffee sirf 10:30 se 6 baje tak.'],
    items: [
      it('Hot coffee', 20, 'chai', { sound: 'pour' }),
      it('Cold coffee', 45, 'coldcoffee', { ...sig, sound: 'blender' }),
      it('Frappe', 50, 'coldcoffee', { sound: 'blender' }),
      it('Lemon iced tea', 30, 'icedtea', { ...sig, sound: 'pour' }),
      it('Maggi', 35, 'maggi', { sound: 'sizzle' }),
      it('Veg puff', 25, 'puff', { sound: 'paper' }),
    ],
  },
  {
    id: 'subspot',
    hero: 'food_subspot',
    name: 'Sub Spot',
    nick: 'SubSpot',
    open: 10,
    close: 23,
    bg: '#2d6b35',
    fg: '#ffe27a',
    cook: 'SubSpot wale bhaiya',
    shutter: 'subspot',
    greet: ['Kaunsa sub? Sauce sab daalu?', 'Lib ja rahe ho ya lib se aa rahe ho? Sub lo.'],
    making: ['Bread toast ho rahi hai.', 'Mayo, mint, sweet onion... sab daal diya.'],
    ready: ['Lo, paper kholna aaram se.', 'Sub ready! Lib mein mat khana.'],
    closed: ['SubSpot band hai. Subah 10 se raat 11 tak.'],
    items: [
      it('Veg sub', 60, 'sub', { ...sig, sound: 'paper' }),
      it('Paneer tikka sub', 85, 'sub', { ...sig, sound: 'sizzle' }),
      it('Chicken tikka sub', 95, 'sub', { ...sig, sound: 'sizzle' }),
      it('Egg and cheese sub', 75, 'sub', { sound: 'sizzle' }),
      it('Paneer roll', 65, 'roll', { sound: 'sizzle' }),
      it('Chicken burger', 80, 'burger', { sound: 'sizzle' }),
      it('Peri peri fries', 60, 'fries', { sound: 'sizzle' }),
      it('Cold coffee', 50, 'coldcoffee', { sound: 'blender' }),
    ],
  },
  {
    id: 'amul',
    hero: 'food_subspot',
    name: 'Red Chilly Cool Cafe',
    nick: 'Ice-cream parlour',
    open: 10,
    close: 23,
    bg: '#1f55a8',
    fg: '#ffffff',
    cook: 'Parlour wale bhaiya',
    shutter: 'amul',
    greet: ['Cone ya cup? Kaunsa flavour?', 'Chocolate khatam hone wali hai, jaldi bolo.'],
    making: ['Ek scoop, thoda bada wala.', 'Freezer se seedha aa raha hai.'],
    ready: ['Jaldi khao, pighal raha hai!'],
    closed: ['Parlour band. Subah 10 ke baad cone milega.'],
    items: [
      it('Butterscotch cone', 50, 'cone', { ...sig, sound: 'plates' }),
      it('Chocolate cone', 50, 'conechoco', { ...sig, sound: 'plates' }),
      it('Mango cone', 50, 'conemango', { sound: 'plates' }),
      it('Cold coffee', 45, 'coldcoffee', { sound: 'blender' }),
      it('Veg patty burger', 45, 'burger', { sound: 'sizzle' }),
      it('Chole with bread', 40, 'bhurji', { sound: 'plates' }),
      it('Batata vada', 15, 'samosa', { sound: 'sizzle' }),
      it('Samosa', 15, 'samosa', { sound: 'sizzle' }),
      it('Veg Maggi', 40, 'maggi', { sound: 'sizzle' }),
    ],
  },
  {
    id: 'dominos',
    hero: 'dominos',
    name: "Domino's Pizza",
    nick: "Domino's",
    open: 11,
    close: 27,
    bg: '#0b5a94',
    fg: '#ffffff',
    cook: 'Counter',
    shutter: 'dominos',
    greet: ['Regular, medium ya large?', 'Oregano extra chahiye? Sabko chahiye.'],
    making: ['Oven mein gaya. Tees minute nahi, tees... second.', 'Cheese burst phoot raha hai, ruko.'],
    ready: ['Pizza ready! Oregano ke packet utha lo.', 'Garam box hai, dhyan se.'],
    closed: ["Domino's band hai. Subah 11 se raat 3 tak."],
    items: [
      it('Margherita', 119, 'pizza', { ...sig, sound: 'paper' }),
      it('Farmhouse', 259, 'pizza', { sound: 'paper' }),
      it('Peppy paneer', 259, 'pizza', { ...sig, sound: 'paper' }),
      it('Chicken dominator', 319, 'pizza', { sound: 'paper' }),
      it('Garlic breadsticks', 119, 'toast', { sound: 'paper' }),
      it('Choco lava cake', 109, 'lava', { sound: 'plates' }),
      it('Cold drink', 60, 'cola', { sound: 'pour' }),
    ],
  },
];

export const TOTAL_ITEMS = JOINTS.reduce((n, j) => n + j.items.length, 0);

export function isOpen(j: Joint, hours: number): boolean {
  return (hours >= j.open && hours < j.close) || hours + 24 < j.close;
}

/** 26.5 -> "2:30 AM" */
export function clock(h: number): string {
  const q = ((h % 24) + 24) % 24;
  const m = Math.round((q % 1) * 60);
  const hh = Math.floor(q);
  return `${hh % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${hh < 12 ? 'AM' : 'PM'}`;
}

/** What friends say when food turns up (used only if the friends plugin is there). */
export const FRIEND_LINES = [
  'Ek bite de na!',
  'Fries thande ho rahe hain, jaldi aa.',
  'Ek plate momos share karenge bola tha na?',
  'Maggi bole the na? Dosa dekh ke plan badal gaya.',
  'Mess mein kya bana hai? Chhodo, yahin baithte hain.',
  'Juniors ko campus mein hi pizza mil gaya, humne toh Gaja se kaam chalaya.',
];
