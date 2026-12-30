// What is cooking: meal hours, the weekly menu and how each dish looks.
//
// Real items (photographed menu boards, see research/raw/youtube_interiors.md section 3):
//   A-Mess Monday  = the board of March 2020;  D-Mess Monday = 06.04.2026;  D-Mess Thursday = 05.02.2026.
//   Chicken on Wednesday nights comes from a 2012 fresher's blog (research/raw/hostels.md).
// The other days are an invented North/South Indian rotation in the same style.

export type Slot = 'sabzi1' | 'sabzi2' | 'dal' | 'rice' | 'extra' | 'roti' | 'curd' | 'salad' | 'crisp' | 'sweet' | 'pickle' | 'drink';
export type Form = 'gravy' | 'dry' | 'rice' | 'flat' | 'ball' | 'liquid' | 'salad' | 'crisp' | 'bread' | 'noodle' | 'urn';
export interface Dish {
  name: string;
  form: Form;
  color: string;
  /** colour of the pieces in it */
  bits?: string;
}
export type MealId = 'breakfast' | 'lunch' | 'snacks' | 'dinner' | 'night';
export type Dishes = Partial<Record<Slot, Dish>>;
export interface MealTime {
  id: MealId;
  title: string;
  from: number;
  to: number;
  text: string;
}

/** Times as written on the 2026 boards; the night canteen hours come from Reddit replies (11 pm to about 2 am). */
export const MEALS: MealTime[] = [
  { id: 'breakfast', title: 'Breakfast', from: 7.5, to: 9.5, text: '7:30 AM - 9:30 AM' },
  { id: 'lunch', title: 'Lunch', from: 12, to: 14.25, text: '12:00 PM - 2:15 PM' },
  { id: 'snacks', title: 'Evening snacks', from: 17, to: 18, text: '5:00 PM - 6:00 PM' },
  { id: 'dinner', title: 'Dinner', from: 19.5, to: 21.5, text: '7:30 PM - 9:30 PM' },
  { id: 'night', title: 'Night canteen', from: 23, to: 26, text: '11:00 PM - 2:00 AM' },
];

export function mealAt(h: number): MealTime | null {
  for (const m of MEALS) if ((h >= m.from && h < m.to) || (h + 24 >= m.from && h + 24 < m.to)) return m;
  return null;
}

/** The next meal to open, and how many hours away it is. */
export function nextMeal(h: number): { meal: MealTime; inHours: number } {
  let best = MEALS[0];
  let d = 99;
  for (const m of MEALS) {
    const w = (((m.from - h) % 24) + 24) % 24;
    if (w < d) {
      d = w;
      best = m;
    }
  }
  return { meal: best, inHours: d };
}

/** 0..1: how full the hall is. People drift in, the peak is a little before the middle, the end is quiet. */
export function crowdAt(h: number): number {
  const m = mealAt(h);
  if (!m) return 0.04;
  const t = ((h < m.from ? h + 24 : h) - m.from) / (m.to - m.from);
  const bell = Math.exp(-Math.pow((t - 0.42) / 0.3, 2));
  const top = { breakfast: 0.6, lunch: 1, snacks: 0.45, dinner: 0.95, night: 0.35 }[m.id];
  return Math.max(0.12, bell * top);
}

const d = (name: string, form: Form, color: string, bits?: string): Dish => ({ name, form, color, bits });

const CHAPATI = d('Chapati', 'flat', '#E3C48E', '#B98849');
const RICE = d('Plain Rice', 'rice', '#F4EFE0');
const CURD = d('Plain Curd', 'liquid', '#F7F4EA');
const TOSS = d('Toss Salad', 'salad', '#7FA54A', '#D8573C');
const GREEN = d('Green Salad', 'salad', '#8DB357', '#E07A3F');
const TEA = d('Tea & Coffee', 'urn', '#A8703F');
const MILKBAR = d('Tea, Coffee, Bournvita, Milk', 'urn', '#A8703F');
const BREAD = d('Bread Butter Jam', 'bread', '#EBD3A2', '#B3202A');
const FLAKES = d('Cornflakes', 'crisp', '#E2A63C');
const EGG = d('Omlette or Boiled Egg', 'ball', '#F6EFDC', '#E8B53A');
const PICKLE = d('Pickle', 'gravy', '#A8431C', '#6B2A12');
const PAPAD = d('Papad', 'crisp', '#E9C77E');
const TADKA = d('Dal Tadka', 'liquid', '#D99A2B', '#A8431C');

