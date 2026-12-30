import type { PerspectiveCamera } from 'three';
import { Bank } from './bank';
import { beds, emitters, shots } from './catalog';

export interface Options {
  x?: number; y?: number; z?: number; volume?: number; pitch?: number;
  priority?: number; distance?: number; radius?: number; delay?: number;
}
export interface Settings { volume: number; muted: boolean; music: boolean }
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
const wildlife = new Set(['bird_chirp', 'koel', 'crow', 'parakeet', 'frog', 'wings', 'bark', 'ship', 'thunder',
  'rain_start', 'rain_stop', 'plane', 'engine_pass', 'truck_pass', 'bus_horn', 'horn']);
const ui = /^(ui_|phone_|discover|boundary|tick)/;
const volume: Record<string, number> = {
  bird_chirp: .16, koel: .21, crow: .24, parakeet: .14, frog: .19, bark: .32, ship: .2,
  bell: .31, whistle: .16, thunder: .76, phone_ring: .22, phone_dial: .22, ui_click: .24,
  ui_open: .21, tick: .06, horn: .3, bus_horn: .34, rain_start: .2, rain_stop: .18,
};

function bus(c: AudioContext, target: AudioNode, level = 1) {
  const gain = new GainNode(c, { gain: level });
  gain.connect(target);
  return gain;
}

function glide(context: AudioContext, param: AudioParam, value: number, time = .08) {
  param.setTargetAtTime(value, context.currentTime, time);
}

function position(node: PannerNode | AudioListener, x: number, y: number, z: number) {
  node.positionX.value = x;
  node.positionY.value = y;
  node.positionZ.value = z;
}

class Slot {
  readonly pan: PannerNode;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
  end = 0;
  priority = 0;
  source?: AudioBufferSourceNode;
  constructor(c: AudioContext, hrtf: boolean) {
    this.pan = new PannerNode(c, { panningModel: hrtf ? 'HRTF' : 'equalpower', refDistance: 4, rolloffFactor: .82 });
    this.gain = new GainNode(c, { gain: 0 });
    this.filter = new BiquadFilterNode(c, { type: 'lowpass', Q: -.9, frequency: 9800 });
    this.pan.connect(this.filter).connect(this.gain);
  }
}

export class Loop {
  private source?: AudioBufferSourceNode;
  private level = -1;
  private fadeEnd = Infinity;
  private readonly gain: GainNode;
  readonly pan?: PannerNode;
  constructor(private c: AudioContext, private bank: Bank, private key: string, target: AudioNode,
              spatial = false, private pitch = 1) {
    this.gain = bus(c, target, 0);
    if (spatial) {
      this.pan = new PannerNode(c, { panningModel: 'equalpower', rolloffFactor: 0 });
      this.pan.connect(this.gain);
    }
  }

  move(x: number, y: number, z: number) { if (this.pan) position(this.pan, x, y, z); }
  rate(value: number) { if (this.source) glide(this.c, this.source.playbackRate, value, .28); }

  setVolume(value: number, fade = .14) {
    if (value === 0 && this.level === 0 && this.c.currentTime >= this.fadeEnd) {
      this.stop();
      return;
    }
    if (!this.source && value > 0) {
      const buffer = this.bank.get(this.key);
      if (!buffer) return;
      const src = new AudioBufferSourceNode(this.c, { buffer, loop: true, playbackRate: this.pitch });
      src.connect(this.pan ?? this.gain);
      src.start(0, this.key === 'bed/score' ? 0 : Math.random() * buffer.duration);
      src.onended = () => src.disconnect();
      this.source = src;
      this.level = -1;
    }
    if (Math.abs(value - this.level) < .0001) return;
    this.level = value;
    this.fadeEnd = value === 0 ? this.c.currentTime + 6 * fade : Infinity;
    glide(this.c, this.gain.gain, value, fade);
  }

  get active() { return !!this.source; }
  stop(fade = .04) {
    if (!this.source) return;
    const source = this.source;
    this.source = undefined;
    this.level = 0;
    glide(this.c, this.gain.gain, 0, fade);
    source.stop(this.c.currentTime + fade * 6);
  }
}

