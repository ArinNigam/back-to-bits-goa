// "Sem 5": the story missions. Nine of them, one after the other, each with an opening scene, a play part and an
// ending (or a failure scene and a Retry).
//
//   missions/engine.ts    Ctx: the helpers a mission is written with
//   missions/hud.ts       objective board, scene bars, cards
//   missions/stealth.ts   patrols that must not see you
//   missions/beacons.ts   light columns
//   missions/story.ts     the nine missions
//   missions/games/*      the mini-games some of them use
//
// A mission starts at its blue light column (E) or from Esc > Story. Progress is saved (save key `missions`).
// Silent on test and screenshot URLs (`freeze`, `at=`, `cam=`) unless `missions=1`; `mission=<id>` starts one at once,
// `mskip=1` skips its opening scene.
// Other plugins and tests: game.service('missions') -> { list, state, start(id, opts), stop(), ctx, done, respect, reset }.
// Events: `mission { type: 'start' | 'pass' | 'fail' | 'quit', id, reason? }`.
import type { Game } from '../core/game';
import { $, esc, html, icon } from './ui/dom';
import type { Modal } from './ui/shell';
import { Beacons } from './missions/beacons';
import { Abort, Ctx, Failed, type MissionDef, type Phase } from './missions/engine';
import { Hud } from './missions/hud';
import { MISSIONS, SEM_END } from './missions/story';

export const order = 135;

interface Saved {
  done: string[];
  respect: number;
  fails: Record<string, number>;
  /** the call for this mission has been heard */
  called: string[];
}
interface UiApi {
  open(id: string, arg?: string): void;
  close(): void;
  addModal?(m: Modal): void;
}
interface ModesApi {
  runner?: { run: unknown; quit(): void };
}

const BLUE = 0x49c8ff;
const BOOK = '<svg class="bu-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5c3-1.2 5.5-.8 8 1 2.5-1.8 5-2.2 8-1V19c-3-1.2-5.500-.8-8 1-2.500-1.800-5-2.200-8-1zM12 6.500V20"/></svg>';