interface Day {
  breakfast: Dishes;
  lunch: Dishes;
  snacks: Dishes;
  dinner: Dishes;
}

const toast = (main: Dish, side: Dish, sideSlot: Slot = 'curd'): Dishes => ({ roti: main, [sideSlot]: side, pickle: PICKLE, extra: EGG, crisp: BREAD, rice: FLAKES, drink: MILKBAR });
const paratha = (name: string) => d(name, 'flat', '#D9A860', '#9A5E2A');
const chutney = d('Sambar + Chutney', 'liquid', '#C9772B', '#7FA54A');

// Sunday = 0
const WEEK: Day[] = [
  {
    breakfast: toast(d('Masala Dosa', 'flat', '#D89A4C', '#A8612A'), chutney, 'dal'),
    lunch: { sabzi1: d('Chole', 'gravy', '#8A4A22', '#C89250'), sabzi2: d('Jeera Aloo', 'dry', '#D9A63C', '#5B7A2E'), dal: d('Dal Makhani', 'liquid', '#6B3A22'), rice: d('Veg Pulao', 'rice', '#EBD9A4', '#6E9A3C'), roti: d('Bhatura', 'flat', '#E0B066', '#B97F35'), curd: d('Boondi Raita', 'liquid', '#F1EAD6', '#D9A63C'), salad: GREEN, sweet: d('Ice Cream', 'ball', '#F5E3C3', '#E9A9B4') },
    snacks: { sabzi1: d('Pav Bhaji', 'gravy', '#C2491D'), crisp: d('Butter Pav', 'bread', '#E0A85A'), drink: TEA },
    dinner: { sabzi1: d('Veg Manchurian', 'gravy', '#7A3A1E', '#4F2412'), rice: d('Veg Fried Rice', 'rice', '#EAD8A8', '#D8573C'), extra: d('Hakka Noodles', 'noodle', '#D9AE62', '#6E9A3C'), dal: d('Hot & Sour Soup', 'liquid', '#8A4A22'), roti: CHAPATI, salad: TOSS, sweet: d('Brownie', 'bread', '#4B2616', '#2E140A') },
  },
  {
    breakfast: toast(d('Idli', 'ball', '#F6F3EA'), chutney, 'dal'),
    lunch: { sabzi1: d('Rajma Masala', 'gravy', '#8E3B20', '#5E1F14'), sabzi2: d('Bhindi Fry', 'dry', '#5F7F33', '#3F5A22'), dal: TADKA, rice: RICE, roti: CHAPATI, curd: CURD, salad: GREEN, crisp: PAPAD, sweet: d('Moong Halwa', 'dry', '#C98A2B') },
    snacks: { crisp: d('Samosa', 'ball', '#C98A3C', '#A8612A'), pickle: d('Green Chutney', 'gravy', '#4F7A2E'), drink: TEA },
    dinner: { sabzi1: d('Kadai Paneer', 'gravy', '#B4481F', '#F3EBD8'), sabzi2: d('Lauki Chana', 'dry', '#A8B25A', '#D9B45A'), dal: d('Dal Fry', 'liquid', '#D8A23A'), rice: d('Jeera Rice', 'rice', '#F2E9D2', '#6B4A22'), roti: CHAPATI, curd: CURD, salad: TOSS, sweet: d('Fruit Custard', 'liquid', '#F0CF6A', '#C22A2A') },
  },
  {
    breakfast: toast(d('Poha', 'rice', '#E8C24A', '#4F7A2E'), d('Sev + Curd', 'liquid', '#F1EAD6', '#D9A63C')),
    lunch: { sabzi1: d('Kadhi Pakora', 'liquid', '#E5B83C', '#B97F35'), sabzi2: d('Cabbage Matar', 'dry', '#C9C878', '#5F8F33'), dal: d('Chana Dal', 'liquid', '#DDA93A'), rice: RICE, roti: CHAPATI, curd: CURD, salad: GREEN, crisp: d('Fryums', 'crisp', '#E8973C', '#D8573C'), sweet: d('Rice Kheer', 'liquid', '#F4ECD8') },
    snacks: { crisp: d('Vada Pav', 'ball', '#E0A85A', '#C98A3C'), pickle: d('Lasun Chutney', 'gravy', '#A8431C'), drink: TEA },
    dinner: { sabzi1: d('Egg Curry / Matar Paneer', 'gravy', '#B8501F', '#F6EFDC'), sabzi2: d('Mix Veg', 'dry', '#C28B3A', '#5F8F33'), dal: d('Sambar', 'liquid', '#B9652A', '#7FA54A'), rice: d('Lemon Rice', 'rice', '#F0DB6A', '#4F7A2E'), roti: CHAPATI, curd: d('Rasam', 'liquid', '#A8431C'), salad: TOSS, crisp: PAPAD },
  },
  {
    breakfast: toast(paratha('Gobhi Paratha'), CURD),
    lunch: { sabzi1: d('Paneer Bhurji', 'dry', '#E3A84A', '#5F8F33'), sabzi2: d('Aloo Beans', 'dry', '#9FA848', '#5F8F33'), dal: d('Mix Dal', 'liquid', '#CF9632'), rice: RICE, roti: CHAPATI, curd: d('Buttermilk', 'liquid', '#F7F4EA', '#4F7A2E'), salad: GREEN, crisp: PAPAD, sweet: d('Gulab Jamun', 'ball', '#7A3418', '#5A2210') },
    snacks: { crisp: d('Onion Pakoda', 'ball', '#C2812E', '#8E5418'), pickle: d('Imli Chutney', 'gravy', '#6B2A12'), drink: TEA },
    dinner: { sabzi1: d('Paneer Butter Masala', 'gravy', '#D2602A', '#F6EFDC'), extra: d('Chicken Curry', 'gravy', '#A3401A', '#D9A060'), dal: TADKA, rice: d('Jeera Rice', 'rice', '#F2E9D2', '#6B4A22'), roti: CHAPATI, curd: d('Onion Raita', 'liquid', '#F4EEE2', '#B9586E'), salad: TOSS, sweet: d('Jalebi', 'ball', '#E9862A', '#D0661A') },
  },
  {
    breakfast: toast(d('Medu Vada', 'ball', '#C98A3C', '#A8612A'), chutney, 'dal'),
    lunch: { sabzi1: d('Chhole Amritsari', 'gravy', '#8A4A22', '#C89250'), sabzi2: d('Aloo Methi', 'dry', '#8E9440', '#D9B45A'), dal: TADKA, rice: RICE, roti: d('Puri + Chapati', 'flat', '#DDAE5E', '#B98849'), curd: d('Fresh Lime Water', 'liquid', '#EDEBC8'), salad: TOSS, crisp: d('Roasted Papad', 'crisp', '#E3BE78'), sweet: d('Sevai Kheer', 'liquid', '#F3E6C6', '#D9A860') },
    snacks: { crisp: d('Sabudana Vada', 'ball', '#D9B06A', '#B98849'), pickle: d('Green Chutney', 'gravy', '#4F7A2E'), drink: TEA },
    dinner: { sabzi1: d('Aloo Mutter Gravy', 'gravy', '#C0581F', '#E3C06A'), dal: TADKA, rice: RICE, roti: d('Gobhi Parata + Chapati', 'flat', '#D9A860', '#9A5E2A'), curd: CURD, salad: TOSS, extra: d('Tomato Soup + Croutons', 'liquid', '#C93A1E', '#E0B066') },
  },
  {
    breakfast: toast(d('Upma', 'rice', '#EAD9A8', '#4F7A2E'), chutney, 'dal'),
    lunch: { sabzi1: d('Veg Kolhapuri', 'gravy', '#A8381A', '#D9A63C'), sabzi2: d('Beetroot Poriyal', 'dry', '#8E2145', '#E9D9C0'), dal: d('Sambar', 'liquid', '#B9652A', '#7FA54A'), rice: RICE, roti: CHAPATI, curd: CURD, salad: GREEN, crisp: PAPAD, sweet: d('Payasam', 'liquid', '#EAD3A0', '#B97F35') },
    snacks: { crisp: d('Bhel Puri', 'crisp', '#D9A63C', '#5F8F33'), drink: TEA },
    dinner: { sabzi1: d('Malai Kofta', 'gravy', '#D98A3C', '#8E5418'), extra: d('Egg Biryani', 'rice', '#E0A84A', '#F6EFDC'), dal: d('Dal Kolhapuri', 'liquid', '#B9652A'), rice: d('Veg Biryani', 'rice', '#E6B85A', '#5F8F33'), roti: CHAPATI, curd: d('Raita', 'liquid', '#F4EEE2', '#5F8F33'), salad: TOSS, sweet: d('Ice Cream', 'ball', '#F7EBD8', '#C98A5A') },
  },
  {
    breakfast: toast(paratha('Methi Paratha'), CURD),
    lunch: { sabzi1: d('Dum Aloo', 'gravy', '#B4481F', '#E3C06A'), sabzi2: d('Gajar Matar', 'dry', '#E07A3F', '#5F8F33'), dal: d('Dal Palak', 'liquid', '#A8A23A', '#4F7A2E'), rice: RICE, roti: CHAPATI, curd: CURD, salad: GREEN, crisp: d('Fryums', 'crisp', '#E8973C', '#D8573C'), sweet: d('Suji Halwa', 'dry', '#D9A24A') },
    snacks: { crisp: d('Veg Sandwich', 'bread', '#EBD3A2', '#4F7A2E'), pickle: d('Ketchup', 'gravy', '#B3202A'), drink: TEA },
    dinner: { sabzi1: d('Pasta', 'noodle', '#E6BE7A', '#C2491D'), sabzi2: d('Veg Kurma', 'gravy', '#D9B066', '#5F8F33'), dal: d('Tomato Soup', 'liquid', '#C93A1E'), rice: d('Masala Khichdi', 'rice', '#DDB04A', '#A8431C'), roti: CHAPATI, curd: CURD, salad: TOSS, sweet: d('Gulab Jamun', 'ball', '#7A3418', '#5A2210') },
  },
];

