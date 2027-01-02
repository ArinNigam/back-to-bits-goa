// Room 217 and its wing: the switches that really switch, the room door, and the small "E" interactions
// (bed, study table, almirah, laptop, mirror, window, notice board, water cooler, washroom, knocking).
// Every position comes from an MK_hostel_* marker of the model (blender/ah_hostel.py).
import * as THREE from 'three';
import type { Game, System } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';
import type { BedScene } from './wake';
import type { PlateSet } from './plates';
import * as L from './lines';

export interface RoomState {
  light: boolean;
  /** 0 off .. 3 full */
  fan: number;
  laptop: boolean;
}

const SAVE_KEY = 'hostel.room';
const DOOR_ID = 'ah_hostel:DOOR_room217';
/** fan speed in radians per second for each regulator step */
const FAN_SPEED = [0, 4.5, 9, 15];
const FAR = 9000;

export class Room implements System {
  readonly state: RoomState;
  /** current fan speed, radians per second (it spins up and down slowly) */
  fanSpeed = 0;
  doorOpen = false;
  private readonly fanNode: THREE.Object3D | null;
  private readonly fanBase: number;
  private readonly fanSound: Marker | undefined;
  private readonly fanSoundHome = new THREE.Vector3();
  private readonly tubeLight: Marker | undefined;
  private readonly tubeHome = new THREE.Vector3();
  private tubeMat: THREE.MeshStandardMaterial | null = null;
  private tubeEmit = 2.4;
  private screenMat: THREE.MeshStandardMaterial | null = null;
  private screenEmit = 0.55;
  private readonly screenColor = new THREE.Color();
  private readonly doorCentre = new THREE.Vector3();
  private hasDoor = false;
  /** a cooler stands beside every washroom; one hum follows the player to the nearest */
  private readonly coolers: Marker[];
  private readonly hum: Marker | undefined;
  private humAt: Marker | null = null;
  private closeTimer = 0;
  private holdShut = false;
  private slow = 0;
  private readonly turn = new Map<string, number>();

