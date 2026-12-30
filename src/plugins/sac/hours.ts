// Opening hours of the SAC (Student Welfare Division page): two sessions a day, different at the weekend.
const DAY = ['itwaar', 'somvaar', 'mangalvaar', 'budhvaar', 'guruvaar', 'shukravaar', 'shanivaar'];
const SESSIONS: [number, number][][] = [
  [[9.5, 13], [16, 20]], // Sunday and selected holidays
  [[6, 9], [16, 21]],
  [[6, 9], [16, 21]],
  [[6, 9], [16, 21]],
  [[6, 9], [16, 21]],
  [[6, 9], [16, 21]],
  [[6, 9], [16.5, 21.5]],
];

/** The game clock has no calendar: use the real weekday (or ?day=0..6, 0 = Sunday, for tests). */
export function weekday(url: URLSearchParams): number {
  const d = Number(url.get('day') ?? NaN);
  return Number.isInteger(d) && d >= 0 && d <= 6 ? d : new Date().getDay();
}

export function isOpen(day: number, h: number): boolean {
  return SESSIONS[day].some(([a, b]) => h >= a && h < b);
}

function clock(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${((hh + 11) % 12) + 1}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${hh < 12 ? 'am' : 'pm'}`;
}

export function closedLine(day: number, h: number): string {
  const next = SESSIONS[day].find(([a]) => h < a);
  // a message at the top of the screen: Hinglish, like every other one
  if (next) return `SAC abhi band hai. ${clock(next[0])} baje khulega.`;
  const t = (day + 1) % 7;
  return `SAC aaj ke liye band. Kal ${DAY[t]} ko ${clock(SESSIONS[t][0][0])} baje aana.`;
}
