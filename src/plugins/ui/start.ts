// Title screen over the running game. The first press unlocks audio and the pointer.
import type { Game } from '../../core/game';
import { html, icon, $ } from './dom';
import { controls, DISCLAIMER } from './menu';
import type { Shell } from './shell';

export class StartScreen {
  readonly el: HTMLElement;
  private go: HTMLButtonElement;

  constructor(
    private game: Game,
    private shell: Shell,
    seen: number,
    total: number,
    private done: (returning: boolean) => void,
  ) {
    const back = game.save.get<boolean>('played', false);
    this.el = html(`<section class="bu-start${back ? ' back' : ''}" aria-label="BITS Goa Ride"><div class="bu-st-col">
      <div class="bu-st-board"><h1><span>BITS Goa</span> <span>Ride<small class="bu-st-tag">unofficial</small></span></h1></div>
      <p class="bu-st-line">${back ? (seen ? `Welcome back! ${total} mein se ${seen} jagah dekh li hain.` : 'Welcome back! Campus wahi hai, bas tum bade ho gaye.') : 'Apne campus mein phir se ghoomo: hostel, mess, LT, lawns, sab wahin hai.'}</p>
      <button type="button" class="bu-btn big" data-go>${icon('play')}${back ? 'Resume' : 'Enter campus'}</button>
      ${back ? `<details class="bu-st-more"><summary>Show controls</summary><div></div></details>` : '<div class="bu-st-keys"></div>'}
      <p class="bu-fine">${DISCLAIMER} Map data © OpenStreetMap contributors.</p></div></section>`);
    this.fill();
    this.go = $<HTMLButtonElement>(this.el, '[data-go]');
    this.go.addEventListener('click', () => this.begin());
    shell.root.appendChild(this.el);
    game.input.uiCapture = true;
    this.go.focus({ preventScroll: true });
  }

  /** Called again when the first touch turns the touch controls on. */
  fill(): void {
    $(this.el, '.bu-st-keys, .bu-st-more > div').innerHTML = controls(this.shell.touch, false, true);
  }

  private begin(): void {
    const g = this.game;
    const returning = g.save.get<boolean>('played', false);
    this.go.disabled = true;
    g.save.set('played', true);
    g.input.uiCapture = false;
    this.el.classList.add('out');
    setTimeout(() => this.el.remove(), 520);
    this.go.blur();
    if (!this.shell.touch) g.input.requestLock();
    this.done(returning);
  }
}