  constructor(
    private game: Game,
    private hero: Hero,
    private scene: BedScene,
    private plates: PlateSet[],
  ) {
    const saved = game.save.get<Partial<RoomState>>(SAVE_KEY, {});
    this.state = {
      light: saved.light ?? true,
      fan: Math.min(3, Math.max(0, Math.round(Number(saved.fan ?? 2)) || 0)),
      laptop: saved.laptop ?? true,
    };

    hero.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const mat = m as THREE.MeshStandardMaterial;
        if (mat.name === 'emit_tube217' && !this.tubeMat) {
          this.tubeMat = mat;
          this.tubeEmit = mat.emissiveIntensity;
        } else if (mat.name === 'emit_screen' && !this.screenMat) {
          this.screenMat = mat;
          this.screenEmit = mat.emissiveIntensity;
          this.screenColor.copy(mat.color);
        }
      }
    });
    this.fanNode = hero.node('ANIM_spin_fan217') ?? null;
    this.fanBase = Number(this.fanNode?.userData.speed ?? 9);
    this.fanSound = hero.marker('sound', 'fan217');
    if (this.fanSound) this.fanSoundHome.copy(this.fanSound.position);
    this.tubeLight = hero.marker('light', 'tube217');
    if (this.tubeLight) this.tubeHome.copy(this.tubeLight.position);
    this.coolers = hero.markersOf('hostel').filter((m) => m.name.startsWith('cooler'));
    this.hum = hero.marker('sound', 'cooler');
    this.fanSpeed = FAN_SPEED[this.state.fan];
    this.applyLight();
    this.applyFan();
    this.applyLaptop();

    const door = hero.node('DOOR_room217');
    if (door) {
      door.updateWorldMatrix(true, false);
      this.doorCentre.set(0.45, 1.05, 0).applyMatrix4(door.matrixWorld);
      this.hasDoor = true;
      game.events.on('door', (e) => {
        if (e.id === DOOR_ID) {
          this.doorOpen = e.open;
          this.closeTimer = 0;
          // shut by hand while standing at it: it stays shut until you step back and walk into it again
          if (!e.open) this.holdShut = true;
        }
      });
    }
    this.interactions();
  }

  // ------------------------------------------------------------------ switches

  setLight(on: boolean): void {
    this.state.light = on;
    this.applyLight();
    this.store();
  }

  setFan(level: number): void {
    this.state.fan = ((Math.round(level) % 4) + 4) % 4;
    this.applyFan();
    this.store();
  }

  setLaptop(on: boolean): void {
    this.state.laptop = on;
    this.applyLaptop();
    this.store();
  }

  private store(): void {
    this.game.save.set(SAVE_KEY, this.state);
  }

  // The core keeps its lamp and sound lists private, but both read the marker's own position vector every
  // time: a lamp or a sound that is "off" is simply moved far below the campus.
  private applyLight(): void {
    if (this.tubeMat) this.tubeMat.emissiveIntensity = this.state.light ? this.tubeEmit : 0.03;
    if (this.tubeLight) this.tubeLight.position.copy(this.tubeHome).setY(this.state.light ? this.tubeHome.y : this.tubeHome.y - FAR);
  }

  private applyFan(): void {
    if (this.fanSound) this.fanSound.position.copy(this.fanSoundHome).setY(this.state.fan > 0 ? this.fanSoundHome.y : this.fanSoundHome.y - FAR);
  }

  private applyLaptop(): void {
    const m = this.screenMat;
    if (!m) return;
    m.emissiveIntensity = this.state.laptop ? this.screenEmit : 0;
    if (this.state.laptop) m.color.copy(this.screenColor);
    else m.color.set('#0b0d11');
  }

  // ------------------------------------------------------------------ per frame

  update(dt: number): void {
    const g = this.game;
    // the fan: the core turns it at its own fixed speed just before this, so add the difference
    const want = FAN_SPEED[this.state.fan];
    if (this.fanSpeed !== want) {
      this.fanSpeed += (want - this.fanSpeed) * (1 - Math.exp(-dt * (want > this.fanSpeed ? 1.1 : 0.55)));
      if (Math.abs(want - this.fanSpeed) < 0.02) this.fanSpeed = want;
    }
    if (this.fanNode) this.fanNode.rotateY((this.fanSpeed - this.fanBase) * dt);

    // the room door: push it open by walking into it, it swings shut once you are well away
    if (this.hasDoor) {
      const p = g.player.body.position;
      const dx = p.x - this.doorCentre.x;
      const dz = p.z - this.doorCentre.z;
      const d2 = dx * dx + dz * dz;
      if (this.holdShut && d2 > 1.15 * 1.15) this.holdShut = false;
      if (!this.doorOpen) {
        if (!this.holdShut && g.player.speed > 0.4 && d2 < 0.74 * 0.74 && Math.abs(p.y + 1.05 - this.doorCentre.y) < 1.2 && g.player.mode === 'foot') g.heroes.door('ah_hostel', 'DOOR_room217', true);
      } else if (d2 > 2.5 * 2.5) {
        this.closeTimer += dt;
        if (this.closeTimer > 3) g.heroes.door('ah_hostel', 'DOOR_room217', false);
      } else this.closeTimer = 0;
    }

    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.5;
    const cam = g.camera.position;
    this.humNearest(cam);
    for (const s of this.plates) {
      const r = s.radius + 45;
      s.mesh.visible = cam.distanceToSquared(s.centre) < r * r;
    }
  }

  /** Move the hum to the cooler nearest to the camera. On a change it is silent for one round (0.5 s), because a
   *  running sound keeps the place it was started at. */
  private humNearest(cam: THREE.Vector3): void {
    if (!this.hum || !this.coolers.length) return;
    let best = this.coolers[0];
    for (const m of this.coolers) if (cam.distanceToSquared(m.position) < cam.distanceToSquared(best.position)) best = m;
    if (best !== this.humAt) {
      this.humAt = best;
      this.hum.position.y = -FAR;
    } else this.hum.position.copy(best.position);
  }

  // ------------------------------------------------------------------ interactions

  private next(key: string, lines: readonly string[]): string {
    const i = this.turn.get(key) ?? 0;
    this.turn.set(key, i + 1);
    return lines[i % lines.length];
  }

  private toast(text: string, ms = 3600): void {
    this.game.events.emit('toast', { text, kind: 'info', ms });
  }

  private sfx(name: string, m: Marker, volume = 0.8, pitch = 1): void {
    this.game.events.emitAny('sfx', { name, x: m.position.x, y: m.position.y, z: m.position.z, volume, pitch });
  }

  /** One "E" point at a marker. The player has to face it (or stand right at it): the room is small. */
  private point(m: Marker | undefined, radius: number, label: string | (() => string | null), onUse: (m: Marker) => void, facing = true): void {
    if (!m) return;
    const g = this.game;
    g.interact.add({
      id: `hostel:${m.name}`,
      position: m.position,
      radius,
      maxDy: 1.3,
      label,
      onUse: () => onUse(m),
      enabled: () => {
        if (this.scene.active) return false;
        if (!facing) return true;
        const p = g.player.body.position;
        const dx = m.position.x - p.x;
        const dz = m.position.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.4) return true;
        return (dx * Math.sin(g.player.heading) + dz * Math.cos(g.player.heading)) / d > 0.2;
      },
    });
  }

  private interactions(): void {
    const g = this.game;
    const mk = (name: string) => this.hero.marker('hostel', name);

    this.point(mk('switch'), 0.95, () => (this.state.light ? 'Turn light off' : 'Turn light on'), (m) => {
      this.setLight(!this.state.light);
      this.sfx('switch', m, 0.9);
    });
    this.point(mk('regulator'), 0.95, () => `Set fan speed (now ${L.FAN_LABELS[this.state.fan]})`, (m) => {
      this.setFan(this.state.fan + 1);
      this.sfx('switch', m, 0.7, 1.35);
      this.toast(this.state.fan === 0 ? 'Fan band.' : this.state.fan === 3 ? 'Fan full pe. Ab chadar udegi.' : `Fan ${L.FAN_LABELS[this.state.fan]} pe.`, 1800);
    });
    this.point(mk('bed'), 1.0, () => (this.evening() ? 'Nap till evening' : 'Sleep till morning'), () => {
      const evening = this.evening();
      this.scene.sleep({
        toast: evening ? L.NAP_TO_EVENING : L.NAP_TO_MORNING,
        onDark: () => g.env.setTime(evening ? 18.4 : 7.6),
      });
    });
    this.point(mk('desk'), 1.0, 'Study', (m) => {
      this.sfx('paper', m, 0.7);
      g.env.setTime(g.env.hours + 0.5);
      this.toast(this.next('study', L.STUDY));
    });
    this.point(mk('laptop'), 1.15, () => (this.state.laptop ? 'Close laptop' : 'Open laptop'), (m) => {
      this.setLaptop(!this.state.laptop);
      this.sfx('tap', m, 0.5, 1.2);
      this.toast(this.state.laptop ? this.next('laptop', L.LAPTOP_ON) : L.LAPTOP_OFF);
    });
    this.point(mk('almirah'), 0.95, 'Open wardrobe', (m) => {
      this.sfx('door_open', m, 0.45, 1.3);
      this.toast(this.next('almirah', L.ALMIRAH));
    });
    this.point(mk('mirror'), 0.9, 'Check mirror', () => this.toast(this.next('mirror', L.MIRROR)));
    this.point(mk('window'), 0.9, 'Look out', () => this.toast(L.windowLine(g.env.hours)));
    this.point(mk('notice'), 1.3, 'Read notice board', (m) => {
      this.sfx('paper', m, 0.6);
      g.events.emitAny('card', { title: L.NOTICE.title, text: L.NOTICE.text, kind: 'notice', lines: L.NOTICE.lines });
    });

    for (const m of this.hero.markersOf('hostel')) {
      if (m.name.startsWith('cooler')) {
        this.point(m, 1.1, 'Drink cold water', () => {
          this.sfx('pour', m, 0.8);
          this.toast(this.next('cooler', L.COOLER));
        }, false);
      } else if (m.name.startsWith('washbucket')) {
        this.point(m, 1.0, 'Fill bucket', () => {
          this.sfx('pour', m, 0.9, 0.9);
          setTimeout(() => this.sfx('splash', m, 0.7), 900);
          this.toast(this.next('washbucket', L.WASH_BUCKET));
        }, false);
      } else if (m.name.startsWith('basin')) {
        this.point(m, 1.0, 'Wash face', () => {
          this.sfx('tap', m, 0.8);
          this.toast(this.next('basin', L.BASIN));
        });
      } else if (m.name.startsWith('knock_')) {
        const num = Number(m.extras.num ?? m.name.slice(6));
        this.point(m, 0.9, `Room ${num}: Knock`, () => this.knock(m, num));
      }
    }
  }

  /** before late afternoon a nap ends in the evening; after that you sleep through to the morning */
  private evening(): boolean {
    const h = this.game.env.hours;
    return h >= 5.5 && h < 16.5;
  }

  private knock(m: Marker, num: number): void {
    const g = this.game;
    this.sfx('thud', m, 0.9, 1.15);
    setTimeout(() => this.sfx('thud', m, 1, 1.1), 180);
    const line = this.next(`knock${num}`, L.KNOCKS[num] ?? ['']);
    setTimeout(() => {
      if (!line) this.toast(L.KNOCK_SILENT, 2600);
      else g.events.emit('say', { who: L.KNOCK_NAMES[num] ?? `Room ${num}`, text: line, x: m.position.x, y: m.position.y + 0.75, z: m.position.z });
    }, 850);
  }
}
