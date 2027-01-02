// "Birthday GPL": a three-lane rhythm game. Kicks come from the left, at the legs, or from the right; the
// matching control on the beat dodges them. Nothing here knows the game object, callbacks carry everything out.
import { $, html, setText } from '../../ui/dom';
import './games.css';

export type Lane = 0 | 1 | 2;
export interface Opts {
  seed?: number;
  /** beats per minute */
  bpm?: number;
  /** number of notes in the chart */
  kicks?: number;
  lives?: number;
  /** called when the kick reaches the player (the hit line), or 140 ms later when nothing was pressed */
  onKick?: (lane: Lane, dodged: boolean) => void;
  sfx?: (name: string, volume?: number, pitch?: number) => void;
  paused?: () => boolean;
}
export interface Result {
  won: boolean;
  stopped?: boolean;
  dodged: number;
  hit: number;
  bestStreak: number;
  perfect: number;
}
export interface GameHandle<R> {
  done: Promise<R>;
  stop(): void;
}

const PERFECT = 70;
const GOOD = 140;
/** beats before the first note: the rule is on screen, then 3-2-1 */
const LEAD = 8;
/** a frame longer than this (a hidden tab, a stall) does not move the song on */
const MAX_GAP = 250;
const KEYS: Record<string, Lane> = { KeyA: 0, ArrowLeft: 0, KeyW: 1, Space: 1, ArrowUp: 1, KeyD: 2, ArrowRight: 2 };
const LANES = ['Left', 'Jump', 'Right'] as const;
const KBD = ['A', 'W', 'D'] as const;
const arrow = '<svg class="bu-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
const balloon = '<svg viewBox="0 0 16 22" aria-hidden="true"><path class="b" d="M8 1.2c3.6 0 6 2.6 6 6 0 3.7-3 7.3-6 7.3S2 10.9 2 7.2c0-3.4 2.4-6 6-6z"/><path class="s" d="M8 14.5v1.5M8 16c-2 1.7 2 2.8 0 5"/></svg>';

function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Times in ms from the start of the song, all on the half-beat grid. */
export function makeChart(seed: number, bpm: number, kicks: number): { t: number; lane: Lane }[] {
  const rnd = mulberry32(seed);
  const beat = 60000 / bpm;
  // gaps in beats after each note; a section is a share of the notes, with a breather before the next one
  const sections = [
    { share: 0.37, gaps: [[2]] },
    { share: 0.25, gaps: [[1, 1, 1, 3], [1, 1, 2, 2]] },
    { share: 0.2, gaps: [[1, 1.5, 0.5, 3], [1.5, 0.5, 1, 3]] },
    { share: 1, gaps: [[1, 0.5, 0.5, 2], [0.5, 1, 0.5, 2], [1, 1, 0.5, 1.5]] },
  ];
  const BREATH = 8;
  const out: { t: number; lane: Lane }[] = [];
  let at = LEAD;
  let lastGap = BREATH;
  let prev = -1;
  let same = 0;
  sections.forEach((s, k) => {
    const n = k === 3 ? kicks - out.length : Math.round(kicks * s.share);
    let bar: number[] = [];
    for (let i = 0; i < n; i++) {
      let lane = Math.floor(rnd() * 3);
      // never three in a row, and a quick one always changes side so the two notes do not overlap
      if (lane === prev && (same >= 2 || lastGap < 1)) lane = (lane + 1 + Math.floor(rnd() * 2)) % 3;
      same = lane === prev ? same + 1 : 1;
      prev = lane;
      out.push({ t: at * beat, lane: lane as Lane });
      if (!bar.length) bar = s.gaps[Math.floor(rnd() * s.gaps.length)].slice();
      lastGap = i === n - 1 ? BREATH : bar.shift()!;
      // a breather always starts again on a full beat
      at = i === n - 1 ? Math.ceil(at) + BREATH : at + lastGap;
    }
  });
  return out;
}

interface Note {
  t: number;
  lane: Lane;
  state: 'due' | 'dodged' | 'hit';
  perfect: boolean;
  /** the outcome has been counted and reported */
  fired: boolean;
  el: HTMLElement | null;
}

