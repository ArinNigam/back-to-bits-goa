// Missions 1 to 3: the morning tut, the FK date, the midsem paper.
import type { NpcHandle } from '../npc/types';
import { KUNAL, TA, TARA } from './cast';
import type { Ctx, MissionDef, V3 } from './engine';
import { dist, entrance, frame, heading, marker, up } from './geo';
import { Watch } from './stealth';

// ------------------------------------------------------------------------------------------------ 1. the tut

const TUT_LIMIT = 118;

const tut: MissionDef = {
  id: 'tut',
  n: 1,
  title: 'Aath baje ka tut',
  date: '5 AUGUST · SEM 5',
  brief: 'Take your ID card from the desk and reach LT-1 before 8.',
  where: 'Outside room 217, AH-2',
  place: 'ah2',
  hours: 7 + 50 / 60,
  respect: 5,
  passed: 'First tut, on time. A decent start to the sem.',
  marker(g) {
    return g.heroes.get('ah_hostel') ? frame(g, 'ah_hostel')(-0.75, 11.9, 3.62) : null;
  },

  async intro(c) {
    await c.need('ah_hostel');
    const H = frame(c.g, 'ah_hostel');
    c.tp(H(-0.05, 14.77, 3.62), 2.4);
    c.data.kunal = c.npc({ ...KUNAL, ...H(-0.2, 12.2, 3.62), heading: 0 });
    // how he got here
    await c.card('TWO YEARS AGO', 'You got MSc Maths. You wanted CSE.', 3.4);
    await c.card('', 'You studied honestly. The others "managed" the paper.', 3.8);
    await c.card('', 'The cutoff went up. They are all in CSE. You are in EEE.', 3.6);
    await c.card('TODAY', 'Third year. CGPA 6.45. This sem something has to change.', 3.4);
    c.cam(H(0.95, 13.75, 5.35), H(-0.6, 15.9, 4.2), { to: H(0.7, 13.9, 5.2), dur: 9 });
    c.sfx('thud', 0.9, H(-0.75, 13.27, 4.6), 1.15);
    await c.wait(0.25);
    c.sfx('thud', 1, H(-0.75, 13.27, 4.6), 1.1);
    await c.wait(0.7);
    await c.say('Kunal', 'Oye, utha? Aath baje tut hai. Is sem toh jaana tha na tujhe.');
    await c.say('Tum', 'Haan. Is sem har tut, har class. Che point chaar paanch se kaam nahi chalega.');
    c.cam(H(-0.1, 15.9, 5.3), H(1.1, 15.9, 4.3), { dur: 0 });
    await c.say('Kunal', 'Average pe C milta hai bhai. B chahiye toh average se upar rehna padega. Har baar.');
    await c.say('Tum', 'Toh rahenge. Saat baj ke pachaas ho gaye. Chal.');
    c.remove(c.data.kunal as NpcHandle);
  },

  async play(c) {
    const g = c.g;
    const desk = marker(g, 'ah_hostel', 'hostel', 'desk', frame(g, 'ah_hostel')(1.11, 16.22, 4.4));
    c.objective('Take your ID card and notebook from the desk');
    await c.use(desk, 'Take ID card and notebook', { r: 1.4, tall: 2.2, goal: 'Desk' });
    c.sfx('paper', 0.7);
    const door = entrance(g, 'lt1', { x: 330.98, y: 63.69, z: -144.09 });
    c.objective('Reach LT-1 before 8', 'Any route you like. You remember the lawns and the shortcuts.');
    c.timer(TUT_LIMIT, 'late', 'It is 8:00. The door is already shut.');
    c.every(() => {
      if (c.timeLeft >= 0) c.clock(8 - (c.timeLeft / TUT_LIMIT) * (10 / 60));
    });
    let said = 0;
    c.every(() => {
      const d = dist(c.me, door);
      if (said === 0 && d < 230) {
        said = 1;
        c.line('Tum', 'Saans phool rahi hai. Do saal se bhaaga nahi hoon.');
      } else if (said === 1 && d < 90) {
        said = 2;
        c.line('Tum', 'LT-1 dikh raha hai. Bas thoda aur.');
      }
    });
    await c.reach(door, 'LT-1', { r: 3.6, dy: 3, tall: 40, guide: 'lt1' });
    c.stopTimer();
  },

  async outro(c) {
    // inside the hall: he takes a front bench, the class is already in
    await c.need('lt_a');
    const seat = marker(c.g, 'lt_a', 'seat', 'lec0', { x: 344.36, y: 64.73, z: -145.25 });
    const at = marker(c.g, 'lt_a', 'npc', 'professor', { x: 339.86, y: 64.4, z: -145.88 });
    const face = heading(seat, at);
    c.clock(8.02);
    const stand = { x: (seat.x + at.x) / 2, y: at.y, z: (seat.z + at.z) / 2 };
    c.tp(stand, face);
    // the hall's own professor and class are in from 8; a few more fill the benches around him
    const mates: [number, number, number][] = [[1.6, 0, 0], [-1.7, 0, 0], [-2.6, 0, 0]];
    const fx = Math.sin(face);
    const fz = Math.cos(face);
    mates.forEach(([side, back, rise], i) => {
      const x = seat.x + fz * side - fx * back;
      const z = seat.z - fx * side - fz * back;
      const m = c.npc({ name: '', sex: i % 2 ? 'f' : 'm', role: 'student', x, y: seat.y + rise - 0.42, z, heading: face });
      m.sit(true, 'bench', seat.y + rise);
    });
    const side = (k: number, back: number, h: number): V3 => ({ x: seat.x - fx * back + fz * k, y: seat.y + h, z: seat.z - fz * back - fx * k });
    // he walks in and stands in front of sir, the class watching from the benches
    const mid = { x: (stand.x + at.x) / 2, y: at.y + 1.25, z: (stand.z + at.z) / 2 };
    c.cam(side(3.4, -1.2, 1.2), mid, { to: side(3.0, -1.6, 1.2), dur: 12 });
    await c.say('Tut sir', 'Arre wah. Third year mein pehli baar time pe? Naya sem, naya insaan?');
    await c.say('Tum', 'Koshish hai sir.');
    await c.say('Tut sir', 'Baitho. Aaj surprise quiz hai.');
    c.seat(seat, face);
    c.cam(side(-1.2, -2.7, 1.25), up(seat, 0.55), { to: side(-0.9, -2.3, 1.2), dur: 6 });
    await c.wait(0.6);
    await c.say('Tum', 'Pehle hi din?');
    await c.wait(0.8);
  },

  async failScene(c) {
    c.clock(8.01);
    c.orbit(c.me, { yaw: c.g.player.heading + 2.6, dist: 4.5, h: 1.8, turn: 0.4, dur: 8 });
    c.sfx('bell', 0.7);
    await c.say('Tut sir', 'Aath baj gaye. Darwaza band. Jo late hai, woh bahar se hi seekhe.');
    await c.say('Tum', 'Pehla hi tut miss. Shabaash.');
  },
};

