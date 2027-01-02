// The spoken lines. Everything anybody says arrives as a `say` event and is shown as a bubble (ui/speech.ts);
// for the lines that have a recorded clip (public/voices, made with tools/voices) this plugin also speaks them.
//
// The rule that matters: NEVER TWO VOICES AT ONCE, anywhere in the game.
//   - One line plays and is allowed to finish. What others say meanwhile stays a bubble: nothing is queued,
//     because a line spoken late is wrong.
//   - Of several lines that start in the same moment the nearest one is heard.
//   - Only a line from the person the player is talking to may replace an overheard one, and only once its clip is
//     ready: the old line fades out in 90 ms and the new one starts after that.
//
// "Talking to" is read from what the player did: the `interact` event (the E prompt or the tap) comes right before the
// answer. So a line is meant for the player if it is said in that same frame at that spot; if the same speaker goes
// on there within 25 s (ordering, a friend's menu); if a voice without a body answers within 1.5 s (a knock on a door);
// or if it is the friend on the phone.
import type { Game, System } from '../core/game';
import { gendered, sexOfLine } from '../core/gender';
import { bytes, json } from '../core/net';
import { type Body, clipKey, KEY_LENGTH, parts, sexOfTitle, sexOfVoice, spoken, type Voice, voiceFor } from './voice/cast';

export const order = 12; // after the audio, before the UI announces the saved settings

const REACH = 12; // m from the player's ears; the last metre fades to nothing
const MOMENT = 50; // ms in which lines count as said together
const LATE = 1200; // ms after its bubble a line is no longer worth starting
const FADE = 0.09;
const LEVEL = 0.95;
const KEEP = 16; // decoded clips held in memory
/** Mission people, in cents: the hero and his friends are one recorded voice, a little higher or lower each. */
const TONES: Record<string, number> = {
  Kunal: 110, Neel: -140, Parth: 55, Rudra: -85, Dev: 160, Wingie: 140,
  Zoya: -110, Ira: 90, Mitali: -60, Sneha: 130,
  'Tripathi sir': -70, 'Tut sir': 45,
  "Anupama ma'am": -270,
};

interface Say {
  who: string;
  text: string;
  story?: boolean;
  x?: number;
  y?: number;
  z?: number;
}
interface Line {
  who: string;
  text: string;
  voice: Voice;
  key: string;
  at: { x: number; y: number; z: number } | null;
  direct: boolean;
  said: number;
  /** cents up or down: the people of a mission scene share four voices, this keeps them apart */
  tone?: number;
}
interface Playing {
  line: Line;
  source: AudioBufferSourceNode;
  level: GainNode;
  fade: GainNode;
}
interface AudioService {
  readonly context: AudioContext | null;
  readonly speech: GainNode | undefined;
  duck(on: boolean): void;
}
interface Agent {
  alive: boolean;
  name: string;
  role: string;
  woman: boolean;
  post: { role: string } | null;
  position: { x: number; y: number; z: number };
}
interface People {
  crowd: { agents: Agent[] };
  lines: { isWoman(name: string): boolean; data: { names: string[]; friends: { name: string; sex?: 'm' | 'f' }[] } };
}

class Voices implements System {
  private started = false;
  private on: boolean;
  private keys: Set<string> | null = null;
  private asked = false;
  private version = '';
  private clips = new Map<string, AudioBuffer>();
  /** the best line of this moment, not decided yet */
  private pick: Line | null = null;
  /** the line that has the floor while its clip is on its way */
  private want: Line | null = null;
  private now: Playing | null = null;
  private loading = false;
  private talk: { x: number; z: number; who: string | null; frame: number; since: number } | null = null;

  constructor(private game: Game) {
    const e = game.events;
    this.on = game.save.get<{ voices?: boolean }>('settings', {}).voices !== false;
    e.onAny('settings', (s: { voices?: boolean }) => {
      if (typeof s.voices !== 'boolean') return;
      this.on = s.voices;
      if (!this.on) this.silence();
    });
    e.onAny('start', () => {
      this.started = true;
      this.ask();
    });
    e.on('pause', ({ paused }) => paused && this.silence());
    document.addEventListener('visibilitychange', () => document.hidden && this.silence());
    e.on('interact', () => {
      const p = game.interact.current?.position;
      if (p) this.talk = { x: p.x, z: p.z, who: null, frame: game.frame, since: game.elapsed };
    });
    e.on('say', (s) => this.hear(s));
  }

  // ------------------------------------------------------------------ who says it, and to whom

  private get people(): People | undefined {
    return this.game.service<People>('npc');
  }

