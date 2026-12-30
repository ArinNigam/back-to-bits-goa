// Always-on pieces: the place signboard, clock and weather, visited counter, menu buttons and the
// first-visit postcard. Text is touched only when a value changes.
import type { Game } from '../../core/game';
import { captionOf, clock12, esc, groupOf, html, icon, setText, $, WEATHER_LABEL } from './dom';
import type { Shell } from './shell';

export class HudLayer {
  readonly el: HTMLElement;
  private place: HTMLElement;
  private sub: HTMLElement;
  private time: HTMLElement;
  private wx: HTMLElement;
  private count: HTMLElement;
  private wait = 0;
  private slow = 0;
  private wxNow = '';
  private queue: string[] = [];

  constructor(
    private game: Game,
    private shell: Shell,
  ) {
    this.el = html(`<div class="bu-hud">
      <div class="bu-sign bu-board"><div class="bu-sign-sub">Tum yahan ho</div><div class="bu-sign-name">Campus</div>
        <div class="bu-sky"><span class="bu-time"></span><span class="bu-wx"></span></div></div>
      <div class="bu-tools">
        <button type="button" class="bu-count" data-open="album" aria-label="Memory album">${icon('album')}<span></span></button>
        <button type="button" class="bu-tool" data-open="photo" aria-label="Photo mode">${icon('camera')}<kbd>C</kbd></button>
        <button type="button" class="bu-tool tphone" data-press="phone" aria-label="Phone">${icon('phone')}</button>
        <button type="button" class="bu-tool" data-open="pause" aria-label="Pause">${icon('pause')}<kbd>Esc</kbd></button>
      </div></div>`);
    this.place = $(this.el, '.bu-sign-name');
    this.sub = $(this.el, '.bu-sign-sub');
    this.time = $(this.el, '.bu-time');
    this.wx = $(this.el, '.bu-wx');
    this.count = $(this.el, '.bu-count span');
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-open], [data-press]');
      if (!b || !shell.idle) return;
      // (touch screens: the phone has no key to press, so its button sits beside Pause)
      if (b.dataset.press) game.input.press('phone');
      else shell.open(b.dataset.open!);
    });
    shell.root.appendChild(this.el);
    game.events.on('placeEnter', (e) => {
      this.showPlace();
      if (e.first) {
        if (shell.started) this.celebrate(e.id);
        else this.queue.push(e.id);
      }
    });
    game.events.on('placeLeave', () => this.showPlace());
    game.events.on('weather', () => (this.wait = 0));
  }

  /** The player pressed start: show what was found while the title was up. */
  begin(): void {
    const id = this.queue.pop();
    this.queue.length = 0;
    if (id) this.celebrate(id);
  }

  private total(): number {
    return this.game.places.list.reduce((n, p) => n + (p.listed !== false ? 1 : 0), 0);
  }
  progress(): { seen: number; total: number } {
    const pl = this.game.places;
    let seen = 0;
    for (const p of pl.list) if (p.listed !== false && pl.isVisited(p.id)) seen++;
    return { seen, total: this.total() };
  }

  private showPlace(): void {
    const g = this.game;
    const p = g.player.body.position;
    const cur = g.places.current;
    const near = cur ? null : g.places.nearest(p.x, p.z, 150, (q) => q.listed !== false);
    const name = cur ? cur.name : near ? near.name : 'Campus';
    setText(this.sub, cur ? 'Tum yahan ho' : near ? 'Paas mein' : 'Tum yahan ho');
    if (this.place.textContent !== name) {
      this.place.textContent = name;
      this.place.classList.toggle('long', name.length > 17);
      this.place.classList.remove('flip');
      requestAnimationFrame(() => this.place.classList.add('flip'));
    }
  }

  private celebrate(id: string): void {
    const p = this.game.places.get(id);
    if (!p || p.listed === false) return;
    const { seen, total } = this.progress();
    const g = groupOf(p.category);
    const box = document.querySelector('#ui > .toasts') ?? this.shell.root;
    const done = seen >= total;
    const card = html(`<div class="toast bu-postcard"><span class="bu-stamp" style="--c:${g.color}">${icon(g.id)}</span><span class="bu-post-t"><small>${done ? 'Poora campus dekh liya!' : 'Nayi yaad mili'}</small><b>${esc(p.name)}</b><em>${esc(captionOf(p))}</em></span><span class="bu-post-n">${seen}<i>/${total}</i></span></div>`);
    box.querySelectorAll('.bu-postcard').forEach((x) => x.remove());
    box.appendChild(card);
    this.shell.sfx('coin', 0.5);
    setTimeout(() => card.classList.add('out'), 5200);
    setTimeout(() => card.remove(), 5700);
  }

  update(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.25;
    const g = this.game;
    setText(this.time, clock12(g.env.hours));
    const night = g.env.night > 0.5;
    const key = g.env.weather + night;
    if (key !== this.wxNow) {
      this.wxNow = key;
      const k = g.env.weather;
      this.wx.innerHTML = icon(k === 'clear' && night ? 'moon' : k) + esc(WEATHER_LABEL[k] ?? k);
    }
    if (this.slow++ % 4 === 0) {
      if (!g.places.current) this.showPlace();
      const { seen, total } = this.progress();
      setText(this.count, `${seen}/${total}`);
    }
  }
}
