// The New Academic Block (blender/nab.py): doors and boards, labs that can be used, teachers who answer doubts in
// their chambers, people in the courtyard, and prom night on the centre stage from seven till midnight.
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Hero, Marker } from '../world/hero';
import { buildBoards } from './mab/boards';
import type { NpcHandle, NpcService } from './npc/types';
import * as T from './nab/talk';

export const order = 126;

const PROM_FROM = 19;
const CASTS = /brick_nab|rooftile|plaster_white|stone_stage|grass_leaf/;
/** local routes of blender/nab.py: x, y, z (floor) */
const ROUTES: [number, number, number][][] = [
  [[1, 54, -3.3], [1, 30, -3.3], [1, 24.2, -3.3], [1, 18.6, -0.9], [-4.6, 15, -0.9], [-4.8, 1, -0.9]],
  [[-39.5, -12, 0.45], [-39.5, 14, 0.45], [-39.5, 18.4, 0.45], [-24, 18.4, 0.45], [-7, 18.4, 0.45]],
  [[47.5, -12, 0.45], [47.5, 14, 0.45], [47.5, 18.4, 0.45], [28, 18.4, 0.45], [9.5, 18.4, 0.45]],
  [[4, -30, 0], [4, -3, 0], [4, 0.2, -0.9], [12.6, 1.6, -0.9], [20, 6, -0.9], [14, 15, -0.9]],
];

interface Post { m: Marker; npc: NpcHandle | null; make: (n: NpcService, m: Marker) => NpcHandle; want: () => boolean; far: number }
interface Walker { npc: NpcHandle; route: [number, number, number][]; k: number; dir: 1 | -1; side: number }
interface Couple { a: NpcHandle; b: NpcHandle; at: THREE.Vector3; t: number; spin: number }

export default async function install(game: Game): Promise<void> {
  if (!game.heroes.available.has('nab')) return;
  void game.heroes.whenLoaded('nab').then((hero) => hero && open(game, hero));
}

