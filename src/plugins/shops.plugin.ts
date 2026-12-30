// The Shopping Complex: opening hours and shutters, the mart's list, the haircut, a table at Red Chillies
// and a word with everybody else behind a counter. The building is the hero model `shopping_complex`
// (blender/shopping_complex.py), which carries the MK_shop_* and MK_shutter_* markers used here.
//
// Offered to other plugins:
//   service 'shops'   isOpen(id), kit (bought items), cut, seated, state for tests
//   events  shop      { id, open }                 a shop opened or closed
//           bought    { shop, item, name }
//           keepsake  { id, title, text, place }   first-day kit complete, first haircut
//           foodEaten { joint: 'red_chillies', item, name }
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Hero, Marker } from '../world/hero';
import { BARBER, COUNTERS, CUTS, GOODS, KIT, LAUNDRY, RC, SHOPS, clock, dishKind, isOpen, next, weekday, type Cut, type HairStyle, type Item, type ShopInfo } from './shops/data';
import { makeDish, type Dish } from './shops/dishes';
import { HAIR_COLOURS, Hair } from './shops/hair';
import { Picker } from './shops/picker';
import { bend, hand, Sitter, type Seat } from './shops/pose';
import { Shutters } from './shops/shutters';
import type { Avatar } from '../player/avatar';
import { buildTemplate, Figure } from '../player/figure';
import type { Look } from '../player/looks';

export const order = 62;

const HERO = 'shopping_complex';

/** The barber: cream half-sleeve shirt worn out, dark trousers, a moustache, hair set with his own comb. */
const BARBER_LOOK: Look = {
  skin: 0x9a6a47, shirt: 0xe9e4d8, sleeve: 0xe9e4d8, arm: 0x9a6a47, pants: 0x35363c, shin: 0x35363c, foot: 0x1d1c1f, sole: 0x141416,
  hair: 0x17120f, hairStyle: 4, cap: -1, pack: -1, umbrella: 0x17171a, scale: 0.98, build: 1.05,
  top: 'shirt', collar: true, beard: 'tache', belt: 0x1a1a1c,
};

interface Saved {
  bought: Record<string, number>;
  kit: boolean;
  cut: HairStyle | 'zero' | null;
  beard: boolean;
  colour: number;
  cuts: number;
}

interface Haircut {
  cut: Cut;
  t: number;
  buzz: number;
  changed: boolean;
}

interface Table {
  seat: Seat;
  plate: THREE.Vector3;
  dish: Dish | null;
  item: Item | null;
  /** seconds until it is served */
  wait: number;
  bites: number;
  /** 1 .. 0 while the hand goes to the mouth */
  bite: number;
  bill: number;
}

export default function install(game: Game): void {
  // not awaited: the model may still be loading while the other plugins install
  void game.heroes.whenLoaded(HERO).then((hero) => hero && new Shops(game, hero));
}

class Shops {
  private saved: Saved;
  private picker: Picker;
  private sitter: Sitter;
  private hair = new Hair();
  private shutters: Shutters;
  private open = new Map<string, boolean>();
  private fade: HTMLElement;
  private slow = 0;
  private cutting: Haircut | null = null;
  private barber: Avatar | null = null;
  private barberAt: Marker | undefined;
  private table: Table | null = null;
  private menu: Item[] = [];
  private laundryAt = -1;
  private queueUntil = -1;
  private day: number;
  private hintText: string | null = null;
  private timers: { at: number; run: () => void }[] = [];
  private cost = 0;
  /** the free chair, bench or barber's chair in reach: one interactable follows it */
  private spot = new THREE.Vector3(0, -999, 0);
  private near: { m: Marker; kind: 'chair' | 'table' } | null = null;
  private chairs: { m: Marker; kind: 'chair' | 'table' }[] = [];
  private camFrom = new THREE.Vector3();
  private camAt = new THREE.Vector3();
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();

