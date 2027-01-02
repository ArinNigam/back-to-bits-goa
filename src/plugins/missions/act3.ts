// Missions 7 to 9: the birthday GPL, two seats and a socket on the night before compre, and the two marks.
import type { NpcHandle } from '../npc/types';
import { KUNAL, MAAM, NEEL, PARTH, TARA } from './cast';
import type { Ctx, MissionDef, V3 } from './engine';
import { play as gplGame } from './games/gpl';
import { PAPER, play as paperGame } from './games/paper';
import { dist, entrance, frame, ground, heading, marker, up } from './geo';

// ------------------------------------------------------------------------------------------------ 7. birthday

/** shouted by whoever landed one (tools/voices/list.mjs reads this) */
const KICKED = ['Yeh lagi!', 'Ek aur!', 'Seedha nishaane pe!'];

interface GplData {
  at: V3;
  friends: NpcHandle[];
  tara?: NpcHandle;
  hit: number;
}

const gpl: MissionDef = {
  id: 'gpl',
  n: 7,
  title: 'Birthday GPL',
  date: '14 NOVEMBER · 11:59 PM',
  brief: 'It is midnight. The whole wing is waiting at Flag Lawns. When a kick comes, dodge the right way: left, down, right.',
  where: 'Flag Lawns',
  place: 'flag_lawns',
  hours: 23.98,
  respect: 15,
  passed: 'You are twenty-one, and you can still sit down. The wing admits it: this one is hard to hit.',
  marker(g) {
    return ground(g, 176.9, -113.6);
  },

  async intro(c) {
    const g = c.g;
    const at = ground(g, 176.9, -113.6);
    c.tp(at, 0);
    const ring: [typeof KUNAL, number][] = [[KUNAL, -2.2], [NEEL, 3.14], [PARTH, 2.2]];
    const friends = ring.map(([part, a]) => {
      const p = ground(g, at.x + Math.sin(a) * 9, at.z + Math.cos(a) * 9);
      return c.npc({ ...part, ...p, heading: heading(p, at) });
    });
    c.data.gpl = { at, friends, hit: 0 } satisfies GplData;
    c.orbit(at, { yaw: 0.4, dist: 4.2, h: 1.7, turn: 0.7, dur: 20 });
    await c.say('Tum', 'Kunal ne bola tha "flag lawns pe aa, kuch dikhana hai". Baarah bajne wale hain. Mujhe pata hai kya dikhana hai.');
    c.sfx('bell', 0.6);
    await c.wait(0.8);
    void Promise.all(friends.map((f, i) => c.walk(f, ground(g, at.x + Math.sin(ring[i][1]) * 2.1, at.z + Math.cos(ring[i][1]) * 2.1), 4.6))).catch(() => undefined);
    await c.say('Kunal', 'HAPPY BIRTHDAY BHAI! Ikkees saal! Pakdo isko!');
    await c.say('Neel', 'Cake INS se aa raha hai. Pehle rasam.');
    await c.say('Tum', 'Rasam? GPL ka full form toh "General Promotion to the Laughter" hai na?');
    await c.say('Parth', 'Haan haan, bilkul wahi. Ikkees saal, ikkees laat. Ginti main karunga.');
    await c.say('Kunal', 'Bhaag sakta hai toh bhaag. Baayein, neeche, daayein. Jo lagi, woh teri.');
  },

  async play(c) {
    const g = c.g;
    const d = c.data.gpl as GplData;
    c.objective('Dodge the kicks', 'Move the right way on the beat. More than three hits and you are done.');
    for (const f of d.friends) f.face(c.me.x, c.me.z);
    const r = await c.minigame((host) =>
      gplGame(host, {
        seed: 21,
        bpm: 104,
        kicks: 21,
        lives: 4,
        paused: () => g.paused,
        sfx: (name, volume, pitch) => c.sfx(name, volume ?? 0.5, undefined, pitch ?? 1),
        onKick: (lane, dodged) => {
          const f = d.friends[lane];
          if (f?.alive) f.face(c.me.x, c.me.z);
          if (!dodged) {
            d.hit++;
            c.line(['Kunal', 'Neel', 'Parth'][lane], KICKED[d.hit % 3], f, 1200);
          }
        },
      }),
    );
    c.data.result = r;
    if (!r.won) throw c.fail('kicked', `${r.hit} kicks landed. You will be taking notes standing up in tomorrow's tut.`);
  },

  async outro(c) {
    const g = c.g;
    const d = c.data.gpl as GplData;
    const p = ground(g, d.at.x + 11, d.at.z + 6);
    const tara = c.npc({ ...TARA, ...p, heading: heading(p, d.at) });
    d.tara = tara;
    c.orbit(d.at, { yaw: 2.6, dist: 5, h: 1.8, turn: -0.6, dur: 24 });
    await c.say('Parth', 'Ikkees mein se mushkil se do-teen lagi. Yeh insaan nahi hai, machhli hai.');
    await c.say('Kunal', 'Controls wala hai na, dodge karna aata hai. Chal, cake kaat.');
    void c.walk(tara, ground(g, d.at.x + 1.6, d.at.z + 1.2), 2.2);
    await c.say('Neel', 'Oye, peeche dekh. Koi aaya hai.');
    await c.wait(1.6);
    tara.face(c.me.x, c.me.z);
    c.orbit(c.me, { yaw: heading(c.me, tara.position) + 1.2, dist: 3.4, h: 1.6, turn: 0.4, dur: 14 });
    await c.say('Tara', 'Happy birthday. Butterscotch cake laayi hoon, INS se. Birthday cake wahin ka best hota hai.');
    await c.say('Tum', 'Tumhe yaad tha?');
    await c.say('Tara', 'Prom ke baad se kaafi kuch yaad rehta hai. Chalo, isse pehle ki yeh log cake tumhare muh pe laga dein.');
    await c.say('Kunal', 'Woh toh lagega hi.');
  },

  async failScene(c) {
    const d = c.data.gpl as GplData;
    c.orbit(d.at, { yaw: 2.6, dist: 4.6, h: 1.5, turn: 0.5, dur: 12 });
    await c.say('Parth', 'Aur yeh rahi ikkeesvi! Poori ki poori lagi.');
    await c.say('Tum', 'Bas... bas karo... main kal baith nahi paunga.');
    await c.say('Kunal', 'Koi na. Kal tut mein khade rehna. Happy birthday bhai!');
  },
};