const A_MONDAY: Day = {
  breakfast: toast(paratha('Aloo Pyaaz Paratha'), CURD),
  lunch: { sabzi1: d('Mushroom Masala', 'gravy', '#8E5430', '#E3D3B8'), sabzi2: d('Corn Palak', 'gravy', '#4F6B2A', '#E9C83C'), dal: d('Mix Dal', 'liquid', '#CF9632'), rice: d('Dum Veg Biryani', 'rice', '#E6B85A', '#5F8F33'), roti: CHAPATI, extra: d('Rasam', 'liquid', '#A8431C'), curd: d('Jeera Raita', 'liquid', '#F4EEE2', '#6B4A22'), salad: d('Salad', 'salad', '#8DB357', '#D8573C'), crisp: PAPAD },
  snacks: { crisp: d('Masala Dosa', 'flat', '#D89A4C', '#A8612A'), drink: TEA },
  dinner: { sabzi1: d('Misal Pav', 'gravy', '#B4431A', '#D9A63C'), sabzi2: d('Veg Kurma', 'gravy', '#D9B066', '#5F8F33'), extra: d('Pizza', 'bread', '#E3B04A', '#C2301E'), rice: d('Masala Khichdi', 'rice', '#DDB04A', '#A8431C'), roti: CHAPATI, crisp: d('Pani Puri', 'ball', '#D9A24A', '#B97F35'), curd: d('Curd', 'liquid', '#F7F4EA'), sweet: d('Ice Cream', 'ball', '#F5E3C3', '#E9A9B4') },
};