export class Mixer {
  readonly master: GainNode;
  readonly output: WaveShaperNode;
  readonly ambience: GainNode;
  readonly voices: GainNode;
  readonly effects: GainNode;
  readonly music: GainNode;
  readonly interface: GainNode;
  /** the spoken lines (voice.plugin.ts), dry: no reverb tail may run into the next line */
  readonly speech: GainNode;
  /** ambience, gameplay loops and music together: this is what dips under a voice */
  readonly bed: GainNode;
  readonly outside: BiquadFilterNode;
  readonly room: GainNode;
  readonly hall: GainNode;
  private readonly slots: Slot[] = [];
  private readonly deadlines = new Map<string, number>();
  private readonly variations = new Map<string, number>();
  readonly gameplay = new Set<Loop>();
  readonly cap: number;
  private inside = -1;
  private large = false;
  private x = 0;
  private y = 0;
  private z = 0;
  paused = false;

  constructor(readonly context: AudioContext, readonly bank: Bank, high: boolean, private debug: boolean) {
    const c = context;
    this.cap = high ? 24 : 16;
    // A lookahead compressor followed by a fixed soft ceiling for coincident impulses.
    const limiter = new DynamicsCompressorNode(c, { threshold: -8, knee: 5, ratio: 16, attack: .002, release: .21 });
    this.output = new WaveShaperNode(c, { curve: new Float32Array([-.94,-.85,-.75,-.625,-.5,-.375,-.25,-.125,0,.125,.25,.375,.5,.625,.75,.85,.94]) });
    limiter.connect(this.output).connect(c.destination);
    this.master = bus(c, limiter, 0);
    this.speech = bus(c, this.master);
    this.bed = bus(c, this.master);
    this.ambience = bus(c, this.bed);
    this.outside = new BiquadFilterNode(c, { type: 'lowpass', frequency: 13400, Q: -3 });
    this.outside.connect(this.ambience);
    this.effects = bus(c, this.master);
    this.voices = bus(c, this.bed);
    this.interface = bus(c, this.master);
    this.music = bus(c, this.bed, 0);
    const reverb = (key: string) => {
      const send = bus(c, this.master, 0);
      void bank.ready.then(() => {
        const node = new ConvolverNode(c, { buffer: bank.get(key) });
        this.effects.connect(node);
        this.voices.connect(node);
        node.connect(send);
      });
      return send;
    };
    this.room = reverb('ir/room');
    this.hall = reverb('ir/hall');
    for (let i = 0; i < this.cap; i++) this.slots.push(new Slot(c, high));
  }

  settings(s: Settings) {
    glide(this.context, this.master.gain, s.muted ? 0 : s.volume, .023);
    glide(this.context, this.music.gain, s.music ? 1 : 0, .19);
  }

  pause(paused: boolean) {
    this.paused = paused;
    glide(this.context, this.ambience.gain, paused ? .23 : 1);
    glide(this.context, this.voices.gain, paused ? 0 : 1);
    if (paused) {
      for (const loop of this.gameplay) loop.stop();
      this.gameplay.clear();
    }
  }

  /** Somebody speaks: everything in the background steps back a little, and returns slowly. */
  duck(on: boolean) { glide(this.context, this.bed.gain, on ? .5 : 1, on ? .07 : .35); }

  interior(factor: number, large: boolean) {
    if (Math.abs(factor - this.inside) < .01 && this.large === large) return;
    this.inside = factor;
    this.large = large;
    glide(this.context, this.outside.frequency, 13400 * Math.pow(.045, factor), .11);
    glide(this.context, this.room.gain, large ? 0 : factor * .19);
    glide(this.context, this.hall.gain, large ? factor * .29 : 0);
  }

  listen(camera: PerspectiveCamera) {
    const p = camera.position, q = camera.quaternion, l = this.context.listener;
    this.x = p.x; this.y = p.y; this.z = p.z;
    position(l, p.x, p.y, p.z);
    // Rotate local -Z and +Y by the camera quaternion, with no temporary vectors.
    l.forwardX.value = -2 * (q.x * q.z + q.w * q.y);
    l.forwardY.value = 2 * (q.w * q.x - q.y * q.z);
    l.forwardZ.value = 2 * (q.x * q.x + q.y * q.y) - 1;
    l.upX.value = 2 * (q.x * q.y - q.w * q.z);
    l.upY.value = 1 - 2 * (q.x * q.x + q.z * q.z);
    l.upZ.value = 2 * (q.y * q.z + q.w * q.x);
  }

  get count() {
    const now = this.context.currentTime;
    let count = 0;
    for (const slot of this.slots) if (slot.end > now) count++;
    return count;
  }

