// Night-out: come back through the main gate after gate time (10:30 pm) and the guard has a word for you;
// reach the hostel that night and the wing has one too. Small and affectionate, nothing is taken away.
//
// The guard's own greetings live in the traffic plugin ("Curfew hai beta, ab bahar nahi." within a few metres
// of him, and a call back from the highway). The lines here are written as what he says next, once the player
// is back inside, so the two never repeat each other.
import type { Game } from '../../core/game';
import type { Store } from './store';

const GATE_TIME = 22.5;
const GUARD = [
  'Saadhe dus ke baad? Register mein naam likho... achha chhodo, aaj jaane diya.',
  'Itni raat ko kahan se, beta? Chappal mein ret hai, Bogmalo hi gaye hoge. Jao, so jao.',
  'Aaj phir late? Ghar pe pata hai? Chalo, seedha hostel. Kal time se.',
  'Raat ko highway pe sambhal ke aaya karo. Andar aao, darwaza band kar raha hoon.',
];
const GUARD_REGULAR = 'Tum phir? Tumhara naam toh ab register ko bhi yaad ho gaya hai.';
const WING = [
  'Aa gaye saheb? Guard ne register bharwaya ya aise hi chhod diya?',
  'Shh... dheere. Warden ka round abhi-abhi gaya hai. Chupchaap room mein.',
  'Itni raat ko? Kuch khaane ko laaye ho toh andar aao, warna so jao.',
  'Wing mein sabko pata hai tum bahar the. Kal mess mein poori kahani chahiye.',
];

function late(h: number): boolean {
  return h >= GATE_TIME || h < 5;
}

export class NightOut {
  /** the player is beyond the gate, on the highway side */
  private out = false;
  /** came in late tonight and the hostel has not spoken yet */
  private pending = false;
  private wait = -1;
  private poll = 0;

  constructor(
    private game: Game,
    private store: Store,
  ) {}

  private guardSpot(): { x: number; y: number; z: number } {
    const m = this.game.heroes.marker('main_gate', 'npc', 'guard_gate');
    return m ? { x: m.position.x, y: m.position.y + 1.86, z: m.position.z } : { x: -246, y: 85.1, z: 406.2 };
  }

  /** `busy` = a challenge is running (it sets the clock itself, so nothing here should fire). */
  update(dt: number, busy: boolean): void {
    const g = this.game;
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0) this.guardSpeaks();
    }
    this.poll -= dt;
    if (this.poll > 0) return;
    this.poll = 0.2;
    if (busy) {
      this.out = false;
      return;
    }
    const p = g.player.body.position;
    const h = g.env.hours;
    const atGate = p.x > -355 && p.x < -162;
    if (atGate && p.z > 412) this.out = true;
    else if (this.out && p.z < 397) {
      this.out = false;
      if (atGate && late(h)) this.wait = 2.8;
    } else if (!atGate) this.out = false;
    if (this.pending) {
      if (h >= 7 && h < GATE_TIME) this.pending = false;
      else if (g.heroes.currentZone?.startsWith('ah_hostel')) {
        this.pending = false;
        const n = this.store.data.lateNights;
        g.events.emit('say', { who: 'Wingie', text: WING[(n - 1 + WING.length) % WING.length], ms: 4200 });
      }
    }
  }

  private guardSpeaks(): void {
    const g = this.game;
    const n = this.store.data.lateNights++;
    this.store.save();
    this.pending = true;
    const text = n >= 4 && n % 3 === 1 ? GUARD_REGULAR : GUARD[n % GUARD.length];
    g.events.emit('say', { who: 'Guard', text, ...this.guardSpot(), ms: 4600 });
    if (n === 0) g.events.emitAny('keepsake', { id: 'modes:nightout', title: 'Night-out', text: 'Gate time ke baad laute. Guard ne ghoora, register khula hi reh gaya.', place: 'main_gate' });
  }
}
