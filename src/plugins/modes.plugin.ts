// Reasons to play: challenges with medals, things to find, postcards to post, a gentle first ten minutes,
// and a word from the guard when you come back late.
//
//   modes/challenges.ts  the challenges and the runner (start, clock, targets, medals, bests)
//   modes/items.ts       the hand-placed collectibles, the note pages and the postcard lines
//   modes/world.ts       beacons, target lights, pages and glints in the 3D world (4 draw calls)
//   modes/screens.ts     run tracker, panel, album page, pause tiles, postcard composer
//   modes/art.ts         the pictures people share: postcard, campus card, medal card (2D canvas)
//   modes/thread.ts      the first-ten-minutes goals
//   modes/night.ts       the night-out
//   modes/store.ts       what is remembered between visits (save key `modes`)
//
// Start a challenge at its glowing beacon (E) or from Esc > Challenges. R restarts, Q twice gives up.
// Everything is saved, and "Yaadein mitao" in the settings clears it together with the album.
//
// Silent on test and screenshot URLs (`freeze`, `at=`, `cam=`): no beacons, glints, goals or toasts.
// `modes=1` turns it back on for this plugin's own tests.
//
// Other plugins: game.service('modes') -> { quiet, runner, store, start(id), stop(), found(), reset(),
// postcard(format), campusCard(format) }. Events: `challenge { type: 'start' | 'end', id, ... }`;
// it listens to `keepsake { id, title, text, place? }` from anyone and keeps those moments in the album.
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Format } from './modes/art';
import { Runner } from './modes/challenges';
import { ITEMS, PAGES } from './modes/items';
import { NightOut } from './modes/night';
import { confetti, MEDAL, Screens, toastCard } from './modes/screens';
import { Store } from './modes/store';
import { Thread } from './modes/thread';
import { World } from './modes/world';

export const order = 130;

const PICK = 1.5;
const GOLD = '#f4b13e';
const PINK = '#d62f86';

interface Beacon {
  id: string;
  group: string;
  pos: THREE.Vector3;
}

