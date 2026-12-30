// "Daudo" on a treadmill: tap on every stride. Good strides push the belt faster; three misses in a row
// and it slows to a stop.
import * as THREE from 'three';
import type { Play, Session } from './session';

export class Treadmill implements Play {
  readonly exit = new THREE.Vector3();
  steps = 0;
  best = 0;
  /** belt speed, m/s */
  speed = 0;
  metres = 0;
  running = false;
  autopilot = false;
  private phase = 0; // 0..1 between two strides, the beat is at 0.5
  private tapped = false;
  private misses = 0;
  private message = '';
  private blur = 0;

  constructor(
    private session: Session,
    private stand: THREE.Vector3,
    private heading: number,
    private off: THREE.Vector3,
  ) {}

  start(): void {
    const g = this.session.game;
    this.best = g.save.get('sac.tread', 0);
    this.exit.copy(this.off);
    g.player.heading = this.heading;
    g.player.respawnAt(this.stand.x, this.stand.y, this.stand.z);
    this.running = false;
    this.message = '';
    this.speed = this.metres = this.steps = 0;
  }

  /** strides per second at the current belt speed */
  private get cadence(): number {
    return 1.15 + this.speed * 0.2;
  }

  tap(): void {
    if (!this.running) {
      this.running = true;
      this.speed = 2.2;
      this.metres = this.steps = this.misses = 0;
      this.phase = 0;
      this.tapped = false;
      this.message = 'Run!';
      return;
    }
    if (this.tapped) return;
    const d = Math.abs(this.phase - 0.5);
    this.tapped = true;
    if (d < 0.15) {
      this.steps++;
      this.misses = 0;
      this.speed = Math.min(6.2, this.speed + (d < 0.06 ? 0.13 : 0.07));
      this.message = d < 0.06 ? 'Perfect!' : 'Good';
      const p = this.stand;
      this.session.game.events.emitAny('sfx', { name: 'step_stone', x: p.x, y: p.y, z: p.z, volume: 0.8, pitch: d < 0.06 ? 1.1 : 1 });
    } else {
      this.slip(this.phase < 0.5 ? 'Too early!' : 'Too late');
    }
  }

  private slip(why: string): void {
    this.misses++;
    this.speed = Math.max(1.8, this.speed - 0.45);
    this.message = why;
    if (this.misses < 3) return;
    this.running = false;
    const rec = this.steps > this.best;
    if (rec) {
      this.best = this.steps;
      this.session.game.save.set('sac.tread', this.best);
    }
    this.message = rec && this.steps > 4 ? 'New record! Tap to go again' : 'Out of breath. Tap to go again';
    this.session.game.events.emitAny('sfx', { name: 'thud', x: this.stand.x, y: this.stand.y, z: this.stand.z, volume: 0.4 });
  }

  frame(dt: number): void {
    const g = this.session.game;
    if (this.running) {
      this.phase += dt * this.cadence;
      if (this.autopilot && !this.tapped && this.phase >= 0.5) this.tap();
      if (this.phase >= 1) {
        this.phase -= 1;
        if (!this.tapped) this.slip('Missed a step');
        this.tapped = false;
      }
      this.metres += this.speed * dt;
    } else this.speed = Math.max(0, this.speed - dt * 2.5);
    const p = this.session.panel;
    p.text(`Treadmill, best ${this.best} steps`, `${this.steps} steps`, this.running ? `${this.message}  ${(this.speed * 3.6).toFixed(1)} km/h, ${Math.round(this.metres)} m` : this.message || `${this.session.touch ? 'Tap' : 'Press Space or click'} to start`);
    if (this.running) p.timing(0.35, 0.65, this.phase);
    else p.timing(null);
    const a = g.player.avatar;
    if (a) {
      a.root.visible = true;
      a.air = 0;
      a.setLocomotion(this.speed, dt);
    }
    this.blur += dt;
  }

  camera(cam: THREE.PerspectiveCamera, dt: number): void {
    const f = _a.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    const r = _b.set(-f.z, 0, f.x);
    const bob = this.running ? Math.sin(this.blur * this.cadence * Math.PI * 2) * 0.012 : 0;
    _c.copy(this.stand).addScaledVector(f, -2.9).addScaledVector(r, -1.6);
    _c.y += 1.7 + bob;
    if (cam.position.distanceToSquared(_c) > 9) cam.position.copy(_c);
    else cam.position.lerp(_c, 1 - Math.exp(-dt * 6));
    cam.lookAt(_c.copy(this.stand).addScaledVector(f, 0.35).setY(this.stand.y + 1.05));
    if (cam.fov !== 54) {
      cam.fov = 54;
      cam.updateProjectionMatrix();
    }
  }

  stop(): void {
    if (this.steps > this.best) this.session.game.save.set('sac.tread', this.steps);
    this.running = false;
    this.steps = 0;
    this.speed = 0;
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
