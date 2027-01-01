// "Play table tennis" at a free table: first to five. The ball is a dynamic Rapier body that really bounces on the
// table, the net and the floor; the bats are kinematic bodies that send it back when it reaches them.
import * as THREE from 'three';
import type { Avatar } from '../../player/avatar';
import { buildTemplate, Figure } from '../../player/figure';
import type { Look } from '../../player/looks';
import { DYNAMIC_GROUPS, RAPIER } from '../../physics/physics';
import { ballGeometry, batGeometry, blob } from './gear';
import { reach, type Play, type Session } from './session';

const R = 0.025; // a little larger than life so that it can be seen at speed
const G = 7.35; // slower than the world's gravity: a rally a beginner can follow
const PLANE = 1.56; // the bats work this far from the net
const REACH = 0.2;
const NET = 0.1525;
const WIN = 5;
const NICE = ['Nice!', 'What a shot!', 'Keep going!', 'Lovely!'];
/** The opponent: a wingie in a red sports tee with white edging, black shorts and court shoes. */
const OPPONENT_LOOK: Look = {
  skin: 0xa8734c, shirt: 0xb5302f, sleeve: 0xb5302f, arm: 0xa8734c, pants: 0x1b1c20, shin: 0xa8734c, foot: 0xe9e6df, sole: 0xf2efe6,
  hair: 0x15110f, hairStyle: 5, cap: -1, pack: -1, umbrella: 0x17171a, scale: 1.01, build: 0.97,
  trim: 0xf1ece0, cuff: 0xf1ece0, feet: 'shoes', sock: 0xf1ece0, beard: 'stubble',
};

type Side = -1 | 1; // -1 the player, +1 the opponent

export class TableTennis implements Play {
  readonly exit = new THREE.Vector3();
  readonly score = { me: 0, opp: 0 };
  state: 'serve' | 'rally' | 'dead' | 'over' = 'serve';
  rally = 0;
  /** tests: play the player's side as well */
  autopilot: 'win' | 'lose' | null = null;
  ball: RAPIER.RigidBody | null = null;
  readonly stats = { bounces: 0, hits: 0, points: 0, nets: 0 };

  private o = new THREE.Vector3(); // middle of the table top
  private u = new THREE.Vector3(); // along the table towards the opponent
  private s = new THREE.Vector3(); // to the player's right
  private group = new THREE.Group();
  private ballMesh: THREE.Mesh;
  private shadow = blob(0.11);
  private bats: { mesh: THREE.Mesh; body: RAPIER.RigidBody | null; s: number; h: number; vs: number; swing: number }[] = [];
  private opp: Avatar | null = null;
  private oppS = 0;
  private prev = new THREE.Vector3();
  private cur = new THREE.Vector3();
  private lastV = new THREE.Vector3();
  private hitter: Side = -1;
  private bounced = 0; // legal bounces on the receiver's side since the last hit
  private serving = false; // the serve still has to touch the server's own side
  private server: Side = -1;
  private timer = 0;
  private want = 0;
  private miss = 0;
  private aimS = 0;
  private message = '';
  private still = 0;

