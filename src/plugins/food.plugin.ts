// The food joints: opening hours, menu boards, ordering at the counter, food in the hand and the
// "khaya-piya" list. The buildings are hero models (blender/food_*.py, blender/dominos.py) which carry
// MK_order_<joint> (where you stand), MK_dish_<joint> (where the plate lands), MK_board_* and SHUT_* nodes.
//
// Offered to other plugins:
//   service 'food'   joints, isOpen(id), order(jointId, itemId), holding, eaten(), tried, total, cost
//   events  foodOrdered { joint, item, name }        the order went in
//           foodReady   { joint, item, name, x, y, z }  the plate is in the player's hand
//           foodEaten   { joint, item, name }        last bite
//           shop        { id, open }                 a joint opened or closed
import * as THREE from 'three';
import { RAPIER, WORLD_GROUPS } from '../physics/physics';
import type { Game } from '../core/game';
import type { Marker } from '../world/hero';
import { buildBoards, type Boards } from './food/boards';
import { dishMesh } from './food/dishes';
import { Hands } from './food/hands';
import { FRIEND_LINES, isOpen, JOINTS, TOTAL_ITEMS, type Item, type Joint } from './food/joints';
import { OrderSheet, Ticket } from './food/sheet';

export const order = 60;

/** One place where you can order: where you stand and where the plate lands. */
interface Counter {
  order: THREE.Vector3;
  dish: THREE.Vector3;
  yaw: number;
}

interface Shop {
  j: Joint;
  counters: Counter[];
  shutter: THREE.Object3D | null;
  gate: RAPIER.Collider | null;
  open: boolean;
  /** 0 = shutter up, 1 = down */
  down: number;
}

interface Site {
  hero: string;
  shops: Shop[];
  markers: Marker[];
  centre: THREE.Vector3;
  radius: number;
  boards: Boards | null;
  drawn: boolean;
  night: { m: THREE.MeshStandardMaterial; full: number }[];
  cases: { m: THREE.MeshStandardMaterial; full: number }[];
  signs: THREE.MeshStandardMaterial[];
  lamps: { p: THREE.Vector3; y: number; joint: string | null }[];
}

interface Cooking {
  shop: Shop;
  at: Counter;
  item: Item;
  t: number;
  total: number;
  beep: number;
  ready: boolean;
  mesh: THREE.Mesh | null;
  no: number;
}

interface Saved {
  eaten: Record<string, number>;
  khata: number;
  orders: number;
}

const any = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
/** item names inside a sentence: "cheese palti pav", but "Oreo shake" and "Maggi" keep their capital */
const inline = (s: string) => (/^(Oreo|Maggi)/.test(s) ? s : s[0].toLowerCase() + s.slice(1));