// ------------------------------------------------------------------------------------------------ 8. the night before compre

const SEAT_LIMIT = 170;

interface Table {
  /** two seat markers of the same table, or one */
  seats: [string, string] | [string];
  /** measured fallbacks in the library's frame */
  at: [number, number, number];
  where: string;
  /** a real candidate (two seats); the others are decoys */
  real?: boolean;
  /** decoy: what is wrong here */
  wrong?: string;
}

const TABLES: Table[] = [
  { seats: ['h8_0', 'h8_3'], at: [-25.9, -19.8, 0.45], where: 'Reading hall', real: true },
  { seats: ['h14_0', 'h14_3'], at: [-32.5, -22.8, 0.45], where: 'Reading hall', real: true },
  { seats: ['fg1_0', 'fg1_3'], at: [-20.5, 28.3, 3.85], where: 'Upper gallery', real: true },
  { seats: ['h2_0', 'h2_3'], at: [-32.5, -11.6, 0.45], where: 'Reading hall', wrong: 'Two seats, but the socket board is burnt out. You plugged in the charger and nothing happened.' },
  { seats: ['fg3_0', 'fg3_3'], at: [-13.8, 28.5, 3.85], where: 'Upper gallery', wrong: 'Bags on both chairs. "He is coming, ten minutes." Those ten minutes last three hours.' },
  { seats: ['win4_0'], at: [-34.3, 16.3, 0.45], where: 'Window table', wrong: 'There is a socket, but only one seat. Tara will not sit alone.' },
  { seats: ['ge2_0'], at: [-0.4, 28.4, 0.45], where: 'East wing', wrong: 'One seat, and no socket either. Only the book people sit here.' },
  { seats: ['gw2_1'], at: [-36.5, 28.9, 0.45], where: 'West wing', wrong: 'One seat. Six chargers are already on the extension board.' },
];

