// Touch controls, kept to what walking around needs: a floating stick under the left thumb (push it to the
// edge to run), look-drag everywhere else, Jump, and ONE context button that is there only when there is
// something to do and says what ("Open the door"). Bell, brake and get-off appear only while riding.
import type { Action } from '../../core/input';
import type { Game } from '../../core/game';
import { esc, html, icon, $ } from './dom';
import type { Shell } from './shell';

const FULL = 56; // px of thumb travel from the centre to the edge
const DEAD = 6;
/** share of the travel that walks; beyond it the player runs */
const RUN_AT = 0.7;

export class TouchControls {
  readonly el: HTMLElement;
  private stick: HTMLElement;
  private knob: HTMLElement;
  private ctx: HTMLButtonElement;
  private ctxText: HTMLElement;
  private sid = -1;
  private ox = 0;
  private oy = 0;
  private look = new Map<number, { x: number; y: number }>();
  private spread = 0;
  private running = false;
  private slow = 0;
  private wasFree = true;
  private seated = false;
  /** first-time tips still to be learnt: gone for good once the control has been used */
  private tips: { move: boolean; look: boolean };
  private lookSeen = 0;

  constructor(
    private game: Game,
    private shell: Shell,
  ) {
    const b = (cls: string, act: string, ic: string, label: string) => `<button type="button" class="bu-tb ${cls}" data-act="${act}" aria-label="${label}">${icon(ic)}<span>${label}</span></button>`;
    this.el = html(`<div class="bu-touch"><div class="bu-tz look"></div><div class="bu-tz move"></div>
      <div class="bu-stick"><i></i></div><div class="bu-stick-rest"><i></i></div>
      <div class="bu-tip move">Drag to walk<small>push further to run</small></div><div class="bu-tip look">Drag to<br />look around</div>
      <div class="bu-tbs">${b('jump', 'jump', 'jump', 'Jump')}
        ${b('cyc brake', 'brake', 'brake', 'Brake')}${b('cyc bell', 'bell', 'bell', 'Bell')}${b('cyc off', 'mount', 'cycle', 'Get off')}
        <button type="button" class="bu-ctx" data-act="interact" hidden>${icon('hand')}<span></span></button></div></div>`);
    this.stick = $(this.el, '.bu-stick');
    this.knob = $(this.stick, 'i');
    this.ctx = $<HTMLButtonElement>(this.el, '.bu-ctx');
    this.ctxText = $(this.ctx, 'span');
    shell.root.prepend(this.el);
    const inp = game.input;
    const seen = game.save.get<{ move?: boolean; look?: boolean }>('tips', {});
    this.tips = { move: !seen.move, look: !seen.look };
    this.el.classList.toggle('tip-move', this.tips.move);
    this.el.classList.toggle('tip-look', this.tips.look);

    const move = $(this.el, '.move');
    move.addEventListener('pointerdown', (e) => {
      if (this.sid >= 0) return;
      e.preventDefault();
      move.setPointerCapture(e.pointerId);
      this.sid = e.pointerId;
      this.ox = e.clientX;
      this.oy = e.clientY;
      this.stick.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
      this.el.classList.add('steering');
      this.knob.style.transform = '';
    });
    move.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.sid) return;
      let dx = e.clientX - this.ox;
      let dy = e.clientY - this.oy;
      let len = Math.hypot(dx, dy);
      if (len > FULL) {
        // the base follows a thumb that wanders off
        this.ox += (dx * (len - FULL)) / len;
        this.oy += (dy * (len - FULL)) / len;
        this.stick.style.transform = `translate(${this.ox}px,${this.oy}px)`;
        dx *= FULL / len;
        dy *= FULL / len;
        len = FULL;
      }
      this.knob.style.transform = `translate(${dx}px,${dy}px)`;
      // inside 70 % of the travel: a walk, slower near the centre. Beyond it: a run, flat out.
      const walkEnd = FULL * RUN_AT;
      const run = len >= walkEnd;
      const amount = len < DEAD ? 0 : run ? 1 : (len - DEAD) / (walkEnd - DEAD);
      const k = len > 0 ? amount / len : 0;
      inp.setStick(dx * k, -dy * k);
      this.setRun(run);
      if (amount > 0.5 && this.tips.move) this.learnt('move');
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.sid) this.release();
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) move.addEventListener(t, end);

    const look = $(this.el, '.look');
    look.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      look.setPointerCapture(e.pointerId);
      this.look.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.spread = 0;
    });
    look.addEventListener('pointermove', (e) => {
      const p = this.look.get(e.pointerId);
      if (!p || inp.uiCapture) return;
      const k = 0.0055 * shell.settings.sensitivity;
      if (this.look.size === 1) {
        inp.addLook((e.clientX - p.x) * k, (e.clientY - p.y) * k);
        if (this.tips.look && (this.lookSeen += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y)) > 60) this.learnt('look');
      }
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.look.size === 2) {
        const [a, c] = [...this.look.values()];
        const d = Math.hypot(a.x - c.x, a.y - c.y);
        if (this.spread) inp.zoom += (this.spread - d) * 0.045;
        this.spread = d;
      }
    });
    const lookEnd = (e: PointerEvent) => {
      this.look.delete(e.pointerId);
      this.spread = 0;
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) look.addEventListener(t, lookEnd);

    // The buttons act when the finger goes DOWN, so a menu may be open before it is lifted, and the browser then
    // sends the click of that same tap to whatever has come up under the finger (it shut the menu or bought
    // something). One press, one action: that click goes nowhere.
    let pressed: HTMLElement | null = null;
    window.addEventListener('pointerdown', () => (pressed = null), true);
    window.addEventListener(
      'click',
      (e) => {
        const from = pressed;
        pressed = null;
        if (!from || e.detail === 0 || from.contains(e.target as Node)) return;
        e.stopImmediatePropagation();
        e.preventDefault();
      },
      true,
    );
    this.el.querySelectorAll<HTMLElement>('[data-act]').forEach((btn) => {
      const act = btn.dataset.act as Action;
      const hold = act === 'jump' || act === 'brake' || act === 'bell';
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pressed = btn;
        btn.classList.add('down');
        if (hold) inp.setVirtual(act, true);
        else inp.press(act);
        navigator.vibrate?.(8);
      });
      for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const)
        btn.addEventListener(t, () => {
          btn.classList.remove('down');
          if (hold) inp.setVirtual(act, false);
        });
      // keyboards and switch devices reach the buttons through click
      btn.addEventListener('click', (e) => {
        if (e.detail === 0) inp.press(act);
      });
    });
    // no browser gestures over the game: long-press menu, text selection, double-tap zoom, page pinch
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const t of ['gesturestart', 'gesturechange', 'dblclick', 'selectstart'] as const) document.addEventListener(t, (e) => e.preventDefault());
    window.addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => this.release());
    game.events.on('mount', (m) => this.el.classList.toggle('riding', m.vehicle === 'cycle'));

    // the prompt of the moment ("Open the door"), sent by the core overlay (src/ui/hud.ts) on a touch screen
    game.events.onAny('touchAction', (a: { label: string | null }) => this.setAction(a?.label ?? null));
  }

  /** The context button: there only while there is something to do, and it says what. */
  private setAction(label: string | null): void {
    this.el.classList.toggle('has-ctx', !!label);
    if (!label) {
      this.ctx.hidden = true;
      this.ctx.classList.remove('down');
      return;
    }
    // the label is the prompt's own text; markup inside it (a price in bold) is dropped
    const plain = label.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (this.ctxText.textContent !== plain) this.ctxText.innerHTML = esc(plain);
    this.ctx.setAttribute('aria-label', plain);
    this.ctx.hidden = false;
  }

  private setRun(on: boolean): void {
    if (on === this.running) return;
    this.running = on;
    this.game.input.setVirtual('run', on);
    this.el.classList.toggle('running', on);
  }

  private learnt(which: 'move' | 'look'): void {
    this.tips[which] = false;
    this.el.classList.remove(`tip-${which}`);
    this.game.save.set('tips', { move: !this.tips.move, look: !this.tips.look });
  }

  private release(): void {
    this.sid = -1;
    this.look.clear();
    this.game.input.setStick(0, 0);
    this.setRun(false);
    this.el.classList.remove('steering');
    for (const a of ['jump', 'brake', 'bell'] as const) this.game.input.setVirtual(a, false);
  }

  update(dt: number): void {
    if (!this.shell.touch) return;
    const free = !this.game.input.uiCapture;
    if (free !== this.wasFree) {
      this.wasFree = free;
      if (!free) this.release();
      this.el.classList.toggle('away', !free);
    }
    // every seat lets go on a jump: while sitting the button says so, instead of leaving the player to find out
    const seated = this.game.player.mode === 'seated';
    if (seated !== this.seated) {
      this.seated = seated;
      const jump = $(this.el, '.jump');
      const label = seated ? 'Get up' : 'Jump';
      $(jump, 'span').textContent = label;
      jump.setAttribute('aria-label', label);
    }
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 1;
      document.body.classList.toggle('bu-no-phone', !this.shell.hasPhone);
    }
  }
}