  constructor(
    private game: Game,
    private hero: Hero,
  ) {
    this.saved = { bought: {}, kit: false, cut: null, beard: false, colour: 0, cuts: 0, ...game.save.get<Partial<Saved>>('shops', {}) };
    this.day = weekday(game.url);
    this.picker = new Picker(game);
    this.sitter = new Sitter(game);
    this.fade = document.createElement('div');
    this.fade.className = 'sh-fade';
    game.ui.appendChild(this.fade);
    for (const s of SHOPS) this.open.set(s.id, isOpen(s, game.env.hours, this.day));
    this.shutters = new Shutters(
      game,
      hero.markers.filter((m) => m.type === 'shutter'),
      (name) => !this.open.get(this.shopOf(name)?.id ?? ''),
    );
    this.menu = this.readMenu();
    this.counters();
    this.seats();
    this.closedPrompts();
    this.wearHair();
    game.events.on('friendArrived', ({ id }) => this.friendLate(id));
    game.events.on('teleport', () => this.cancel());
    game.services.set('shops', this.api());
    game.add(this);
  }

  private api() {
    const self = this;
    return {
      isOpen: (id: string) => self.open.get(id) ?? false,
      get kit() {
        return { ...self.saved.bought };
      },
      get cut() {
        return { style: self.saved.cut, beard: self.saved.beard, colour: HAIR_COLOURS[self.saved.colour] };
      },
      get seated() {
        return self.sitter.seat ? (self.cutting ? 'salon' : self.table ? 'red_chillies' : 'bench') : null;
      },
      get table() {
        const t = self.table;
        return t ? { item: t.item?.id ?? null, served: !!t.dish, bites: t.bites, bill: t.bill } : null;
      },
      get cost() {
        return self.cost;
      },
    };
  }

  // ------------------------------------------------------------------------------------------ helpers
  private marker(name: string): Marker | undefined {
    return this.hero.markers.find((m) => m.type === 'shop' && m.name === name);
  }

  private shopOf(shutter: string): ShopInfo | undefined {
    return SHOPS.find((s) => s.shutters.includes(shutter));
  }

  private info(id: string): ShopInfo {
    return SHOPS.find((s) => s.id === id)!;
  }

  private sfx(name: string, p?: { x: number; y: number; z: number }, volume = 0.8, pitch = 1): void {
    this.game.events.emitAny('sfx', p ? { name, x: p.x, y: p.y, z: p.z, volume, pitch } : { name, volume, pitch });
  }

  private say(who: string, text: string, p: { x: number; y: number; z: number }, up = 0.8): void {
    this.game.events.emit('say', { who, text, x: p.x, y: p.y + up, z: p.z });
  }

  private toast(text: string, kind: 'info' | 'place' = 'info', ms = 3400): void {
    this.game.events.emit('toast', { text, kind, ms });
  }

  private hint(text: string | null): void {
    if (text === this.hintText) return;
    this.hintText = text;
    this.game.events.emit('hint', { text, id: 'shops' });
  }

  /** Runs on game time, so a pause holds it. */
  private later(seconds: number, run: () => void): void {
    this.timers.push({ at: this.game.elapsed + seconds, run });
  }

  /** The salon's cut goes on the player's head; the hair the player came with is hidden under it. */
  private wearHair(): void {
    const v = this.saved;
    this.hair.wear(this.game.player.avatar, v.cut, v.beard, v.colour);
    this.game.player.setOwnHair(v.cut === null);
  }

  private store(): void {
    this.game.save.set('shops', this.saved);
  }

  private add(id: string, position: { x: number; y: number; z: number }, radius: number, label: () => string | null, onUse: () => void, priority = 0.1): void {
    this.game.interact.add({ id: `shops:${id}`, position, radius, label, onUse, priority });
  }

  // ----------------------------------------------------------------------------------------- counters
  private counters(): void {
    const mart = this.marker('mart_counter');
    if (mart) this.add('mart', mart.position, 1.7, () => (this.open.get('mart') ? 'Buy supplies' : null), () => this.shop(mart));

    const chair = this.marker('salon_chair');
    if (chair) this.add('salon', chair.position, 1.7, () => (this.open.get('salon') ? 'Get a haircut' : null), () => this.rates(chair));
    this.barberAt = this.marker('salon_barber2');

    const wash = this.marker('laundry_counter');
    if (wash)
      this.add('laundry', wash.position, 1.8, () => (!this.open.get('laundry') ? null : this.laundryAt < 0 ? 'Drop off laundry' : 'Pick up laundry'), () => this.laundry(wash));

    for (const [id, c] of Object.entries(COUNTERS)) {
      const m = this.marker(c.marker);
      if (!m) continue;
      const s = SHOPS.find((q) => q.id === id);
      this.add(id, m.position, 1.8, () => (!s || this.open.get(id) ? c.label : null), () => {
        this.sfx(c.sfx, m.position);
        this.say(s?.who ?? 'Parlour wali didi', next(c.lines), m.position);
      });
    }
  }

