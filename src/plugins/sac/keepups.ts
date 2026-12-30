// "Shuttle keep-ups": keep the shuttle in the air. It is a dynamic body with air drag; a tap at the right
// height sends it up again, every fifth touch a little less high, so the rhythm quickens.
import * as THREE from 'three';
import { DYNAMIC_GROUPS, RAPIER } from '../../physics/physics';
import { blob, racketGeometry, shuttleGeometry } from './gear';
import { reach, type Play, type Session } from './session';

const LOW = 0.95; // the shuttle can be hit between these heights above the floor
const HIGH = 1.85;
const SWEET = 1.36;

export class KeepUps implements Play {
  readonly exit = new THREE.Vector3();
  count = 0;
  best = 0;
  state: 'ready' | 'up' | 'down' = 'ready';
  autopilot = false;
  shuttle: RAPIER.RigidBody | null = null;
  private group = new THREE.Group();
  private mesh: THREE.Mesh;
  private racket: THREE.Mesh;
  private shadow = blob(0.26);
  private prev = new THREE.Vector3();
  private spot = new THREE.Vector3(); // where the shuttle goes up and down
  private side = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private swing = 0;
  private message = '';
  private lean = 0;

  constructor(
    private session: Session,
    mat: THREE.Material,
    private stand: THREE.Vector3,
    private heading: number,
  ) {
    this.mesh = new THREE.Mesh(shuttleGeometry(), mat);
    this.racket = new THREE.Mesh(racketGeometry(), mat);
    this.group.add(this.mesh, this.racket, this.shadow);
    this.group.visible = false;
    this.group.name = 'sac:keepups';
    session.game.scene.add(this.group);
  }

  start(): void {
    const g = this.session.game;
    this.best = g.save.get('sac.shuttle', 0);
    this.exit.copy(this.stand);
    g.player.heading = this.heading;
    g.player.respawnAt(this.stand.x, this.stand.y, this.stand.z);
    this.ahead.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.side.set(-this.ahead.z, 0, this.ahead.x); // the player's right
    this.spot.copy(this.stand).addScaledVector(this.ahead, 0.62).addScaledVector(this.side, 0.2);
    this.group.visible = true;
    this.ready('');
  }

  private ready(msg: string): void {
    this.drop();
    this.state = 'ready';
    this.message = msg;
  }

  private drop(): void {
    if (this.shuttle) this.session.game.physics.world.removeRigidBody(this.shuttle);
    this.shuttle = null;
  }

