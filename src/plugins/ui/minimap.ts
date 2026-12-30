// Round, heading-up minimap. The campus is painted once to an offscreen canvas; each redraw only
// rotates and blits it, then adds the route, a few labels, markers and the player.
import type { Game } from '../../core/game';
import type { Place } from '../../world/places';
import { groupOf, html, icon, setText, $ } from './dom';
import { drawArrow, drawPin, haloText } from './mapdraw';
import type { Guide } from './guide';
import type { Shell } from './shell';

const RANGE = 125; // metres from the centre to the rim
const HZ = 20;
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export class Minimap {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private head: HTMLElement;
  private size = 0;
  private dpr = 1;
  private wait = 0;
  private nearWait = 0;
  private near: Place[] = [];
  private stamp = '';
  private boxes: number[] = [];

  constructor(
    private game: Game,
    private shell: Shell,
    private guide: Guide,
  ) {
    this.el = html(`<button class="bu-mini" type="button" aria-label="Open full map"><canvas></canvas><span class="bu-mini-head"></span><span class="bu-mini-key">${icon('map')}<kbd>M</kbd></span></button>`);
    this.canvas = $<HTMLCanvasElement>(this.el, 'canvas');
    this.head = $(this.el, '.bu-mini-head');
    this.ctx = this.canvas.getContext('2d')!;
    this.el.addEventListener('click', () => shell.open('map'));

    const b = shell.map.bounds;
    const s = game.quality.tier === 'low' ? 1 : 1.6;
    this.base = document.createElement('canvas');
    this.base.width = Math.ceil((b.maxX - b.minX) * s);
    this.base.height = Math.ceil((b.maxZ - b.minZ) * s);
    const c = this.base.getContext('2d')!;
    c.setTransform(s, 0, 0, s, -b.minX * s, -b.minZ * s);
    shell.map.draw(c, s);
    window.addEventListener('resize', () => (this.size = 0));
  }

  private measure(): void {
    this.size = this.canvas.clientWidth;
    if (!this.size) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = this.canvas.height = Math.round(this.size * this.dpr);
    this.stamp = '';
  }

  update(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 1 / HZ;
    if (!this.size) this.measure();
    if (!this.size) return;
    const g = this.game;
    const p = g.player.renderPos;
    const yaw = g.follow.yaw;
    this.nearWait -= 1 / HZ;
    if (this.nearWait <= 0) {
      this.nearWait = 0.5;
      this.near = g.places.list
        .filter((q) => q.listed !== false && Math.hypot(q.x - p.x, q.z - p.z) < RANGE * 1.05)
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
        .slice(0, 9);
    }
    let stamp = `${p.x.toFixed(1)},${p.z.toFixed(1)},${yaw.toFixed(2)},${g.player.heading.toFixed(1)},${this.guide.version},${g.places.visited.size}`;
    for (const m of this.shell.markers.values()) stamp += `,${m.position.x.toFixed(0)},${m.position.z.toFixed(0)}`;
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    this.draw(p.x, p.z, yaw);
  }

  private draw(px: number, pz: number, yaw: number): void {
    const { ctx, size, guide, game } = this;
    const c = size / 2;
    const s = c / RANGE;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const b = this.shell.map.bounds;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#dcc9a3';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(yaw);
    ctx.scale(s, s);
    ctx.translate(-px, -pz);
    ctx.drawImage(this.base, b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
    if (guide.route.length) {
      ctx.beginPath();
      ctx.moveTo(guide.route[0].x, guide.route[0].z);
      for (const q of guide.route) ctx.lineTo(q.x, q.z);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4 / s;
      ctx.strokeStyle = '#d62f86';
      ctx.stroke();
    }
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 10.5px "Avenir Next","Segoe UI",system-ui,sans-serif';
    this.boxes.length = 0;
    for (const q of this.near) {
      const dx = (q.x - px) * s;
      const dz = (q.z - pz) * s;
      const x = c + dx * cos - dz * sin;
      const y = c + dx * sin + dz * cos;
      if (Math.hypot(x - c, y - c) > c - 5) continue;
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, 7);
      ctx.fillStyle = groupOf(q.category).color;
      ctx.fill();
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = '#fff6e2';
      ctx.stroke();
      const text = q.short ?? (q.name.length > 14 ? q.name.slice(0, 13) + '…' : q.name);
      const w = ctx.measureText(text).width / 2 + 2;
      const ty = y - 10;
      if (Math.hypot(Math.abs(x - c) + w, ty - c) > c - 3 || Math.hypot(x - c, ty - c) < 15 || this.hits(x, ty, w)) continue;
      this.boxes.push(x, ty, w);
      haloText(ctx, text, x, ty);
    }
    for (const m of this.shell.markers.values()) {
      const dx = (m.position.x - px) * s;
      const dz = (m.position.z - pz) * s;
      const x = c + dx * cos - dz * sin;
      const y = c + dx * sin + dz * cos;
      const r = Math.hypot(x - c, y - c);
      const k = r > c - 9 ? (c - 9) / r : 1;
      const mx = c + (x - c) * k;
      const my = c + (y - c) * k;
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, 7);
      ctx.fillStyle = m.color ?? '#1f8f63';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff6e2';
      ctx.stroke();
      if (m.label) {
        ctx.fillStyle = '#fff6e2';
        ctx.font = '800 8px system-ui,sans-serif';
        ctx.fillText(m.label[0].toUpperCase(), mx, my + 0.5);
      }
    }
    if (guide.target) {
      const dx = (guide.goalX - px) * s;
      const dz = (guide.goalZ - pz) * s;
      const x = c + dx * cos - dz * sin;
      const y = c + dx * sin + dz * cos;
      const r = Math.hypot(x - c, y - c);
      const k = r > c - 15 ? (c - 15) / r : 1;
      drawPin(ctx, c + (x - c) * k, c + (y - c) * k + 7, 6, '#d62f86');
    }
    // north, riding the rim
    const nx = c + sin * (c - 11);
    const ny = c - cos * (c - 11);
    ctx.beginPath();
    ctx.arc(nx, ny, 8.5, 0, 7);
    ctx.fillStyle = '#c9603f';
    ctx.fill();
    ctx.fillStyle = '#fff6e2';
    ctx.font = '800 11px "Avenir Next","Segoe UI",system-ui,sans-serif';
    ctx.fillText('N', nx, ny + 0.5);
    drawArrow(ctx, c, c, 9.5, Math.PI - game.player.heading + yaw);

    const deg = ((((-yaw * 180) / Math.PI) % 360) + 360) % 360;
    setText(this.head, `${DIRS[Math.round(deg / 45) % 8]} ${Math.round(deg) % 360}°`);
  }

  private hits(x: number, y: number, w: number): boolean {
    const b = this.boxes;
    for (let i = 0; i < b.length; i += 3) if (Math.abs(b[i] - x) < b[i + 2] + w && Math.abs(b[i + 1] - y) < 12) return true;
    return false;
  }
}
