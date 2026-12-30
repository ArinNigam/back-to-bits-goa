import { Vector3 } from 'three';
import type { Game } from '../core/game';
import { Bank } from './audio/bank';
import { surfaces } from './audio/catalog';
import { Mixer, clamp, type Options, type Settings } from './audio/mixer';
import { World } from './audio/world';

// Subscribe before the UI publishes its saved settings.
export const order = 10;

export default function install(g: Game) {
  const e = g.events;
  const prefs: Settings = { volume: .8, muted: false, music: true, ...g.save.get<Partial<Settings>>('audio', {}) };
  const levels = new Map<string, number>();
  let music: 'title' | 'photo' | 'off' = 'off';
  let photo = false;
  let bank: Bank | undefined, context: AudioContext | undefined, mixer: Mixer | undefined, world: World | undefined;
  let timer = 0;
  const gestures = ['pointerdown', 'keydown', 'touchstart'];
  const update = () => {
    if (!world || !mixer || document.hidden || context?.state !== 'running') return;
    world.state.music = prefs.music ? (photo ? 'photo' : music) : 'off';
    world.update();
  };
  function connect() {
    if (!context || !bank || mixer) return;
    mixer = new Mixer(context, bank, g.quality.tier === 'high' || g.quality.tier === 'ultra', g.url.has('debug'));
    mixer.settings(prefs);
    mixer.pause(g.paused);
    mixer.listen(g.camera);
    world = new World(g, mixer);
    for (const [key, v] of levels) world.levels.set(key, v);
    timer = window.setInterval(update, 160);
    update();
  }
  function gesture() {
    if (document.hidden) return;
    context ??= new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    void context.resume().then(() => {
      if (context?.state === 'running') for (const type of gestures) window.removeEventListener(type, gesture, true);
      update();
    });
    connect();
  }
  for (const type of gestures) window.addEventListener(type, gesture, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!context) return;
    if (document.hidden) void context.suspend();
    else void context.resume().then(update);
  });
  // Use the same late hook while paused. All scene scans and clip scheduling
  // have a separate low-rate clock; this is the entire per-frame hot path.
  const follow = () => {
    if (!bank && g.frame > 0) {
      bank = new Bank();
      connect();
    }
    mixer?.listen(g.camera);
  };
  const system = g.add({ lateUpdate: follow, pausedUpdate: follow });
  function settings(change: Partial<Settings>) {
    if (typeof change.muted === 'boolean') prefs.muted = change.muted;
    if (typeof change.music === 'boolean') prefs.music = change.music;
    if (Number.isFinite(change.volume)) prefs.volume = clamp(change.volume!);
    g.save.set('audio', prefs);
    mixer?.settings(prefs);
    update();
  }

  const play = (name: string, options?: Options) => mixer?.play(name, options) ?? false;
  g.services.set('audio', {
    play,
    loop: (name: string, opts?: Options) => mixer?.loop(name, opts),
    setVolume: (volume: number) => settings({ volume }),
    mute: (muted = true) => settings({ muted }),
    get context() { return context ?? null; },
    get master() { return mixer?.master; },
    get output() { return mixer?.output; },
    /** where the spoken lines go in, and what dips under them */
    get speech() { return mixer?.speech; },
    get bed() { return mixer?.bed; },
    duck: (on: boolean) => mixer?.duck(on),
    get ready() { return bank?.complete ?? false; },
    get bytes() { return bank?.bytes ?? 0; },
    get voices() { return mixer?.count ?? 0; },
    get cap() { return mixer?.cap ?? 0; },
    get emitters() { return world?.count ?? 0; },
    system,
  });

  e.onAny('settings', settings);
  e.onAny('sfx', (data: Options & { name: string }) => play(data.name, data));
  e.onAny('music', ({ state }) => {
    if (state === 'title' || state === 'photo' || state === 'off') music = state;
    update();
  });
  e.onAny('crowd', ({ place, level }) => {
    if (!Number.isFinite(level)) return;
    levels.set(place ?? '*', clamp(level));
    world?.levels.set(place ?? '*', clamp(level));
  });
  e.on('photoMode', ({ on }) => { photo = on; if (!on && music === 'photo') music = 'off'; update(); });
  e.on('pause', ({ paused }) => { mixer?.pause(paused); update(); });
  e.on('heroLoaded', () => world?.scan());
  e.on('interior', ({ id }) => { world?.interior(id); update(); });
  e.on('footstep', ({ surface, run, x, y, z }) => {
    const stone = g.heroes.currentZone || g.env.indoor > .5 || surface === 'floor';
    const ground = stone ? 'stone' : surface === 'court' ? 'paver' : surfaces.includes(surface) ? surface : 'soil';
    play((g.env.wetness > .47 && !stone ? 'step_wet_' : 'step_') + ground,
      { x, y, z, pitch: run ? 1.06 : .97, volume: run ? .91 : .67 });
  });
  e.on('jump', () => play('jump', { volume: .55 }));
  e.on('land', ({ speed }) => {
    const strength = clamp(Math.abs(speed) / 11);
    play('land', { volume: .32 + strength * .89, pitch: 1.22 - .45 * strength });
  });
  const pivot = new Vector3();
  e.on('door', ({ id, open }) => {
    const [hero, name] = id.split(':');
    const door = g.heroes.get(hero)?.node(name);
    const p = door?.getWorldPosition(pivot) ?? g.player.renderPos;
    play(open ? 'door_open' : 'door_close', { x: p.x, y: p.y + 1, z: p.z, delay: open ? 0 : .24 });
  });
  e.on('bell', () => play('bell'));
  e.on('boundaryHit', () => play('boundary', { volume: .62 }));
  e.on('phone', ({ open }) => play(open ? 'ui_open' : 'phone_pickup'));
  e.on('callFriend', () => {
    play('phone_dial');
    play('phone_ring', { delay: 1.11 });
    play('phone_pickup', { delay: 2.27 });
  });
  e.on('placeEnter', ({ id, first }) => {
    if (!first) return;
    const category = g.places.get(id)?.category;
    const kind = category === 'mess' ? 'food' : category;
    play(kind && ['food', 'hostel', 'academic', 'sports'].includes(kind) ? 'discover_' + kind : 'discover');
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    clearInterval(timer);
    void context?.close();
  });
}
