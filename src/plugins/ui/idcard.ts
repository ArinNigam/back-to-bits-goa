// The souvenir ID card: the first name and batch asked for on the title, the card made from them (2D canvas),
// and the screen that shows, edits, saves and shares it.
//
// It must be recognisable as a souvenir at a glance: the game's name as the heading, a band saying SOUVENIR, no
// crest, no number that looks like a roll number, no signatures; the bars on the back are only decoration.
// (The green "Campus card" with medals and kilometres is another thing: plugins/modes.)
import type { Visitors } from '../../core/analytics';
import type { Game } from '../../core/game';
import { download, share, toBlob } from '../modes/art';
import { html, icon, $ } from './dom';
import type { Modal, Shell } from './shell';

// ---------------------------------------------------------------- who is on the card

export interface Profile {
  /** '' = not given */
  name: string;
  /** a year, 'visitor' = not from BITS, null = not given */
  batch: number | 'visitor' | null;
  /** made up here; means nothing and is never sent */
  no: number;
}

export const ID_ICON = '<svg class="bu-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8" cy="10.5" r="1.8"/><path d="M5 15.5c.5-2 5.5-2 6 0M14.5 10h4M14.5 14h4"/></svg>';

const FIRST_BATCH = 2004;
const lastBatch = (): number => Math.max(FIRST_BATCH, new Date().getFullYear());

/** One word of at most 20 letters (any script), hyphens and apostrophes; '' if nothing is left. */
export function cleanName(raw: unknown): string {
  const word = String(raw ?? '').normalize('NFC').trim().split(/\s/)[0];
  // (the two joiners are part of spelling in several Indian scripts)
  const s = Array.from(word.replace(/[^\p{L}\p{M}\u200c\u200d'’-]/gu, '')).slice(0, 20).join('');
  return /\p{L}/u.test(s) ? s : '';
}

function cleanBatch(v: unknown): Profile['batch'] {
  if (v === 'visitor') return v;
  const n = Number(v);
  return Number.isInteger(n) && n >= FIRST_BATCH && n <= lastBatch() ? n : null;
}

/** null = never asked */
export function loadProfile(game: Game): Profile | null {
  const p = game.save.get<Partial<Profile> | null>('idcard', null);
  if (!p || typeof p !== 'object') return null;
  return { name: cleanName(p.name), batch: cleanBatch(p.batch), no: Number.isInteger(p.no) ? p.no! : 1000 };
}

export function saveProfile(game: Game, name: unknown, batch: unknown): Profile {
  const p: Profile = { name: cleanName(name), batch: cleanBatch(batch), no: loadProfile(game)?.no ?? 1000 + Math.floor(Math.random() * 99000) };
  game.save.set('idcard', p);
  return p;
}

const batchText = (p: Profile): string => (typeof p.batch === 'number' ? `Batch of ${p.batch}` : 'Visitor');

// ---------------------------------------------------------------- the two fields, for the title and for Edit

/** What happens to the name, in one line, and the switch where there is something to switch. */
function note(game: Game): string {
  const v = game.service<Visitors>('visitors');
  const sw = `<button type="button" class="bu-nocount" role="switch" data-nocount aria-checked="${v?.optOut === true}">Don't count me</button>`;
  switch (v?.state) {
    case 'on':
      return `Your name stays on this device. We count your batch and the places you explore, so we know how many people visit. ${sw}`;
    case 'off':
      return `You are not counted. Your name stays on this device. ${sw}`;
    case 'signal':
      return 'Your browser asks sites not to track you, so you are not counted. Your name stays on this device.';
    default:
      return 'Your name stays on this device.';
  }
}

export function fields(game: Game, p: Profile | null): HTMLElement {
  const years: string[] = [];
  for (let y = lastBatch(); y >= FIRST_BATCH; y--) years.push(`<option value="${y}">${y}</option>`);
  const el = html(`<div class="bu-who">
    <label class="bu-who-n"><span>First name</span><input type="text" name="given-name" maxlength="20" autocomplete="given-name" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="next" /></label>
    <label class="bu-who-b"><span>Batch</span><select><option value="">Choose</option><option value="visitor">Not from BITS</option>${years.join('')}</select></label>
    <p class="bu-who-note"></p></div>`);
  const input = $<HTMLInputElement>(el, 'input');
  const select = $<HTMLSelectElement>(el, 'select');
  const text = $(el, '.bu-who-note');
  input.value = p?.name ?? '';
  select.value = p?.batch ? String(p.batch) : '';
  text.innerHTML = note(game);
  text.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('[data-nocount]')) return;
    const v = game.service<Visitors>('visitors')!;
    v.optOut = !v.optOut;
    text.innerHTML = note(game);
    text.querySelector<HTMLElement>('[data-nocount]')?.focus({ preventScroll: true });
  });
  // what is typed here belongs to the field: no key of it may reach the game or another plugin
  input.addEventListener('keydown', (e) => {
    // Enter after the name goes on to the batch; once there is one (or no name at all) it sends the form
    if (e.key !== 'Enter' || e.isComposing || !input.value.trim() || select.value) return;
    e.preventDefault();
    select.focus({ preventScroll: true });
  });
  for (const f of [input, select]) for (const type of ['keydown', 'keyup'] as const) f.addEventListener(type, (e) => {
    if (!['Escape', 'Tab'].includes((e as KeyboardEvent).code)) e.stopPropagation();
  });
  return el;
}