// ------------------------------------------------------------------------------------------------ 2. FK

const DOSA = ['Masala dosa', 'Cheese Mysore masala dosa', 'Aloo paratha', 'Paneer roll'];
const MAGGI = ['Cheese Maggi', 'Veg Maggi', 'Fried Maggi'];
const CONE = ['Chocolate cone', 'Mango cone', 'Butterscotch cone'];

interface FkData {
  tara: NpcHandle;
  seat: V3;
  mine: V3;
  order: V3;
  amul: V3;
}

const fk: MissionDef = {
  id: 'fk',
  n: 2,
  title: 'Dosa, Maggi aur Tara',
  date: '23 AUGUST',
  brief: 'Tara is calling you to FK. Remember her order: what she said on the call.',
  where: 'In front of the library',
  place: 'library',
  hours: 17.4,
  respect: 10,
  passed: 'Right dosa, right Maggi, right cone. Tara will remember that you remembered.',
  marker(g) {
    return g.heroes.get('food_fk') ? entrance(g, 'library', { x: 262.5, y: 71.0, z: -45.5 }) : null;
  },

  async intro(c) {
    const g = c.g;
    await c.need('food_fk', 'food_subspot');
    const start = entrance(g, 'library', { x: 262.5, y: 71.0, z: -45.5 });
    const seat = marker(g, 'food_fk', 'seat', 'um4_01', { x: 259.1, y: 71.5, z: -19.8 });
    const mine = marker(g, 'food_fk', 'seat', 'um4_11', { x: 257.8, y: 71.5, z: -20.4 });
    const order = marker(g, 'food_fk', 'order', 'food_king', { x: 262.1, y: 72.3, z: -23.1 });
    const amul = marker(g, 'food_subspot', 'order', 'amul', { x: 279.0, y: 72.2, z: -51.7 });
    c.tp(start, heading(start, order));
    const tara = c.npc({ ...TARA, x: seat.x, z: seat.z, y: seat.y - 0.47, heading: heading(seat, mine) });
    tara.sit(true, 'bench', seat.y);
    c.data.fk = { tara, seat, mine, order, amul } satisfies FkData;
    c.orbit(c.me, { yaw: heading(start, order) + 0.6, dist: 3.4, h: 1.65, turn: -0.5, dur: 16 });
    c.sfx('phone_ring', 0.6);
    await c.wait(1.6);
    c.sfx('phone_pickup', 0.6);
    await c.say('Tara', 'Hello! Lib mein ho? Main FK pe hoon, bhook se mar rahi hoon. Aa jao.');
    await c.say('Tum', 'Tara? Haan, aata hoon. Kya khaogi?');
    await c.say('Tara', 'Wahi jo hamesha. Cheese Mysore masala dosa, aur Maggi fried wali. Cheese wali nahi, fried.');
    await c.say('Tum', 'Cheese Mysore masala. Fried Maggi. Yaad hai.');
    await c.say('Tara', 'Dekhte hain. Pichhli baar kisi ne plain dosa la diya tha.');
    c.sfx('phone_pickup', 0.5);
    await c.wait(0.5);
    await c.say('Tum', 'Do saal mein pehli baar kisi ne khud bulaya hai. Order galat nahi hona chahiye.');
  },

  async play(c) {
    const g = c.g;
    const d = c.data.fk as FkData;
    const porch = entrance(g, 'food_king', { x: 259.7, y: 71.0, z: -20.4 });
    c.objective('Go to Food King', 'Tara is sitting at a table.');
    await c.reach(porch, 'Food King', { r: 5, guide: 'food_king', tall: 26 });
    c.line('Tara', 'Yahan! Order de do, main table pakad ke baithi hoon.', d.tara);
    c.objective('Order for two at the counter');
    await c.use(d.order, 'Order for two', { r: 1.9, dy: 2.6, goal: 'FK counter' });
    const dosa = await c.choice({ who: 'FK wale bhaiya', title: 'Which dosa?', text: 'What did Tara ask for on the call?', options: DOSA });
    const maggi = await c.choice({ who: 'FK wale bhaiya', title: 'And which Maggi?', options: MAGGI });
    c.line('FK wale bhaiya', 'Dosa tawe pe hai, plate se lamba banega.', d.order);
    c.sfx('sizzle', 0.7, d.order);
    c.objective('The order is being made', 'Wait near the counter.');
    await c.delay(5);
    c.line('FK wale bhaiya', 'Tray utha lo, order ready!', d.order);
    c.sfx('plates', 0.6, d.order);
    c.objective('Take the tray to Tara\'s table');
    await c.reach(d.mine, "Tara's table", { r: 1.5, tall: 3 });

    // ---- the plate lands
    if (dosa !== 1 || maggi !== 2) throw c.fail('order', dosa !== 1 ? `This is ${DOSA[dosa]}. She asked for Cheese Mysore masala dosa.` : `This is ${MAGGI[maggi]}. She asked for fried Maggi.`);
    c.cine(true);
    // he sits down across the table from her
    c.seat(d.mine, heading(d.mine, d.seat));
    const mid = { x: (d.seat.x + d.mine.x) / 2, y: d.seat.y, z: (d.seat.z + d.mine.z) / 2 };
    c.orbit(mid, { yaw: heading(d.seat, d.mine) + 1.35, dist: 3.3, h: 1.1, lookH: 0.45, turn: -0.3, dur: 40 });
    await c.say('Tara', 'Cheese Mysore masala. Aur fried Maggi. Tumhe sach mein yaad tha!');
    await c.say('Tum', 'Do hi cheezein thi. Itna toh maths wala yaad rakh leta hai.');
    await c.say('Tara', 'Maths wala? Tum toh EEE mein ho na?');
    await c.say('Tum', 'Dono. MSc Maths, upar se EEE. CSE chahiye tha. Cutoff ke time sabne jugaad laga liya, maine nahi lagaya.');
    await c.say('Tara', 'Aur ab?');
    await c.say('Tum', 'Ab sab CSE mein hain, aur main akela tut bhaag raha hoon.');
    await c.say('Tara', 'Akele kahan. Dosa toh do logon ka hai.');
    await c.say('Tara', 'Waise Waves aa raha hai. Tum control mein ho na? Prom night bhi hoti hai, suna hai.');
    await c.say('Tum', 'Haan... hoti hai.');
    await c.say('Tara', 'Chalo, meetha? Butterscotch ke bina mera din poora nahi hota.');
    c.unseat();
    c.cine(false);

    // ---- the parlour
    d.tara.sit(false);
    const stopFollow = c.follow(d.tara);
    c.objective('Walk with Tara to the ice-cream parlour', 'The Amul parlour, near the library.');
    await c.reach(up(d.amul, -1.2), 'Ice-cream parlour', { r: 3.2, guide: 'amul', tall: 26 });
    c.objective('Buy two cones');
    await c.use(d.amul, 'Buy two cones', { r: 1.9, dy: 2.6, goal: 'Parlour counter' });
    const cone = await c.choice({ who: 'Parlour wale bhaiya', title: 'Which cone for Tara?', options: CONE });
    stopFollow();
    if (cone !== 2) throw c.fail('cone', `${CONE[cone]}? She just said it: her day is not complete without butterscotch.`);
    c.sfx('plates', 0.5, d.amul);
  },

  async outro(c) {
    const d = c.data.fk as FkData;
    const me = c.me.clone();
    d.tara.face(me.x, me.z);
    c.orbit(me, { yaw: heading(me, d.tara.position) + 1.5, dist: 3.6, h: 1.55, turn: 0.5, dur: 20 });
    await c.say('Tara', 'Butterscotch! Tum sunte ho. Yeh rare hai is campus pe.');
    await c.say('Tum', 'Do saal se sunne ko koi tha hi nahi.');
    await c.say('Tara', 'Ab hai. Kal lib? Mujhe Digital Design samjha dena, tumhari branch hai.');
    await c.say('Tum', 'Digital Design mujhe khud samajhna hai. Par haan. Kal lib.');
    await c.say('Tum', 'Prom ke liye poochhna hai. Aaj nahi. Par poochhna hai.');
  },

  async failScene(c, reason) {
    const d = c.data.fk as FkData;
    c.orbit(d.tara.position, { yaw: heading(d.tara.position, c.me) + 0.8, dist: 3, h: 1.5, turn: -0.3, dur: 10 });
    if (reason === 'cone') {
      await c.say('Tara', 'Yeh kya hai? Maine abhi bola tha butterscotch.');
      await c.say('Tum', 'Woh... khatam ho gayi thi?');
      await c.say('Tara', 'Saamne rakhi hai. Rehne do, mujhe lab ke liye late ho raha hai.');
    } else {
      await c.say('Tara', 'Yeh maine nahi bola tha. Phir se wahi.');
      await c.say('Tum', 'Sorry, main abhi badal ke...');
      await c.say('Tara', 'Rehne do. Bhook mar gayi. Kal milte hain.');
    }
  },
};