export default function install(game: Game): void {
  const url = game.url;
  const quiet = (url.has('freeze') || url.has('at') || url.has('cam')) && url.get('missions') !== '1';
  if (quiet) {
    game.services.set('missions', { quiet: true, list: MISSIONS });
    return;
  }
  const root = document.querySelector<HTMLElement>('#ui .bu');
  if (!root) return;
  const ui = game.service<UiApi>('ui');
  const hud = new Hud(game, root);
  const beacons = new Beacons(game);
  const saved: Saved = { done: [], respect: 0, fails: {}, called: [], ...game.save.get<Partial<Saved>>('missions', {}) };
  const store = (): void => game.save.set('missions', saved);

  let phase: Phase = 'idle';
  let ctx: Ctx | null = null;
  let current: MissionDef | null = null;
  let runId = 0;
  let before: { hours: number; scale: number } | null = null;

  const next = (): MissionDef | null => MISSIONS.find((m) => !saved.done.includes(m.id)) ?? null;
  const unlocked = (m: MissionDef): boolean => saved.done.includes(m.id) || next()?.id === m.id;
  const emit = (type: string, id: string, extra: Record<string, unknown> = {}): void => game.events.emitAny('mission', { type, id, ...extra });

  // ---------------------------------------------------------------- the start marker of the next mission
  let markOff: (() => void) | null = null;
  let markFor: string | null = null;
  const markPos = { x: 0, y: -999, z: 0 };
  game.interact.add({
    id: 'missions:start',
    position: markPos,
    radius: 1.8,
    priority: 2,
    maxDy: 2.4,
    label: () => (phase === 'idle' && markFor ? `Start mission: ${MISSIONS.find((m) => m.id === markFor)?.title ?? ''}` : null),
    onUse: () => {
      if (markFor) void start(markFor);
    },
  });
  const placeMarker = (): void => {
    const m = phase === 'idle' ? next() : null;
    let p: { x: number; y: number; z: number } | null = null;
    try {
      p = m ? m.marker(game) : null;
    } catch {
      p = null;
    }
    const key = m && p ? `${m.id}:${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : null;
    if (key === markKey) return;
    markKey = key;
    markOff?.();
    markOff = null;
    markFor = null;
    markPos.y = -999;
    game.events.emitAny('marker', { id: 'missions:next', remove: true });
    if (!m || !p) return;
    markFor = m.id;
    markPos.x = p.x;
    markPos.y = p.y;
    markPos.z = p.z;
    markOff = beacons.add(p, BLUE, 26);
    game.events.emitAny('marker', { id: 'missions:next', position: { x: p.x, z: p.z }, label: `Mission: ${m.title}`, color: '#2f9fe0', kind: 'mission' });
  };
  let markKey: string | null = null;

  // ---------------------------------------------------------------- running one
  const restore = (): void => {
    if (before) {
      game.env.setTime(before.hours);
      game.env.timeScale = before.scale;
      before = null;
    }
    game.input.uiCapture = false;
    hud.end();
  };

  async function start(id: string, opts: { skip?: boolean } = {}): Promise<boolean> {
    const def = MISSIONS.find((m) => m.id === id);
    if (!def || phase !== 'idle') return false;
    const p = game.player;
    const modes = game.service<ModesApi>('modes');
    if (modes?.runner?.run) modes.runner.quit();
    if (p.mode === 'cycle') game.service<{ dismount(): boolean }>('cycle')?.dismount();
    if (p.mode !== 'foot' || p.externalControl) {
      game.events.emit('toast', { text: 'Get up first, then start the mission.', kind: 'warn' });
      return false;
    }
    for (let i = 0; i < 6 && root!.dataset.modal; i++) ui?.close();
    const my = ++runId;
    current = def;
    before = { hours: game.env.hours, scale: game.env.timeScale };
    game.env.timeScale = 0;
    const c = (ctx = new Ctx(game, def, hud, beacons));
    placeMarker();
    emit('start', id);
    let outcome: 'pass' | 'fail' | 'quit' = 'quit';
    let failure: Failed | null = null;
    try {
      phase = 'intro';
      placeMarker();
      hud.begin(`Mission ${def.n} · ${def.title}`);
      c.clock(def.hours);
      c.cine(true);
      c.skipping = !!opts.skip;
      if (!c.skipping) await c.card(def.date, `Mission ${def.n}`, 2.2);
      await def.intro(c);
      hud.fade(false, 0.3);
      c.cine(false);
      phase = 'play';
      hud.announce(`MISSION ${def.n}`, def.title);
      if (opts.skip) c.toast(def.brief, 6000);
      await def.play(c);
      c.endPlay();
      phase = 'outro';
      c.cine(true);
      await def.outro(c);
      outcome = 'pass';
    } catch (err) {
      if (err instanceof Failed) {
        outcome = 'fail';
        failure = err;
        c.endPlay();
        phase = 'fail';
        try {
          c.cine(true);
          c.skipping = false;
          await def.failScene?.(c, err.reason);
        } catch (e2) {
          if (!(e2 instanceof Abort)) console.error('[missions] fail scene', e2);
          if (e2 instanceof Abort) outcome = 'quit';
        }
      } else if (!(err instanceof Abort)) console.error(`[missions] ${id}`, err);
    }
    if (my !== runId) return false;
    // ---- the card
    c.cine(false);
    const frozen = game.player.mode === 'foot';
    if (frozen) game.player.mode = 'frozen';
    const finish = (): void => {
      if (my !== runId) return; // stopped or reset while the card was up
      if (frozen && game.player.mode === 'frozen') game.player.mode = 'foot';
      c.dispose();
      ctx = null;
      current = null;
      phase = 'idle';
      restore();
      placeMarker();
    };
    if (outcome === 'pass') {
      const first = !saved.done.includes(id);
      if (first) {
        saved.done.push(id);
        saved.respect += def.respect;
      }
      store();
      emit('pass', id);
      phase = 'card';
      game.events.emitAny('sfx', { name: 'cheer', volume: 0.6 });
      game.events.emitAny('keepsake', { id: `mission:${id}`, title: `Mission ${def.n}: ${def.title}`, text: def.passed });
      const last = id === MISSIONS[MISSIONS.length - 1].id;
      hud.passed({ title: def.title, text: def.passed, respect: def.respect, extra: last ? SEM_END : '' }, () => {
        finish();
        const n = next();
        if (n && first) setTimeout(() => announce(n), 2500);
      });
    } else if (outcome === 'fail' && failure) {
      saved.fails[id] = (saved.fails[id] ?? 0) + 1;
      store();
      emit('fail', id, { reason: failure.reason });
      phase = 'card';
      game.events.emitAny('sfx', { name: 'thud', volume: 0.7 });
      hud.failed(
        { title: def.title, text: failure.text },
        () => {
          finish();
          void start(id, { skip: true });
        },
        finish,
      );
    } else {
      emit('quit', id);
      finish();
    }
    return outcome === 'pass';
  }

  function stop(): void {
    if (phase === 'idle' || !ctx) return;
    runId++;
    const c = ctx;
    if (current) emit('quit', current.id);
    ctx = null;
    current = null;
    phase = 'idle';
    c.dispose();
    if (game.player.mode === 'frozen') game.player.mode = 'foot';
    restore();
    placeMarker();
  }

  /** The call that announces a mission: a card at the top, and its marker on the map. */
  function announce(m: MissionDef): void {
    if (saved.called.includes(m.id) || phase !== 'idle') return;
    saved.called.push(m.id);
    store();
    game.events.emitAny('sfx', { name: 'phone_ring', volume: 0.5 });
    const box = document.querySelector('#ui > .toasts');
    if (!box) return;
    const card = html(`<div class="toast bu-postcard ms-note"><span class="bu-stamp" style="--c:#2f9fe0">${BOOK}</span><span class="bu-post-t"><small>New mission · ${esc(m.date)}</small><b>${esc(m.title)}</b><em>${esc(m.where)}. Look for the blue light, or Esc &gt; Story.</em></span></div>`);
    box.appendChild(card);
    setTimeout(() => card.classList.add('out'), 7600);
    setTimeout(() => card.remove(), 8100);
  }

  // ---------------------------------------------------------------- the list (Esc > Story)
  const section = html('<section class="bu-center" role="dialog" aria-label="Story"><div class="bu-panel ms-panel"></div></section>');
  const panel = $(section, '.ms-panel');
  const draw = (): void => {
    const n = next();
    const rows = MISSIONS.map((m) => {
      const done = saved.done.includes(m.id);
      const open = unlocked(m);
      const right = done ? 'Done · Replay' : open ? 'Start' : 'Locked';
      return `<button type="button" class="ms-row${done ? ' done' : ''}" data-id="${m.id}"${open ? '' : ' disabled'}><i>${done ? icon('check') : m.n}</i><span><small>${esc(m.date)}</small><b>${esc(open ? m.title : '? ? ?')}</b><em>${esc(open ? m.brief : 'Finish the earlier missions first.')}</em></span><span>${right}</span></button>`;
    }).join('');
    const running = current ? `<div class="md-now"><span>Running: ${esc(current.title)}</span><button type="button" class="bu-btn alt" data-a="quit">Quit mission</button></div>` : '';
    panel.innerHTML = `<header><div style="flex:1;min-width:0"><h2>Sem 5</h2><p class="md-sub">MSc Maths + EEE, third year. CGPA 6.45. This sem something has to change.</p><p class="ms-stat"><span>Missions ${saved.done.length}/${MISSIONS.length}</span><span>Respect ${saved.respect}</span>${n ? `<span>Next: ${esc(n.where)}</span>` : '<span>Sem over!</span>'}</p></div><button type="button" class="bu-x" data-a="close" aria-label="Close">${icon('close')}</button></header>
      <div class="md-body">${running}<div class="ms-list">${rows}</div></div>`;
  };
  section.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'close') ui?.close();
    else if (a === 'quit') {
      stop();
      draw();
    }
    const row = t.closest<HTMLButtonElement>('.ms-row');
    if (row && !row.disabled && row.dataset.id) {
      const id = row.dataset.id;
      stop();
      for (let i = 0; i < 6 && root.dataset.modal; i++) ui?.close();
      setTimeout(() => void start(id), 60);
    }
  });
  ui?.addModal?.({ id: 'missions', el: section, pause: true, onOpen: draw });
  const tiles = root.querySelector('.bu-pause .bu-tiles');
  if (tiles) tiles.prepend(html(`<button type="button" class="md-tile" data-open="missions">${BOOK}<b>Story</b></button>`));

  // challenges and missions do not mix: a challenge's beacon is silent while a mission runs
  const muteBefore = game.interact.mute;
  game.interact.mute = (id) => (phase !== 'idle' && (id.startsWith('modes:') || id === 'missions:start')) || !!muteBefore?.(id);
  game.events.onAny('challenge', (e: { type?: string }) => {
    if (e?.type === 'start' && phase !== 'idle') stop();
  });
  game.events.on('photoMode', (e) => beacons.setShow(!e.on));
  game.events.on('heroLoaded', () => (replace = 0.5));
  let started = url.has('freeze') || url.has('cam');
  game.events.onAny('start', () => {
    started = true;
    replace = 0.4;
  });

  let replace = 1;
  let callIn = 12;
  game.add({
    update(dt) {
      beacons.update(game.elapsed);
      ctx?.update(dt);
      if (phase !== 'idle' && current) game.env.timeScale = 0;
      if (replace > 0 && (replace -= dt) <= 0) {
        placeMarker();
        replace = 3;
      }
      // the first call comes a little after the game has begun
      if (started && phase === 'idle' && game.player.mode !== 'frozen' && callIn > 0 && (callIn -= dt) <= 0) {
        const n = next();
        if (n) announce(n);
      }
    },
  });

  const api = {
    quiet: false,
    list: MISSIONS,
    hud,
    start,
    stop,
    get state() {
      return phase;
    },
    get ctx() {
      return ctx;
    },
    get current() {
      return current?.id ?? null;
    },
    get done() {
      return [...saved.done];
    },
    get respect() {
      return saved.respect;
    },
    reset() {
      stop();
      saved.done = [];
      saved.respect = 0;
      saved.fails = {};
      saved.called = [];
      store();
      placeMarker();
    },
    /** for tests: mark the missions before this one as done */
    unlock(id: string) {
      for (const m of MISSIONS) {
        if (m.id === id) break;
        if (!saved.done.includes(m.id)) saved.done.push(m.id);
      }
      placeMarker();
    },
  };
  game.services.set('missions', api);

  const auto = url.get('mission');
  if (auto) {
    api.unlock(auto);
    const go = (): void => void game.heroes.whenLoaded('ah_hostel').then(() => setTimeout(() => void start(auto, { skip: url.get('mskip') === '1' }), 600));
    if (started) go();
    else game.events.onAny('start', go);
  }
}
