// Small DOM helpers and the hand-drawn icon set (24 x 24 strokes) shared by every UI part.

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Build one element from an HTML string. */
export function html<T extends HTMLElement = HTMLElement>(markup: string): T {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as T;
}

export function $<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T {
  const e = root.querySelector<T>(sel);
  if (!e) throw new Error(`ui: missing ${sel}`);
  return e;
}

/** Writes text only when it changed, so per-frame callers never touch the DOM for nothing. */
export function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

const P: Record<string, string> = {
  map: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  pin: '<path d="M12 21s7-6.4 7-11.5A7 7 0 0 0 5 9.5C5 14.6 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  camera: '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M10.5 18.5h3"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3.4"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  run: '<circle cx="14.5" cy="4.5" r="1.9"/><path d="M5 11l4-3 4 1 2 4 4 1M13 9l-3 6 4 3v4M10 15l-2 4H4"/>',
  jump: '<path d="M12 15V4M7 8.5 12 3.5l5 5M5 20h14"/>',
  hand: '<path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11V4a1.5 1.5 0 0 1 3 0v7V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2 7-5.5 7C8 21 7 19 4.5 14.5c-.8-1.5 1.2-2.5 2.2-1.2L8 15"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M4.5 12.5 10 18 20 6.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
  sound: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  clear: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  cloudy: '<path d="M7 18a4 4 0 0 1-.3-8 5.5 5.5 0 0 1 10.5-.8A4.4 4.4 0 0 1 17 18z"/>',
  overcast: '<path d="M6 16a3.5 3.5 0 0 1-.2-7 5 5 0 0 1 9.5-.8A4 4 0 0 1 15.5 16z"/><path d="M10 19.5h8.5a3 3 0 0 0 1.5-5.5"/>',
  rain: '<path d="M7 14a4 4 0 0 1-.3-8 5.5 5.5 0 0 1 10.5-.8A4.4 4.4 0 0 1 17 14z"/><path d="M8 17l-1 3.5M12.5 17l-1 3.5M17 17l-1 3.5"/>',
  storm: '<path d="M7 13.5a4 4 0 0 1-.3-8 5.5 5.5 0 0 1 10.5-.8 4.4 4.4 0 0 1-.2 8.8"/><path d="M13 10.5 9.5 16H13l-1.5 5.5"/>',
  fog: '<path d="M4 8h12M7 12h13M4 16h10M17 16h3M9 20h8"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10.5 21h3"/>',
  brake: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12h7" stroke-width="3"/>',
  cycle: '<circle cx="6" cy="16" r="3.8"/><circle cx="18" cy="16" r="3.8"/><path d="M6 16l4-7h5l3 7M10 9l3 7H6M13 16l2-7-.8-2.5H17M8.5 7h3"/>',
  hostel: '<path d="M3 19V7M3 15h18v4M21 15v-2.5a3 3 0 0 0-3-3H10V15"/><circle cx="6.5" cy="11.5" r="1.8"/>',
  academic: '<path d="M12 6.5C10 5 7 4.5 3.5 4.5v13.5c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2V4.5C17 4.5 14 5 12 6.5zM12 6.5V20"/>',
  food: '<path d="M5 3v6a2.5 2.5 0 0 0 5 0V3M7.5 3v18M17 21v-7h-3V8c0-3 1.5-5 3-5z"/>',
  shop: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6c0 1.5-1 2.5-2.3 2.5S16.5 11.5 16.5 10c0 1.5-1 2.5-2.2 2.5S12 11.5 12 10c0 1.5-1 2.5-2.3 2.5S7.5 11.5 7.5 10c0 1.5-1 2.5-2.2 2.5S3 11.5 3 10zM10 20v-4.5h4V20"/>',
  sports: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17M6 6c3 3.5 3 8.5 0 12M18 6c-3 3.5-3 8.5 0 12"/>',
  landmark: '<path d="M4 20h16M5.5 20v-7a6.5 6.5 0 0 1 13 0v7M12 6.5V3M9.5 20v-5h5v5"/>',
  all: '<path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z"/>',
  arrow: '<path d="M12 3 5 20l7-4 7 4z" fill="currentColor" stroke-linejoin="round"/>',
  album: '<path d="M5 3.5h14v17H5zM9 3.5v17"/><path d="M12 8h4M12 11.5h4"/>',
  back: '<path d="M14.5 5 7.5 12l7 7"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
  home: '<path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-5.5h4V20"/>',
  share: '<path d="M12 15V3.5M7.5 7.5 12 3l4.5 4.5M5 12v8.5h14V12"/>',
  save: '<path d="M12 3.5V15M7.5 11 12 15.5 16.5 11M4.5 20h15"/>',
  full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  jumpTo: '<path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle cx="12" cy="12" r="5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  key: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.5v.1"/>',
  stick: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/>',
  look: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.6"/>',
  pinch: '<path d="M4 4l5.5 5.5M4 4h4.5M4 4v4.5M20 20l-5.5-5.5M20 20h-4.5M20 20v-4.5"/>',
};

