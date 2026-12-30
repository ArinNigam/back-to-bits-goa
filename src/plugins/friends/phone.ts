import type { Game } from '../../core/game';
import type { Friends } from '../friends.plugin';
import { clock12, esc, html, icon, setText } from '../ui/dom';
import { timeKey } from '../npc/lines';
import type { Contact } from './banter';
import type { Buddy } from './walk';
import { portrait, receiver, sunset } from './art';
import './phone.css';

// Minutes after midnight, sender, text. Keep the tail of yesterday's thread at midnight.
const chat: [number, string, string][] = [
  [12, 'Dhruv', 'Koi jaag raha hai?'], [13, 'Kabir', 'Maggi ki baat hai toh haan.'],
  [114, 'Meher', 'Lawns pe aa jao, taare dikh rahe hain.'],
  [460, 'Tanvi', '8 ki tut LT-2 mein hai!'], [479, 'Rocky', 'Bas nikal raha hoon.'],
  [482, 'Meher', 'Pehle uth toh ja.'], [742, 'Kabir', 'Mess mein aaj sweet kya hai?'],
  [745, 'Tanvi', 'Pehle meri dabbi wapas kar.'], [923, 'Rocky', '5 baje football. Ek keeper kam hai.'],
  [990, 'Dhruv', 'Meri chappal goalpost mat banana iss baar.'],
  [1068, 'Meher', 'Sunset ke liye lawns?'], [1070, 'Kabir', 'Gaza se palti pav laaun?'],
  [1215, 'Tanvi', 'Kal ke quiz ka portion bhej diya.'], [1217, 'Rocky', 'KAL QUIZ HAI?'],
  [1381, 'Dhruv', 'ANC?'], [1382, 'Kabir', 'Line mein hoon. Kitne dose?'],
];

export class Phone {
  private root = html(`<div class="wing" hidden><section role="dialog" aria-modal="true" aria-label="Phone">
    <header><div class="wing-bar"><time></time><i></i><svg width="45" height="12" viewBox="0 0 45 12" fill="currentColor" aria-hidden="true">
      <path d="M0 11V8h3v3m2 0V6h3v5m2 0V4h3v7m2 0V1h3v10M27 3h12v6H27zM43 4v4h2V4"/>
      <rect x="24.5" y=".5" width="18" height="11" rx="2" fill="none" stroke="currentColor"/></svg></div>
      ${sunset}<h2></h2><small></small><button data-act="close" aria-label="Close phone">${icon('close')}</button>
    </header><main></main><footer>
      <button data-act="list"><svg viewBox="0 0 24 24"><circle cx="10" cy="7" r="4"/><path d="M2 21v-2a8 6 0 0 1 16 0v2M17 4q7 4 0 7m2 3q4 2 3 7"/></svg>Friends</button>
      <button data-act="messages"><svg viewBox="0 0 24 24"><path d="M3 6q0-3 3-3h12q3 0 3 3v9q0 3-3 3h-8l-6 4v-4q-1 0-1-3zM8 9h8m-8 4h5"/></svg>Messages</button>
    </footer></section></div>`);
  private main = this.root.querySelector('main')!;
  private screen = '';
  private relock = false;
  private minute = -1;
  private refresh = 0;
  private selected = '';
  private unread = -1;

