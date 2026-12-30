// Readable cards (notice boards, menus, timetables) from the untyped `card` event.
import type { Game } from '../../core/game';
import { esc, html, icon, $ } from './dom';
import type { Modal, Shell } from './shell';

interface CardData {
  title: string;
  text?: string;
  kind?: string;
  lines?: string[];
}

/** "Cheese Maggi  40", "Chai ... ₹10", "8:00 - 9:30: Dinner" become two columns when they clearly are two. */
function row(line: string): string {
  const m = /^(.*?)(?:\s*[.…]{2,}\s*|\s*[:|\t]\s+|\s{2,}|\s+[-–]\s+|\s+(?=₹|Rs))(₹?\s?[\w₹:.,/ –-]{1,26})$/.exec(line);
  if (m && m[1].trim()) return `<li><span>${esc(m[1].trim())}</span><i></i><b>${esc(m[2].trim())}</b></li>`;
  return `<li class="one"><span>${esc(line)}</span></li>`;
}

export class Cards implements Modal {
  readonly id = 'card';
  readonly keepLock = true;
  readonly keys = ['interact' as const];
  readonly el: HTMLElement;
  private body: HTMLElement;

  constructor(game: Game, shell: Shell) {
    this.el = html(`<section class="bu-center bu-cardwrap" role="dialog" aria-label="Notice"><div class="bu-card"><div class="bu-card-in"></div><button type="button" class="bu-btn" data-close data-focus>OK<kbd>E</kbd></button></div></section>`);
    this.body = $(this.el, '.bu-card-in');
    const card = $(this.el, '.bu-card');
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el || (e.target as HTMLElement).closest('[data-close]')) shell.close();
    });
    // the pointer may still be locked to the canvas: the wheel scrolls the card, a click closes it
    window.addEventListener(
      'wheel',
      (e) => {
        if (shell.top === this && document.pointerLockElement) this.body.scrollTop += e.deltaY;
      },
      { passive: true },
    );
    window.addEventListener('mousedown', () => {
      if (shell.top === this && document.pointerLockElement) shell.close();
    });
    game.events.onAny('card', (c: CardData) => {
      if (!c?.title && !c?.text) return;
      const kind = ['notice', 'menu', 'place', 'info'].includes(c.kind ?? '') ? c.kind! : 'info';
      card.dataset.kind = kind;
      const head = { notice: 'Notice board', menu: 'Menu', place: 'Jagah', info: 'Read' }[kind]!;
      this.body.innerHTML = `<small class="bu-card-k">${head}</small><h2>${esc(c.title ?? '')}</h2>${c.text ? `<p>${esc(c.text).replace(/\n/g, '<br>')}</p>` : ''}${c.lines?.length ? `<ul>${c.lines.map(row).join('')}</ul>` : ''}`;
      this.body.scrollTop = 0;
      shell.sfx('paper');
      if (shell.top !== this) shell.open('card');
    });
  }
}