/** what Tara has heard, after a wrong table: first vaguely, then exactly */
const SEAT_HINTS = {
  up: ['Kisi ne bola upar wali manzil pe ek table abhi khaali hui hai.', 'Seedhi chadho. Gallery mein dekho.'],
  down: ['Kisi ne bola neeche reading hall mein ek table abhi khaali hui hai.', 'Reading hall, peeche ki taraf. Jaldi.'],
};

interface CompreData {
  tara: NpcHandle;
  right: number;
  spots: V3[];
  checked: number;
  /** where he stood when he found the table: he is put back there after the scene, not left in a chair */
  from?: V3;
}

const compre: MissionDef = {
  id: 'compre',
  n: 8,
  title: 'Do seat, ek socket',
  date: '6 DECEMBER · THE NIGHT BEFORE COMPRE',
  brief: 'The power is out across campus and only the library generator is running. Tara\'s laptop is at 9%: find two seats together, one with a working socket.',
  where: 'At the library door',
  place: 'library',
  hours: 21.2,
  respect: 15,
  passed: 'Two seats, one socket, till two in the night. For the first time you understood Digital Design on your own.',
  marker(g) {
    return g.heroes.get('library') ? entrance(g, 'library', { x: 250.3, y: 70.8, z: -56.6 }) : null;
  },

  async intro(c) {
    const g = c.g;
    await c.need('library');
    const L = frame(g, 'library');
    const start = entrance(g, 'library', { x: 250.3, y: 70.8, z: -56.6 });
    const inside = L(-19, 24, 0.45);
    c.tp(start, heading(start, inside));
    const tp = { x: start.x + 1.1, y: start.y, z: start.z + 0.4 };
    const tara = c.npc({ ...TARA, ...tp, heading: heading(tp, start) });
    const reals = TABLES.map((t, i) => (t.real ? i : -1)).filter((i) => i >= 0);
    const right = reals[Math.floor(Math.random() * reals.length)];
    const spots = TABLES.map((t) => {
      const a = marker(g, 'library', 'seat', t.seats[0], L(...t.at));
      const b = t.seats[1] ? marker(g, 'library', 'seat', t.seats[1], a) : a;
      return { x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2 };
    });
    c.data.compre = { tara, right, spots, checked: 0 } satisfies CompreData;
    c.orbit(start, { yaw: heading(start, inside) + Math.PI - 0.6, dist: 4, h: 1.7, turn: 0.5, dur: 22 });
    await c.say('Tum', 'Kal Digital Design ka compre. Aur aath baje se poore campus ki light gayi hai.');
    await c.say('Tara', 'Sirf library ka generator chal raha hai. Isliye aadha campus yahin hai.');
    await c.say('Tara', 'Mere saare notes laptop mein hain. Nau percent bacha hai. Socket nahi mila toh hum dono gaye.');
    await c.say('Tum', 'Midsem maine... alag tarah se nikala tha. Compre khud se dena hai. Tumhare notes chahiye.');
    await c.say('Tara', 'Toh dhoondo. Do seat saath mein, ek pe socket. Main peeche hoon.');
  },

  async play(c) {
    const g = c.g;
    const d = c.data.compre as CompreData;
    const stopFollow = c.follow(d.tara);
    c.onEnd(stopFollow, true);
    c.timer(SEAT_LIMIT, 'battery', 'The laptop died. The notes are gone, and compre is at nine tomorrow morning.');
    c.every(() => c.meter("Tara's laptop", Math.max(0, c.timeLeft) / SEAT_LIMIT, c.timeLeft < 40));
    const show = (): void => c.objective('Find two seats together, one with a socket', `Check the tables (${d.checked} checked). Ground floor, reading hall, upper gallery.`);
    show();
    const rightAt = d.spots[d.right];
    const upstairs = TABLES[d.right].at[2] > 2;
    const hints = upstairs ? SEAT_HINTS.up : SEAT_HINTS.down;
    let found = false;
    TABLES.forEach((t, i) => {
      const at = d.spots[i];
      let seen = false;
      const unmark = c.mark(up(at, 0.2), t.where, { tall: 2.2, map: false });
      c.point(up(at, 0.9), () => (seen || found ? null : 'Check this table'), () => {
        seen = true;
        unmark();
        d.checked++;
        if (i === d.right) {
          d.from = { x: c.me.x, y: c.me.y, z: c.me.z };
          found = true;
          return;
        }
        c.sfx('error', 0.4);
        const why = t.wrong ?? 'Someone put a bag down a second before you. "Bro, this seat is taken."';
        c.note(t.where, 'This will not do', why);
        c.line('Tara', hints[Math.min(hints.length - 1, d.checked - 1)], d.tara, 3200);
        show();
      }, { r: 1.9, dy: 1.6, priority: 5 });
    });
    c.goal = null;
    await c.until(() => found);
    void rightAt;
    c.stopTimer();
    c.sfx('coin', 0.6);
  },

  async outro(c) {
    const g = c.g;
    const d = c.data.compre as CompreData;
    const t = TABLES[d.right];
    const L = frame(g, 'library');
    const a = marker(g, 'library', 'seat', t.seats[0], L(...t.at));
    const b = marker(g, 'library', 'seat', t.seats[1] ?? t.seats[0], a);
    d.tara.teleport(a.x, a.z, a.y);
    d.tara.face(b.x, b.z);
    d.tara.sit(true, 'bench', a.y + 0.46);
    c.seat({ x: b.x, y: b.y + 0.46, z: b.z }, heading(b, a));
    c.orbit({ x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2 }, { yaw: heading(a, b) + 1.5, dist: 3.4, h: 1.5, lookH: 0.9, turn: 0.6, dur: 26 });
    c.sfx('switch', 0.6);
    await c.say('Tara', 'Charging... chal gaya! Nau se dus percent. Tum genius ho.');
    await c.say('Tum', 'Genius hota toh CSE mein hota.');
    await c.say('Tara', 'Phir wahi. Suno: jo log first year mein jugaad se aage nikle the, unhe aaj bhi K-map nahi aata.');
    await c.say('Tum', 'Mujhe bhi midsem mein nahi aata tha.');
    await c.say('Tara', 'Pata hai. Isliye aaj raat do baje tak yahin baithoge. Flip-flop se shuru karte hain.');
    await c.card('TWO IN THE NIGHT', 'Sequential circuits: done. On your own.', 3.4);
    c.unseat();
    if (d.from) c.tp(d.from, heading(d.from, a));
  },

  async failScene(c) {
    const d = c.data.compre as CompreData;
    d.tara.face(c.me.x, c.me.z);
    c.orbit(c.me, { yaw: heading(c.me, d.tara.position) + 1.1, dist: 3.4, h: 1.6, turn: 0.4, dur: 12 });
    c.sfx('switch', 0.5, undefined, 0.6);
    await c.say('Tara', 'Band ho gaya. Zero percent. Saare notes isi mein the.');
    await c.say('Tum', 'Mere paas ek hi kitaab hai. Aur usme aadhe page nahi hain.');
    await c.say('Tara', 'Toh aaj raat usi aadhi kitaab se padhna padega.');
  },
};

