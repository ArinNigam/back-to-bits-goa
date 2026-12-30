// Sample-domain synthesis runs only in the bank worker. All time arguments are seconds.
const tau = 2 * Math.PI;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Tape {
  readonly data: Float32Array<ArrayBuffer>;
  constructor(readonly length: number, readonly rate: number) {
    this.data = new Float32Array(Math.round(length * rate));
  }

  // Two independent modulation terms: a frequency slide and periodic vibrato.
  tone(at: number, seconds: number, hz: number, level: number, end = hz,
       attack = .003, decay = 5, vibrato = 0, depth = 0, tremolo = 0) {
    const start = Math.round(at * this.rate), n = Math.round(seconds * this.rate);
    let phase = 0;
    for (let i = 0; i < n && start + i < this.data.length; i++) {
      const x = i / n, t = i / this.rate;
      phase += tau / this.rate * (hz + (end - hz) * x + depth * Math.sin(tau * vibrato * t));
      const env = Math.min(1, t / attack, (1 - x) * 8) * Math.exp(-decay * x);
      const pulse = tremolo ? .64 + .36 * Math.cos(tau * tremolo * t) : 1;
      this.data[start + i] += Math.sin(phase) * level * env * pulse;
    }
  }

  // Constant peak gain bandpass. Noise is compensated for bandwidth so bass
  // rumbles and treble textures can share the same envelope controls.
  noise(at: number, seconds: number, hz: number, q: number, level: number,
        attack = .003, decay = 5, pulse = 0) {
    const w = tau * Math.min(.44, hz / this.rate), a = Math.sin(w) / (2 * q);
    const b = a / (1 + a), c = 2 * Math.cos(w) / (1 + a), d = (a - 1) / (a + 1);
    const start = Math.round(at * this.rate), n = Math.round(seconds * this.rate);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const amplitude = level / Math.sqrt(b);
    for (let i = 0; i < n && start + i < this.data.length; i++) {
      const x = Math.random() * 2 - 1, u = i / n, t = i / this.rate;
      const y = b * (x - x2) + c * y1 + d * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      const env = Math.min(1, t / attack, (1 - u) * 9) * Math.exp(-decay * u);
      this.data[start + i] += y * amplitude * env * (pulse ? .72 + .28 * Math.sin(tau * t * pulse) : 1);
    }
  }

  ping(at: number, hz: number, length: number, gain: number, ratio = 2.02) {
    this.tone(at, length, hz, gain);
    this.tone(at, length * .68, hz * ratio, gain * .42);
    this.tone(at, length * .36, hz * 3.13, gain * .18);
    this.noise(at, .021, 3000, 1.1, gain * .22);
  }

  drops(at: number, span: number, count: number, level: number, tin = false) {
    for (let i = 0; i < count; i++) {
      const t = at + rand(0, span), f = rand(780, 3600), v = rand(.15, 1) * level;
      this.noise(t, rand(.016, .084), f, 1.3, v);
      if (tin) this.ping(t, f * .46, rand(.044, .16), v * .78, 1.64);
      else this.tone(t, .036, f * .45, v * .51, f);
    }
  }

  // Separate short vowel-like bursts; pitch, formants and syllable spacing
  // vary by speaker. There is no speech or recorded material.
  people(span: number, voices: number, cheering = false) {
    for (let j = 0; j < voices; j++) {
      const base = rand(100, 215) * (cheering ? 1.8 : 1);
      for (let t = rand(0, .35); t < span; t += rand(.18, .38) + (Math.random() < .18 ? .42 : 0)) {
        const hz = base * rand(.88, 1.16), len = rand(.14, .36), rise = rand(.87, cheering ? 1.48 : 1.12);
        const vowel = rand(360, 810), gain = rand(.28, .7);
        for (let k = 1; k <= 10; k++) {
          const formant = Math.exp(-(((hz * k - vowel) / 235) ** 2));
          this.tone(t, len, hz * k, gain * (.48 / k + formant * .6), hz * k * rise, .058, 1.4, 6, k * 2);
        }
        this.noise(t, len, 1460, 2, gain * .34, .04, 2);
      }
    }
  }

  // A crossfade into the prefix preserves both value and slope at the seam.
  finish(loop = false) {
    const a = this.data;
    let samples = a;
    if (loop) {
      const overlap = Math.round(this.rate * .18), n = a.length - overlap;
      for (let i = 0; i < overlap; i++) {
        const x = i / overlap * Math.PI / 2;
        a[n + i] = a[n + i] * Math.cos(x) + a[i] * Math.sin(x);
      }
      samples = a.slice(overlap);
    }
    let peak = 0, mean = 0, weight = 0;
    const fade = .004 * this.rate;
    // Measure after weighting the edges. A simple mean before the ramp
    // leaves measurable bias in short, low-frequency transients.
    for (let i = 0; i < samples.length; i++) {
      const edge = loop ? 1 : Math.min(1, i / fade, (samples.length - i - 1) / fade);
      mean += samples[i] * edge;
      weight += edge;
    }
    mean /= weight;
    for (let i = 0; i < samples.length; i++) {
      const edge = loop ? 1 : Math.min(1, i / fade, (samples.length - i - 1) / fade);
      samples[i] = (samples[i] - mean) * edge;
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    const scale = .68 / Math.max(.0001, peak);
    for (let i = 0; i < samples.length; i++) samples[i] *= scale;
    return samples;
  }
}

function step(b: Tape, name: string) {
  const wet = name.includes('wet'), surface = name.split('_').pop()!;
  const texture: Record<string, [number, number, number]> = {
    asphalt: [155, 2870, .69], paver: [202, 1880, .48], grass: [94, 720, .44],
    dirt: [124, 1320, .62], soil: [88, 480, .55], stone: [227, 3370, .39],
  };
  const [body, grain, mix] = texture[surface];
  const roll = rand(.056, .093);
  b.noise(0, .143, body, 1.1, 1.22);
  b.tone(.002, .126, body * 1.2, .61, body * .52);
  b.noise(roll, .16, body * 1.34, 1, .58, .012);
  b.noise(.007, .17, grain * rand(.9, 1.1), .85, mix, .006);
  b.noise(roll, .18, grain * .76, 1.3, mix * .78, .015);
  if (surface === 'stone' || surface === 'paver') b.ping(roll, body * 3.4, .132, .31);
  if (surface === 'dirt' || surface === 'grass') {
    for (let i = 0; i < 16; i++) b.noise(rand(.016, .19), .029, grain * rand(.7, 2), 1.8, .17);
  }
  if (wet) {
    b.noise(.036, .25, 1520, .8, .48, .024);
    b.drops(.05, .21, 19, .54);
  }
}

export function effect(b: Tape, name: string) {
  if (name.startsWith('step_')) return step(b, name);
  const f = rand(.96, 1.04), len = b.length;
  const hit = (hz: number, crack: number, t = 0) => {
    b.tone(t, .21, hz * 1.35, 1, hz * .46);
    b.noise(t, .17, hz, 1.43, .85);
    b.noise(t, .075, crack * f, 1, .64);
  };
  const chord = (...notes: number[]) => notes.forEach((hz, i) => b.ping(i * .117, hz, .72, 1 - i * .11));
  switch (name) {
    case 'ui_click': b.tone(0, .078, 930, 1, 530); b.noise(0, .03, 2020, 1, .33); break;
    case 'tick': b.tone(0, len, 630, .7); break;
    case 'ui_open': b.tone(0, .16, 355, 1, 590); b.tone(.061, .173, 706, .51, 774); break;
    case 'boundary': b.tone(0, .22, 338, 1, 183, .018, 2); b.tone(.08, .17, 163, .32); break;
    case 'pickup': b.ping(0, 659, .2, 1); b.ping(.075, 988, .28, .77); break;
    case 'coin': b.ping(0, 1462, .18, 1, 1.59); b.ping(.08, 2060, .36, .88, 1.45); break;
    case 'discover': chord(392, 494, 587); break;
    case 'discover_food': chord(494, 587, 880); break;
    case 'discover_sports': chord(392, 587, 784); break;
    case 'discover_academic': chord(330, 494, 587); break;
    case 'discover_hostel': chord(440, 330, 392); break;
    case 'bell':
      for (const t of [0, rand(.12, .18)]) {
        b.ping(t, 1160 * f, 1.26, 1, 2.56);
        b.tone(t, 1.12, 1170 * f, .63);
        b.tone(t, .64, 4213 * f, .41);
      }
      break;
    case 'door_open':
      hit(302, 2400); b.noise(.073, .1, 920, 2.1, .77);
      b.tone(.123, .55, 334 * f, .34, 565, .13, 2, 12, 24, 18);
      b.noise(.109, .56, 770, 4, .27, .11, 2, 16); break;
    case 'door_close': b.noise(0, .21, 522, .6, .43, .1, 1); hit(91, 880, .16); b.ping(.21, 685, .2, .48); break;
    case 'phone_dial':
      for (const hz of [350, 440]) b.tone(0, .34, hz, .65, hz, .015, .1);
      [697, 852, 770, 941, 770].forEach((hz, i) => {
        const high = [1336, 1209, 1477, 1336, 1209][i];
        for (const h of [hz, high]) b.tone(.39 + i * .13, .09, h, .55, h, .007, .2);
      }); break;
    case 'phone_ring':
      for (const t of [0, .49]) for (const h of [440, 480, 880]) b.tone(t, .384, h, h > 800 ? .2 : .64, h, .012, .28, 0, 0, 16);
      break;
    case 'phone_pickup': hit(384, 1960); b.noise(.06, .074, 780, .9, .66); break;
    case 'jump': b.noise(0, .25, 870, .65, .66, .067, 3); b.noise(0, .12, 145, 1.35, 1); break;
    case 'land': hit(80, 665); b.noise(.071, .27, 201, .75, 1.04); b.noise(.101, .189, 1850, .9, .38); break;
    case 'thud': hit(94, 450); break;
    case 'kick': hit(123, 1490); b.tone(.018, .2, 206, .78, 132); break;
    case 'bounce': hit(161, 880); b.tone(.009, .29, 193 * f, 1.2, 142); b.tone(.012, .18, 338, .64, 299); break;
    case 'hoop': b.ping(0, 453, .46, .75, 2.64); b.noise(.066, .4, 2870, .7, 1, .078, 3, 27); break;
    case 'goal': b.people(1.16, 12, true); b.ping(.022, 784, .55, 1.9); b.ping(.146, 1175, .88, 1.56); break;
    case 'whistle':
      for (const t of [0, .32]) {
        b.tone(t, t ? .385 : .22, 2470 * f, 1, 2590, .026, .28, 31, 45, 37);
        b.noise(t, .2, 2450, 6, .16);
      } break;
    case 'swish': b.noise(0, .36, 1800, .85, .92, .132, 2); b.noise(.09, .24, 4500, 1, .41, .09, 3); break;
    case 'chain': for (let i = 0; i < 10; i++) b.ping(i * .032, rand(1190, 2740), .112, rand(.34, 1), 1.71); break;
    case 'clang': hit(330, 2900); b.ping(0, 763 * f, .84, 1, 1.57); b.ping(.006, 1335, .58, .58, 2.21); break;
    case 'ttball': b.ping(0, 1070 * f, .123, 1, 1.63); b.noise(.002, .087, 1750, 2, .81); break;
    case 'shuttle': b.noise(0, .15, 2580, .85, 1); b.tone(0, .11, 813, .54, 680); b.noise(.04, .19, 4400, .6, .26, .05); break;
    case 'wings':
      for (let i = 0; i < 5; i++) b.noise(i * .129, .153, rand(320, 762), .76, 1 - .13 * i, .041, 2); break;
    case 'bird_chirp': {
      const base = rand(2250, 3430);
      const count = Math.floor(rand(3, 6));
      for (let i = 0; i < count; i++) {
        const t = i * .168 + rand(0, .043), hz = base * rand(.89, 1.18);
        const end = hz * (i % 2 ? .8 : 1.38);
        b.tone(t, rand(.079, .165), hz, .78, end, .022, 1.35, 21, 98, 9);
        b.tone(t, .092, hz * 1.96, .15, end * 1.96, .016, 2);
      } break;
    }
    case 'koel':
      for (let i = 0; i < 3; i++) {
        const t = i * .78, hz = (485 + i * 42) * f;
        b.tone(t, .156, hz * .84, .53, hz, .057, .55);
        b.tone(t + .127, .51, hz, 1, hz * 1.56, .082, .75, 6, 10);
        b.tone(t + .127, .45, hz * 2, .22, hz * 3.12, .08, 1.6);
      } break;
    case 'crow': case 'bark': case 'frog': {
      const crow = name === 'crow', frog = name === 'frog';
      for (const at of [0, len * rand(.45, .55)]) {
        const hz = (crow ? 485 : frog ? 238 : 314) * rand(.89, 1.12), d = len * .375;
        for (let i = 1; i < 7; i++) b.tone(at, d, hz * i, 1 / Math.sqrt(i), hz * i * (crow ? .77 : .54),
          crow ? .062 : .017, frog ? 1.2 : 2.45, 27, i * 22, frog ? 23 : 45);
        b.noise(at, d, crow ? 1440 : 633, 1.75, frog ? .25 : .93, .036, 2.36);
      } break;
    }
    case 'parakeet':
      for (let i = 0; i < 6; i++) {
        const t = .165 * i + rand(0, .03);
        b.tone(t, .145, rand(1420, 2240), 1, 3150, .018, 1, 44, 163, 37);
        b.noise(t, .13, 3220, 3, .52);
      } break;
    case 'thunder':
      b.noise(.01, .72, rand(220, 443), 1.75, .38, .024, 6);
      for (let i = 0; i < 11; i++) {
        const at = i * rand(.22, .4);
        b.noise(at, Math.min(len - at, rand(2.4, 4.7)), rand(44, 118), rand(1.2, 3.9), rand(.55, 1.25) / (1 + i * .21), i ? rand(.12, .69) : .048, 4.2);
      } break;
    case 'rain_start': case 'rain_stop':
      b.noise(0, len, 3300, .52, .6, name === 'rain_start' ? 1.15 : .045, name === 'rain_start' ? .48 : 3.7);
      b.drops(0, len - .1, 108, .49); break;
    case 'horn': case 'bus_horn': case 'ship': {
      const hz = name === 'horn' ? 405 : name === 'ship' ? 103 : 229;
      for (const r of [1, 1.19, 2, 2.38, 3, 4]) b.tone(0, len * .9, hz * r * f, 1 / r, hz * r * .98, len * .083, .68, 5, 1.5);
      break;
    }
    case 'plane': case 'engine_pass': case 'truck_pass': {
      const hz = name === 'truck_pass' ? 67 : name === 'plane' ? 117 : 143;
      b.noise(0, len, hz * 2, .84, 1, len * .51, 1.5);
      b.noise(0, len, 1180, .55, .41, len * .44, 1.5);
      for (const k of [1, 2, 3, 5]) b.tone(0, len, hz * k * 1.17, .41 / k, hz * k * .75, len * .47, 1.39, 12, 2.5);
      break;
    }
    case 'sizzle': case 'eat': case 'paper': case 'page': {
      const freq = name === 'sizzle' ? 4900 : name === 'eat' ? 1030 : name === 'paper' ? 3080 : 1680;
      b.noise(0, len, freq, .82, .66, len * .31, 1.55);
      const n = name === 'sizzle' ? 98 : name === 'page' ? 7 : 23;
      for (let i = 0; i < n; i++) b.noise(rand(0, len * .82), rand(.018, .096), freq * rand(.56, 1.3), 1.5, rand(.25, .7));
      if (name === 'eat') hit(212, 2380);
      break;
    }
    case 'blender': case 'clippers': {
      const hz = name === 'blender' ? 206 : 104;
      for (let i = 1; i <= 8; i++) b.tone(0, len, hz * i * .94, .8 / i, hz * i * 1.06, .11, .45, 14, i, 6);
      b.noise(0, len, hz * 8, .76, name === 'blender' ? .85 : .35, .15, .39, 33); break;
    }
    case 'plates': for (const t of [0, .127, .367]) b.ping(t, rand(935, 1940), .39, rand(.45, 1), 1.57); break;
    case 'pour': case 'splash': case 'tap': case 'flush':
      b.noise(0, len, name === 'flush' ? 379 : 1050, .72, .81, name === 'splash' ? .035 : .19, name === 'splash' ? 4 : 1.95);
      b.drops(.008, len - .09, Math.floor(81 * len), .78);
      if (name === 'flush') b.noise(.42, 2.15, 173, 1.47, 1.19, .61, 2, 6);
      if (name === 'pour') b.tone(.03, 1.37, 240, .19, 622, .36, .6, 15, 32, 21);
      break;
    case 'chair': case 'chalk': {
      const hz = name === 'chair' ? 363 : 2140;
      b.noise(0, .56, hz, 3, .86, .071, 2.4, 26);
      b.tone(.063, .397, hz, .6, hz * 1.32, .078, 1.65, 15, 49, 33);
      if (name === 'chair') hit(152, 660, .46);
      break;
    }
    case 'book': hit(129, 690); b.noise(.042, .25, 1620, .81, .46); break;
    case 'switch': b.noise(0, .053, 2230, 1, 1); b.ping(.046, 1550, .083, .59); break;
    case 'cheer': b.people(len, 17, true); b.noise(0, len, 1230, .7, 1.3, .23, 2); break;
    case 'clap': case 'applause':
      for (let i = 0; i < (name === 'clap' ? 1 : 97); i++) {
        const t = i ? rand(.02, 2) : 0;
        b.noise(t, .13, rand(733, 1420), 1, 1);
        b.noise(t + .008, .084, 2730, 1, .79);
      } break;
    default: throw new Error('Missing audio recipe: ' + name);
  }
}

// Slow four-chord wash in D major pentatonic. Independent string attacks
// leave long gaps; the little stall radios have a different, thinner phrase.
function tune(b: Tape, station: string) {
  const hz = (semitone: number) => 146.832 * 2 ** (semitone / 12);
  if (station === 'score') {
    const changes = [[0, 7, 16], [-5, 4, 11], [-1, 7, 14], [-5, 2, 11]];
    for (let i = 0; i < changes.length; i++) {
      for (const note of changes[i]) {
        const f = hz(note);
        for (const offset of [-.24, .24]) b.tone(i * 6, 7.9, f + offset, .23, f + offset, 1.71, 1.15, .34, .31);
        b.tone(i * 6, 7.8, f * 2, .09, f * 2, 1.6, 1.6);
      }
    }
    for (const [t, note] of [[1,16],[2.5,19],[5,14],[7.75,11],[10,16],[12.5,14],[13.25,19],[16.5,23],[19,19],[21.25,14]]) {
      const f = hz(note);
      b.tone(t, 2.64, f, .6, f, .015);
      b.tone(t, 1.48, f * 2.003, .16, f * 2, .01);
      b.tone(t + .38, 1.71, f, .12, f, .027);
    }
  } else {
    const phrase = station === 'music' ? [7,14,11,7,4,2,7,11,16,14] : [11,7,16,14,7,4,11,7,2,4];
    phrase.forEach((n, i) => {
      const t = (i + .24) * (b.length - .18) / phrase.length;
      b.ping(t, hz(n + 12), .57, .51);
      b.tone(t, .38, hz(n), .19);
      b.noise(t + .31, .1, 3850, 1, .049);
    });
  }
}

export function texture(b: Tape, name: string) {
  const d = b.length, span = d * 1.2;
  const air = (hz: number, q: number, level: number, pulse = 0) => b.noise(0, span, hz, q, level, .05, 0, pulse);
  const hum = (hz: number, level: number, pulse = 0) => b.tone(0, span, hz, level, hz, .08, 0, .72, hz * .0025, pulse);
  switch (name) {
    case 'leaves': air(230, .86, 1, .26); air(740, .83, .53, .41); air(2840, .92, .22, .57); break;
    case 'palms':
      air(2400, 1.43, .41, .76);
      for (let i = 0; i < 85; i++) b.noise(rand(0, d), rand(.09, .41), rand(1260, 5150), 1.7, rand(.18, .56), .038, 2, 15);
      break;
    case 'mist': air(4580, .74, .49); b.drops(0, d, 115, .9); break;
    case 'shower': air(2850, .48, 1); air(650, .6, .41); b.drops(0, d, 390, 1.09); break;
    case 'downpour': air(1820, .51, 1); air(315, .79, .88); air(4620, .65, .77); b.drops(0, d, 820, .95); break;
    case 'tin': air(635, 1.2, .58); b.drops(0, d, 290, 1.3, true); break;
    case 'gutter': air(540, 1.8, .25, 1.3); b.drops(0, d, 51, 1.14); break;
    case 'room': air(116, 1.3, 1); air(396, 1.3, .35); hum(100, .21); break;
    case 'traffic': air(129, 1.2, .93, .22); air(516, .74, .53, .32); b.tone(.73, 5.3, 235, .34, 156, 2.5, .89); break;
    case 'aircraft': hum(83, .45); hum(166, .29); hum(511, .19); air(181, .72, 1); air(1440, 1, .24); break;
    case 'insects':
      air(5500, 4.1, .14, .68);
      for (const hz of [3640, 4370, 5280]) {
        for (let t = rand(0, .51); t < d; t += rand(.42, 1.2)) {
          const bursts = rand(2, 5), v = rand(.18, .62);
          for (let i = 0; i < bursts; i++) b.tone(t + .061 * i, .042, hz, v, hz + 120, .009, .65, 53, 48);
        }
      } break;
    case 'score': case 'music': case 'radio': tune(b, name); break;
    case 'fan': air(262, 1, .9, 4.3); hum(97, .52, 4.3); air(930, .71, .22, 4.3); break;
    case 'ac': air(315, .86, .82); air(1254, 1, .33); hum(145, .24); break;
    case 'fridge': hum(50, .71, 1.14); hum(100, .56); air(215, 2.6, .45); break;
    case 'generator': hum(53, .94, 13); hum(106, .76, 13); hum(212, .41); air(253, 1.3, .93, 13); break;
    case 'projector': air(574, 1.51, .69, 24); hum(259, .27); hum(1034, .12); break;
    case 'clippers': for (let i = 1; i < 10; i++) hum(i * 102, 1 / i, 6); air(720, .9, .32, 34); break;
    case 'printer':
      hum(133, .17);
      for (const at of [.23, 1.46, 2.68]) {
        b.noise(at, .81, 1140, 1.4, .54, .18, 1.2, 24);
        b.tone(at, .68, 246, .58, 510, .19, 1.15, 4, 21);
        b.noise(at + .67, .13, 537, 1.2, .88);
      } break;
    case 'blender': air(1230, .62, .91, 21); hum(203, .72, 6); hum(402, .39, 6); break;
    case 'treadmill':
      air(273, 1.14, .43); hum(144, .27);
      for (let i = 0; i < 10; i++) b.noise(.22 + i * .4, .22, 154, 1.5, 1);
      break;
    case 'chatter': b.people(d, 12); air(762, 1.24, .87); break;
    case 'tv': b.people(d, 3); air(1600, 1.27, .32); b.ping(3.3, 781, .41, .39); break;
    case 'kitchen': air(3640, .7, .48); air(637, 1.6, .45); b.drops(0, d, 350, .58); b.ping(3.3, 710, .51, .94, 1.76); break;
    case 'water': air(786, .78, .66); air(2700, .79, .39); b.drops(0, d, 170, .94); break;
    case 'tap': air(1540, .7, .27, 1.4); b.drops(0, d, 45, 1); break;
    case 'squeak': case 'squash': case 'pool':
      for (const t of [.28, 1.74, 2.3]) {
        if (name === 'pool') {
          b.ping(t, rand(684, 940), .085, 1);
          b.ping(t + rand(.067, .21), 873, .063, .72);
        } else if (name === 'squash') {
          b.noise(t, .13, 438, 1.6, .97);
          b.tone(t, .152, 307, .81, 172);
        } else b.tone(t, rand(.09, .25), rand(990, 1340), .78, 1830, .036, 2, 31, 87, 21);
      } break;
    case 'pages': case 'chalk': case 'plates': case 'shuttle': case 'ttball': {
      const stride = name === 'pages' ? 2.8 : name === 'ttball' ? .49 : 1.16;
      for (let t = .31; t < d - .28; t += stride * rand(.8, 1.18)) {
        if (name === 'pages') b.noise(t, .46, 2040, .84, .88, .14, 2);
        if (name === 'chalk') b.noise(t, .64, 2134, 4.1, .86, .08, 2.1, 17);
        if (name === 'plates') for (const off of [0, .12]) b.ping(t + off, rand(1100, 1820), .37, .93, 1.53);
        if (name === 'shuttle') b.noise(t, .17, 2730, .7, 1);
        if (name === 'ttball') {
          b.ping(t, rand(946, 1180), .112, 1, 1.63);
          b.ping(t + .182, 1310, .08, .44);
        }
      } break;
    }
    default: throw new Error('Missing loop recipe: ' + name);
  }
}

export function impulse(b: Tape, hall: boolean) {
  const delay = hall ? .034 : .012;
  b.noise(delay, b.length - delay, hall ? 1090 : 1860, .64, 1, .013, 7);
  for (let i = 1; i <= 6; i++) b.data[Math.round(b.rate * delay * i * rand(.88, 1.13))] += (i % 2 ? -1 : 1) * 4 / i;
}
