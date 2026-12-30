// The DLTs along the D-Spine (models blender/dlt.py: dlt_n = DLT-5 + 6, dlt_w = DLT-10 + 9, dlt_e = DLT-8 + 7).
// One hall of each pair is open: lectures at class hours, a quiet study room in the evening. DLT-6 stays open all
// night ("open from 6 to 6, anyone can come and study", as the seniors in the campus tour say), the other two
// lock up at nine. This file knows the timetable, the doors, the lights and who sits where; sitting down itself
// is shared with LT-1 and LT-2 (see begin() in ../lt.plugin.ts).
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';
import type { NpcHandle, NpcService } from '../npc/types';
import { DLT_LECTURES, DLT_NIGHT, DLT_SHUT, DLT_STUDENTS, DLT_STUDY, DLT_STUDYING } from './lines';

export const DLT_MODELS = ['dlt_n', 'dlt_w', 'dlt_e'];
/** the hall that never closes */
const ALL_NIGHT = '6';

export type HallState = 'class' | 'study' | 'free' | 'shut';

/** What goes on in a hall at hour h. */
export function hallState(hall: string, h: number): HallState {
  if ((h >= 8 && h < 13) || (h >= 14 && h < 17.5)) return 'class';
  if (hall === ALL_NIGHT) return h >= 18 || h < 6 ? 'study' : 'free';
  if (h >= 18 && h < 21) return 'study';
  return h >= 7 && h < 21 ? 'free' : 'shut';
}

/** How a seat is used; begin() in the plugin runs it. */
export interface Sitting {
  kind: 'lecture' | 'study' | 'sit';
  /** top of the seat, and which way it faces (radians about +y) */
  seat: THREE.Vector3;
  heading: number;
  /** feet position while seated */
  feet: THREE.Vector3;
  /** where the player stands after getting up (default: where he sat) */
  out: THREE.Vector3 | null;
  /** what the eyes rest on */
  look: THREE.Vector3;
  voice: THREE.Vector3;
  who: string;
  lines: string[];
}

/** the few fields of a hero door this file needs (see Heroes in world/hero.ts) */
interface DoorState {
  id: string;
  locked: boolean | string;
  angle: number;
  target: number;
}

interface OpenHall {
  name: string;
  hero: Hero;
  zone: string;
  centre: THREE.Vector3;
  doors: DoorState[];
  lamps: THREE.MeshStandardMaterial[];
  blinds: THREE.MeshStandardMaterial[];
  people: Marker[];
  prof: Marker | null;
  here: NpcHandle[];
  state: HallState | null;
  filled: number;
  turn: number;
}

const NEAR = 52;
const FAR = 64;
const CROWD: Record<HallState, number> = { class: 22, study: 7, free: 0, shut: 0 };
/** People come out of the crowd's fixed pool: the hall nearest the player may take this share of it, the others half as many. */
const SHARE = 0.5;