  private shop(at: Marker): void {
    const kit = () => KIT.filter((g) => this.saved.bought[g.id]).length;
    const who = this.info('mart').who;
    this.say(who, kit() ? 'Aur kya chahiye?' : 'Naye ho? Balti, mug, gadda, taala. Sab yahin.', at.position);
    this.picker.open({
      title: 'Saamaan ki list',
      sub: `Shetty Mart, ${clock(this.info('mart').open)} se ${clock(this.info('mart').close)}`,
      items: GOODS,
      colour: '#7e2f33',
      close: 'Done',
      stay: true,
      mark: (g) => (this.saved.bought[g.id] ? (this.saved.bought[g.id] > 1 ? `${this.saved.bought[g.id]} baar liya` : 'Le liya') : null),
      foot: () => (this.saved.kit ? 'First day kit poora hai' : `First day kit: ${kit()}/${KIT.length}`),
      pick: (g) => {
        this.saved.bought[g.id] = (this.saved.bought[g.id] ?? 0) + 1;
        this.sfx('coin', at.position);
        this.sfx('pickup', undefined, 0.5);
        this.toast(g.toast);
        this.say(who, g.line, at.position);
        this.game.events.emitAny('bought', { shop: 'supermarket', item: g.id, name: g.name });
        if (!this.saved.kit && kit() === KIT.length) {
          this.saved.kit = true;
          this.later(1.4, () => {
            this.toast('First day kit complete. Ab room dhoondo!', 'place', 4600);
            this.say(who, 'Balti, mug, gadda, taala. Ab tum officially hosteller ho.', at.position);
            this.game.events.emitAny('keepsake', { id: 'shops:first_day_kit', title: 'First day kit', text: 'Balti, mug, gadda aur teen taale', place: 'supermarket' });
          });
        }
        this.store();
      },
    });
  }

  private laundry(at: Marker): void {
    const who = this.info('laundry').who;
    if (this.laundryAt < 0) {
      this.laundryAt = this.game.elapsed + 75;
      this.sfx('paper', at.position);
      this.say(who, next(LAUNDRY.give), at.position);
      this.toast(`Token no. ${40 + Math.floor(Math.random() * 59)} mila. Thodi der mein aana.`);
    } else if (this.game.elapsed < this.laundryAt) {
      this.say(who, next(LAUNDRY.wait), at.position);
    } else {
      this.laundryAt = -1;
      this.sfx('pickup', at.position);
      this.say(who, next(LAUNDRY.back), at.position);
      this.toast('Kapde mil gaye. Moze: 7. Sahi suna, 7.');
    }
  }

  // -------------------------------------------------------------------------------------------- hours
  private closedPrompts(): void {
    for (const s of this.shutters.list) {
      const shop = this.shopOf(s.name);
      if (!shop) continue;
      this.add(`closed:${s.name}`, s.mid, Math.max(1.7, s.w / 2 + 0.5), () => (s.want === 1 ? `${shop.name} closed · Check hours` : null), () => {
        this.sfx('clang', s.mid, 0.4);
        const days = shop.weekdays ? 'Mon-Fri ' : '';
        this.say(shop.who, `${next(shop.closed)} (${days}${clock(shop.open)} se ${clock(shop.close)})`, s.mid, 0.6);
      });
    }
  }

  private inside(s: ShopInfo): boolean {
    const z = this.game.heroes.currentZone;
    return !!z && z.startsWith(HERO + ':') && s.zones.includes(z.slice(HERO.length + 1));
  }

  private clockwork(): void {
    const g = this.game;
    const p = g.player.body.position;
    const near = Math.hypot(p.x - this.hero.centre.x, p.z - this.hero.centre.z) < 60;
    for (const s of SHOPS) {
      const open = isOpen(s, g.env.hours, this.day);
      const was = this.open.get(s.id)!;
      if (open !== was) {
        this.open.set(s.id, open);
        g.events.emitAny('shop', { id: s.id, open });
        if (!open && this.inside(s)) this.say(s.who, 'Band kar rahe hain, jaldi jaldi.', this.v.set(p.x, p.y + 1, p.z));
      }
      // nobody is ever locked in: the shutter waits until the shop is empty
      const down = !open && !this.inside(s) ? 1 : 0;
      for (const sh of this.shutters.list) {
        if (!s.shutters.includes(sh.name) || sh.want === down) continue;
        sh.want = down;
        if (near) this.sfx('clang', sh.mid, 0.5, 0.8);
      }
    }
  }

