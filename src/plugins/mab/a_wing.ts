// The A wing (blender/mab_a.py): Placement Unit, the lower passage, Pragati stationery, Student Welfare Division,
// its shut rooms and notice boards. Called from mab.plugin.ts once the model is there; the boards themselves are
// drawn there too.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';
import type { NpcHandle, NpcService } from '../npc/types';
import { clock, next, type Good } from '../shops/data';
import { Picker } from '../shops/picker';
import { PassagePeople } from './a_people';

const PRAGATI = { name: 'Pragati', who: 'Pragati wale bhaiya', open: 9, close: 20.5 };
const PLACEMENT = { open: 9, close: 18 };
const SWD = { open: 9, close: 17 };
const ROOMS = { open: 7, close: 21 };

const GOODS: Good[] = [
  { id: 'pen', name: 'Blue gel pen', note: 'Exam se paanch minute pehle ki best seller', price: 10, toast: 'Pen mil gaya. Dost ko udhaar mat dena, wapas nahi aata.', line: 'Dus rupaye. Refill alag se nahi milti, dil bada rakho.' },
  { id: 'printout', name: 'Assignment printout', note: 'Black and white, 12 page', price: 24, toast: 'Printout garam garam. Naam likhna bhool gaye?', line: 'Pendrive mein virus tha, maine kuch nahi dekha.' },
  { id: 'colour', name: 'Colour print', note: 'Poster ya resume, dono chalega', price: 20, toast: 'Colour print taiyaar. Resume mein photo thodi laal aayi hai.', line: 'Colour wala mehenga hai, par impression bhi toh banana hai.' },
  { id: 'binding', name: 'Spiral binding', note: 'Lab record ki izzat', price: 40, toast: 'Spiral binding ho gayi. Ab report vazandaar lagti hai.', line: 'Do minute ruko. Machine purani hai, kaam pakka hai.' },
  { id: 'notebook', name: 'Notebook', note: 'Naya sem, naya jhooth', price: 45, toast: 'Notebook mil gayi. Pehle panne ki handwriting legendary hogi.', line: 'Is baar toh notes banaoge na? Sab yahi bolte hain.' },
  { id: 'scale', name: 'Drawing sheet and scale', note: 'Engineering Graphics starter pack', price: 60, toast: 'Sheet aur scale le liya. EG lab, hum aa rahe hain.', line: 'Sheet mod ke mat le jaana, prof ko crease dikh jaati hai.' },
];
const HELLO = ['Aao aao. Print, pen ya binding?', 'Deadline kab ki hai? Chehre se lag raha hai aaj ki.', 'Line mein lago bhai, sabka assignment aaj hi hai.'];
const PLACEMENT_LINES = ['Resume ek page ka rakhna. Hobby mein "gaming" mat likhna.', 'Talk Thursday ko hai. Formals mein aana, chappal mein nahi.', 'Form bhar diya? Deadline subah thi, chalo aaj le leti hoon.'];
const LAB = ['Lab band hai. Lab coat aur slot, dono chahiye.', 'Practical chal raha hai. Bina goggles andar nahi.'];
const SHUT = ['Room band hai. Chaabi security ke paas.', 'Andar tut chal raha hai. Late entry nahi milegi.', 'Lock hai. Kal aana, ya parson, ya compre ke baad.'];
const CHAMBER = 'Sir chamber mein nahi hain. Mail kar do, reply agle sem tak aa jayega.';

/** what a swinging door of a hero model offers here: it stays shut while `locked` is set */
interface Leaf { id: string; locked: boolean | string }

export interface AWing {
  update(dt: number): void;
  readonly people: PassagePeople;
  readonly keepers: Map<string, NpcHandle>;
  readonly picker: Picker;
  shopOpen(): boolean;
  bought: Record<string, number>;
}

