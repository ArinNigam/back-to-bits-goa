// The order sheet: a menu card on the counter with drawings of everything they make.
// Arrow keys or WASD move, Enter or a number orders, E or Esc puts the card back. Touch and mouse work too.
import type { Game } from '../../core/game';
import { drawDish } from './dishes';
import { clock, type Item, type Joint } from './joints';
import './food.css';

export interface SheetState {
  /** how often each item was eaten: key = joint:item */
  eaten: Record<string, number>;
  tried: number;
  total: number;
  khata: number;
}

export class OrderSheet {
  private el: HTMLElement;
  private card: HTMLElement;
  private joint: Joint | null = null;
  private rows: HTMLButtonElement[] = [];
  private pick: ((i: Item) => void) | null = null;
  private relock = false;

  constructor(private game: Game) {
    this.el = document.createElement('section');
    this.el.className = 'fd-sheet';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.innerHTML = '<div class="fd-card"></div>';
    this.card = this.el.firstElementChild as HTMLElement;
    game.ui.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.closest('[data-close]')) return this.close();
      const row = t.closest<HTMLButtonElement>('[data-i]');
      if (row) this.choose(Number(row.dataset.i));
    });
    this.el.addEventListener('pointermove', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-i]');
      if (row && document.activeElement !== row && e.pointerType === 'mouse') row.focus({ preventScroll: true });
    });
    // capture phase: while the card is up these keys belong to it, not to the walk controls
    window.addEventListener('keydown', (e) => this.key(e), true);
    window.addEventListener('blur', () => this.joint && this.close());
  }

  get isOpen(): boolean {
    return this.joint !== null;
  }

  open(j: Joint, s: SheetState, pick: (i: Item) => void): void {
    const inp = this.game.input;
    this.joint = j;
    this.pick = pick;
    this.relock = inp.pointerLocked;
    inp.uiCapture = true;
    inp.exitLock();
    const c = this.card;
    c.style.setProperty('--fd-bg', j.bg);
    c.style.setProperty('--fd-fg', j.fg);
    c.innerHTML =
      `<header><h2></h2><p>${clock(j.open)} se ${clock(j.close)} tak</p></header>` +
      `<div class="fd-items"></div>` +
      `<footer><span>Khaya-piya <b>${s.tried}/${s.total}</b></span><span>Khata <b>₹${s.khata}</b></span>` +
      `<span class="fd-keys"><kbd>↑</kbd><kbd>↓</kbd> choose <kbd>Enter</kbd> order</span>` +
      `<button type="button" class="fd-close" data-close>Cancel${this.game.input.isTouch ? '' : '<kbd>E</kbd>'}</button></footer>`;
    c.querySelector('h2')!.textContent = j.name;
    const list = c.querySelector('.fd-items')!;
    this.rows = j.items.map((it, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.i = String(i);
      const n = s.eaten[`${j.id}:${it.id}`] ?? 0;
      b.className = 'fd-item' + (it.sig ? ' sig' : '') + (n ? ' had' : '');
      const dpr = Math.min(2, devicePixelRatio || 1);
      const cv = document.createElement('canvas');
      cv.width = cv.height = 48 * dpr;
      const g = cv.getContext('2d')!;
      g.scale(dpr, dpr);
      drawDish(g, it.dish, 24, 25, 20);
      const name = document.createElement('span');
      name.textContent = it.name;
      if (it.sig || n) {
        const sm = document.createElement('small');
        sm.textContent = [it.sig ? 'Yahan ki shaan' : '', n ? `${n} baar khaya` : ''].filter(Boolean).join(' · ');
        name.appendChild(sm);
      }
      const p = document.createElement('b');
      p.textContent = `₹${it.price}`;
      b.append(cv, name, p);
      list.appendChild(b);
      return b;
    });
    this.el.hidden = false;
    list.scrollTop = 0;
    this.sfx('paper');
    (this.rows.find((r) => r.classList.contains('sig')) ?? this.rows[0])?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.joint) return;
    this.joint = null;
    this.pick = null;
    this.el.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const inp = this.game.input;
    inp.uiCapture = false;
    inp.consume('interact');
    if (this.relock && !inp.isTouch) inp.requestLock();
    this.sfx('ui_click');
  }

  private choose(i: number): void {
    const it = this.joint?.items[i];
    const fn = this.pick;
    if (!it || !fn) return;
    this.close();
    fn(it);
  }

  private sfx(name: string): void {
    this.game.events.emitAny('sfx', { name, volume: 0.6 });
  }

  private key(e: KeyboardEvent): void {
    if (!this.joint) return;
    e.stopPropagation();
    if (e.code === 'Tab') {
      e.preventDefault();
      return this.move(e.shiftKey ? -1 : 1);
    }
    const cols = getComputedStyle(this.card.querySelector('.fd-items')!).gridTemplateColumns.split(' ').length;
    const step: Record<string, number> = { ArrowDown: cols, KeyS: cols, ArrowUp: -cols, KeyW: -cols, ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
    if (e.code in step) {
      e.preventDefault();
      return this.move(step[e.code]);
    }
    if (e.repeat) return e.preventDefault(); // the E that opened the card may still be held
    if (e.code === 'KeyE' || e.code === 'Escape') {
      e.preventDefault();
      this.close();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      e.preventDefault();
      const i = this.rows.indexOf(document.activeElement as HTMLButtonElement);
      if (document.activeElement?.hasAttribute('data-close')) this.close();
      else if (i >= 0) this.choose(i);
    } else if (/^Digit[1-9]$/.test(e.code)) {
      e.preventDefault();
      this.choose(Number(e.code[5]) - 1);
    }
  }

  private move(d: number): void {
    const n = this.rows.length;
    const i = this.rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = i < 0 ? 0 : i + d;
    if (next < 0 || next >= n) {
      if (Math.abs(d) === 1) this.rows[(next + n) % n].focus();
      return;
    }
    this.rows[next].focus();
  }
}

/** The small order slip at the edge of the screen while the food is being made. */
export class Ticket {
  private el: HTMLElement;
  private text: HTMLElement;
  private bar: HTMLElement;
  private shown = '';
  private pct = -1;

  constructor(game: Game) {
    this.el = document.createElement('div');
    this.el.className = 'fd-ticket';
    this.el.innerHTML = '<div><small></small><b></b></div><i><i></i></i>';
    this.text = this.el.querySelector('b')!;
    this.bar = this.el.querySelector('i > i')!;
    game.ui.appendChild(this.el);
  }

  show(head: string, text: string, k: number): void {
    const s = head + text;
    if (s !== this.shown) {
      this.shown = s;
      this.el.querySelector('small')!.textContent = head;
      this.text.textContent = text;
      this.el.classList.add('on');
    }
    const p = Math.round(k * 50) * 2;
    if (p !== this.pct) {
      this.pct = p;
      this.bar.style.transform = `scaleX(${p / 100})`;
    }
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = '';
    this.el.classList.remove('on');
  }
}
