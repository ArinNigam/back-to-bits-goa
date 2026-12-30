import { beds } from './catalog';
import { clamp, Loop, Mixer } from './mixer';

export interface Plane { active?: boolean; x: number; y: number; z: number }
export class Conditions {
  hours = 12;
  wind = .25;
  rain = 0;
  wetness = 0;
  indoor = 0;
  hall = false;
  roof = false;
  palms = 0;
  trees = false;
  food = false;
  crowd = 0;
  x = 0;
  y = 75;
  z = 0;
  plane?: Plane;
  music: 'off' | 'photo' | 'title' = 'off';
}

export class Scape {
  private layers: Record<string, Loop> = {};
  private bird = 0;
  private special = 0;
  private dog = 26 + Math.random() * 40;
  private ship = 76 + Math.random() * 170;
  private lastDistance = 0;
  private lastTime = 0;

  constructor(private m: Mixer) {
    for (const name of Object.keys(beds)) {
      const bus = name === 'score' ? m.music : name === 'room' || name === 'gutter' ? m.ambience : m.outside;
      this.layers[name] = new Loop(m.context, m.bank, 'bed/' + name, bus, name === 'aircraft');
    }
    this.layers.crowd = new Loop(m.context, m.bank, 'loop/chatter', m.voices);
  }

  stop() {
    for (const layer of Object.values(this.layers)) layer.stop();
    this.m.interior(0, false);
  }

  private call(s: Conditions, name: string, distance: number, level: number) {
    const angle = Math.random() * Math.PI * 2;
    this.m.play(name, {
      x: s.x + distance * Math.cos(angle), y: s.y + (name === 'frog' ? 0 : 4),
      z: s.z + distance * Math.sin(angle), pitch: .83 + Math.random() * .31, volume: level,
    });
  }

  // Slow control rate. Web Audio interpolates levels and pitch between changes.
  mix(s: Conditions) {
    const b = this.layers, now = this.m.context.currentTime;
    const h = s.hours, rain = clamp(s.rain), indoor = clamp(s.indoor);
    const day = clamp((h - 5.5) * 1.28) * clamp((19.25 - h) * 1.35);
    const night = 1 - day;
    const dawn = clamp((h - 5.5) * 1.4) * clamp((8.7 - h) * .64);
    const dusk = clamp((h - 16.8) * .87) * clamp((19.3 - h) * 1.4);
    const gust = .9 + .1 * Math.sin(now * .47) + .062 * Math.sin(now * .88);
    this.m.interior(indoor, s.hall);
    if (s.music === 'off') b.score.stop(.21);
    else b.score.setVolume(s.music === 'photo' ? .135 : .18, .46);
    b.leaves.setVolume((.073 + .123 * s.wind) * gust * (1 - .52 * night) * (1 - .55 * indoor));
    b.palms.setVolume(s.palms * (.032 + .127 * s.wind) * gust);
    b.insects.setVolume(night * (.064 - .041 * rain));
    b.room.setVolume(indoor * .059);
    const tin = s.roof ? 1 - indoor : 0;
    const open = (1 - tin * .78) * (1 - indoor * .49);
    const heavy = clamp((rain - .72) / .28), medium = clamp((rain - .23) / .43);
    b.mist.setVolume(open * clamp(4 * rain) * (1 - medium) * .103);
    b.shower.setVolume(open * medium * (1 - heavy) * .229);
    b.downpour.setVolume(open * heavy * .334);
    b.tin.setVolume(tin * Math.sqrt(rain) * .263);
    b.gutter.setVolume(s.wetness * (.065 * (1 - rain) + .074 * indoor + tin * .036));
    const highway = clamp(1 - Math.hypot(s.x + 243, s.z - 463) / 201);
    b.traffic.setVolume(highway * (.16 - .065 * night));
    if (this.m.paused) b.crowd.stop();
    else b.crowd.setVolume(.17 * s.crowd);

    const p = s.plane;
    if (!this.m.paused && p && p.active !== false && Number.isFinite(p.x + p.y + p.z)) {
      const d = Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z);
      b.aircraft.move(p.x, p.y, p.z);
      b.aircraft.setVolume(.27 * clamp(1 - d / 2150) / (1 + d / 652));
      if (this.lastDistance && now > this.lastTime) {
        const speed = (this.lastDistance - d) / (now - this.lastTime);
        b.aircraft.rate(1 + Math.max(-.142, Math.min(.142, speed / 610)));
      }
      this.lastDistance = d;
      this.lastTime = now;
    } else {
      this.lastDistance = 0;
      b.aircraft.stop(.15);
    }
    if (this.m.paused) return;
    if (now >= this.bird && day > .01) {
      this.call(s, 'bird_chirp', 8 + Math.random() * 22, day * (1 - .87 * rain) * (.47 + .45 * dawn + .28 * dusk));
      this.bird = now + (.86 + Math.random() * 3.47) * (1 + 1.7 * rain) / (1 + 1.95 * dawn + 1.27 * dusk);
    }
    if (now >= this.special) {
      if (night > .56 && s.wetness > .29) this.call(s, 'frog', 12 + Math.random() * 12, .67);
      else if (day > .19 && rain < .63) {
        if (s.food && Math.random() < .76) this.call(s, 'crow', 14, .65);
        else if ((s.trees || dusk > .28) && Math.random() < .72) this.call(s, 'parakeet', 12, .61);
        else if (h > 5.65 && h < 10.7) this.call(s, 'koel', 18, .73);
        else this.call(s, 'bird_chirp', 22, .61);
      }
      this.special = now + (4.1 + Math.random() * 8) / (1 + 1.43 * dusk + dawn);
    }
    if (now > this.dog) {
      this.call(s, 'bark', 35 + Math.random() * 39, .71);
      this.dog = now + 52 + Math.random() * 109;
    }
    if (now > this.ship) {
      this.call(s, 'ship', 54, .64);
      this.ship = now + 143 + Math.random() * 185;
    }
  }
}