export const readFields = (el: HTMLElement): { name: string; batch: string } => ({ name: $<HTMLInputElement>(el, '.bu-who input').value, batch: $<HTMLSelectElement>(el, '.bu-who select').value });

// ---------------------------------------------------------------- the drawing

type Ctx = CanvasRenderingContext2D;
export const CARD = { w: 1080, h: 680 };
const STORY = { w: 1080, h: 1920 };
type Format = 'card' | 'story';

interface CardData extends Profile {
  seen: number;
  total: number;
  portrait: HTMLImageElement | null;
}

const SANS = '"Avenir Next","Segoe UI",system-ui,-apple-system,"Helvetica Neue",sans-serif';
const NAVY = '#1f2f6e';
const INK = '#23263a';
const GREY = '#6a6f85';
const BAR = ['#f2a81d', '#58b7e8', '#8e1b2c'];

function font(ctx: Ctx, weight: number, size: number): void {
  ctx.font = `${weight} ${size}px ${SANS}`;
}
/** Text that gets smaller until it fits. */
function fit(ctx: Ctx, text: string, x: number, y: number, w: number, weight: number, size: number): void {
  font(ctx, weight, size);
  const real = ctx.measureText(text).width;
  if (real > w) font(ctx, weight, (size * w) / real);
  ctx.fillText(text, x, y);
}
function rule(ctx: Ctx, y: number, h: number): void {
  BAR.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect((CARD.w / 3) * i, y, CARD.w / 3 + 1, h);
  });
}
function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
}

function drawFront(ctx: Ctx, d: CardData): void {
  const { w, h } = CARD;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.fillStyle = '#fdfdfb';
  ctx.fillRect(0, 0, w, h);
  // heading
  ctx.fillStyle = NAVY;
  font(ctx, 800, 66);
  ctx.fillText('Back to BITS Goa', 48, 84);
  ctx.fillStyle = GREY;
  font(ctx, 600, 27);
  ctx.fillText('Yaadon wala campus card', 50, 122);
  ctx.textAlign = 'right';
  ctx.fillText('Valid till', w - 48, 62);
  ctx.fillStyle = INK;
  font(ctx, 800, 42);
  ctx.fillText('hamesha', w - 48, 108);
  rule(ctx, 144, 9);
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 153, w, 54);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  font(ctx, 800, 29);
  ctx.fillText('SOUVENIR  -  unofficial fan project', w / 2, 190);
  // portrait: the game's main character
  const P = { x: 48, y: 236, w: 268, h: 335 };
  ctx.save();
  rounded(ctx, P.x, P.y, P.w, P.h, 14);
  ctx.clip();
  ctx.fillStyle = '#4a90d2';
  ctx.fillRect(P.x, P.y, P.w, P.h);
  if (d.portrait) ctx.drawImage(d.portrait, P.x, P.y, P.w, P.h);
  ctx.restore();
  // who
  ctx.textAlign = 'left';
  const x = 360;
  const room = w - x - 48;
  ctx.fillStyle = INK;
  fit(ctx, d.name || 'Dost', x, 318, room, 800, 88);
  ctx.fillStyle = NAVY;
  fit(ctx, batchText(d), x, 378, room, 700, 44);
  ctx.fillStyle = GREY;
  font(ctx, 700, 23);
  ctx.fillText('Explorer no.', x, 446);
  ctx.fillText('Places discovered', x + 270, 446);
  ctx.fillStyle = INK;
  font(ctx, 800, 50);
  ctx.fillText(`#${d.no}`, x, 500);
  ctx.fillText(`${d.seen}/${d.total}`, x + 270, 500);
  ctx.fillStyle = '#e3e6ee';
  ctx.fillRect(x, 545, room, 14);
  ctx.fillStyle = BAR[0];
  ctx.fillRect(x, 545, d.total ? (room * d.seen) / d.total : 0, 14);
  // foot
  rule(ctx, 594, 7);
  ctx.fillStyle = GREY;
  font(ctx, 600, 21);
  ctx.fillText('Not an identity card. Not affiliated with BITS Pilani.', 48, 649);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8e97bb';
  font(ctx, 400, 46);
  ctx.fillText('student@back to goa', w - 44, 655);
}

