// The Library: tube-lamp light for the rooms, all small signs and paintings (one draw call), sitting down
// to study, the librarian's "shh", and the hours (after midnight only the 24x7 hall is open).
// The building itself is blender/library.py; hours and rules come from research/raw/academic.md section 5.
import * as THREE from 'three';
import type { Game, System } from '../core/game';
import type { Hero, Marker } from '../world/hero';
import { buildAtlas, type Atlas } from './library/atlas';

export const order = 120;

const LINES = [
  'Ek chapter aur, phir CNC.',
  'Yeh formula toh derive bhi ho sakta hai... rehne do.',
  'PYQ dekh leta hoon, syllabus toh infinite hai.',
  'Bas yeh page khatam, phir chai.',
  'Highlight sab kar diya. Yaad kuch nahi hua.',
  'Kal compre hai aur aaj index padh raha hoon.',
  'Library ka AC hi asli motivation hai.',
  'Is baar regular padhunga. Pakka.',
  'Tut sheet teen baar dekh li. Samajh ek baar bhi nahi aayi.',
];
const SHH = ['Shhh!', 'Shh! Yeh library hai.', 'Dheere bolo, log padh rahe hain.', 'Phone bahar jaake, please.'];
const OPENS = 9; // Mon-Fri 9 am to 12 midnight
const NIGHT_ROOMS = /:(r247\d|lobby\d?)$/;
const CLOSED_TEXT = 'Library raat 12 baje band ho jati hai. 24x7 hall khula hai: west end ki seedhi se upar.';

/** the few fields of the hero loader's doors that the opening hours need (see the report: a public lock API would be nicer) */
interface DoorLike {
  id: string;
  locked: boolean | string;
  target: number;
}

export default async function install(game: Game): Promise<void> {
  // not awaited: the library is far from the hostel, so its model usually arrives after the game has started
  void game.heroes.whenLoaded('library').then((hero) => {
    if (hero) game.add(new Library(game, hero));
  });
}

class Library implements System {
  /** brightness of the tube light on the interior surfaces; the 24x7 hall has its own */
  private lit = { value: 0.3 };
  private lit247 = { value: 0.3 };
  private sky: THREE.MeshStandardMaterial[] = [];
  private atlas: Atlas | null;
  private doors: DoorLike[];
  private librarian: Marker | undefined;
  private inside = false;
  private mainInside = false;
  private closed = false;
  private shhAt = -99;
  private shhPending = 0;
  private slow = 0;
  private seat: Marker | null = null;
  private seatBlend = 0;
  private seatClock = 0;
  private studied = 0;
  private lastLine = -1;
  private back = new THREE.Vector3();
  private cam = { distance: 0, pitch: 0 };
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  constructor(
    private game: Game,
    private hero: Hero,
  ) {
    this.lightRooms();
    this.atlas = buildAtlas(hero, game.quality.anisotropy);
    if (this.atlas) {
      this.selfLit(this.atlas.material, this.lit);
      hero.root.parent?.add(this.atlas.mesh);
    }
    this.librarian = hero.marker('npc', 'librarian');
    this.doors = ((game.heroes as unknown as { doors?: DoorLike[] }).doors ?? []).filter((d) => /^library:DOOR_(main[LR]|r247)$/.test(d.id));
    this.seats();
    this.notice();
    this.washrooms();
    game.events.on('say', (s) => this.heard(s));
    game.events.on('callFriend', () => this.noise());
    game.events.on('bell', () => this.noise());
    game.events.on('teleport', () => this.stand(false));
    game.events.on('interior', ({ id }) => {
      this.inside = !!id?.startsWith('library:');
      this.mainInside = this.inside && !NIGHT_ROOMS.test(id!);
      if (!this.inside) return;
      this.atlas?.setClock(game.env.hours);
      if (this.mainInside && !game.save.get('library.hint', false)) {
        game.save.set('library.hint', true);
        game.events.emit('toast', { text: 'Shh... library hai. Phone silent, awaaz dheemi, bag cloak room mein.', kind: 'info', ms: 5200 });
      }
    });
    this.hours(true);
  }