export function play(host: HTMLElement, opts: Opts = {}): GameHandle<Result> {
  const bpm = opts.bpm ?? 112;
  const beat = 60000 / bpm;
  const lives = opts.lives ?? 5;
  const sfx = opts.sfx ?? (() => {});
  const chart = makeChart(opts.seed ?? 1, bpm, opts.kicks ?? 36);
  const notes: Note[] = chart.map((c) => ({ ...c, state: 'due', perfect: false, fired: false, el: null }));
  const lastT = notes.length ? notes[notes.length - 1].t : 0;

  const root = html(`<div class="mg mg-gpl">
    <div class="mg-gpl-banner bu-board" aria-live="polite"><b></b><span></span></div>
    <div class="mg-gpl-strip bu-board">
      <div class="mg-gpl-lives" role="img">${`<i>${balloon}</i>`.repeat(lives)}</div>
      <div class="mg-gpl-streak"><small>Streak</small><b>0</b></div>
      <div class="mg-gpl-word"></div>
      <div class="mg-gpl-track">
        <div class="mg-gpl-lane" data-l="0"></div><div class="mg-gpl-lane" data-l="1"></div><div class="mg-gpl-lane" data-l="2"></div>
        <div class="mg-gpl-line"></div>
      </div>
      <div class="mg-gpl-btns">${LANES.map((n, i) => `<button type="button" data-l="${i}">${arrow}<span>${n}</span><kbd>${KBD[i]}</kbd></button>`).join('')}</div>
      <div class="mg-gpl-bar"><i></i></div>
    </div>
  </div>`);
  const banner = $(root, '.mg-gpl-banner');
  const strip = $(root, '.mg-gpl-strip');
  const track = $(root, '.mg-gpl-track');
  const line = $(root, '.mg-gpl-line');
  const word = $(root, '.mg-gpl-word');
  const streakEl = $(root, '.mg-gpl-streak b');
  const livesEl = $(root, '.mg-gpl-lives');
  const bar = $(root, '.mg-gpl-bar i');
  const laneEls = [...root.querySelectorAll<HTMLElement>('.mg-gpl-lane')];
  const btns = [...root.querySelectorAll<HTMLButtonElement>('.mg-gpl-btns button')];
  host.appendChild(root);

  const res: Result = { won: false, dodged: 0, hit: 0, bestStreak: 0, perfect: 0 };
  let streak = 0;
  let t = 0;
  let last = performance.now();
  let raf = 0;
  let over = false;
  let endAt = Infinity;
  let closed = false;
  let beatNo = -1;
  let lineY = 0;
  let look = 1500;
  let wordUntil = 0;
  let resolve!: (r: Result) => void;
  const done = new Promise<Result>((r) => (resolve = r));

  const frozen = () => opts.paused?.() === true;
  const now = () => (frozen() ? t : t + Math.min(MAX_GAP, performance.now() - last));

  const measure = () => {
    lineY = line.offsetTop + line.offsetHeight / 2;
    // the same speed on every screen, as far as the track allows
    look = Math.min(1900, Math.max(1150, lineY * 11));
  };
  const showLives = () => {
    [...livesEl.children].forEach((c, i) => c.classList.toggle('gone', i >= lives - res.hit));
    livesEl.setAttribute('aria-label', `${Math.max(0, lives - res.hit)} lives`);
  };
  const say = (text: string, kind: string, ms = 620) => {
    word.textContent = text;
    word.className = 'mg-gpl-word';
    void word.offsetWidth; // restart the pop
    word.className = `mg-gpl-word on ${kind}`;
    wordUntil = t + ms;
  };
  const showBanner = (big: string, small: string) => {
    setText($(banner, 'b'), big);
    setText($(banner, 'span'), small);
    banner.classList.add('on');
  };

  /** the kick arrives */
  const fire = (n: Note) => {
    n.fired = true;
    const dodged = n.state === 'dodged';
    if (dodged) {
      res.dodged++;
      if (n.perfect) res.perfect++;
      res.bestStreak = Math.max(res.bestStreak, ++streak);
      say(n.perfect ? 'Ekdum clean!' : 'Bach gaya!', n.perfect ? 'top' : 'good');
      sfx('swish', 0.7, n.perfect ? 1.15 : 1);
    } else {
      res.hit++;
      streak = 0;
      say('Lag gayi!', 'bad');
      sfx('thud', 0.9);
      strip.classList.remove('shake');
      void strip.offsetWidth;
      strip.classList.add('shake');
      showLives();
    }
    setText(streakEl, String(streak));
    streakEl.parentElement!.classList.toggle('hot', streak >= 5);
    opts.onKick?.(n.lane, dodged);
    if (!closed && res.hit >= lives) end(false);
  };

  /** `stamp`: when the key or finger really went down, so a slow frame does not make the press late */
  const press = (lane: Lane, stamp = performance.now()) => {
    if (over || frozen()) return;
    const b = btns[lane];
    b.classList.add('down');
    laneEls[lane].classList.add('down');
    const at = t + Math.max(-MAX_GAP, Math.min(MAX_GAP, stamp - last));
    let best: Note | null = null;
    for (const n of notes) {
      if (n.t - at > GOOD) break;
      if (n.state !== 'due' || at - n.t > GOOD) continue;
      // two notes can be inside the window off the beat: the one this key belongs to counts first
      if (!best || (n.lane === lane && best.lane !== lane) || ((n.lane === lane) === (best.lane === lane) && Math.abs(n.t - at) < Math.abs(best.t - at))) best = n;
    }
    if (!best) return;
    best.state = best.lane === lane ? 'dodged' : 'hit';
    best.perfect = best.state === 'dodged' && Math.abs(best.t - at) <= PERFECT;
    best.el?.classList.add(best.state);
    if (at >= best.t) fire(best);
  };
  const release = (lane: Lane) => {
    btns[lane].classList.remove('down');
    laneEls[lane].classList.remove('down');
  };

  const end = (won: boolean) => {
    if (over) return;
    over = true;
    res.won = won;
    endAt = t + 1900;
    root.classList.add('over');
    if (won) showBanner('Happy birthday!', `${res.dodged} dodged, ${res.hit} landed. Now cut the cake.`);
    else showBanner('GPL done!', 'It is your birthday. This much is fair.');
    sfx(won ? 'cheer' : 'whistle', 0.8);
  };

  const onBeat = (k: number) => {
    sfx('tick', 0.25, k % 4 === 0 ? 1.2 : 1);
    line.classList.toggle('beat', k % 2 === 0);
    const left = LEAD - k;
    if (left >= 1 && left <= 3) {
      banner.classList.remove('on');
      say(String(left), 'count', beat * 0.9);
      return;
    }
    // the first beat after the last note of a section: say that there is time to breathe
    const next = notes.find((n) => !n.fired);
    if (next && k > LEAD && next.t - k * beat > beat * 6.4 && next.t - k * beat < beat * 7.5) say('Saans le le...', 'calm', beat * 3.5);
  };

  const frame = () => {
    raf = requestAnimationFrame(frame);
    const p = performance.now();
    if (!frozen()) t += Math.min(MAX_GAP, p - last);
    last = p;
    if (!over) {
      const k = Math.floor(t / beat);
      if (k > beatNo) {
        beatNo = k;
        onBeat(k);
      }
    }
    for (const n of notes) {
      if (over) break;
      if (n.t - t > look) break;
      if (n.fired) continue;
      if (n.state === 'due' && t - n.t > GOOD) {
        n.state = 'hit';
        n.el?.classList.add('hit');
      }
      if (n.state !== 'due' && t >= n.t) fire(n);
    }
    if (closed) return;
    for (const n of notes) {
      const d = n.t - t;
      if (d > look) break;
      if (d < -420) {
        n.el?.remove();
        n.el = null;
        continue;
      }
      if (!n.el) {
        n.el = html(`<div class="mg-gpl-note" data-l="${n.lane}">${arrow}</div>`);
        laneEls[n.lane].appendChild(n.el);
      }
      // a judged note stays on the line while it fades
      const y = n.state === 'dodged' && d < 0 ? lineY : lineY * (1 - d / look);
      n.el.style.transform = `translate3d(-50%, calc(${y.toFixed(1)}px - 50%), 0)`;
    }
    if (word.classList.contains('on') && t > wordUntil) word.classList.remove('on');
    bar.style.transform = `scaleX(${Math.min(1, t / (lastT + beat)).toFixed(4)})`;
    if (!over && t > lastT + beat * 1.5) end(true);
    if (t >= endAt) finish(res);
  };

  const onKey = (e: KeyboardEvent) => {
    const lane = KEYS[e.code];
    if (lane === undefined || frozen() || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) press(lane, e.timeStamp);
  };
  // the release goes on to the game too, so a key held since before the song does not stay down there
  const onKeyUp = (e: KeyboardEvent) => {
    const lane = KEYS[e.code];
    if (lane !== undefined) release(lane);
  };
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest<HTMLElement>('.mg-gpl-btns button, .mg-gpl-lane');
    if (b) press(Number(b.dataset.l) as Lane, e.timeStamp);
  };
  const onUp = () => ([0, 1, 2] as Lane[]).forEach(release);

  const finish = (r: Result) => {
    if (closed) return;
    closed = over = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
    window.removeEventListener('resize', measure);
    root.remove();
    if (w.__gpl === probe) delete w.__gpl;
    resolve(r);
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
  window.addEventListener('resize', measure);
  strip.addEventListener('pointerdown', onDown);

  const w = window as unknown as { __gpl?: unknown };
  const probe = { chart, now, press: (lane: number) => (press(lane as Lane), setTimeout(release, 90, lane as Lane)) };
  w.__gpl = probe;

  measure();
  showLives();
  showBanner('Birthday GPL!', 'Press the button for the side the kick comes from, just as it reaches the line.');
  raf = requestAnimationFrame(frame);
  return { done, stop: () => finish({ ...res, won: false, stopped: true }) };
}
