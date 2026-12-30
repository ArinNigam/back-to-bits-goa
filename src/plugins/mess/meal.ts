// A meal, from "Thali lo" to "Plate rakho", plus everything around it in the three halls: covered or full
// trays, the board of the day, how crowded it is, washing hands, sitting down without a plate.
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';
import { Boards } from './boards';
import { counterFood, plateGeometry, portions } from './food';
import { lightInterior, roomEnvironment } from './look';
import { clock, crowdAt, dayMenu, DAY_NAMES, dishList, mealAt, MEALS, nextMeal, SLOT_ORDER, type Dish, type Dishes, type MealId, type Slot } from './menu';
import { carry, eat, sit, wash } from './pose';

export const HALLS: Record<string, { place: string; name: string; plate: 'round' | 'square'; nc: string }> = {
  mess_a: { place: 'a_mess', name: 'A-Mess', plate: 'round', nc: 'ANC' },
  mess_c: { place: 'c_mess', name: 'C-Mess', plate: 'square', nc: 'CNC' },
  mess_d: { place: 'd_mess', name: 'D-Mess', plate: 'round', nc: 'DNC' },
};

interface Row {
  o: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
  half: number;
  step: number;
  off: number;
  n: number;
  no: Set<string>;
}

interface Station {
  slot: Slot;
  order: number;
  pos: THREE.Vector3;
  well: THREE.Vector3;
}

interface Hall {
  id: string;
  place: string;
  name: string;
  nc: string;
  hero: Hero;
  rows: Row[];
  stations: Station[];
  plates: Marker | undefined;
  ret: Marker | undefined;
  eaters: Marker[];
  food: THREE.Mesh;
  lids: THREE.Mesh;
  /** meal the trays currently show; undefined = not built yet */
  shown: MealId | null | undefined;
  day: number;
  inv: THREE.Matrix4;
  box: THREE.Box3;
  crowd: number;
}

type Phase = 'none' | 'carry' | 'eat' | 'full' | 'sit' | 'wash' | 'drop';

const SERVE: Partial<Record<Slot, string[]>> = {
  sabzi1: ['{d}. Aur chahiye?', '{d}, garam hai!'],
  sabzi2: ['{d} bhi lo.', 'Thodi {d}?'],
  dal: ['{d}. Chawal pe daal doon?', '{d}, ek karchi.'],
  rice: ['{d}. Pahaad mat banao!', '{d}, thoda ya zyada?'],
  roti: ['Roti kitni?', 'Garam roti, abhi utri hai.'],
  curd: ['{d} lo, garmi hai.'],
  salad: ['{d}. Pyaaz zyada hai aaj.'],
  crisp: ['{d}! Ek hi, line lambi hai.'],
  sweet: ['{d}. Ek hi milega!', '{d}... theek hai, do le lo.'],
  extra: ['{d}. Aaj special hai.'],
  pickle: ['{d}, thoda sa.'],
  drink: ['{d} yahan hai.'],
};

const TALK: Record<MealId, string[]> = {
  breakfast: ['8 baje ki class hai, jaldi kha.', 'Aaj itni subah kaise uth gaya?', 'Paratha ek aur le {aata|aati} hoon.', 'Attendance zero percent hai, phir bhi jaa {raha|rahi} hoon.'],
  lunch: ['Dal theek hai aaj.', 'Lunch ke baad seedha room. Lite.', 'Tut mein kya tha?', 'Extra papad mila kya?', 'Mess badalna hai next month?'],
  snacks: ['Chai ke bina shaam adhoori hai.', 'Lib chalega iske baad?', 'Do plate le {aaya|aayi}, share kar le.'],
  dinner: ['Raat ko NC pe milte hain.', 'Aaj movie lag rahi hai audi mein.', 'Roti ka raaz: line mein sabse pehle aao.', 'Compre abhi door hai, lite le.', 'Kal eval hai aur tu meetha dhoond raha hai.'],
  night: ['Do baje tak khula hai, aaram se.', 'Maggi is an emotion, bhai.', 'Assignment 11:59 tha na? Ab kha le.', 'Kal ki 8 baje wali class? Kaunsi class?'],
};

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

export class Mess implements System {
  readonly halls: Hall[] = [];
  private boards: Boards;
  private foodMat: THREE.MeshStandardMaterial;
  private steelMat: THREE.MeshStandardMaterial;
  private active: Hall | null = null;
  private slow = 0;
  private lastCrowd = 0;