  // ------------------------------------------------------------------ light

  /** Adds an even, warm-white glow (the baked occlusion lives in the vertex colours, so corners stay dark). */
  private selfLit(m: THREE.MeshStandardMaterial, lit: { value: number }): void {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTubes = lit;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTubes;')
        // the sky must not tint or mirror itself in a closed room: swap most of it for the light of white walls
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          float roomGrey = dot(irradiance, vec3(0.3, 0.5, 0.2));
          irradiance = roomGrey * vec3(1.09, 1.0, 0.86);
          radiance = mix(radiance * 0.3, vec3(0.62, 0.59, 0.52) * (0.35 + uTubes), 0.75);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uTubes * vec3(1.0, 0.985, 0.94);');
    };
    m.customProgramCacheKey = () => 'library-tubes';
    m.needsUpdate = true;
  }

  private lightRooms(): void {
    const own = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const done = new Set<THREE.Material>();
    this.hero.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (!mesh.isMesh || Array.isArray(m)) return;
      if (m.name === 'night_libwin') m.emissive.set('#FFD59A');
      if (m.name === 'flat_insky') {
        m.emissive.set('#EAF3FA');
        if (!this.sky.includes(m)) this.sky.push(m);
        return;
      }
      if (!/^(plaster|stone|wood|flat|fabric)_in/.test(m.name)) return;
      let p: THREE.Object3D | null = mesh;
      while (p && p !== this.hero.root && !p.name.startsWith('INT_') && !p.name.startsWith('DOOR_')) p = p.parent;
      if (p?.name === 'INT_r247') {
        let c = own.get(m);
        if (!c) {
          c = m.clone();
          this.selfLit(c, this.lit247);
          own.set(m, c);
        }
        mesh.material = c;
      } else if (!done.has(m)) {
        done.add(m);
        this.selfLit(m, this.lit);
      }
    });
  }

  // ------------------------------------------------------------------ opening hours

  private notice(): void {
    const at = this.hero.marker('sign', 'library');
    const door = this.hero.marker('entrance', 'main');
    if (!at || !door) return;
    // half way between the steps and the glass doors
    const p = new THREE.Vector3(door.position.x, at.position.y - 2.6, door.position.z).lerp(at.position, 1.55);
    p.y = at.position.y - 2.6;
    this.game.interact.add({
      id: 'library:hours',
      position: p,
      radius: 3.4,
      label: () => (this.closed ? 'Closed · Read notice' : null),
      onUse: () =>
        this.game.events.emitAny('card', {
          title: 'Library band hai',
          text: CLOSED_TEXT,
          kind: 'notice',
          lines: ['Mon-Fri: 9 am - 12 midnight', 'Sat: 9 am - 8 pm', 'Sun, holidays: 10 am - 8 pm', 'Exam time: 9 am - 2 am', '24 x 7: first floor reading hall'],
        }),
    });
    const rules = this.hero.marker('info', 'rules');
    if (rules && !this.game.interact.has('library:rules')) {
      this.game.interact.add({
        id: 'library:rules',
        position: rules.position,
        radius: 1.7,
        label: 'Read library rules',
        onUse: () => this.game.events.emitAny('card', { title: String(rules.extras.title), text: '', kind: 'notice', lines: String(rules.extras.text).split(' | ') }),
      });
    }
  }

  /** The compartment off the reading hall: the cooler, the basins and the door of the girls' washroom. */
  private washrooms(): void {
    const use = (name: string, radius: number, label: string, sfx: string | null, lines: string[]) => {
      const m = this.hero.marker('library', name);
      if (!m || this.game.interact.has(`library:${name}`)) return;
      let i = 0;
      this.game.interact.add({
        id: `library:${name}`,
        position: m.position,
        radius,
        maxDy: 1.3,
        label,
        onUse: () => {
          if (sfx) this.game.events.emitAny('sfx', { name: sfx, x: m.position.x, y: m.position.y, z: m.position.z, volume: 0.8, pitch: 1 });
          this.game.events.emit('toast', { text: lines[i++ % lines.length], kind: 'info', ms: 2600 });
        },
      });
    };
    use('cooler', 1.2, 'Drink cold water', 'pour', ['Thanda paani. Ab ek chapter aur ho jayega.', 'Bottle bhar li. Waapas apni table pe.']);
    use('basin', 1.0, 'Wash face', 'tap', ['Muh dho liya. Neend thodi si bhaagi.', 'Sheesha keh raha hai: aankhein laal hain, bhai.']);
    use('girls', 1.0, 'Girls washroom', null, ['Yeh girls washroom hai. Boys wala bagal mein hai.']);
  }

  private hours(now = false): void {
    const g = this.game;
    const closed = g.env.hours < OPENS;
    if (closed !== this.closed) {
      this.closed = closed;
      if (!now && this.mainInside) g.events.emit('toast', { text: closed ? 'Library band ho rahi hai. 24x7 hall upar khula hai.' : 'Library khul gayi.', kind: 'info' });
    }
    // anyone still inside can always walk out; once they have left, the doors stay shut
    const lock = closed && !this.mainInside;
    for (const d of this.doors) {
      if (lock && !d.locked) {
        if (d.target !== 0) g.heroes.door('library', d.id.slice('library:'.length), false);
        d.locked = CLOSED_TEXT;
      } else if (!lock && d.locked) d.locked = false;
    }
  }

  // ------------------------------------------------------------------ the librarian

  private heard(s: { who: string; x?: number; z?: number }): void {
    if (!this.inside || this.closed || /librarian|padhai/i.test(s.who)) return;
    if (s.x !== undefined && s.z !== undefined && this.librarian) {
      if (Math.hypot(s.x - this.librarian.position.x, s.z - this.librarian.position.z) > 45) return;
    }
    this.noise();
  }

  private noise(): void {
    if (!this.inside || this.closed || this.shhPending > 0 || this.game.elapsed - this.shhAt < 14) return;
    this.shhPending = 0.9;
  }

  private shh(): void {
    const g = this.game;
    this.shhAt = g.elapsed;
    const l = this.librarian?.position;
    g.events.emit('say', { who: 'Librarian', text: SHH[Math.floor(Math.random() * SHH.length)], x: l?.x, y: l ? l.y + 1.9 : undefined, z: l?.z, ms: 2600 });
  }

  // ------------------------------------------------------------------ sitting down to study

  private seats(): void {
    for (const m of this.hero.markersOf('seat')) {
      const label = m.extras.kind === 'study' ? 'Sit and study' : m.extras.kind === 'igloo' ? 'Sit in the igloo' : 'Sit on the sofa';
      this.game.interact.add({
        id: `library:seat:${m.name}`,
        position: m.position.clone().setY(m.position.y + 0.9),
        radius: 1.15,
        maxDy: 1.2,
        priority: 0.02, // the wall switch or a neighbour's chair at the same distance loses, a door does not
        label,
        onUse: () => this.sit(m),
      });
    }
  }

  private sit(m: Marker): void {
    const g = this.game;
    const p = g.player;
    if (this.seat || p.mode !== 'foot') return;
    this.seat = m;
    this.seatClock = 0;
    this.studied = 0;
    this.back.copy(p.body.position);
    this.cam.distance = g.follow.distance;
    this.cam.pitch = g.follow.pitch;
    p.mode = 'seated';
    p.velocity.set(0, 0, 0);
    p.body.teleport(m.position.x, m.position.y + 0.02, m.position.z);
    p.heading = m.heading;
    g.events.emit('hint', { text: '<b>E</b> Get up', id: 'library:seat' });
  }

  private stand(restore = true): void {
    if (!this.seat) return;
    const g = this.game;
    this.seat = null;
    g.player.mode = 'foot';
    if (restore) g.player.respawnAt(this.back.x, this.back.y + 0.03, this.back.z);
    g.follow.distance = this.cam.distance;
    g.events.emit('hint', { text: null, id: 'library:seat' });
    if (this.studied > 0) g.events.emit('toast', { text: `${this.studied * 20} minute padhai. Itna kaafi hai.`, kind: 'info', ms: 2400 });
  }

  private study(): void {
    const g = this.game;
    let i = Math.floor(Math.random() * LINES.length);
    if (i === this.lastLine) i = (i + 1) % LINES.length;
    this.lastLine = i;
    const p = this.seat!.position;
    g.events.emit('say', { who: 'Padhai', text: LINES[i], x: p.x, y: p.y + 1.65, z: p.z, ms: 3600 });
    g.events.emitAny('sfx', { name: 'paper', x: p.x, y: p.y + 0.8, z: p.z, volume: 0.35 });
    if (this.seat!.extras.kind === 'study') {
      this.studied++;
      g.env.setTime(g.env.hours + 1 / 3);
    }
  }

  // ------------------------------------------------------------------ per frame

  update(dt: number): void {
    const g = this.game;
    if (this.shhPending > 0) {
      this.shhPending -= dt;
      if (this.shhPending <= 0 && this.inside) this.shh();
    }
    if (this.seat) {
      const before = this.seatClock;
      this.seatClock += dt;
      if (before < 1.1 && this.seatClock >= 1.1) this.study();
      if (this.seatClock > 13) this.seatClock = 0;
      const k = 1 - Math.exp(-dt * 2.2);
      g.follow.distance += (2.5 - g.follow.distance) * k;
      if (before < 4) g.follow.pitch += (0.36 - g.follow.pitch) * k;
      const i = g.input;
      if (this.seatClock + this.studied > 0.4 && !i.uiCapture && (i.wasPressed('interact') || i.wasPressed('jump') || Math.hypot(i.moveX, i.moveY) > 0.6)) {
        i.consume('interact');
        i.consume('jump');
        this.stand();
      }
    }
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.25;
    this.hours();
    const show = this.hero.interiorVisible;
    if (this.atlas) this.atlas.mesh.visible = show;
    if (!show) return;
    const night = g.env.night;
    const base = 0.2 + 0.36 * night + 0.1 * g.env.indoor;
    this.lit247.value = base;
    this.lit.value = this.closed && !this.mainInside ? 0.07 : base;
    for (const m of this.sky) m.emissiveIntensity = 0.03 + 0.95 * (1 - night);
  }

  /** Sitting pose: layered on the skeleton after the walk/idle clips have been applied. */
  lateUpdate(dt: number): void {
    const target = this.seat ? 1 : 0;
    this.seatBlend += (target - this.seatBlend) * (1 - Math.exp(-dt * 10));
    const a = this.game.player.avatar;
    if (!a || this.seatBlend < 0.01) return;
    const w = this.seatBlend;
    this.bend('LeftUpLeg', -1.5, 0.08, w);
    this.bend('RightUpLeg', -1.5, -0.08, w);
    this.bend('LeftLeg', 1.5, 0, w);
    this.bend('RightLeg', 1.5, 0, w);
    this.bend('Spine', 0.16, 0, w);
    this.bend('Neck', 0.22, 0, w);
    if (this.seat) a.root.position.y = this.seat.position.y + (Number(this.seat.extras.h ?? 0.46) - 0.88) * w;
  }

  private bend(name: string, x: number, z: number, w: number): void {
    const b = this.game.player.avatar!.bones.get(name);
    if (!b) return;
    this.q.setFromEuler(this.e.set(x, 0, z));
    this.q.premultiply(b.quaternion);
    b.quaternion.slerp(this.q, w);
  }
}
