// The painted boards of the SAC (direction board, timings, mural, squash etiquette) drawn on small canvases.
type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Helvetica Neue", Arial, sans-serif';

function fit(c: CanvasRenderingContext2D, text: string, max: number, size: number, style: string, family: string): void {
  let s = size;
  do {
    c.font = `${style} ${s}px ${family}`;
    s -= 1;
  } while (c.measureText(text).width > max && s > 6);
}

/** The direction board at the foot of the stairs: the rooms on the floors the owner (an alumnus) remembers them
 *  on. Ground-floor arrows are as seen from the foot of the stairs, facing the board. */
export const DIRECTORY: { floor: string; rooms: [string, 'up' | 'left' | 'right'][] }[] = [
  { floor: 'SECOND FLOOR', rooms: [['Table Tennis', 'up']] },
  { floor: 'FIRST FLOOR', rooms: [['Gymnasium', 'up'], ['Snooker Room', 'up'], ['Conference Hall', 'up'], ['Roof Top View', 'up']] },
  {
    floor: 'GROUND FLOOR',
    rooms: [['Squash Court', 'right'], ['Carrom Room', 'right'], ['Prayer Room', 'right'], ['Badminton Gallery', 'left'], ['Dance Hall', 'left'], ['Toilets', 'right'], ['Dressing Rooms', 'right'], ['Drinking Water', 'right']],
  },
];

const directory: Draw = (c, w, h) => {
  c.fillStyle = '#f4f2ea';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#c2242c';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(w, 0);
  c.lineTo(w, h * 0.15);
  c.quadraticCurveTo(w / 2, h * 0.2, 0, h * 0.15);
  c.fill();
  c.strokeStyle = '#223a7c';
  c.lineWidth = h * 0.012;
  c.beginPath();
  c.moveTo(0, h * 0.155);
  c.quadraticCurveTo(w / 2, h * 0.205, w, h * 0.155);
  c.stroke();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffffff';
  fit(c, 'STUDENT ACTIVITY', w * 0.9, h * 0.05, '700', SERIF);
  c.fillText('STUDENT ACTIVITY', w / 2, h * 0.05);
  c.fillText('CENTRE', w / 2, h * 0.11);
  const row = h * 0.0478;
  let y = h * 0.228;
  const head = (t: string, oval: boolean) => {
    c.fillStyle = '#f7de2e';
    c.beginPath();
    if (oval) c.ellipse(w / 2, y, w * 0.41, row * 0.52, 0, 0, Math.PI * 2);
    else c.rect(w * 0.08, y - row * 0.43, w * 0.84, row * 0.86);
    c.fill();
    c.fillStyle = '#7a2a18';
    fit(c, t, w * 0.62, row * 0.6, '700', SERIF);
    c.fillText(t, w / 2, y + 1);
    y += row;
  };
  const line = (t: string, bg: string, mark: string) => {
    c.fillStyle = bg;
    c.fillRect(w * 0.06, y - row * 0.42, w * 0.88, row * 0.84);
    c.fillStyle = '#ffffff';
    c.font = `700 ${row * 0.6}px ${SANS}`;
    c.fillText(mark, w * 0.15, y);
    c.textAlign = 'left';
    fit(c, t, w * 0.66, row * 0.6, '700', SERIF);
    c.fillText(t, w * 0.24, y + 1);
    c.textAlign = 'center';
    y += row;
  };
  const G = '#23744c';
  const R = '#c0333c';
  const O = '#e07a2e';
  const N = '#232c5e';
  const bands = [R, N, O, G];
  let n = 0;
  for (const f of DIRECTORY) {
    const up = f.floor !== 'GROUND FLOOR';
    head(up ? `\u2191 ${f.floor} \u2191` : f.floor, up);
    for (const [room, way] of f.rooms) line(room, bands[n++ % 4], way === 'up' ? '\u25C6' : way === 'left' ? '\u2190' : '\u2192');
    y += row * 0.12;
  }
};

