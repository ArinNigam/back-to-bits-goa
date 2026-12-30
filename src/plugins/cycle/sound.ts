// What a ten-year-old roadster sounds like, made on the spot (nothing downloaded): wind in the ears, tyres on
// whatever is under them, the freewheel ticking when the legs stop, rod brakes squealing on steel rims, a
// locked back tyre, and the mudguards rattling over bumps. It plays into the audio plugin's master volume;
// without that plugin the cycle is simply silent. One-shot sounds (bell, clatter) go through the `sfx` event.
import type { Game } from '../../core/game';
import type { Surface } from './spec';

interface AudioService {
  context: AudioContext | null;
  master?: GainNode;
}

export interface SoundState {
  speed: number;
  surface: Surface;
  wet: number;
  coasting: boolean;
  braking: number;
  skid: number;
  slide: number;
  grounded: boolean;
  crankRate: number;
}

const TYRE: Record<Surface, { f: number; q: number; gain: number }> = {
  asphalt: { f: 420, q: 0.6, gain: 0.05 },
  paver: { f: 760, q: 1.1, gain: 0.1 },
  dirt: { f: 1300, q: 0.7, gain: 0.1 },
  soil: { f: 1000, q: 0.6, gain: 0.11 },
  grass: { f: 2600, q: 0.5, gain: 0.085 },
};

export class CycleSound {
  private c: AudioContext | null = null;
  private out: GainNode | null = null;
  private wind: GainNode | null = null;
  private windF: BiquadFilterNode | null = null;
  private tyre: GainNode | null = null;
  private tyreF: BiquadFilterNode | null = null;
  private buzz: OscillatorNode | null = null;
  private buzzDepth: GainNode | null = null;
  private tick: AudioBufferSourceNode | null = null;
  private tickG: GainNode | null = null;
  private squeal: GainNode | null = null;
  private squealO: OscillatorNode[] = [];
  private skid: GainNode | null = null;
  private on = false;
  private creakAt = 0;
  private turn = 0;

  constructor(private game: Game) {
    game.events.on('pause', ({ paused }) => {
      if (this.out && this.c) this.out.gain.setTargetAtTime(paused || !this.on ? 0 : 1, this.c.currentTime, 0.05);
    });
  }

