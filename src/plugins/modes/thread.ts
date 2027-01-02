// The first ten minutes: three or four gentle goals after waking up, one at a time, each pointing the guide
// arrow and ending with a small celebration. It never blocks anything and can be dropped at any moment.
import type { Game } from '../../core/game';
import { html, icon, setText, $ } from '../ui/dom';
import { confetti, FLAG, toastCard } from './screens';
import type { Store } from './store';

interface Step {
  id: string;
  title: string;
  text: string;
  /** the same hint for a touch screen, where there are no keys */
  touch?: string;
  /** a named place to walk to: the guide arrow points there and arriving ends the step */
  place?: string;
  /** a service that must exist for the step to make sense */
  needs?: string;
  cheer: string;
}

const STEPS: Step[] = [
  { id: 'chai', title: 'Gaza pe chai', text: 'Neend abhi udi nahi. Arrow ke peeche chalo, chai Gaza pe milegi.', place: 'gaza', cheer: 'Gaza aa gaya. Counter pe jaake bolo: "Bhaiya, ek chai."' },
  { id: 'library', title: 'Library dhoondho', text: 'Compre door hai, par raasta toh pata hona chahiye.', place: 'library', cheer: 'Yeh rahi Lib. AC ke neeche wali seat yaad rakhna.' },
  { id: 'call', needs: 'friends', title: 'Kisi dost ko bulao', text: 'P dabao, phone nikalo aur kisi wingie ko call karo.', touch: 'Phone wala button dabao aur kisi wingie ko call karo.', cheer: 'Dost nikal pada. Ab jahan jaoge, saath chalega.' },
  { id: 'postcard', title: 'Ek postcard banao', text: 'C dabao, aur photo mode mein "Postcard banao".', touch: 'Camera wala button dabao, phir "Postcard banao".', cheer: 'Pehla postcard taiyaar. Kisi purane dost ko bhej do.' },
];

export class Thread {
  private el: HTMLElement;
  private kicker: HTMLElement;
  private title: HTMLElement;
  private text: HTMLElement;
  /** the step on screen (-1 = none) */
  private shown = -1;
  private delay = 7;
  private poll = 0;

  constructor(
    private game: Game,
    private store: Store,
    private root: HTMLElement,
  ) {
    this.el = html(`<div class="md-goal" hidden><small></small><button type="button" aria-label="Skip these goals">${icon('close')}</button><b></b><em></em></div>`);
    this.kicker = $(this.el, 'small');
    this.title = $(this.el, 'b');
    this.text = $(this.el, 'em');
    root.appendChild(this.el);
    $(this.el, 'button').addEventListener('click', () => this.skip());
    game.events.onAny('foodOrdered', (e: { joint?: string }) => {
      if (e?.joint === 'gaza') this.complete('chai');
    });
    game.events.on('callFriend', () => this.complete('call'));
  }

  private steps(): Step[] {
    return STEPS.filter((s) => !s.needs || this.game.services.has(s.needs));
  }

  private current(): Step | null {
    const i = this.store.data.thread;
    return i >= 0 ? (this.steps()[i] ?? null) : null;
  }

  /** The goal in progress, for the challenges panel (null when the thread is over). */
  label(): string | null {
    const s = this.shown >= 0 ? this.current() : null;
    return s ? s.title : null;
  }

  private hide(): void {
    this.el.hidden = true;
    this.shown = -1;
    document.body.classList.remove('md-goal-on');
  }

  /** Drop the whole thread. */
  skip(): void {
    const s = this.current();
    if (!s) return;
    this.store.data.thread = -1;
    this.store.save();
    this.hide();
    if (s.place) this.game.events.emit('guide', { placeId: null });
    this.game.events.emit('toast', { text: 'Theek hai, apne hisaab se ghoomo. Campus tumhara hai.', kind: 'info' });
  }

  /** After "Yaadein mitao": start again from the first goal. */
  restart(): void {
    this.hide();
    this.delay = 6;
  }

  /** Something the current goal was waiting for has happened. */
  complete(id: string): void {
    const s = this.current();
    if (!s || s.id !== id || this.shown !== this.store.data.thread) return;
    const all = this.steps();
    const n = this.store.data.thread + 1;
    const last = n >= all.length;
    this.store.data.thread = last ? -1 : n;
    this.store.save();
    this.hide();
    this.delay = 7;
    confetti(this.root, 22);
    this.game.events.emitAny('sfx', { name: 'discover', volume: 0.5 });
    toastCard({ kicker: `Pehla din · ${n}/${all.length}`, title: s.title, text: s.cheer, icon: icon('check'), color: '#17694a', ms: 5600 });
    if (last) {
      setTimeout(() => {
        toastCard({ kicker: 'Pehla din poora', title: 'Ab campus tumhara hai', text: 'Neeli roshni story ke missions hain. Chamakti cheezein yaadein. Baaki sab tumhe yaad hai.', icon: FLAG, color: '#c9603f', ms: 7000 });
        this.game.events.emitAny('keepsake', { id: 'modes:firstday', title: 'Pehla din', text: 'Chai, Lib, ek dost aur ek postcard. Campus wapas apna lagne laga.' });
      }, 6200);
    }
  }

  private present(): void {
    const s = this.current();
    if (!s) return;
    const all = this.steps();
    const touch = document.body.classList.contains('bu-istouch');
    setText(this.kicker, `Pehla din · ${this.store.data.thread + 1}/${all.length}`);
    setText(this.title, s.title);
    setText(this.text, touch && s.touch ? s.touch : s.text);
    this.el.hidden = false;
    // restart the slide-in
    this.el.style.animation = 'none';
    void this.el.offsetWidth;
    this.el.style.animation = '';
    this.shown = this.store.data.thread;
    document.body.classList.add('md-goal-on');
    if (s.place) this.game.events.emit('guide', { placeId: s.place });
    this.game.events.emitAny('sfx', { name: 'ui_open', volume: 0.4 });
  }

  /** `busy` = a challenge is running or the player is not free to walk yet (the wake-up scene). */
  update(dt: number, busy: boolean): void {
    if (this.store.data.thread < 0) return;
    if (busy || !this.root.classList.contains('playing')) return;
    if (this.shown !== this.store.data.thread) {
      this.delay -= dt;
      if (this.delay <= 0) this.present();
      return;
    }
    this.poll -= dt;
    if (this.poll > 0) return;
    this.poll = 0.3;
    const s = this.current();
    if (!s?.place) return;
    const g = this.game;
    if (g.places.current?.id === s.place) return this.complete(s.id);
    const pl = g.places.get(s.place);
    if (!pl) return;
    const p = g.player.body.position;
    if (Math.hypot((pl.door?.x ?? pl.x) - p.x, (pl.door?.z ?? pl.z) - p.z) < 9) this.complete(s.id);
  }
}