  phase: Phase = 'none';
  private hall: Hall | null = null;
  private taken: [Slot, Dish, number][] = [];
  private left = 1;
  private t = 0;
  private w = 0;
  private lineT = 0;
  private lastSay = -9;
  private mealId: MealId = 'lunch';
  private plate = new THREE.Group();
  private plateMesh: THREE.Mesh;
  private foodMesh: THREE.Mesh;
  private plateShapes: Record<'round' | 'square', THREE.BufferGeometry>;
  private platePos = new THREE.Vector3();
  private from = new THREE.Vector3();
  private seat = new THREE.Vector3();
  private seatHeading = 0;
  private standAt = new THREE.Vector3();
  private tap = new THREE.Vector3();
  private head0 = 1.58;
  private hint = '';
  /** nearest free chair, moved around under the player's reach */
  private chair = { x: 0, y: -999, z: 0, heading: 0, sx: 0, sz: 0, ok: false };

  constructor(private game: Game) {
    this.boards = new Boards(game);
    const env = roomEnvironment(game);
    this.foodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.9 });
    this.steelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.75, side: THREE.DoubleSide, envMap: env, envMapIntensity: 1.2 });
    this.plateShapes = { round: plateGeometry('round'), square: plateGeometry('square') };
    this.plateMesh = new THREE.Mesh(this.plateShapes.round, this.steelMat);
    this.foodMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.foodMat);
    this.plateMesh.castShadow = true;
    this.plate.add(this.plateMesh, this.foodMesh);
    this.plate.visible = false;
    this.plate.name = 'mess:thali';
    game.scene.add(this.plate);

    game.interact.add({
      id: 'mess:seat',
      position: this.chair,
      radius: 1.25,
      maxDy: 2.4,
      priority: -0.02,
      label: () => (!this.chair.ok ? null : this.phase === 'carry' ? 'Sit and eat' : this.phase === 'none' ? 'Sit' : null),
      onUse: () => this.sitDown(),
    });
    game.events.on('teleport', () => this.reset());
    game.events.onAny('mount', () => this.phase === 'carry' && this.lose());
  }

  // ------------------------------------------------------------------ the halls

  addHall(hero: Hero): void {
    const spec = HALLS[hero.id];
    if (!spec || this.halls.some((h) => h.id === hero.id)) return;
    const g = this.game;
    lightInterior(g, hero);
    this.boards.build(hero);
    const rows = hero.markersOf('seatrow').map((m): Row => {
      const e = m.extras;
      const no = new Set([...String(e.gaps ?? '').split(','), ...String(e.busy ?? '').split(',')].filter(Boolean));
      return { o: m.position, u: new THREE.Vector3(-1, 0, 0).applyQuaternion(m.quaternion), v: new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion), half: Number(e.L) / 2, step: Number(e.step), off: Number(e.off), n: Math.round(Number(e.L) / Number(e.step)), no };
    });
    const stations = hero
      .markersOf('station')
      .map((m): Station => ({ slot: m.extras.slot as Slot, order: Number(m.extras.order), pos: m.position, well: hero.marker('well', String(m.extras.slot))?.position ?? m.position }))
      .sort((a, b) => a.order - b.order);
    const mk = (mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      m.position.copy(hero.centre);
      m.updateMatrix();
      m.matrixAutoUpdate = false;
      m.visible = false;
      g.scene.add(m);
      return m;
    };
    const box = new THREE.Box3();
    for (const m of hero.markersOf('zone')) for (const s of [-1, 1]) for (const k of [-1, 1]) box.expandByPoint(_v.set(m.scale.x * s, m.scale.y * k, m.scale.z * s).add(_w.copy(m.position).applyMatrix4(hero.root.matrixWorld.clone().invert())));
    const h: Hall = {
      id: hero.id,
      place: spec.place,
      name: spec.name,
      nc: spec.nc,
      hero,
      rows,
      stations,
      plates: hero.marker('mess', 'plates'),
      ret: hero.marker('mess', 'return'),
      eaters: hero.markersOf('npc').filter((m) => m.extras.pose === 'sit' && m.extras.role === 'student'),
      food: mk(this.foodMat),
      lids: mk(this.steelMat),
      shown: undefined,
      day: -1,
      inv: hero.root.matrixWorld.clone().invert(),
      box,
      crowd: -1,
    };
    this.halls.push(h);
    this.spots(h);
    this.slow = 0;
  }

  private spots(h: Hall): void {
    const g = this.game;
    const at = (m: Marker) => ({ x: m.position.x, y: m.position.y + 0.9, z: m.position.z });
    const free = () => (g.player.mode === 'foot' && this.phase === 'none');
    if (h.plates)
      g.interact.add({
        id: `${h.id}:thali`,
        position: at(h.plates),
        radius: 1.5,
        priority: 0.05,
        label: () => (this.phase !== 'none' ? null : this.meal() ? (this.meal() === 'night' ? 'Take a plate' : 'Take a thali') : 'Check meal times'),
        onUse: () => this.takePlate(h),
      });
    if (h.ret)
      g.interact.add({
        id: `${h.id}:return`,
        position: at(h.ret),
        radius: 1.7,
        priority: 0.06,
        label: () => (this.phase === 'carry' && this.hall === h ? 'Return plate' : null),
        onUse: () => this.returnPlate(),
      });
    const roti = h.stations.find((s) => s.slot === 'roti');
    if (roti)
      g.interact.add({
        id: `${h.id}:roti`,
        position: { x: roti.pos.x, y: roti.pos.y + 0.9, z: roti.pos.z },
        radius: 1.0,
        priority: 0.05,
        label: () => {
          const r = this.taken.find((q) => q[0] === 'roti');
          return this.phase === 'carry' && this.left === 1 && r && r[2] < 5 ? 'More roti' : null;
        },
        onUse: () => {
          const r = this.taken.find((q) => q[0] === 'roti')!;
          r[2]++;
          this.redraw();
          this.speak(h, roti, r[2] >= 5 ? 'Bas bhai, tawa khaali kar doge.' : `${['', '', 'Do', 'Teen', 'Chaar', 'Paanch'][r[2]]}! Aur?`);
        },
      });
    for (const m of h.hero.markersOf('mess')) {
      if (m.name === 'board') g.interact.add({ id: `${h.id}:board`, position: at(m), radius: 1.7, priority: 0.03, label: () => (free() || this.phase === 'carry' ? 'See today’s menu' : null), onUse: () => this.card(h) });
      else if (m.name === 'desk') g.interact.add({ id: `${h.id}:desk`, position: at(m), radius: 1.2, label: () => (free() ? 'Check in' : null), onUse: () => g.events.emit('say', { who: 'Desk wale bhaiya', text: this.meal() ? pick(['ID dikhao... haan, jao.', 'Naam register mein hai. Jao, garam hai.', 'Is mahine isi mess mein ho na?']) : `Abhi band hai. ${this.nextText()}`, x: m.position.x, y: m.position.y + 1.5, z: m.position.z }) });
      else if (m.extras.use === 'wash') g.interact.add({ id: `${h.id}:${m.name}`, position: at(m), radius: 0.95, label: () => (free() ? 'Wash hands' : null), onUse: () => this.startWash(m) });
    }
    for (const m of h.hero.markersOf('info'))
      if (m.name === 'timings')
        g.interact.add({ id: `${h.id}:timings`, position: { x: m.position.x, y: m.position.y, z: m.position.z }, radius: 1.5, priority: 0.02, maxDy: 2.4, label: () => (free() ? 'Check hours' : null), onUse: () => g.events.emitAny('card', { title: `${h.name}: timings`, kind: 'notice', text: this.statusText(), lines: MEALS.map((q) => `${q.title}: ${q.text}`) }) });
  }

  // ------------------------------------------------------------------ what is cooking

  private meal(): MealId | null {
    return mealAt(this.game.env.hours)?.id ?? null;
  }

  private weekday(): number {
    // after midnight the night canteen still belongs to yesterday's menu; the weekday itself is the real one
    return new Date().getDay();
  }

  private nextText(): string {
    const { meal, inHours } = nextMeal(this.game.env.hours);
    const wait = inHours < 0.75 ? 'bas thodi der mein' : inHours < 1.6 ? 'ek ghante mein' : `${clock(meal.from)} pe`;
    return `${meal.title} ${wait}.`;
  }

  private statusText(): string {
    const m = mealAt(this.game.env.hours);
    return m ? `Abhi ${m.title.toLowerCase()} chal raha hai, ${clock(m.to)} tak.` : `Abhi counter band hai. ${this.nextText()}`;
  }

  dishes(place: string, id: MealId | null): Dishes | null {
    return id ? dayMenu(place, this.weekday())[id] : null;
  }

  private card(h: Hall): void {
    const now = this.meal();
    const menu = dayMenu(h.place, this.weekday());
    const order: MealId[] = ['breakfast', 'lunch', 'snacks', 'dinner'];
    const first = now ?? nextMeal(this.game.env.hours).meal.id;
    const list = [first, ...order.filter((q) => q !== first)];
    this.game.events.emitAny('card', {
      title: `${h.name}: ${DAY_NAMES[this.weekday()]} ka menu`,
      kind: 'menu',
      text: this.statusText(),
      lines: list.map((id) => {
        const m = MEALS.find((q) => q.id === id)!;
        return `${m.title} (${m.text}): ${dishList(menu[id]).join(', ')}`;
      }),
    });
  }

  private refresh(h: Hall): void {
    const id = this.meal();
    const day = this.weekday();
    if (h.shown === id && h.day === day) return;
    h.shown = id;
    h.day = day;
    const dishes = this.dishes(h.place, id);
    const { food, lids } = counterFood(h.hero, dishes);
    h.food.geometry.dispose();
    h.lids.geometry.dispose();
    h.food.geometry = food;
    h.lids.geometry = lids;
    // the readable labels follow today's food
    for (const m of h.hero.markersOf('info')) {
      const slots = INFO_SLOTS[m.name];
      if (!slots) continue;
      m.extras.text = dishes ? slots.map((s) => dishes[s]?.name).filter(Boolean).join(', ') || 'Yeh counter abhi khaali hai.' : `Counter band hai. ${this.nextText()}`;
    }
    if (h === this.active) this.write(h);
  }

  private write(h: Hall): void {
    const id = this.meal();
    const m = id ? MEALS.find((q) => q.id === id)! : null;
    const menu = dayMenu(h.place, this.weekday());
    const nxt = nextMeal(this.game.env.hours);
    const dishes = this.dishes(h.place, id);
    const lines = dishes ? dishList(dishes) : dishList(menu[nxt.meal.id]);
    this.boards.write({ place: h.place, title: h.name, date: new Date(), menu, meal: id, dishes, screen: [m ? `${m.title.toUpperCase()}` : `NEXT: ${nxt.meal.title.toUpperCase()}`, m ? m.text : nxt.meal.text, lines[0] ?? '', lines[1] ?? ''] });
  }

  // ------------------------------------------------------------------ the plate

  private takePlate(h: Hall): void {
    const g = this.game;
    const id = this.meal();
    const p = h.plates!.position;
    if (!id) {
      g.events.emit('say', { who: 'Mess wale bhaiya', text: pick([`Abhi band hai. ${this.nextText()}`, `Itni jaldi? ${this.nextText()}`, `Counter dhak diya hai. ${this.nextText()}`]), x: p.x, y: p.y + 1.7, z: p.z });
      return;
    }
    this.hall = h;
    this.mealId = id;
    this.phase = 'carry';
    this.taken = [];
    this.left = 1;
    this.w = 0;
    this.plateMesh.geometry = this.plateShapes[HALLS[h.id].plate];
    this.from.copy(h.hero.marker('prop', 'plates0')?.position ?? p);
    this.platePos.copy(this.from);
    this.redraw();
    this.plate.visible = true;
    g.events.emitAny('sfx', { name: 'clang', x: p.x, y: p.y + 1, z: p.z, volume: 0.45, pitch: 1.5 });
    g.events.emit('toast', { text: id === 'night' ? `${h.nc}: counter ke saath chalo. Pay and eat!` : 'Thali mil gayi. Counter ke saath chalte jao.', kind: 'info' });
    this.tell('plate');
  }

  private redraw(): void {
    this.foodMesh.geometry.dispose();
    this.foodMesh.geometry = portions(this.taken, this.left);
  }

  private speak(h: Hall, s: Station, text: string): void {
    this.lastSay = this.game.elapsed;
    // the server stands behind the tray, on the far side of the customer
    _v.copy(s.well).sub(s.pos).setY(0).normalize();
    this.game.events.emit('say', { who: h.nc === 'DNC' ? 'Counter wale bhaiya' : 'Mess wale bhaiya', text, x: s.well.x + _v.x * 0.7, y: s.pos.y + 1.75, z: s.well.z + _v.z * 0.7, ms: 2200 });
  }

  private serve(h: Hall): void {
    const dishes = this.dishes(h.place, this.mealId);
    const p = this.game.player.body.position;
    if (!dishes) return;
    for (const s of h.stations) {
      const d = dishes[s.slot];
      if (!d || this.taken.some((q) => q[0] === s.slot)) continue;
      const dx = p.x - s.pos.x;
      const dz = p.z - s.pos.z;
      if (dx * dx + dz * dz > 0.62 * 0.62) continue;
      this.taken.push([s.slot, d, s.slot === 'roti' ? 2 : 1]);
      this.redraw();
      this.game.events.emitAny('sfx', { name: 'pickup', x: s.well.x, y: s.well.y, z: s.well.z, volume: 0.35, pitch: 0.8 + this.taken.length * 0.05 });
      this.game.events.emitAny('mess', { place: h.place, phase: 'serve', slot: s.slot, dish: d.name });
      if (this.game.elapsed - this.lastSay > 0.9) this.speak(h, s, pick(SERVE[s.slot] ?? ['{d}']).replace('{d}', d.name));
    }
  }

  // ------------------------------------------------------------------ sitting and eating

  private findChair(h: Hall): void {
    const c = this.chair;
    c.ok = false;
    const pl = this.game.player;
    if (pl.mode !== 'foot' || pl.externalControl || (this.phase !== 'none' && this.phase !== 'carry')) return;
    const p = pl.body.position;
    let best = 1.25 * 1.25;
    for (const r of h.rows) {
      if (Math.abs(p.y - r.o.y) > 0.8) continue;
      _v.set(p.x - r.o.x, 0, p.z - r.o.z);
      const a = _v.dot(r.u);
      const b = _v.dot(r.v);
      if (Math.abs(a) > r.half + 1 || Math.abs(b) > r.off + 1.4) continue;
      const s = b >= 0 ? 1 : -1;
      const i0 = Math.round((a + r.half) / r.step - 0.5);
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        if (i < 0 || i >= r.n || r.no.has(`${s}:${i}`)) continue;
        const x = -r.half + (i + 0.5) * r.step;
        const d2 = (x - a) ** 2 + (s * r.off - b) ** 2;
        if (d2 >= best) continue;
        best = d2;
        c.ok = true;
        c.x = r.o.x + r.u.x * x + r.v.x * s * r.off;
        c.z = r.o.z + r.u.z * x + r.v.z * s * r.off;
        c.y = r.o.y + 0.43;
        c.heading = Math.atan2(-s * r.v.x, -s * r.v.z);
        c.sx = c.x + r.v.x * s * 0.72;
        c.sz = c.z + r.v.z * s * 0.72;
      }
    }
  }

  private sitDown(): void {
    const c = this.chair;
    const g = this.game;
    if (!c.ok) return;
    const withPlate = this.phase === 'carry';
    if (withPlate && !this.taken.length) {
      g.events.emit('toast', { text: 'Thali khaali hai. Pehle counter se khana lo.', kind: 'info' });
      return;
    }
    const p = g.player;
    this.seat.set(c.x, c.y, c.z);
    this.seatHeading = c.heading;
    this.standAt.set(c.sx, c.y - 0.43, c.sz);
    p.mode = 'seated';
    p.externalControl = true;
    p.velocity.set(0, 0, 0);
    p.heading = c.heading;
    p.body.teleport(c.x, c.y - 0.43, c.z);
    this.head0 = g.follow.headHeight;
    g.follow.headHeight = 1.2;
    this.from.copy(this.platePos);
    this.t = 0;
    this.lineT = 1.4;
    this.w = 0;
    this.phase = withPlate && this.left > 0.05 ? 'eat' : withPlate ? 'full' : 'sit';
    g.events.emitAny('sfx', { name: 'thud', x: c.x, y: c.y, z: c.z, volume: 0.2, pitch: 1.4 });
    this.say(this.phase === 'eat' ? null : 'E', 'Get up');
    if (this.phase === 'eat') this.tell('eat');
  }

  /** Prompt while seated (the interaction system only works on foot). */
  private say(key: string | null, text: string): void {
    const s = key ? `<b>${this.game.interact.keyLabel}</b> ${text}` : '';
    if (s === this.hint) return;
    this.hint = s;
    this.game.events.emit('hint', { text: s || null, id: 'mess' });
  }

  private standUp(): void {
    const g = this.game;
    const p = g.player;
    this.say(null, '');
    g.follow.headHeight = this.head0;
    p.respawnAt(this.standAt.x, this.standAt.y + 0.03, this.standAt.z);
    p.mode = 'foot';
    p.externalControl = false;
    if (this.phase === 'sit') this.phase = 'none';
    else {
      this.phase = 'carry';
      this.from.copy(this.platePos);
      this.w = 0;
      if (this.left <= 0.05) g.events.emit('toast', { text: 'Pet full. Plate wapas window pe rakho.', kind: 'info' });
    }
  }

  private returnPlate(): void {
    const g = this.game;
    const h = this.hall!;
    const m = h.ret!;
    const waste = this.left > 0.05 && this.taken.length > 0;
    const ate = this.left <= 0.05;
    this.phase = 'drop';
    this.t = 0;
    this.from.copy(this.platePos);
    // the tub is given in the marker's own frame: right, towards the wall, up
    const [x, y, z] = String(m.extras.tub ?? '0,0,1.2').split(',').map(Number);
    _v.set(-x, z, y - 0.95).applyQuaternion(m.quaternion);
    this.tap.copy(m.position).add(_v);
    g.events.emitAny('sfx', { name: 'clang', x: m.position.x, y: m.position.y + 1, z: m.position.z, volume: 0.7, pitch: 1.1 });
    g.events.emit('say', { who: 'Window wale bhaiya', text: waste ? 'Itna chhod diya? Kal se thoda lena.' : pick(['Chamach alag, plate alag. Shukriya!', 'Rakh do beta, ho gaya.', 'Haath dho lo ab.']), x: this.tap.x, y: m.position.y + 1.75, z: this.tap.z });
    if (!ate) return;
    const first = g.save.get<Record<string, string>>('mess.first', {});
    const count = g.save.get<number>('mess.count', 0) + 1;
    g.save.set('mess.count', count);
    if (!first[h.place]) {
      first[h.place] = new Date().toISOString().slice(0, 10);
      g.save.set('mess.first', first);
      const meal = this.mealId === 'night' ? `${h.nc} ki pehli raat` : `${h.name} ki pehli thali`;
      g.events.emit('toast', { text: `Yaad ban gayi: ${meal}`, kind: 'place', ms: 5200 });
      g.events.emitAny('keepsake', { id: `mess:${h.place}`, title: meal, text: `${this.taken.slice(0, 4).map((q) => q[1].name).join(', ')}`, place: h.place });
      if (Object.keys(first).length === 3) setTimeout(() => g.events.emit('toast', { text: 'Teeno mess ka khana kha liya. Ab ranking pe behes shuru.', kind: 'place', ms: 5200 }), 5600);
    }
    this.tell('done');
  }

  /** Walked off with the plate, or got on a cycle: it stays behind. */
  private lose(): void {
    this.phase = 'none';
    this.plate.visible = false;
    this.hall = null;
    this.game.events.emit('toast', { text: 'Bartan bahar nahi jaate! Thali mess mein hi reh gayi.', kind: 'warn' });
  }

  private reset(): void {
    if (this.phase === 'none') return;
    if (this.game.player.mode === 'seated') {
      this.game.player.mode = 'foot';
      this.game.follow.headHeight = this.head0;
    }
    this.game.player.externalControl = false;
    this.phase = 'none';
    this.plate.visible = false;
    this.hall = null;
    this.say(null, '');
  }

  private startWash(m: Marker): void {
    const p = this.game.player;
    this.phase = 'wash';
    this.t = 0;
    this.w = 0;
    _v.set(0, 0, 1).applyQuaternion(m.quaternion); // the marker looks at the wall
    p.heading = Math.atan2(_v.x, _v.z);
    this.tap.copy(m.position).addScaledVector(_v, 0.78);
    this.tap.y += 0.9;
    p.externalControl = true;
    p.velocity.set(0, 0, 0);
    this.game.events.emitAny('sfx', { name: 'splash', x: this.tap.x, y: this.tap.y, z: this.tap.z, volume: 0.35, pitch: 1.6 });
  }

  // ------------------------------------------------------------------ company

  /** Friends who are walking with the player, whatever shape their plugin gives them. */
  private friends(): { name: string; x: number; y: number; z: number }[] {
    const s = this.game.service<any>('friends');
    if (!s) return [];
    try {
      const raw = typeof s.following === 'function' ? s.following() : (s.following ?? s.active ?? []);
      const list: any[] = Array.isArray(raw) ? raw : raw?.values ? [...raw.values()] : raw ? [raw] : [];
      const out: { name: string; x: number; y: number; z: number }[] = [];
      for (const f of list) {
        const q = f?.position ?? f?.pos ?? f?.root?.position;
        if (q && Number.isFinite(q.x) && Number.isFinite(q.z)) out.push({ name: String(f.name ?? f.id ?? 'Dost'), x: q.x, y: q.y ?? this.game.player.body.position.y, z: q.z });
      }
      return out;
    } catch {
      return [];
    }
  }

  private friendSay(lines: string[]): boolean {
    const p = this.game.player.body.position;
    const near = this.friends().filter((f) => Math.hypot(f.x - p.x, f.z - p.z) < 9);
    if (!near.length) return false;
    const f = pick(near);
    this.game.events.emit('say', { who: f.name, text: pick(lines), x: f.x, y: f.y + 1.75, z: f.z });
    return true;
  }

  private tell(phase: 'plate' | 'eat' | 'done'): void {
    const h = this.hall!;
    const main = this.taken[0]?.[1].name ?? '';
    this.game.events.emitAny('mess', { place: h.place, phase, meal: this.mealId, dishes: this.taken.map((q) => q[1].name) });
    if (phase === 'plate') this.friendSay(['Meri bhi plate utha le!', 'Tu line mein lag, main seat {rokta|rokti} hoon.', 'Aaj kya hai? Bas dal na ho.']);
    if (phase === 'eat' && main) setTimeout(() => this.phase === 'eat' && this.friendSay(['Kaisa hai aaj ka?', 'Thoda mujhe bhi dena.', 'Ek bite, bas ek.', 'Isse accha toh ghar ka Maggi hai. Kha le.']), 2600);
    if (phase === 'done') this.friendSay(['Chal, ab chai.', 'Itna kha liya, ab Lib nahi, seedha bed.']);
  }

  private chatter(): void {
    const h = this.hall!;
    const lines = TALK[this.mealId];
    if (Math.random() < 0.35 && this.friendSay(lines)) return;
    const near = h.eaters.map((m) => ({ m, d: m.position.distanceToSquared(this.seat) })).sort((a, b) => a.d - b.d).slice(0, 4).filter((q) => q.d < 144);
    if (!near.length || h.crowd < 0.1) {
      this.game.events.emit('say', { who: 'Tum', text: pick(['Hmm. Ghar ki yaad aa gayi.', 'Namak thoda kam hai.', 'Accha hai yaar aaj.']) });
      return;
    }
    const { m } = pick(near);
    this.game.events.emit('say', { who: pick(['Wingie', 'Batchmate', 'Senior', 'Saamne wala']), text: pick(lines), x: m.position.x, y: m.position.y + 1.35, z: m.position.z });
  }

  // ------------------------------------------------------------------ every frame

  update(dt: number): void {
    const g = this.game;
    const p = g.player.body.position;
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.25;
      let near: Hall | null = null;
      let nd = 1e9;
      for (const h of this.halls) {
        const on = h.hero.interiorVisible;
        h.food.visible = h.lids.visible = on;
        this.boards.show(h.id, on);
        if (on) this.refresh(h);
        const d = h.hero.centre.distanceToSquared(g.camera.position);
        if (on && d < nd) {
          nd = d;
          near = h;
        }
      }
      if (near && near !== this.active) {
        this.active = near;
        this.write(near);
      }
      this.lastCrowd -= 0.25;
      const level = crowdAt(g.env.hours);
      for (const h of this.halls)
        if (Math.abs(level - h.crowd) > 0.04 || (this.lastCrowd <= 0 && h === this.active)) {
          h.crowd = level;
          g.events.emitAny('crowd', { place: h.place, level: +level.toFixed(2), meal: this.meal() });
        }
      if (this.lastCrowd <= 0) this.lastCrowd = 5;
    }
    const near = this.active && this.active.hero.centre.distanceToSquared(_v.set(p.x, this.active.hero.centre.y, p.z)) < 45 * 45 ? this.active : null;
    if (near) this.findChair(near);
    else this.chair.ok = false;
    if (this.phase === 'none') return;
    this.step(dt);
  }

  private step(dt: number): void {
    const g = this.game;
    const pl = g.player;
    const av = pl.avatar;
    const h = this.hall;
    this.w = Math.min(1, this.w + dt * 4);
    const ease = this.w * this.w * (3 - 2 * this.w);
    const heading = pl.heading;

    if (this.phase === 'carry' && h) {
      const walk = Math.sin(g.elapsed * 9) * 0.008 * Math.min(1, pl.speed / 2);
      _v.set(pl.renderPos.x + Math.sin(heading) * 0.41, pl.renderPos.y + 1.08 + walk, pl.renderPos.z + Math.cos(heading) * 0.41);
      this.platePos.lerpVectors(this.from, _v, ease);
      if (this.w >= 1) this.from.copy(_v);
      this.plate.rotation.y = heading + Math.PI;
      if (av) {
        av.root.updateWorldMatrix(true, true);
        carry(av, this.platePos, heading, ease);
      }
      if (this.left === 1) this.serve(h);
      // the hall's own frame tells whether the player has walked out
      _w.copy(pl.body.position).applyMatrix4(h.inv);
      if (h.box.distanceToPoint(_w) > 5) this.lose();
    } else if (this.phase === 'eat' || this.phase === 'full' || this.phase === 'sit') {
      this.t += dt;
      if (av) {
        av.setLocomotion(0, dt);
        sit(av, this.seat, this.seat.y - 0.43, this.seatHeading);
      }
      if (this.phase !== 'sit') {
        _v.set(this.seat.x + Math.sin(this.seatHeading) * 0.47, this.seat.y - 0.43 + 0.775, this.seat.z + Math.cos(this.seatHeading) * 0.47);
        this.platePos.lerpVectors(this.from, _v, ease);
        this.plate.rotation.y = this.seatHeading + Math.PI;
      }
      if (this.phase === 'eat') {
        const T = 11;
        if (av) eat(av, this.platePos, this.seatHeading, this.t / 1.5, ease);
        const l = Math.max(0, 1 - Math.max(0, this.t - 0.8) / (T - 1.5));
        if (Math.floor(l * 14) !== Math.floor(this.left * 14)) {
          this.left = l;
          this.redraw();
        }
        this.lineT -= dt;
        if (this.lineT <= 0) {
          this.lineT = 3.4 + Math.random();
          this.chatter();
        }
        if (this.t >= T) {
          this.left = 0;
          this.redraw();
          this.phase = 'full';
          this.say('E', 'Get up with plate');
        }
      }
      const i = g.input;
      const wants = !i.uiCapture && (i.wasPressed('interact') || (this.t > 0.6 && (Math.abs(i.moveX) + Math.abs(i.moveY) > 0.4 || i.wasPressed('jump'))));
      // leaving in the middle of a meal is allowed (the window has an opinion on it)
      if (wants && this.t > 0.35 && (this.phase !== 'eat' || !i.wasPressed('interact'))) {
        if (i.wasPressed('interact')) i.consume('interact');
        if (this.phase === 'eat' && this.t < 1.2) return;
        this.standUp();
      }
    } else if (this.phase === 'wash') {
      this.t += dt;
      const f = Math.min(1, this.t * 3, (2.4 - this.t) * 3);
      if (av) {
        av.setLocomotion(0, dt);
        av.root.updateWorldMatrix(true, true);
        wash(av, this.tap, heading, this.t, Math.max(0, f));
      }
      if (this.t >= 2.4) {
        pl.externalControl = false;
        this.phase = 'none';
        g.events.emit('toast', { text: 'Haath saaf.', kind: 'info', ms: 1500 });
      }
    } else if (this.phase === 'drop') {
      this.t += dt * 2.2;
      const k = Math.min(1, this.t);
      this.platePos.lerpVectors(this.from, this.tap, k);
      this.platePos.y += Math.sin(k * Math.PI) * 0.18;
      this.plate.rotation.x = k * 1.35;
      if (k >= 1) {
        this.phase = 'none';
        this.hall = null;
        this.plate.visible = false;
        this.plate.rotation.x = 0;
      }
    }
    this.plate.position.copy(this.platePos);
  }
}

const INFO_SLOTS: Record<string, Slot[]> = {
  counter0: ['sabzi1', 'sabzi2', 'dal'],
  counter1: ['rice', 'extra'],
  counter2: ['roti'],
  counter3: ['curd', 'salad', 'crisp'],
  counter4: ['sweet', 'pickle'],
  counter5: ['drink'],
  // C-Mess and D-Mess serve rice and the special (egg, chicken) from counters of their own
  counter_rice: ['rice'],
  counter_extra: ['extra'],
  menu_board: SLOT_ORDER,
};