function drawBack(ctx: Ctx): void {
  const { w, h } = CARD;
  ctx.textBaseline = 'alphabetic';
  ctx.direction = 'ltr';
  ctx.fillStyle = '#fdfdfb';
  ctx.fillRect(0, 0, w, h);
  BAR.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect((w / 3) * i, 0, w / 3 + 1, 400);
  });
  // a faint gear across the three blocks
  ctx.save();
  ctx.translate(w / 2, 200);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 30;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  for (let i = 0; i < 10; i++) {
    ctx.rotate(Math.PI / 5);
    ctx.fillRect(-20, -172, 40, 39);
  }
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  font(ctx, 800, 54);
  ['ghoomo', 'khao', 'yaad karo'].forEach((t, i) => ctx.fillText(t, (w / 3) * (i + 0.5), 218));
  ctx.fillStyle = INK;
  font(ctx, 700, 30);
  ctx.textAlign = 'left';
  ctx.fillText('Mil jaaye toh Gaza pe chhod dena.', 48, 474);
  ctx.fillStyle = GREY;
  font(ctx, 600, 24);
  ctx.fillText('Back to BITS Goa: a souvenir from a fan project.', 48, 520);
  // bars that say nothing: a fixed pattern, the same on every card
  ctx.fillStyle = INK;
  let x = 48;
  for (let i = 0; x < 560; i++) {
    const t = 3 + ((i * 7) % 5) * 2;
    ctx.fillRect(x, 560, t, 72);
    x += t + 4 + ((i * 5) % 4) * 2;
  }
}

function drawStory(ctx: Ctx, d: CardData): void {
  const { w, h } = STORY;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#14264f');
  g.addColorStop(0.5, '#a14a35');
  g.addColorStop(1, '#3a1a10');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.direction = 'ltr';
  ctx.fillStyle = '#ffeecb';
  font(ctx, 900, 112);
  ctx.fillText('Back to BITS Goa', w / 2, 400);
  ctx.fillStyle = 'rgba(255,243,218,0.92)';
  font(ctx, 600, 42);
  ctx.fillText('Apne campus mein phir se ghoomo', w / 2, 474);
  ctx.save();
  ctx.translate(w / 2, 900);
  ctx.rotate(-0.05);
  ctx.scale(0.9, 0.9);
  ctx.translate(-CARD.w / 2, -CARD.h / 2);
  ctx.shadowColor = 'rgba(10,4,2,0.55)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 26;
  rounded(ctx, 0, 0, CARD.w, CARD.h, 34);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  drawFront(ctx, d);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffeecb';
  font(ctx, 900, 128);
  ctx.fillText(`${d.seen}/${d.total}`, w / 2, 1448);
  font(ctx, 700, 46);
  ctx.fillText('jagah dekh li. Tum kab aa rahe ho?', w / 2, 1518);
  ctx.fillStyle = 'rgba(255,243,218,0.75)';
  font(ctx, 600, 28);
  ctx.fillText('Unofficial fan project. Not affiliated with BITS Pilani.', w / 2, 1640);
}

// ---------------------------------------------------------------- the screen

export class IdCard implements Modal {
  readonly id = 'idcard';
  readonly pause = true;
  readonly el: HTMLElement;
  private img: HTMLImageElement;
  private edit: HTMLElement;
  private format: Format = 'card';
  private blob: Blob | null = null;
  private url = '';
  private portrait: HTMLImageElement | null = null;
  private waiting: Promise<void> | null = null;
  private turn = 0;

