// game.service<Friends>('friends') offers contacts, call(id), wait(id), follow(id), sendHome(id),
// get(id) and following(). Both queries return live Buddy records (id, name, position, state,
// npc), singly or as an array. Food, shops and mess can read these without importing this file.
// game.service<Phone>('phone') offers open(), close(), toggle() and isOpen.
// callFriend starts a call. phone and friendArrived announce changes. No permanent save.
import type { Game } from '../core/game';
import type { NavGraph } from './nav/graph';
import type { NpcService } from './npc/types';
import type { Lines } from './npc/lines';
import { Banter, type Contact } from './friends/banter';
import { Buddy, Walk } from './friends/walk';
import { Phone } from './friends/phone';

export const order = 70;
const sessionKey = 'bgr:wingmates';

export class Friends {
  readonly contacts: Contact[];
  readonly phone: Phone;
  private party = new Map<string, Buddy>();
  private walk: Walk;
  private chat: Banter;
  private quietUntil = 0;
  private pending: Contact[] = [];
  private moments = new Set<string>();
  private callAt = 0;
  private restoreAt = .4;
  calling: Contact | null = null;
  answer = '';
  cost = 0;

  constructor(private game: Game, private people: NpcService & { lines: Lines }, nav: NavGraph) {
    this.contacts = people.lines.data.friends as Contact[];
    this.chat = new Banter(game, people.lines);
    this.walk = new Walk(game, nav, people);
    this.phone = new Phone(game, this);
    try {
      const ids: string[] = JSON.parse(sessionStorage.getItem(sessionKey) ?? '[]');
      this.pending = this.contacts.filter(f => ids.includes(f.id)).slice(0, 3);
    } catch { /* storage disabled */ }
    game.events.on('callFriend', ({ id }) => {
      const f = this.available(id);
      if (!f) return;
      this.calling = f;
      this.callAt = game.elapsed;
      this.answer = '';
      this.phone.showCall(f);
    });
    game.events.on('say', ({ who }) => {
      // Include speech triggered by food, shops and mess in our cooldown.
      for (const b of this.party.values()) {
        if (who !== b.name) continue;
        b.nextLine = game.elapsed + 25 + 15 * Math.random();
        this.quietUntil = game.elapsed + 10;
      }
    });
    game.events.onAny('mess', ({ phase, place }) => {
      if (phase !== 'done') return;
      const f = this.following()[0];
      if (f) this.moment('meal', 'Ek hi table', f.name + ' ke saath mess ki thali. Aur phir chai.', place);
    });
  }

  private moment(id: string, title: string, text: string, place = this.game.places.current?.id) {
    if (this.moments.has(id)) return;
    this.moments.add(id);
    const p = this.game.player.body.position;
    this.game.events.emitAny('keepsake', { id: 'friends:' + id, title, text, place: place ?? this.game.places.nearest(p.x, p.z)?.id });
  }

  private save() {
    const ids = this.pending.map(f => f.id);
    for (const b of this.party.values()) if (b.state !== 'leaving') ids.push(b.id);
    try { sessionStorage.setItem(sessionKey, JSON.stringify(ids)); } catch { /* private browsing */ }
  }

  get(id: string) { return this.party.get(id); }

  following() {
    const p = this.game.player.body.position;
    return [...this.party.values()].filter(b => b.state === 'following' && b.position.distanceToSquared(p) < 100);
  }

  get count() {
    let count = this.pending.length;
    for (const b of this.party.values()) if (b.state !== 'leaving') count++;
    return count;
  }

  private available(id: string) {
    if (this.calling || this.count >= 3 || this.party.has(id) || this.pending.some(f => f.id === id)) return;
    return this.contacts.find(f => f.id === id);
  }

  call(id: string) {
    if (!this.available(id)) return false;
    this.game.events.emit('callFriend', { id });
    return true;
  }

  wait(id: string) {
    const b = this.get(id);
    if (!b || b.state !== 'following') return;
    b.state = 'waiting';
    b.npc.stop();
    b.npc.say('Theek hai, yahin milte hain.');
    this.save();
  }

  follow(id: string) {
    const b = this.get(id);
    if (!b || b.state === 'leaving') return;
    if (b.state === 'waiting') {
      b.state = b.position.distanceTo(this.game.player.body.position) < 4 ? 'following' : 'coming';
      b.checkAt = 0;
      b.routed = false;
    }
    if (b.state === 'following') b.npc.say('Chal, chalte hain!');
    this.save();
  }

