// Lecture theatres: sit through a class on any marked bench, doors that lock at night, and the closed
// doors of the exterior-only copies (LT-3, LT-4). The rooms themselves are blender/lt_a.py and lt_b.py.
// The DLTs along the D-Spine use the same way of sitting through a class: see lt/dlt.ts.
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Hero, Marker } from '../world/hero';
import { DLT_MODELS, wireDlts, type Sitting } from './lt/dlt';
import { COPY_LINE, LECTURES, NIGHT_LINE } from './lt/lines';

export const order = 120;

const HALLS: Record<string, string> = { lt_a: 'lt1', lt_b: 'lt2' };
const OPEN_FROM = 7;
const OPEN_TILL = 21;
const LINE_AT = [1.4, 4.8, 8.2];
const SLEEP_AT = 11.2;
const WAKE_AT = 12.3;
const END_AT = 13.2;

/** the few fields of a hero door this plugin needs (see Heroes in world/hero.ts) */
interface DoorState {
  id: string;
  locked: boolean | string;
  angle: number;
  target: number;
}

interface Lecture {
  t: number;
  kind: Sitting['kind'];
  seat: THREE.Vector3;
  heading: number;
  out: THREE.Vector3 | null;
  who: string;
  lines: string[];
  said: number;
  jumped: boolean;
  fromPos: THREE.Vector3;
  fromQuat: THREE.Quaternion;
  eye: THREE.Vector3;
  toQuat: THREE.Quaternion;
  voice: THREE.Vector3;
}