  private launch(quality: number): void {
    const g = this.session.game;
    if (!this.shuttle) {
      this.shuttle = g.physics.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(this.spot.x, this.stand.y + SWEET, this.spot.z)
          .setGravityScale(0.5)
          .setLinearDamping(0.55)
          .lockRotations()
          .setCcdEnabled(true),
      );
      g.physics.world.createCollider(RAPIER.ColliderDesc.ball(0.03).setDensity(40).setRestitution(0.15).setCollisionGroups(DYNAMIC_GROUPS), this.shuttle);
    }
    const y = this.shuttle.translation().y - this.stand.y;
    const top = Math.max(2.7, 4.2 - Math.floor(this.count / 5) * 0.22) + (1 - quality) * 0.25;
    // a touch extra for the drag on the way up
    const vy = Math.sqrt(2 * 9.8 * Math.max(0.5, top - y)) * 1.13;
    const t = this.shuttle.translation();
    const drift = (1 - quality) * 0.16;
    this.shuttle.setLinvel({ x: (this.spot.x - t.x) * 0.9 + (Math.random() - 0.5) * drift, y: vy, z: (this.spot.z - t.z) * 0.9 + (Math.random() - 0.5) * drift }, true);
    this.swing = 1;
    this.state = 'up';
    g.events.emitAny('sfx', { name: 'shuttle', x: t.x, y: t.y, z: t.z, volume: 0.5 + quality * 0.4, pitch: 0.95 + Math.random() * 0.12 });
  }

  tap(): void {
    if (this.state === 'down') return;
    if (this.state === 'ready') {
      this.count = 0;
      this.message = '';
      this.launch(1);
      return;
    }
    const s = this.shuttle!;
    const h = s.translation().y - this.stand.y;
    this.swing = Math.max(this.swing, 0.8);
    if (s.linvel().y > -0.2) return; // still rising: an early swing costs nothing but looks silly
    if (h > LOW && h < HIGH) {
      this.count++;
      const q = 1 - Math.min(1, Math.abs(h - SWEET) / 0.45);
      this.message = q > 0.75 ? 'Perfect!' : q > 0.35 ? 'Good' : 'Just saved!';
      this.launch(q);
    } else if (h >= HIGH) this.message = 'Too early';
  }

  fixed(): void {
    const s = this.shuttle;
    if (!s) return;
    const t = s.translation();
    this.prev.set(t.x, t.y, t.z);
    const h = t.y - this.stand.y;
    if (this.state !== 'up') return;
    if (this.autopilot && s.linvel().y < 0 && h < SWEET + 0.05) this.tap();
    else if (h < 0.12) {
      this.state = 'down';
      const rec = this.count > this.best;
      if (rec) {
        this.best = this.count;
        this.session.game.save.set('sac.shuttle', this.best);
      }
      this.message = rec && this.count > 2 ? 'New record! Tap to go again' : 'Dropped. Tap to go again';
      this.session.game.events.emitAny('sfx', { name: 'swish', x: t.x, y: t.y, z: t.z, volume: 0.3 });
      this.lean = 0.7;
    }
  }

  frame(dt: number): void {
    const g = this.session.game;
    const p = this.session.panel;
    if (this.state === 'down' && (this.lean -= dt) <= 0) this.ready(this.message);
    const go = this.session.touch ? 'Tap when the shuttle reaches the racket' : 'Press Space or click when the shuttle reaches the racket';
    p.text(`Shuttle keep-ups, best ${this.best}`, String(this.count), this.message || (this.state === 'ready' ? go : ' '));
    let y = this.stand.y + SWEET + 0.05;
    if (this.shuttle) {
      const t = this.shuttle.translation();
      const h = t.y - this.stand.y;
      this.mesh.position.set(t.x, t.y, t.z).lerp(this.prev, 1 - g.alpha);
      const vy = this.shuttle.linvel().y;
      // the feathers trail: cork first on the way up and on the way down
      this.mesh.rotation.x += ((vy > 0.4 ? Math.PI : 0) - this.mesh.rotation.x) * (1 - Math.exp(-dt * 9));
      const top = 3.1;
      p.timing(1 - (HIGH - 0.35) / top, 1 - (LOW - 0.35) / top, 1 - (h - 0.35) / top);
      if (this.state === 'up' && vy < 0) y = THREE.MathUtils.clamp(t.y - 0.12, this.stand.y + LOW, this.stand.y + SWEET + 0.05);
    } else {
      this.mesh.position.copy(this.spot).setY(this.stand.y + SWEET + 0.1);
      this.mesh.rotation.x = 0;
      p.timing(null);
    }
    this.shadow.position.set(this.mesh.position.x, this.stand.y + 0.012, this.mesh.position.z);
    this.swing = Math.max(0, this.swing - dt * 4);
    const kick = Math.sin(this.swing * Math.PI) * 0.16;
    // racket head (0.45 m from the grip) lies flat under the shuttle; the grip points back to the hand
    const grip = _a.copy(this.spot).addScaledVector(this.ahead, -0.38).addScaledVector(this.side, 0.1).setY(y - 0.1 + kick * 0.4);
    const head = _b.copy(this.spot).setY(y + kick);
    this.racket.position.copy(grip);
    const dir = _c.copy(head).sub(grip).normalize();
    const nx = _d.copy(this.side);
    const nz = _e.crossVectors(nx, dir).normalize();
    nx.crossVectors(dir, nz);
    this.racket.quaternion.setFromRotationMatrix(_m.makeBasis(nx, dir, nz));
    const a = g.player.avatar;
    if (a) {
      a.root.visible = true;
      a.setLocomotion(0, dt);
      reach(a, grip);
    }
  }

  camera(cam: THREE.PerspectiveCamera, dt: number): void {
    _a.copy(this.stand).addScaledVector(this.ahead, -2.5).addScaledVector(this.side, 1.5);
    _a.y += 1.75;
    if (cam.position.distanceToSquared(_a) > 9) cam.position.copy(_a);
    else cam.position.lerp(_a, 1 - Math.exp(-dt * 6));
    cam.lookAt(_b.copy(this.spot).setY(this.stand.y + 1.95));
    if (cam.fov !== 58) {
      cam.fov = 58;
      cam.updateProjectionMatrix();
    }
  }

  stop(): void {
    this.drop();
    if (this.count > this.best) this.session.game.save.set('sac.shuttle', this.count);
    this.count = 0;
    this.group.visible = false;
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Vector3();
const _m = new THREE.Matrix4();
