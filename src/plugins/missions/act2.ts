// Missions 4 to 6: the Waves budget, the prom treasure hunt, Tripathi's rounds.
import type { NpcHandle } from '../npc/types';
import { BUDGET } from './budget';
import { KUNAL, NEEL, PARTH, RUDRA, TARA_PROM, TRIPATHI, ZOYA } from './cast';
import type { Ctx, MissionDef, V3 } from './engine';
import { play as ledger } from './games/ledger';
import { dist, entrance, frame, ground, heading, marker, up } from './geo';
import { Watch } from './stealth';

// ------------------------------------------------------------------------------------------------ 4. the budget

interface BudgetData {
  people: NpcHandle[];
  spots: V3[];
  start: V3;
}

const budget: MissionDef = {
  id: 'budget',
  n: 4,
  title: 'Waves ka hisaab',
  date: '12 OCTOBER · THREE WEEKS BEFORE WAVES',
  brief: 'The title sponsor has pulled out. Meet three people and make the numbers work, or the pro-nite is cancelled.',
  where: 'Below the main building, the Waves controls meeting',
  place: 'b_dome',
  hours: 16.6,
  respect: 15,
  passed: 'The numbers work. The pro-nite is on and no department was gutted. The MSc Maths came in handy.',
  marker(g) {
    return ground(g, 262, -196);
  },

  async intro(c) {
    const g = c.g;
    const start = ground(g, 262, -196);
    // three open spots of the same floor, each in plain sight of the start (tmp/missions/floor_probe.mjs maps the floor)
    const spots = [[266.5, -193.5], [272, -201], [268, -188]].map(([x, z]) => ({ x, y: start.y, z }));
    c.tp(start, heading(start, spots[0]));
    const people = [
      c.npc({ ...PARTH, name: 'Parth', ...spots[0], heading: heading(spots[0], start) }),
      c.npc({ name: 'Mitali', sex: 'f', role: 'student', ...spots[1], heading: heading(spots[1], start), look: { shirt: 0x14161c, sleeve: 0x14161c, print: 0xf4b13e, pack: -1 } }),
      c.npc({ name: 'Dev', sex: 'm', role: 'student', ...spots[2], heading: heading(spots[2], start), look: { shirt: 0x14161c, sleeve: 0x14161c, print: 0xf4b13e, pack: -1 } }),
    ];
    c.data.budget = { people, spots, start } satisfies BudgetData;
    c.orbit(start, { yaw: heading(start, spots[0]) + 2.5, dist: 4.6, h: 1.8, turn: 0.5, dur: 18 });
    await c.say('Parth', 'Buri khabar. Title sponsor ne mail kar diya: "budget freeze". Teen hafte pehle.');
    await c.say('Tum', 'Matlab sabse bada cheque gaya. Aur artist ka advance kal dena hai.');
    await c.say('Parth', 'Controls mein maths wala tu hi hai. Hisaab bitha, warna pro-nite cancel aur hum sab campus ke villain.');
    await c.say('Tum', 'Do saal mein pehli baar kisi ko mera maths chahiye. Teeno heads se milta hoon.');
  },

  async play(c) {
    const d = c.data.budget as BudgetData;
    const g = c.g;
    const names = ['Parth (sponsorship)', 'Mitali (pro-nite)', 'Dev (finance)'];
    let wrong = 0;
    for (let i = 0; i < BUDGET.length; i++) {
      const who = d.people[i % d.people.length];
      const at = d.spots[i % d.spots.length];
      c.objective(`Meet ${names[i % names.length]}`, `Sum ${i + 1} of ${BUDGET.length}`);
      await c.use(up(at, 1), `Talk to ${who.name}`, { r: 2.2, goal: who.name, tall: 12 });
      who.face(c.me.x, c.me.z);
      c.line(who.name, BUDGET[i].ask, who);
      await c.delay(1.2);
      const r = await c.minigame((host) =>
        ledger(host, {
          title: `Waves ka hisaab · ${i + 1}/${BUDGET.length}`,
          steps: [BUDGET[i].step],
          tries: 2,
          paused: () => g.paused,
          sfx: (name, volume, pitch) => c.sfx(name, volume ?? 0.5, undefined, pitch ?? 1),
        }),
      );
      wrong += r.wrong;
      if (!r.won) throw c.fail('maths', BUDGET[i].lost);
      c.line(who.name, BUDGET[i].thanks, who);
      await c.delay(1.6);
    }
    c.data.wrong = wrong;
  },

  async outro(c) {
    const d = c.data.budget as BudgetData;
    // back where the meeting began: the open floor, with Parth
    c.tp(d.start, heading(d.start, d.spots[0]));
    d.people[0].teleport(d.spots[0].x, d.spots[0].z, d.spots[0].y);
    d.people[0].face(d.start.x, d.start.z);
    c.orbit(d.start, { yaw: heading(d.start, d.spots[0]) + 2.5, dist: 4.6, h: 1.8, turn: 0.4, dur: 16 });
    await c.say('Parth', 'Ruk. Matlab advance bhi chala jayega, aur kisi ka budget zero nahi hua?');
    await c.say('Tum', 'Sabka thoda kata, barabar ke hisaab se. Contingency bhi bachi hai.');
    await c.say('Parth', 'Bhai tu CSE mein hota toh yeh sab kaun karta.');
    await c.say('Tum', 'Pehli baar kisi ne EEE hone pe thanks bola hai.');
  },

  async failScene(c) {
    const d = c.data.budget as BudgetData;
    c.orbit(c.me, { yaw: heading(c.me, d.start) + 0.8, dist: 4.4, h: 1.8, turn: -0.4, dur: 12 });
    await c.say('Parth', 'Yeh number lekar main treasurer ke paas nahi jaa sakta. Cheque bounce hoga.');
    await c.say('Tum', 'Ek baar aur ginne de.');
  },
};