  constructor(
    private game: Game,
    private shell: Shell,
    private progress: () => { seen: number; total: number },
  ) {
    this.el = html(`<section class="bu-center" role="dialog" aria-label="ID card"><div class="bu-panel bu-idc">
      <header><h2>ID card</h2><button type="button" class="bu-x" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="bu-idc-body"><div class="bu-idc-view"><img alt="Your souvenir ID card" /></div>
        <div class="bu-idc-side">
          <div class="bu-seg" role="group"><button type="button" data-format="card">Card</button><button type="button" data-format="story">Story 9:16</button></div>
          <button type="button" class="bu-btn" data-share data-focus>${icon('share')}Share</button>
          <button type="button" class="bu-btn alt" data-save>${icon('save')}Save</button>
          <button type="button" class="bu-btn alt" data-edit>Edit</button></div>
        <form class="bu-idc-edit" hidden novalidate><div data-fields></div><button type="submit" class="bu-btn">Save changes</button></form></div></div></section>`);
    this.img = $<HTMLImageElement>(this.el, 'img');
    this.edit = $(this.el, '.bu-idc-edit');
    this.edit.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = readFields(this.edit);
      saveProfile(game, v.name, v.batch);
      this.editing(false);
      void this.render();
    });
    this.el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (e.target === this.el || (t && 'close' in t.dataset)) return shell.close();
      if (!t) return;
      if (t.dataset.format) {
        this.format = t.dataset.format as Format;
        shell.sfx('ui_click');
        void this.render();
      } else if ('edit' in t.dataset) this.editing(true);
      else if ('save' in t.dataset) this.send(false);
      else if ('share' in t.dataset) this.send(true);
    });
  }

  onOpen(arg?: string): void {
    this.editing(arg === 'edit');
    void this.render();
  }

  private editing(on: boolean): void {
    this.edit.hidden = !on;
    $(this.el, '.bu-idc-side').hidden = on;
    if (!on) return;
    $(this.edit, '[data-fields]').replaceChildren(fields(this.game, loadProfile(this.game)));
    if (!this.shell.touch) $<HTMLInputElement>(this.edit, 'input').focus({ preventScroll: true });
  }

  /** The picture of the main character is only fetched when a card is about to be drawn. */
  load(): Promise<void> {
    return (this.waiting ??= new Promise((done) => {
      const i = new Image();
      i.onload = () => {
        this.portrait = i;
        done();
      };
      i.onerror = () => {
        this.waiting = null;
        done();
      };
      i.src = new URL('./idcard_portrait.webp', import.meta.url).href;
    }));
  }

  private data(): CardData {
    return { ...(loadProfile(this.game) ?? { name: '', batch: null, no: 1000 }), ...this.progress(), portrait: this.portrait };
  }

  /** The front, drawn into a canvas on the page at that canvas's own size. */
  paint(c: HTMLCanvasElement): void {
    void this.load().then(() => {
      const ctx = c.getContext('2d')!;
      ctx.setTransform(c.width / CARD.w, 0, 0, c.height / CARD.h, 0, 0);
      drawFront(ctx, this.data());
    });
  }

  /** The finished picture, 1080 px wide. An <img>, so that a long press saves it where downloads are blocked. */
  private async render(): Promise<void> {
    const turn = ++this.turn;
    this.el.querySelectorAll<HTMLElement>('[data-format]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.format === this.format)));
    this.blob = null;
    await this.load();
    const c = document.createElement('canvas');
    const size = this.format === 'story' ? STORY : CARD;
    c.width = size.w;
    c.height = size.h;
    (this.format === 'story' ? drawStory : drawFront)(c.getContext('2d')!, this.data());
    const blob = await toBlob(c, 'image/png');
    if (turn !== this.turn || !blob) return;
    this.blob = blob;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(blob);
    this.img.src = this.url;
    this.img.classList.toggle('story', this.format === 'story');
  }

  /** (the picture is ready before the buttons are pressed: a phone opens its share sheet only straight from a tap) */
  private send(viaShare: boolean): void {
    const blob = this.blob;
    if (!blob) return;
    const format = this.format;
    const name = `back-to-bits-goa-id-${format}.png`;
    const tell = (how: 'saved' | 'shared' | 'cancelled') => {
      if (how === 'cancelled') return;
      this.game.events.emitAny('idcard', { how, format });
      if (how === 'saved') this.game.events.emit('toast', { text: 'ID card save ho gaya.', kind: 'info' });
    };
    if (viaShare) void share(blob, name, 'Mera campus ID card · Back to BITS Goa (unofficial)').then(tell);
    else {
      download(blob, name);
      tell('saved');
    }
  }

  /** Right after the title: the card turns over once and goes away by itself; any tap or key sends it off sooner. */
  flash(): void {
    const el = html(`<div class="bu-flash" role="img" aria-label="Your souvenir ID card"><div><canvas width="${CARD.w}" height="${CARD.h}"></canvas><canvas width="${CARD.w}" height="${CARD.h}"></canvas></div></div>`);
    const [front, back] = el.querySelectorAll('canvas');
    this.paint(front);
    drawBack(back.getContext('2d')!);
    const t0 = performance.now();
    let out = false;
    const away = (e?: Event): void => {
      if (out || (e && performance.now() - t0 < 350)) return;
      out = true;
      clearTimeout(timer);
      for (const n of ['pointerdown', 'keydown'] as const) window.removeEventListener(n, away, true);
      // a tap on the card is only for the card
      if (e && el.contains(e.target as Node)) e.stopPropagation();
      el.classList.add('out');
      setTimeout(() => el.remove(), 320);
    };
    const timer = window.setTimeout(away, 3200);
    for (const n of ['pointerdown', 'keydown'] as const) window.addEventListener(n, away, true);
    this.shell.root.appendChild(el);
  }
}