const hours: Draw = (c, w, h) => {
  c.fillStyle = '#1d5b94';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#f4f2ea';
  c.lineWidth = w * 0.015;
  c.strokeRect(w * 0.03, w * 0.03, w * 0.94, h - w * 0.06);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffe23a';
  c.font = `700 ${h * 0.1}px ${SERIF}`;
  c.fillText('SAC TIMINGS', w / 2, h * 0.13);
  const rows: [string, string][] = [
    ['MON TO FRI', '6 - 9 am, 4 - 9 pm'],
    ['SATURDAY', '6 - 9 am, 4:30 - 9:30 pm'],
    ['SUNDAY / HOLIDAY', '9:30 am - 1 pm, 4 - 8 pm'],
  ];
  rows.forEach(([a, b], i) => {
    const y = h * (0.3 + i * 0.235);
    c.fillStyle = '#ffffff';
    c.font = `700 ${h * 0.062}px ${SANS}`;
    c.fillText(a, w / 2, y);
    fit(c, b, w * 0.86, h * 0.068, '500', SANS);
    c.fillText(b, w / 2, y + h * 0.085);
  });
};

/** abstract: layered blue waves under a yellow sun */
const mural: Draw = (c, w, h) => {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2a5fae');
  sky.addColorStop(1, '#79b8dd');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  const sx = w * 0.66;
  const sy = h * 0.38;
  c.strokeStyle = '#f6c62f';
  c.lineWidth = h * 0.022;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const r1 = h * (i % 2 ? 0.34 : 0.42);
    c.beginPath();
    c.moveTo(sx + Math.cos(a) * h * 0.25, sy + Math.sin(a) * h * 0.25);
    c.quadraticCurveTo(sx + Math.cos(a + 0.12) * h * 0.32, sy + Math.sin(a + 0.12) * h * 0.32, sx + Math.cos(a) * r1, sy + Math.sin(a) * r1);
    c.stroke();
  }
  c.fillStyle = '#f9d33c';
  c.beginPath();
  c.arc(sx, sy, h * 0.21, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#ee9a2b';
  c.lineWidth = h * 0.018;
  c.beginPath();
  for (let a = 0; a < Math.PI * 5; a += 0.15) {
    const r = (a / (Math.PI * 5)) * h * 0.16;
    c.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
  }
  c.stroke();
  const blues = ['#1f7fb4', '#16639c', '#e8f1f2', '#0f4c81', '#0a2f5c'];
  blues.forEach((b, i) => {
    c.fillStyle = b;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 40) c.lineTo(x, h * (0.6 + i * 0.085) + Math.sin(x / w * 9 + i * 1.7) * h * 0.045 + Math.sin(x / w * 21 + i) * h * 0.012);
    c.lineTo(w, h);
    c.fill();
  });
  c.strokeStyle = '#ffffff';
  c.lineWidth = h * 0.014;
  for (const [x, y, s] of [[0.16, 0.24, 1], [0.27, 0.16, 0.8], [0.36, 0.3, 0.7]] as const) {
    c.beginPath();
    c.moveTo(w * x - h * 0.06 * s, h * y - h * 0.03 * s);
    c.quadraticCurveTo(w * x - h * 0.02 * s, h * y - h * 0.045 * s, w * x, h * y);
    c.quadraticCurveTo(w * x + h * 0.02 * s, h * y - h * 0.045 * s, w * x + h * 0.06 * s, h * y - h * 0.03 * s);
    c.stroke();
  }
};

const etiquette: Draw = (c, w, h) => {
  c.fillStyle = '#f5f3ec';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#26272a';
  c.fillRect(0, 0, w, h * 0.17);
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 ${h * 0.055}px ${SANS}`;
  c.fillText('SQUASH COURT', w / 2, h * 0.055);
  c.fillText('ETIQUETTES', w / 2, h * 0.118);
  c.fillStyle = '#26272a';
  const lines = ['Wear non-marking shoes', 'Leave footwear outside', 'Finish on time, others wait', 'Play a let if in doubt', 'Knock before you enter', 'Do not lean on the glass', 'No food or drink inside', 'Lights off when leaving'];
  c.font = `500 ${h * 0.043}px ${SANS}`;
  lines.forEach((l, i) => c.fillText(l, w / 2, h * (0.245 + i * 0.09)));
};

const BOARDS: Record<string, Draw> = { directory, hours, mural, etiquette };

export function drawBoard(kind: string, w: number, h: number): HTMLCanvasElement | null {
  const d = BOARDS[kind];
  if (!d) return null;
  const ppm = (kind === 'directory' ? 900 : 512) / Math.max(w, h); // the direction board has sixteen rows to keep readable
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * ppm);
  cv.height = Math.round(h * ppm);
  d(cv.getContext('2d')!, cv.width, cv.height);
  return cv;
}