export function icon(name: string): string {
  return `<svg class="bu-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? P.info}</svg>`;
}

export function metres(d: number): string {
  if (d < 1000) return `${d < 95 ? Math.max(0, Math.round(d)) : Math.round(d / 10) * 10} m`;
  return `${(d / 1000).toFixed(1)} km`;
}

export function clock12(h: number): string {
  const total = Math.floor((((h % 24) + 24) % 24) * 60);
  const hh = Math.floor(total / 60);
  const mm = String(total % 60).padStart(2, '0');
  return `${hh % 12 || 12}:${mm} ${hh < 12 ? 'AM' : 'PM'}`;
}

/** Colour of a small painted dot per category group. */
export const GROUPS = [
  { id: 'hostel', label: 'Hostels', color: '#bb4f31', cats: ['hostel'] },
  { id: 'academic', label: 'Academics', color: '#2f6796', cats: ['academic'] },
  { id: 'food', label: 'Food', color: '#c97a06', cats: ['food', 'mess'] },
  { id: 'shop', label: 'Shops', color: '#7a4a96', cats: ['shop', 'services'] },
  { id: 'sports', label: 'Sports', color: '#23805a', cats: ['sports'] },
  { id: 'landmark', label: 'Landmarks', color: '#74563a', cats: [] as string[] },
];
const byCat = new Map<string, (typeof GROUPS)[number]>();
for (const g of GROUPS) for (const c of g.cats) byCat.set(c, g);
/** Every category belongs to one of six groups; unknown ones count as landmarks. */
export function groupOf(category: string): (typeof GROUPS)[number] {
  return byCat.get(category) ?? GROUPS[5];
}

const FALLBACK: Record<string, string[]> = {
  hostel: ['Raat ke 2 baje bhi kisi na kisi room ki light on rehti thi.', 'Wing, corridor, aur "bhai ek charger dena".', 'Yahan ki deewaron ne sabse zyada ghot aur sabse zyada gappe dekhi hain.'],
  academic: ['8 baje ki class, 8:10 ki entry.', 'Attendance thodi, yaadein poori.', 'Compre se pehle yahan sabko sab yaad aa jaata tha.'],
  food: ['"Bhaiya, ek aur." Bas itna hi kaafi tha.', 'Bhookh kam, company zyada.', 'Yahan bill hamesha ek banda bharta tha, baaki baad mein dete the.'],
  mess: ['"Aaj kya bana hai?" Jawab sabko pata hota tha.', 'Thaali, line, aur ek khaali table ki talaash.', 'Paneer wale din attendance full.'],
  shop: ['Lena kuch aur tha, le kuch aur aaye.', 'Mahine ke end mein yahan sirf dekhne aate the.'],
  sports: ['Shaam ka ek game, phir seedha mess.', '"Bas last game" kabhi last nahi hota tha.', 'Haare ya jeete, pasina barabar bahaya.'],
  landmark: ['Yahan se guzre toh roz the, ruke aaj ho.', 'Ek photo toh banti hai.', 'Purani jagah, wahi hawa.'],
};
/** The place's own line; a gentle general one for its kind when the data has none yet. */
export function captionOf(p: { id: string; category: string; caption?: string }): string {
  if (p.caption) return p.caption;
  const list = FALLBACK[p.category] ?? FALLBACK[groupOf(p.category).id];
  let n = 0;
  for (let i = 0; i < p.id.length; i++) n = (n * 31 + p.id.charCodeAt(i)) >>> 0;
  return list[n % list.length];
}

export const WEATHER_LABEL: Record<string, string> = { clear: 'Saaf', cloudy: 'Baadal', overcast: 'Ghane baadal', rain: 'Baarish', storm: 'Toofan', fog: 'Kohra' };
