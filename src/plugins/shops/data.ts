// What the shops sell, when they are open and what the people in them say.
// Hours: the mart's come from its own timing sheet, Red Chillies' from its public listing; the rest are guesses.

export interface ShopInfo {
  id: string;
  name: string;
  who: string;
  open: number;
  close: number;
  /** interior zones of the hero model that belong to this shop */
  zones: string[];
  /** MK_shutter_* markers that close it */
  shutters: string[];
  /** open Monday to Friday only */
  weekdays?: boolean;
  closed: string[];
}

export const SHOPS: ShopInfo[] = [
  { id: 'mart', name: 'Shetty Mart', who: 'Mart wale bhaiya', open: 8, close: 21.5, zones: ['mart'], shutters: ['mart'], closed: ['Subah aana, sab milega.', 'Shutter gir gaya bhai. Maggi ab padosi se maang lo.'] },
  { id: 'salon', name: 'Salon', who: 'Barber bhaiya', open: 9, close: 20.5, zones: ['salon'], shutters: ['salon'], closed: ['Kainchi so gayi hai. Kal aana.', 'Baal kal bhi yahin rahenge, tension mat lo.'] },
  { id: 'rc', name: 'Red Chillies', who: 'Waiter', open: 9.5, close: 22, zones: ['rc', 'rc_counter'], shutters: ['rc', 'rc_lawn2', 'rc_lawn4'], closed: ['Kitchen band ho gaya. Ab Gaza ya Maggi.', 'Tandoor thanda hai boss.'] },
  { id: 'laundry', name: 'Laundry', who: 'Laundry wale bhaiya', open: 9, close: 19, zones: ['laundry'], shutters: ['laundry'], closed: ['Kapde kal. Aaj wahi T-shirt ulti pehen lo.'] },
  { id: 'pragati', name: 'Pragati', who: 'Pragati wale bhaiya', open: 9, close: 20, zones: ['pragati'], shutters: ['pragati'], closed: ['Xerox machine bhi sone gayi. Deadline subah 8 baje hai na?'] },
  { id: 'khet', name: 'Kheteshwar Electronics', who: 'Electronics wale bhaiya', open: 10, close: 20.5, zones: ['khet'], shutters: ['khet'], closed: ['Charger kal milega. Phone switch off karke so jao.'] },
  { id: 'sbi', name: 'SBI', who: 'Bank wale uncle', open: 10, close: 16, zones: ['sbi'], shutters: ['sbi'], weekdays: true, closed: ['Bank band. ATM khula hai, agar cash ho toh.', 'Somvaar se shukravaar, das se chaar.'] },
  { id: 'tailor', name: 'Tailor', who: 'Tailor master', open: 10, close: 19, zones: ['tailor'], shutters: ['tailor'], closed: ['Master ji ghar gaye. Formal pant kal.'] },
  { id: 'veg', name: 'Fruit and veg', who: 'Sabzi wale bhaiya', open: 8, close: 20.5, zones: ['veg'], shutters: ['veg'], closed: ['Taaza maal subah aayega.'] },
  { id: 'juice', name: 'Juice Corner', who: 'Juice wale bhaiya', open: 9, close: 21.5, zones: ['juice'], shutters: ['juice'], closed: ['Mixer dhul gaya bhai, ab kal.'] },
];

export function clock(h: number): string {
  const hh = Math.floor(h);
  const m = Math.round((h - hh) * 60);
  return `${((hh + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''} ${hh < 12 ? 'AM' : 'PM'}`;
}

/** 0 = Sunday. `?day=6` in the URL pins it for tests. */
export function weekday(url: URLSearchParams): number {
  const d = Number(url.get('day') ?? NaN);
  return Number.isInteger(d) && d >= 0 && d < 7 ? d : new Date().getDay();
}

export function isOpen(s: ShopInfo, hours: number, day: number): boolean {
  if (s.weekdays && (day === 0 || day === 6)) return false;
  return hours >= s.open && hours < s.close;
}

export interface Item {
  id: string;
  name: string;
  note?: string;
  price: number;
}

