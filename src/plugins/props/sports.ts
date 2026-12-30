import { Vector3 } from 'three';
import type { Game } from '../../core/game';
import { G_DYNAMIC, G_SENSOR, groups, RAPIER } from '../../physics/physics';
import type { GroundsApi } from '../grounds.plugin';
import type { Prop } from './kinds';

export function sound(g: Game, a: Prop, name: string, volume = 1, pitch = 1) {
  const { x, y, z } = a.pos;
  g.events.emitAny('sfx', { name, x, y, z, volume, pitch });
}

export function tilt(a: Prop) {
  return 2 * (a.rot.x * a.rot.x + a.rot.z * a.rot.z);
}

export class Sports {
  readonly scores = { goals: 0, baskets: 0, threes: 0, wickets: 0, keepups: 0 };
  readonly best;
  private readonly crossing = new Vector3();
  private readonly goals: RAPIER.Collider[] = [];
  private readonly hoops: RAPIER.Collider[] = [];
  constructor(
    private g: Game,
    readonly grounds?: GroundsApi,
  ) {
    this.best = g.save.get('props.best', { goal: 0, basket: 0, wicket: 0, juggle: 0 });
    if (!grounds) return;
    const sensor = (d: RAPIER.ColliderDesc) =>
      g.physics.world.createCollider(d.setSensor(true).setCollisionGroups(groups(G_SENSOR, G_DYNAMIC)), g.physics.fixed);
    for (const h of grounds.hoops) this.hoops.push(sensor(RAPIER.ColliderDesc.cylinder(0.026, h.r).setTranslation(h.x, h.y, h.z)));
    for (const t of grounds.goals) {
      const yaw = Math.atan2(t.ox, t.oz);
      // Ground under the line can be slightly lower than the post foundations.
      this.goals.push(
        sensor(
          RAPIER.ColliderDesc.cuboid(t.halfW, t.height / 2 + 0.3, 0.03)
            .setTranslation(t.x + 0.11 * t.ox, t.y + t.height / 2 - 0.3, t.z + 0.11 * t.oz)
            .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }),
        ),
      );
    }
  }
  private award(key: keyof typeof this.best, value: number, title: string, text: string, place: string) {
    this.g.events.emit('toast', { text, kind: 'place', ms: 2100 });
    if (value <= this.best[key]) return;
    const first = !this.best[key];
    this.best[key] = value;
    this.g.save.set('props.best', this.best);
    if (first) this.g.events.emitAny('keepsake', { id: 'props:' + key, title, text, place });
  }
  touch(a: Prop) {
    a.shot.copy(a.pos);
    a.scored = false;
    if (a.kind !== 'football' || ++a.touches < 2) return;
    this.scores.keepups = Math.max(this.scores.keepups, a.touches);
    this.award('juggle', a.touches, 'Keep-ups', a.touches + ' keep-ups!', this.g.places.current?.id ?? 'football_ground');
  }
  wicket(a: Prop) {
    if (a.scored || !a.bowled || tilt(a) < 0.3) return;
    a.scored = true;
    a.returnIn = 5;
    sound(this.g, a, 'thud', 0.95, 1.65);
    this.award('wicket', ++this.scores.wickets, 'Clean bowled!', 'Bowled!  •  ' + this.scores.wickets + ' out', 'cricket_ground');
  }
  // A sensor overlap alone would count shots going the wrong way and miss
  // fast ones. Test the exact crossing point between successive physics poses.
  check(a: Prop) {
    if (a.scored || !this.grounds) return;
    const p = a.prev,
      q = a.pos,
      c = this.crossing;
    if (a.kind === 'football') {
      for (let i = 0; i < this.goals.length; i++) {
        const t = this.grounds.goals[i];
        const before = (p.x - t.x) * t.ox + (p.z - t.z) * t.oz - a.spec.r;
        const after = (q.x - t.x) * t.ox + (q.z - t.z) * t.oz - a.spec.r;
        if (before >= 0 || after < 0) continue;
        c.lerpVectors(p, q, before / (before - after));
        if (
          !this.goals[i].containsPoint(c) ||
          c.y > t.y + t.height - a.spec.r ||
          Math.abs((c.x - t.x) * t.oz - (c.z - t.z) * t.ox) > t.halfW - a.spec.r
        )
          continue;
        a.scored = true;
        a.returnIn = 3;
        this.scores.goals++;
        const d = Math.hypot(a.shot.x - t.x, a.shot.z - t.z);
        sound(this.g, a, 'goal');
        sound(this.g, a, 'whistle', 0.72);
        this.award('goal', d, 'Pehla goal', 'GOAL!  •  ' + d.toFixed(1) + ' m', 'football_ground');
        return;
      }
    } else if (a.kind === 'basketball' && p.y > q.y) {
      for (let i = 0; i < this.hoops.length; i++) {
        const h = this.grounds.hoops[i];
        if (p.y <= h.y || q.y > h.y) continue;
        c.lerpVectors(p, q, (p.y - h.y) / (p.y - q.y));
        if (!this.hoops[i].containsPoint(c) || Math.hypot(c.x - h.x, c.z - h.z) > h.r - a.spec.r + 0.008) continue;
        a.scored = true;
        this.scores.baskets++;
        const dx = a.shot.x - h.x,
          dz = a.shot.z - h.z,
          d = Math.hypot(dx, dz);
        const three = d > 6.75 || Math.abs(dx * h.nz - dz * h.nx) > 6.6;
        if (three) this.scores.threes++;
        this.grounds.twitchNet(h.id);
        sound(this.g, a, 'hoop');
        sound(this.g, a, h.chain ? 'chain' : 'swish', 0.8);
        this.award(
          'basket',
          d,
          'Pehli basket',
          (three ? '3 pointer!' : 'Basket!') + '  •  ' + d.toFixed(1) + ' m',
          h.chain ? 'basketball_old' : 'basketball_new',
        );
        return;
      }
    }
  }
}