// ------------------------------------------------------------------------------------------------ 3. the midsem paper

interface PaperData {
  kunal: NpcHandle;
  start: V3;
}

const paper: MissionDef = {
  id: 'paper',
  n: 3,
  title: 'Paper leak',
  date: '27 SEPTEMBER · THE DAY BEFORE MIDSEM',
  brief: "Photograph the Digital Design paper in Anupama ma'am's chamber (E 305, top floor) and get back to Kunal. Stay out of the TA's sight: keep out of the yellow light and do not run.",
  where: 'NAB courtyard, below the EEE block',
  place: 'nab',
  hours: 18.2,
  respect: 15,
  passed: 'Midsem: 31/40. Class average 19. Above average for the first time, and for the first time like this.',
  marker(g) {
    return g.heroes.get('nab') ? frame(g, 'nab')(-11.6, 10.4, -0.9) : null;
  },

  async intro(c) {
    await c.need('nab');
    const N = frame(c.g, 'nab');
    const start = N(-11.6, 10.4, -0.9);
    const k = N(-10.2, 11.6, -0.9);
    c.tp(start, heading(start, k));
    const kunal = c.npc({ ...KUNAL, ...k, heading: heading(k, start) });
    c.data.paper = { kunal, start } satisfies PaperData;
    c.orbit(start, { yaw: heading(start, N(-11.6, 30, 0)) + Math.PI + 0.5, dist: 4.4, h: 1.7, turn: -0.4, dur: 14 });
    await c.say('Kunal', 'Kal Digital Design ka midsem hai. Tayyari?');
    await c.say('Tum', 'K-map tak pahuncha hoon. Sequential circuits baaki hain. Poore.');
    await c.say('Kunal', "Sun. Anupama ma'am saade paanch baje nikal jaati hain. Paper chamber mein desk pe rehta hai. E 305, upar.");
    await c.say('Tum', 'Tu keh kya raha hai?');
    await c.say('Kunal', 'Wahi jo first year mein sabne kiya tha, aur tune nahi kiya. Dekh aaj hum kahan hain, aur tu kahan.');
    c.cam(N(-14.4, 26, 6.1), N(-14.4, 45, 5.2), { to: N(-14.4, 30, 6.1), dur: 7 });
    await c.say('Kunal', "Bas teen TA ghoomte hain, ma'am ke bodyguard. Unki nazar ke saamne mat aana. Aur bhaagna mat, awaaz hoti hai.");
    c.orbit(start, { yaw: heading(start, k) + 2.4, dist: 3.2, h: 1.6, turn: 0.3, dur: 10 });
    await c.say('Tum', 'Do saal imaandaari ki. Mila kya? EEE aur che point chaar paanch.');
    await c.say('Tum', 'Time badal gaya hai. Bas photo leni hai. Ek baar.');
  },

  async play(c) {
    const g = c.g;
    const N = frame(g, 'nab');
    const d = c.data.paper as PaperData;
    const F1 = 0.45;
    const F2 = 4.05;
    const watch = new Watch(c);
    const ta = (p: V3, h = 0): NpcHandle => c.npc({ ...TA, ...p, heading: h });
    // 1: the verandah on the court, first floor: walks away to the west and comes back
    watch.add({ npc: ta(N(-20, 18.4, F1)), name: 'TA', route: [{ ...N(-15.2, 18.4, F1), wait: 1.2 }, { ...N(-36, 18.4, F1), wait: 2.5 }], speed: 1.3, range: 9 });
    // 2: the long verandah upstairs, past ma'am's door
    watch.add({ npc: ta(N(-14.4, 44, F2)), name: 'TA', route: [{ ...N(-14.4, 25.5, F2), wait: 1.5 }, { ...N(-14.4, 54.5, F2), wait: 3 }], speed: 1.25, range: 10 });
    // 3: upstairs on the court side: stands at the far end reading the notice board, now and then walks over
    watch.add({ npc: ta(N(-34, 18.4, F2)), name: 'TA', route: [{ ...N(-36, 18.4, F2), wait: 9, look: N(-36, 25, F2) }, { ...N(-18.5, 18.4, F2), wait: 1.5 }], speed: 1.2, range: 8 });
    c.every(() => {
      if (watch.alert >= 1 && !c.data.caught) c.data.caught = watch.guards.find((x) => x.sees)?.npc ?? watch.guards[0]?.npc;
      if (watch.alert >= 1) c.lose('caught', 'The TA saw you. A student near the chamber with no reason to be there.');
    });
    c.data.watch = watch;

    const deskSpot = N(-19.3, 38.5, F2);
    c.objective("Reach ma'am's chamber, E 305", 'The stairs are in the EEE block. Stay out of the TA\'s yellow light.');
    await c.reach(N(-17.6, 39.4, F2), 'E 305', { r: 1.5, dy: 1.6, tall: 3 });
    c.objective('Photograph the paper on the desk');
    await c.use(up(deskSpot, 1), 'Photograph the paper', { r: 1.9, goal: 'Desk', tall: 2 });
    c.objective('Taking the photo...', 'Hold still.');
    for (let i = 0; i < 4; i++) {
      await c.delay(0.8);
      c.sfx('switch', 0.5, deskSpot, 1.5);
    }
    c.line('Tum', 'Chaar page. Saare aa gaye. Ab nikalo yahan se.');
    c.objective('Get back to Kunal without being seen', 'The same way, in reverse.');
    await c.reach(d.start, 'Kunal', { r: 2.4, dy: 1.6, tall: 26 });
  },

  async outro(c) {
    const d = c.data.paper as PaperData;
    c.orbit(d.start, { yaw: heading(d.start, d.kunal.position) + 1.9, dist: 3.6, h: 1.6, turn: 0.4, dur: 16 });
    await c.say('Kunal', 'Mil gaya? Dikha. Haan... yeh toh poora paper hai.');
    await c.say('Tum', 'Haath abhi tak kaanp rahe hain.');
    await c.say('Kunal', 'Pehli baar sabke kaanpte hain. Welcome to the club.');
    await c.card('A WEEK LATER', 'Digital Design midsem: 31/40. Average: 19.', 3.6);
    await c.say('Tum', 'Average se baarah upar. Achha lagna chahiye tha. Thoda kam lag raha hai.');
  },

  async failScene(c) {
    const who = c.data.caught as NpcHandle | undefined;
    const at = who?.position ?? c.me;
    if (who) who.face(c.me.x, c.me.z);
    c.orbit(c.me, { yaw: heading(c.me, at) + 0.9, dist: 3.8, h: 1.7, turn: -0.3, dur: 10 });
    c.sfx('whistle', 0.5);
    await c.say('TA bhaiya', "Ruko! Yahan kya kar rahe ho? Ma'am ka chamber band hai abhi.");
    await c.say('Tum', 'Woh... doubt poochhna tha.');
    await c.say('TA bhaiya', 'Doubt? Midsem se ek din pehle, shaam ke che baje? ID card dikhao.');
  },
};

export const ACT1: MissionDef[] = [tut, fk, paper];
export type { Ctx };