export interface Good extends Item {
  kit?: boolean;
  toast: string;
  line: string;
}

export const GOODS: Good[] = [
  { id: 'bucket', name: 'Bucket', note: 'Rang apni pasand ka, kho jaayegi phir bhi', price: 120, kit: true, toast: 'Balti mil gayi. Naam likh lena.', line: 'Naam likh dena marker se, warna wing mein kho jaayegi.' },
  { id: 'mug', name: 'Mug', note: 'Balti ka saathi', price: 30, kit: true, toast: 'Mug mil gaya.', line: 'Balti ke saath mug. Combo hit hai.' },
  { id: 'mattress', name: 'Mattress', note: 'Roll karke de denge', price: 900, kit: true, toast: 'Gadda kandhe pe. Hostel tak paidal.', line: 'Roll karke baandh diya. Dost ko bula lo, akele nahi uthega.' },
  { id: 'lock', name: 'Locks x3', note: 'Room, almari aur cycle', price: 240, kit: true, toast: 'Teen taale, chhe chaabiyan.', line: 'Ek room ka, ek almari ka, ek cycle ka. Chaabi andar mat bhoolna.' },
  { id: 'maggi', name: 'Maggi', note: 'Raat 2 baje ka insurance', price: 14, toast: 'Maggi le li. Raat set hai.', line: 'Ek hi packet? Wing mein baantna padega.' },
  { id: 'notebook', name: 'Notebook', note: 'Pehle do lecture tak bharegi', price: 45, toast: 'Notebook mil gayi. Pehla page sabse sundar.', line: 'Yeh wali sab lete hain. Do hafte baad koi nahi likhta.' },
];
export const KIT = GOODS.filter((g) => g.kit);

export type HairStyle = 'side' | 'fauji' | 'spike';
export interface Cut extends Item {
  feedbackName?: string;
  style?: HairStyle | 'zero';
  beard?: boolean;
  colour?: boolean;
  massage?: boolean;
  done: string[];
}

export const CUTS: Cut[] = [
  { id: 'side', name: 'Side part', note: 'Interview wala', price: 80, style: 'side', done: ['Placement pakka. Ab bas CG chahiye.', 'Dekho, hero lag rahe ho!'] },
  { id: 'spike', name: 'Spikes', note: 'Waves ke liye taiyaar', price: 80, style: 'spike', done: ['Gel ghar pe mat lagana, yahin set kar diya.', 'Full Waves wali entry.'] },
  { id: 'fauji', name: 'Crew cut', feedbackName: 'Fauji cut', note: 'Do mahine ki chhutti', price: 80, style: 'fauji', done: ['Ab do mahine shakal mat dikhana!', 'Thoda sa bola tha na? Thoda sa hi bacha hai.'] },
  { id: 'zero', name: 'Machine zero cut', note: 'Jitna bacha hai utna', price: 80, style: 'zero', done: ['Shampoo ka kharcha khatam.', 'Hawa seedhi dimaag tak jaayegi ab.'] },
  { id: 'beard', name: 'Beard trim', note: 'Hai toh trim, nahi toh set', price: 40, beard: true, done: ['Ekdum sharp. Ghar pe mat batana.'] },
  { id: 'colour', name: 'Hair colour', note: 'Har baar naya rang', price: 200, colour: true, done: ['Dhoop mein dekhna, chamkega.', 'Ghar jaane se pehle wapas kaala kar denge.'] },
  { id: 'massage', name: 'Head massage', note: 'Compre ke baad zaroori', price: 70, massage: true, done: ['Saari tension nikal di.', 'Compre ka dard gaya?'] },
];
export const BARBER = {
  greet: ['Aao aao, chair khaali hai.', 'Baitho. Kaise kaatna hai?'],
  busy: ['Hilna mat, kaan bach jaayega.', 'Sir seedha rakho boss.', 'Phone baad mein.'],
};