  constructor(
    private session: Session,
    mat: THREE.Material,
    tableTop: THREE.Vector3,
    along: THREE.Vector3,
    readonly table: number,
  ) {
    this.o.copy(tableTop);
    this.u.copy(along);
    this.s.set(-along.z, 0, along.x);
    this.ballMesh = new THREE.Mesh(ballGeometry(R), mat);
    this.group.add(this.ballMesh, this.shadow);
    const geo = batGeometry();
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      this.group.add(mesh);
      this.bats.push({ mesh, body: null, s: 0, h: 0.2, vs: 0, swing: 0 });
    }
    this.group.name = 'sac:tt';
    this.group.visible = false;
    session.game.scene.add(this.group);
  }

  private at(u: number, h: number, s: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.o).addScaledVector(this.u, u).addScaledVector(this.s, s).setY(this.o.y + h);
  }
  private toLocal(p: { x: number; y: number; z: number }, out: THREE.Vector3): THREE.Vector3 {
    const dx = p.x - this.o.x;
    const dz = p.z - this.o.z;
    return out.set(dx * this.u.x + dz * this.u.z, p.y - this.o.y, dx * this.s.x + dz * this.s.z); // x = along, y = height, z = side
  }

  start(): void {
    const g = this.session.game;
    this.exit.copy(g.player.body.position);
    this.group.visible = true;
    const a = Math.atan2(this.u.x, this.u.z);
    g.player.heading = a;
    const stand = this.at(-2.35, 0, 0);
    stand.y = this.exit.y;
    g.player.respawnAt(stand.x, stand.y, stand.z);
    this.exit.copy(stand);
    for (const [i, b] of this.bats.entries()) {
      b.s = b.vs = b.swing = 0;
      b.h = 0.2;
      const p = this.at(i ? PLANE : -PLANE, b.h, 0);
      b.body = g.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z));
      // a sensor: the stroke is worked out by sweeping the ball through the bat's plane, so it can never tunnel
      g.physics.world.createCollider(RAPIER.ColliderDesc.ball(0.08).setSensor(true).setCollisionGroups(DYNAMIC_GROUPS), b.body);
    }
    this.oppS = 0;
    if (!this.opp) {
      // one of the crowd's own bodies, at the level of detail of the player
      void buildTemplate(g.quality.npcCount <= 14 ? 6000 : 13000).then((tpl) => {
        const fig = new Figure(tpl);
        fig.setLook(OPPONENT_LOOK, false);
        fig.mesh.castShadow = true;
        fig.mesh.frustumCulled = false;
        fig.root.visible = true;
        this.opp = fig.avatar;
        this.group.add(fig.root);
      });
    }
    this.reset();
  }

  private reset(): void {
    this.score.me = this.score.opp = 0;
    this.server = -1;
    this.message = this.session.touch ? 'Slide your finger to move the bat' : 'Move the bat with the mouse or the arrow keys';
    this.nextServe();
  }

  private nextServe(): void {
    this.dropBall();
    this.state = 'serve';
    this.rally = 0;
    this.timer = this.server > 0 ? 1.1 : 0;
    this.miss = 0;
  }

  private dropBall(): void {
    if (!this.ball) return;
    this.session.game.physics.world.removeRigidBody(this.ball);
    this.ball = null;
  }

  private sfx(name: string, p: THREE.Vector3, volume: number, pitch = 1): void {
    this.session.game.events.emitAny('sfx', { name, x: p.x, y: p.y, z: p.z, volume, pitch });
  }

  private serve(side: Side): void {
    const g = this.session.game;
    const bat = this.bats[side < 0 ? 0 : 1];
    const s0 = THREE.MathUtils.clamp(bat.s, -0.55, 0.55);
    const p = this.at(side * 1.5, 0.3 + R, s0);
    this.ball = g.physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setCcdEnabled(true).setGravityScale(G / 19.6).setLinearDamping(0).setAngularDamping(0.4),
    );
    g.physics.world.createCollider(
      RAPIER.ColliderDesc.ball(R)
        .setCollisionGroups(DYNAMIC_GROUPS)
        .setDensity(80)
        .setRestitution(0.9)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
      this.ball,
    );
    const aim = side < 0 ? THREE.MathUtils.clamp(s0 * 0.2 + bat.vs * 0.25, -0.5, 0.5) : (Math.random() - 0.5) * 0.8;
    const vx = 3.25;
    const v = this.u.clone().multiplyScalar(-side * vx).addScaledVector(this.s, (aim - s0) / (2.5 / vx));
    this.ball.setLinvel(v, true);
    this.lastV.copy(v);
    this.prev.copy(p);
    this.cur.copy(p);
    this.hitter = side;
    this.serving = true;
    this.bounced = 0;
    this.still = 0;
    this.state = 'rally';
    this.rally = 1;
    bat.swing = 1;
    this.sfx('ttball', p, 0.7, 1.1);
    this.plan(side);
  }

  /** decide how well the opponent will meet the next ball */
  private plan(hitter: Side): void {
    if (hitter > 0) return;
    const nerves = 0.045 + this.rally * 0.007 + Math.max(0, this.score.opp - this.score.me) * 0.02;
    this.miss = (Math.random() + Math.random() + Math.random() - 1.5) * 2 * nerves;
    if (this.autopilot === 'win' && this.rally > 7) this.miss = 0.5;
  }

  private strike(side: Side, l: THREE.Vector3, off: number): void {
    const bat = this.bats[side < 0 ? 0 : 1];
    let aim: number;
    let speed: number;
    if (side < 0) {
      aim = l.z * 0.2 + (off / REACH) * 0.5 + THREE.MathUtils.clamp(bat.vs, -2, 2) * 0.22;
      speed = 3.9 + Math.min(0.8, Math.abs(bat.vs) * 0.3) + Math.min(0.7, this.rally * 0.05);
    } else {
      aim = (Math.random() - 0.5) * Math.min(1.25, 0.7 + this.rally * 0.05);
      speed = 3.7 + Math.min(0.9, this.rally * 0.06);
    }
    aim = THREE.MathUtils.clamp(aim, -0.62, 0.62);
    const deep = 0.78 + Math.random() * 0.2;
    const from = -side * l.x < 0 ? l.x : side * PLANE;
    const h0 = Math.max(l.y, 0.06);
    const dist = Math.abs(from) + deep;
    let t = dist / speed;
    let vy = 0;
    for (let i = 0; i < 24; i++, t *= 1.05) {
      vy = (R - h0 + 0.5 * G * t * t) / t;
      const tn = (t * Math.abs(from)) / dist;
      if (h0 + vy * tn - 0.5 * G * tn * tn > NET + R + 0.035) break;
    }
    const p = this.at(from, h0, l.z);
    const v = this.u
      .clone()
      .multiplyScalar((-side * dist) / t)
      .addScaledVector(this.s, (aim - l.z) / t);
    v.y = vy + 0.5 * G * this.session.game.physics.dt;
    this.ball!.setTranslation(p, true);
    this.ball!.setLinvel(v, true);
    this.lastV.copy(v);
    this.cur.copy(p);
    this.hitter = side;
    this.serving = false;
    this.bounced = 0;
    this.still = 0;
    this.rally++;
    this.stats.hits++;
    bat.swing = 1;
    this.sfx('ttball', p, 0.8, 1.06);
    if (side < 0 && this.rally % 6 === 0) this.message = NICE[(Math.random() * NICE.length) | 0];
    this.plan(side);
  }

  private point(to: Side, why: string): void {
    if (this.state !== 'rally') return;
    if (to < 0) this.score.me++;
    else this.score.opp++;
    this.stats.points++;
    this.message = why;
    this.state = 'dead';
    this.timer = 1.25;
    const total = this.score.me + this.score.opp;
    this.server = Math.floor(total / 2) % 2 ? 1 : -1;
    if (this.score.me >= WIN || this.score.opp >= WIN) {
      const won = this.score.me > this.score.opp;
      this.state = 'over';
      this.message = won ? 'You win the table! Tap to play again' : 'You lost. Tap for a rematch';
      this.session.game.events.emitAny('sfx', { name: won ? 'cheer' : 'whistle', volume: 0.6 });
      const wins = this.session.game.save.get<number>('sac.ttwins', 0);
      if (won) this.session.game.save.set('sac.ttwins', wins + 1);
    }
  }

  /** the point goes to whoever did not make the last mistake */
  private lost(): void {
    if (this.bounced) this.point(this.hitter, this.hitter < 0 ? 'Point! Too good to return' : 'You missed it!');
    else this.point(-this.hitter as Side, this.hitter < 0 ? 'Out!' : 'Their shot went out: your point');
  }

  fixed(dt: number): void {
    this.moveBats(dt);
    const b = this.ball;
    if (!b) return;
    const w = b.translation();
    const v = b.linvel();
    const l = this.toLocal(w, new THREE.Vector3());
    const was = this.toLocal(this.cur, new THREE.Vector3());
    this.prev.copy(this.cur);
    this.cur.set(w.x, w.y, w.z);
    const vu = v.x * this.u.x + v.z * this.u.z;
    const wasU = this.lastV.x * this.u.x + this.lastV.z * this.u.z;

    // the net is cloth: it takes the speed out of the ball
    if (Math.abs(l.x) < 0.12 && l.y < NET + 0.03 && wasU * vu < 0 && Math.abs(wasU) > 0.5) {
      b.setLinvel({ x: v.x * 0.12, y: v.y * 0.4, z: v.z * 0.12 }, true);
      this.stats.nets++;
      this.sfx('swish', this.cur, 0.35, 1.4);
    }

    if (this.lastV.y < -0.35 && v.y > 0.02) {
      const onTable = Math.abs(l.x) < 1.4 && Math.abs(l.z) < 0.8 && l.y > 0 && l.y < 0.12;
      this.stats.bounces++;
      this.sfx(onTable ? 'ttball' : 'bounce', this.cur, onTable ? 0.6 : 0.22, onTable ? 0.94 : 1.9);
      if (this.state === 'rally') {
        const side: Side = l.x < 0 ? -1 : 1;
        if (!onTable) this.lost();
        else if (side === this.hitter) {
          if (this.serving) this.serving = false;
          else this.point(-side as Side, side < 0 ? 'Net! It fell on your side' : 'Into their net: your point');
        } else if (this.serving) this.point(-this.hitter as Side, 'Fault serve');
        else if (++this.bounced > 1) this.point(this.hitter, this.hitter < 0 ? 'Two bounces: your point' : 'Two bounces: you were late');
      }
    }

    if (this.state === 'rally') {
      const to = -this.hitter as Side;
      const edge = to * PLANE;
      if (this.bounced === 1 && (was.x - edge) * to < 0 && (l.x - edge) * to >= 0) {
        const k = (edge - was.x) / Math.max(1e-6, Math.abs(l.x - was.x)) * Math.sign(l.x - was.x || 1);
        was.lerp(l, THREE.MathUtils.clamp(k, 0, 1));
        const bat = this.bats[to < 0 ? 0 : 1];
        const off = was.z - bat.s;
        if (Math.abs(off) < REACH && was.y > -0.15) {
          this.strike(to, was, off);
          return;
        }
      }
      if (l.y < -0.12 || Math.abs(l.x) > 3.2) this.lost();
      this.still = Math.hypot(v.x, v.y, v.z) < 0.35 ? this.still + dt : 0;
      if (this.still > 0.6) this.lost();
    }
    this.lastV.set(v.x, v.y, v.z);
  }

  private moveBats(dt: number): void {
    const inp = this.session.game.input;
    const [me, op] = this.bats;
    const s0 = me.s;
    // the player's bat
    if (this.autopilot) {
      const p = this.predict(-1);
      this.want = this.autopilot === 'win' ? (p ?? 0) + (p === null ? 0 : this.wobble()) : 0.9;
    } else {
      const s = this.session;
      if (s.pointerMoved) {
        this.want = s.pointer * 1.35;
        s.pointerMoved = false;
      }
      if (!s.touch) this.want += inp.moveX * 2.6 * dt;
    }
    this.want = THREE.MathUtils.clamp(this.want, -0.95, 0.95);
    me.s += THREE.MathUtils.clamp(this.want - me.s, -4.6 * dt, 4.6 * dt);
    me.vs += ((me.s - s0) / dt - me.vs) * 0.3;
    // the opponent follows the ball at a human pace, and not quite exactly
    const p = this.predict(1);
    const goal = p === null ? 0 : p + this.miss;
    const o0 = op.s;
    op.s += THREE.MathUtils.clamp((goal - op.s) * 9 * dt, -1.75 * dt, 1.75 * dt);
    op.vs = (op.s - o0) / dt;
    for (const [i, b] of this.bats.entries()) {
      const side = i ? 1 : -1;
      let h = 0.2;
      if (this.ball && this.state === 'rally' && this.hitter !== side) h = THREE.MathUtils.clamp(this.toLocal(this.ball.translation(), _t).y, 0.06, 0.45);
      b.h += (h - b.h) * Math.min(1, dt * 12);
      b.swing = Math.max(0, b.swing - dt * 4.5);
      const lunge = Math.sin(b.swing * Math.PI) * 0.16;
      this.at(side * (PLANE + 0.03 - lunge), b.h, b.s, _w);
      b.body?.setNextKinematicTranslation(_w);
    }
  }

  private wobble(): number {
    if (this.hitter > 0 && this.bounced === 0 && this.still === 0 && this.aimS === 0) this.aimS = (Math.random() - 0.5) * 0.26;
    if (this.hitter < 0) this.aimS = 0;
    return this.aimS;
  }

  /** where (sideways) the ball will cross a bat's plane, if it is on its way there */
  private predict(side: Side): number | null {
    if (!this.ball || this.state !== 'rally' || this.hitter === side) return null;
    const l = this.toLocal(this.ball.translation(), _t);
    const v = this.ball.linvel();
    const vu = v.x * this.u.x + v.z * this.u.z;
    const vs = v.x * this.s.x + v.z * this.s.z;
    if (vu * side < 0.2) return null;
    return THREE.MathUtils.clamp(l.z + (vs * (side * PLANE - l.x)) / vu, -1, 1);
  }

  tap(): void {
    if (this.state === 'serve' && this.server < 0) this.serve(-1);
    else if (this.state === 'over') this.reset();
  }

  frame(dt: number): void {
    const g = this.session.game;
    const inp = g.input;
    if (inp.pointerLocked && !this.autopilot) this.want += inp.lookX * 0.75;
    if (this.state === 'serve') {
      if (this.server > 0 && (this.timer -= dt) <= 0) this.serve(1);
      else if (this.server < 0 && this.autopilot && (this.timer += dt) > 0.4) this.serve(-1);
    } else if (this.state === 'dead' && (this.timer -= dt) <= 0) {
      this.message = '';
      this.nextServe();
    } else if (this.state === 'over') {
      if ((this.timer -= dt) <= 0) this.dropBall();
    }
    const msg = this.state === 'serve' ? (this.server < 0 ? `${this.message || 'Your serve'}. ${this.session.touch ? 'Tap' : 'Press Space or click'} to serve` : 'Their serve: get ready') : this.message;
    this.session.panel.text(`Table ${this.table}, first to ${WIN}`, `You ${this.score.me} : ${this.score.opp} Them`, msg);
    this.draw(dt);
  }

  private draw(dt: number): void {
    const g = this.session.game;
    if (g.player.avatar) g.player.avatar.root.visible = false;
    const on = !!this.ball || (this.state === 'serve');
    this.ballMesh.visible = this.shadow.visible = on;
    if (this.ball) {
      const t = this.ball.translation();
      _w.set(t.x, t.y, t.z);
      this.ballMesh.position.lerpVectors(this.cur, _w, g.alpha);
    } else if (this.state === 'serve') {
      const bat = this.bats[this.server < 0 ? 0 : 1];
      this.at(this.server * 1.46, 0.3, bat.s, this.ballMesh.position);
    }
    const l = this.toLocal(this.ballMesh.position, _t);
    const over = Math.abs(l.x) < 1.37 && Math.abs(l.z) < 0.7625 && l.y > 0;
    this.at(l.x, over ? 0.006 : -0.75, l.z, this.shadow.position);
    this.shadow.scale.setScalar(over ? 0.75 + Math.min(1, l.y * 1.2) : 1.5);
    for (const [i, b] of this.bats.entries()) {
      const side = i ? 1 : -1;
      const lunge = Math.sin(b.swing * Math.PI) * 0.16;
      this.at(side * (PLANE + 0.03 - lunge), b.h, b.s, b.mesh.position);
      const yaw = Math.atan2(this.u.x, this.u.z) + (side > 0 ? Math.PI : 0);
      b.mesh.rotation.set(-0.12 - lunge * 1.6, yaw, 0.35 - b.s * 0.35, 'YXZ');
    }
    const a = this.opp;
    if (a) {
      const bat = this.bats[1];
      const was = this.oppS;
      this.oppS += (bat.s - this.oppS) * (1 - Math.exp(-dt * 7));
      // facing the player, so the right hand is on the player's left
      this.at(PLANE + 0.62, 0, this.oppS + 0.3, a.root.position);
      a.root.position.y = this.exit.y - 0.02;
      a.root.rotation.y = Math.atan2(-this.u.x, -this.u.z);
      a.setLocomotion(Math.min(1.4, Math.abs(this.oppS - was) / Math.max(dt, 1e-3)), dt);
      a.update(dt);
      _w.set(0, -0.15, 0).applyQuaternion(bat.mesh.quaternion).add(bat.mesh.position);
      reach(a, _w);
    }
  }

  camera(cam: THREE.PerspectiveCamera, dt: number): void {
    const k = this.bats[0].s;
    this.at(-2.95, 0.92, k * 0.42, _w);
    if (cam.position.distanceToSquared(_w) > 9) cam.position.copy(_w);
    else cam.position.lerp(_w, 1 - Math.exp(-dt * 9));
    cam.lookAt(this.at(0.55, 0.08, k * 0.2, _w));
    if (cam.fov !== 52) {
      cam.fov = 52;
      cam.updateProjectionMatrix();
    }
  }

  stop(): void {
    this.dropBall();
    for (const b of this.bats) {
      if (b.body) this.session.game.physics.world.removeRigidBody(b.body);
      b.body = null;
    }
    this.group.visible = false;
    this.state = 'over';
  }

  /** hall-independent check used by the tests: ball position relative to the table */
  ballLocal(): { along: number; height: number; side: number } | null {
    if (!this.ball) return null;
    const l = this.toLocal(this.ball.translation(), new THREE.Vector3());
    return { along: l.x, height: l.y, side: l.z };
  }
}

const _t = new THREE.Vector3();
const _w = new THREE.Vector3();