const D_MONDAY: Day = {
  breakfast: toast(paratha('Aloo Pyaaz Paratha'), CURD),
  lunch: { sabzi1: d('Malai Kofta Gravy', 'gravy', '#D98A3C', '#8E5418'), sabzi2: d('Black Channa Masala', 'gravy', '#5A2E1A', '#2E1A12'), dal: d('Dal Kolhapuri', 'liquid', '#B9652A'), rice: RICE, roti: CHAPATI, crisp: d('Fryums', 'crisp', '#E8973C', '#D8573C'), salad: GREEN, curd: CURD, sweet: d('Gulab Jamun', 'ball', '#7A3418', '#5A2210') },
  snacks: { crisp: d('Bread Pakoda', 'ball', '#C98A3C', '#A8612A'), drink: TEA },
  dinner: { sabzi1: d('Paneer Tikka Masala', 'gravy', '#C8521F', '#F3EBD8'), sabzi2: d('Aloo Capsicum', 'dry', '#C9A63C', '#4F7A2E'), dal: d('Dal Fry', 'liquid', '#D8A23A'), rice: d('Biryani Rice', 'rice', '#E6B85A', '#8E5418'), roti: CHAPATI, salad: TOSS, curd: d('Boondi Raita', 'liquid', '#F1EAD6', '#D9A63C'), extra: d('Egg Kolhapuri', 'gravy', '#A8381A', '#F6EFDC') },
};