export type DishKind = 'naan' | 'soup' | 'curry' | 'rice' | 'wrap' | 'tikka';
/** How a dish from the menu board looks on the table, by a word in its name. */
export function dishKind(name: string): DishKind {
  const n = name.toLowerCase();
  if (n.includes('naan') || n.includes('roti')) return 'naan';
  if (n.includes('soup')) return 'soup';
  if (n.includes('rice')) return 'rice';
  if (n.includes('shawarma') || n.includes('roll')) return 'wrap';
  if (n.includes('tikka') || n.includes('afghani')) return 'tikka';
  return 'curry';
}

export const RC = {
  greet: ['Kitne log? Baitho baitho.', 'Garam garam nikal raha hai, bolo.'],
  order: ['Das minute. Matlab bees.', 'Likh liya. Paani thanda ya normal?', 'Aur kuch? Naan toh mangwao!'],
  serve: ['Lo ji, garam hai!', 'Plate garam hai, dhyaan se.'],
  friends: ['Cheese garlic naan pe mera haath pehle!', 'Treat hai na? Phir ek aur naan.', 'Mess ka khana ab kabhi nahi.', 'Bill dekh ke washroom kaun gaya tha pichli baar?'],
  late: ['Mere bina order kar diya?!', 'Arre khisko, jagah do.', 'Traffic nahi tha, main so {raha tha|rahi thi}.'],
  waiting: 'Weekend hai boss. Ek ghanta waiting hai.',
};

/** One-line shops: what the prompt says, the sound and the answers, in turn. */
export const COUNTERS: Record<string, { marker: string; label: string; sfx: string; lines: string[] }> = {
  pragati: { marker: 'pragati_counter', label: 'Get a printout', sfx: 'paper', lines: ['Black and white ya colour? Submission kitne baje hai?', 'Pen drive mein virus hai, pehle hi bata raha hoon.', 'Spiral binding dus minute. Line mein lab record wale hain.'] },
  khet: { marker: 'khet_counter', label: 'Ask for a charger', sfx: 'switch', lines: ['Type C hai. Do din ki guarantee, dil se.', 'Earphone ka ek side band? Sabka hota hai.', 'Laptop pe chai giri? Chalo dekhte hain.'] },
  sbi: { marker: 'sbi_counter', label: 'Update passbook', sfx: 'printer', lines: ['Printer chal raha hai. Yeh khud hi ek khabar hai.', 'KYC form bharo, do photo, ek signature. Phir se.', 'Education loan? Baitho, lamba kaam hai.'] },
  parlour: { marker: 'parlour_door', label: 'Beauty parlour', sfx: 'bell', lines: ['Ladies only. Farewell week mein appointment lena padta hai.', 'Mehendi ka slot kal ka hai.'] },
  tailor: { marker: 'tailor_counter', label: 'Alter trousers', sfx: 'thud', lines: ['Placement ka formal? Kal shaam tak ready.', 'Kamar do inch badh gayi hai. Mess ka asar.', 'Workshop coat ki silai alag se lagegi.'] },
  veg: { marker: 'veg_counter', label: 'Buy fruit', sfx: 'pickup', lines: ['Kele darzan ke bhaav. Induction pe kya banaoge?', 'Aam abhi kachche hain, do din aur.', 'Hostel mein pakaate ho? Warden ko mat batana.'] },
  juice: { marker: 'juice_counter', label: 'Order juice', sfx: 'blender', lines: ['Mosambi, bina baraf. Football ke baad wala.', 'Oreo shake? Diet kal se, haan.', 'Watermelon ekdum thanda.'] },
};

export const LAUNDRY = {
  give: ['Token sambhal ke. Token gaya toh kapde gaye.', 'Chhe kilo Rs 245. Yeh kam se kam nau kilo hai.'],
  wait: ['Abhi machine mein ghoom rahe hain. Thodi der mein.', 'Istri baaki hai boss.'],
  back: ['Lo, sab istri kiya hua. Ek moza kam hai, hamesha hota hai.', 'Ginn lo. Yeh T-shirt kiski hai pata nahi, aap hi rakh lo.'],
};

let turn = 0;
/** Lines in rotation, so the same one never comes twice in a row. */
export function next<T>(list: readonly T[]): T {
  return list[turn++ % list.length];
}
