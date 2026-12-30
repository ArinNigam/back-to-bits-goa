import type { Game } from '../../core/game';
import { gendered } from '../../core/gender';
import { Lines, timeKey, type FriendData } from '../npc/lines';

export interface Contact extends FriendData {
  status: string[]; // late, morning, noon, evening, night
  coming: string;
  skin: number;
}

const jokes = {
  sprint: ['Arre race kab shuru hui?', 'Ruk, meri chappal nikal gayi!', 'Mess band ho raha hai kya?'],
  jump: ['High jump ke trials hain kya?', 'Seedha chalne ka bhi option hai, bhai.'],
  still: ['Yahin degree leke jayenge kya?', 'Tu bhi kisi ka wait kar raha hai?', 'Bench dhoondhein?'],
  lt: ['Kal ka tut aaj hi kar lein?', 'Compre mein yeh aayega? Har class ka last sawaal.', 'Peechhe se attendance lag jayegi?'],
  football_ground: ['Goalpost ke liye do bags kaafi the, yaad hai?', 'Tu keeper ban, main penalty maarun?'],
  late: ['Gyaarah baj gaye. Night canteen chalein?', 'ANC ka dosa share karein?', 'Kal ki aath baje wali class toh gayi.'],
};

export class Banter {
  private jumpAt = -100;
  private hopping = -100;
  private still = 0;
  private sprint = 0;
  private last = '';
  private pool: Lines;

  constructor(private game: Game, lines: Lines) {
    this.pool = new Lines(lines.data);
    game.events.on('jump', () => {
      if (game.elapsed - this.jumpAt < 4) this.hopping = game.elapsed;
      this.jumpAt = game.elapsed;
    });
  }

  tick(dt: number) {
    const speed = this.game.player.speed;
    this.still = speed < 0.25 ? this.still + dt : 0;
    this.sprint = speed > 4 ? this.sprint + dt : 0;
  }

  line(f: Contact, action: 'talk' | 'arrive' | 'bye' | 'answer' = 'talk'): string {
    const g = this.game, d = this.pool.data.friend, h = g.env.hours;
    const p = g.player.body.position;
    const here = g.places.current ?? g.places.nearest(p.x, p.z, 34);
    const id = here?.id ?? '';
    const local = /^d?lt\d/.test(id) ? jokes.lt : id === 'football_ground' ? jokes.football_ground :
      d.place[id] ?? d.place[here?.category ?? ''];
    let choices: string[] | undefined;
    if (action === 'answer') choices = f.answer;
    else if (action !== 'talk') choices = d[action];
    else if (g.elapsed - this.hopping < 8) choices = jokes.jump;
    else if (this.sprint > 1) choices = jokes.sprint;
    else if (g.env.rain > 0.25 && !g.heroes.currentZone && Math.random() < .75) choices = d.rain;
    else if ((h >= 23 || h < 2.5) && Math.random() < .78) choices = jokes.late;
    else if (this.still > 20 && Math.random() < .5) choices = jokes.still;
    else if (local && (f.likes.includes(id) || Math.random() < .75)) choices = local;
    else choices = Math.random() < .45 ? d.time[timeKey(h)] : f.idle;
    let line = this.pool.from(choices?.length ? choices : d.idle);
    if (line === this.last) line = this.pool.from(action === 'talk' ? d.idle : d[action]);
    this.last = line;
    // shared lines carry both verb forms ("aa {raha|rahi} hoon"): this friend's own
    return gendered(line, f.sex === 'f');
  }
}
