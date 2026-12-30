// The pictures people post: the postcard, "my report card" and the medal card. Drawn with the 2D canvas only:
// system fonts, no images from outside. Each comes in 1080 x 1350 (a post) and 1080 x 1920 (a story).
// The palette and the row of Mangalore tiles are the interface's own (ui.css), so a shared picture reads as the game.

export type Format = 'post' | 'story';
export const SIZE: Record<Format, { w: number; h: number }> = { post: { w: 1080, h: 1350 }, story: { w: 1080, h: 1920 } };

const SANS = '"Avenir Next","Segoe UI",system-ui,-apple-system,"Helvetica Neue",sans-serif';
const SERIF = 'Georgia,"Iowan Old Style","Times New Roman",serif';
const MONO = '"SF Mono",Menlo,Consolas,"Roboto Mono",monospace';
const C = {
  paper: '#f8eed6',
  paper2: '#efdfba',
  ink: '#2c1a12',
  ink2: '#6b4d3a',
  tile: '#c9603f',
  tileL: '#dd7d5a',
  tileD: '#8f3d26',
  board: '#14503b',
  board2: '#1f6a4f',
  boardD: '#0b3024',
  cream: '#fff3da',
  marigold: '#f4b13e',
};

type Ctx = CanvasRenderingContext2D;

function make(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Cream card stock: a soft gradient, a little grain and darker edges. */
function paper(ctx: Ctx, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, C.paper);
  g.addColorStop(1, C.paper2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  let s = 7;
  const rnd = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(120,80,40,0.05)' : 'rgba(255,255,255,0.09)';
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.2, 1 + rnd() * 2.2);
  }
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, 'rgba(120,70,20,0)');
  v.addColorStop(1, 'rgba(120,70,20,0.16)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

/** The tiled eave of the interface: a ridge board and two staggered rows of round Mangalore tiles. */
function eave(ctx: Ctx, x: number, y: number, w: number, s: number): number {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, s * 2.3);
  ctx.clip();
  ctx.fillStyle = C.tileD;
  ctx.fillRect(x, y, w, s * 0.62);
  for (let row = 1; row >= 0; row--) {
    const cy = y + s * 0.45 + row * s * 0.62;
    for (let i = -1; i * s < w + s; i++) {
      const cx = x + i * s + (row ? s / 2 : 0);
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.56, 0, Math.PI);
      ctx.fillStyle = C.tileD;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy - s * 0.05, s * 0.5, 0, Math.PI);
      ctx.fillStyle = row ? C.tile : C.tileL;
      ctx.fill();
    }
  }
  ctx.restore();
  return s * 1.7;
}

