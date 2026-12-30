// Boot: staged loading, then hand over to the game loop.
import * as THREE from 'three';
import { Game } from './core/game';
import { resolveQuality } from './core/quality';
import { Physics } from './physics/physics';
import { loadCampus, pointInPolygon } from './world/campus';
import { Terrain } from './world/terrain';
import { Buildings } from './world/buildings';
import { Boundary } from './world/boundary';
import { Environment } from './world/sky';
import { Player } from './player/player';
import { FollowCamera } from './player/camera';
import { Hud } from './ui/hud';
import { Interact } from './core/interact';
import { Heroes, isFirstWave, preloadSpecs } from './world/hero';
import { Places } from './world/places';
import { loadPlugins, preloadPlugins } from './core/plugins';
import { netStats, prefetch } from './core/net';
import { setDetailAnisotropy } from './world/detail';

const loadingEl = document.getElementById('loading')!;
const fillEl = document.getElementById('loading-fill')!;
const msgEl = document.getElementById('loading-msg')!;
const netEl = document.getElementById('loading-net');

// The bar is real progress: on a phone connection the downloads are the long part, so they own most of it
// (bytes arrived out of bytes announced); the building stages own the rest. It never runs backwards.
const NET_SHARE = 0.6;
let stagePct = 0;
let barPct = 0;
let barOn = true;

function paintBar(): void {
  const net = netStats.total > 0 ? Math.min(1, netStats.loaded / netStats.total) : 0;
  const pct = Math.min(100, 100 * NET_SHARE * net + (1 - NET_SHARE) * stagePct);
  if (pct > barPct) {
    barPct = pct;
    fillEl.style.width = `${pct.toFixed(1)}%`;
  }
  if (netEl && netStats.total > 0) netEl.textContent = `${(netStats.loaded / 1048576).toFixed(1)} / ${(netStats.total / 1048576).toFixed(1)} MB`;
}

function setStage(pct: number): void {
  stagePct = Math.max(stagePct, pct);
  paintBar();
}

(function watchBar(): void {
  if (!barOn) return;
  paintBar();
  requestAnimationFrame(watchBar);
})();

async function stage(pct: number, msg: string): Promise<void> {
  setStage(pct);
  msgEl.textContent = msg;
  // let the browser paint the message before the next heavy step
  await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}