  // -------------------------------------------------------------------------------------------- seats
  private seats(): void {
    for (const m of this.hero.markers) {
      if (m.type === 'seat') this.chairs.push({ m, kind: m.name.startsWith('rc_') ? 'table' : 'chair' });
      // the tables kept free for the player carry one marker with the offsets of their four chairs
      if (m.type === 'shop' && m.name.startsWith('rc_table')) {
        const sx = Number(m.extras.seat_x);
        const sy = Number(m.extras.seat_y);
        const fx = Math.sin(m.heading);
        const fz = Math.cos(m.heading);
        for (const i of [-1, 1])
          for (const j of [-1, 1]) {
            const position = new THREE.Vector3(m.position.x + fx * sx * i + fz * sy * j, m.position.y - 0.75 + Number(m.extras.seat_h), m.position.z + fz * sx * i - fx * sy * j);
            this.chairs.push({ m: { ...m, name: `${m.name}:${i}${j}`, position, heading: i > 0 ? m.heading + Math.PI : m.heading }, kind: 'table' });
          }
      }
    }
    this.add(
      'seat',
      this.spot,
      1.35,
      () => (this.near && this.game.player.body.grounded ? (this.near.kind === 'table' ? (this.open.get('rc') ? 'Get a table' : null) : 'Sit') : null),
      () => this.near && (this.near.kind === 'table' ? this.takeTable(this.near.m) : this.sit(this.near.m)),
      0,
    );
  }

  private findSeat(): void {
    const p = this.game.player.body.position;
    let best = 1.35 * 1.35;
    this.near = null;
    for (const c of this.chairs) {
      const dx = c.m.position.x - p.x;
      const dz = c.m.position.z - p.z;
      const d = dx * dx + dz * dz;
      if (d < best && Math.abs(c.m.position.y - 0.46 - p.y) < 0.7) {
        best = d;
        this.near = c;
      }
    }
    if (this.near) this.spot.copy(this.near.m.position).setY(this.near.m.position.y + 0.4);
    else this.spot.y = -999;
  }

  private seatOf(m: Marker): Seat {
    return { x: m.position.x, y: m.position.y, z: m.position.z, heading: m.heading };
  }

  private sit(m: Marker): void {
    this.sitter.sit(this.seatOf(m), () => this.hint(null));
    this.hint('Move to get up');
  }

  // -------------------------------------------------------------------------------------- Red Chillies
  /** Names and prices come from the menu board in the model, so card and board never disagree. */
  private readMenu(): Item[] {
    const text = String(this.hero.markers.find((m) => m.type === 'info' && m.name === 'rc_menu')?.extras.text ?? '');
    const out: Item[] = [];
    for (const line of text.split('|')) {
      const m = /^(.+?)\s+(\d+)$/.exec(line.trim());
      if (m) out.push({ id: m[1].toLowerCase().replace(/\W+/g, '_'), name: m[1], price: Number(m[2]) });
    }
    return out;
  }

  private takeTable(m: Marker): void {
    const g = this.game;
    const h = g.env.hours;
    const weekend = this.day === 0 || this.day >= 5;
    if (weekend && h >= 19.5 && h < 21 && g.elapsed > this.queueUntil) {
      this.say('Waiter', RC.waiting, m.position, 1.2);
      this.picker.open({
        title: 'Weekend ki bheed',
        sub: 'Aage chhe treat wale group hain',
        colour: '#b3202a',
        close: 'Go to the mess',
        items: [
          { id: 'wait', name: 'Join waitlist', note: 'Ek ghanta bahar khade rahenge', price: 0 },
          { id: 'plead', name: 'Ask for a table for two', note: 'Ho sakta hai chal jaaye', price: 0 },
        ],
        pick: (it) => {
          this.queueUntil = g.elapsed + 900;
          if (it.id === 'plead') {
            this.say('Waiter', 'Do bolte ho, das aate ho. Chalo, jaldi baitho.', m.position, 1.2);
            this.seatTable(m);
            return;
          }
          this.black(0.9, () => {
            g.env.setTime(h + 1);
            this.toast('Ek ghanta baad... naam pukaara gaya!', 'info', 3800);
            this.seatTable(m);
          });
        },
      });
      return;
    }
    this.seatTable(m);
  }