  /** Build the graph the first time there is a running audio context. */
  private ready(): boolean {
    if (this.c) return this.c.state === 'running';
    const audio = this.game.service<AudioService>('audio');
    const c = audio?.context;
    const master = audio?.master;
    if (!c || !master || c.state !== 'running') return false;
    this.c = c;
    const out = (this.out = new GainNode(c, { gain: 0 }));
    out.connect(master);
    // two seconds of noise, looped, feed everything that hisses
    const len = c.sampleRate * 2;
    const noise = new AudioBuffer({ length: len, sampleRate: c.sampleRate, numberOfChannels: 1 });
    const d = noise.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      d[i] = seed / 2147483648 - 1;
    }
    const src = (): AudioBufferSourceNode => {
      const s = new AudioBufferSourceNode(c, { buffer: noise, loop: true });
      s.start(0, Math.random() * 1.5);
      return s;
    };
    this.windF = new BiquadFilterNode(c, { type: 'bandpass', frequency: 500, Q: 0.5 });
    this.wind = new GainNode(c, { gain: 0 });
    src().connect(this.windF).connect(this.wind).connect(out);
    this.tyreF = new BiquadFilterNode(c, { type: 'bandpass', frequency: 420, Q: 0.6 });
    this.tyre = new GainNode(c, { gain: 0 });
    // pavers: the joints chop the hiss at the rate the wheel crosses them
    const chop = new GainNode(c, { gain: 1 });
    this.buzz = new OscillatorNode(c, { type: 'square', frequency: 20 });
    this.buzzDepth = new GainNode(c, { gain: 0 });
    this.buzz.connect(this.buzzDepth).connect(chop.gain);
    this.buzz.start();
    src().connect(this.tyreF).connect(chop).connect(this.tyre).connect(out);
    // freewheel: one second with twelve clicks in it, played faster the faster the wheel turns
    const tl = c.sampleRate;
    const ticks = new AudioBuffer({ length: tl, sampleRate: c.sampleRate, numberOfChannels: 1 });
    const t = ticks.getChannelData(0);
    for (let k = 0; k < 12; k++) {
      const at = Math.floor((k / 12) * tl);
      for (let i = 0; i < 260; i++) {
        const env = Math.exp(-i / 34);
        t[at + i] = env * (Math.sin(i * 0.92) * 0.6 + Math.sin(i * 0.41 + k) * 0.4) * (k % 2 ? 0.8 : 1);
      }
    }
    this.tick = new AudioBufferSourceNode(c, { buffer: ticks, loop: true });
    this.tickG = new GainNode(c, { gain: 0 });
    const tickF = new BiquadFilterNode(c, { type: 'highpass', frequency: 1500 });
    this.tick.connect(tickF).connect(this.tickG).connect(out);
    this.tick.start();
    // brake squeal: two notes that never quite agree
    this.squeal = new GainNode(c, { gain: 0 });
    const sf = new BiquadFilterNode(c, { type: 'bandpass', frequency: 2300, Q: 3 });
    for (const f of [1870, 2440]) {
      const o = new OscillatorNode(c, { type: 'sawtooth', frequency: f });
      o.connect(sf);
      o.start();
      this.squealO.push(o);
    }
    sf.connect(this.squeal).connect(out);
    // locked tyre
    this.skid = new GainNode(c, { gain: 0 });
    const kf = new BiquadFilterNode(c, { type: 'bandpass', frequency: 1150, Q: 2.2 });
    src().connect(kf).connect(this.skid).connect(out);
    return true;
  }

  /** Called every frame. `s` null = not riding. */
  update(dt: number, s: SoundState | null): void {
    if (!s) {
      if (this.on && this.out && this.c) {
        this.on = false;
        this.out.gain.setTargetAtTime(0, this.c.currentTime, 0.12);
      }
      return;
    }
    if (!this.ready()) return;
    const c = this.c!;
    const now = c.currentTime;
    if (!this.on) {
      this.on = true;
      this.out!.gain.setTargetAtTime(this.game.paused ? 0 : 1, now, 0.08);
    }
    const v = Math.abs(s.speed);
    const set = (p: AudioParam, value: number, tc = 0.07): void => {
      p.setTargetAtTime(value, now, tc);
    };
    const k = Math.min(1, v / 9);
    set(this.wind!.gain, k * k * 0.3, 0.2);
    set(this.windF!.frequency, 380 + v * 70, 0.2);
    const ty = TYRE[s.surface] ?? TYRE.asphalt;
    const roll = s.grounded ? Math.min(1, v / 6) : 0;
    set(this.tyre!.gain, roll * ty.gain * (1 + s.wet * 0.9));
    set(this.tyreF!.frequency, ty.f * (0.75 + 0.08 * v) * (1 + s.wet * 0.6));
    this.tyreF!.Q.value = ty.q;
    set(this.buzz!.frequency, Math.max(4, v / 0.21));
    set(this.buzzDepth!.gain, s.surface === 'paver' ? 0.45 : s.surface === 'asphalt' ? 0 : 0.2);
    // the freewheel only ticks while the wheel turns and the cranks do not
    set(this.tickG!.gain, s.coasting && v > 0.4 ? 0.07 + 0.05 * Math.min(1, v / 6) : 0, 0.04);
    set(this.tick!.playbackRate, Math.max(0.12, v / 3.6), 0.05);
    const sq = s.grounded ? s.braking * Math.min(1, v / 2.2) * (v > 0.4 ? 1 : 0) * (1 - s.wet * 0.6) : 0;
    set(this.squeal!.gain, sq * 0.035, 0.05);
    this.squealO[0].frequency.value = 1870 + v * 14;
    this.squealO[1].frequency.value = 2440 - v * 9;
    set(this.skid!.gain, s.grounded ? Math.min(1, s.skid + Math.abs(s.slide) * 2) * Math.min(1, v / 3) * 0.2 : 0, 0.04);
    // an old bottom bracket: one small creak every turn of the cranks
    this.turn += s.crankRate * dt;
    if (this.turn > Math.PI * 2) {
      this.turn = 0;
      if (now > this.creakAt) {
        this.creakAt = now + 0.25;
        this.game.events.emitAny('sfx', { name: 'tick', volume: 0.5, pitch: 0.7 + Math.random() * 0.2 });
      }
    }
  }
}
