// Decides what the sky does next. Goa pattern: clear spells, clouds that build for half a minute and burst,
// long grey drizzle, and washed clear evenings. Stays out of the way when the URL pins the weather or clock.
import type { Game } from '../../core/game';
import type { WeatherKind } from '../../world/sky';

export type WeatherMode = 'auto' | 'clear' | 'monsoon';
type Beat = [WeatherKind, number, number]; // kind, shortest and longest stay in seconds

/** the first value for each spell is its weight in `auto`, the second in `monsoon` */
const SPELLS: { w: [number, number]; when?: (h: number) => boolean; beats: Beat[] }[] = [
  // sudden heavy burst, then washed and bright
  { w: [4, 5], beats: [['cloudy', 14, 26], ['storm', 45, 85], ['rain', 15, 35], ['clear', 110, 200]] },
  { w: [3, 3], beats: [['overcast', 12, 24], ['rain', 50, 100], ['cloudy', 60, 110]] },
  // long grey spell
  { w: [1.6, 4], beats: [['overcast', 60, 130], ['rain', 70, 150], ['overcast', 40, 80], ['rain', 40, 90], ['cloudy', 50, 90]] },
  // evening: a short shower and a clean gold sky
  { w: [5, 6], when: (h) => h > 15.4 && h < 17.7, beats: [['rain', 40, 60], ['clear', 170, 260]] },
  // night storm
  { w: [2, 4], when: (h) => h > 20 || h < 3, beats: [['overcast', 20, 40], ['storm', 60, 120], ['rain', 40, 80], ['cloudy', 80, 140]] },
  // dry spell
  { w: [4, 0.8], beats: [['clear', 100, 190], ['cloudy', 50, 110]] },
  // early fog in the valley
  { w: [2, 1], when: (h) => h > 4.8 && h < 6.6, beats: [['fog', 40, 70], ['clear', 120, 200]] },
];

const START = ['Baarish aa gayi. Chhata laye ho?', 'Phir se baarish. Goa hai, aadat daal lo.', 'Badal phir baras pade. Covered walkway zindabad!'];
const BURST = ['Aasmaan phat gaya! Bhaago, chhat dhoondo.', 'Toofani baarish! Notes bag ke andar?'];
const STOP = ['Baarish ruk gayi. Mitti ki khushboo aa rahi hai?', 'Sab dhul gaya. Ab chai banti hai.'];

export class Director {
  mode: WeatherMode;
  /** true when ?w= or ?freeze= pins the weather */
  readonly pinned: boolean;
  private spell: Beat[] = [];
  private beat = 0;
  private left = 0;
  private told: { start: number; burst: number; stop: number; bow: number };
  private openRain = 0;
  private warned = false;
  private raining = false;

  constructor(private game: Game) {
    this.pinned = game.url.has('w') || game.url.has('freeze');
    this.mode = this.read();
    this.told = game.save.get('weatherTold', { start: 0, burst: 0, stop: 0, bow: 0 });
    // the core changes the weather by itself unless told not to
    game.env.setAutoWeather(false);
    if (this.pinned) return;
    if (this.mode === 'clear') this.set('clear');
    else {
      // a calm start, then the first shower comes early enough to be met
      const first = this.mode === 'monsoon' ? 25 : 95;
      this.spell = [['clear', first, first + 45], ['cloudy', 16, 26], ['rain', 55, 80], ['clear', 120, 180]];
      this.beat = -1;
      this.left = 0;
    }
    game.events.on('pause', ({ paused }) => {
      if (!paused) this.setMode(this.read());
    });
  }

  private read(): WeatherMode {
    const m = this.game.save.get<string>('weatherMode', 'auto');
    return m === 'clear' || m === 'monsoon' ? m : 'auto';
  }

  setMode(m: WeatherMode): void {
    if (m === this.mode) return;
    this.mode = m;
    this.game.save.set('weatherMode', m);
    if (this.pinned) return;
    this.spell = [];
    this.beat = 0;
    this.left = 0;
    if (m === 'clear') this.set('clear');
    else if (m === 'monsoon') {
      this.spell = SPELLS[0].beats;
      this.beat = -1;
    }
  }

  private set(k: WeatherKind): void {
    this.game.env.setWeather(k);
  }

  private next(): void {
    this.beat++;
    if (this.beat >= this.spell.length) {
      this.beat = 0;
      const col = this.mode === 'monsoon' ? 1 : 0;
      const h = this.game.env.hours;
      let sum = 0;
      for (const s of SPELLS) if (!s.when || s.when(h)) sum += s.w[col];
      let r = Math.random() * sum;
      for (const s of SPELLS) {
        if (s.when && !s.when(h)) continue;
        this.spell = s.beats;
        r -= s.w[col];
        if (r <= 0) break;
      }
    }
    const b = this.spell[this.beat];
    this.left = b[1] + Math.random() * (b[2] - b[1]);
    if (this.game.env.weather !== b[0]) this.set(b[0]);
  }

  private say(kind: 'start' | 'burst' | 'stop', lines: string[], most: number): void {
    const n = this.told[kind];
    if (this.pinned || n >= most) return;
    this.told[kind] = n + 1;
    this.game.save.set('weatherTold', this.told);
    this.game.events.emit('toast', { text: lines[n % lines.length], kind: 'info', ms: 4200 });
  }

  rainbow(): void {
    if (this.told.bow >= 2) return;
    this.told.bow++;
    this.game.save.set('weatherTold', this.told);
    this.game.events.emit('toast', { text: 'Indradhanush! Photo toh banti hai.', kind: 'info', ms: 4600 });
  }

  update(dt: number, sheltered: boolean): void {
    const g = this.game;
    const e = g.env;
    if (!this.pinned && this.mode !== 'clear') {
      this.left -= dt;
      if (this.left <= 0) this.next();
    }

    if (!this.raining && e.rain > 0.12) {
      this.raining = true;
      g.events.emitAny('sfx', { name: 'rain_start', volume: e.weather === 'storm' ? 1 : 0.7 });
      if (e.weather === 'storm') this.say('burst', BURST, 2);
      else this.say('start', START, 3);
    } else if (this.raining && e.rain < 0.07) {
      this.raining = false;
      g.events.emitAny('sfx', { name: 'rain_stop', volume: 0.7 });
      this.say('stop', STOP, 2);
    }

    // one gentle hint for someone who keeps walking in the open
    if (this.warned) return;
    if (e.rain > 0.3 && !sheltered && e.indoor < 0.3) this.openRain += dt;
    else this.openRain = Math.max(0, this.openRain - dt * 2);
    if (this.openRain > 28) {
      this.warned = true;
      g.events.emit('toast', { text: 'Poore bheeg gaye! Paas ke covered walkway mein aa jao.', kind: 'info', ms: 4600 });
    }
  }
}
