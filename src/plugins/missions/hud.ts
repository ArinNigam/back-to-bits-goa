// What a mission draws on the screen: the objective board, the scene's black bars and Skip button, title cards,
// questions with buttons, the host of a mini-game, and the "Mission passed / failed" cards.
import type { Game } from '../../core/game';
import { $, esc, html, setText } from '../ui/dom';
import './missions.css';

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Hud {
  private board: HTMLElement;
  private kicker: HTMLElement;
  private obj: HTMLElement;
  private sub: HTMLElement;
  private time: HTMLElement;
  private dist: HTMLElement;
  private meterBox: HTMLElement;
  private meterBar: HTMLElement;
  private meterLabel: HTMLElement;
  private bars: HTMLElement;
  private black: HTMLElement;
  private cardEl: HTMLElement;
  private hostEl: HTMLElement;
  private flash: HTMLElement;
  private result: HTMLElement;
  private choiceEl: HTMLElement | null = null;
  private onSkip: (() => void) | null = null;
  private onKey: ((e: KeyboardEvent) => void) | null = null;
  private shownDist = -1;
  private shownTime = '';

  constructor(
    private game: Game,
    private root: HTMLElement,
  ) {
    this.board = html(`<div class="ms-hud bu-board" hidden role="status"><small></small><b></b><em></em>
      <div class="ms-hud-r"><span class="ms-time" hidden></span><span class="ms-dist" hidden></span></div>
      <div class="ms-meter" hidden><span></span><i><em></em></i></div></div>`);
    this.kicker = $(this.board, 'small');
    this.obj = $(this.board, 'b');
    this.sub = $(this.board, ':scope > em');
    this.time = $(this.board, '.ms-time');
    this.dist = $(this.board, '.ms-dist');
    this.meterBox = $(this.board, '.ms-meter');
    this.meterBar = $(this.board, '.ms-meter i em');
    this.meterLabel = $(this.board, '.ms-meter span');
    this.bars = html(`<div class="ms-bars" hidden><i></i><i></i><button type="button" class="ms-skip">Skip<kbd>Enter</kbd></button></div>`);
    this.black = html('<div class="ms-black"></div>');
    this.cardEl = html('<div class="ms-card" hidden><small></small><b></b></div>');
    this.hostEl = html('<div class="ms-host" hidden></div>');
    this.flash = html('<div class="ms-flash" hidden><small></small><b></b></div>');
    this.result = html('<div class="ms-result" hidden></div>');
    root.append(this.black, this.bars, this.cardEl, this.board, this.flash, this.hostEl, this.result);
    const skip = $(this.bars, '.ms-skip');
    skip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onSkip?.();
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (this.onKey) this.onKey(e);
      else if (e.code === 'Enter' && !this.bars.hidden && !this.root.dataset.modal) this.onSkip?.();
    });
  }

  // ---- the objective board
  begin(kicker: string): void {
    setText(this.kicker, kicker);
    this.board.hidden = false;
    document.body.classList.add('ms-run');
  }

  end(): void {
    this.board.hidden = true;
    this.result.hidden = true;
    this.result.replaceChildren();
    this.onKey = null;
    document.body.classList.remove('ms-run');
    this.clear();
    this.host(false);
    this.fade(false, 0);
    this.titleCard('', '', false);
  }

  clear(): void {
    this.setObjective('', '');
    this.setTimer(-1);
    this.setMeter('', -1);
    this.setDistance(-1);
  }

  setObjective(text: string, sub: string): void {
    if (this.obj.textContent !== text) {
      setText(this.obj, text);
      if (text) {
        this.board.classList.remove('pop');
        void this.board.offsetWidth;
        this.board.classList.add('pop');
      }
    }
    setText(this.sub, sub);
    this.sub.hidden = !sub;
    this.shownDist = -1;
    this.dist.hidden = true;
  }

  setTimer(sec: number): void {
    const t = sec < 0 ? '' : clock(Math.ceil(sec));
    if (t === this.shownTime) return;
    this.shownTime = t;
    this.time.hidden = !t;
    setText(this.time, t);
    this.time.classList.toggle('low', sec >= 0 && sec <= 10);
  }

  setDistance(m: number): void {
    const r = m < 0 ? -1 : Math.round(m);
    if (r === this.shownDist) return;
    this.shownDist = r;
    this.dist.hidden = r < 0;
    if (r >= 0) setText(this.dist, `${r} m`);
  }

  setMeter(label: string, v: number, danger = false): void {
    const on = v >= 0;
    if (this.meterBox.hidden === on) this.meterBox.hidden = !on;
    if (!on) return;
    setText(this.meterLabel, label);
    this.meterBar.style.transform = `scaleX(${Math.max(0, Math.min(1, v)).toFixed(3)})`;
    this.meterBox.classList.toggle('danger', danger);
  }

  // ---- scenes
  cine(on: boolean, skip: () => void): void {
    this.bars.hidden = !on;
    this.onSkip = on ? skip : null;
    this.board.classList.toggle('cine', on);
  }

  titleCard(small: string, big: string, on: boolean): void {
    this.cardEl.hidden = !on;
    if (on) {
      setText($(this.cardEl, 'small'), small);
      setText($(this.cardEl, 'b'), big);
    }
  }

  fade(black: boolean, secs: number): void {
    this.black.style.transitionDuration = `${secs}s`;
    this.black.classList.toggle('on', black);
  }

  /** "MISSION 3 · Do number" across the bottom for a few seconds, as the play part begins. */
  announce(small: string, big: string): void {
    setText($(this.flash, 'small'), small);
    setText($(this.flash, 'b'), big);
    this.flash.hidden = false;
    this.flash.classList.remove('go');
    void this.flash.offsetWidth;
    this.flash.classList.add('go');
    setTimeout(() => (this.flash.hidden = true), 4200);
  }

  // ---- questions
  choice(o: { who?: string; title: string; text?: string; options: string[] }, pick: (i: number) => void): () => void {
    this.choiceEl?.remove();
    const el = html(`<div class="ms-choice bu-panel" role="dialog" aria-label="${esc(o.title)}">${o.who ? `<small>${esc(o.who)}</small>` : ''}<b>${esc(o.title)}</b>${o.text ? `<p>${esc(o.text)}</p>` : ''}
      <div class="ms-opts">${o.options.map((t, i) => `<button type="button" class="bu-btn alt" data-i="${i}"><kbd>${i + 1}</kbd>${esc(t)}</button>`).join('')}</div></div>`);
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-i]');
      if (b) pick(Number(b.dataset.i));
    });
    this.onKey = (e) => {
      if (this.root.dataset.modal) return;
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (m && Number(m[1]) <= o.options.length) pick(Number(m[1]) - 1);
    };
    this.root.appendChild(el);
    this.choiceEl = el;
    return () => {
      el.remove();
      if (this.choiceEl === el) this.choiceEl = null;
      this.onKey = null;
    };
  }

  host(on: boolean): HTMLElement {
    this.hostEl.hidden = !on;
    if (!on) this.hostEl.replaceChildren();
    return this.hostEl;
  }

  // ---- the end of a mission
  passed(o: { title: string; text: string; respect: number; extra?: string }, done: () => void): void {
    this.showResult(`<div class="ms-res pass"><b>MISSION PASSED</b><span>${esc(o.title)}</span><em>Respect +${o.respect}</em><p>${esc(o.text)}</p>${o.extra ?? ''}
      <div class="ms-res-btns"><button type="button" class="bu-btn big" data-a="ok">Continue<kbd>Enter</kbd></button></div></div>`, { ok: done }, 'ok');
  }

  failed(o: { title: string; text: string }, retry: () => void, quit: () => void): void {
    this.showResult(`<div class="ms-res fail"><b>MISSION FAILED</b><span>${esc(o.title)}</span><p>${esc(o.text)}</p>
      <div class="ms-res-btns"><button type="button" class="bu-btn big" data-a="retry">Retry<kbd>R</kbd></button><button type="button" class="bu-btn alt" data-a="quit">Quit mission</button></div></div>`, { retry, quit }, 'retry');
  }

  private showResult(markup: string, acts: Record<string, () => void>, main: string): void {
    const g = this.game;
    this.result.innerHTML = markup;
    this.result.hidden = false;
    this.board.hidden = true;
    g.input.uiCapture = true;
    g.input.exitLock();
    const go = (a: string): void => {
      if (this.result.hidden || !acts[a]) return;
      this.result.hidden = true;
      this.result.replaceChildren();
      this.onKey = null;
      g.input.uiCapture = false;
      acts[a]();
    };
    this.result.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-a]');
      if (b) go(b.dataset.a!);
    };
    // a moment before the keys count, so a key held from the play part does not dismiss the card
    const from = performance.now() + 700;
    this.onKey = (e) => {
      if (performance.now() < from || this.root.dataset.modal) return;
      if (e.code === 'Enter' || (e.code === 'KeyR' && main === 'retry')) go(main);
    };
  }

  get resultOpen(): boolean {
    return !this.result.hidden;
  }

  /** for tests: press a button of the result card */
  act(a: string): void {
    this.result.querySelector<HTMLElement>(`button[data-a="${a}"]`)?.click();
  }
}