  private seatTable(m: Marker): void {
    const seat = this.seatOf(m);
    this.sitter.sit(seat, () => this.leaveTable());
    if (!this.sitter.seat) return;
    const fx = Math.sin(seat.heading);
    const fz = Math.cos(seat.heading);
    // table top is 0.75 above the floor, the chair 0.475
    this.table = { seat, plate: new THREE.Vector3(seat.x + fx * 0.44, seat.y + 0.282, seat.z + fz * 0.44), dish: null, item: null, wait: 0, bites: 0, bite: 0, bill: 0 };
    this.say('Waiter', next(RC.greet), this.beside(seat));
  }

  private beside(s: Seat): THREE.Vector3 {
    return this.v.set(s.x - Math.sin(s.heading) * 0.8, s.y + 0.5, s.z - Math.cos(s.heading) * 0.8);
  }

  private leaveTable(): void {
    const t = this.table;
    this.table = null;
    this.hint(null);
    if (!t) return;
    t.dish?.group.removeFromParent();
    if (t.bill) {
      this.toast(`Bill: Rs ${t.bill}. "Baad mein UPI karta hoon." Kisi ne nahi kiya.`, 'info', 4200);
      this.sfx('coin', t.plate);
    }
  }

  private askMenu(t: Table): void {
    this.picker.open({
      title: 'Red Chilly Restaurant',
      sub: `${clock(this.info('rc').open)} se ${clock(this.info('rc').close)} tak`,
      colour: '#b3202a',
      items: this.menu,
      close: 'Cancel',
      foot: () => (t.bill ? `Abhi tak: Rs ${t.bill}` : 'Treat kiski hai?'),
      pick: (it) => {
        if (this.table !== t) return;
        t.item = it;
        t.wait = 4.5 + Math.random() * 2;
        this.say('Waiter', next(RC.order), this.beside(t.seat));
        this.sfx('sizzle', this.marker('rc_table12')?.position ?? t.plate, 0.35);
      },
    });
  }

  private dine(t: Table, dt: number): void {
    const g = this.game;
    if (t.item && !t.dish) {
      t.wait -= dt;
      if (t.wait <= 0) {
        t.dish = makeDish(dishKind(t.item.name));
        t.dish.group.position.copy(t.plate);
        t.dish.group.rotation.y = t.seat.heading + Math.PI;
        g.scene.add(t.dish.group);
        t.bites = 4;
        t.bill += t.item.price;
        this.sfx('plates', t.plate);
        this.say('Waiter', `${next(RC.serve)} ${t.item.name}.`, this.beside(t.seat));
        this.later(2.4, () => this.table === t && this.friendSays(RC.friends));
      }
    }
    if (t.bite > 0) {
      const before = t.bite;
      t.bite = Math.max(0, t.bite - dt / 1.5);
      if (before > 0.45 && t.bite <= 0.45) {
        this.sfx('eat', undefined, 0.5);
        t.bites--;
        t.dish?.left(t.bites / 4);
        if (t.bites === 0 && t.item) {
          g.events.emitAny('foodEaten', { joint: 'red_chillies', item: t.item.id, name: t.item.name });
          this.toast(`${t.item.name} khatam. Plate chamka di.`);
        }
      }
    }
    if (t.bites === 0 && t.dish && t.bite === 0) {
      t.dish.group.removeFromParent();
      t.dish = null;
      t.item = null;
    }
    const use = !g.input.uiCapture && this.sitter.t > 0.5 && g.input.wasPressed('interact');
    const key = g.interact.keyLabel;
    if (t.dish) {
      this.hint(`<b>${key}</b> Eat: ${t.item!.name}`);
      if (use && t.bite === 0) t.bite = 1;
    } else if (t.item) this.hint('Food on the way…');
    else {
      this.hint(`<b>${key}</b> See the menu`);
      if (use) this.askMenu(t);
    }
    if (use) g.input.consume('interact');
    const av = g.player.avatar;
    if (av && t.bite > 0) {
      const k = Math.sin(t.bite * Math.PI);
      const s = t.seat;
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      this.v.copy(t.plate).setY(t.plate.y + 0.07);
      this.v2.set(s.x + fx * 0.2, s.y + 0.66, s.z + fz * 0.2);
      hand(av, 'Right', this.v.lerp(this.v2, THREE.MathUtils.smoothstep(1 - t.bite, 0.25, 0.55) * (1 - THREE.MathUtils.smoothstep(1 - t.bite, 0.65, 0.95))), -fz, fx, Math.min(1, k * 2.5));
      bend(av, 'Head', 0.22 * k, 0, 1);
    }
  }