// ------------------------------------------------------------------------------------------------ 5. prom: the treasure hunt

const HUNT_LIMIT = 215;

interface Stop {
  riddle: string;
  hint: string;
  at: (c: Ctx) => V3;
  who: string;
  sex: 'm' | 'f';
  proof: string;
  says: string;
}

const STOPS: Stop[] = [
  {
    riddle: '"Where everyone goes to study, and falls asleep in the AC."',
    hint: 'Library',
    at: (c) => entrance(c.g, 'library', { x: 262.5, y: 71.0, z: -45.5 }),
    who: 'Ira',
    sex: 'f',
    proof: 'Proof 1: a message from Rudra to someone else. "Come to prom with me? Only you."',
    says: 'Rudra ne meri roommate ko bhi yahi message bheja tha. Screenshot le lo.',
  },
  {
    riddle: '"Every batch has had its photo taken under this round roof."',
    hint: 'B-Dome',
    at: (c) => ground(c.g, 244.9, -168.5),
    who: 'Dev',
    sex: 'm',
    proof: 'Proof 2: two prom passes on one ID, under two different names.',
    says: 'DoCW ki desk pe main baitha tha. Isne do pass liye, do alag naam likhwaye.',
  },
  {
    riddle: '"The tricolour flies here. Birthday GPLs happen here too."',
    hint: 'Flag Lawns',
    at: (c) => ground(c.g, 176.9, -113.6),
    who: 'Sneha',
    sex: 'f',
    proof: 'Proof 3: "Meet me behind the stage at 9", sent today, to a third girl.',
    says: 'Mujhe bhi bulaya tha. Nau baje, stage ke peeche. Main nahi jaa rahi, tum yeh le jao.',
  },
];

interface PromData {
  zoya: NpcHandle;
  gate: V3;
  tara?: NpcHandle;
  rudra?: NpcHandle;
}

