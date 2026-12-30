// Yaadon ka album: every listed place with its memory line; visited ones carry a stamp.
import type { Game } from '../../core/game';
import { captionOf, esc, groupOf, GROUPS, html, icon, $ } from './dom';
import { CARD, ID_ICON, type IdCard } from './idcard';
import type { Modal, Shell } from './shell';
import type { PhotoMemory } from '../life/photo_player';

const PHOTOS = '#2f6f8f';
const IDCARD = '#1f2f6e';

export class Album implements Modal {
  readonly id = 'album';
  readonly pause = true;
  readonly el: HTMLElement;
  private grid: HTMLElement;
  private filter = 'all';

  constructor(
    private game: Game,
    private shell: Shell,
    private idcard: IdCard,
  ) {
    const tabs = [{ id: 'all', label: 'All', color: '#14503b' }, ...GROUPS, { id: 'photos', label: 'Photos', color: PHOTOS }, { id: 'idcard', label: 'ID card', color: IDCARD }].map((g) => `<button type="button" class="bu-chip" data-cat="${g.id}" style="--c:${g.color}" aria-pressed="${g.id === 'all'}">${g.id === 'idcard' ? ID_ICON : icon(g.id === 'photos' ? 'camera' : g.id)}<span>${g.label}</span></button>`).join('');
    this.el = html(`<section class="bu-center" role="dialog" aria-label="Yaadon ka album"><div class="bu-panel bu-album">
      <header><div><h2>Yaadon ka album</h2><p class="bu-al-sub"></p></div><button type="button" class="bu-x" data-close data-focus aria-label="Close">${icon('close')}</button></header>
      <div class="bu-meter"><i></i></div><div class="bu-chips">${tabs}</div><div class="bu-grid"></div></div></section>`);
    this.grid = $(this.el, '.bu-grid');
    this.el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (e.target === this.el || (t && 'close' in t.dataset)) shell.close();
      else if (t?.dataset.cat) {
        this.filter = t.dataset.cat;
        this.render();
      } else if (t && 'idcard' in t.dataset) shell.open('idcard');
      else if (t?.dataset.place) shell.open('map', t.dataset.place);
    });
  }

  onOpen(): void {
    this.render();
  }

  private render(): void {
    const pl = this.game.places;
    const all = pl.listed();
    const seen = all.filter((p) => pl.isVisited(p.id)).length;
    const left = all.length - seen;
    $(this.el, '.bu-al-sub').textContent = left === 0 ? 'Saari jagah dekh li. Campus ab poora tumhara hai.' : seen === 0 ? 'Abhi album khaali hai. Bahar niklo, ghoomo.' : `${seen} mili, ${left} baaki. Ghoomte raho.`;
    $(this.el, '.bu-meter i').style.width = `${all.length ? (seen / all.length) * 100 : 0}%`;
    this.el.querySelectorAll<HTMLElement>('.bu-chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.cat === this.filter)));
    if (this.filter === 'photos') {
      this.photos();
      return;
    }
    if (this.filter === 'idcard') {
      this.card();
      return;
    }
    this.grid.innerHTML = all
      .filter((p) => this.filter === 'all' || groupOf(p.category).id === this.filter)
      .sort((a, b) => Number(pl.isVisited(b.id)) - Number(pl.isVisited(a.id)))
      .map((p) => {
        const g = groupOf(p.category);
        const v = pl.isVisited(p.id);
        return `<button type="button" class="bu-mem${v ? ' seen' : ''}" style="--c:${g.color}" data-place="${esc(p.id)}"><span class="bu-mem-i">${icon(g.id)}</span><b>${esc(p.name)}</b><em>${esc(captionOf(p))}</em><span class="bu-mem-s">${v ? `${icon('check')}Dekh liya` : 'Abhi baaki'}</span></button>`;
      })
      .join('');
    this.grid.scrollTop = 0;
  }

  /** The souvenir ID card made on the title screen. */
  private card(): void {
    $(this.el, '.bu-al-sub').textContent = 'Yeh raha tumhara ID card. Jitna ghoomoge, utna bharega.';
    this.grid.innerHTML = `<button type="button" class="bu-al-card" data-idcard aria-label="Open your ID card"><canvas width="${CARD.w}" height="${CARD.h}"></canvas><span class="bu-btn">Save, share or edit</span></button>`;
    this.idcard.paint($<HTMLCanvasElement>(this.grid, 'canvas'));
    this.grid.scrollTop = 0;
  }

  /** The player's own pictures from the photo spots (life/photo_player.ts keeps them). */
  private photos(): void {
    const list = this.game.service<{ memories(): PhotoMemory[] }>('photos')?.memories() ?? [];
    const n = list.filter((m) => m.thumb).length;
    $(this.el, '.bu-al-sub').textContent = !n ? 'Abhi ek bhi photo nahi. Camera ka nishaan dhoondho aur click karo.' : n === list.length ? 'Saari photos aa gayi. Ab bas frame karwana baaki hai.' : `${n} photos li, ${list.length - n} baaki. Camera ka nishaan dhoondho.`;
    $(this.el, '.bu-meter i').style.width = `${list.length ? (n / list.length) * 100 : 0}%`;
    this.grid.innerHTML = list
      .sort((a, b) => Number(!!b.thumb) - Number(!!a.thumb))
      .map((m) => {
        const top = m.thumb ? `<img src="${esc(m.thumb)}" alt="" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:4px" />` : `<span class="bu-mem-i">${icon('camera')}</span>`;
        return `<button type="button" class="bu-mem${m.thumb ? ' seen' : ''}" style="--c:${PHOTOS}" data-photo="${esc(m.id)}" data-place="${esc(m.place)}">${top}<b>${m.thumb ? esc(m.title) : '? ? ?'}</b><em>${esc(m.thumb ? m.text : m.hint)}</em><span class="bu-mem-s">${m.thumb ? `${icon('check')}Photo li` : 'Abhi baaki'}</span></button>`;
      })
      .join('');
    this.grid.scrollTop = 0;
  }
}