export default function install(game: Game): void {
  const url = game.url;
  const quiet = (url.has('freeze') || url.has('at') || url.has('cam')) && url.get('modes') !== '1';
  const store = new Store(game);
  const runner = new Runner(game, store);
  if (quiet) {
    game.services.set('modes', { quiet: true, store, runner });
    return;
  }

  const world = new World(game);
  const ui = game.service<ConstructorParameters<typeof Screens>[3]>('ui');
  const root = document.querySelector<HTMLElement>('#ui .bu');
  const screens = ui && root ? new Screens(game, store, runner, ui, root) : null;
  const thread = root ? new Thread(game, store, root) : null;
  const night = new NightOut(game, store);
  if (screens && thread) {
    screens.thread = thread;
    screens.onPostcard = () => thread.complete('postcard');
  }

  // ---------------------------------------------------------------- beacons
  const beacons: Beacon[] = [];
  const beaconSpots: THREE.Vector3[] = [];
  let replace = 0.5;
  // The story missions took the challenges' place (owner, 2 Jan 2027): no beacons, no map pins, no pause tile.
  // The challenges themselves are kept and run as before on `?modes=1`, which is what their tests use.
  const challengesOn = url.get('modes') === '1';
  const syncBeacons = (): void => {
    if (!challengesOn) return;
    for (const def of runner.list()) {
      if (!def.beacon || beacons.some((b) => b.group === def.group)) continue;
      const b: Beacon = { id: def.id, group: def.group, pos: new THREE.Vector3() };
      beacons.push(b);
      beaconSpots.push(b.pos);
      game.interact.add({ id: `modes:${def.group}`, position: b.pos, radius: 2.6, priority: 1, label: () => (runner.run ? null : def.prompt ?? def.title), onUse: () => screens?.showPage(`brief:${def.id}`) });
      game.events.emitAny('marker', { id: `modes:b:${def.group}`, position: b.pos, label: def.title, color: GOLD, kind: 'challenge' });
    }
    for (const b of beacons) {
      try {
        const p = runner.get(b.id)?.beacon?.(game);
        if (p) b.pos.set(p.x, p.y, p.z);
      } catch (err) {
        console.warn('[modes] beacon', b.id, err);
      }
    }
    world.setBeacons(beaconSpots);
  };
  syncBeacons();

  // ---------------------------------------------------------------- the run in progress
  const marks: string[] = [];
  runner.onChange = () => {
    const run = runner.run;
    world.setTargets(run ? run.targets : null, run?.def.id === 'notes');
    for (const id of marks) game.events.emitAny('marker', { id, remove: true });
    marks.length = 0;
    if (run && run.targets.length <= 8) {
      run.targets.forEach((t, i) => {
        if (t.done) return;
        const id = `modes:t:${i}`;
        marks.push(id);
        game.events.emitAny('marker', { id, x: t.x, z: t.z, label: t.label, color: PINK, kind: 'target' });
      });
    }
  };
  runner.onEnd = (o, silent) => {
    if (!silent) screens?.result(o);
  };

  // ---------------------------------------------------------------- collectibles
  const found = new Set(store.data.found);
  const itemY = new Float32Array(ITEMS.length).fill(NaN);
  ITEMS.forEach((it, i) => {
    if (found.has(it.id)) world.hideItem(i);
  });

  const collect = (i: number): void => {
    const it = ITEMS[i];
    if (found.has(it.id)) return;
    found.add(it.id);
    store.data.found.push(it.id);
    store.save();
    world.hideItem(i);
    const n = found.size;
    game.events.emitAny('sfx', { name: 'pickup', volume: 0.75 });
    toastCard({ kicker: n === ITEMS.length ? 'Aakhri cheez bhi mil gayi!' : 'Cheez mili', title: it.title, text: it.text, right: `${n}<i>/${ITEMS.length}</i>` });
    if (n === ITEMS.length) {
      if (root) confetti(root, 40);
      game.events.emitAny('keepsake', { id: 'modes:allitems', title: 'Almirah bhar gayi', text: `Saari ${ITEMS.length} cheezein mil gayi. Ab bas packing baaki hai.` });
    } else if (n === 1) setTimeout(() => game.events.emit('toast', { text: 'Aisi cheezein poore campus mein chamak rahi hain. Album mein "Cheezein" dekho.', kind: 'info', ms: 5200 }), 5600);
  };

  const scanItems = (): void => {
    const p = game.player.body.position;
    const free = !runner.run && game.player.mode !== 'frozen';
    for (let i = 0; i < ITEMS.length; i++) {
      const it = ITEMS[i];
      if (found.has(it.id)) continue;
      const dx = it.x - p.x;
      const dz = it.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 8100) continue;
      if (itemY[i] !== itemY[i]) {
        // the ground it lies on, once the physics around it exists (a plinth, a porch)
        const h = game.campus.heightAt(it.x, it.z);
        const y = game.physics.groundBelow(it.x, h + 2.2, it.z, 5);
        if (y !== null || d2 < 900) {
          itemY[i] = y ?? h;
          world.placeItem(i, itemY[i] + 0.42);
        }
      }
      if (free && d2 < PICK * PICK && Math.abs(p.y - itemY[i]) < 2.4) collect(i);
    }
  };

  // ---------------------------------------------------------------- moments from other plugins
  game.events.onAny('keepsake', (k: { id?: unknown; title?: unknown; text?: unknown; place?: unknown }) => {
    if (!k || typeof k.id !== 'string' || typeof k.title !== 'string') return;
    const list = store.data.keepsakes;
    if (list.some((x) => x.id === k.id) || list.length >= 200) return;
    const text = typeof k.text === 'string' ? k.text : '';
    list.push({ id: k.id, title: k.title, text, place: typeof k.place === 'string' ? k.place : undefined });
    store.save();
    // a gold medal already has its result card
    if (!k.id.startsWith('modes:gold:')) toastCard({ kicker: 'Yaadgaar pal', title: k.title, text, icon: MEDAL, color: '#14503b', ms: 5600 });
  });

  // beacons and glints are for playing: they stay out of photo mode and of every picture taken
  let photoOpen = false;
  const showWorld = (on: boolean): void => {
    if (world.show === on) return;
    world.show = on;
    world.refresh();
    world.sync();
  };
  game.events.on('photoMode', (e) => {
    photoOpen = e.on;
    showWorld(!e.on);
  });
  if (screens) screens.onCapture = (on) => showWorld(!on && !photoOpen);
  game.events.on('heroLoaded', () => {
    // a building arrived: its door marker and its floor may move a beacon or a glint
    replace = 0.6;
    itemY.fill(NaN);
  });
  game.events.onAny('start', () => (replace = 0.3));

  // ---------------------------------------------------------------- reset, together with the album
  const resetAll = (): void => {
    game.service<{ reset?(): void }>('missions')?.reset?.();
    if (runner.run) runner.quit();
    store.reset();
    found.clear();
    itemY.fill(NaN);
    const a = game.campus;
    ITEMS.forEach((it, i) => world.placeItem(i, a.heightAt(it.x, it.z) + 0.42));
    thread?.restart();
  };
  const resetVisited = game.places.resetVisited.bind(game.places);
  game.places.resetVisited = () => {
    resetVisited();
    resetAll();
  };

  const hostelBusy = (): boolean => {
    const h = game.service<{ scene?: { state?: string } }>('hostel');
    if (!h) return game.elapsed < 12;
    return !!h.scene && h.scene.state !== 'idle';
  };

  let lx = NaN;
  let lz = NaN;
  let scan = 0;
  let second = 0;
  game.add({
    fixedUpdate(dt) {
      runner.fixedUpdate(dt);
      const p = game.player.body.position;
      if (lx === lx && game.player.mode === 'foot') {
        const d = Math.hypot(p.x - lx, p.z - lz);
        // a jump of a metre in one step is a teleport, not a walk
        if (d > 0.0005 && d < 1) store.data.walked += d;
      }
      lx = p.x;
      lz = p.z;
      // looked for in the physics step, ten times a second, so nothing is walked or ridden past
      scan -= dt;
      if (scan <= 0) {
        scan = 0.1;
        scanItems();
      }
    },
    update(dt) {
      const running = !!runner.run;
      world.update(dt);
      screens?.update(dt);
      if (challengesOn) thread?.update(dt, running || hostelBusy() || game.player.mode === 'frozen');
      night.update(dt, running);
      store.tick(dt);
      second -= dt;
      if (second <= 0) {
        second += 1;
        const c = game.places.current;
        if (c && !running) store.data.stay[c.id] = (store.data.stay[c.id] ?? 0) + 1;
        store.touch();
      }
      if (replace > 0) {
        replace -= dt;
        if (replace <= 0) syncBeacons();
      }
    },
  });

  game.services.set('modes', {
    quiet: false,
    store,
    runner,
    world,
    screens,
    thread,
    night,
    items: ITEMS,
    pages: PAGES,
    start: (id: string, opts?: { instant?: boolean; quiet?: boolean }) => runner.start(id, opts),
    stop: () => runner.quit(),
    found: () => [...found],
    collect: (id: string) => {
      const i = ITEMS.findIndex((x) => x.id === id);
      if (i >= 0) collect(i);
    },
    /** resolved height of a collectible (NaN until the player has been near it) */
    itemY: (i: number) => itemY[i],
    reset: resetAll,
    postcard: (format: Format, line?: number) => screens?.postcard(format, line) ?? null,
    campusCard: (format: Format) => screens?.campusCard(format) ?? null,
  });
}
