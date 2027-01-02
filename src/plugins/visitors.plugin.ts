// Counts visitors and what they explore (docs/ANALYTICS.md). The sending, and every reason not to send, is in
// core/analytics.ts; this file only decides which moments are worth an event. Without a key it does nothing.
//
// Service `visitors` (type Visitors in core/analytics.ts): the "Don't count me" switch and what the title may promise.
import type { Game } from '../core/game';
import { Analytics, source, type Props } from '../core/analytics';
import { isPhone } from '../core/quality';
import { Save } from '../core/save';

// before the interface: its title screen asks for the service, and its `start` must not be missed
export const order = 10;

const PROGRESS_S = 120;
/** hands off for this long: the clock of active minutes stops */
const IDLE_MS = 60000;
/** the same thing done again and again is counted three times at most */
const REPEATS = 3;

const counter = new Analytics();
// this module is loaded in the page's first second, so somebody who gives up while the campus loads is counted too
counter.capture('visit', { source: source(), device: isPhone() ? 'phone' : 'computer', returning: counter.known || new Save('bgr').get<unknown>('played', false) === true });

/** ids only: a text that strays in here is cut down to harmless letters */
const tidy = (v: unknown): string => String(v ?? '').replace(/[^\w:.-]/g, '').slice(0, 48);

export default function install(game: Game): void {
  game.services.set('visitors', counter);
  if (counter.state === 'none' || counter.state === 'signal') return;

  const { events, places } = game;
  let started = false;
  let active = 0;
  let input = performance.now();
  let nextProgress = PROGRESS_S;
  let scan = 0;
  let frames = 0;
  let measured = 0;
  let told = false;
  let left: { item: NonNullable<ReturnType<Analytics['capture']>>; minutes: number } | null = null;
  let known = new Set(places.visited);
  const rooms = new Set<string>();
  const done = new Map<string, number>();

  const listed = places.list.filter((p) => p.listed !== false);
  const seen = (): number => listed.reduce((n, p) => n + (places.isVisited(p.id) ? 1 : 0), 0);
  const minutes = (): number => Math.round(active / 6) / 10;
  const progress = () => {
    const n = seen();
    return { minutes: minutes(), places: n, percent: listed.length ? Math.round((n / listed.length) * 100) : 0 };
  };

  const touched = (): void => {
    input = performance.now();
  };
  for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove']) window.addEventListener(e, touched, { passive: true, capture: true });

  // ---- places: read from the list itself, because landmarks also tick places off without an event
  const newPlaces = (): void => {
    if (places.visited.size === known.size) return;
    if (places.visited.size > known.size) {
      let n = seen();
      const fresh = listed.filter((p) => places.isVisited(p.id) && !known.has(p.id));
      n -= fresh.length;
      for (const p of fresh) counter.capture('place_first_visit', { place: p.id, places: ++n, minutes: minutes() });
    }
    known = new Set(places.visited);
  };

  // ---- the player pressed the button (or, on a test URL, the game went straight in)
  let room = '';
  const enterRoom = (id: string): void => {
    if (!id || rooms.has(id)) return;
    rooms.add(id);
    counter.capture('interior_enter', { interior: id });
  };
  events.onAny('start', (e: { returning?: boolean }) => {
    if (started) return;
    started = true;
    touched();
    const who = game.save.get<{ name?: unknown; batch?: unknown }>('idcard', {});
    // only whether there is a name: the name itself never leaves the device
    const p: Props = { returning: !!e?.returning, name_given: typeof who?.name === 'string' && who.name !== '' };
    if (typeof who?.batch === 'number' || who?.batch === 'visitor') p.batch = String(who.batch);
    counter.capture('enter', p);
    enterRoom(room);
    counter.release();
  });
  events.on('interior', (e) => {
    room = tidy(e.id);
    if (started) enterRoom(room);
  });

  // ---- things done
  const did = (type: string, id: string): void => {
    if (!started) return;
    const k = `${type} ${id}`;
    const n = done.get(k) ?? 0;
    if (n >= REPEATS) return;
    done.set(k, n + 1);
    counter.capture('activity', { type, id });
  };
  events.onAny('quicktravel', (e) => did('quick_travel', tidy(e?.id)));
  events.onAny('nabDid', (e) => did('nab', tidy(e?.id)));
  events.onAny('mission', (e) => did(`mission_${tidy(e?.type)}`, tidy(e?.id)));
  events.onAny('challenge', (e) => did(e?.type === 'end' ? 'challenge_end' : 'challenge_start', tidy(e?.id)));
  events.onAny('bought', (e) => did('shop', tidy(`${e?.shop}:${e?.item}`)));
  events.onAny('foodEaten', (e) => did('food', tidy(`${e?.joint}:${e?.item}`)));
  events.onAny('photoTaken', () => did('photo', places.current?.id ?? 'campus'));
  events.on('callFriend', (e) => did('call', tidy(e.id)));
  events.on('mount', (e) => {
    if (e.vehicle) did('cycle', e.vehicle);
  });
  events.onAny('idcard', (e: { how?: string; format?: string }) => counter.capture(e?.how === 'shared' ? 'card_shared' : 'card_saved', { format: tidy(e?.format) }));

  // ---- the end, as far as a browser tells: the tab is hidden or closed. If the player comes back the same event is renewed.
  counter.onHide = () => {
    if (!started) return;
    newPlaces();
    const p = { ...progress(), last_place: places.current?.id ?? places.nearest(game.player.body.position.x, game.player.body.position.z, 200)?.id ?? 'campus' };
    if (!left) {
      const item = counter.capture('leave', p);
      if (item) left = { item, minutes: p.minutes };
    } else if (left.minutes !== p.minutes) {
      left.minutes = p.minutes;
      counter.renew(left.item, p);
    }
  };

  game.add({
    // (not called while paused, and no frames are drawn in a hidden tab: menus and other tabs are not playing time)
    update(dt) {
      if (!started) return;
      if (game.player.speed > 0.5) touched();
      if (performance.now() - input < IDLE_MS) active += dt;
      if (!told) {
        // the first seconds are still loading models
        if (active > 5) {
          frames++;
          measured += dt;
        }
        if (active >= 60) {
          told = true;
          const fps = frames / Math.max(0.001, measured);
          counter.capture('performance', { tier: game.quality.tier, fps: fps < 20 ? 'under 20' : fps < 30 ? '20-29' : fps < 45 ? '30-44' : fps < 55 ? '45-54' : '55+' });
        }
      }
      if ((scan -= dt) > 0) return;
      scan = 1;
      newPlaces();
      if (active >= nextProgress) {
        nextProgress += PROGRESS_S;
        counter.capture('progress', progress());
      }
    },
  });
}
