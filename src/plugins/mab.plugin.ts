// The C wing of the main academic building (blender/mab_c.py) and its link to the B-Dome: boards, shut rooms,
// the class in C301 and the people of the covered street. Cycles stay outside by
// themselves: the cycle plugin parks them before any zone with a close camera, here the porch.
//   mab/boards.ts   all lettering in one mesh per model
//   mab/people.ts   walkers, standers and the class
//   mab/a_*.ts      the A wing: Placement Unit, passage, Pragati (blender/mab_a.py)
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Hero, Marker } from '../world/hero';
import { installAWing, type AWing } from './mab/a_wing';
import { buildBoards } from './mab/boards';
import { People } from './mab/people';

export const order = 125;

const OPEN_FROM = 7;
const OPEN_TILL = 21;
const LAB = 'Lab band hai. Lab coat aur slot, dono chahiye.';
const SHUT = ['Room band hai. Chaabi security ke paas.', 'Andar tut chal raha hai. Late entry nahi milegi.', 'Lock hai. C301 khula rehta hai, wahan dekho.'];
const NIGHT = 'Raat ko C Wing ke rooms band. Subah saat baje khulenge.';
const PROF = ['Toh yeh result kahan se aaya? Koi bataega?', 'Yeh step exam mein zaroor likhna.', 'Peeche wale, phone andar.', 'Agla tut Thursday ko, sheet pehle se karke aana.'];
export default async function install(game: Game): Promise<void> {
  if (!game.heroes.available.has('mab_c')) return;
  let people: People | null = null;
  let seat: { m: Marker; t: number; said: number; pos: THREE.Vector3; quat: THREE.Quaternion; eye: THREE.Vector3; to: THREE.Quaternion } | null = null;
  const shut = () => game.env.hours < OPEN_FROM || game.env.hours >= OPEN_TILL;

  // ------------------------------------------------------------------ a seat in C301
  const boardAt = new THREE.Vector3();
  const profAt = new THREE.Vector3();
  const mat = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);

  function camera(cam: THREE.PerspectiveCamera): void {
    if (!seat) return;
    const k = THREE.MathUtils.smootherstep(seat.t, 0, 0.9);
    cam.position.lerpVectors(seat.pos, seat.eye, k);
    cam.quaternion.slerpQuaternions(seat.quat, seat.to, k);
    if (game.player.avatar) game.player.avatar.root.visible = false;
  }

  function sit(m: Marker): void {
    if (seat || game.player.mode !== 'foot' || game.follow.override) return;
    const p = game.player;
    const eye = m.position.clone().setY(m.position.y + 0.76);
    seat = {
      m, t: 0, said: 0, eye,
      pos: game.camera.position.clone(),
      quat: game.camera.quaternion.clone(),
      to: new THREE.Quaternion().setFromRotationMatrix(mat.lookAt(eye, boardAt, UP)),
    };
    p.velocity.set(0, 0, 0);
    p.heading = m.heading;
    p.mode = 'seated';
    p.externalControl = true;
    game.follow.override = camera;
    game.events.emit('hint', { text: '<b>E</b> Stand up', id: 'mab', exit: true });
  }

  function stand(): void {
    if (!seat) return;
    const h = seat.m.heading;
    seat = null;
    if (game.follow.override === camera) game.follow.override = null;
    if (game.player.avatar) game.player.avatar.root.visible = true;
    game.follow.snapBehind(h);
    game.player.mode = 'foot';
    game.player.externalControl = false;
    game.events.emit('hint', { text: null, id: 'mab' });
  }

  function seated(dt: number): void {
    const s = seat!;
    s.t += dt;
    if (s.t > 0.5 && (game.input.wasPressed('interact') || game.input.wasPressed('jump'))) {
      game.input.consume('interact');
      game.input.consume('jump');
      stand();
      return;
    }
    if (People.classOn(game.env.hours) && s.t > 2 + s.said * 7) {
      game.events.emit('say', { who: 'Professor', text: PROF[s.said++ % PROF.length], x: profAt.x, y: profAt.y + 1.75, z: profAt.z, ms: 3600 });
    }
  }

  // ------------------------------------------------------------------ doors and notice boards
  let tried = 0;
  function doors(hero: Hero): void {
    for (const m of hero.markersOf('cdoor')) {
      const room = String(m.extras.room ?? '');
      game.interact.add({
        id: `mab:${hero.id}:${m.name}`,
        position: m.position,
        radius: 1.2,
        label: () => (room === 'STATIONERY' ? 'Knock on the window' : 'Open the door'),
        onUse: () => {
          game.events.emitAny('sfx', { name: 'clang', x: m.position.x, y: m.position.y + 1, z: m.position.z, volume: 0.3 });
          const text = shut() ? NIGHT : room === 'STATIONERY' ? 'Printer mein kaagaz khatam. Thodi der mein aana.' : room.startsWith('STUDENT') ? 'Office band hai. Form kal bhi jama ho jayega.' : /LAB/.test(room) ? LAB : SHUT[tried++ % SHUT.length];
          game.events.emit('toast', { text: `${room}: ${text}`, kind: 'info', ms: 4200 });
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
        onUse: () => game.events.emit('toast', { text: lines[k++ % lines.length], kind: 'info', ms: 5200 }),
      });
    }
  }

  function dress(hero: Hero, keep: RegExp | null): void {
    const mesh = buildBoards(hero);
    if (mesh) {
      game.scene.add(mesh);
      signs.push({ mesh, at: hero.centre.clone() });
    }
    if (hero.id !== 'mab_a') doors(hero); // the A wing answers for its own doors
    // only the big masses cast: trims, frames, furniture and rails would just cost draw calls
    if (keep) hero.root.traverse((o) => {
      if (o.castShadow && !keep.test(o.name)) o.castShadow = false;
    });
  }
  const signs: { mesh: THREE.Mesh; at: THREE.Vector3 }[] = [];

  void game.heroes.whenLoaded('b_dome').then((hero) => hero && dress(hero, null));
  void game.heroes.whenLoaded('mab_c').then((hero) => {
    if (!hero) return;
    dress(hero, /plaster_wing|rooftile|brick_arch|stone_floor|concrete_roof/);
    hero.root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    // model frame of blender/mab_c.py (x east, y north, z up) to the world; glTF turns it into (x, z, -y)
    const toWorld = (x: number, y: number) => {
      v.set(x, 0, -y).applyMatrix4(hero.root.matrixWorld);
      return { x: v.x, z: v.z };
    };
    const floor = hero.root.matrixWorld.elements[13] + 1.35;
    const b = toWorld(7.6, 25.8);
    boardAt.set(b.x, floor + 1.7, b.z);
    const q = toWorld(9.4, 24.9);
    profAt.set(q.x, floor + 0.18, q.z);
    people = new People(game, hero, toWorld, floor);
    game.services.set('mab', { people });
    for (const m of hero.markersOf('cseat')) {
      game.interact.add({
        id: `mab:seat:${m.name}`,
        position: m.position,
        radius: 0.95,
        label: () => (people?.taken(m) || shut() ? null : 'Sit down'),
        onUse: () => sit(m),
      });
    }
  });

  let aWing: AWing | null = null;
  if (game.heroes.available.has('mab_a')) void game.heroes.whenLoaded('mab_a').then((hero) => {
    if (!hero) return;
    dress(hero, /plaster_wing|rooftile|brick_arch|concrete_roof/);
    aWing = installAWing(game, hero);
    game.services.set('mab_a', aWing);
  });

  let slow = 0;
  game.add({
    update(dt: number): void {
      if (seat) seated(dt);
      people?.update(dt);
      aWing?.update(dt);
      slow -= dt;
      if (slow > 0) return;
      slow = 0.25;
      const p = game.player.body.position;
      for (const s of signs) s.mesh.visible = Math.hypot(p.x - s.at.x, p.z - s.at.z) < 130;
    },
  });
}