  constructor(private game: Game, private friends: Friends) {
    game.ui.append(this.root);
    this.root.addEventListener('click', e => {
      const el = e.target as HTMLElement;
      if (el === this.root) return this.close();
      const button = el.closest('button');
      if (button) this.action(button.dataset.act!, button.dataset.id);
    });
    this.root.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (this.screen !== 'call') {
          if (e.key === 'ArrowRight') this.messages();
          else this.list();
        }
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const step = e.key === 'ArrowUp' ? -1 : 1;
        if (this.screen === 'messages') this.main.scrollBy(0, 66 * step);
        else {
          const buttons = [...this.main.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
          const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
          buttons[(i + step + buttons.length) % buttons.length]?.focus();
        }
      } else return;
      e.stopPropagation();
      e.preventDefault();
    });
  }

  get isOpen() { return !this.root.hidden; }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  private capture() {
    if (this.isOpen) return true;
    const g = this.game;
    if (g.input.uiCapture || g.paused) return false;
    this.relock = g.input.pointerLocked;
    g.input.uiCapture = true;
    g.input.exitLock();
    this.root.hidden = false;
    this.minute = -1;
    g.events.emit('phone', { open: true });
    return true;
  }

  open() {
    if (!this.capture()) return;
    if (this.friends.calling) this.showCall(this.friends.calling);
    else this.list();
  }

  close() {
    if (!this.isOpen) return;
    const g = this.game;
    this.root.hidden = true;
    this.screen = '';
    g.input.uiCapture = false;
    if (this.relock && !g.input.isTouch) g.input.requestLock();
    g.events.emit('phone', { open: false });
  }

  private render(screen: string, title: string, sub: string, content: string) {
    this.screen = screen;
    this.root.dataset.screen = screen;
    this.root.querySelector('h2')!.textContent = title;
    this.root.querySelector('small')!.textContent = sub;
    this.main.innerHTML = content;
    this.main.scrollTop = 0;
    this.root.querySelector('footer')!.hidden = screen === 'call';
    for (const btn of this.root.querySelectorAll<HTMLButtonElement>('footer button')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.act === screen));
    }
    const focus = this.main.querySelector('button:not(:disabled)') ?? this.root.querySelector('[data-act=messages]');
    (focus as HTMLElement)?.focus({ preventScroll: true });
  }

  private list() {
    this.render('list', 'Wingmates', '', this.friends.contacts.map(f =>
      `<button class="wing-row" data-act="pick" data-id="${esc(f.id)}">${portrait(f)}<span><b>${esc(f.name)}</b><span></span></span><i></i></button>`
    ).join(''));
    this.status();
  }

  private status() {
    const friends = this.friends;
    setText(this.root.querySelector('small')!, friends.count + ' / 3 saath mein');
    const k = ['late', 'morning', 'noon', 'evening', 'night'].indexOf(timeKey(this.game.env.hours));
    for (const row of this.main.querySelectorAll<HTMLButtonElement>('.wing-row')) {
      const id = row.dataset.id!, f = friends.contacts.find(c => c.id === id)!;
      const b = friends.get(id);
      const state = b?.state ?? 'free';
      if (row.dataset.state !== state) {
        row.dataset.state = state;
        row.querySelector('i')!.innerHTML = b ? icon(state === 'following' ? 'check' : state === 'waiting' ? 'pin' : 'run') : receiver;
      }
      const distance = b ? Math.round(b.position.distanceTo(this.game.player.body.position)) + ' m' : '';
      const sub = state === 'coming' ? f.coming + ' · ' + distance : state === 'following' ? 'Saath mein' :
        state === 'waiting' ? 'Intezaar mein · ' + distance : state === 'leaving' ? 'Hostel ki taraf' : f.status[k];
      setText(row.querySelector('span span')!, sub);
    }
  }

  private messages() {
    const minute = Math.floor(this.game.env.hours * 60);
    const lines = chat.filter(([at]) => at <= minute);
    const prior = lines.length < 3 ? chat.slice(lines.length - 3) : [];
    const bubble = ([at, name, text]: typeof chat[number]) =>
      `<article><time>${clock12(at / 60)}</time><b>${name}</b><div>${text}</div></article>`;
    this.render('messages', 'Wing chat', '6 members', prior.map(bubble).join('') + '<div class="wing-day">Aaj</div>' + lines.map(bubble).join(''));
    this.main.scrollTop = this.main.scrollHeight;
    this.unread = lines.length;
  }

  showCall(f: Contact) {
    if (!this.isOpen) return;
    const picked = this.friends.answer;
    this.render('call', picked ? 'Connected' : 'Calling…', picked && this.friends.get(f.id) ? f.coming : '', `<div class="wing-call" aria-live="polite">
      ${portrait(f)}<strong>${esc(f.name)}</strong><div>${picked ? esc(picked) : 'Tring tring…'}</div>
      <button data-act="close">${picked ? 'OK' : 'Put phone away'}</button></div>`);
  }

  finishCall() { if (this.screen === 'call') this.close(); }

  talk(b: Buddy, line = '') {
    if (!this.capture()) return;
    this.selected = b.id;
    const options = b.state === 'coming' ? '' : `<button data-act="follow">${icon('run')}Follow me</button>
      <button data-act="wait" ${b.state === 'waiting' ? 'disabled' : ''}>${icon('pin')}Wait here</button>`;
    this.render('talk', b.name, '', `<div class="wing-talk">${portrait(b.data)}
      <div>${esc(line || b.data.about)}</div>${options}<button data-act="home">${icon('home')}Send home</button></div>`);
  }

  private action(act: string, id?: string) {
    const f = this.friends;
    if (act === 'list') return this.list();
    if (act === 'messages') return this.messages();
    if (act === 'pick' && id) {
      const b = f.get(id);
      if (b && b.state !== 'leaving') return this.talk(b);
      if (!f.call(id)) setText(this.root.querySelector('small')!, b ? 'Abhi nikla hai!' : 'Pehle kisi ko bye bol!');
      this.refresh = this.game.elapsed + 2;
      return;
    }
    if (act === 'wait') f.wait(this.selected);
    if (act === 'follow') f.follow(this.selected);
    if (act === 'home') f.sendHome(this.selected);
    this.close();
  }

  update() {
    const g = this.game;
    if (this.isOpen && g.input.consume('pause')) return this.close();
    if (g.input.consume('phone')) this.toggle();
    if (!this.isOpen) return;
    const minute = Math.floor(g.env.hours * 60);
    if (minute !== this.minute) {
      this.minute = minute;
      setText(this.root.querySelector('time')!, clock12(g.env.hours));
      if (this.screen === 'messages' && chat.filter(([at]) => at <= minute).length !== this.unread) this.messages();
    }
    if (this.screen === 'list' && this.refresh <= g.elapsed) {
      this.refresh = g.elapsed + .5;
      this.status();
    }
  }
}