export function installAWing(game: Game, hero: Hero): AWing {
  hero.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  // plan coordinates of blender/mab_a.py (u into the block, v towards the dome); in the glTF x = v and z = -u
  const toWorld = (a: number, c: number) => {
    v.set(c, 0, -a).applyMatrix4(hero.root.matrixWorld);
    return { x: v.x, z: v.z };
  };
  const between = (t: { open: number; close: number }) => game.env.hours >= t.open && game.env.hours < t.close;
  const shopOpen = () => between(PRAGATI);
  const people = new PassagePeople(game, hero, toWorld, hero.root.matrixWorld.elements[13] + 0.6, shopOpen);
  const picker = new Picker(game);
  const keepers = new Map<string, NpcHandle>();
  const saved = game.save.get<{ bought: Record<string, number> }>('mab_a', { bought: {} });
  const bought: Record<string, number> = { ...saved.bought };

  const sfx = (name: string, p: { x: number; y: number; z: number }, volume = 0.5) => game.events.emitAny('sfx', { name, x: p.x, y: p.y + 1, z: p.z, volume });
  const toast = (text: string, ms = 4200) => game.events.emit('toast', { text, kind: 'info', ms });
  const say = (who: string, text: string, p: { x: number; y: number; z: number }) => game.events.emit('say', { who, text, x: p.x, y: p.y + 1.85, z: p.z });
  const keeperAt = (name: string): Marker => hero.marker('keeper', name)!;

  // ------------------------------------------------------------------ rooms and notice boards
  function answer(room: string): string {
    if (room.startsWith('STUDENT WELFARE')) return between(SWD) ? 'Form kaunsa chahiye, yeh likh ke notice board pe laga hai. Andar lunch chal raha hai.' : `Office band hai. ${clock(SWD.open)} se ${clock(SWD.close)}. Welfare bhi rest karta hai.`;
    if (room.startsWith('INTERVIEW')) return 'Interview chal raha hai. Bahar se best of luck bolo.';
    if (room.startsWith('PLACEMENT')) return 'Appointment ke bina nahi. Reception pe naam likhwa do.';
    if (!between(ROOMS)) return 'Raat ko A Wing ke rooms band. Subah saat baje khulenge.';
    if (/WORKSHOP/.test(room)) return 'Workshop slot ke bina entry nahi. Joote bhi closed wale chahiye.';
    if (/LAB/.test(room)) return next(LAB);
    if (/CHAMBER|OFFICE|HUMANITIES|STAFF/.test(room)) return CHAMBER;
    return next(SHUT);
  }
  for (const m of hero.markersOf('cdoor')) {
    const room = String(m.extras.room ?? '');
    game.interact.add({
      id: `mab:${hero.id}:${m.name}`,
      position: m.position,
      radius: 1.2,
      label: 'Open the door',
      onUse: () => {
        sfx('clang', m.position, 0.3);
        toast(`${room}: ${answer(room)}`);
      },
    });
  }
  for (const m of hero.markersOf('info')) {
    const lines = String(m.extras.text ?? '').split(' | ');
    let k = 0;
    game.interact.add({
      id: `mab:info:${m.name}`,
      position: m.position,
      radius: 1.4,
      label: 'Read the notice board',
      onUse: () => toast(lines[k++ % lines.length], 5200),
    });
  }

  // ------------------------------------------------------------------ Pragati
  const counter = hero.marker('counter', 'pragati')!;
  function sell(): void {
    if (!shopOpen()) return;
    say(PRAGATI.who, next(HELLO), keeperAt('pragati').position);
    picker.open<Good>({
      title: 'Pragati Stationery',
      sub: `Print, pen, binding. ${clock(PRAGATI.open)} se ${clock(PRAGATI.close)}`,
      items: GOODS,
      colour: '#a3161c',
      close: 'Done',
      stay: true,
      mark: (g) => (bought[g.id] ? (bought[g.id] > 1 ? `${bought[g.id]} baar liya` : 'Le liya') : null),
      pick: (g) => {
        bought[g.id] = (bought[g.id] ?? 0) + 1;
        game.save.set('mab_a', { bought });
        sfx('coin', counter.position, 0.7);
        sfx(/print|colour|binding/.test(g.id) ? 'paper' : 'pickup', counter.position);
        toast(g.toast, 3600);
        say(PRAGATI.who, g.line, keeperAt('pragati').position);
        game.events.emitAny('bought', { shop: 'mab_pragati', item: g.id, name: g.name });
      },
    });
  }
  game.interact.add({
    id: 'mab:pragati',
    position: counter.position,
    radius: 1.7,
    priority: 2,
    label: () => (shopOpen() && !picker.isOpen ? 'Buy stationery or get a printout' : null),
    onUse: sell,
  });

  // ------------------------------------------------------------------ the glass doors keep office hours
  const all = (game.heroes as unknown as { doors: Leaf[] }).doors;
  const leaf = (n: string) => all.find((d) => d.id === `${hero.id}:DOOR_${n}`);
  const gates = [
    { leaves: ['pragati'], zone: `${hero.id}:a_pragati`, open: shopOpen, text: `Pragati band hai. ${clock(PRAGATI.open)} se ${clock(PRAGATI.close)}. Deadline subah aath baje hai na?`, inside: 'pragati' },
    { leaves: ['pu_l', 'pu_r', 'pu_in'], zone: `${hero.id}:a_pu`, open: () => between(PLACEMENT), text: `Placement Unit band hai. ${clock(PLACEMENT.open)} se ${clock(PLACEMENT.close)}. Tab tak resume theek kar lo.`, inside: 'placement' },
  ].map((g) => ({ ...g, doors: g.leaves.map(leaf).filter((d): d is Leaf => !!d), shut: false }));
  const spots: [string, number, number, number][] = [['pu_front', 4.95, -0.5, 1], ['pu_side', 15.0, 8.0, 1]];
  for (const [name, a, c, gate] of spots) {
    const p = toWorld(a, c);
    game.interact.add({
      id: `mab:${name}`,
      position: { x: p.x, y: hero.root.matrixWorld.elements[13] + 0.6, z: p.z },
      radius: 1.5,
      label: () => (gates[gate].shut ? 'Open the door' : null),
      onUse: () => {
        sfx('clang', { x: p.x, y: game.player.body.position.y, z: p.z }, 0.3);
        toast(gates[gate].text);
      },
    });
  }
  const shopDoor = hero.marker('counter', 'pragati_door');
  if (shopDoor) {
    game.interact.add({
      id: 'mab:pragati_door',
      position: shopDoor.position,
      radius: 1.6,
      label: () => (gates[0].shut ? 'Open the door' : null),
      onUse: () => {
        sfx('clang', shopDoor.position, 0.3);
        toast(gates[0].text);
      },
    });
  }

  function hours(): void {
    const zone = game.heroes.currentZone;
    for (const g of gates) {
      const shut = !g.open() && zone !== g.zone; // nobody gets locked in
      if (shut !== g.shut || (shut && !g.doors[0]?.locked)) {
        g.shut = shut;
        for (const d of g.doors) d.locked = shut;
        if (shut) for (const n of g.leaves) game.heroes.door(hero.id, `DOOR_${n}`, false);
      }
    }
  }

  // ------------------------------------------------------------------ the two people behind the counters
  function staff(): void {
    const npc = game.service<NpcService>('npc');
    if (!npc) return;
    const p = game.player.body.position;
    for (const g of gates) {
      const m = keeperAt(g.inside);
      const d = Math.hypot(p.x - m.position.x, p.z - m.position.z);
      const h = keepers.get(g.inside);
      if (h && (!h.alive || !g.open() || d > 60)) {
        if (h.alive) npc.remove(h);
        keepers.delete(g.inside);
      } else if (!h && g.open() && d < 45) {
        const shop = g.inside === 'pragati';
        keepers.set(g.inside, npc.spawn({
          x: m.position.x, y: m.position.y, z: m.position.z, heading: m.heading,
          role: shop ? 'shopkeeper' : 'staff', pose: 'counter', sex: shop ? 'm' : 'f', free: true, range: 45,
          lines: shop ? HELLO : PLACEMENT_LINES,
          onTalk: shop ? sell : undefined,
        }));
      }
    }
  }

  // the two furnished rooms are far apart: each is drawn only while the player is near it
  const furnished = [['INT_pragati', keeperAt('pragati').position, 42], ['INT_placement', keeperAt('placement').position, 42]].map(([n, at, reach]) => ({
    node: hero.root.getObjectByName(n as string), at: at as THREE.Vector3, reach: reach as number,
  }));
  function show(): void {
    const c = game.camera.position;
    for (const f of furnished) if (f.node) f.node.visible = Math.hypot(c.x - f.at.x, c.z - f.at.z) < f.reach;
  }

  let slow = 0;
  hours();
  return {
    people, keepers, picker, bought, shopOpen,
    update(dt: number): void {
      people.update(dt);
      slow -= dt;
      if (slow > 0) return;
      slow = 0.3;
      hours();
      staff();
      show();
    },
  };
}
