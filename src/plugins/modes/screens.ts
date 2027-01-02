// Everything the modes put on screen: the run tracker, the panel (list of challenges, one challenge's card,
// the result, "my report card"), the page of found things in the album, two tiles in the pause menu and the
// postcard composer inside photo mode. Plain DOM in the interface's own style (ui.css + modes.css).
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Place } from '../../world/places';
import { esc, html, icon, setText, $ } from '../ui/dom';
import { applyByHand } from '../ui/photo';
import type { Modal } from '../ui/shell';
import './modes.css';
import { canShareFile, download, drawCampusCard, drawMedal, drawPostcard, drawResultCard, photoSize, rankFor, share, toBlob, type CardData, type Format } from './art';
import { darshanSet, formatValue, MEDAL_NAME, medalFor, type ChallengeDef, type Outcome, type Runner } from './challenges';
import { captionsFor, ITEMS } from './items';
import { prettyDate, type Store } from './store';

interface UiApi {
  open(id: string, arg?: string): void;
  close(): void;
  addModal?(m: Modal): void;
  photo?: { el: HTMLElement };
}

const svg = (d: string): string => `<svg class="bu-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const SPARK = svg('<path d="M12 3l2.1 6.4L20.5 12l-6.4 2.6L12 21l-2.1-6.4L3.5 12l6.4-2.6z"/>');
export const MEDAL = svg('<path d="M8 3l2.5 6M16 3l-2.5 6"/><circle cx="12" cy="14.5" r="5.5"/><path d="M12 12l.9 1.8 2 .2-1.5 1.4.4 2-1.8-1-1.8 1 .4-2L9.1 14l2-.2z" fill="currentColor" stroke="none"/>');
export const FLAG = svg('<path d="M6 21V4M6 4.5c4-2 6 2 12 0v8c-6 2-8-2-12 0"/>');
const IDCARD = svg('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M10 3.5h4V6h-4z"/><circle cx="8.5" cy="12" r="2"/><path d="M5.5 16.5c.6-1.6 5.4-1.6 6 0M14 11h4M14 14.5h4"/>');
const RETRY = svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4v4.5h4.5"/>');
const STAR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 3.5l2.5 5.6 6 .6-4.5 4.1 1.3 6-5.3-3.1-5.3 3.1 1.3-6L3.5 9.7l6-.6z"/></svg>';
const ITEM_COLOUR = '#c98a12';

export function confetti(root: HTMLElement, n = 28): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = html('<div class="md-confetti"></div>');
  const cols = ['#f4b13e', '#c9603f', '#1f6a4f', '#d62f86', '#fff3da'];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 90 + Math.random() * 210;
    const p = document.createElement('i');
    p.style.cssText = `--x:${Math.round(Math.cos(a) * d)}px;--y:${Math.round(Math.sin(a) * d * 0.8 + 130)}px;--r:${Math.round(Math.random() * 720 - 360)}deg;--c:${cols[i % cols.length]};animation-delay:${(Math.random() * 0.12).toFixed(2)}s`;
    box.appendChild(p);
  }
  root.appendChild(box);
  setTimeout(() => box.remove(), 1700);
}

/** A card among the toasts, in the style of the album's "nayi yaad mili". */
export function toastCard(o: { kicker: string; title: string; text: string; right?: string; color?: string; icon?: string; ms?: number }): void {
  const box = document.querySelector('#ui > .toasts');
  if (!box) return;
  const card = html(`<div class="toast bu-postcard md-found"><span class="bu-stamp" style="--c:${o.color ?? ITEM_COLOUR}">${o.icon ?? SPARK}</span><span class="bu-post-t"><small>${esc(o.kicker)}</small><b>${esc(o.title)}</b><em>${esc(o.text)}</em></span>${o.right ? `<span class="bu-post-n">${o.right}</span>` : ''}</div>`);
  box.querySelectorAll('.md-found').forEach((x) => x.remove());
  box.appendChild(card);
  const ms = o.ms ?? 5200;
  setTimeout(() => card.classList.add('out'), ms);
  setTimeout(() => card.remove(), ms + 500);
}

function fileSlug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'campus';
}

export class Screens {
  /** a picture of the world is about to be taken (true) or has been (false): beacons and glints step out of it */
  onCapture: ((on: boolean) => void) | null = null;
  /** a postcard was saved or shared */
  onPostcard: (() => void) | null = null;
  /** the first-ten-minutes thread, so the panel can show its goal and offer to drop it */
  thread: { label(): string | null; skip(): void } | null = null;
  readonly root: HTMLElement;
  private ui: UiApi;
  private hud: HTMLElement;
  private hudTitle: HTMLElement;
  private hudTime: HTMLElement;
  private hudObj: HTMLElement;
  private hudNext: HTMLElement;
  private hudMeter: HTMLElement;
  private hudBar: HTMLElement;
  private hudLabel: HTMLElement;
  private hudAction: HTMLElement;
  private go: HTMLElement;
  private hudOn = false;
  private wait = 0;
  private goLeft = 0;
  private wasCounting = false;
  private quitAt = -9;
  private panel: HTMLElement;
  private section: HTMLElement;
  private page = 'list';
  private cardFormat: Format = 'post';
  private cardCanvas: HTMLCanvasElement | null = null;
  private portrait: HTMLCanvasElement | null = null;
  private resultTimer = 0;
  // postcard composer
  private pc: HTMLElement | null = null;
  private pcState: { format: Format; photo: HTMLCanvasElement; place: Place | null; lines: string[]; line: number; canvas: HTMLCanvasElement } | null = null;
  private v = new THREE.Vector3();
  /** the plain wall behind the ID photo on the campus card */
  private backdrop = new THREE.Color('#b9d2dc');

  constructor(
    private game: Game,
    private store: Store,
    private runner: Runner,
    ui: UiApi,
    root: HTMLElement,
  ) {
    this.ui = ui;
    this.root = root;

    // ---- the run tracker
    this.hud = html(`<div class="md-hud bu-board" hidden role="status" aria-live="off">
      <div><small></small><b class="md-hud-time"></b></div>
      <div class="md-hud-r"><span class="md-hud-obj"></span><span class="md-hud-next"></span></div>
      <div class="md-hud-btns"><button type="button" data-md="action" hidden></button><button type="button" data-md="restart" aria-label="Restart">${RETRY}<kbd>R</kbd></button><button type="button" data-md="quit" aria-label="Quit challenge">${icon('close')}</button></div>
      <div class="md-hud-meter" hidden><span></span><i><em></em></i></div></div>`);
    this.hudTitle = $(this.hud, 'small');
    this.hudTime = $(this.hud, '.md-hud-time');
    this.hudObj = $(this.hud, '.md-hud-obj');
    this.hudNext = $(this.hud, '.md-hud-next');
    this.hudMeter = $(this.hud, '.md-hud-meter');
    this.hudBar = $(this.hud, '.md-hud-meter em');
    this.hudLabel = $(this.hud, '.md-hud-meter span');
    this.hudAction = $(this.hud, '[data-md="action"]');
    this.go = html('<div class="md-go bu-board" hidden></div>');
    root.append(this.hud, this.go);
    this.hud.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!t) return;
      if (t.dataset.md === 'restart') runner.restart();
      else if (t.dataset.md === 'quit') runner.quit();
    });
    // the action button must answer at once, not at the end of a tap
    this.hudAction.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      runner.action();
    });

    // ---- the panel
    this.section = html('<section class="bu-center" role="dialog" aria-label="Challenges"><div class="bu-panel md-panel"></div></section>');
    this.panel = $(this.section, '.md-panel');
    this.section.addEventListener('click', (e) => this.click(e));
    this.section.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.md !== 'name') return;
      store.data.name = t.value.trim().slice(0, 16);
      store.touch();
      this.drawCard();
    });
    const modal: Modal = {
      id: 'modes',
      el: this.section,
      pause: true,
      onOpen: (arg?: string) => this.show(arg || 'list'),
      onClose: () => {
        this.cardCanvas = null;
        this.portrait = null;
        store.save();
      },
    };
    ui.addModal?.(modal);

    window.addEventListener('keydown', (e) => this.key(e));
    this.hookPause();
    this.hookAlbum();
    this.hookPhoto();
    game.events.on('photoMode', (e) => {
      if (!e.on) this.closeComposer();
    });
  }

  get open(): boolean {
    return this.root.dataset.modal === 'modes';
  }

  /** Close every menu that is open (ours may sit on top of the pause menu). */
  closeAll(): void {
    for (let i = 0; i < 6 && this.root.dataset.modal; i++) this.ui.close();
  }

  showPage(page: string): void {
    this.ui.open('modes', page);
  }

  // ------------------------------------------------------------------ keys

  private key(e: KeyboardEvent): void {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (this.open) {
      if (e.code === 'KeyE' && this.page.startsWith('brief:')) this.start(this.page.slice(6));
      else if (e.code === 'KeyR' && this.page === 'result') this.again();
      return;
    }
    if (this.root.dataset.modal || this.game.input.uiCapture) return;
    const run = this.runner.run;
    if (!run || run.quiet) return;
    if (e.code === 'KeyR') this.runner.restart();
    else if (e.code === 'KeyQ') {
      const now = performance.now() / 1000;
      if (now - this.quitAt < 2.5) this.runner.quit();
      else {
        this.quitAt = now;
        this.game.events.emit('toast', { text: 'Chhodna hai? Q ek baar aur dabao.', kind: 'warn', ms: 2200 });
      }
    }
  }

  private start(id: string): void {
    this.closeAll();
    this.runner.start(id);
  }

  private again(): void {
    this.closeAll();
    this.runner.restart();
  }

  // ------------------------------------------------------------------ the run tracker

  /** A run ended: a beat to see the finish line, then the result card. */
  result(o: Outcome): void {
    if (o.medal > 0) confetti(this.root, 18 + o.medal * 8);
    this.game.events.emitAny('sfx', { name: o.medal > 0 ? 'cheer' : o.won ? 'coin' : 'thud', volume: 0.55 });
    clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => {
      if (this.runner.run || this.runner.last !== o || this.root.dataset.modal) return;
      this.ui.open('modes', 'result');
    }, 900);
  }

  update(dt: number): void {
    const run = this.runner.run;
    const on = !!run && !run.quiet;
    if (on !== this.hudOn) {
      this.hudOn = on;
      this.hud.hidden = !on;
      document.body.classList.toggle('md-run', on);
      this.wait = 0;
      if (!on) {
        this.go.hidden = true;
        this.goLeft = 0;
        this.wasCounting = false;
      }
    }
    if (!run || !on) return;
    const counting = run.countdown > 0;
    if (counting && !this.wasCounting) {
      this.go.textContent = 'Taiyaar?';
      this.go.hidden = false;
      this.go.classList.remove('pop');
      void this.go.offsetWidth;
      this.go.classList.add('pop');
    } else if (!counting && this.wasCounting) {
      this.go.textContent = run.def.kind === 'count' ? 'Shuru!' : 'Bhaago!';
      this.go.classList.remove('pop');
      void this.go.offsetWidth;
      this.go.classList.add('pop');
      this.goLeft = 0.8;
    }
    this.wasCounting = counting;
    if (this.goLeft > 0) {
      this.goLeft -= dt;
      if (this.goLeft <= 0) this.go.hidden = true;
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.1;
    const def = run.def;
    const left = Math.max(0, run.limit - run.t);
    setText(this.hudTitle, def.title);
    let m: number;
    if (def.kind === 'time') {
      setText(this.hudTime, formatValue('time', run.t));
      m = medalFor('time', run.t, run.medals);
      setText(this.hudNext, m ? `${MEDAL_NAME[m]}: ${formatValue('time', run.medals[m - 1], false)} tak` : `${Math.ceil(left)} s bache`);
    } else {
      setText(this.hudTime, String(run.value));
      m = medalFor('count', run.value, run.medals);
      setText(this.hudNext, `${Math.ceil(left)} s bache · ${m < 3 ? `${MEDAL_NAME[m + 1]} ${run.medals[m]} pe` : 'Gold pakka'}`);
    }
    if (this.hud.dataset.m !== String(m)) this.hud.dataset.m = String(m);
    // what to do next: the nearest target that is still open
    let text = run.note;
    if (!text && run.targets.length) {
      const p = this.game.player.body.position;
      let best = Infinity;
      let label = '';
      for (const t of run.targets) {
        if (t.done) continue;
        const d = Math.hypot(t.x - p.x, t.z - p.z);
        if (d < best || (run.ordered && !label)) {
          best = d;
          label = t.label;
        }
        if (run.ordered) break;
      }
      const dist = best < 1000 ? `${Math.round(best)} m` : `${(best / 1000).toFixed(1)} km`;
      text = run.targets.length === 1 ? `${label} · ${dist}` : run.targets.length > 8 ? `${run.done}/${run.targets.length} · paas wala ${dist}` : `${run.done}/${run.targets.length} · ${label} ${dist}`;
    }
    setText(this.hudObj, text);
    const meter = run.meter >= 0;
    if (this.hudMeter.hidden === meter) this.hudMeter.hidden = !meter;
    if (meter) {
      setText(this.hudLabel, run.meterLabel);
      this.hudBar.style.transform = `scaleX(${run.meter.toFixed(3)})`;
    }
    const action = !!def.action && document.body.classList.contains('bu-istouch');
    if (this.hudAction.hidden === action) {
      this.hudAction.hidden = !action;
      this.hudAction.textContent = def.actionLabel ?? 'Act';
    }
  }

  // ------------------------------------------------------------------ the panel's pages

  private show(page: string): void {
    this.page = page;
    this.panel.classList.toggle('wide', page === 'card');
    if (page === 'card') this.pageCard();
    else if (page === 'result' && this.runner.last) this.pageResult(this.runner.last);
    else if (page.startsWith('brief:') && this.runner.get(page.slice(6))) this.pageBrief(this.runner.get(page.slice(6))!);
    else {
      this.page = 'list';
      this.pageList();
    }
    this.panel.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
  }

  private head(title: string, sub = '', back = false): string {
    return `<header>${back ? `<button type="button" class="bu-x" data-md="list" aria-label="All challenges">${icon('back')}</button>` : ''}<div style="flex:1;min-width:0"><h2>${esc(title)}</h2>${sub ? `<p class="md-sub">${esc(sub)}</p>` : ''}</div><button type="button" class="bu-x" data-md="close" aria-label="Close">${icon('close')}</button></header>`;
  }

  private groupMedal(group: string): number {
    let m = 0;
    for (const c of this.runner.list()) if (c.group === group) m = Math.max(m, this.runner.best(c.id)?.medal ?? 0);
    return m;
  }

  private pageList(): void {
    const r = this.runner;
    const [b, s, g] = this.store.medals();
    const seen = new Set<string>();
    const rows: string[] = [];
    for (const c of r.list()) {
      if (seen.has(c.group)) continue;
      seen.add(c.group);
      const variants = r.list().filter((x) => x.group === c.group);
      const best = variants.map((x) => ({ x, b: r.current(x.id) })).find((v) => v.b);
      const m = this.groupMedal(c.group);
      const right = best ? `<small>Best${variants.length > 1 ? ` · ${esc(best.x.short)}` : ''}</small><b>${formatValue(best.x.kind, best.b!.value)}</b>` : variants.length > 1 ? `<small>${variants.length} raaste</small>` : '';
      rows.push(`<button type="button" class="md-row" data-md-brief="${c.id}"><span class="md-disc" data-m="${m}">${STAR}</span><span class="md-row-t"><b>${esc(c.prompt ?? c.title)}</b><em>${esc(c.tagline)}</em></span><span class="md-row-b">${right}</span></button>`);
    }
    const run = r.run;
    const now = run ? `<div class="md-now"><span>Chal raha hai: ${esc(run.def.title)}</span><button type="button" class="bu-btn alt" data-md="quit">Quit</button></div>` : '';
    const goal = this.thread?.label();
    const first = goal ? `<div class="md-now"><span>Pehla din: ${esc(goal)}</span><button type="button" class="bu-btn alt" data-md="skip">Quit</button></div>` : '';
    const total = g + s + b;
    this.panel.innerHTML = `${this.head('Challenges', total ? `${g} gold · ${s} silver · ${b} bronze` : 'Har ek mein bronze, silver aur gold. Roshni wale khambe pe jaake bhi shuru kar sakte ho.')}
      <div class="md-body">${now}${first}<div class="md-list">${rows.join('')}</div></div>
      <div class="md-foot"><button type="button" class="bu-btn alt" data-md="card">${IDCARD}My report card</button><button type="button" class="bu-btn alt" data-md="items">${SPARK}Items ${this.store.data.found.length}/${ITEMS.length}</button></div>`;
    this.panel.querySelector<HTMLElement>('.md-row')?.setAttribute('data-focus', '');
  }

  private pageBrief(def: ChallengeDef): void {
    const r = this.runner;
    const variants = r.list().filter((x) => x.group === def.group);
    const medals = r.medalsOf(def);
    const best = r.current(def.id);
    const got = r.best(def.id)?.medal ?? 0;
    const fmt = (v: number): string => (def.kind === 'time' ? formatValue('time', v, false) : `${v}+`);
    const seg = variants.length > 1 ? `<div class="bu-seg" role="group" style="margin-bottom:12px">${variants.map((v) => `<button type="button" data-md-brief="${v.id}" aria-pressed="${v.id === def.id}">${esc(v.short)}</button>`).join('')}</div>` : '';
    let extra = '';
    if (def.id === 'darshan') {
      const names = darshanSet(this.game).map((id) => this.game.places.get(id)?.name ?? id);
      extra = `<small>Aaj ki jagah (${prettyDate()})</small><p>${names.map(esc).join(' · ')}</p>`;
    }
    const medalRow = [3, 2, 1].map((m) => `<div class="${got >= m ? 'got' : ''}"><span class="md-disc" data-m="${m}">${STAR}</span><span><b>${fmt(medals[m - 1])}</b><small>${MEDAL_NAME[m]}</small></span></div>`).join('');
    const stat = r.best(def.id);
    const bestLine = best ? `Tumhara best: ${formatValue(def.kind, best.value)}${got ? ` (${MEDAL_NAME[got]})` : ''} · ${stat!.runs} baar khela` : stat?.runs ? `${stat.runs} baar khela, abhi tak poora nahi hua.` : 'Abhi tak khela nahi.';
    this.panel.innerHTML = `${this.head(def.title, '', true)}
      <div class="md-body">${seg}<p class="md-tag">${esc(def.tagline)}</p>
        <div class="md-box"><small>Karna kya hai</small><p>${esc(def.goal)}</p>${extra}<small>Tip</small><p>${esc(def.tip)}</p></div>
        <div class="md-medals">${medalRow}</div><p class="md-best">${esc(bestLine)}</p></div>
      <div class="md-act"><button type="button" class="bu-btn big" data-md="start" data-focus>${icon('play')}Start<kbd>E</kbd></button></div>`;
  }

  private pageResult(o: Outcome): void {
    const def = this.runner.get(o.id);
    const failed = !o.won;
    const kicker = o.medal ? MEDAL_NAME[o.medal] : o.won ? 'Poora kiya' : o.reason === 'cold' ? 'Maggi thandi' : o.reason === 'quit' ? 'Chhod diya' : o.kind === 'count' ? 'Medal nahi mila' : 'Time khatam';
    const value = failed && o.kind === 'time' ? (o.total > 1 ? `${o.done}/${o.total}` : '–:––') : formatValue(o.kind, o.value);
    let best = '';
    if (o.newBest) best = `<p class="md-res-best">Naya best!${o.prev ? ` Pehle ${formatValue(o.kind, o.prev.value)} tha.` : ''}</p>`;
    else if (o.prev) best = `<p class="md-res-best old">Tumhara best: ${formatValue(o.kind, o.prev.value)}</p>`;
    let next = '';
    if (o.medal < 3 && o.reason !== 'quit') {
      const want = o.medal + 1;
      const need = o.medals[want - 1];
      next = o.kind === 'time' ? `${MEDAL_NAME[want]} ke liye ${formatValue('time', need, false)}${o.won ? ` · ${(o.value - need).toFixed(1)} s aur tez` : ''}` : `${MEDAL_NAME[want]} ke liye ${need} · ${Math.max(1, need - o.value)} aur`;
    }
    this.panel.innerHTML = `${this.head(o.title)}
      <div class="md-body md-res"><canvas width="300" height="360"></canvas><span class="md-res-k">${esc(kicker)}</span><b class="md-res-v">${esc(value)}</b>${best}
        <p class="md-res-line">${esc(o.line)}</p>${next ? `<p class="md-res-next">${esc(next)}</p>` : ''}</div>
      <div class="md-act">${def ? `<button type="button" class="bu-btn big" data-md="again" data-focus>${RETRY}Try again<kbd>R</kbd></button>` : ''}${o.medal ? `<button type="button" class="bu-btn alt" data-md="share-res">${icon('share')}Share</button>` : ''}<button type="button" class="bu-btn alt" data-md="list">Challenges</button><button type="button" class="bu-btn alt" data-md="close">OK</button></div>`;
    const ctx = $<HTMLCanvasElement>(this.panel, 'canvas').getContext('2d')!;
    ctx.globalAlpha = o.medal ? 1 : 0.55;
    drawMedal(ctx, 150, 236, 104, o.medal);
  }

  /** The numbers on "my report card". */
  cardData(): CardData {
    const pl = this.game.places;
    const all = pl.listed();
    const seen = all.filter((p) => pl.isVisited(p.id)).length;
    const fav = this.store.favourite();
    return {
      name: this.store.data.name || 'BITSian',
      rank: rankFor(all.length ? seen / all.length : 0),
      places: [seen, all.length],
      items: [this.store.data.found.length, ITEMS.length],
      medals: this.store.medals(),
      walked: this.store.data.walked,
      favourite: fav ? (pl.get(fav)?.name ?? null) : null,
      date: prettyDate(),
      portrait: this.portrait,
    };
  }

  /** The card as a picture (the portrait is taken once per visit to the page). */
  campusCard(format: Format): HTMLCanvasElement {
    if (!this.portrait) this.portrait = this.takePortrait();
    return drawCampusCard(format, this.cardData());
  }

  private pageCard(): void {
    const canShare = canShareFile('card.png', 'image/png');
    this.panel.innerHTML = `${this.head('Mera report card', 'Jitna ghoomoge, utna bharega.', true)}
      <div class="md-body"><div class="md-card"><div class="md-view"></div><div class="md-side">
        <label>Name on card<input type="text" data-md="name" maxlength="16" autocomplete="off" spellcheck="false" placeholder="BITSian" value="${esc(this.store.data.name)}" /></label>
        <div class="bu-seg" role="group"><button type="button" data-md-fmt="post">Post 4:5</button><button type="button" data-md-fmt="story">Story 9:16</button></div>
        ${canShare ? `<button type="button" class="bu-btn" data-md="share-card" data-focus>${icon('share')}Share</button><button type="button" class="bu-btn alt" data-md="save-card">${icon('save')}Save</button>` : `<button type="button" class="bu-btn" data-md="save-card" data-focus>${icon('save')}Save image</button>`}
        <p class="md-note">Naam sirf tumhare browser mein rehta hai, kahin bheja nahi jaata.</p></div></div></div>`;
    this.portrait = this.takePortrait();
    this.drawCard();
  }

  private drawCard(): void {
    const view = this.panel.querySelector('.md-view');
    if (!view || this.page !== 'card') return;
    this.cardCanvas = drawCampusCard(this.cardFormat, this.cardData());
    view.replaceChildren(this.cardCanvas);
    this.panel.querySelectorAll<HTMLElement>('[data-md-fmt]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mdFmt === this.cardFormat)));
  }

  private click(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) {
      if (e.target === this.section) this.ui.close();
      return;
    }
    const d = t.dataset;
    if (d.mdBrief) return this.show(`brief:${d.mdBrief}`);
    if (d.mdFmt) {
      this.cardFormat = d.mdFmt as Format;
      return this.drawCard();
    }
    switch (d.md) {
      case 'close':
        return this.ui.close();
      case 'list':
        return this.show('list');
      case 'card':
        return this.show('card');
      case 'start':
        return this.start(this.page.slice(6));
      case 'again':
        return this.again();
      case 'quit':
        this.runner.quit();
        return this.show('list');
      case 'skip':
        this.thread?.skip();
        return this.show('list');
      case 'items':
        this.ui.open('album');
        document.querySelector<HTMLElement>('.bu-album [data-cat="modes"]')?.click();
        return;
      case 'share-res':
        return void this.shareResult();
      case 'share-card':
        return void this.sendCard(true);
      case 'save-card':
        return void this.sendCard(false);
    }
  }

  private async shareResult(): Promise<void> {
    const o = this.runner.last;
    if (!o) return;
    const c = drawResultCard({ title: o.title, medal: o.medal, value: formatValue(o.kind, o.value), unit: o.kind === 'count' ? 'lagataar' : '', line: o.line, date: prettyDate() });
    const blob = await toBlob(c, 'image/png');
    if (!blob) return;
    const how = await share(blob, `back-to-bits-goa-${fileSlug(o.title)}-${MEDAL_NAME[o.medal].toLowerCase()}.png`, `${o.title}: ${formatValue(o.kind, o.value)} · Back to BITS Goa (unofficial)`);
    if (how === 'saved') this.game.events.emit('toast', { text: 'Medal card save ho gaya.', kind: 'info' });
  }

  private async sendCard(viaShare: boolean): Promise<void> {
    const c = this.cardCanvas ?? this.campusCard(this.cardFormat);
    const blob = await toBlob(c, 'image/png');
    if (!blob) return;
    const name = `back-to-bits-goa-report-card-${this.cardFormat}.png`;
    if (viaShare) {
      const how = await share(blob, name, 'Mera report card · Back to BITS Goa (unofficial)');
      if (how === 'saved') this.game.events.emit('toast', { text: 'Report card save ho gaya.', kind: 'info' });
    } else {
      download(blob, name);
      this.game.events.emit('toast', { text: 'Report card save ho gaya.', kind: 'info' });
    }
  }

  // ------------------------------------------------------------------ pictures of the world

  private renderScene(): void {
    const g = this.game;
    if (g.renderOverride) g.renderOverride(0);
    else g.renderer.render(g.scene, g.camera);
  }

  /** The view of the camera as it stands, drawn at exactly w x h (supersampled where the machine can). */
  capture(w: number, h: number): HTMLCanvasElement {
    const g = this.game;
    const cam = g.camera;
    const k = g.quality.tier === 'low' ? 1 : 1.5;
    const W = Math.round(w * k);
    const H = Math.round(h * k);
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d')!;
    const css = g.canvas.style.filter;
    try {
      this.onCapture?.(true);
      g.renderer.setPixelRatio(1);
      g.renderer.setSize(W, H, false);
      cam.aspect = W / H;
      cam.updateProjectionMatrix();
      g.onResize?.(W, H);
      this.renderScene();
      const native = typeof ctx.filter === 'string';
      ctx.imageSmoothingQuality = 'high';
      if (native && css) ctx.filter = css;
      ctx.drawImage(g.renderer.domElement, 0, 0, w, h);
      if (native) ctx.filter = 'none';
      else if (css) applyByHand(ctx, w, h, css);
    } finally {
      this.onCapture?.(false);
      g.resize();
      this.renderScene();
    }
    return out;
  }

  /**
   * Head and shoulders of the player's own figure, for the campus card: an ID photo against a plain
   * studio backdrop (everything else in the scene is hidden for the one frame), so it looks the same
   * wherever the player happens to be standing. Null when there is no figure yet.
   */
  private takePortrait(): HTMLCanvasElement | null {
    const g = this.game;
    const av = g.player.avatar;
    if (!av) return null;
    const cam = g.camera;
    const scene = g.scene;
    const p = g.player.renderPos;
    // the middle of the picture: about the chin, so head and shoulders fill the frame
    const mid = p.y + 1.56;
    const yaw = g.player.heading;
    const dist = 2.1;
    let top: THREE.Object3D = av.root;
    while (top.parent && top.parent !== scene) top = top.parent;
    const keep = { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov, shown: av.root.visible, turn: av.root.rotation.y, hours: g.env.hours, back: scene.background, fog: scene.fog };
    const dark = keep.hours < 6.8 || keep.hours > 17.6;
    const hidden: THREE.Object3D[] = [];
    let out: HTMLCanvasElement | null = null;
    try {
      for (const c of scene.children) {
        if (c === top || (c as THREE.Light).isLight || !c.visible) continue;
        c.visible = false;
        hidden.push(c);
      }
      // only the player's own figure inside its group
      if (top !== av.root) {
        let branch: THREE.Object3D = av.root;
        while (branch.parent && branch.parent !== scene) {
          for (const c of branch.parent.children) {
            if (c === branch || !c.visible) continue;
            c.visible = false;
            hidden.push(c);
          }
          branch = branch.parent;
        }
      }
      scene.background = this.backdrop;
      scene.fog = null;
      av.root.visible = true;
      av.root.rotation.y = yaw - 0.28;
      av.root.updateMatrixWorld(true);
      if (dark) {
        g.env.setTime(16.4);
        g.env.update(0);
        scene.background = this.backdrop;
        scene.fog = null;
      }
      cam.position.set(p.x + Math.sin(yaw) * dist, mid + 0.1, p.z + Math.cos(yaw) * dist);
      cam.lookAt(p.x, mid, p.z);
      // 0.82 m of the figure from top to bottom of the frame
      cam.fov = (2 * Math.atan(0.41 / dist) * 180) / Math.PI;
      const css = g.canvas.style.filter;
      g.canvas.style.filter = '';
      out = this.capture(296 * 2, 340 * 2);
      g.canvas.style.filter = css;
    } catch (err) {
      console.warn('[modes] portrait', err);
    } finally {
      for (const c of hidden) c.visible = true;
      scene.background = keep.back;
      scene.fog = keep.fog;
      av.root.visible = keep.shown;
      av.root.rotation.y = keep.turn;
      if (dark) {
        g.env.setTime(keep.hours);
        g.env.update(0);
      }
      cam.position.copy(keep.pos);
      cam.quaternion.copy(keep.quat);
      cam.fov = keep.fov;
      cam.updateProjectionMatrix();
      this.renderScene();
    }
    return out;
  }

  // ------------------------------------------------------------------ postcards

  private placeHere(): Place | null {
    const g = this.game;
    const cur = g.places.current;
    if (cur && cur.listed !== false) return cur;
    const c = g.camera.position;
    return g.places.nearest(c.x, c.z, 170, (q) => q.listed !== false);
  }

  /** A postcard of what the camera sees right now. `line` picks one of the captions written for the place. */
  postcard(format: Format, line = 0): { canvas: HTMLCanvasElement; place: Place | null; lines: string[] } {
    const size = photoSize(format);
    const photo = this.capture(size.w, size.h);
    const place = this.placeHere();
    const lines = captionsFor(place);
    const canvas = drawPostcard(format, { photo, place: place?.name ?? 'BITS Goa Campus', caption: lines[line % lines.length], date: prettyDate() });
    this.pcState = { format, photo, place, lines, line: line % lines.length, canvas };
    return { canvas, place, lines };
  }

  private openComposer(): void {
    if (!this.pc) return;
    const s = this.pcState;
    const keep = s && !this.pc.hidden ? s.line : Math.floor(Math.random() * 3);
    this.postcard(s?.format ?? 'post', keep);
    this.pc.hidden = false;
    this.fillComposer();
  }

  private closeComposer(): void {
    if (this.pc) this.pc.hidden = true;
  }

  private fillComposer(): void {
    const s = this.pcState;
    if (!this.pc || !s) return;
    $(this.pc, '.md-view').replaceChildren(s.canvas);
    this.pc.querySelectorAll<HTMLElement>('[data-md-fmt]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mdFmt === s.format)));
    $(this.pc, '.md-lines').innerHTML = s.lines.map((l, i) => `<button type="button" data-md-line="${i}" aria-pressed="${i === s.line}">${esc(l)}</button>`).join('');
  }

  private hookPhoto(): void {
    const el = this.ui.photo?.el;
    const foot = el?.querySelector('.bu-ph-foot');
    if (!el || !foot) return;
    foot.appendChild(html(`<button type="button" class="bu-btn alt md-ph-btn" data-md="postcard">${icon('share')}Make postcard</button>`));
    const canShare = canShareFile('postcard.jpg', 'image/jpeg');
    this.pc = html(`<div class="md-pc" hidden><div class="md-view"></div><div class="md-pc-side bu-panel"><h2>Postcard</h2>
      <div class="bu-seg" role="group"><button type="button" data-md-fmt="post">Post 4:5</button><button type="button" data-md-fmt="story">Story 9:16</button></div>
      <small>Peeche kya likhein?</small><div class="md-lines"></div>
      <div class="md-act">${canShare ? `<button type="button" class="bu-btn" data-md="pc-share">${icon('share')}Share</button><button type="button" class="bu-btn alt" data-md="pc-save">${icon('save')}Save</button>` : `<button type="button" class="bu-btn" data-md="pc-save">${icon('save')}Save image</button>`}<button type="button" class="bu-btn alt" data-md="pc-back">${icon('back')}Back</button></div></div></div>`);
    el.appendChild(this.pc);
    el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!t) return;
      const d = t.dataset;
      const s = this.pcState;
      if (d.md === 'postcard') this.openComposer();
      else if (d.md === 'pc-back') this.closeComposer();
      else if (d.mdFmt && s && this.pc?.contains(t)) {
        if (s.format !== d.mdFmt) {
          this.postcard(d.mdFmt as Format, s.line);
          this.fillComposer();
        }
      } else if (d.mdLine && s) {
        s.line = Number(d.mdLine);
        s.canvas = drawPostcard(s.format, { photo: s.photo, place: s.place?.name ?? 'BITS Goa Campus', caption: s.lines[s.line], date: prettyDate() });
        this.fillComposer();
      } else if (d.md === 'pc-share' || d.md === 'pc-save') void this.sendPostcard(d.md === 'pc-share');
    });
  }

  private async sendPostcard(viaShare: boolean): Promise<void> {
    const s = this.pcState;
    if (!s) return;
    const blob = await toBlob(s.canvas, 'image/jpeg');
    if (!blob) {
      this.game.events.emit('toast', { text: 'Postcard nahi ban paya. Ek baar phir try karo.', kind: 'warn' });
      return;
    }
    const name = `back-to-bits-goa-postcard-${fileSlug(s.place?.id ?? 'campus')}-${s.format}.jpg`;
    let how: string = 'saved';
    if (viaShare) how = await share(blob, name, `${s.place?.name ?? 'Campus'} se ek postcard · Back to BITS Goa (unofficial)`);
    else download(blob, name);
    if (how === 'cancelled') return;
    this.store.data.postcards++;
    this.store.save();
    this.game.events.emit('toast', { text: how === 'shared' ? 'Postcard bhej diya.' : 'Postcard save ho gaya.', kind: 'info' });
    this.onPostcard?.();
  }

  // ------------------------------------------------------------------ hooks into the pause menu and the album

  private hookPause(): void {
    const tiles = this.root.querySelector('.bu-pause .bu-tiles');
    if (!tiles) return;
    // `data-open` is the pause menu's own way to open a registered screen
    // the challenges are off for players since the story missions (see modes.plugin.ts)
    if (this.game.url.get('modes') === '1') tiles.appendChild(html(`<button type="button" class="md-tile" data-open="modes">${MEDAL}<b>Challenges</b></button>`));
    const card = html(`<button type="button" class="md-tile">${IDCARD}<b>Report card</b></button>`);
    card.addEventListener('click', () => this.ui.open('modes', 'card'));
    tiles.appendChild(card);
  }

  private hookAlbum(): void {
    const album = this.root.querySelector<HTMLElement>('.bu-album');
    const chips = album?.querySelector('.bu-chips');
    const grid = album?.querySelector<HTMLElement>('.bu-grid');
    if (!album || !chips || !grid) return;
    // a chip the album treats as one more filter: it matches no place, so the grid comes up empty for us to fill
    const chip = html(`<button type="button" class="bu-chip" data-cat="modes" style="--c:${ITEM_COLOUR}" aria-pressed="false">${SPARK}<span>Items</span></button>`);
    chips.appendChild(chip);
    const fill = (): void => {
      if (chip.getAttribute('aria-pressed') !== 'true' || grid.querySelector('.md-item, .md-grid-h')) return;
      const found = new Set(this.store.data.found);
      const pl = this.game.places;
      const items = ITEMS.slice().sort((a, b) => Number(found.has(b.id)) - Number(found.has(a.id)));
      const cards = items.map((it) => {
        const has = found.has(it.id);
        const near = pl.get(it.near);
        return `<button type="button" class="bu-mem md-item${has ? ' seen' : ''}" style="--c:${ITEM_COLOUR}"${near ? ` data-place="${esc(it.near)}"` : ''}><span class="bu-mem-i">${SPARK}</span><b>${has ? esc(it.title) : '? ? ?'}</b><em>${has ? esc(it.text) : `Kahin ${esc(near?.name ?? 'campus')} ke paas chamak rahi hai.`}</em><span class="bu-mem-s">${has ? `${icon('check')}Mil gayi` : 'Abhi baaki'}</span></button>`;
      });
      const keeps = this.store.data.keepsakes;
      const more = keeps.length ? `<h3 class="md-grid-h">Yaadgaar pal · ${keeps.length}</h3>${keeps.map((k) => `<button type="button" class="bu-mem md-item seen" style="--c:#14503b"${k.place && pl.get(k.place) ? ` data-place="${esc(k.place)}"` : ''}><span class="bu-mem-i">${MEDAL}</span><b>${esc(k.title)}</b><em>${esc(k.text)}</em><span class="bu-mem-s">${icon('check')}Yaad hai</span></button>`).join('')}` : '';
      grid.innerHTML = cards.join('') + more;
      const n = found.size;
      const sub = album.querySelector<HTMLElement>('.bu-al-sub');
      if (sub) sub.textContent = n === ITEMS.length ? 'Saari cheezein mil gayi. Almirah bhar gayi.' : n === 0 ? 'Campus mein chhoti-chhoti cheezein chamak rahi hain. Paas jaake dekho.' : `${n} cheezein mili, ${ITEMS.length - n} baaki. Chamak pe nazar rakho.`;
      const meter = album.querySelector<HTMLElement>('.bu-meter i');
      if (meter) meter.style.width = `${(n / ITEMS.length) * 100}%`;
    };
    new MutationObserver(fill).observe(grid, { childList: true });
    new MutationObserver(fill).observe(chip, { attributes: true, attributeFilter: ['aria-pressed'] });
  }
}