  play(name: string, opts: Options = {}) {
    if (!Object.hasOwn(shots, name)) {
      if (!this.debug) return false;
      name = 'tick';
    }
    const c = this.context, now = c.currentTime;
    if (now < (this.deadlines.get(name) ?? 0) || c.state === 'closed') return false;
    const spatial = opts.x != null && opts.z != null;
    const x = opts.x ?? this.x, y = opts.y ?? this.y, z = opts.z ?? this.z;
    const d = spatial ? Math.hypot(x - this.x, y - this.y, z - this.z) : 0;
    const thunder = name === 'thunder', outdoor = wildlife.has(name), menu = ui.test(name);
    const distance = thunder ? opts.distance ?? d : d;
    const range = opts.radius ?? (thunder ? 6500 : outdoor ? 185 : 58);
    if (!Number.isFinite(distance) || distance > range || (opts.volume ?? 1) <= 0) return false;
    const priority = (opts.priority ?? (menu ? 5 : thunder ? 4 : outdoor ? 1 : 3)) - .5 * distance / range;
    let slot = this.slots[0];
    for (let i = 0; i < this.slots.length; i++) {
      const next = this.slots[i];
      if (next.end <= now) { slot = next; break; }
      if (next.priority < slot.priority || (next.priority === slot.priority && next.end < slot.end)) slot = next;
    }
    const steal = slot.end > now;
    if (steal && priority < slot.priority) return false;
    const take = (this.variations.get(name) ?? 0) + 1;
    const buffer = this.bank.get(name, take);
    if (!buffer) return false;
    this.variations.set(name, take);
    this.deadlines.set(name, now + (thunder ? 1.6 : buffer.duration > 1 ? .28 : .057));
    const gain = slot.gain.gain;
    gain.cancelAndHoldAtTime(now);
    const cut = now + (steal ? .009 : 0);
    if (steal) {
      gain.linearRampToValueAtTime(0, cut);
      slot.source?.stop(cut);
    }
    slot.gain.disconnect();
    slot.gain.connect(menu ? this.interface : outdoor ? this.outside : this.effects);
    if (spatial) {
      position(slot.pan, x, y, z);
      slot.pan.refDistance = thunder ? 420 : outdoor ? 9 : 4;
    }
    const pitch = Math.min(2.7, Math.max(.38, opts.pitch ?? 1)) * (1 + (Math.random() - .5) * (menu ? .025 : .113));
    const start = cut + Math.max(0, opts.delay ?? 0) + Math.random() * .004;
    const end = start + buffer.duration / pitch;
    const level = (volume[name] ?? (menu ? .24 : .42)) * Math.min(2, opts.volume ?? 1);
    const attenuation = thunder && !spatial ? 1 / (1 + distance / 720) : 1;
    const cutoff = (8000 + Math.random() * 4500) / (1 + distance / (thunder ? 150 : 36));
    slot.filter.frequency.cancelScheduledValues(now);
    slot.filter.frequency.setValueAtTime(Math.max(260, cutoff), start);
    const source = new AudioBufferSourceNode(c, { buffer, playbackRate: pitch });
    source.connect(spatial ? slot.pan : slot.filter);
    const edge = Math.min(.015, (end - start) * .21);
    gain.setValueAtTime(0, start).linearRampToValueAtTime(level * attenuation, start + .003)
      .setValueAtTime(level * attenuation, end - edge).linearRampToValueAtTime(0, end);
    source.onended = () => source.disconnect();
    source.start(start);
    slot.end = end;
    slot.source = source;
    slot.priority = priority;
    return true;
  }

  loop(name: string, opts: Options = {}) {
    if (this.paused || this.gameplay.size >= 8) return;
    const key = Object.hasOwn(emitters, name) ? 'loop/' + name : Object.hasOwn(beds, name) ? 'bed/' + name : name;
    if (!this.bank.get(key) || key === 'bed/score') return;
    const spatial = opts.x != null && opts.z != null;
    const loop = new Loop(this.context, this.bank, key, this.voices, spatial, opts.pitch);
    if (loop.pan) { loop.pan.rolloffFactor = .85; loop.pan.refDistance = 3; }
    loop.move(opts.x ?? 0, opts.y ?? this.y, opts.z ?? 0);
    loop.setVolume(opts.volume ?? .28);
    this.gameplay.add(loop);
    return {
      stop: () => { loop.stop(); this.gameplay.delete(loop); },
      setVolume: (v: number) => { if (this.gameplay.has(loop)) loop.setVolume(clamp(v)); },
      setPosition: (x: number, y: number, z: number) => loop.move(x, y, z),
    };
  }
}
