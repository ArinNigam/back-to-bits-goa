// The whole interface layer: title, HUD, minimap, full map, guide, album, pause menu, photo mode,
// cards, speech and touch controls. Parts live in ./ui/. Plain DOM over the canvas.
//
// Offered to other plugins:
//   events  marker { id, position: {x, z} (live) or x, z, label?, color? }  shows a dot on both maps
//           marker { id, remove: true }                                     takes it away
//           settings { volume, muted, voices }                              sent on start and on change
//           idcard { how: 'saved' | 'shared', format }                      the souvenir ID card left the game
//           start { returning }                                             the player pressed start (a user gesture)
//   service 'ui'  open(id), close(), addModal(m), addMarker(m), removeMarker(id), cost (ms per frame, averaged)
import type { Game } from '../core/game';
import './ui/ui.css';
import { Album } from './ui/album';
import { Cards } from './ui/cards';
import { FullMap } from './ui/fullmap';
import { Travel } from './ui/travel';
import { Guide } from './ui/guide';
import { IdCard } from './ui/idcard';
import { HudLayer } from './ui/hud';
import { CampusMap } from './ui/mapdraw';
import { PauseMenu } from './ui/menu';
import { Minimap } from './ui/minimap';
import { PhotoMode } from './ui/photo';
import { Shell, type Marker, type Modal } from './ui/shell';
import { Speech } from './ui/speech';
import { StartScreen } from './ui/start';
import { TouchControls } from './ui/touch';
import { html } from './ui/dom';
import { watchContext } from './ui/context';

export const order = 20;

export default async function install(game: Game): Promise<void> {
  const root = html('<div class="bu"></div>');
  game.ui.appendChild(root);
  // ?safe=top,right,bottom,left (px) fakes a phone's notch and home indicator, which a desktop browser cannot
  // emulate: the layout reads these four variables wherever it would read env(safe-area-inset-*)
  const safe = (game.url.get('safe') ?? '').split(',').map(Number);
  if (safe.length === 4 && safe.every(Number.isFinite)) {
    for (const el of [document.body, root]) ['--st', '--sr', '--sb', '--sl'].forEach((k, i) => el.style.setProperty(k, `${safe[i]}px`));
  }
  const shell = new Shell(game, root);
  watchContext(game, root);
  shell.map = new CampusMap(game.campus.json);
  const touch = new TouchControls(game, shell);
  const guide = new Guide(game, shell);
  const speech = new Speech(game, shell);
  const mini = new Minimap(game, shell, guide);
  root.appendChild(mini.el);
  const hud = new HudLayer(game, shell);
  const travel = new Travel(game, shell);
  shell.add(new FullMap(game, shell, guide, travel));
  const idcard = new IdCard(game, shell, () => hud.progress());
  shell.add(idcard);
  shell.add(new Album(game, shell, idcard));
  shell.add(new PauseMenu(game, shell, idcard));
  const photo = new PhotoMode(game, shell);
  shell.add(photo);
  shell.add(new Cards(game, shell));

  // ---- touch: on for touch devices or ?touch=1, otherwise at the first real touch
  let start: StartScreen | null = null;
  const useTouch = () => {
    if (shell.touch) return;
    shell.touch = true;
    game.input.isTouch = true;
    game.interact.keyLabel = 'Tap';
    document.body.classList.add('bu-istouch');
    start?.fill();
    game.events.emitAny('touchOn', {});
    measure0();
  };
  // where speech bubbles may go: the CSS knows (it depends on the layout and the safe area), so ask it
  const probe = html('<div class="bu-probe"></div>');
  root.appendChild(probe);
  const measure0 = () => {
    const r = probe.getBoundingClientRect();
    shell.viewTop = r.top;
    shell.viewBottom = shell.touch ? r.bottom : Infinity;
  };
  window.addEventListener('resize', () => requestAnimationFrame(measure0));
  // the objective is one line on a phone: a tap opens it for a few seconds
  let shut = 0;
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const goal = t.closest<HTMLElement>('.md-goal');
    if (!goal || !shell.touch || t.closest('button')) return;
    const open = goal.classList.toggle('open');
    clearTimeout(shut);
    if (open) shut = window.setTimeout(() => goal.classList.remove('open'), 7000);
  });
  if (game.url.get('touch') === '1' || (game.url.get('touch') !== '0' && matchMedia('(pointer: coarse)').matches)) useTouch();
  else window.addEventListener('touchstart', useTouch, { once: true, passive: true });

  // ---- markers from other plugins
  const addMarker = (m: Partial<Marker> & { id: string; x?: number; z?: number; remove?: boolean }) => {
    if (!m?.id) return;
    if (m.remove) shell.markers.delete(m.id);
    else {
      const position = m.position ?? (m.x !== undefined && m.z !== undefined ? { x: m.x, z: m.z } : null);
      if (position) shell.markers.set(m.id, { id: m.id, position, label: m.label, color: m.color, kind: m.kind });
    }
  };
  game.events.onAny('marker', addMarker);

  // ---- keep the phone awake while playing
  let lock: WakeLockSentinel | null = null;
  const wake = async () => {
    if (!shell.started || document.hidden || (lock && !lock.released) || !navigator.wakeLock) return;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      /* low battery or not allowed: nothing to do */
    }
  };
  document.addEventListener('visibilitychange', () => void wake());

  const api = {
    open: (id: string, arg?: string) => shell.open(id, arg),
    close: () => shell.close(),
    /** another plugin's screen: opened with open(id), paused, focused and closed like the built-in ones */
    addModal: (m: Modal) => shell.add(m),
    addMarker,
    removeMarker: (id: string) => shell.markers.delete(id),
    photo,
    guide,
    travel,
    /** average cost of the whole interface per frame, ms */
    cost: 0,
    /** worst frame since the last reset, ms */
    peak: 0,
  };
  game.services.set('ui', api);
  const measure = (t0: number) => {
    const d = performance.now() - t0;
    spent += d;
  };
  let spent = 0;
  let announced = false;

  game.add({
    update(dt) {
      const t0 = performance.now();
      spent = 0;
      if (!announced) {
        // first frame: by now every other plugin is listening
        announced = true;
        shell.announce();
      }
      shell.tick(dt);
      touch.update(dt);
      hud.update(dt);
      guide.update(dt);
      speech.update(dt);
      measure(t0);
    },
    lateUpdate(dt) {
      const t0 = performance.now();
      mini.update(dt);
      guide.late();
      speech.late();
      measure(t0);
      api.cost += (spent - api.cost) * 0.02;
      if (spent > api.peak) api.peak = spent;
    },
    pausedUpdate(dt) {
      shell.tick(dt);
      touch.update(dt);
    },
  });

  // ---- title screen. Screenshot and test runs (?freeze, ?cam) go straight in; ?start=1 forces it.
  const begin = (gesture: boolean, returning = false) => {
    shell.started = true;
    root.classList.add('playing');
    hud.begin();
    game.events.emitAny('start', { returning, gesture });
    if (gesture) {
      shell.sfx('bell', 0.5);
      void wake();
    }
  };
  if (game.url.get('start') !== '1' && (game.url.has('freeze') || game.url.has('cam'))) begin(false);
  else {
    const { seen, total } = hud.progress();
    start = new StartScreen(game, shell, seen, total, (returning, card) => {
      begin(true, returning);
      if (card) idcard.flash();
    });
  }
}
