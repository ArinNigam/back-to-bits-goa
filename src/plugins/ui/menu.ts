// Pause menu: resume, shortcuts, settings, controls and credits.
import type { Game } from '../../core/game';
import { ALL_TIERS, isPhone, saveTier, type Tier } from '../../core/quality';
import type { WeatherKind } from '../../world/sky';
import type { Visitors } from '../../core/analytics';
import { clock12, esc, html, icon, setText, $ } from './dom';
import { loadProfile, type IdCard } from './idcard';
import type { Modal, Shell } from './shell';

const KEYS: [string, string][] = [
  ['W A S D', 'Move'],
  ['Shift', 'Run'],
  ['Space', 'Jump'],
  ['Mouse', 'Look around'],
  ['Wheel', 'Zoom in or out'],
  ['E', 'Open doors or menus, talk'],
  ['M', 'Map'],
  ['C', 'Photo mode'],
  ['V', 'Switch view'],
  ['F', 'Get on or off a bike'],
  ['B', 'Bell'],
  ['Ctrl', 'Walk slowly'],
  ['Esc', 'Pause'],
];
/** Touch screens: a small picture and a short line each, no key caps. The first three are all the title shows. */
const TOUCH: [string, string][] = [
  ['stick', 'Left thumb to walk, push further to run'],
  ['look', 'Drag anywhere else to look around'],
  ['hand', 'Yellow button to open, sit or talk'],
  ['jump', 'Jump button to jump'],
  ['map', 'Tap the round map for the full map'],
  ['pinch', 'Pinch to zoom in or out'],
];
export function controls(touch: boolean, phone: boolean, short = false): string {
  if (touch) {
    let list = short ? TOUCH.slice(0, 3) : TOUCH;
    if (!short && phone) list = [...list, ['phone', 'Phone button to call a friend']];
    return `<dl class="bu-keys touch">${list.map(([k, v]) => `<div><dt>${icon(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  }
  let list = KEYS;
  if (phone) list = [...list.slice(0, 8), ['P', 'Phone'], ...list.slice(8)];
  if (short) list = list.filter(([k]) => ['W A S D', 'Shift', 'Space', 'Mouse', 'E', 'M', 'C', 'Esc'].includes(k));
  return `<dl class="bu-keys">${list.map(([k, v]) => `<div><dt>${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

const TIER: Record<Tier, string> = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
const WEATHER_OPTIONS: Record<WeatherKind, string> = { clear: 'Clear', cloudy: 'Cloudy', overcast: 'Overcast', rain: 'Rain', storm: 'Storm', fog: 'Fog' };
const TIMES: [string, number][] = [
  ['Morning', 7.2],
  ['Afternoon', 13],
  ['Sunset', 17.9],
  ['Night', 21.5],
];
export const DISCLAIMER = 'Unofficial fan project. Not affiliated with BITS Pilani.';

/** The public code of the game (build variable VITE_REPO_URL); '' hides the two links to it. */
const REPO = ((): string => {
  const u = String(import.meta.env.VITE_REPO_URL ?? '').trim().replace(/(\.git)?\/*$/, '');
  return /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '';
})();
/** which build this is: VITE_BUILD_ID, else the hash in this file's own built name */
const BUILD = String(import.meta.env.VITE_BUILD_ID ?? '').trim() || (/-([\w-]{8})\.js/.exec(import.meta.url)?.[1] ?? 'dev');

/** The issue form with what helps to find the bug filled in. Issues are public: nothing about the player goes in. */
export function bugLink(game: Game, repo = REPO): string {
  const p = game.player.body.position;
  const at = game.places.current ?? game.places.nearest(p.x, p.z, 150);
  const q = new URLSearchParams({
    template: 'bug_report.yml',
    where: `${at?.name ?? 'Campus'}, x ${Math.round(p.x)}, z ${Math.round(p.z)}, ${clock12(game.env.hours)}, ${game.env.weather}`,
    device: `${isPhone() ? 'phone' : 'computer'}, ${game.quality.tier} graphics, ${Math.round(game.fps)} fps, build ${BUILD}`,
  });
  return `${repo}/issues/new?${q}`;
}
const LINKS = REPO ? `<p class="bu-links"><a data-bug href="${esc(REPO)}/issues/new?template=bug_report.yml" target="_blank" rel="noopener">Report a bug</a><a href="${esc(REPO)}" target="_blank" rel="noopener">Contribute on GitHub</a></p>` : '';

export class PauseMenu implements Modal {
  readonly id = 'pause';
  readonly pause = true;
  readonly el: HTMLElement;
  private tab = 'menu';
  private sure = 0;

  constructor(
    private game: Game,
    private shell: Shell,
    private idcard: IdCard,
  ) {
    const seg = (name: string, items: [string, string][]) => `<div class="bu-seg" role="group" data-seg="${name}">${items.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="false">${l}</button>`).join('')}</div>`;
    this.el = html(`<section class="bu-center" role="dialog" aria-label="Pause menu"><div class="bu-panel bu-pause">
      <header><h2>Paused</h2><button type="button" class="bu-x" data-close aria-label="Close">${icon('close')}</button></header>
      <nav class="bu-tabs">${[['menu', 'Menu'], ['settings', 'Settings'], ['controls', 'Controls'], ['credits', 'Credits']].map(([i, l]) => `<button type="button" data-tab="${i}">${l}</button>`).join('')}</nav>
      <div class="bu-page" data-page="menu"><div class="bu-menu-top"><button type="button" class="bu-btn big" data-close data-focus>${icon('play')}Resume</button>
          <div class="bu-idrow"><button type="button" data-open="idcard" aria-label="Open your ID card"><canvas width="324" height="204"></canvas><span><b></b><small></small></span></button><button type="button" class="bu-btn alt" data-open="idcard" data-arg="edit">Edit</button></div></div>
        <div class="bu-tiles"><button type="button" data-open="map">${icon('map')}<b>Map</b></button><button type="button" data-open="album">${icon('album')}<b>Memories</b></button><button type="button" data-photo>${icon('camera')}<b>Photo</b></button><button type="button" data-home>${icon('home')}<b>Back to start</b></button></div>
        ${LINKS}<p class="bu-fine">${DISCLAIMER}</p></div>
      <div class="bu-page" data-page="settings" hidden>
        <div class="bu-set"><span>Time<output data-o="time"></output></span><div><input type="range" data-s="time" min="0" max="23.9" step="0.1" aria-label="Time" />${seg('time', TIMES.map(([l, h]) => [String(h), l]))}</div></div>
        <div class="bu-set"><span>Weather</span><div>${seg('weather', [['auto', 'Auto'], ...Object.entries(WEATHER_OPTIONS)])}</div></div>
        <div class="bu-set"><span>Volume<output data-o="volume"></output></span><div class="bu-line"><button type="button" class="bu-x" data-mute aria-label="Mute or unmute"></button><input type="range" data-s="volume" min="0" max="1" step="0.05" aria-label="Volume" /></div></div>
        <div class="bu-set"><span>Voices<small>Voices are AI-generated.</small></span><div>${seg('voices', [['on', 'On'], ['off', 'Off']])}</div></div>
        <div class="bu-set"><span>Camera speed<output data-o="sensitivity"></output></span><div><input type="range" data-s="sensitivity" min="0.3" max="2.5" step="0.1" aria-label="Camera speed" /></div></div>
        <div class="bu-set"><span>Graphics<small>Changes reload the page</small></span><div>${seg('quality', ALL_TIERS.map((t) => [t, TIER[t]]))}</div></div>
        <div class="bu-set" data-count><span>Visitor count<small></small></span><div><button type="button" class="bu-nocount" role="switch" data-nocount aria-checked="false">Don't count me</button></div></div>
        <div class="bu-set"><span>More</span><div class="bu-line"><button type="button" class="bu-btn alt" data-full>${icon('full')}Fullscreen</button><button type="button" class="bu-btn alt" data-reset>Reset progress</button></div></div></div>
      <div class="bu-page" data-page="controls" hidden></div>
      <div class="bu-page bu-cred" data-page="credits" hidden><p><b>${DISCLAIMER}</b> Made for alumni to revisit campus. All characters and dialogue are fictional.</p>
        <p>Map: © OpenStreetMap contributors, ODbL.</p><p>3D: three.js. Physics: Rapier. Character and motion: Mixamo X Bot.</p><p>Voices are AI-generated.</p><p>We made the buildings, icons and interface by hand. See CREDITS for the full list.</p>${LINKS}</div></div></section>`);
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      const v = Number(t.value);
      const s = shell.settings;
      if (t.dataset.s === 'time') game.env.setTime(v);
      else if (t.dataset.s === 'volume') {
        s.volume = v;
        s.muted = v === 0;
        shell.saveSettings();
      } else if (t.dataset.s === 'sensitivity') {
        s.sensitivity = v;
        shell.saveSettings();
      }
      this.sync();
    });
  }

  onOpen(): void {
    const p = loadProfile(this.game);
    this.idcard.paint($<HTMLCanvasElement>(this.el, '.bu-idrow canvas'));
    setText($(this.el, '.bu-idrow b'), p?.name || 'ID card');
    setText($(this.el, '.bu-idrow small'), typeof p?.batch === 'number' ? `Batch of ${p.batch}` : p?.name ? 'Visitor' : 'Add your name');
    this.el.querySelectorAll<HTMLAnchorElement>('[data-bug]').forEach((a) => (a.href = bugLink(this.game)));
    this.show(this.shell.stack.length ? 'menu' : this.tab);
  }

  private show(tab: string): void {
    this.tab = tab;
    this.sure = 0;
    this.el.querySelectorAll<HTMLElement>('[data-page]').forEach((p) => (p.hidden = p.dataset.page !== tab));
    this.el.querySelectorAll<HTMLElement>('[data-tab]').forEach((p) => p.setAttribute('aria-pressed', String(p.dataset.tab === tab)));
    if (tab === 'controls') $(this.el, '[data-page="controls"]').innerHTML = controls(this.shell.touch, this.shell.hasPhone);
    this.sync();
  }

  private autoSky = !new URLSearchParams(location.search).has('w');

  private sync(): void {
    const g = this.game;
    const s = this.shell.settings;
    const range = (id: string, v: number, text: string) => {
      const i = $<HTMLInputElement>(this.el, `[data-s="${id}"]`);
      if (Math.abs(Number(i.value) - v) > 0.001) i.value = String(v);
      i.style.setProperty('--p', `${((v - Number(i.min)) / (Number(i.max) - Number(i.min))) * 100}%`);
      setText($(this.el, `[data-o="${id}"]`), text);
    };
    range('time', g.env.hours, clock12(g.env.hours));
    range('volume', s.muted ? 0 : s.volume, s.muted ? 'Muted' : `${Math.round(s.volume * 100)}%`);
    range('sensitivity', s.sensitivity, `${s.sensitivity.toFixed(1)}x`);
    const press = (name: string, on: (v: string) => boolean) => this.el.querySelectorAll<HTMLElement>(`[data-seg="${name}"] button`).forEach((b) => b.setAttribute('aria-pressed', String(on(b.dataset.v!))));
    press('time', (v) => Math.abs(Number(v) - g.env.hours) < 0.06);
    press('weather', (v) => (this.autoSky ? v === 'auto' : v === g.env.weather));
    press('quality', (v) => v === g.quality.tier);
    press('voices', (v) => (v === 'on') === s.voices);
    const v = g.service<Visitors>('visitors');
    $(this.el, '[data-count]').hidden = !v;
    if (v) {
      $(this.el, '[data-nocount]').setAttribute('aria-checked', String(v.optOut));
      setText($(this.el, '[data-count] small'), { on: 'Batch and places explored, never your name', off: 'You are not counted', signal: 'Off, as your browser asks', none: 'Nobody is counted in this copy' }[v.state]);
    }
    $(this.el, '[data-mute]').innerHTML = icon(s.muted ? 'mute' : 'sound');
    setText($(this.el, '[data-reset]'), this.sure ? 'Confirm reset' : 'Reset progress');
  }

  private click(e: MouseEvent): void {
    const g = this.game;
    const sh = this.shell;
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) {
      if (e.target === this.el) sh.close();
      return;
    }
    const d = t.dataset;
    if ('close' in d) return sh.close();
    if (d.open) return sh.open(d.open, d.arg);
    if (d.tab) {
      sh.sfx('ui_click');
      return this.show(d.tab);
    }
    if ('photo' in d) {
      sh.closeAll();
      return sh.open('photo');
    }
    if ('home' in d) {
      sh.closeAll();
      const s = g.player.spawn;
      g.player.respawnAt(s.x, s.y, s.z);
      return;
    }
    if ('mute' in d) {
      sh.settings.muted = !sh.settings.muted;
      if (!sh.settings.muted && sh.settings.volume === 0) sh.settings.volume = 0.8;
      sh.saveSettings();
    } else if ('nocount' in d) {
      const v = g.service<Visitors>('visitors');
      if (v) v.optOut = !v.optOut;
    } else if ('full' in d) {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.().catch(() => g.events.emit('toast', { text: 'Yeh browser full screen nahi hone deta', kind: 'warn' }));
    } else if ('reset' in d) {
      if (this.sure++) {
        this.sure = 0;
        g.places.resetVisited();
        g.events.emit('toast', { text: 'Album khaali. Nayi shuruaat!', kind: 'info' });
      }
    } else if (d.v) {
      const name = t.parentElement!.dataset.seg;
      if (name === 'time') g.env.setTime(Number(d.v));
      else if (name === 'weather') {
        this.autoSky = d.v === 'auto';
        if (this.autoSky) g.env.setAutoWeather(true);
        else {
          g.env.setWeather(d.v as WeatherKind, true);
          g.env.update(0); // the world is paused: let the new sky show behind the menu
        }
      } else if (name === 'voices') {
        sh.settings.voices = d.v === 'on';
        sh.saveSettings();
      } else if (name === 'quality' && d.v !== g.quality.tier) {
        // quality.ts reads the plain string, so it must not go through save.set (which writes JSON)
        saveTier(d.v as Tier);
        const u = new URL(location.href);
        u.searchParams.set('q', d.v);
        location.href = u.href;
        return;
      }
    } else return;
    sh.sfx('ui_click');
    this.sync();
  }
}