function font(ctx: Ctx, weight: number | string, size: number, family = SANS, italic = false): void {
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`;
}

/** The largest size between `max` and `min` at which the text fits the width. Leaves the font set. */
function fit(ctx: Ctx, text: string, width: number, max: number, min: number, weight: number | string = 800, family = SANS): number {
  let size = max;
  for (; size > min; size -= 2) {
    font(ctx, weight, size, family);
    if (ctx.measureText(text).width <= width) break;
  }
  font(ctx, weight, size, family);
  return size;
}

function wrap(ctx: Ctx, text: string, width: number, maxLines = 9): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  if (out.length > maxLines) {
    out.length = maxLines;
    out[maxLines - 1] = out[maxLines - 1].replace(/[\s.,]*$/, '') + '…';
  }
  return out;
}

/** Letter-spaced capitals (canvas letterSpacing is not everywhere yet). `align` 0 left, 0.5 centre, 1 right. */
function tracked(ctx: Ctx, text: string, x: number, y: number, gap: number, align = 0): number {
  const chars = [...text];
  let w = 0;
  for (const ch of chars) w += ctx.measureText(ch).width + gap;
  w -= gap;
  let cx = x - w * align;
  const keep = ctx.textAlign;
  ctx.textAlign = 'left';
  for (const ch of chars) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + gap;
  }
  ctx.textAlign = keep;
  return w;
}

function arcText(ctx: Ctx, text: string, cx: number, cy: number, r: number, mid: number, top: boolean): void {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width + 3);
  const total = widths.reduce((a, b) => a + b, 0);
  let a = mid - ((top ? 1 : -1) * total) / r / 2;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    const half = widths[i] / r / 2;
    a += (top ? 1 : -1) * half;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(a + (top ? Math.PI / 2 : -Math.PI / 2));
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
    a += (top ? 1 : -1) * half;
  }
  ctx.restore();
}

/** A perforated stamp: a dome between two palms against a Goa sunset. Drawn on its own canvas for the punched edge. */
function stamp(w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = make(w, h);
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-out';
  const hole = 7;
  const nx = Math.round(w / 21);
  const ny = Math.round(h / 21);
  for (let i = 0; i <= nx; i++) {
    for (const y of [0, h]) {
      ctx.beginPath();
      ctx.arc((i / nx) * w, y, hole, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i <= ny; i++) {
    for (const x of [0, w]) {
      ctx.beginPath();
      ctx.arc(x, (i / ny) * h, hole, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  const m = 17;
  const iw = w - m * 2;
  const ih = h - m * 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(m, m, iw, ih);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, m, 0, m + ih);
  sky.addColorStop(0, '#e8744f');
  sky.addColorStop(0.55, '#f6b352');
  sky.addColorStop(1, '#fbe3a2');
  ctx.fillStyle = sky;
  ctx.fillRect(m, m, iw, ih);
  const gy = m + ih * 0.76;
  // sun
  ctx.fillStyle = '#fff1c4';
  ctx.beginPath();
  ctx.arc(m + iw * 0.5, gy - ih * 0.2, iw * 0.2, 0, Math.PI * 2);
  ctx.fill();
  // the building with its dome
  ctx.fillStyle = C.board;
  ctx.fillRect(m + iw * 0.2, gy - ih * 0.12, iw * 0.6, ih * 0.12);
  ctx.beginPath();
  ctx.arc(m + iw * 0.5, gy - ih * 0.12, iw * 0.17, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(m + iw * 0.495, gy - ih * 0.12 - iw * 0.17 - ih * 0.06, iw * 0.012, ih * 0.07);
  // palms
  const palm = (px: number, tall: number, lean: number): void => {
    ctx.strokeStyle = C.boardD;
    ctx.lineWidth = iw * 0.022;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, gy);
    ctx.quadraticCurveTo(px + lean * 0.4, gy - tall * 0.5, px + lean, gy - tall);
    ctx.stroke();
    ctx.lineWidth = iw * 0.02;
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI * 0.94 + (k / 5) * Math.PI * 0.88;
      ctx.beginPath();
      ctx.moveTo(px + lean, gy - tall);
      ctx.quadraticCurveTo(px + lean + Math.cos(a) * iw * 0.09, gy - tall + Math.sin(a) * iw * 0.12, px + lean + Math.cos(a) * iw * 0.17, gy - tall + Math.sin(a) * iw * 0.05 + iw * 0.05);
      ctx.stroke();
    }
  };
  palm(m + iw * 0.13, ih * 0.44, iw * 0.04);
  palm(m + iw * 0.86, ih * 0.36, -iw * 0.03);
  ctx.fillStyle = C.boardD;
  ctx.fillRect(m, gy, iw, ih);
  ctx.restore();
  ctx.fillStyle = C.cream;
  ctx.textBaseline = 'alphabetic';
  font(ctx, 800, h * 0.085);
  tracked(ctx, 'GOA CAMPUS', w / 2, m + ih - h * 0.05, 2.5, 0.5);
  ctx.fillStyle = '#fff6df';
  font(ctx, 800, h * 0.12);
  ctx.textAlign = 'right';
  ctx.fillText('₹5', m + iw - 9, m + h * 0.125);
  return c;
}

/** A round cancellation mark with the date in the middle and wavy lines trailing off to the left. */
function postmark(ctx: Ctx, cx: number, cy: number, r: number, date: string, rot: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.strokeStyle = ctx.fillStyle = 'rgba(52,30,22,0.74)';
  ctx.lineWidth = r * 0.045;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = r * 0.028;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
  ctx.stroke();
  font(ctx, 800, r * 0.2);
  arcText(ctx, 'ZUARINAGAR', 0, 0, r * 0.83, -Math.PI / 2, true);
  arcText(ctx, 'GOA 403726', 0, 0, r * 0.83, Math.PI / 2, false);
  const parts = date.toUpperCase().split(' ');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(ctx, 800, r * 0.3);
  ctx.fillText(parts.slice(0, 2).join(' '), 0, -r * 0.13);
  font(ctx, 800, r * 0.24);
  ctx.fillText(parts[2] ?? '', 0, r * 0.2);
  ctx.lineWidth = r * 0.035;
  ctx.globalAlpha = 0.8;
  for (let i = 0; i < 4; i++) {
    const y = -r * 0.45 + i * r * 0.3;
    ctx.beginPath();
    for (let k = 0; k <= 26; k++) {
      const x = -r * 1.1 - (k / 26) * r * 0.95;
      const yy = y + Math.sin(k * 0.55) * r * 0.06;
      if (k) ctx.lineTo(x, yy);
      else ctx.moveTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

const MEDAL_COLOURS: Record<number, [string, string, string]> = {
  1: ['#eeb07a', '#b5682d', '#7d4219'],
  2: ['#f6f7f8', '#a7b0b8', '#6e7780'],
  3: ['#ffe28a', '#e2a21f', '#9c6a0a'],
};

/** A medal on its ribbon: 1 bronze, 2 silver, 3 gold. */
export function drawMedal(ctx: Ctx, cx: number, cy: number, r: number, medal: number, ribbon = true): void {
  const [light, mid, dark] = MEDAL_COLOURS[medal] ?? ['#d8cbb0', '#b5a583', '#8a7b5d'];
  if (ribbon) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * r * 0.1, cy - r * 0.2);
      ctx.lineTo(cx + s * r * 0.95, cy - r * 2.1);
      ctx.lineTo(cx + s * r * 0.38, cy - r * 2.1);
      ctx.lineTo(cx - s * r * 0.3, cy - r * 0.5);
      ctx.closePath();
      ctx.fillStyle = s < 0 ? C.tile : C.tileD;
      ctx.fill();
    }
  }
  ctx.save();
  ctx.shadowColor = 'rgba(20,8,2,0.4)';
  ctx.shadowBlur = r * 0.22;
  ctx.shadowOffsetY = r * 0.08;
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, light);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const g2 = ctx.createLinearGradient(cx - r, cy + r, cx + r, cy - r);
  g2.addColorStop(0, mid);
  g2.addColorStop(1, light);
  ctx.fillStyle = g2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = r * 0.035;
  ctx.stroke();
  ctx.globalAlpha = 1;
  // star
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.21 : r * 0.5;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = dark;
  ctx.globalAlpha = 0.8;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function brand(ctx: Ctx, x: number, y: number, light = false, align: CanvasTextAlign = 'left'): void {
  ctx.textBaseline = 'alphabetic';
  font(ctx, 800, 30);
  const a = 'Back to BITS Goa';
  const wa = ctx.measureText(a).width;
  font(ctx, 600, 23);
  const b = '  ·  unofficial fan game';
  const wb = ctx.measureText(b).width;
  const x0 = align === 'center' ? x - (wa + wb) / 2 : align === 'right' ? x - wa - wb : x;
  ctx.textAlign = 'left';
  font(ctx, 800, 30);
  ctx.fillStyle = light ? C.cream : C.ink;
  ctx.fillText(a, x0, y);
  font(ctx, 600, 23);
  ctx.fillStyle = light ? 'rgba(255,243,218,0.72)' : C.ink2;
  ctx.fillText(b, x0 + wa, y);
}

// ---------------------------------------------------------------- postcard

/** The size of the picture window of a postcard: render the scene at exactly this size. */
export function photoSize(format: Format): { w: number; h: number } {
  return format === 'post' ? { w: 972, h: 836 } : { w: 972, h: 1180 };
}

export interface PostcardData {
  photo: CanvasImageSource;
  place: string;
  caption: string;
  /** "30 Dec 2026" */
  date: string;
}

export function drawPostcard(format: Format, d: PostcardData): HTMLCanvasElement {
  const { w, h } = SIZE[format];
  const [c, ctx] = make(w, h);
  paper(ctx, w, h);
  const story = format === 'story';
  eave(ctx, 0, 0, w, 36);
  const ph = photoSize(format);
  const px = (w - ph.w) / 2;
  let py = 104;
  if (story) {
    // the back of a postcard: its two words between rules
    ctx.fillStyle = C.tileD;
    font(ctx, 800, 30);
    ctx.textBaseline = 'middle';
    const tw = tracked(ctx, 'POST CARD', w / 2, 168, 12, 0.5);
    ctx.fillStyle = 'rgba(143,61,38,0.45)';
    ctx.fillRect(px, 166, (ph.w - tw) / 2 - 30, 3);
    ctx.fillRect(px + (ph.w + tw) / 2 + 30, 166, (ph.w - tw) / 2 - 30, 3);
    py = 236;
  }
  // the photo on its white mount
  ctx.save();
  ctx.shadowColor = 'rgba(70,36,10,0.38)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#fffdf6';
  ctx.fillRect(px - 16, py - 16, ph.w + 32, ph.h + 32);
  ctx.restore();
  ctx.drawImage(d.photo, px, py, ph.w, ph.h);
  ctx.strokeStyle = 'rgba(44,26,18,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, ph.w - 2, ph.h - 2);
  // album corners
  const k = 62;
  const corners: [number, number, number, number][] = [
    [px - 16, py - 16, 1, 1],
    [px + ph.w + 16, py - 16, -1, 1],
    [px - 16, py + ph.h + 16, 1, -1],
  ];
  for (const [x, y, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x - sx * 5, y - sy * 5);
    ctx.lineTo(x + sx * k, y - sy * 5);
    ctx.lineTo(x - sx * 5, y + sy * k);
    ctx.closePath();
    ctx.fillStyle = '#4a3426';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + sx * (k - 12), y - sy * 5);
    ctx.lineTo(x + sx * k, y - sy * 5);
    ctx.lineTo(x - sx * 5, y + sy * k);
    ctx.lineTo(x - sx * 5, y + sy * (k - 12));
    ctx.closePath();
    ctx.fillStyle = '#6b4d3a';
    ctx.fill();
  }

  const bottom = py + ph.h + 16;
  // stamp and postmark over the photo's lower right corner
  const sw = 208;
  const sh = 250;
  const sx = w - 54 - sw + 8;
  const sy = bottom - 92;
  ctx.save();
  ctx.translate(sx + sw / 2, sy + sh / 2);
  ctx.rotate(0.07);
  ctx.shadowColor = 'rgba(60,30,10,0.4)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.drawImage(stamp(sw, sh), -sw / 2, -sh / 2);
  ctx.restore();
  // the cancellation sits mostly on the card, its edge over the stamp, so the date can be read
  const pmx = sx - 34;
  const pmy = sy + sh - 62;
  const pmr = 86;
  postmark(ctx, pmx, pmy, pmr, d.date, -0.16);

  // words: the name stays clear of the cancellation's wavy lines; the lines below it have the full width
  const tx = px - 6;
  const tw = pmx - pmr * 2.15 - tx;
  const full = w - tx - 64;
  let y = bottom + (story ? 74 : 62);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = C.tile;
  font(ctx, 800, 24);
  tracked(ctx, 'GREETINGS FROM', tx + 2, y, 5);
  ctx.fillStyle = C.ink;
  font(ctx, 800, 88);
  let size = 88;
  let name = [d.place];
  if (ctx.measureText(d.place).width > tw) {
    size = fit(ctx, d.place, tw, 88, 60);
    if (ctx.measureText(d.place).width > tw) {
      font(ctx, 800, 58);
      size = 58;
      name = wrap(ctx, d.place.replace(' · ', ' · '), tw, 2);
    }
  }
  y += size * 0.98;
  for (const line of name) {
    ctx.fillText(line, tx, y);
    y += size * 1.02;
  }
  y -= size * 1.02;
  // caption, as if written by hand
  font(ctx, 400, 37, SERIF, true);
  ctx.fillStyle = C.ink2;
  // below the cancellation (its lowest point) the caption may run the full width; beside it, only the narrow one
  y = Math.max(y + 66, name.length > 1 ? 0 : pmy + pmr + 34);
  const lines = wrap(ctx, d.caption, y > pmy + pmr + 20 ? full : tw, 3);
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], tx + 2, y);
    y += 50;
  }
  brand(ctx, tx + 2, story ? h - 150 : h - 50);
  // keyline
  ctx.strokeStyle = 'rgba(143,61,38,0.4)';
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 76, w - 44, h - 98);
  return c;
}

// ---------------------------------------------------------------- campus card

export interface CardData {
  name: string;
  rank: string;
  places: [number, number];
  items: [number, number];
  /** bronze, silver, gold */
  medals: [number, number, number];
  /** metres */
  walked: number;
  favourite: string | null;
  date: string;
  portrait: CanvasImageSource | null;
}

function silhouette(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#f6b352');
  g.addColorStop(1, '#fbe3a2');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = C.board;
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h * 0.4, w * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h * 1.02, w * 0.4, h * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
}

function statBox(ctx: Ctx, x: number, y: number, w: number, h: number, label: string): void {
  rounded(ctx, x, y, w, h, 16);
  ctx.fillStyle = 'rgba(255,253,246,0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(107,77,58,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = C.tileD;
  font(ctx, 800, 19);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  tracked(ctx, label, x + 22, y + 38, 3);
}

function bar(ctx: Ctx, x: number, y: number, w: number, part: number): void {
  rounded(ctx, x, y, w, 12, 6);
  ctx.fillStyle = 'rgba(107,77,58,0.22)';
  ctx.fill();
  if (part > 0) {
    rounded(ctx, x, y, Math.max(12, w * Math.min(1, part)), 12, 6);
    ctx.fillStyle = C.board;
    ctx.fill();
  }
}

export function kilometres(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

export function drawCampusCard(format: Format, d: CardData): HTMLCanvasElement {
  const { w, h } = SIZE[format];
  const [c, ctx] = make(w, h);
  const story = format === 'story';
  // lawn-green wall behind the card
  const bg = ctx.createRadialGradient(w / 2, h * 0.42, 80, w / 2, h * 0.5, h * 0.8);
  bg.addColorStop(0, '#2a7d5d');
  bg.addColorStop(1, C.boardD);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,243,218,0.045)';
  for (let y = -20; y < h; y += 46) for (let x = (Math.round(y / 46) % 2) * 23 - 20; x < w; x += 46) ctx.fillRect(x, y, 5, 5);

  const cw = 912;
  const ch = 1132;
  const cx = (w - cw) / 2;
  const cy = story ? 330 : 164;
  // lanyard
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + s * 4, cy + 44);
    ctx.lineTo(w / 2 + s * 46, cy + 44);
    ctx.lineTo(w / 2 + s * (story ? 250 : 190), -10);
    ctx.lineTo(w / 2 + s * (story ? 198 : 140), -10);
    ctx.closePath();
    ctx.fillStyle = s < 0 ? C.tile : C.tileD;
    ctx.fill();
  }
  // card
  ctx.save();
  ctx.shadowColor = 'rgba(5,20,14,0.55)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 20;
  rounded(ctx, cx, cy, cw, ch, 40);
  ctx.fillStyle = C.paper;
  ctx.fill();
  ctx.restore();
  ctx.save();
  rounded(ctx, cx, cy, cw, ch, 40);
  ctx.clip();
  ctx.translate(cx, cy);
  paper(ctx, cw, ch);
  // header board
  const hh = 196;
  const hg = ctx.createLinearGradient(0, 0, 0, hh);
  hg.addColorStop(0, C.board2);
  hg.addColorStop(1, C.board);
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, cw, hh);
  ctx.fillStyle = C.boardD;
  ctx.fillRect(0, hh, cw, 8);
  ctx.strokeStyle = 'rgba(255,243,218,0.6)';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16 + 54, cw - 32, hh - 32 - 54);
  eave(ctx, 0, 0, cw, 34);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = C.cream;
  font(ctx, 800, 62);
  ctx.fillText('REPORT CARD', 44, 156);
  ctx.textAlign = 'right';
  font(ctx, 800, 26);
  ctx.fillText('Back to BITS Goa', cw - 44, 126);
  ctx.fillStyle = C.marigold;
  font(ctx, 700, 21);
  ctx.fillText('unofficial fan game', cw - 44, 156);
  // portrait
  const pw = 296;
  const phh = 340;
  const pxx = 44;
  const pyy = hh + 44;
  ctx.save();
  ctx.shadowColor = 'rgba(60,30,10,0.35)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  rounded(ctx, pxx - 8, pyy - 8, pw + 16, phh + 16, 18);
  ctx.fillStyle = '#fffdf6';
  ctx.fill();
  ctx.restore();
  ctx.save();
  rounded(ctx, pxx, pyy, pw, phh, 12);
  ctx.clip();
  if (d.portrait) ctx.drawImage(d.portrait, pxx, pyy, pw, phh);
  else silhouette(ctx, pxx, pyy, pw, phh);
  ctx.restore();
  // who
  const ix = pxx + pw + 44;
  const iw = cw - ix - 44;
  const label = (text: string, y: number): void => {
    ctx.fillStyle = C.tileD;
    font(ctx, 800, 19);
    ctx.textAlign = 'left';
    tracked(ctx, text, ix, y, 3);
  };
  label('NAAM', pyy + 22);
  ctx.fillStyle = C.ink;
  const ns = fit(ctx, d.name, iw, 62, 34);
  ctx.fillText(d.name, ix, pyy + 34 + ns * 0.92);
  label('HOSTEL', pyy + 142);
  ctx.fillStyle = C.ink;
  font(ctx, 800, 38);
  ctx.fillText('AH-2 · Room 217', ix, pyy + 186);
  label('CARD NO.', pyy + 236);
  ctx.fillStyle = C.ink;
  font(ctx, 700, 33, MONO);
  ctx.fillText('CAMPUS-0217', ix, pyy + 278);
  // rank
  font(ctx, 800, 27);
  const rw = ctx.measureText(d.rank).width + 44;
  rounded(ctx, ix, pyy + 296, rw, 48, 24);
  ctx.fillStyle = C.tile;
  ctx.fill();
  ctx.fillStyle = C.cream;
  ctx.textBaseline = 'middle';
  ctx.fillText(d.rank, ix + 22, pyy + 321);
  ctx.textBaseline = 'alphabetic';
  // numbers
  const gx = 44;
  const gy = pyy + phh + 36;
  const bw = (cw - 88 - 20) / 2;
  const bh = 142;
  const big = (text: string, x: number, y: number, small = ''): void => {
    ctx.fillStyle = C.ink;
    font(ctx, 800, 58);
    ctx.textAlign = 'left';
    ctx.fillText(text, x, y);
    if (small) {
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = C.ink2;
      font(ctx, 700, 30);
      ctx.fillText(small, x + tw + 6, y);
    }
  };
  statBox(ctx, gx, gy, bw, bh, 'JAGAH DEKHI');
  big(String(d.places[0]), gx + 22, gy + 96, `/ ${d.places[1]}`);
  bar(ctx, gx + 22, gy + 112, bw - 44, d.places[0] / Math.max(1, d.places[1]));
  statBox(ctx, gx + bw + 20, gy, bw, bh, 'CHEEZEIN MILI');
  big(String(d.items[0]), gx + bw + 42, gy + 96, `/ ${d.items[1]}`);
  bar(ctx, gx + bw + 42, gy + 112, bw - 44, d.items[0] / Math.max(1, d.items[1]));
  statBox(ctx, gx, gy + bh + 20, bw, bh, 'MEDALS');
  for (let i = 0; i < 3; i++) {
    const medal = 3 - i;
    const mx = gx + 56 + i * 128;
    drawMedal(ctx, mx, gy + bh + 20 + 92, 31, d.medals[medal - 1] ? medal : 0, false);
    ctx.fillStyle = d.medals[medal - 1] ? C.ink : 'rgba(107,77,58,0.6)';
    font(ctx, 800, 40);
    ctx.textAlign = 'left';
    ctx.fillText(String(d.medals[medal - 1]), mx + 40, gy + bh + 20 + 106);
  }
  statBox(ctx, gx + bw + 20, gy + bh + 20, bw, bh, 'PAIDAL CHALE');
  const km = kilometres(d.walked).split(' ');
  big(km[0], gx + bw + 42, gy + bh + 20 + 104, km[1]);
  // favourite spot
  const fy = gy + bh * 2 + 40;
  rounded(ctx, gx, fy, cw - 88, 84, 16);
  ctx.fillStyle = C.board;
  ctx.fill();
  ctx.fillStyle = C.marigold;
  font(ctx, 800, 19);
  tracked(ctx, 'FAVOURITE ADDA', gx + 22, fy + 51, 3);
  ctx.fillStyle = C.cream;
  ctx.textAlign = 'right';
  const fav = d.favourite ?? 'Abhi dhoondh rahe hain';
  fit(ctx, fav, cw - 88 - 300, 38, 24);
  ctx.fillText(fav, gx + cw - 88 - 24, fy + 55);
  // foot: a barcode made of the numbers, and the small print
  const by = fy + 84 + 24;
  let seed = (d.places[0] * 73 + d.items[0] * 131 + d.medals[2] * 977 + Math.round(d.walked)) >>> 0;
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  ctx.fillStyle = C.ink;
  for (let x = gx; x < gx + 330; ) {
    const bwid = 2 + Math.floor(rnd() * 3) * 2;
    ctx.fillRect(x, by, bwid, 54);
    x += bwid + 2 + Math.floor(rnd() * 3) * 2;
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = C.ink;
  font(ctx, 800, 23);
  ctx.fillText(`Issued ${d.date}`, cw - 44, by + 20);
  ctx.fillStyle = C.ink2;
  font(ctx, 400, 24, SERIF, true);
  ctx.fillText('Valid: jab tak yaadein hain', cw - 44, by + 52);
  ctx.restore();
  // the slot and the clip the lanyard goes through
  rounded(ctx, w / 2 - 66, cy + 26, 132, 26, 13);
  ctx.fillStyle = C.boardD;
  ctx.fill();
  rounded(ctx, w / 2 - 52, cy + 14, 104, 44, 10);
  ctx.strokeStyle = '#c9c4b8';
  ctx.lineWidth = 9;
  ctx.stroke();
  if (story) {
    ctx.textAlign = 'center';
    ctx.fillStyle = C.cream;
    font(ctx, 800, 66);
    ctx.fillText('Mera report card', w / 2, cy + ch + 112);
    ctx.fillStyle = 'rgba(255,243,218,0.75)';
    font(ctx, 400, 34, SERIF, true);
    ctx.fillText('Tumhara kaisa dikhta hai?', w / 2, cy + ch + 166);
  }
  return c;
}

/** What to call someone who has seen this much of the campus (0..1). */
export function rankFor(part: number): string {
  if (part >= 0.999) return 'Alum, officially';
  if (part >= 0.7) return 'Psenti';
  if (part >= 0.4) return 'Thirdie';
  if (part >= 0.15) return 'Sophie';
  return 'Firstie';
}

// ---------------------------------------------------------------- medal card

export interface ResultData {
  title: string;
  medal: number;
  /** "1:22.4" or "26" */
  value: string;
  /** "keep-ups" for counts, empty for times */
  unit: string;
  line: string;
  date: string;
}

export function drawResultCard(d: ResultData): HTMLCanvasElement {
  const { w, h } = SIZE.post;
  const [c, ctx] = make(w, h);
  const bg = ctx.createRadialGradient(w / 2, 470, 60, w / 2, 560, 1050);
  bg.addColorStop(0, '#2c8160');
  bg.addColorStop(1, C.boardD);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // rays behind the medal
  ctx.save();
  ctx.translate(w / 2, 470);
  ctx.fillStyle = 'rgba(255,243,218,0.05)';
  for (let i = 0; i < 16; i++) {
    ctx.rotate(Math.PI / 8);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-70, -900);
    ctx.lineTo(70, -900);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  eave(ctx, 0, 0, w, 40);
  ctx.strokeStyle = 'rgba(255,243,218,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 92, w - 60, h - 122);
  drawMedal(ctx, w / 2, 500, 170, d.medal);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.marigold;
  font(ctx, 800, 34);
  tracked(ctx, ['', 'BRONZE', 'SILVER', 'GOLD'][d.medal] ?? '', w / 2, 760, 12, 0.5);
  ctx.fillStyle = C.cream;
  fit(ctx, d.title, w - 160, 78, 48);
  ctx.fillText(d.title, w / 2, 850);
  ctx.fillStyle = '#ffd67a';
  font(ctx, 800, 170);
  ctx.fillText(d.value, w / 2, 1030);
  if (d.unit) {
    ctx.fillStyle = 'rgba(255,243,218,0.8)';
    font(ctx, 700, 34);
    ctx.fillText(d.unit, w / 2, 1076);
  }
  ctx.fillStyle = 'rgba(255,243,218,0.9)';
  font(ctx, 400, 37, SERIF, true);
  const lines = wrap(ctx, d.line, w - 200, 2);
  lines.forEach((l, i) => ctx.fillText(l, w / 2, (d.unit ? 1148 : 1128) + i * 50));
  brand(ctx, w / 2, h - 62, true, 'center');
  ctx.textAlign = 'right';
  return c;
}

// ---------------------------------------------------------------- saving and sharing

export function toBlob(c: HTMLCanvasElement, type: 'image/jpeg' | 'image/png'): Promise<Blob | null> {
  return new Promise((res) => c.toBlob(res, type, 0.92));
}

export function canShareFile(name: string, type: string): boolean {
  try {
    return !!navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], name, { type })] });
  } catch {
    return false;
  }
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** The device's share sheet with the picture attached; a plain download where there is none. */
export async function share(blob: Blob, name: string, text: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = new File([blob], name, { type: blob.type });
  if (canShareFile(name, blob.type)) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return 'cancelled';
    }
  }
  download(blob, name);
  return 'saved';
}