const prom: MissionDef = {
  id: 'prom',
  n: 5,
  title: 'Prom ka saboot',
  date: '1 NOVEMBER · WAVES, PROM NIGHT',
  brief: 'Solve the riddles, collect proof from three places and hand it to Zoya at NAB before Tara gets there.',
  where: 'In front of Food King',
  place: 'food_king',
  hours: 19.6,
  respect: 20,
  passed: 'The proof is with Zoya and Rudra is outside the gate. And Tara asked you: can you dance?',
  marker(g) {
    return g.heroes.get('food_fk') ? entrance(g, 'food_king', { x: 259.7, y: 71.0, z: -20.4 }) : null;
  },

  async intro(c) {
    const g = c.g;
    await c.need('food_fk', 'nab');
    const N = frame(g, 'nab');
    const start = entrance(g, 'food_king', { x: 259.7, y: 71.0, z: -20.4 });
    const gate = N(-9.5, 6.5, -0.9);
    c.tp(start, 2.2);
    const zoya = c.npc({ ...ZOYA, ...gate, heading: heading(gate, N(-20, 6, -0.9)) });
    c.data.prom = { zoya, gate } satisfies PromData;
    c.orbit(start, { yaw: 0.6, dist: 3.8, h: 1.65, turn: -0.3, dur: 22 });
    await c.say('Tum', 'Aaj prom hai. Do mahine se poochhne ki himmat juta raha tha.');
    c.sfx('phone_ring', 0.6);
    await c.wait(1.4);
    c.sfx('phone_pickup', 0.6);
    await c.say('Zoya', 'Sun, DoCW se Zoya. Bura mat maan-na: Tara aaj Rudra ke saath prom aa rahi hai. CSE wala Rudra.');
    await c.say('Tum', 'Rudra. Jisne first year mein sabse zyada "jugaad" kiya tha.');
    await c.say('Zoya', 'Wahi. Aur suna hai usne teen logon ko prom pe bulaya hai. Saboot la de, main gate pe hi rok dungi. Bina saboot ke kuch nahi kar sakti.');
    await c.say('Zoya', 'Teen log jaante hain. Pehli wali ka pata paheli mein bhej rahi hoon, baaki aage milega. Jaldi, woh log nikal chuke hain.');
    c.sfx('phone_pickup', 0.5);
  },

  async play(c) {
    const g = c.g;
    const d = c.data.prom as PromData;
    c.timer(HUNT_LIMIT, 'late', 'Tara and Rudra have gone into the prom. The proof is no use now.');
    c.every(() => c.meter('How far Tara and Rudra are from NAB', Math.max(0, c.timeLeft) / HUNT_LIMIT));
    for (let i = 0; i < STOPS.length; i++) {
      const s = STOPS[i];
      const at = s.at(c);
      const who = c.npc({ name: s.who, sex: s.sex, role: 'student', x: at.x, z: at.z, y: at.y, heading: heading(at, c.me) });
      c.objective(`Riddle ${i + 1}/3: ${s.riddle}`, 'Get to the right place. Someone is waiting there.');
      let t = 0;
      let unmark: (() => void) | null = null;
      const off = c.every((dt) => {
        t += dt;
        if (!unmark && t > 38) {
          unmark = c.mark(at, s.hint, { tall: 40 });
          c.goalHidden = false;
          c.objective(`Riddle ${i + 1}/3: ${s.riddle}`, `Hint: ${s.hint}. It is marked on the map.`);
        }
      });
      c.goal = { ...at, label: s.hint };
      c.goalHidden = true;
      c.hud.setDistance(-1);
      // any floor of the place counts (the B-Dome has galleries above the plaza): whoever waits comes over to you
      await c.until(() => dist(c.me, at) < 5.5);
      if (Math.abs(c.me.y - at.y) > 1.2 || dist(c.me, at) > 3) {
        const h = c.g.player.heading;
        who.teleport(c.me.x + Math.sin(h) * 1.7, c.me.z + Math.cos(h) * 1.7, c.me.y);
      }
      off();
      (unmark as (() => void) | null)?.();
      c.goal = null;
      c.goalHidden = false;
      who.face(c.me.x, c.me.z);
      c.sfx('coin', 0.5);
      c.line(s.who, s.says, who, 4200);
      c.note(`Proof ${i + 1}/3`, s.hint, s.proof);
      await c.delay(2.4);
    }
    c.objective('Give the proof to Zoya: NAB, the prom gate', 'In the courtyard, near the stage. Run!');
    await c.use(up(d.gate, 1), 'Give the proof to Zoya', { r: 2.6, goal: 'Zoya', tall: 40 });
    c.stopTimer();
  },

  async outro(c) {
    const g = c.g;
    const d = c.data.prom as PromData;
    const N = frame(g, 'nab');
    const from = N(-22, 4, -0.9);
    const tara = c.npc({ ...TARA_PROM, ...from, heading: heading(from, d.gate) });
    const rudra = c.npc({ ...RUDRA, ...N(-22.8, 5.2, -0.9), heading: heading(from, d.gate) });
    d.zoya.face(from.x, from.z);
    c.cam(N(-6.4, 9.0, 0.95), d.zoya, { to: N(-7.2, 9.5, 0.85), dur: 10 });
    void c.walk(rudra, N(-11.8, 7.2, -0.9), 1.5);
    await c.walk(tara, N(-11.6, 5.6, -0.9), 1.5);
    await c.say('Zoya', 'Ruko. Rudra, tumhare naam pe do pass nikle hain. Do alag naam. Aur yeh teen message.');
    await c.say('Rudra', 'Yeh... yeh toh kisi ne edit kiya hai.');
    c.cam(N(-8, 3, 0.9), tara, { dur: 0 });
    await c.say('Tara', '"Sirf tum"? Teen logon ko? Rudra, main do ghante se taiyaar ho rahi thi.');
    await c.say('Zoya', 'Slot full hai, Rudra. Tumhare liye toh pakka.');
    void c.walk(rudra, N(-24, 3, -0.9), 2.2);
    await c.wait(1.2);
    tara.face(c.me.x, c.me.z);
    c.orbit(c.me, { yaw: heading(c.me, tara.position) + 1.3, dist: 3.8, h: 1.6, turn: 0.5, dur: 20 });
    await c.say('Tara', 'Tum? Yeh saboot tum laaye?');
    await c.say('Tum', 'Teen paheliyan, poora campus. Tumhe sach pata hona chahiye tha.');
    await c.say('Tara', 'Dress pehen li hai, ghar toh nahi jaungi. Dance aata hai?');
    await c.say('Tum', 'Nahi. Par do foot ki doori rakhna aata hai.');
  },

  async failScene(c) {
    const g = c.g;
    const d = c.data.prom as PromData;
    const N = frame(g, 'nab');
    const tara = c.npc({ ...TARA_PROM, ...N(-10, 5, -0.9) });
    const rudra = c.npc({ ...RUDRA, ...N(-10.8, 6, -0.9) });
    c.cam(N(-3, 13, 1.6), tara, { to: N(-4, 12, 1.4), dur: 9 });
    void c.walk(rudra, N(2.5, 9, -0.54), 1.4);
    void c.walk(tara, N(3.5, 8, -0.54), 1.4);
    await c.say('Zoya', 'Pass dikhao... theek hai. Enjoy.');
    await c.say('Rudra', 'Chalo Tara. Aaj ki raat yaad rahegi.');
    void d;
  },
};

