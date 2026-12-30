// Title screen over the running game. The first press unlocks audio and the pointer.
// The first time it also asks for a first name and a batch (./idcard.ts); both may be left empty or skipped.
import type { Game } from '../../core/game';
import { html, icon, $ } from './dom';
import { fields, loadProfile, readFields, saveProfile } from './idcard';
import { controls, DISCLAIMER } from './menu';
import type { Shell } from './shell';

export class StartScreen {
  readonly el: HTMLElement;
  private go: HTMLButtonElement;
  private asks: boolean;
  /** the tallest the window has been at each width: what is missing now is the on-screen keyboard */
  private tall = new Map<number, number>();

  constructor(
    private game: Game,
    private shell: Shell,
    seen: number,
    total: number,
    /** `card`: a name or a batch was given just now */
    private done: (returning: boolean, card: boolean) => void,
  ) {
    const back = game.save.get<boolean>('played', false);
    this.asks = !loadProfile(game);
    this.el = html(`<section class="bu-start${back ? ' back' : ''}${this.asks ? ' asks' : ''}" aria-label="Back to BITS Goa"><div class="bu-st-col">
      <div class="bu-st-board"><h1><span>Back to</span> <span>BITS Goa<small class="bu-st-tag">unofficial</small></span></h1></div>
      <p class="bu-st-line">${back ? (seen ? `Welcome back! ${total} mein se ${seen} jagah dekh li hain.` : 'Welcome back! Campus wahi hai, bas tum bade ho gaye.') : 'Apne campus mein phir se ghoomo: hostel, mess, LT, lawns, sab wahin hai.'}</p>
      <form class="bu-st-form" novalidate><div class="bu-st-go"><button type="submit" class="bu-btn big" data-go>${icon('play')}${back ? 'Resume' : 'Enter campus'}</button>${this.asks ? '<button type="button" class="bu-btn big alt" data-skip>Skip</button>' : ''}</div></form>
      ${back ? `<details class="bu-st-more"><summary>Show controls</summary><div></div></details>` : '<div class="bu-st-keys"></div>'}
      <p class="bu-fine">${DISCLAIMER} Map data © OpenStreetMap contributors.</p></div></section>`);
    this.fill();
    const form = $<HTMLFormElement>(this.el, 'form');
    if (this.asks) form.prepend(fields(game, null));
    this.go = $<HTMLButtonElement>(this.el, '[data-go]');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.begin(false);
    });
    this.el.querySelector('[data-skip]')?.addEventListener('click', () => this.begin(true));
    shell.root.appendChild(this.el);
    game.input.uiCapture = true;
    // with a keyboard the name can be typed at once; on a phone that would throw the on-screen keyboard open
    (this.asks && !shell.touch ? $(this.el, '.bu-who input') : this.go).focus({ preventScroll: true });
    if (this.asks) {
      window.visualViewport?.addEventListener('resize', this.keyboard);
      window.visualViewport?.addEventListener('scroll', this.keyboard);
      window.addEventListener('resize', this.keyboard);
      this.keyboard();
    }
  }

  /** Called again when the first touch turns the touch controls on. */
  fill(): void {
    $(this.el, '.bu-st-keys, .bu-st-more > div').innerHTML = controls(this.shell.touch, false, true);
  }

  /** While a phone's keyboard is open the title keeps to what is left of the screen: the fields and the buttons. */
  private keyboard = (): void => {
    const vv = window.visualViewport;
    const h = Math.min(window.innerHeight, vv ? vv.height * vv.scale : Infinity);
    const full = Math.max(h, window.innerHeight, this.tall.get(window.innerWidth) ?? 0);
    this.tall.set(window.innerWidth, full);
    const open = this.el.querySelector('.bu-who')?.contains(document.activeElement) === true && full - h > 110;
    this.el.classList.toggle('typing', open);
    const s = this.el.style;
    s.top = open && vv ? `${vv.offsetTop}px` : '';
    s.height = open ? `${h}px` : '';
    s.bottom = open ? 'auto' : '';
  };

  private begin(skip: boolean): void {
    const g = this.game;
    if (this.go.disabled) return;
    this.go.disabled = true;
    const returning = g.save.get<boolean>('played', false);
    let card = false;
    if (this.asks) {
      const v = skip ? { name: '', batch: '' } : readFields(this.el);
      const p = saveProfile(g, v.name, v.batch);
      card = !!p.name || p.batch !== null;
      window.visualViewport?.removeEventListener('resize', this.keyboard);
      window.visualViewport?.removeEventListener('scroll', this.keyboard);
      window.removeEventListener('resize', this.keyboard);
    }
    g.save.set('played', true);
    g.input.uiCapture = false;
    this.el.classList.add('out');
    setTimeout(() => this.el.remove(), 520);
    if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    if (!this.shell.touch) g.input.requestLock();
    this.done(returning, card);
  }
}