  /** The person of the crowd a line belongs to: by name, else whoever stands right there, else the staff at that counter. */
  private bodyOf(s: Say): Body | null {
    if (s.x === undefined || s.z === undefined) return null;
    const sex = sexOfTitle(s.who);
    let best: Agent | null = null;
    let score = Infinity;
    for (const a of this.people?.crowd.agents ?? []) {
      if (!a.alive || (s.y !== undefined && Math.abs(a.position.y + 1.6 - s.y) > 2)) continue;
      const d = Math.hypot(a.position.x - s.x, a.position.z - s.z);
      const staff = a.role === 'shopkeeper' || a.role === 'mess';
      const rank = a.name === s.who && d < 2.5 ? 0 : d < 0.9 ? 10 : staff && d < 2.6 ? 20 : NaN;
      if (Number.isNaN(rank)) continue;
      // two people behind one counter: "bhaiya" is the man
      const mine = rank + d + (sex && (sex === 'f') !== a.woman ? 5 : 0);
      if (mine < score) {
        score = mine;
        best = a;
      }
    }
    if (!best) return null;
    const post = best.post?.role;
    return { role: post === 'auto_driver' || post === 'delivery' ? post : best.role, woman: best.woman };
  }

  /** The voice and the words of a line; null when it stays a bubble whatever happens. */
  cast(s: Say): { voice: Voice; text: string; key: string; body: Body | null } | null {
    const lines = this.people?.lines;
    const woman = !!lines?.isWoman(s.who);
    const named = woman ? 'f' : lines && (lines.data.names.includes(s.who) || lines.data.friends.some((f) => f.name === s.who)) ? 'm' : null;
    const body = this.bodyOf(s);
    const voice = voiceFor(s.who, body, named);
    if (!voice || !spoken(s.text)) return null;
    const sex = sexOfVoice(voice);
    // the bubble resolves "{raha|rahi}" by the name on it (ui/speech.ts): both must come to the same words
    if (s.text.includes('{') && woman !== (sex === 'f')) return null;
    const text = gendered(s.text, woman);
    if ((sexOfLine(text) ?? sex) !== sex) return null;
    // a text put together at run time has no clip of its own: then its fixed sentence is spoken
    const key = parts(text).map((t) => clipKey(voice, t)).find((k) => this.keys?.has(k)) ?? clipKey(voice, text);
    return { voice, text, key, body };
  }

  /** Is this said to the player, by somebody he is talking to? (see the top of the file) */
  private toPlayer(s: Say, body: Body | null): boolean {
    const g = this.game;
    if (s.x === undefined && g.service<{ calling?: { name: string } | null }>('friends')?.calling?.name === s.who) return true;
    const t = this.talk;
    if (!t) return false;
    const p = g.player.body.position;
    const age = g.elapsed - t.since;
    if (age > 25 || Math.hypot(p.x - t.x, p.z - t.z) > 5) {
      this.talk = null;
      return false;
    }
    if (s.x !== undefined && s.z !== undefined && Math.hypot(s.x - t.x, s.z - t.z) > 3.5) return false;
    if (t.who !== null ? t.who !== s.who : t.frame !== g.frame && (body !== null || age > 1.5)) return false;
    t.who = s.who;
    return true;
  }

  // ------------------------------------------------------------------ who gets the floor

  private get audio(): AudioService | undefined {
    return this.game.service<AudioService>('audio');
  }

  private get open(): boolean {
    return this.started && this.on && !this.game.paused && !document.hidden && this.audio?.context?.state === 'running';
  }

  /** Metres to the player's head. Another floor counts double: it is behind concrete. */
  private far(l: Line): number {
    if (!l.at) return 0;
    const p = this.game.player.body.position;
    return Math.hypot(l.at.x - p.x, l.at.z - p.z, 2 * (l.at.y - p.y - 1.7));
  }

  private hear(s: Say): void {
    if (s.story) return;
    const c = this.cast(s);
    // asked first, whatever becomes of the line: it also keeps track of the conversation
    const direct = this.toPlayer(s, c ? c.body : this.bodyOf(s));
    if (!c || !this.open || !this.keys?.has(c.key)) return;
    const at = s.x === undefined || s.z === undefined ? null : { x: s.x, y: s.y ?? this.game.player.body.position.y + 1.7, z: s.z };
    const line: Line = { who: s.who, text: c.text, voice: c.voice, key: c.key, at, direct, said: performance.now() };
    if (this.far(line) > REACH) return;
    const floor = this.want ?? this.now?.line;
    if (floor && (!direct || floor.direct)) return;
    const p = this.pick;
    if (!p) this.pick = line;
    else if (direct !== p.direct ? direct : this.far(line) < this.far(p)) this.pick = { ...line, said: p.said };
  }

  /** One download at a time. If the floor changes hands meanwhile, the newer line is fetched next. */
  private async fetch(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    while (this.want) {
      const line = this.want;
      const clip = await this.clip(line.key);
      if (this.want !== line) continue;
      this.want = null;
      if (clip) this.speak(line, clip);
    }
    this.loading = false;
  }

  /** A line that is certain to come in a moment (the knock on the door): its clip is fetched now, so a slow network does not mute it. */
  prepare(s: Say): void {
    if (!this.keys || !this.audio?.context) {
      this.ahead = s;
      return;
    }
    this.ahead = null;
    const c = this.on ? this.cast(s) : null;
    if (c && this.keys.has(c.key)) void this.clip(c.key);
  }
  private ahead: Say | null = null;