// ------------------------------------------------------------------------------------------------ 6. Tripathi's rounds

const HIDE_LIMIT = 55;
const BAG_LIMIT = 80;
const WHERE = ['Send him to his own room', 'Put him in bed under the blanket', 'Send him to the washroom for a bath'];

interface Friend {
  npc: NpcHandle;
  name: string;
  hint: string;
  /** index into WHERE */
  right: number;
  sent: number;
  /** what Tripathi finds when he was sent to place k */
  found: string[];
}

interface RoundsData {
  friends: Friend[];
  room: { setFan(n: number): void; setLaptop(on: boolean): void; setLight(on: boolean): void; state: { fan: number; laptop: boolean; light: boolean } } | null;
  did: { window: boolean; fan: boolean; music: boolean; bag: boolean; dumped: boolean };
  tri?: NpcHandle;
  found?: string;
}

const rounds: MissionDef = {
  id: 'rounds',
  n: 6,
  title: 'Tripathi rounds pe hai',
  date: '2 NOVEMBER · WAVES NIGHT, 1 AM',
  brief: 'Clean up room 217: window, fan, music, and each of the three friends in the right place. Then hide the bag in the washroom and be at your desk before Tripathi knocks.',
  where: 'Outside room 217, AH-2',
  place: 'ah2',
  hours: 1,
  respect: 20,
  passed: '"Studying this late?" Tripathi found nothing. The wing still talks about you.',
  marker(g) {
    return g.heroes.get('ah_hostel') ? frame(g, 'ah_hostel')(-0.75, 11.9, 3.62) : null;
  },

  async intro(c) {
    const g = c.g;
    await c.need('ah_hostel');
    const H = frame(g, 'ah_hostel');
    const Z = 3.62;
    c.tp(H(0.1, 14.5, Z), 0);
    const room = g.service<{ room?: RoundsData['room'] }>('hostel')?.room ?? null;
    if (room) {
      const was = { ...room.state };
      room.setLaptop(true);
      room.setFan(1);
      room.setLight(true);
      c.onEnd(() => {
        room.setFan(was.fan);
        room.setLaptop(was.laptop);
        room.setLight(was.light);
      });
    }
    const mk = (part: typeof KUNAL, p: V3, h: number): NpcHandle => c.npc({ ...part, ...p, heading: h });
    const kunal = mk(KUNAL, H(0.1, 13.9, Z), 0.3);
    const neel = mk(NEEL, H(-0.8, 15.4, Z), 1.6);
    const parth = mk(PARTH, H(0.15, 16.0, Z), 3.1);
    const friends: Friend[] = [
      { npc: kunal, name: 'Kunal', hint: 'Main theek hoon bhai! Bas hansi nahi ruk rahi. Mera room bagal mein hi hai.', right: 0, sent: -1, found: ['', 'Someone was giggling under the blanket.', 'Someone was laughing alone in the washroom. At one in the night.'] },
      { npc: neel, name: 'Neel', hint: 'Zzz... main... yahin... theek...', right: 1, sent: -1, found: ['A boy was asleep in the corridor, holding on to the wall.', '', 'A boy was asleep on the washroom floor.'] },
      { npc: parth, name: 'Parth', hint: 'Yaar meri shirt se smell aa rahi hai na? Sach bata.', right: 2, sent: -1, found: ['The next room smelled of smoke.', 'The blanket smelled of smoke.', ''] },
    ];
    c.data.rounds = { friends, room, did: { window: false, fan: false, music: false, bag: false, dumped: false } } satisfies RoundsData;
    c.cam(H(0.95, 13.7, 5.3), H(-0.3, 15.6, 4.4), { to: H(0.6, 13.9, 5.1), dur: 12 });
    await c.say('Kunal', 'Waves ki raat hai bhai! Aaj toh banta tha. Budget wale hero ke naam!');
    await c.say('Parth', 'Khidki band rakh, dhuan bahar gaya toh neeche tak dikhega.');
    await c.say('Tum', 'Awaaz kam karo. Ek baj gaya hai.');
    c.sfx('chain', 0.8, H(-20, 11.9, Z), 0.9);
    await c.wait(0.8);
    c.cam(H(-0.3, 16.2, 5.2), H(-0.75, 13.27, 4.7), { dur: 0 });
    c.sfx('thud', 0.8, H(-0.75, 13.27, 4.6));
    await c.say('Wingie', 'Rounds pe hai! Tripathi neeche wale floor pe hai! Chaabiyon ki awaaz aa rahi hai!');
    await c.say('Kunal', 'Ho gaya. Sab khatam. Disco pakka.');
    await c.say('Tum', 'Chup. Ek minute hai. Khidki, fan, gaana. Tum teeno ko alag alag thikane lagana hai. Aur yeh bag yahan nahi reh sakta.');
  },

  async play(c) {
    const g = c.g;
    const H = frame(g, 'ah_hostel');
    const Z = 3.62;
    const d = c.data.rounds as RoundsData;
    const mk = (name: string, fb: V3): V3 => marker(g, 'ah_hostel', 'hostel', name, fb);
    const done = (): number => Number(d.did.window) + Number(d.did.fan) + Number(d.did.music) + Number(d.did.bag) + d.friends.filter((f) => f.sent >= 0).length;
    const show = (): void => c.objective('Clean up the room, Tripathi is coming upstairs', `${done()}/7: window, fan, music, bag, three friends`);
    let open = true;
    // for the bot that plays this in tests
    c.data.spots = { window: mk('window', H(0, 16.67, 5.1)), fan: mk('regulator', H(-1.37, 14.45, 4.91)), music: mk('laptop', H(1.14, 15.65, 4.45)), bag: mk('almirah', H(0.54, 13.89, 4.7)), friends: d.friends.map((f) => f.npc.position) };
    show();
    c.timer(HIDE_LIMIT, 'phase', '');
    // the room's own things, with the mission's own labels
    c.point(mk('window', H(0, 16.67, 5.1)), () => (d.did.window || !open ? null : 'Open the window'), () => {
      d.did.window = true;
      c.sfx('door_open', 0.5);
      c.toast('Window open. The smoke is going out.', 1600);
      show();
    }, { r: 0.95, priority: 5 });
    c.point(mk('regulator', H(-1.37, 14.45, 4.91)), () => (d.did.fan || !open ? null : 'Fan to full'), () => {
      d.did.fan = true;
      d.room?.setFan(3);
      c.sfx('switch', 0.7, undefined, 1.35);
      c.toast('Fan on full. The smell will clear.', 1600);
      show();
    }, { r: 0.95, priority: 5 });
    c.point(mk('laptop', H(1.14, 15.65, 4.45)), () => (d.did.music || !open ? null : 'Stop the music'), () => {
      d.did.music = true;
      d.room?.setLaptop(false);
      c.sfx('switch', 0.6);
      c.toast('Music off.', 1400);
      show();
    }, { r: 0.95, priority: 5 });
    c.point(mk('almirah', H(0.54, 13.89, 4.7)), () => (d.did.bag || !open ? null : 'Pack the bottles into the bag'), () => {
      d.did.bag = true;
      c.sfx('clang', 0.5);
      c.toast('Bottles and ashtray are in the bag. This bag cannot stay in the room.', 2400);
      show();
    }, { r: 0.95, priority: 5 });
    let asking = false;
    for (const f of d.friends) {
      c.point(up(f.npc.position, 1), () => (f.sent >= 0 || asking || !open ? null : `Talk to ${f.name}`), () => {
        asking = true;
        c.data.who = d.friends.indexOf(f);
        c.line(f.name, f.hint, f.npc, 3000);
        void c.choice({ who: f.name, title: `Where do you send ${f.name}?`, text: `"${f.hint}"`, options: WHERE }).then((k) => {
          asking = false;
          f.sent = k;
          show();
          if (k === 1) {
            const bed = H(-0.9, 15.7, Z);
            f.npc.teleport(bed.x, bed.z, bed.y);
            f.npc.sit(true, 'bench', marker(g, 'ah_hostel', 'hostel', 'bed', H(-0.91, 15.68, 4.2)).y);
          } else {
            const out = k === 0 ? H(3.2, 11.9, Z) : H(-6, 11.9, Z);
            void c.walk(f.npc, H(-0.75, 12.6, Z), 2.4).then(() => c.walk(f.npc, out, 2.6)).then(() => c.remove(f.npc), () => undefined);
          }
        }, () => undefined);
      }, { r: 1.3, priority: 4 });
    }
    // phase A ends when everything is done or the minute is over
    const left = (): number => c.timeLeft;
    await c.until(() => done() === 7 || left() <= 0.3).catch((e) => {
      if ((e as { reason?: string }).reason !== 'phase') throw e;
    });
    c.stopTimer();
    await c.until(() => !asking);
    open = false;

    // ---- phase B: he is on this floor
    c.sfx('chain', 0.9, H(24, 11.9, Z), 0.9);
    c.line('Wingie', 'Upar aa gaya! East wali seedhi se!', undefined, 2600);
    const tri = c.npc({ ...TRIPATHI, ...H(25, 11.9, Z), heading: -Math.PI / 2 });
    d.tri = tri;
    const watch = new Watch(c, { label: undefined });
    watch.add({ npc: tri, name: 'Tripathi', speed: 1.15, range: 11, fov: 0.6, route: [{ ...H(24, 11.9, Z), wait: 2.5, look: H(24, 14, Z) }, { ...H(16, 11.9, Z), wait: 2.2, look: H(16, 14, Z) }, { ...H(8.5, 11.9, Z), wait: 3, look: H(8.5, 14, Z) }] });
    c.data.watch = watch;
    // keys and chappals: louder as he comes closer
    let jingle = 0;
    c.every((dt) => {
      if ((jingle -= dt) <= 0) {
        jingle = 1.1;
        const near = dist(c.me, tri.position);
        c.sfx('chain', Math.max(0.12, 0.9 - near / 40), tri.position, 1.25);
      }
      if (watch.alert >= 1) c.lose('seen', d.did.dumped || !d.did.bag ? 'In the corridor at one in the night? Tripathi had the room opened.' : 'Tripathi caught you in the corridor with the bag in your hand.');
    });
    const bucket = marker(g, 'ah_hostel', 'hostel', 'washbucket1nw', H(-28.62, 18.07, 3.9));
    c.timer(BAG_LIMIT, 'knock', 'Tripathi reached 217 and you were not in the room.');
    if (d.did.bag) {
      c.objective('Hide the bag in the washroom', 'At the west corner of the corridor. Keep out of the yellow light and do not run near him.');
      await c.use(bucket, 'Hide the bag behind the buckets', { r: 1.6, goal: 'Washroom', tall: 3 });
      d.did.dumped = true;
      c.sfx('splash', 0.5, bucket);
    }
    c.objective('Get back to room 217 and sit at the desk', 'Open a book. Quickly.');
    await c.use(mk('desk', H(1.11, 16.22, 4.4)), 'Sit down and study', { r: 1.3, goal: 'Desk', tall: 2.2 });
    c.stopTimer();
    watch.on = false;

    // ---- the knock: what does he find?
    const wrongFriend = d.friends.find((f) => f.sent !== f.right);
    d.found = !d.did.bag
      ? 'He opened the cupboard. The bottles and the ashtray were right there.'
      : !d.did.window
        ? 'The window was shut. The room was full of smoke.'
        : !d.did.fan
          ? 'The fan was running slow. The smell was still in the room.'
          : !d.did.music
            ? 'Music was playing on the laptop. The "studying" act did not work.'
            : wrongFriend
              ? wrongFriend.sent < 0
                ? `${wrongFriend.name} was still in the room. He could not even stand straight.`
                : wrongFriend.found[wrongFriend.sent]
              : '';
    if (d.found) throw c.fail('found', d.found);
  },

  async outro(c) {
    const g = c.g;
    const H = frame(g, 'ah_hostel');
    const Z = 3.62;
    const d = c.data.rounds as RoundsData;
    const tri = d.tri!;
    c.tp(H(0.75, 15.9, Z), Math.PI / 2);
    tri.teleport(H(-0.75, 12.4, Z).x, H(-0.75, 12.4, Z).z, H(0, 0, Z).y);
    c.cam(H(0.2, 16.4, 5.2), H(-0.75, 13.3, 5), { dur: 0 });
    c.sfx('thud', 1, H(-0.75, 13.27, 4.6));
    await c.wait(0.3);
    c.sfx('thud', 1, H(-0.75, 13.27, 4.6));
    await c.wait(0.9);
    g.heroes.door('ah_hostel', 'DOOR_room217', true);
    await c.walk(tri, H(-0.55, 13.9, Z), 1.0);
    await c.say('Tripathi sir', 'Darwaza kholne mein itni der? ... Itni raat ko padhai?');
    await c.say('Tum', 'Sir, Digital Design. Compre aa raha hai.');
    await c.say('Tripathi sir', 'Compre toh agle mahine hai. Aur fest ki raat koi nahi padhta.');
    c.cam(H(0.75, 15.2, 5.2), tri, { to: H(0.6, 15.5, 5.15), dur: 8 });
    await c.say('Tripathi sir', 'Khidki khuli, fan full... thand nahi lag rahi?');
    await c.say('Tum', 'Sir, garmi mein dimaag nahi chalta.');
    await c.say('Tripathi sir', 'Hmm. Chadar ke neeche kaun hai?');
    await c.say('Tum', 'Roommate, sir. Dus baje so gaya tha.');
    await c.say('Tripathi sir', 'Theek hai. Padho. Par yaad rakhna, main har floor pe aata hoon.');
    void c.walk(tri, H(-0.75, 11.9, Z), 1.1);
    await c.wait(2.2);
    c.cam(H(0.95, 14.1, 5.3), H(-0.8, 15.6, 4.3), { to: H(0.8, 14.4, 5.2), dur: 8 });
    await c.say('Neel', 'Zzz... chala gaya kya...');
    await c.say('Tum', 'Chala gaya. So ja. Happy Waves.');
  },

  async failScene(c, reason) {
    const g = c.g;
    const H = frame(g, 'ah_hostel');
    const Z = 3.62;
    const d = c.data.rounds as RoundsData;
    const tri = d.tri ?? c.npc({ ...TRIPATHI, ...H(-0.75, 12.4, Z) });
    if (reason === 'seen') {
      tri.face(c.me.x, c.me.z);
      c.orbit(c.me, { yaw: heading(c.me, tri.position) + 0.9, dist: 3.6, h: 1.7, turn: -0.3, dur: 12 });
      c.sfx('whistle', 0.5);
      await c.say('Tripathi sir', 'Ruko! Raat ke ek baje kahan ja rahe ho?');
      if (!d.did.dumped && d.did.bag) {
        await c.say('Tripathi sir', 'Bag mein kya hai? Kholo.');
        await c.say('Tum', 'Sir... laundry.');
        await c.say('Tripathi sir', 'Laundry khanakti nahi hai. Kal subah office mein milo.');
      } else {
        await c.say('Tum', 'Sir, paani peene...');
        await c.say('Tripathi sir', 'Chalo, tumhara room dikhao. Kal subah office mein milo.');
      }
      return;
    }
    if (reason === 'knock') {
      const p = H(-0.75, 12.4, Z);
      tri.teleport(p.x, p.z, p.y);
      c.cam(H(3.5, 11.6, 5.1), tri, { to: H(2.8, 11.7, 5), dur: 8 });
      c.sfx('thud', 1, H(-0.75, 13.27, 4.6));
      await c.say('Tripathi sir', 'Do sau satrah. Kholo! ... Koi nahi hai? Light jal rahi hai aur room khaali?');
      await c.say('Tripathi sir', 'Master key lao. Aur is room wale ko kal subah office mein bhejo.');
      return;
    }
    // he is in the room and finds it
    c.tp(H(0.75, 15.9, Z), Math.PI / 2);
    const p = H(-0.55, 13.9, Z);
    tri.teleport(p.x, p.z, p.y);
    g.heroes.door('ah_hostel', 'DOOR_room217', true);
    c.cam(H(1.0, 13.8, 5.2), tri, { to: H(0.8, 14.0, 5.1), dur: 10 });
    c.sfx('thud', 1, H(-0.75, 13.27, 4.6));
    await c.say('Tripathi sir', 'Itni raat ko padhai? Ek minute... yeh kya hai?');
    if (d.found) await c.card('WHAT TRIPATHI FOUND', d.found, 3.4);
    await c.say('Tum', 'Sir, yeh... mera nahi hai.');
    await c.say('Tripathi sir', 'Sabka yahi jawab hota hai. ID card do. Kal subah office mein milo.');
  },
};

export const ACT2: MissionDef[] = [budget, prom, rounds];
