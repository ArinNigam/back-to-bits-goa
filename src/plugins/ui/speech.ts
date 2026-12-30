// Speech bubbles anchored in the world, and subtitles for lines without a position.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { gendered } from '../../core/gender';
import { esc, html } from './dom';
import type { Shell } from './shell';

interface Bubble {
  el: HTMLElement;
  who: string;
  pos: THREE.Vector3;
  left: number;
  w: number;
  h: number;
  x: number;
  y: number;
  on: boolean;
  tr: string;
}

const MAX = 4;
const REACH = 30;

export class Speech {
  private list: Bubble[] = [];
  private free: Bubble[] = [];
  private subs: HTMLElement;
  private subList: { el: HTMLElement; left: number }[] = [];
  private v = new THREE.Vector3();

  constructor(
    private game: Game,
    private shell: Shell,
  ) {
    this.subs = html('<div class="bu-subs" aria-live="polite"></div>');
    shell.root.appendChild(this.subs);
    game.events.on('say', (s) => {
      // "{raha|rahi}" is resolved by whoever speaks. A line that reaches here with it (a friend's line sent
      // straight to the screen by the food, shop and mess code) goes by the name on the bubble.
      if (s.text.indexOf('{') >= 0) {
        const lines = game.service<{ lines?: { isWoman(name: string): boolean } }>('npc')?.lines;
        s = { ...s, text: gendered(s.text, !!lines?.isWoman(s.who)) };
      }
      const secs = (s.ms ?? 1900 + s.text.length * 60) / 1000;
      if (s.x === undefined || s.z === undefined) this.subtitle(s.who, s.text, secs);
      else this.bubble(s.who, s.text, secs, s.x, s.y ?? game.campus.heightAt(s.x, s.z) + 1.75, s.z);
    });
  }

  private subtitle(who: string, text: string, secs: number): void {
    const el = html(`<div class="bu-sub">${who ? `<b>${esc(who)}</b>` : ''}<span>${esc(text)}</span></div>`);
    this.subs.appendChild(el);
    this.subList.push({ el, left: secs });
    while (this.subList.length > 2) this.subList.shift()!.el.remove();
  }

  private bubble(who: string, text: string, secs: number, x: number, y: number, z: number): void {
    // one bubble per speaker: a new line replaces the old one
    let b = this.list.find((q) => q.who === who && q.pos.distanceToSquared(this.v.set(x, y, z)) < 9);
    if (!b) {
      if (this.list.length >= MAX) this.drop(0);
      b = this.free.pop();
      if (!b) {
        b = { el: html('<div class="bu-say"></div>'), who, pos: new THREE.Vector3(), left: 0, w: 0, h: 0, x: 0, y: 0, on: false, tr: '' };
        this.shell.root.appendChild(b.el);
      }
      this.list.push(b);
    }
    b.who = who;
    b.pos.set(x, y, z);
    b.left = secs;
    b.el.innerHTML = `${who ? `<b>${esc(who)}</b>` : ''}<span>${esc(text)}</span>`;
    b.el.classList.remove('on');
    b.on = false;
    // measured once, never during the frame loop
    b.w = b.el.offsetWidth;
    b.h = b.el.offsetHeight;
  }

  private drop(i: number): void {
    const [b] = this.list.splice(i, 1);
    b.el.classList.remove('on');
    b.on = false;
    this.free.push(b);
  }

  update(dt: number): void {
    for (let i = this.subList.length - 1; i >= 0; i--) {
      const s = this.subList[i];
      s.left -= dt;
      if (s.left <= 0) {
        s.el.remove();
        this.subList.splice(i, 1);
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      this.list[i].left -= dt;
      if (this.list[i].left <= 0) this.drop(i);
    }
  }

  late(): void {
    if (!this.list.length) return;
    const cam = this.game.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const b of this.list) {
      const far = b.pos.distanceTo(cam.position) > REACH;
      const v = this.v.copy(b.pos);
      v.y += 0.35;
      v.project(cam);
      const show = !far && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.1;
      if (show !== b.on) {
        b.on = show;
        b.el.classList.toggle('on', show);
      }
      if (!show) continue;
      b.x = Math.min(w - b.w / 2 - 8, Math.max(b.w / 2 + 8, (v.x * 0.5 + 0.5) * w));
      b.y = Math.min(this.shell.viewBottom, Math.max(b.h + this.shell.viewTop, (0.5 - v.y * 0.5) * h));
    }
    // gentle stacking: lift a bubble that would cover an earlier one
    for (let i = 1; i < this.list.length; i++) {
      const a = this.list[i];
      if (!a.on) continue;
      for (let j = 0; j < i; j++) {
        const o = this.list[j];
        if (o.on && Math.abs(a.x - o.x) < (a.w + o.w) / 2 + 6 && a.y > o.y - o.h - 8 && a.y - a.h - 8 < o.y) a.y = o.y - o.h - 10;
      }
    }
    for (const b of this.list) {
      if (!b.on) continue;
      b.y = Math.max(b.h + 8, b.y);
      const tr = `translate3d(${(b.x - b.w / 2).toFixed(1)}px,${(b.y - b.h).toFixed(1)}px,0)`;
      if (tr !== b.tr) b.el.style.transform = b.tr = tr;
    }
  }
}