export default async function install(game: Game): Promise<void> {
  // The halls are far from the hostel, so their models usually arrive after the game has started:
  // nothing here waits for them, each hall is wired up when it turns up (see wire() below).
  if (![...Object.keys(HALLS), ...DLT_MODELS].some((id) => game.heroes.available.has(id))) return;

  const closed = () => game.env.hours < OPEN_FROM || game.env.hours >= OPEN_TILL;
  const insideHall = (id: string) => (game.heroes.currentZone ?? '').startsWith(`${id}:`);
  let lecture: Lecture | null = null;
  let turn = Math.floor(Math.random() * 3);

  const lids = document.createElement('div');
  lids.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .8s ease-in-out;';

  // ------------------------------------------------------------------ the class
  const eyeMat = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);
  const swayQ = new THREE.Quaternion();
  const swayE = new THREE.Euler();

  function camera(cam: THREE.PerspectiveCamera): void {
    const l = lecture;
    if (!l) return;
    const k = THREE.MathUtils.smootherstep(l.t, 0, 1.1);
    cam.position.lerpVectors(l.fromPos, l.eye, k);
    // the head gets heavier as the lecture goes on
    const nod = l.kind !== 'lecture' ? 0 : THREE.MathUtils.smoothstep(l.t, 5.5, SLEEP_AT) * (0.09 + 0.07 * Math.max(0, Math.sin(l.t * 1.9)));
    cam.quaternion.slerpQuaternions(l.fromQuat, l.toQuat, k).multiply(swayQ.setFromEuler(swayE.set(-nod, 0, nod * 0.4)));
    if (game.player.avatar) game.player.avatar.root.visible = false;
  }

  function start(hero: Hero, seat: Marker): void {
    const fx = Math.sin(seat.heading);
    const fz = Math.cos(seat.heading);
    const board = hero.marker('lecture', 'board')?.position ?? hero.centre;
    const prof = hero.markers.find((m) => m.type === 'npc' && m.extras.role === 'professor');
    const sets = LECTURES[HALLS[hero.id]];
    begin({
      kind: 'lecture',
      seat: seat.position,
      heading: seat.heading,
      // stand between bench and desk; that is also where the player gets up again
      feet: new THREE.Vector3(seat.position.x + fx * 0.22, seat.position.y - 0.42, seat.position.z + fz * 0.22),
      out: null,
      look: board,
      voice: (prof?.position ?? board).clone().setY((prof?.position ?? board).y + (prof ? 1.75 : 0)),
      who: 'Professor',
      lines: sets[turn++ % sets.length],
    });
  }

  /** Sit down for a class, to study, or just so. One of these runs at a time. */
  function begin(s: Sitting): void {
    if (lecture || game.player.mode !== 'foot' || game.follow.override) return;
    const p = game.player;
    p.body.teleport(s.feet.x, s.feet.y, s.feet.z);
    p.velocity.set(0, 0, 0);
    p.heading = s.heading;
    p.mode = 'seated';
    p.externalControl = true;
    const eye = s.seat.clone().add(new THREE.Vector3(Math.sin(s.heading) * 0.12, 0.74, Math.cos(s.heading) * 0.12));
    lecture = {
      t: 0,
      kind: s.kind,
      seat: s.seat,
      heading: s.heading,
      out: s.out,
      who: s.who,
      lines: s.lines,
      said: 0,
      jumped: false,
      fromPos: game.camera.position.clone(),
      fromQuat: game.camera.quaternion.clone(),
      eye,
      toQuat: new THREE.Quaternion().setFromRotationMatrix(eyeMat.lookAt(eye, s.look, UP)),
      voice: s.voice,
    };
    game.follow.override = camera;
    if (s.kind === 'lecture') game.ui.appendChild(lids);
    game.events.emit('hint', { text: s.kind === 'lecture' ? '<b>E</b> Sneak out' : '<b>E</b> Get up', id: 'lt', exit: true });
  }

  function stop(finished: boolean): void {
    if (!lecture) return;
    const { heading, out, kind } = lecture;
    lecture = null;
    lids.style.opacity = '0';
    setTimeout(() => !lecture && lids.remove(), 900);
    if (game.follow.override === camera) game.follow.override = null;
    // rows of chairs are solid: whoever sat in one gets up into the aisle
    if (out) game.player.body.teleport(out.x, out.y + 0.02, out.z);
    game.follow.snapBehind(heading);
    game.player.mode = 'foot';
    game.player.externalControl = false;
    game.events.emit('hint', { text: null, id: 'lt' });
    if (kind === 'sit') return;
    if (kind === 'study') game.events.emit('toast', { text: finished ? 'Ek ghanta, dhai page. Progress hai.' : 'Bas itna hi? Compre dekh lega.', kind: 'info' });
    else if (finished) game.events.emit('toast', { text: 'Attendance lag gayi. Neend bhi.', kind: 'info', ms: 4200 });
    else game.events.emit('toast', { text: 'Class bunk. Proxy ka intezaam kar lena.', kind: 'info' });
  }

  function run(dt: number): void {
    const l = lecture!;
    l.t += dt;
    if (l.t > 0.6 && (l.kind !== 'lecture' || l.t < SLEEP_AT) && (game.input.wasPressed('interact') || game.input.wasPressed('jump'))) {
      game.input.consume('interact');
      game.input.consume('jump');
      stop(false);
      return;
    }
    if (l.said < l.lines.length && l.t >= LINE_AT[l.said]) {
      game.events.emit('say', { who: l.who, text: l.lines[l.said++], x: l.voice.x, y: l.voice.y, z: l.voice.z, ms: 3000 });
    }
    if (l.kind === 'sit') return;
    if (l.kind === 'study') {
      // an hour passes over the notes
      if (l.t >= END_AT) {
        game.env.setTime((game.env.hours + 1) % 24);
        stop(true);
      }
      return;
    }
    if (l.t >= SLEEP_AT && !l.jumped) lids.style.opacity = '1';
    if (l.t >= WAKE_AT && !l.jumped) {
      l.jumped = true;
      game.env.setTime(game.env.hours + 50 / 60);
      game.events.emitAny('sfx', { name: 'bell', x: l.seat.x, y: l.seat.y, z: l.seat.z, volume: 0.6 });
      lids.style.opacity = '0';
    }
    if (l.t >= END_AT) stop(true);
  }

  // ------------------------------------------------------------------ night lock
  // Doors stay on their normal automatic behaviour by day. A door is only locked once it has swung shut
  // and never while the player is in that hall, so nobody can be shut in.
  const mine: { id: string; doors: DoorState[] }[] = [];

  function updateLocks(): void {
    const night = closed();
    for (const h of mine) {
      const lock = night && !insideHall(h.id);
      for (const d of h.doors) {
        if (!lock) d.locked = false;
        else if (d.angle === 0 && d.target === 0) d.locked = NIGHT_LINE;
      }
    }
  }

  function wire(hero: Hero): void {
    for (const m of hero.markersOf('seat')) {
      if (m.extras.kind !== 'lecture') continue;
      game.interact.add({
        id: `lt:${hero.id}:${m.name}`,
        position: m.position,
        radius: 1.3,
        priority: 1,
        label: () => (closed() ? null : 'Attend lecture'),
        onUse: () => start(hero, m),
      });
    }
    const doors = (game.heroes as unknown as { doors?: DoorState[] }).doors ?? [];
    mine.push({ id: hero.id, doors: doors.filter((d) => d.id.startsWith(`${hero.id}:`)) });
    for (const m of hero.markersOf('ltdoor')) {
      const copy = m.placement !== hero.id;
      game.interact.add({
        id: `lt:door:${m.placement}:${m.name}`,
        position: m.position,
        radius: 1.9,
        label: () => (copy || (closed() && !insideHall(hero.id)) ? 'Open the door' : null),
        onUse: () => {
          game.events.emitAny('sfx', { name: 'clang', x: m.position.x, y: m.position.y + 1, z: m.position.z, volume: 0.4 });
          game.events.emit('toast', { text: closed() ? NIGHT_LINE : COPY_LINE, kind: 'info', ms: 4200 });
        },
      });
    }
    hangCopyDoors(game, hero);
    trimShadows(hero);
    updateLocks();
  }
  for (const id of Object.keys(HALLS)) {
    void game.heroes.whenLoaded(id).then((hero) => {
      if (hero) wire(hero);
    });
  }

  wireDlts(game, begin, () => lecture !== null);

  let slow = 0;
  game.add({
    update(dt: number): void {
      if (lecture) run(dt);
      slow -= dt;
      if (slow > 0) return;
      slow = 0.3;
      updateLocks();
    },
  });
  updateLocks();
}