  /** A friend who is walking along says one of the lines. Works with whatever the friends plugin offers. */
  private friendSays(lines: string[], id?: string): void {
    const svc = this.game.service<any>('friends');
    if (!svc) return;
    try {
      const raw = id ? [id] : typeof svc.following === 'function' ? svc.following() : (svc.following ?? svc.followers ?? []);
      const list = [...raw].map((f: any) => (typeof f === 'string' ? svc.get?.(f) : f)).filter(Boolean);
      const f = list[Math.floor(Math.random() * list.length)];
      const at = f?.position ?? f?.pos ?? f;
      if (typeof at?.x !== 'number' || typeof at?.z !== 'number') return;
      this.game.events.emit('say', { who: String(f.name ?? 'Dost'), text: next(lines), x: at.x, y: (at.y ?? this.game.player.body.position.y) + 1.9, z: at.z });
    } catch (err) {
      console.warn('[shops] friends service did not answer', err);
    }
  }

  private friendLate(id: string): void {
    if (this.table) this.later(1.2, () => this.table && this.friendSays(RC.late, id));
  }

  // --------------------------------------------------------------------------------------------- salon
  private rates(at: Marker): void {
    this.say(this.info('salon').who, next(BARBER.greet), at.position, 1.1);
    this.picker.open({
      title: 'Maharaja Hair Dressers',
      sub: 'God made man, we make them handsome',
      colour: '#1f4f8f',
      items: CUTS,
      close: 'Cancel',
      foot: () => (this.saved.cuts ? `Ab tak ${this.saved.cuts} baar baithe ho` : 'Pehli baar? Dard nahi hoga.'),
      pick: (cut) => this.startCut(at, cut),
    });
  }

  private startCut(at: Marker, cut: Cut): void {
    const g = this.game;
    const seat = this.seatOf(at);
    this.sitter.sit(seat, () => this.endCut());
    if (!this.sitter.seat) return;
    this.sitter.locked = true;
    this.cutting = { cut, t: 0, buzz: 0.6, changed: false };
    this.hint(null);
    // seen from the mirror, a little to one side
    const fx = Math.sin(seat.heading);
    const fz = Math.cos(seat.heading);
    this.camAt.set(seat.x, seat.y + 0.66, seat.z);
    this.camFrom.set(seat.x + fx * 1.06 + fz * 0.34, seat.y + 0.84, seat.z + fz * 1.06 - fx * 0.34);
    g.follow.override = (cam) => {
      cam.position.copy(this.camFrom);
      cam.position.y += Math.sin(g.elapsed * 0.6) * 0.015;
      cam.lookAt(this.camAt);
      if (g.player.avatar) g.player.avatar.root.visible = true;
    };
    void this.callBarber();
    this.later(0.5, () => this.cutting && this.say(this.info('salon').who, next(BARBER.busy), at.position, 1.0));
  }

  private async callBarber(): Promise<void> {
    if (!this.barberAt) return;
    if (!this.barber) {
      // one of the crowd's own bodies, at the level of detail of the player (he works right next to the camera)
      const fig = new Figure(await buildTemplate(this.game.quality.npcCount <= 14 ? 6000 : 13000));
      fig.setLook(BARBER_LOOK, false);
      fig.mesh.castShadow = true;
      fig.mesh.frustumCulled = false;
      fig.root.visible = true;
      this.barber = fig.avatar;
    }
    if (!this.cutting) return;
    this.barber.root.position.copy(this.barberAt.position);
    this.barber.root.rotation.y = this.barberAt.heading;
    this.game.scene.add(this.barber.root);
  }