  /**
   * A line of a mission scene: spoken whoever has the floor (the scene has moved on), from no place in particular.
   * Resolves with its length in seconds; 0 when it has no clip and stays a subtitle.
   */
  async story(s: Say): Promise<number> {
    const turn = ++this.turn; // a newer line, with a clip or not, cancels one that is still loading
    const c = this.cast(s);
    if (!c || !this.open || !this.keys?.has(c.key)) return 0;
    const said = performance.now();
    this.pick = this.want = null;
    const clip = await this.clip(c.key);
    if (!clip || turn !== this.turn || !this.open) return 0;
    const tone = TONES[s.who] ?? 0;
    if (!this.speak({ who: s.who, text: c.text, voice: c.voice, key: c.key, at: null, direct: true, said, tone }, clip, true)) return 0;
    return clip.duration / 2 ** (tone / 1200);
  }
  /** the scene was skipped or the mission ended */
  hush(): void {
    this.turn++;
    this.silence();
  }
  private turn = 0;

  private async clip(key: string): Promise<AudioBuffer | null> {
    let b = this.clips.get(key);
    try {
      // The "?" is for the built game: net.ts asks for "<url>.gz" first, and clips have no packed copy. This way
      // that is the same file with another query, not a request that fails.
      b ??= await this.audio!.context!.decodeAudioData(await bytes(`voices/${key}.mp3?v=${this.version}`));
    } catch {
      return null; // the bubble is there
    }
    this.clips.delete(key);
    this.clips.set(key, b);
    if (this.clips.size > KEEP) this.clips.delete(this.clips.keys().next().value!);
    return b;
  }

  // ------------------------------------------------------------------ the one voice

  /** `force`: a story line, which also replaces a line said to the player. True when it started. */
  private speak(line: Line, clip: AudioBuffer, force = false): boolean {
    const c = this.audio?.context;
    const bus = this.audio?.speech;
    if (!c || !bus || !this.open || performance.now() - line.said > LATE || this.far(line) > REACH) return false;
    let when = c.currentTime + 0.005;
    if (this.now) {
      if (!force && (!line.direct || this.now.line.direct)) return false;
      this.end(this.now);
      when += FADE + 0.02;
    }
    const source = new AudioBufferSourceNode(c, { buffer: clip, detune: line.tone ?? 0 });
    const level = new GainNode(c, { gain: this.loud(line) });
    const fade = new GainNode(c);
    source.connect(fade).connect(level);
    if (line.at) {
      // only left and right come from the panner; how loud follows the player, not the camera behind him
      level.connect(new PannerNode(c, { panningModel: 'equalpower', rolloffFactor: 0, positionX: line.at.x, positionY: line.at.y, positionZ: line.at.z })).connect(bus);
    } else level.connect(bus);
    const me: Playing = { line, source, level, fade };
    source.onended = () => {
      level.disconnect();
      if (this.now !== me) return;
      this.now = null;
      this.audio?.duck(false);
    };
    source.start(when);
    this.now = me;
    this.audio?.duck(true);
    return true;
  }

  private loud(l: Line): number {
    return LEVEL * Math.min(1, Math.max(0, 1 - (this.far(l) - 2) / (REACH - 1))) ** 1.5;
  }

  private end(p: Playing): void {
    const t = p.source.context.currentTime;
    p.fade.gain.setValueAtTime(1, t);
    p.fade.gain.linearRampToValueAtTime(0, t + FADE);
    p.source.stop(t + FADE);
  }

  private silence(): void {
    this.pick = this.want = null;
    if (!this.now) return;
    // with the tab hidden the audio clock may stand still: no ramp then, or its rest would be heard on return
    if (document.hidden) this.now.level.disconnect();
    this.end(this.now);
    this.now = null;
    this.audio?.duck(false);
  }

  /** the list of clips, once: at the press of the start button, so it is there for the first line */
  private ask(): void {
    if (this.asked || !this.on) return;
    this.asked = true;
    void json<{ v: string; keys: string }>('voices/index.json?i')
      .then(({ v, keys }) => {
        this.version = v;
        this.keys = new Set(keys.match(new RegExp(`.{${KEY_LENGTH}}`, 'g')));
        if (this.ahead) this.prepare(this.ahead);
      })
      .catch(() => {}); // no clips in this copy: a game with bubbles only
  }

  update(): void {
    // without the UI (tests with ?only=) nobody presses start
    if (!this.started && this.game.frame > 5 && !this.game.services.has('ui')) this.started = true;
    if (!this.open) return;
    this.ask();
    const p = this.pick;
    if (p && performance.now() - p.said >= MOMENT) {
      this.pick = null;
      this.want = p;
      void this.fetch();
    }
    if (this.now) this.now.level.gain.setTargetAtTime(this.loud(this.now.line), this.now.source.context.currentTime, 0.06);
  }

  // ------------------------------------------------------------------ for tests and other plugins

  /** the line being spoken, or null */
  get speaking(): { who: string; text: string; voice: Voice; key: string; direct: boolean } | null {
    return this.now?.line ?? null;
  }
  /** how many clips this copy of the game has; -1 until the index is in */
  get count(): number {
    return this.keys?.size ?? -1;
  }
}

export default function install(game: Game): void {
  game.services.set('voice', game.add(new Voices(game)));
}