/** Only the big masses cast: trims, frames, glass and the doors under the porch would just cost draw calls. */
function trimShadows(hero: Hero): void {
  const keep = /plaster_cream|plaster_white|rooftile|stone_step/;
  for (const top of [hero.root, ...hero.instanced]) top.traverse((o) => {
    if (o.castShadow && !keep.test(o.name)) o.castShadow = false;
  });
}

/** The engine draws copies without their doors: reuse the primary's leaf, closed, with a collider. */
function hangCopyDoors(game: Game, hero: Hero): void {
  const home = hero.markers.find((m) => m.type === 'ltdoor' && m.placement === hero.id && m.name === 'left');
  const away = hero.markers.filter((m) => m.type === 'ltdoor' && m.placement !== hero.id && m.name === 'left');
  const leaves = ['left_a', 'left_b', 'right_a', 'right_b'].map((n) => hero.node(`DOOR_${n}`)).filter((n): n is THREE.Object3D => !!n);
  if (!home || !away.length || !leaves.length) return;
  const one = new THREE.Vector3(1, 1, 1);
  const back = new THREE.Matrix4().compose(home.position, home.quaternion, one).invert();
  hero.root.updateMatrixWorld(true);
  const shifts = away.map((m) => new THREE.Matrix4().compose(m.position, m.quaternion, one).multiply(back));
  const mat = new THREE.Matrix4();
  leaves[0].traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, leaves.length * shifts.length);
    im.name = `${hero.id}:copydoors:${mesh.name}`;
    let i = 0;
    for (const s of shifts) for (const leaf of leaves) im.setMatrixAt(i++, mat.multiplyMatrices(s, leaf.matrixWorld));
    im.instanceMatrix.needsUpdate = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    game.scene.add(im);
  });
  const half = new THREE.Vector3();
  const centre = new THREE.Vector3();
  for (const m of hero.markers) {
    if (m.type !== 'ltdoor' || m.placement === hero.id) continue;
    half.set(Number(m.extras.w) / 2, Number(m.extras.h) / 2, 0.06);
    centre.copy(m.position).y += half.y;
    game.physics.addBoxQuat(centre, half, m.quaternion);
  }
}