function open(game: Game, hero: Hero): void {
  const ev = game.events;
  const toast = (text: string, ms = 4600) => ev.emit('toast', { text, kind: 'info', ms });
  const sfx = (name: string, p: { x: number; y: number; z: number }, volume = 0.5) => ev.emitAny('sfx', { name, x: p.x, y: p.y, z: p.z, volume });
  const did = (id: string) => ev.emitAny('nabDid', { id });
  const hour = () => game.env.hours;
  const office = () => hour() >= 9 && hour() < 18;
  const prom = () => hour() >= PROM_FROM;
  const busy = () => { const h = hour(); return h >= 8 && h < 18 ? 1 : (h >= 7 && h < 8) || h >= 18 ? 0.6 : 0.15; };
  const next = (() => { const n = new Map<string, number>(); return <V,>(key: string, list: V[]): V => { const k = n.get(key) ?? 0; n.set(key, k + 1); return list[k % list.length]; }; })();

  hero.root.updateMatrixWorld(true);
  const toWorld = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y).applyMatrix4(hero.root.matrixWorld);
  const boards = buildBoards(hero);
  if (boards) game.scene.add(boards);
  hero.root.traverse((o) => { if (o.castShadow && !CASTS.test(o.name)) o.castShadow = false; });

  const led = hero.node('LED_xor');
  const rotor = hero.node('ROTOR_em');
  const party = hero.node('PROM');
  if (led) led.visible = false;
  if (party) party.visible = prom();

  // Eight furnished rooms in one model, seen only through their own door: each is drawn only from close by.
  const rooms = hero.interiors.map((node) => ({ node, box: new THREE.Box3().setFromObject(node) }));
  function trimRooms(): void {
    const eye = game.camera.position;
    const p = game.player.body.position;
    const any = hero.interiorVisible !== false;
    for (const r of rooms) r.node.visible = any && Math.min(r.box.distanceToPoint(eye), r.box.distanceToPoint(p as unknown as THREE.Vector3)) < 12;
  }

  // ------------------------------------------------------------------ doors that stay shut
  for (const m of hero.markersOf('cdoor')) game.interact.add({
    id: `nab:${m.name}`, position: m.position, radius: 1.0, label: 'Open the door',
    onUse: () => { sfx('clang', m.position, 0.3); toast(`${String(m.extras.room ?? '')}: ${hour() < 7 || hour() >= 21 ? T.NIGHT : next('shut', T.SHUT)}`, 4000); },
  });

  // ------------------------------------------------------------------ things to use
  let bits = -1;
  let motor = false;
  let speed = 0;
  let job = 0;
  const profs = new Map<string, Post>();
  let answer: { t: number; dept: string; text: string } | null = null;

  const uses: Record<string, { label: () => string | null; use: (m: Marker) => void; r?: number }> = {
    xor: { label: () => (bits < 0 ? 'Test the XOR gate' : 'Change the inputs'), use: (m) => {
      bits = (bits + 1) % 4;
      if (led) led.visible = bits === 1 || bits === 2;
      sfx('ui_click', m.position, 0.6);
      toast(T.XOR[bits]);
      did('digital_lab');
    } },
    motor: { label: () => (motor ? 'Stop the motor' : 'Start the motor'), use: (m) => {
      motor = !motor;
      sfx('clang', m.position, 0.5);
      toast(motor ? next('motor', T.MOTOR_ON) : T.MOTOR_OFF);
      if (motor) did('em_lab');
    } },
    ping: { label: () => 'Ping the hostel', use: (m) => { sfx('ui_click', m.position, 0.6); toast(next('ping', T.PING)); did('networking_lab'); } },
    server: { label: () => 'Look at the servers', use: () => { toast(next('racks', T.RACKS)); did('server_room'); } },
    job: { label: () => (job > 0 ? null : 'Submit a job'), use: (m) => { sfx('ui_click', m.position, 0.6); toast(next('job', T.JOB)); job = 7; did('dash_lab'); } },
    prom: { label: () => (prom() ? 'Read the poster' : 'Start prom night (8 PM)'), use: () => {
      if (prom()) { toast('Prom Night. Entry free, partner khud laana. Milna mushkil hai, isliye akele bhi chalega.'); return; }
      game.env.setTime(20);
      if (party) party.visible = true;
      toast('Raat ke aath baje. Lights on, gaana on. Stage pe jao!', 5200);
      did('prom');
    } },
  };
  for (const m of hero.markersOf('use')) {
    const dept = m.extras.dept ? String(m.extras.dept).toLowerCase() : '';
    if (dept) {
      game.interact.add({ id: `nab:${m.name}`, position: m.position, radius: 1.7, label: () => (answer ? null : office() ? 'Ask a doubt' : 'Look around'), onUse: () => {
        const p = profs.get(dept)?.npc;
        if (!office() || !p?.alive) { toast(T.EMPTY); return; }
        const [q, a] = next(dept, T.DOUBTS[dept as T.Dept]);
        const me = game.player.body.position;
        ev.emit('say', { who: 'Tum', text: q, x: me.x, y: me.y + 1.75, z: me.z, ms: 3200 });
        answer = { t: 2.6, dept, text: a };
        did(`doubt_${dept}`);
      } });
      continue;
    }
    const u = uses[m.name.replace(/^MK_use_/, '')];
    if (u) game.interact.add({ id: `nab:${m.name}`, position: m.position, radius: u.r ?? 1.3, label: u.label, onUse: () => u.use(m) });
  }

  // ------------------------------------------------------------------ people
  const posts: Post[] = [];
  const base = (m: Marker) => ({ x: m.position.x, y: m.position.y, z: m.position.z, heading: m.heading, range: 70, free: true });
  hero.markersOf('person').forEach((m, i) => posts.push({
    m, npc: null, far: 60, want: () => ((i * 3) % 10) / 10 < busy(),
    make: (n) => n.spawn({ ...base(m), role: String(m.extras.role ?? 'student'), lines: [String(m.extras.line)] }),
  }));
  for (const m of hero.markersOf('prof')) {
    const dept = String(m.extras.dept).toLowerCase();
    const post: Post = { m, npc: null, far: 26, want: office, make: (n) => {
      const a = n.spawn({ ...base(m), role: 'prof', name: 'Professor', pose: 'sit', label: null });
      a.sit(true, 'bench', m.position.y + 0.46);
      return a;
    } };
    profs.set(dept, post);
    posts.push(post);
  }
  const uncles: Post[] = hero.markersOf('uncle').map((m) => ({
    m, npc: null, far: 60, want: prom,
    make: (n) => n.spawn({ ...base(m), role: 'staff', name: 'Sanskriti Uncle', sex: 'm', lines: T.UNCLE }),
  }));
  posts.push(...uncles);
  for (const m of hero.markersOf('dj')) posts.push({ m, npc: null, far: 60, want: prom, make: (n) => n.spawn({ ...base(m), role: 'student', name: 'DJ', lines: T.DJ }) });

  const walkers: Walker[] = [];
  const couples: Couple[] = [];
  const spots = hero.markersOf('dance');
  const centre = toWorld(4, 8, -0.54);
  const floorOf = (r: [number, number, number][], k: number) => r[Math.max(0, Math.min(r.length - 1, k))];

  function clear(n: NpcService, h: NpcHandle): void { if (h.alive) n.remove(h); }

  /** where a dancer is on the pair's little circle; `lead` = how far ahead to aim */
  const onRing = (c: { at: THREE.Vector3; t: number; spin: number }, side: number, lead = 0) => {
    const a = c.spin * c.t * 1.15 + side + lead * c.spin;
    return { x: c.at.x + Math.cos(a) * 0.55, z: c.at.z + Math.sin(a) * 0.55 };
  };

  function refresh(n: NpcService): void {
    const p = game.player.body.position;
    for (const s of posts) {
      const d = Math.hypot(p.x - s.m.position.x, p.z - s.m.position.z);
      if (s.npc && (!s.npc.alive || d > s.far + 12 || !s.want())) { clear(n, s.npc); s.npc = null; }
      else if (!s.npc && d < s.far && s.want()) s.npc = s.make(n, s.m);
    }
    const d = Math.hypot(p.x - centre.x, p.z - centre.z);
    const want = d < 80 ? Math.round(ROUTES.length * busy()) : 0;
    for (let i = walkers.length - 1; i >= 0; i--) if (!walkers[i].npc.alive || i >= want) { clear(n, walkers[i].npc); walkers.splice(i, 1); }
    while (walkers.length < want) {
      const taken = new Set(walkers.map((w) => w.route));
      const route = ROUTES.find((r) => !taken.has(r))!;
      const k = 1 + (walkers.length % 2);
      const q = toWorld(...route[k]);
      if (Math.hypot(q.x - p.x, q.z - p.z) < 5) break;
      walkers.push({ npc: n.spawn({ x: q.x, y: q.y, z: q.z, role: 'student', lines: next('walk', T.WALK), range: 75, free: true }), route, k: k + 1, dir: 1, side: 0.4 * (walkers.length % 2 ? 1 : -1) });
    }
    const dance = prom() && d < 60;
    if (!dance && couples.length) { for (const c of couples) { clear(n, c.a); clear(n, c.b); } couples.length = 0; }
    if (dance) for (let i = couples.length; i < spots.length; i++) {
      const q = spots[i].position;
      const c = { at: q.clone(), t: i * 1.3, spin: i % 2 ? 1 : -1 };
      const mk = (sex: 'm' | 'f', side: number) => { const o = onRing(c, side); return n.spawn({ x: o.x, y: q.y, z: o.z, role: 'student', sex, lines: [next('couple', T.COUPLE), next('couple', T.COUPLE)], range: 60, free: true }); };
      couples.push({ ...c, a: mk('m', 0), b: mk('f', Math.PI) });
    }
  }

  // ------------------------------------------------------------------ the player asks for a dance
  let mate: { npc: NpcHandle; t: number; yes: boolean; said: boolean } | null = null;
  let asked = 0;
  game.interact.add({
    id: 'nab:dance', position: centre, radius: 4.2, maxDy: 2.4, priority: -0.2,
    label: () => (prom() && !mate ? 'Ask someone to dance' : null),
    onUse: () => {
      const n = game.service<NpcService>('npc');
      if (!n) return;
      const me = game.player.body.position;
      const from = toWorld(4, 11.6, -0.54);
      const yes = ++asked % 3 === 0;                 // not many get a yes on this campus
      mate = { npc: n.spawn({ x: from.x, y: from.y, z: from.z, role: 'student', label: null, range: 60, free: true }), t: 0, yes, said: false };
      ev.emit('say', { who: 'Tum', text: 'Dance karoge mere saath?', x: me.x, y: me.y + 1.75, z: me.z, ms: 2600 });
      did('prom_dance');
    },
  });

  function dancePartner(n: NpcService, dt: number): void {
    const m = mate!;
    const me = game.player.body.position;
    const away = Math.hypot(me.x - centre.x, me.z - centre.z) > 9;
    m.t += dt;
    if (!m.npc.alive || away || m.t > 20) { clear(n, m.npc); mate = null; return; }
    if (!m.said) {
      const d = Math.hypot(me.x - m.npc.position.x, me.z - m.npc.position.z);
      if (d > 1.15 && m.t < 6) { m.npc.steer(me.x, me.z, 1.7); return; }
      m.npc.steer(me.x, me.z, 0); m.npc.face(me.x, me.z);
      m.npc.say(m.yes ? T.ASK_YES : next('no', T.ASK_NO), 3200);
      m.said = true; m.t = m.yes ? 6 : 15;
      return;
    }
    if (m.yes && m.t < 15) {                        // round the player in small circles
      const a = m.t * 1.5;
      m.npc.steer(me.x + Math.cos(a) * 0.95, me.z + Math.sin(a) * 0.95, 1.3);
      const u = uncles[0].npc;
      if (u?.alive && m.t > 10) u.steer(me.x, me.z, Math.hypot(me.x - u.position.x, me.z - u.position.z) > 1.9 ? 1.9 : 0);
      if (m.t + dt >= 15) { u?.say('Do foot ki doori! Do foot!', 3000); if (u) sfx('whistle', u.position, 0.5); toast(T.CAUGHT, 5200); }
      return;
    }
    const off = toWorld(-12, 13, -0.54);
    if (m.t > (m.yes ? 15 : 17.5)) m.npc.steer(off.x, off.z, m.yes ? 3.2 : 1.4);
  }

  // ------------------------------------------------------------------ every frame
  let slow = 0;
  let shout = 6;
  game.add({
    update(dt: number): void {
      const n = game.service<NpcService>('npc');
      const p = game.player.body.position;
      const d = Math.hypot(p.x - centre.x, p.z - centre.z);
      speed = THREE.MathUtils.damp(speed, motor ? 26 : 0, motor ? 0.7 : 0.35, dt);
      if (rotor && speed > 0.05 && d < 90) rotor.rotateX(speed * dt);
      if (job > 0 && (job -= dt) <= 0) { job = 0; if (d < 70) toast(next('jobend', T.JOB_END)); }
      if (answer && (answer.t -= dt) <= 0) {
        const a = profs.get(answer.dept)?.npc;
        if (a?.alive) a.say(answer.text, 5600);
        answer = null;
      }
      trimRooms();
      if (!n) return;
      if ((slow -= dt) <= 0) {
        slow = 0.6;
        if (boards) boards.visible = d < 140;
        if (party) party.visible = prom();
        refresh(n);
      }
      for (const w of walkers) {
        if (!w.npc.alive) continue;
        if (w.k < 0 || w.k >= w.route.length) { w.dir = -w.dir as 1 | -1; w.k += w.dir * 2; w.side = -w.side; }
        const q = floorOf(w.route, w.k);
        const t = toWorld(q[0] + w.side, q[1] + w.side, q[2]);
        if (Math.hypot(t.x - w.npc.position.x, t.z - w.npc.position.z) < 0.5) w.k += w.dir;
        else w.npc.steer(t.x, t.z, 1.25);
      }
      for (const c of couples) {
        c.t += dt;
        const turn = c.t % 9 < 6;
        for (const [who, s] of [[c.a, 0], [c.b, Math.PI]] as [NpcHandle, number][]) {
          if (!who.alive) continue;
          // two people pushed into each other can end up one on top of the other: back to the floor
          if (who.position.y > c.at.y + 0.25) { const o = onRing(c, s); who.teleport(o.x, o.z, c.at.y); }
          if (turn) { const o = onRing(c, s, 0.5); who.steer(o.x, o.z, 0.62); }
          else { who.steer(c.at.x, c.at.z, 0); who.face(c.at.x, c.at.z); }
        }
      }
      if (mate) dancePartner(n, dt);
      else if (uncles.length) for (const u of uncles) if (u.npc?.alive) {
        const back = Math.hypot(u.npc.position.x - u.m.position.x, u.npc.position.z - u.m.position.z);
        if (back > 0.4) u.npc.steer(u.m.position.x, u.m.position.z, 1.2);
        else { u.npc.steer(centre.x, centre.z, 0); u.npc.face(centre.x, centre.z); }
      }
      if (couples.length && d < 26 && (shout -= dt) <= 0) {
        shout = 11;
        if (Math.random() < 0.55) uncles[Math.floor(Math.random() * uncles.length)]?.npc?.say(next('uncle', T.UNCLE), 3600);
        else { const c = couples[Math.floor(Math.random() * couples.length)]; (Math.random() < 0.5 ? c.a : c.b).say(next('couple', T.COUPLE), 3000); }
      }
    },
  });
  game.services.set('nab', { prom, heights: () => couples.flatMap((c, i) => [[`a${i}`, c.a], [`b${i}`, c.b]] as [string, NpcHandle][]).concat(uncles.map((u, i) => [`u${i}`, u.npc!]), walkers.map((w, i) => [`w${i}`, w.npc])).filter(([, n]) => n?.alive).map(([k, n]) => [k, +(n.position.y - 72.7).toFixed(2), +n.position.x.toFixed(1), +n.position.z.toFixed(1)]), state: () => ({ bits, motor, speed, led: led?.visible, party: party?.visible, couples: couples.length, walkers: walkers.length, posts: posts.filter((s) => s.npc?.alive).length, prof: [...profs].filter(([, s]) => s.npc?.alive).map(([k]) => k), mate: mate && { yes: mate.yes, t: mate.t } }) });
}
