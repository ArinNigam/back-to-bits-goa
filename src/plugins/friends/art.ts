import type { Contact } from './banter';

export const receiver = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 2.5c-2.6 0-4.1 2.2-3.4 5.1C4 14.1 10 20 16.6 21.4c3.4.7 5.6-1.4 5-4.2l-4.8-2.7c-.7-.4-1.3-.2-1.8.3l-1.7 1.6a16 16 0 0 1-5.7-5.7L9.2 9c.6-.6.7-1.1.3-1.8L7 2.7Z"/></svg>';
export const sunset = `<svg class="wing-sky" viewBox="0 0 150 88" fill="#0b372a" aria-hidden="true">
  <circle cx="79" cy="53" r="31" fill="#f7b83f"/>
  <path d="M33 35q4-2 8 1 1-4 7-4l-7 7zm21-17q4-2 8 1 1-4 7-4l-7 7z" fill="#ffedb9"/>
  <path d="M0 88q33-18 90-10l60-9v19M36 80V65h68v18M30 66l11-7h55l15 7M49 58a19 18 0 0 1 38 0M46 60v-3h44v3M67 43v-7h2v7"/>
  <path stroke="#e39048" stroke-width="5" stroke-dasharray="4 6" d="M42 71h56"/>
  <path d="M103 85q15-31 13-56 4 26-6 56M116 31q-16-25-40-3 19-8 40 3-22-7-29 16 15-15 29-16-16 3-12 25 4-16 12-25 0 15 16 22-2-15-16-22 16-1 28 10-5-19-28-10 10-14 27-10-17-11-27 10 8-21-12-25 11 10 12 25"/>
</svg>`;

const tint: Record<string, string> = { kabir: '#f6ca70', tanvi: '#9fd4c5', rocky: '#eeaa83', meher: '#eab7cc', dhruv: '#b7ccde' };
const hair = [
  'M10 22C6 5 39 1 34 21l-4-6-16 1z',
  'M10 23Q3 14 10 11Q9 4 19 6Q26 0 31 7Q40 10 33 22L29 14Q23 20 13 16Z',
  'M8 32Q3 4 22 5Q40 3 36 33L32 29L31 19L20 12L12 21L12 31Z',
  'M10 22Q5 10 15 7Q13-1 24 1Q32 2 29 9Q37 11 34 23Q28 20 25 13Q21 18 12 19Z',
];
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
export function portrait(f: Contact) {
  const glasses = f.id === 'tanvi' || f.id === 'dhruv';
  return `<svg class="wing-face" viewBox="0 0 44 44" aria-hidden="true" fill="#291b1a" style="background:${tint[f.id]}">
    <path d="M3 45Q4 33 22 32T41 45Z" fill="${hex(f.shirt)}"/>
    ${f.hair === 2 ? '<path d="M8 32V18Q26-10 36 19V33Z"/>' : ''}
    <g fill="${hex(f.skin)}"><rect x="18" y="27" width="8" height="10" rx="4"/><circle cx="11" cy="23" r="3"/><circle cx="33" cy="23" r="3"/><rect x="11" y="8" width="22" height="25" rx="11"/></g>
    <path d="${hair[f.hair]}"/><circle cx="17" cy="22" r="1.35"/><circle cx="27" cy="22" r="1.35"/>
    ${glasses ? '<g fill="none" stroke="#2c211b" stroke-width="1.4"><circle cx="16.5" cy="22" r="4"/><circle cx="27.5" cy="22" r="4"/><path d="M20 22h4"/></g>' : ''}
    <path d="M19 27q3 3 6 0" stroke="#4b2519" stroke-width="1.4" stroke-linecap="round" fill="none"/>
  </svg>`;
}
