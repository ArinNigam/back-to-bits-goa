// Full map and place picker. North is up. Vector paths are redrawn only when the view changes.
import type { Game } from '../../core/game';
import type { Place } from '../../world/places';
import { captionOf, esc, groupOf, GROUPS, html, icon, metres, $ } from './dom';
import { drawArrow, drawPin, haloText } from './mapdraw';
import type { Guide } from './guide';
import type { Modal, Shell } from './shell';
import type { Travel } from './travel';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export class FullMap implements Modal {
  readonly id = 'map';
  readonly pause = true;
  readonly keys = ['map' as const];
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private listEl: HTMLElement;
  private cardEl: HTMLElement;
  private search: HTMLInputElement;
  private filter = 'all';
  private sel: Place | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private cx = 0;
  private cz = 0;
  private s = 0;
  private fit = 0.5;
  private dirty = true;
  private pts = new Map<number, { x: number; y: number }>();
  private moved = 0;
  private pinch = 0;

  constructor(
    private game: Game,
    private shell: Shell,
    private guide: Guide,
    private travel: Travel,
  ) {
    const chips = [{ id: 'all', label: 'All', color: '#14503b' }, ...GROUPS]
      .map((g) => `<button type="button" class="bu-chip" data-cat="${g.id}" style="--c:${g.color}" aria-pressed="${g.id === 'all'}">${icon(g.id)}<span>${g.label}</span></button>`)
      .join('');
    this.el = html(`<section class="bu-mapwrap" role="dialog" aria-label="Campus ka naksha"><div class="bu-panel bu-mapbox">
      <div class="bu-mapview"><canvas></canvas>
        <div class="bu-mapbtns"><button type="button" data-z="1.5" aria-label="Zoom in">${icon('plus')}</button><button type="button" data-z="0.667" aria-label="Zoom out">${icon('minus')}</button><button type="button" data-me aria-label="Centre on me">${icon('jumpTo')}</button></div>
        <div class="bu-attr">© OpenStreetMap contributors</div>
        <div class="bu-pcard" hidden></div></div>
      <div class="bu-side"><header><h2>Kahan chalna hai?</h2><button type="button" class="bu-x" data-close data-focus aria-label="Close">${icon('close')}</button></header>
        <label class="bu-search">${icon('search')}<input type="text" inputmode="search" placeholder="Search campus…" aria-label="Find a place" autocomplete="off" spellcheck="false" /></label>
        <div class="bu-chips">${chips}</div><div class="bu-list"></div></div></div></section>`);
    this.canvas = $<HTMLCanvasElement>(this.el, 'canvas');
    this.ctx = this.canvas.getContext('2d')!;
    this.listEl = $(this.el, '.bu-list');
    this.cardEl = $(this.el, '.bu-pcard');
    this.search = $<HTMLInputElement>(this.el, 'input');
    this.search.addEventListener('input', () => this.list());
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.listEl.querySelector<HTMLElement>('button')?.click();
    });
    this.el.addEventListener('click', (e) => this.click(e));
    const v = $(this.el, '.bu-mapview');
    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      this.moved = this.pts.size > 1 ? 99 : 0;
      this.pinch = 0;
    });
    this.canvas.addEventListener('pointermove', (e) => this.drag(e));
    const up = (e: PointerEvent) => {
      if (this.pts.delete(e.pointerId) && e.type === 'pointerup' && this.moved < 7 && !this.pts.size) this.tap(e.offsetX, e.offsetY, e.pointerType === 'mouse' ? 18 : 28);
      this.pinch = 0;
    };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.offsetX, e.offsetY);
      },
      { passive: false },
    );
    new ResizeObserver(() => {
      this.w = v.clientWidth;
      this.h = v.clientHeight;
      if (!this.w) return;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(this.w * this.dpr);
      this.canvas.height = Math.round(this.h * this.dpr);
      const b = shell.map.play;
      const first = !this.s;
      const k = this.s / this.fit;
      this.fit = Math.min(this.w / (b.maxX - b.minX + 60), this.h / (b.maxZ - b.minZ + 60));
      if (first) this.home();
      else this.s = this.fit * k;
      this.clamp();
    }).observe(v);
  }

  onOpen(arg?: string): void {
    this.search.value = '';
    this.search.placeholder = 'Search campus…';
    if (this.shell.stack.length <= 1 && !arg) this.setFilter('all');
    const p = arg ? this.game.places.get(arg) : this.guide.target;
    if (this.s) this.home();
    this.list();
    this.select(p ?? null, !!p);
  }

  private home(): void {
    const p = this.game.player.body.position;
    this.s = this.fit * (this.w < 500 ? 2.6 : 1.6);
    this.cx = p.x;
    this.cz = p.z;
    this.clamp();
  }

  private clamp(): void {
    const b = this.shell.map.play;
    this.s = Math.min(6, Math.max(this.fit * 0.9, this.s));
    this.cx = Math.min(b.maxX, Math.max(b.minX, this.cx));
    this.cz = Math.min(b.maxZ, Math.max(b.minZ, this.cz));
    this.dirty = true;
  }

  private zoom(k: number, x = this.w / 2, y = this.h / 2): void {
    const wx = this.cx + (x - this.w / 2) / this.s;
    const wz = this.cz + (y - this.h / 2) / this.s;
    this.s = Math.min(6, Math.max(this.fit * 0.9, this.s * k));
    this.cx = wx - (x - this.w / 2) / this.s;
    this.cz = wz - (y - this.h / 2) / this.s;
    this.clamp();
  }

  private drag(e: PointerEvent): void {
    const p = this.pts.get(e.pointerId);
    if (!p) return;
    const dx = e.offsetX - p.x;
    const dy = e.offsetY - p.y;
    p.x = e.offsetX;
    p.y = e.offsetY;
    this.moved += Math.abs(dx) + Math.abs(dy);
    const n = this.pts.size;
    this.cx -= dx / this.s / n;
    this.cz -= dy / this.s / n;
    if (n === 2) {
      const [a, b] = [...this.pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch) this.zoom(d / this.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
      this.pinch = d;
    }
    this.clamp();
  }

  private sx(p: { x: number }): number {
    return this.w / 2 + (p.x - this.cx) * this.s;
  }
  private sy(p: { z: number }): number {
    return this.h / 2 + (p.z - this.cz) * this.s;
  }

  private matches(p: Place): boolean {
    return p.listed !== false && (this.filter === 'all' || groupOf(p.category).id === this.filter);
  }

  private tap(x: number, y: number, reach: number): void {
    let best: Place | null = null;
    let bd = reach;
    for (const p of this.game.places.list) {
      if (!this.matches(p)) continue;
      const d = Math.hypot(this.sx(p) - x, this.sy(p) - y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    this.select(best, false);
    if (best) this.shell.sfx('ui_click');
  }

  private click(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) {
      if (e.target === this.el) this.shell.close();
      return;
    }
    const d = t.dataset;
    if ('close' in d) this.shell.close();
    else if (d.z) this.zoom(Number(d.z));
    else if ('me' in d) this.home();
    else if (d.cat) {
      this.setFilter(d.cat);
      this.list();
    } else if (d.place) this.select(this.game.places.get(d.place) ?? null, true);
    else if ('shut' in d) this.select(null, false);
    else if ('go' in d && this.sel) {
      const id = this.sel.id;
      this.shell.closeAll();
      this.game.events.emit('guide', { placeId: id });
      this.game.events.emit('toast', { text: 'Gulabi raste pe chalte raho', kind: 'info', ms: 2600 });
    } else if ('stop' in d) {
      this.game.events.emit('guide', { placeId: null });
      this.select(this.sel, false);
    } else if ('jump' in d && this.sel) {
      const p = this.sel;
      this.shell.closeAll();
      void this.travel.go(p);
    }
  }

  private setFilter(id: string): void {
    this.filter = id;
    this.el.querySelectorAll<HTMLElement>('.bu-chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.cat === id)));
    this.dirty = true;
  }

  private distTo(p: Place): number {
    const q = this.game.player.body.position;
    return Math.hypot((p.door?.x ?? p.x) - q.x, (p.door?.z ?? p.z) - q.z);
  }

  private list(): void {
    const q = norm(this.search.value);
    const pl = this.game.places;
    const found = pl.list
      .filter((p) => this.matches(p) && (!q || norm(p.name).includes(q) || norm(p.id).includes(q) || norm(p.short ?? '').includes(q) || (p.aliases ?? []).some((a) => norm(a).includes(q))))
      .map((p) => ({ p, d: this.distTo(p), lead: q && (norm(p.name).startsWith(q) || norm(p.short ?? '').startsWith(q)) ? 0 : 1 }))
      .sort((a, b) => a.lead - b.lead || a.d - b.d);
    this.listEl.innerHTML = found.length
      ? found
          .map(({ p, d }) => {
            const g = groupOf(p.category);
            const seen = pl.isVisited(p.id);
            return `<button type="button" class="bu-row${this.sel === p ? ' on' : ''}" data-place="${esc(p.id)}"><span class="bu-dot" style="--c:${g.color}">${icon(g.id)}</span><span class="bu-row-n">${esc(p.name)}</span>${seen ? `<span class="bu-tick" title="Dekh liya">${icon('check')}</span>` : ''}<span class="bu-row-d">${metres(d)}</span></button>`;
          })
          .join('')
      : '<p class="bu-none">Aisi koi jagah nahi mili. Spelling badal ke dekho.</p>';
    this.listEl.scrollTop = 0;
    this.dirty = true;
  }

  private select(p: Place | null, centre: boolean): void {
    this.sel = p;
    this.dirty = true;
    this.listEl.querySelectorAll<HTMLElement>('.bu-row').forEach((r) => r.classList.toggle('on', r.dataset.place === p?.id));
    this.cardEl.hidden = !p;
    if (!p) return;
    const g = groupOf(p.category);
    const here = this.guide.target === p;
    const seen = this.game.places.isVisited(p.id);
    this.cardEl.innerHTML = `<button type="button" class="bu-x" data-shut aria-label="Close">${icon('close')}</button>
      <div class="bu-pc-top"><span class="bu-dot" style="--c:${g.color}">${icon(g.id)}</span><div><h3>${esc(p.name)}</h3><small>${metres(this.distTo(p))} door${seen ? ' · dekh liya' : ' · abhi baaki'}</small></div></div>
      <p>${esc(captionOf(p))}</p><div class="bu-pc-act">${here ? `<button type="button" class="bu-btn" data-stop>${icon('close')}Stop guidance</button>` : `<button type="button" class="bu-btn" data-go>${icon('arrow')}Show route</button>`}${seen ? `<button type="button" class="bu-btn alt" data-jump>${icon('jumpTo')}Go there now</button>` : ''}</div>${seen ? '' : '<small class="bu-pc-lock">Walk here once, then you can jump straight to it from the map.</small>'}`;
    if (centre && this.s) {
      this.s = Math.max(this.s, this.fit * 2.2);
      this.cx = p.x;
      // leave room for the card at the bottom
      this.cz = p.z + (this.h * 0.14) / this.s;
      this.clamp();
    }
  }

  tick(): void {
    if (!this.dirty || !this.w) return;
    this.dirty = false;
    const { ctx, dpr, s, w, h } = this;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (w / 2 - this.cx * s), dpr * (h / 2 - this.cz * s));
    this.shell.map.draw(ctx, s);
    const r = this.guide.route;
    if (r.length) {
      ctx.beginPath();
      ctx.moveTo(r[0].x, r[0].z);
      for (const q of r) ctx.lineTo(q.x, q.z);
      ctx.lineWidth = 5 / s;
      ctx.strokeStyle = '#d62f86';
      ctx.stroke();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px "Avenir Next","Segoe UI",system-ui,sans-serif';
    const pl = this.game.places;
    const target = this.guide.target;
    const shown = pl.list.filter((p) => this.matches(p) && this.sx(p) > -20 && this.sx(p) < w + 20 && this.sy(p) > -20 && this.sy(p) < h + 20);
    const weight = (p: Place) => (p === this.sel || p === target ? 0 : { hostel: 2, food: 1, mess: 1, academic: 3, sports: 2, gate: 1 }[p.category] ?? 4);
    shown.sort((a, b) => weight(a) - weight(b) || b.radius - a.radius);
    const box: number[][] = [];
    const me = this.game.player.body.position;
    box.push([this.sx(me), this.sy(me), 13, 13]);
    for (const p of shown) {
      const x = this.sx(p);
      const y = this.sy(p);
      const big = p === this.sel;
      ctx.beginPath();
      ctx.arc(x, y, big ? 8 : 5, 0, 7);
      ctx.fillStyle = groupOf(p.category).color;
      ctx.fill();
      ctx.lineWidth = big ? 3 : 1.6;
      ctx.strokeStyle = '#fff6e2';
      ctx.stroke();
      if (pl.isVisited(p.id)) {
        ctx.beginPath();
        ctx.moveTo(x - 2.6, y);
        ctx.lineTo(x - 0.6, y + 2.2);
        ctx.lineTo(x + 2.8, y - 2.2);
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
    }
    for (const p of shown) {
      const x = this.sx(p);
      const y = this.sy(p);
      const text = s < 1.4 && p.short ? p.short : p.name;
      const hw = ctx.measureText(text).width / 2 + 3;
      const tries = [[0, -14], [0, 15], [hw + 6, 0], [-hw - 6, 0]];
      for (const [ox, oy] of tries) {
        const tx = x + ox;
        const ty = y + oy;
        if (p !== this.sel && box.some((b) => Math.abs(b[0] - tx) < b[2] + hw && Math.abs(b[1] - ty) < b[3] + 7)) continue;
        box.push([tx, ty, hw, 7]);
        haloText(ctx, text, tx, ty);
        break;
      }
    }
    for (const m of this.shell.markers.values()) {
      const x = this.sx(m.position);
      const y = this.sy(m.position);
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 7);
      ctx.fillStyle = m.color ?? '#1f8f63';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff6e2';
      ctx.stroke();
      if (m.label) haloText(ctx, m.label, x, y - 15, '#14503b');
    }
    if (target) drawPin(ctx, this.sx({ x: this.guide.goalX }), this.sy({ z: this.guide.goalZ }), 9, '#d62f86');
    drawArrow(ctx, this.sx(me), this.sy(me), 12, Math.PI - this.game.player.heading);
  }
}