  sendHome(id: string) {
    const b = this.get(id);
    if (!b || b.state === 'leaving') return;
    if (b.position.distanceToSquared(this.game.player.body.position) < 81) b.npc.say(this.chat.line(b.data, 'bye'));
    this.walk.depart(b);
    this.game.interact.remove('friend:' + id);
    this.game.events.emitAny('marker', { id: 'friend:' + id, remove: true });
    this.save();
  }

  private join(f: Contact) {
    const b = this.walk.spawn(f);
    if (!b) return false;
    this.party.set(f.id, b);
    this.game.events.emitAny('marker', { id: 'friend:' + f.id, label: f.name, position: b.position, color: '#f4b13e', kind: 'friend' });
    // NPC's default talk handler pins the walker for 3.4s, including after a menu
    // closes. Use a live prompt so a buddy can always yield to the player.
    this.game.interact.add({
      id: 'friend:' + f.id, position: b.position, radius: 2.25, maxDy: 1.65,
      label: f.name + ' · Talk', priority: -.04,
      enabled: () => (b.state === 'following' && this.game.player.speed < .4) || b.state === 'waiting',
      onUse: () => {
        const line = this.chat.line(f);
        b.npc.say(line);
        this.phone.talk(b, line);
      },
    });
    return true;
  }

  update(dt: number) {
    const g = this.game, now = g.elapsed;
    const start = performance.now();
    this.phone.update();
    if (this.pending.length && now > this.restoreAt) {
      this.restoreAt = now + 1.25;
      if (this.join(this.pending[0])) this.pending.shift();
    }
    const f = this.calling;
    if (f) {
      const elapsed = now - this.callAt;
      if (elapsed >= 2.27 && !this.answer) {
        if (this.join(f)) {
          this.answer = this.chat.line(f, 'answer');
          this.get(f.id)!.npc.setPhone(1);
          this.save();
          this.moment('first', 'Pehla phone', f.name + ' ko bas ek call kiya, aur plan ban gaya.');
        } else this.answer = 'Signal gaya. Thoda aage se try kar!';
        g.events.emit('say', { who: f.name, text: this.answer, ms: 2700 });
        this.phone.showCall(f);
      }
      if (elapsed > 5.1) {
        this.get(f.id)?.npc.setPhone(0);
        this.calling = null;
        this.phone.finishCall();
      }
    }
    if (g.player.avatar) {
      const a = g.player.avatar;
      a.phone = Math.max(0, Math.min(1, a.phone + (this.calling ? 1 : -1) * dt * 5));
    }
    if (this.party.size) {
      this.walk.sample();
      this.chat.tick(dt);
      let slot = 0;
      for (const b of this.party.values()) {
        const result = this.walk.step(b, slot);
        if (b.state === 'following' || b.state === 'coming') slot++;
        if (result === 'remove') {
          this.people.remove(b.npc);
          this.party.delete(b.id);
          continue;
        }
        if (result === 'arrive') {
          b.state = 'following';
          b.npc.stop();
          b.npc.say(this.chat.line(b.data, 'arrive'));
          g.events.emit('friendArrived', { id: b.id });
        }
        if (b.state !== 'following' || b.position.distanceToSquared(g.player.body.position) > 64) continue;
        if (g.env.hours >= 2 && g.env.hours < 3 && g.player.speed > .8 && !g.heroes.currentZone && !this.moments.has('walk')) {
          this.moment('walk', '2 AM walk', b.name + ' aur main. Bas ek aur chakkar.');
        }
        if (now > b.nextLine && now > this.quietUntil && !g.input.uiCapture && !this.calling) {
          const text = this.chat.line(b.data);
          if (b.npc.speed > .8 || g.follow.firstPerson) g.events.emit('say', { who: b.name, text });
          else b.npc.say(text);
        }
      }
    }
    this.cost += (performance.now() - start - this.cost) * .04;
  }
}

export default function install(game: Game) {
  const people = game.service<NpcService & { lines: Lines }>('npc');
  const nav = game.service<NavGraph>('nav');
  if (!people || !nav) return;
  const friends = new Friends(game, people, nav);
  game.services.set('friends', friends);
  game.services.set('phone', friends.phone);
  game.add(friends);
}