export function wireDlts(game: Game, begin: (s: Sitting) => void, sitting: () => boolean): void {
  const halls: OpenHall[] = [];
  const pos = game.player.body.position;
  const inside = (h: OpenHall) => game.heroes.currentZone === h.zone;
  const stateOf = (h: OpenHall): HallState => hallState(h.name, game.env.hours);

  function wire(hero: Hero): void {
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    hero.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.MeshStandardMaterial;
      mats.set(m.name, m);
      // only the big masses cast shadows
      if (mesh.castShadow && !/plaster_cream|rooftile/.test(mesh.name)) mesh.castShadow = false;
    });
    for (const m of hero.markersOf('dltdoor')) {
      const hall = open(hero, m, mats);
      const p = m.position;
      game.interact.add({
        id: `dlt:door:${m.name}`,
        position: { x: p.x, y: p.y, z: p.z },
        radius: 1.6,
        // before the "Talk" of somebody who happens to stand at the door
        priority: 1,
        label: () => (!hall || (stateOf(hall) === 'shut' && !inside(hall)) ? 'Open the door' : null),
        onUse: () => {
          game.events.emitAny('sfx', { name: 'clang', x: p.x, y: p.y + 1, z: p.z, volume: 0.4 });
          game.events.emit('toast', { text: hall ? DLT_NIGHT : (DLT_SHUT[m.name] ?? DLT_NIGHT), kind: 'info', ms: 4200 });
        },
      });
    }
    locks();
  }

  function open(hero: Hero, door: Marker, mats: Map<string, THREE.MeshStandardMaterial>): OpenHall | null {
    if (!door.extras.open) return null;
    const name = door.name;
    const mine = (type: string) => hero.markersOf(type).filter((m) => String(m.extras.hall) === name);
    const board = mine('dltboard')[0]?.position ?? hero.centre;
    const prof = mine('dltprof')[0] ?? null;
    const doors = ((game.heroes as unknown as { doors?: DoorState[] }).doors ?? []).filter((d) => d.id.startsWith(`${hero.id}:DOOR_${name}_`));
    const pick = (re: RegExp) => [...mats].filter(([n]) => re.test(n)).map(([, m]) => m);
    const people = mine('dltperson').sort((a, b) => Number(a.extras.n) - Number(b.extras.n));
    const hall: OpenHall = {
      name, hero, zone: `${hero.id}:hall${name}`, centre: board, doors, lamps: pick(/^emit_/), blinds: pick(/^night_blind/),
      people, prof, here: [], state: null, filled: 0, turn: Math.floor(Math.random() * 3),
    };
    for (const m of [...hall.lamps, ...hall.blinds]) m.userData.full ??= hall.lamps.includes(m) ? m.emissiveIntensity : m.userData.nightEmit;
    halls.push(hall);

    const outs = new Map(mine('dltout').map((m) => [m.name, m.position]));
    for (const m of mine('dltseat')) {
      const out = outs.get(m.name) ?? null;
      game.interact.add({
        id: `dlt:seat:${m.name}`,
        // the prompt belongs to the aisle beside the chair: that is where one stands
        position: out ? new THREE.Vector3().lerpVectors(m.position, out, 0.6) : m.position,
        radius: 1.05,
        priority: 1,
        label: () => {
          const s = stateOf(hall);
          return sitting() ? null : s === 'class' ? 'Attend lecture' : s === 'study' ? 'Sit and study' : 'Sit down';
        },
        onUse: () => begin(plan(hall, m, out, board)),
      });
    }
    return hall;
  }

  function plan(h: OpenHall, m: Marker, out: THREE.Vector3 | null, board: THREE.Vector3): Sitting {
    const s = stateOf(h);
    const fx = Math.sin(m.heading);
    const fz = Math.cos(m.heading);
    const feet = new THREE.Vector3(m.position.x + fx * 0.1, m.position.y - 0.45, m.position.z + fz * 0.1);
    // a student's eyes are on the notes, a tired one's on the board
    const look = s === 'study' ? new THREE.Vector3(m.position.x + fx * 1.6, m.position.y + 0.15, m.position.z + fz * 1.6) : board;
    const sets = s === 'class' ? DLT_LECTURES : DLT_STUDY;
    const near = h.here.find((a) => a.alive && Math.hypot(a.position.x - feet.x, a.position.z - feet.z) < 7);
    const voice = s === 'class' && h.prof ? h.prof.position : (near?.position ?? m.position);
    return {
      kind: s === 'class' ? 'lecture' : s === 'study' ? 'study' : 'sit',
      seat: m.position, heading: m.heading, feet, out, look,
      voice: voice.clone().setY(voice.y + (s === 'class' ? 1.75 : 1.2)),
      who: s === 'class' ? 'Professor' : 'Bagal waala',
      lines: s === 'shut' || s === 'free' ? [] : sets[h.turn++ % sets.length],
    };
  }

  /** Doors lock once they have swung shut, and never while the player is in the hall. */
  function locks(): void {
    for (const h of halls) {
      const lock = stateOf(h) === 'shut' && !inside(h);
      for (const d of h.doors) {
        if (!lock) d.locked = false;
        else if (d.angle === 0 && d.target === 0) d.locked = DLT_NIGHT;
      }
    }
  }

  function empty(h: OpenHall): void {
    const npc = game.service<NpcService>('npc');
    for (const a of h.here) npc?.remove(a);
    h.here.length = 0;
    h.filled = 0;
  }

  function people(h: OpenHall): void {
    const npc = game.service<NpcService>('npc');
    if (!npc) return;
    const d = Math.hypot(h.centre.x - pos.x, h.centre.z - pos.z);
    const s = stateOf(h);
    if (s !== h.state || d > FAR) {
      if (h.here.length) empty(h);
      if (d > FAR) {
        h.state = null;
        return;
      }
    }
    if (d > NEAR) return;
    if (s !== h.state) {
      h.state = s;
      const on = s !== 'shut' && (s !== 'free' || game.env.night < 0.5);
      for (const m of h.lamps) m.emissiveIntensity = Number(m.userData.full) * (on ? 1 : 0.03);
      for (const m of h.blinds) m.userData.nightEmit = Number(m.userData.full) * (on ? 1 : 0);
      if (s === 'class' && h.prof) {
        const p = h.prof;
        h.here.push(npc.spawn({ x: p.position.x, y: p.position.y, z: p.position.z, heading: p.heading, role: 'prof', name: 'Professor', pose: 'stand', lines: ['Attendance ke baad milo.', 'Any doubts? No? Good, quiz mein dekhte hain.'], place: `dlt${h.name}`, range: 60 }));
      }
    }
    // a few at a time, so filling a hall never costs a frame
    const nearest = halls.every((o) => o === h || Math.hypot(o.centre.x - pos.x, o.centre.z - pos.z) >= d);
    const cap = Math.max(4, Math.round(game.quality.npcCount * SHARE * (nearest ? 1 : 0.5)));
    const want = Math.min(CROWD[s], h.people.length, cap);
    for (let k = 0; k < 3 && h.filled < want; k++) {
      const m = h.people[h.filled];
      const pool = s === 'class' ? DLT_STUDENTS : DLT_STUDYING;
      const a = npc.spawn({ x: m.position.x, y: m.position.y - 0.45, z: m.position.z, heading: m.heading, role: 'student', lines: [pool[h.filled % pool.length]], place: `dlt${h.name}`, range: 60, free: true });
      a.sit(true, 'bench', m.position.y);
      h.here.push(a);
      h.filled++;
    }
  }

  for (const id of DLT_MODELS) {
    void game.heroes.whenLoaded(id).then((hero) => {
      if (hero) wire(hero);
    });
  }

  let slow = 0;
  game.add({
    update(dt: number): void {
      slow -= dt;
      if (slow > 0) return;
      slow = 0.3;
      locks();
      for (const h of halls) people(h);
    },
  });

  // for tests
  game.services.set('dlt', { halls, stateOf: (n: string) => hallState(n, game.env.hours) });
}