/** Maggi and dosa are the documented staples of the night canteens; pay and eat. */
const NIGHT: Record<string, Dishes> = {
  a_mess: { extra: d('Maggi', 'noodle', '#E3B04A', '#5F8F33'), roti: d('Schezwan Masala Dosa', 'flat', '#C9742C', '#A8381A'), drink: d('Chai', 'urn', '#A8703F') },
  c_mess: { extra: d('Pasta', 'noodle', '#E6BE7A', '#C2491D'), rice: d('Maggi', 'noodle', '#E3B04A', '#5F8F33'), roti: d('Dosa', 'flat', '#D89A4C', '#A8612A'), drink: d('Chai', 'urn', '#A8703F') },
  d_mess: { extra: d('Chicken Schezwan Noodles', 'noodle', '#C2551F', '#5F8F33'), rice: d('Maggi', 'noodle', '#E3B04A', '#5F8F33'), roti: d('Dosa', 'flat', '#D89A4C', '#A8612A'), drink: d('Chai', 'urn', '#A8703F') },
};

export function dayMenu(place: string, weekday: number): Day & { night: Dishes } {
  const night = NIGHT[place] ?? NIGHT.a_mess;
  if (place === 'a_mess' && weekday === 1) return { ...A_MONDAY, night };
  if (place === 'd_mess' && weekday === 1) return { ...D_MONDAY, night };
  // each caterer runs its own rotation; Thursday at D and Wednesday's chicken stay where the sources put them
  const shift = place === 'c_mess' && weekday !== 3 ? 2 : 0;
  let k = (weekday + shift) % 7;
  if (place === 'c_mess' && k === 3) k = 1;
  return { ...WEEK[k], night };
}

/** The order in which the counters stand, which is also the order of the lines on the board. */
export const SLOT_ORDER: Slot[] = ['sabzi1', 'sabzi2', 'dal', 'rice', 'extra', 'roti', 'curd', 'salad', 'crisp', 'sweet', 'pickle', 'drink'];

export function dishList(m: Dishes): string[] {
  const out: string[] = [];
  for (const s of SLOT_ORDER) if (m[s]) out.push(m[s]!.name);
  return out;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function clock(h: number): string {
  const x = ((h % 24) + 24) % 24;
  const hh = Math.floor(x);
  const mm = Math.floor((x - hh) * 60);
  return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
}
