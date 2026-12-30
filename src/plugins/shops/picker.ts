// The list you choose from at a counter: a page from the shopkeeper's bill book.
// Number keys, arrows or W/S and Enter choose; E or Esc puts it away. Mouse and touch work too.
import type { Game } from '../../core/game';
import type { Item } from './data';
import './shops.css';

export interface PickerPage<T extends Item> {
  title: string;
  sub: string;
  items: T[];
  colour: string;
  /** a tick and a word at the end of a row that is already done */
  mark?: (it: T) => string | null;
  foot?: () => string;
  close: string;
  /** keep the page open after a choice */
  stay?: boolean;
  pick: (it: T) => void;
}

export class Picker {
  private el = document.createElement('section');
  private page: PickerPage<any> | null = null;
  private rows: HTMLButtonElement[] = [];
  private foot: HTMLElement | null = null;
  private relock = false;

  constructor(private game: Game) {
    const el = this.el;
    el.className = 'sh-pick';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    game.ui.appendChild(el);
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === el || t.closest('[data-close]')) return this.close();
      const row = t.closest<HTMLButtonElement>('[data-i]');
      if (row) this.choose(Number(row.dataset.i));
    });
    window.addEventListener('keydown', (e) => this.key(e), true);
  }

  get isOpen(): boolean {
    return this.page !== null;
  }

  open<T extends Item>(p: PickerPage<T>): void {
    const input = this.game.input;
    if (!this.page) this.relock = input.pointerLocked;
    this.page = p;
    input.uiCapture = true;
    input.exitLock();
    const card = document.createElement('div');
    card.className = 'sh-card';
    card.style.setProperty('--sh', p.colour);
    const head = document.createElement('header');
    const h = document.createElement('h2');
    h.textContent = p.title;
    const s = document.createElement('p');
    s.textContent = p.sub;
    head.append(h, s);
    const list = document.createElement('div');
    list.className = 'sh-list';
    this.rows = p.items.map((it, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.i = String(i);
      const n = document.createElement('i');
      n.textContent = String(i + 1);
      const name = document.createElement('span');
      name.textContent = it.name;
      if (it.note) {
        const sm = document.createElement('small');
        sm.textContent = it.note;
        name.appendChild(sm);
      }
      const price = document.createElement('b');
      price.textContent = it.price ? `₹${it.price}` : '';
      b.append(n, name, price);
      list.appendChild(b);
      return b;
    });
    const foot = document.createElement('footer');
    this.foot = document.createElement('span');
    const bye = document.createElement('button');
    bye.type = 'button';
    bye.dataset.close = '';
    bye.textContent = p.close;
    if (!input.isTouch) {
      const k = document.createElement('kbd');
      k.textContent = 'E';
      bye.appendChild(k);
    }
    foot.append(this.foot, bye);
    card.append(head, list, foot);
    this.el.replaceChildren(card);
    this.refresh();
    this.el.hidden = false;
    this.rows[0]?.focus({ preventScroll: true });
    this.game.events.emitAny('sfx', { name: 'paper', volume: 0.6 });
  }

  close(): void {
    if (!this.page) return;
    this.page = null;
    this.el.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const input = this.game.input;
    input.uiCapture = false;
    input.consume('interact');
    if (this.relock && !input.isTouch) input.requestLock();
  }

  /** The nth row, as if it had been clicked. */
  choose(i: number): void {
    const p = this.page;
    const it = p?.items[i];
    if (!p || !it) return;
    if (!p.stay) this.close();
    p.pick(it);
    if (this.page === p) this.refresh();
  }

  private refresh(): void {
    const p = this.page;
    if (!p) return;
    p.items.forEach((it, i) => {
      const m = p.mark?.(it) ?? null;
      this.rows[i].classList.toggle('done', !!m);
      this.rows[i].dataset.mark = m ?? '';
    });
    if (this.foot) this.foot.textContent = p.foot?.() ?? '';
  }

  private key(e: KeyboardEvent): void {
    if (!this.page || e.metaKey || e.ctrlKey || e.altKey) return;
    const at = this.rows.indexOf(document.activeElement as HTMLButtonElement);
    const go = (d: number) => this.rows[(Math.max(0, at) + d + this.rows.length) % this.rows.length]?.focus();
    if (e.code === 'KeyE' || e.code === 'Escape') {
      if (!e.repeat) this.close();
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') go(1);
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') go(-1);
    else if (/^(Digit|Numpad)[1-9]$/.test(e.code)) this.choose(Number(e.code.slice(-1)) - 1);
    else if ((e.code === 'Enter' || e.code === 'Space') && at >= 0) {
      if (!e.repeat) this.choose(at);
    } else if (e.code === 'Tab') return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}