export default async function install(game: Game): Promise<void> {
  const { events } = game;
  const sites = new Map<string, Site>();
  const shops = new Map<string, Shop>();
  const sheet = new OrderSheet(game);
  const ticket = new Ticket(game);
  const hands = new Hands(game);
  const saved: Saved = { eaten: {}, khata: 0, orders: 0, ...game.save.get<Partial<Saved>>('khaya', {}) };
  let cooking: Cooking | null = null;
  let held: { shop: Shop; item: Item } | null = null;
  let friendAt = 0;
  let seatedBite = 0;

  const tried = () => Object.keys(saved.eaten).length;
  const sfx = (name: string, p?: THREE.Vector3, volume = 0.8) => events.emitAny('sfx', p ? { name, x: p.x, y: p.y, z: p.z, volume } : { name, volume });
  const say = (s: Shop, text: string, at: Counter = s.counters[0]) => events.emit('say', { who: s.j.cook, text, x: at.dish.x, y: at.dish.y + 0.75, z: at.dish.z });
  const playerDist = (p: THREE.Vector3) => Math.hypot(p.x - game.player.body.position.x, p.z - game.player.body.position.z);

  // ---------------------------------------------------------------------------------- ordering
  function take(shop: Shop, at: Counter): void {
    if (!shop.open) {
      sfx('clang', at.dish, 0.5);
      say(shop, any(shop.j.closed), at);
      return;
    }
    if (cooking) return say(shop, cooking.shop === shop ? any(shop.j.making) : `Pehle ${cooking.shop.j.nick} wala order toh le lo!`, at);
    say(shop, any(shop.j.greet), at);
    sheet.open(shop.j, { eaten: saved.eaten, tried: tried(), total: TOTAL_ITEMS, khata: saved.khata }, (item) => start(shop, item, at));
  }

  function start(shop: Shop, item: Item, at: Counter): void {
    const total = 2.6 + Math.random() * 1.4;
    saved.orders++;
    cooking = { shop, at, item, t: 0, total, beep: 0, ready: false, mesh: null, no: saved.orders };
    say(shop, any(shop.j.making), at);
    sfx('coin');
    events.emitAny('foodOrdered', { joint: shop.j.id, item: item.id, name: item.name });
  }

  function hand(c: Cooking): void {
    const { shop, item } = c;
    if (c.mesh) game.scene.remove(c.mesh);
    cooking = null;
    ticket.hide();
    held = { shop, item };
    seatedBite = 2.5;
    hands.give(item.dish);
    say(shop, any(shop.j.ready), c.at);
    const key = `${shop.j.id}:${item.id}`;
    const before = tried();
    const n = (saved.eaten[key] ?? 0) + 1;
    saved.eaten[key] = n;
    saved.khata += item.price;
    game.save.set('khaya', saved);
    const what = `${shop.j.nick} ka ${inline(item.name)}`;
    events.emit('toast', { text: n === 1 ? `${what}: collected` : `${what}, ${n}vi baar. Bhaiya ko naam yaad ho gaya.`, kind: 'info', ms: 3600 });
    sfx('pickup');
    const now = tried();
    if (now !== before) {
      const line: Record<number, string> = { 5: '5 cheezein chakh li. Mess ka paisa barbaad.', 15: '15 cheezein! Khata lamba ho raha hai.', 30: '30 cheezein. Tum campus ke food critic ho.', [TOTAL_ITEMS]: 'Poora menu khatam! Ab diet kal se.' };
      if (line[now]) setTimeout(() => events.emit('toast', { text: line[now], kind: 'place', ms: 4200 }), 3800);
    }
    const p = game.player.body.position;
    events.emitAny('foodReady', { joint: shop.j.id, item: item.id, name: item.name, x: p.x, y: p.y + 1.1, z: p.z });
    friendAt = 2.2;
  }

  function bite(): void {
    if (!held || hands.busy) return;
    const { shop, item } = held;
    const last = hands.eat();
    sfx(['chai', 'shake', 'coldcoffee', 'icedtea', 'cola'].includes(item.dish) ? 'pour' : 'eat', undefined, 0.55);
    if (last) {
      held = null;
      events.emitAny('foodEaten', { joint: shop.j.id, item: item.id, name: item.name });
    }
  }

  /** Friends who are walking along say something about the food. Works with whatever the friends plugin offers. */
  function friendsReact(): void {
    const svc = game.service<any>('friends');
    if (!svc) return;
    try {
      const raw = typeof svc.following === 'function' ? svc.following() : (svc.following ?? svc.followers ?? []);
      const list = (Array.isArray(raw) ? raw : [...raw]).map((f: any) => (typeof f === 'string' ? svc.get?.(f) : f)).filter(Boolean);
      const f = list.length ? any<any>(list) : null;
      if (!f) return;
      const at = f.position ?? f.pos ?? f.body?.position ?? f;
      if (typeof at?.x !== 'number' || typeof at?.z !== 'number') return;
      events.emit('say', { who: String(f.name ?? 'Dost'), text: any(FRIEND_LINES), x: at.x, y: (at.y ?? game.campus.heightAt(at.x, at.z)) + 1.9, z: at.z });
    } catch (err) {
      console.warn('[food] friends service did not answer', err);
    }
  }

  // ------------------------------------------------------------------------------ setting up a joint
  function setup(heroId: string): void {
    const defs = JOINTS.filter((j) => j.hero === heroId);
    const hero = game.heroes.get(heroId);
    if (!defs.length || !hero || sites.has(heroId)) return;
    const site: Site = { hero: heroId, shops: [], markers: hero.markers, centre: hero.centre, radius: hero.radius, boards: null, drawn: false, night: [], cases: [], signs: [], lamps: [] };
    const mats = new Set<THREE.MeshStandardMaterial>();
    hero.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m) mats.add(m);
    });
    for (const m of mats) {
      if (m.name.startsWith('night_') && m.userData.nightEmit) site.night.push({ m, full: m.userData.nightEmit });
      else if (m.name.startsWith('emit_')) site.cases.push({ m, full: m.emissiveIntensity });
    }
    game.scene.traverse((o) => {
      if (!o.name.startsWith(`sign:${heroId}:`)) return;
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (m.emissiveMap) site.signs.push(m);
    });
    for (const m of hero.markers) if (m.type === 'light') site.lamps.push({ p: m.position, y: m.position.y, joint: m.extras.joint ?? null });

    for (const j of defs) {
      const counters: Counter[] = [];
      for (const m of hero.markers) {
        if (m.type !== 'order' || (m.extras.joint ?? m.name) !== j.id) continue;
        const plate = hero.markers.find((q) => q.type === 'dish' && q.name === m.name);
        if (plate) counters.push({ order: reachable(m.position), dish: plate.position, yaw: plate.heading });
      }
      if (!counters.length) {
        console.warn(`[food] ${heroId} has no counter for ${j.id}`);
        continue;
      }
      const shutter = hero.root.getObjectByName(`SHUT_${j.shutter}`) ?? null;
      const shop: Shop = { j, counters, shutter, gate: null, open: isOpen(j, game.env.hours), down: 0 };
      if (shutter && j.id === 'dominos') shop.gate = gate(shutter);
      shop.down = shop.open ? 0 : 1;
      roll(shop);
      site.shops.push(shop);
      shops.set(j.id, shop);
      counters.forEach((at, i) =>
        game.interact.add({
          id: `food:${j.id}${i ? ':' + i : ''}`,
          position: at.order,
          radius: 1.7,
          priority: 0.12,
          maxDy: 2.6,
          label: () => {
            if (cooking?.shop === shop && cooking.ready) return null;
            if (held) return null; // first finish what is in your hand
            return shop.open ? `Order: ${j.nick}` : `${j.nick} closed · Check hours`;
          },
          onUse: () => take(shop, at),
        }),
      );
    }
    sites.set(heroId, site);
    light(site, true);
  }

  /**
   * A counter that lies outside the walkable area would be out of reach for ever. Then you order from the
   * nearest spot inside it, over the wall. (On the map data of December 2026 that is the pizza place.)
   */
  function reachable(p: THREE.Vector3): THREE.Vector3 {
    if (game.boundary.contains(p.x, p.z)) return p;
    for (let r = 0.5; r < 16; r += 0.5) {
      for (let a = 0; a < 6.28; a += 0.2) {
        const x = p.x + Math.cos(a) * r;
        const z = p.z + Math.sin(a) * r;
        if (game.boundary.contains(x, z) && game.boundary.distance(x, z) > 0.7) return new THREE.Vector3(x, game.campus.heightAt(x, z) + 0.9, z);
      }
    }
    return p;
  }

  /** The one shutter you could otherwise walk through (the pizza place's front). */
  function gate(node: THREE.Object3D): RAPIER.Collider {
    node.updateWorldMatrix(true, true);
    const q = node.getWorldQuaternion(new THREE.Quaternion());
    const box = new THREE.Box3();
    const inv = node.matrixWorld.clone().invert();
    node.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld)));
    });
    const c = box.getCenter(new THREE.Vector3()).applyMatrix4(node.matrixWorld);
    const h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const col = game.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(Math.max(h.x, 0.05), h.y, Math.max(h.z, 0.05)).setTranslation(c.x, c.y, c.z).setRotation(q).setCollisionGroups(WORLD_GROUPS), game.physics.fixed);
    col.setEnabled(false);
    return col;
  }

  function roll(s: Shop): void {
    if (!s.shutter) return;
    s.shutter.visible = s.down > 0.01;
    s.shutter.scale.y = Math.max(0.01, s.down);
    s.shutter.updateMatrix();
    s.shutter.updateMatrixWorld(true);
    s.gate?.setEnabled(s.down > 0.5);
  }

  /** Is somebody standing inside, so that the shutter must wait? */
  function occupied(s: Shop): boolean {
    return s.j.id === 'dominos' && !!game.heroes.currentZone?.startsWith('dominos');
  }

  function light(site: Site, force = false): void {
    let lit = false;
    for (const s of site.shops) {
      const open = isOpen(s.j, game.env.hours) || (s.open && occupied(s));
      lit ||= open;
      if (open === s.open && !force) continue;
      const changed = open !== s.open;
      s.open = open;
      if (changed) {
        events.emitAny('shop', { id: s.j.id, open });
        if (playerDist(s.counters[0].order) < 45) sfx('clang', s.counters[0].dish, 0.7);
        if (playerDist(s.counters[0].order) < 9) say(s, open ? 'Aa jao, khul gaya!' : 'Bas bhai, ab kal.');
      }
    }
    const night = THREE.MathUtils.smoothstep(game.env.night, 0.2, 0.6);
    for (const n of site.night) n.m.userData.nightEmit = lit ? n.full : 0;
    for (const n of site.cases) n.m.emissiveIntensity = lit ? n.full * (0.45 + 0.55 * night) : 0;
    for (const m of site.signs) m.emissiveIntensity = lit ? 0.12 + 0.78 * night : 0;
    site.boards?.setGlow(lit ? 0.18 + 0.62 * night : 0);
    for (const l of site.lamps) {
      const on = l.joint ? (site.shops.find((s) => s.j.id === l.joint)?.open ?? lit) : lit;
      l.p.y = on ? l.y : l.y - 2000; // out of reach of the lamp pool while the shop is shut
    }
  }

  for (const id of new Set(JOINTS.map((j) => j.hero))) {
    void game.heroes.whenLoaded(id).then((h) => h && setup(id));
  }

  // -------------------------------------------------------------------------- picking up and eating
  const counter = new THREE.Vector3();
  game.interact.add({
    id: 'food:pickup',
    position: counter,
    radius: 1.9,
    priority: 0.2,
    enabled: () => !!cooking?.ready,
    label: () => (cooking?.ready ? `Pick up: ${cooking.item.name}` : null),
    onUse: () => cooking && hand(cooking),
  });
  game.interact.add({
    id: 'food:eat',
    position: game.player.body.position,
    radius: 1,
    maxDy: 3,
    priority: -0.5,
    enabled: () => !!held && !hands.busy,
    label: () => (held ? `Eat: ${inline(held.item.name)}` : null),
    onUse: bite,
  });

  // The one button belongs to the food in your hand: at a busy counter there is always somebody to talk to or
  // something to pick up, and then "Eat" never came up. Doors, counters and chairs still go first.
  const WAIT = /^(npc|props|friend|photo|life)/;
  game.interact.mute = (id) => !!held && id !== 'props:throw' && WAIT.test(id);

  const api = {
    joints: JOINTS,
    isOpen: (id: string) => shops.get(id)?.open ?? false,
    /** scripted order, as if chosen on the card */
    order(jointId: string, itemId: string): boolean {
      const s = shops.get(jointId);
      const i = s?.j.items.find((q) => q.id === itemId);
      if (!s || !i || !s.open || cooking || held) return false;
      start(s, i, s.counters.reduce((a, c) => (playerDist(c.order) < playerDist(a.order) ? c : a)));
      return true;
    },
    get holding() {
      return held ? { joint: held.shop.j.id, item: held.item.id, name: held.item.name, bites: hands.bites } : null;
    },
    get cooking() {
      return cooking ? { joint: cooking.shop.j.id, item: cooking.item.id, ready: cooking.ready } : null;
    },
    eat: bite,
    /** the khaya-piya list: { "gaza:cheese_palti_pav": 3, ... } */
    eaten: () => ({ ...saved.eaten }),
    get tried() {
      return tried();
    },
    total: TOTAL_ITEMS,
    get khata() {
      return saved.khata;
    },
    /** average cost per frame, ms */
    cost: 0,
  };
  game.services.set('food', api);

  // -------------------------------------------------------------------------------------- the clock
  let slow = 0;
  let spent = 0;
  game.add({
    update(dt) {
      const t0 = performance.now();
      slow -= dt;
      if (slow <= 0) {
        slow = 0.5;
        let drew = false;
        for (const site of sites.values()) {
          const d = site.centre.distanceTo(game.camera.position) - site.radius;
          if (!site.drawn && d < 190 && !drew) {
            // painted when you first come near, one shop at a time
            site.drawn = drew = true;
            site.boards = buildBoards(game, site.markers.filter((m) => m.type === 'board'));
          }
          if (site.boards) site.boards.group.visible = d < 150;
          light(site);
        }
      }
      for (const s of shops.values()) {
        const to = s.open ? 0 : 1;
        if (s.down === to) continue;
        s.down = to ? Math.min(1, s.down + dt / 1.4) : Math.max(0, s.down - dt / 1.4);
        roll(s);
      }
      if (cooking) {
        const c = cooking;
        c.t += dt;
        c.beep -= dt;
        if (!c.ready && c.beep <= 0 && c.item.sound) {
          c.beep = c.item.sound === 'blender' ? 1.9 : 1.25;
          sfx(c.item.sound, c.at.dish, 0.8);
        }
        if (!c.ready && c.t >= c.total) {
          c.ready = true;
          c.mesh = dishMesh(c.item.dish);
          c.mesh.position.copy(c.at.dish);
          c.mesh.rotation.y = c.at.yaw;
          game.scene.add(c.mesh);
          counter.copy(c.at.order);
          sfx('plates', c.at.dish);
        }
        if (c.ready && c.t >= c.total + 0.7 && playerDist(c.at.order) < 2.4) hand(c);
        else ticket.show(`${c.shop.j.nick}, order no. ${c.no}`, c.ready ? `${c.item.name} ready! Counter se utha lo` : `${c.item.name} ban raha hai`, Math.min(1, c.t / c.total));
      }
      // sitting down with food: the hands are free, so the bites come by themselves
      if (held && game.player.mode === 'seated') {
        seatedBite -= dt;
        if (seatedBite <= 0) {
          seatedBite = 3;
          bite();
        }
      }
      if (friendAt > 0 && (friendAt -= dt) <= 0) friendsReact();
      spent = performance.now() - t0;
    },
    lateUpdate(dt) {
      const t0 = performance.now();
      hands.late(dt);
      api.cost += (spent + performance.now() - t0 - api.cost) * 0.02;
    },
  });
}