async function boot(): Promise<void> {
  // Everything the first frame needs is asked for right now, all at once. The stages below then find their
  // data on the way (or already there) instead of each starting its own download when its turn comes.
  const url0 = new URLSearchParams(location.search);
  let startX = 27;
  let startZ = -86;
  if (url0.has('at')) {
    const [ax, az] = url0.get('at')!.split(',').map(Number);
    if (Number.isFinite(ax) && Number.isFinite(az)) {
      startX = ax;
      startZ = az;
    }
  }
  // Landmark models near the start are in place before the first frame; the rest arrive while you play, and
  // until then their generic stand-ins are shown. `?load=all` waits for every model (tests, screenshots).
  const waitAll = url0.get('load') === 'all' || url0.has('only') || url0.has('heroes');
  // (the game starts inside a hostel room: only that hostel has to be there for the first frame)
  const firstRadius = waitAll ? Infinity : 60;
  if (import.meta.env.PROD) prefetch('physics/rapier.wasm');
  prefetch('data/campus.json', 'data/height.bin', 'data/far.bin', 'data/roofs.json', 'data/roofs.bin', 'data/heroes.json', 'data/places.json', 'models/rig.glb');
  preloadPlugins();
  if (!url0.has('heroes')) {
    void preloadSpecs().then((specs) => {
      for (const s of specs) if (s && !s.disabled && s.glb && isFirstWave(s, startX, startZ, firstRadius)) prefetch(s.glb);
    });
  }

  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const quality = resolveQuality();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.antialias, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = quality.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const game = new Game(renderer, canvas, quality);
  (window as unknown as { __game: Game }).__game = game;

  await stage(8, 'Campus ka naksha khol rahe hain…');
  const [campus, physics] = await Promise.all([loadCampus(), Physics.create()]);
  game.campus = campus;
  game.physics = physics;

  await stage(24, 'Zameen bichha rahe hain: laterite, lawns aur sadkein…');
  physics.addHeightfield(campus.ground);
  const terrain = new Terrain(game, campus);
  game.terrain = game.add(terrain);

  await stage(40, 'Hostels, LTs aur library khadi kar rahe hain…');
  setDetailAnisotropy(quality.anisotropy);
  game.interact = new Interact(game);
  const heroes = new Heroes(game);
  game.heroes = heroes;
  await heroes.probe();
  const first = heroes.planFirst(startX, startZ, firstRadius);
  const buildings = await Buildings.create(game, campus, heroes.replacedBy(first));
  game.buildings = game.add(buildings);

  await stage(60, 'Boundary wall aur main gate…');
  const boundary = game.add(new Boundary(game, campus));
  game.boundary = boundary;

  await stage(70, 'Goa ka aasmaan aur dhoop…');
  game.env = game.add(new Environment(game));

  await stage(82, 'Tumhe jaga rahe hain…');
  const player = new Player(game);
  game.player = player;
  player.surface = () => terrain.surfaceAt(player.body.position.x, player.body.position.z);
  await player.loadAvatar();
  game.add(player);
  game.follow = game.add(new FollowCamera(game));

  // spawn: a free spot near the requested point (URL ?at=x,z overrides, for tests and screenshots)
  const url = game.url;
  game.spawnOverride = url.has('at');
  let sx = -40;
  let sz = 20;
  if (url.has('at')) {
    const [ax, az] = url.get('at')!.split(',').map(Number);
    if (Number.isFinite(ax) && Number.isFinite(az)) {
      sx = ax;
      sz = az;
    }
  }
  const free = findFreeSpot(game, sx, sz);
  player.setSpawn(free.x, campus.heightAt(free.x, free.z) + 0.3, free.z, Math.PI);
  game.follow.snapBehind(player.heading);
  if (url.has('yaw')) game.follow.yaw = (parseFloat(url.get('yaw')!) * Math.PI) / 180;
  if (url.has('pitch')) game.follow.pitch = (parseFloat(url.get('pitch')!) * Math.PI) / 180;
  if (url.has('dist')) game.follow.distance = parseFloat(url.get('dist')!);

  // fixed debug camera for screenshots: ?cam=x,y,z,tx,ty,tz
  if (url.has('cam')) {
    const c = url.get('cam')!.split(',').map(Number);
    if (c.length >= 6 && c.every(Number.isFinite)) {
      game.follow.override = (cam) => {
        cam.position.set(c[0], c[1], c[2]);
        cam.lookAt(c[3], c[4], c[5]);
      };
    }
  }

  game.places = await Places.load(game);
  heroes.plan();
  game.add(game.interact);
  game.add(heroes);
  game.add(game.places);
  game.add(new Hud(game));

  await stage(86, 'Apna hostel, B-Dome aur baaki addey saja rahe hain…');
  await heroes.loadFirst(first, (done, total) => {
    setStage(86 + (done / Math.max(1, total)) * 6);
  });

  // the start of the game: the spawn marker called "player" (MK_spawn_player, in the hostel room)
  if (!game.spawnOverride) {
    const m = heroes.markers('spawn').find((k) => k.name === 'player');
    if (m) {
      player.setSpawn(m.position.x, m.position.y + 0.05, m.position.z, m.heading);
      game.follow.snapBehind(player.heading);
    }
  }

  await stage(92, 'Campus mein jaan daal rahe hain…');
  await loadPlugins(game, (done, total, name) => {
    setStage(92 + (done / Math.max(1, total)) * 6);
    if (name && url.has('debug')) msgEl.textContent = `plugin: ${name}`;
  });

  // ?colliders draws every physics collider as lines (debugging aid)
  if (url.has('colliders')) {
    const { RapierHelper } = await import('three/examples/jsm/helpers/RapierHelper.js');
    const helper = new RapierHelper(physics.world as never);
    game.scene.add(helper);
    game.add({ update: () => helper.update() });
  }

  await stage(98, 'Shaders garam kar rahe hain…');
  // build every shader program now, so the first steps into the world do not stutter
  game.follow.lateUpdate(0);
  try {
    await renderer.compileAsync(game.scene, game.camera);
  } catch (err) {
    console.warn('[boot] compileAsync failed', err);
  }

  await stage(100, 'Chalo, campus ghoomte hain!');
  game.start();
  // warm up a couple of frames so the first visible frame is not a shader-compile stall
  await new Promise<void>((r) => setTimeout(r, 250));
  barOn = false;
  fillEl.style.width = '100%';
  loadingEl.classList.add('done');
  setTimeout(() => loadingEl.remove(), 900);
  (window as unknown as { __ready: boolean }).__ready = true;
  void heroes.loadRest();
  void buildings;
  void boundary;
}

/** Nearest point to (x, z) that is inside the play area and not inside a building footprint. */
function findFreeSpot(game: Game, x: number, z: number): { x: number; z: number } {
  const j = game.campus.json;
  const ok = (px: number, pz: number) => {
    if (!pointInPolygon(px, pz, j.play, j.playHoles)) return false;
    for (const b of j.buildings) {
      if (!b.inside) continue;
      if (Math.abs(px - b.cx) > 120 || Math.abs(pz - b.cz) > 120) continue;
      if (pointInPolygon(px, pz, b.outer)) return false;
    }
    return true;
  };
  if (ok(x, z)) return { x, z };
  for (let r = 2; r < 200; r += 2) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (ok(px, pz)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

boot().catch((err) => {
  console.error(err);
  msgEl.textContent = 'Kuch gadbad ho gayi: ' + (err instanceof Error ? err.message : String(err));
  (window as unknown as { __error: string }).__error = String(err);
});