// ------------------------------------------------------------------------------------------------ 9. two marks

interface MarksData {
  maam: NpcHandle;
  door: V3;
  desk: V3;
  start: V3;
}

const marks: MissionDef = {
  id: 'marks',
  n: 9,
  title: 'Do number',
  date: '16 DECEMBER · PAPER SHOWING, LAST DAY OF SEM',
  brief: `Digital Design compre: ${PAPER.written}/${PAPER.max}. Average ${PAPER.average}. Get two more marks out of Anupama ma'am: C at the average, C minus below it.`,
  where: 'NAB courtyard, below the EEE block',
  place: 'nab',
  hours: 18.1,
  respect: 25,
  passed: 'Digital Design: C. The electives carried the rest. Sem 5 is over.',
  marker(g) {
    return g.heroes.get('nab') ? frame(g, 'nab')(-11.6, 10.4, -0.9) : null;
  },

  async intro(c) {
    const g = c.g;
    await c.need('nab');
    const N = frame(g, 'nab');
    const F2 = 4.05;
    const start = N(-11.6, 10.4, -0.9);
    const door = N(-17.2, 39.4, F2);
    const desk = N(-19.3, 38.5, F2);
    c.tp(start, heading(start, N(-11.6, 30, 0)));
    const mp = N(-20.6, 38.5, F2);
    const maam = c.npc({ ...MAAM, ...mp, heading: heading(mp, door) });
    c.data.marks = { maam, door, desk, start } satisfies MarksData;
    c.orbit(start, { yaw: 2.4, dist: 4, h: 1.7, turn: 0.6, dur: 22 });
    await c.card('DIGITAL DESIGN · COMPRE', `Yours: ${PAPER.written} / ${PAPER.max}    Average: ${PAPER.average}`, 3.6);
    await c.say('Tum', 'Taintalis. Average paintalis. Do number. Average pe C milta hai, do number neeche C minus.');
    await c.say('Tum', 'Baaki electives mein B aur A minus aa raha hai. DD mein C aaya toh SG saat ke upar. C minus aaya toh phir wahi che point kuch.');
    c.cam(N(-14.4, 28, 6.0), N(-17.6, 39.4, 5.2), { to: N(-14.4, 33, 5.8), dur: 8 });
    await c.say('Tum', "Paper showing aaj che baje tak hai. E 305. Wahi chamber jahan September mein chori se gaya tha.");
    await c.say('Tum', 'Is baar darwaze se jaunga. Aur is baar jo number hain, mere apne hain.');
  },

  async play(c) {
    const g = c.g;
    const d = c.data.marks as MarksData;
    c.objective("Go to Anupama ma'am's chamber, E 305", 'Top floor. No need to hide this time.');
    await c.use(up(d.door, 1), 'Knock and go in', { r: 1.7, dy: 1.8, goal: 'E 305', tall: 3 });
    c.sfx('thud', 0.6, d.door);
    const inside = frame(g, 'nab')(-17.9, 39.3, 4.05);
    c.tp(inside, heading(inside, d.maam.position));
    d.maam.face(c.me.x, c.me.z);
    c.line("Anupama ma'am", 'Come in. Paper showing? ID number bolo... haan, yeh raha. Do minute hain mere paas.', d.maam, 4200);
    await c.delay(2.6);
    c.objective("Find two marks", "Every wrong argument costs you some of ma'am's patience.");
    const r = await c.minigame((host) =>
      paperGame(host, {
        paused: () => g.paused,
        sfx: (name, volume, pitch) => c.sfx(name, volume ?? 0.5, undefined, pitch ?? 1),
        say: (who, text) => c.line(who, text, undefined, 1500 + text.length * 55),
      }),
    );
    c.data.result = r;
    if (!r.won) throw c.fail('grade', `${PAPER.written + r.gained}/${PAPER.max}. Below the average: C minus.`);
  },

  async outro(c) {
    const g = c.g;
    const d = c.data.marks as MarksData;
    const N = frame(g, 'nab');
    d.maam.face(c.me.x, c.me.z);
    // from the door, over his shoulder, at her desk
    c.cam(N(-16.5, 40.7, 5.75), d.maam, { to: N(-16.9, 40.4, 5.65), dur: 24 });
    await c.say("Anupama ma'am", 'Paintalis. Theek hai, register mein chadha rahi hoon. Average pe ho.');
    await c.say('Tum', "Thank you, ma'am.");
    await c.say("Anupama ma'am", 'Ek baat. Midsem mein tumhare ikattees the. Compre ka paper midsem se aasaan tha, aur usme tum average pe ho.');
    await c.say('Tum', "...Ji ma'am.");
    await c.say("Anupama ma'am", 'Main kuch nahi poochh rahi. Par compre wale number mujhe zyada sachche lage. Agle sem aise hi dena.');
    const start = d.start;
    c.tp(start, 2.6);
    const tp = { x: start.x + 1.4, y: start.y, z: start.z + 0.6 };
    const tara = c.npc({ ...TARA, ...tp, heading: heading(tp, start) });
    c.orbit(start, { yaw: 0.9, dist: 4.4, h: 1.7, turn: 0.7, dur: 26 });
    await c.say('Tara', 'Kya hua? Mile?');
    await c.say('Tum', 'Do number. C. Apne number se.');
    await c.say('Tara', 'Toh SG?');
    await c.say('Tum', 'Saat point do. Pehli baar saat ke upar.');
    await c.say('Tara', 'EEE wale, MSc Maths wale, Controls wale. Chalo, FK. Dosa meri taraf se, Maggi tumhari.');
    void N;
    void tara;
    // ---- the end of the semester: results, and everyone on the lawns before the trains home
    await c.card('A WEEK LATER', 'Results are out.', 2.4);
    await c.card('SEM 5 · RESULT', 'Digital Design: C · SG 7.2 · CGPA 6.45 to 6.60', 3.4);
    c.clock(17.85);
    const at = ground(g, 176.9, -113.6);
    c.tp(at, 0);
    const ring: [typeof KUNAL, number][] = [[TARA, 0.55], [KUNAL, -0.55], [NEEL, 1.5], [PARTH, -1.5]];
    for (const [part, a] of ring) {
      const q = ground(g, at.x + Math.sin(a) * 2.3, at.z + Math.cos(a) * 2.3);
      c.npc({ ...part, ...q, heading: heading(q, at) });
    }
    c.orbit(at, { yaw: 2.6, dist: 6.4, h: 2.0, turn: 0.9, dur: 34 });
    await c.say('Kunal', 'Sem khatam! Saat point do, bhai. Party kahan hai?');
    await c.say('Tum', 'Do saal pehle laga tha sab khatam ho gaya. CSE nahi mila toh kuch nahi milega.');
    await c.say('Tara', 'Aur ab?');
    await c.say('Tum', 'Ab lagta hai branch se zyada yeh log yaad rahenge. Aur ek paper, jo maine khud diya.');
    await c.say('Neel', 'Bas bas, senti mat ho. Kal subah ki train hai. Sem 6 mein milte hain.');
    await c.card('SEM 5 CLEARED', 'See you in Sem 6.', 3.6);
  },

  async failScene(c) {
    const d = c.data.marks as MarksData;
    d.maam.face(c.me.x, c.me.z);
    c.cam(frame(c.g, 'nab')(-16.5, 40.7, 5.75), d.maam, { to: frame(c.g, 'nab')(-16.9, 40.4, 5.65), dur: 12 });
    await c.say("Anupama ma'am", 'Bas. Maine jo diya hai soch samajh ke diya hai. Agla student bulao.');
    await c.say('Tum', 'Do number se C minus. Ek baar aur dekhna chahiye tha.');
  },
};

export const ACT3: MissionDef[] = [gpl, compre, marks];
export type { Ctx };
void dist;