  private snip(c: Haircut, dt: number): void {
    const g = this.game;
    const s = this.sitter.seat;
    if (!s) return;
    c.t += dt;
    const working = c.t < 5.4;
    c.buzz -= dt;
    if (working && c.buzz <= 0) {
      const head = this.v.set(s.x, s.y + 0.8, s.z);
      if (c.cut.massage) this.sfx('clap', head, 0.5, 0.8);
      else this.sfx('clippers', head, 0.7, 0.95 + Math.random() * 0.1);
      c.buzz = c.cut.massage ? 0.32 : 1.25;
    }
    // the head is pushed about; the hands work above it
    const av = g.player.avatar;
    const tilt = working ? Math.sin(c.t * 1.3) * 0.16 : 0;
    if (av) {
      bend(av, 'Head', working ? 0.12 : -0.05, tilt, 1);
      if (c.cut.massage && working) bend(av, 'Neck', Math.sin(c.t * 19) * 0.05, 0, 1);
    }
    const b = this.barber;
    if (b?.root.parent) {
      b.setLocomotion(0, dt);
      b.update(dt);
      b.root.updateWorldMatrix(true, true);
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      const beat = c.cut.massage ? Math.sin(c.t * 19) * 0.03 : Math.sin(c.t * 5) * 0.035;
      const w = working ? 1 : 0.35;
      for (const k of [-1, 1] as const) {
        // the head's own right is (-fz, fx)
        this.v2.set(s.x - fz * 0.15 * k - fx * 0.04, s.y + 0.86 + beat * k, s.z + fx * 0.15 * k - fz * 0.04);
        hand(b, k > 0 ? 'Right' : 'Left', this.v2, -fz * k * 0.8, fx * k * 0.8, w);
      }
    }
    if (c.t > 4.8 && !c.changed) {
      c.changed = true;
      this.black(0.35, () => {
        const v = this.saved;
        if (c.cut.style) v.cut = c.cut.style;
        if (c.cut.beard) v.beard = !v.beard;
        if (c.cut.colour) {
          v.colour = (v.colour + 1) % HAIR_COLOURS.length;
          v.cut = v.cut && v.cut !== 'zero' ? v.cut : 'side';
        }
        v.cuts++;
        this.store();
        this.wearHair();
        this.later(0.6, () => {
          if (this.cutting !== c) return;
          this.say(this.info('salon').who, next(c.cut.done), s, 1.0);
          this.sfx('coin');
          const cutName = c.cut.feedbackName ?? c.cut.name;
          this.toast(`${cutName}: Rs ${c.cut.price}. ${c.cut.massage ? 'Dimaag halka.' : 'Naya look!'}`);
          this.game.events.emitAny('bought', { shop: 'hair_salon', item: c.cut.id, name: c.cut.name });
          if (v.cuts === 1) this.game.events.emitAny('keepsake', { id: 'shops:first_haircut', title: 'Pehla campus haircut', text: `${cutName}, Shop No. 3`, place: 'hair_salon' });
        });
      });
    }
    if (c.t > 7) {
      this.sitter.locked = false;
      this.hint(`<b>${g.interact.keyLabel}</b> Get up`);
      if (c.t > 14 || (!g.input.uiCapture && g.input.wasPressed('interact'))) {
        g.input.consume('interact');
        this.sitter.stand();
      }
    }
  }

  private endCut(): void {
    this.cutting = null;
    this.game.follow.override = null;
    this.barber?.root.removeFromParent();
    this.hint(null);
  }

  // --------------------------------------------------------------------------------------------- frame
  /** Fades to black, runs `then` in the dark, holds for `hold` seconds and fades back. */
  private black(hold: number, then: () => void): void {
    this.fade.classList.add('on');
    this.later(0.5, () => {
      then();
      this.later(hold, () => this.fade.classList.remove('on'));
    });
  }

  /** Something took the player away (map travel): everything here ends at once. */
  private cancel(): void {
    if (this.picker.isOpen) this.picker.close();
    this.sitter.stand();
    this.timers.length = 0;
    this.fade.classList.remove('on');
  }

  update(dt: number): void {
    const t0 = performance.now();
    const g = this.game;
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.timers[i].at > g.elapsed) continue;
      const [t] = this.timers.splice(i, 1);
      t.run();
    }
    const p = g.player.body.position;
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.15;
      this.clockwork();
      if (g.player.mode === 'foot') this.findSeat();
      this.wearHair();
    }
    this.shutters.update(dt, p.x, p.z);
    if (this.sitter.update(dt)) {
      if (this.cutting) this.snip(this.cutting, dt);
      else if (this.table) this.dine(this.table, dt);
    }
    this.cost += (performance.now() - t0 - this.cost) * 0.05;
  }
}
