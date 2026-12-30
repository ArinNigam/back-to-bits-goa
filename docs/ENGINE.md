# Back to BITS Goa: engine guide

Read this before writing code. It is the contract between the core and everything built on top of it.
An unofficial fan game: walk, run and jump around BITS Pilani K K Birla Goa Campus in the browser.

- Stack: Vite 8, TypeScript 7 (strict), three.js r188 (WebGLRenderer), Rapier 0.21 (`@dimforge/rapier3d-compat`). No UI framework: plain DOM over the canvas.
- Run: `npm run dev` then http://127.0.0.1:5173/ . **A dev server is already running on that port: do not start another one and do not kill it.**
- Typecheck: `npx tsc --noEmit`. Other people are editing other files at the same time, so only errors in *your* files are yours to fix.
- Look at your work: `node tests/shot.mjs screenshots/wip/<name>.png "<query>" [waitMs] [WxH]` (headless Chrome with GPU; prints fps, draw calls, triangles) and `node tests/eval.mjs "<query>" "<js expression using g>" [out.png]`. Then open the PNG and really look at it. While iterating, load only your own things (`only=<your plugin>&heroes=<your hero>`): it boots much faster. Do a final run with everything loaded.
- Useful URL switches: `at=x,z` spawn there, `cam=x,y,z,tx,ty,tz` fixed camera, `yaw= pitch= dist=` follow camera, `t=17.5` time of day (hours), `w=clear|cloudy|overcast|rain|storm|fog`, `q=low|medium|high|ultra`, `debug` overlay, `colliders` draws every physics collider, `only=a,b` load only those plugins, `skip=a,b`, `heroes=a,b` load only those hero models (`heroes=none` for none), `load=all` wait for every model before starting (the test scripts add it), `freeze=1` stops the clock (the test scripts add it).

## 1. World

- Units are metres. **+x = east, +z = south (north is -z), +y = up = metres above sea level.** Origin = lat 15.3911, lon 73.8780 (near the central lawns).
- `public/data/campus.json` (built by `tools/build_campus.py` from OpenStreetMap): `buildings` (id, name, kind, outer ring, holes, cx, cz, area, base = pad height, inside), `roads` (kind, width, pts, covered, foot), `areas` (pitch / garden / grass / wood ...), `pois`, `trees`, `gates`, `barriers`, `play` (the polygon the player may not leave). Types: `src/world/campus.ts`.
- Terrain is real: the gate and highway are at about 86-91 m, the central lawns 74 m, the academic block 65-70 m, the sports fields 60-64 m. `game.campus.heightAt(x, z)` is exact (it matches the physics heightfield). Every building stands on a flattened pad (`building.base`).
- `public/data/places.json` (built by `tools/build_places.py`): the named places. Use `game.places`.
- Landmarks (x, z): AH-2 (27, -86) **the player's hostel**; A-Mess (-25, -43); Gaja snacks (-50, -44); AH-1 (64, -122); central lawns (26, 36); flag lawns (177, -114); B-Dome (245, -176); main academic building (233, -225); Library (258, -50); Food King (260, -26); SubSpot (282, -55); Ice n Spice (115, -158); LT-1 (346, -144), LT-2 (338, -177), LT-3 (245, -270), LT-4 (214, -279); D-Spine from about (387, -121) heading east; DLT-5..10 around (410..494, -103..-164); NAB (514, -46); Domino's (550, -6); DH hostels (544..632, -81..-203); D-Mess (672, -195); C-Mess (100, 83); CH hostels (-8..278, -5..187); SAC (-264, -118); shopping complex (-167, -100); Red Chillies (-190, -121); cricket ground (-180, -206); football (-77, -260); volleyball (-76, -174); tennis and blue basketball courts (-100, -335); main gate (-243, 400); NH 566 runs east-west at about z = 463; guest house (-145, 360); temple just outside (-283, 358).

## 2. The `game` object (`src/core/game.ts`)

Everything hangs off one `Game`. In a browser console or a test it is `window.__game`.

| field | what |
|---|---|
| `scene`, `camera`, `renderer`, `canvas` | three.js basics. Camera far plane 14 km |
| `quality` | tier settings (`tier`, `shadows`, `treeDensity`, `npcCount`, `propDistance`, `viewDistance`, `anisotropy` ...). Respect them |
| `events` | typed event bus (`src/core/events.ts`). `on/emit` for the typed ones, `onAny/emitAny` for your own |
| `input` | actions: `jump run walk interact mount bell phone map photo pause camera brake`; `moveX/moveY`; `wasPressed(a)`, `isDown(a)`, `press(a)` (virtual press, for touch buttons), `uiCapture` (set true while a menu has focus) |
| `physics` | Rapier wrapper (`src/physics/physics.ts`): `world`, `fixed` body, `addBox`, `addBoxQuat`, `addWall`, `addCylinder`, `addTrimesh`, `raycast`, `groundBelow`, collision groups |
| `campus` | `json`, `heightAt(x, z)`, `buildingsById` |
| `env` | sky, sun, weather, time: `hours`, `night` (0..1), `rain` (0..1), `wind`, `wetness`, `weather`, `setTime(h)`, `setWeather(kind)`, `sun`, `hemi`, `fog`, `indoor` |
| `player` | `body.position` (feet, physics), `renderPos` (interpolated), `heading`, `speed`, `mode` (`foot`/`cycle`/`seated`/`frozen`), `externalControl`, `avatar`, `setSpawn`, `respawnAt`, `auto`, `setWish`, `queueJump` |
| `follow` | follow camera: `yaw`, `pitch`, `distance`, `maxDistance`, `firstPerson`, `override` (take over the camera) |
| `terrain` | `surfaceAt(x, z)` -> `asphalt` / `paver` / `grass` / `dirt` / `soil` |
| `boundary` | `contains(x, z)`, `distance(x, z)`, `confine(pos, fromX, fromZ, margin)` (exact limit for anything that moves the player) |
| `interact` | "press E" prompts, see below |
| `places` | named places and the visited list |
| `heroes` | hero models: `get(id)`, `whenLoaded(id)`, `eachMarker(type, fn)`, `markers(type)`, `marker(hero, type, name)`, `door(hero, node, open)`, `currentZone` |
| `buildings` | the generic map buildings: `has(id)`, `remove(id)` (a landmark model took its place), `topOf` |
| `nav` | route finding over roads and paths. **May be null**: always `game.nav?.route(...)` |
| `bot` | scripted player movement for tests and cutscenes |
| `save` | `get(key, fallback)` / `set(key, value)` on localStorage |
| `ui` | the DOM root for overlays (`pointer-events: none`; give your own elements `pointer-events: auto`) |
| `services` | `Map` for offering an API to other plugins: `game.services.set('audio', api)`, `game.service<T>('audio')` |
| `elapsed`, `paused`, `fps`, `alpha` | clock, pause flag, measured fps, physics interpolation factor |

Systems: `game.add({ update(dt), fixedUpdate(dt), lateUpdate(dt), pausedUpdate(dt) })`. `fixedUpdate` runs at exactly 60 Hz before each physics step; `update` once per rendered frame.

### Plugins: how you add things

Create `src/plugins/<name>.plugin.ts` (helpers go in `src/plugins/<name>/` or a folder you own). It is discovered automatically, loaded after the core world exists, and a crash in it cannot stop the game.

```ts
import type { Game } from '../core/game';
export const order = 100;                 // optional: lower installs earlier
export default async function install(game: Game): Promise<void> {
  // build things, game.add(system), register interactables, listen to events
}
```

**Do not edit files you do not own.** If you need something from the core (a new field, an event, a bug fixed), say so in your final report instead of patching it; small additive changes to `src/core/events.ts` (`GameEvents`) are the one exception. Never touch `src/main.ts`.

### Models arrive while the game runs

Only the landmark models near the start point are loaded before the first frame. The rest load in the background, nearest to the player first; until one arrives its generic stand-in building is shown. So **never read `game.heroes.markers(type)` once at install time**: use `game.heroes.eachMarker(type, (marker, hero) => { ... })`, which runs for the markers already there and again for every model that arrives later. For one model use `void game.heroes.whenLoaded(id).then((hero) => { if (hero) setUp(hero); })` (it gives `null` if the model is missing). **Do not `await` it inside `install()`**: the model may only arrive minutes after the game has started. (An install that does wait no longer blocks the boot: the loader moves on after 300 ms and shows the plugin as `waiting` in `game.pluginStatus`, but everything after the `await` then runs late and out of order.) Check your plugin in both modes: with `load=all` and with `load=bg` (the real game), waiting for `game.heroes.settled`. The untyped event `heroesReady` fires when the last one is in. Tests and screenshots (`tests/lib.mjs`) add `load=all` to the URL, which waits for every model before the game starts.

### Events worth knowing

Typed: `toast {text, kind?, ms?}`, `hint`, `placeEnter {id, name, first}`, `placeLeave`, `boundaryHit`, `jump`, `land {speed}`, `footstep {surface, run, x, y, z}`, `interior {id|null}`, `weather {kind}`, `timeOfDay`, `pause`, `mount`, `bell`, `phone`, `callFriend`, `friendArrived`, `photoMode`, `guide {placeId}`, `teleport`, `heroLoaded {id}`, `interact {id}`, `door {id, open}`, `say {who, text, x?, y?, z?, ms?}`.

Shared untyped conventions (emit with `emitAny`, listen with `onAny`), so plugins never import each other:

- `sfx` `{ name, x?, y?, z?, volume?, pitch? }`: one-shot sound. The audio plugin implements at least: `door_open door_close bell ui_click ui_open pickup kick bounce hoop goal whistle splash phone_ring phone_dial bark thud swish chain clang paper coin`. Emit freely; unknown names are ignored.
- `card` `{ title, text, kind?: 'notice'|'menu'|'place'|'info', lines?: string[] }`: the UI plugin shows a readable card (notice boards, menus).
- `say` (typed): a line of dialogue; the UI shows a speech bubble at the world position or a subtitle.

### Interactions

```ts
game.interact.add({ id: 'gaza:order', position: {x, y, z}, radius: 2, label: 'Menu dekho', onUse: () => { ... } });
```
The closest enabled one in reach shows "E  label" and fires on the interact action (key E, or the touch button). `label` may be a function returning `null` to hide.

### Places

`game.places.list`, `.get(id)`, `.listed(category?)`, `.nearest(x, z)`, `.current`, `.visited`, `.markVisited(id)`. Canonical ids: `ah1..ah9 ch1..ch7 dh1..dh6 a_mess c_mess d_mess library b_dome main_building lt1..lt4 dlt5..dlt10 d_spine nab cc_labs auditorium gaza ice_n_spice food_king subspot amul nescafe ic dominos red_chillies shopping_complex supermarket hair_salon sbi laundry sac gym cricket_ground football_ground volleyball basketball_old basketball_new tennis central_lawns flag_lawns main_gate guest_house medical_centre workshop temple solar_farm lovers_lane smokers_lane`.

### Scripted movement (tests, cutscenes)

```js
g.setPaused(true);                                   // simulation only: fast and deterministic
g.bot.teleport(x, z);                                // onto the ground there (or teleport(x, z, y))
g.bot.simPath([[x1, z1], [x2, z2]], { run: true });  // -> { reached, failedAt, x, y, z, steps }
g.bot.simWait(1);
await g.bot.walkTo(x, z, { run: true });             // real time, game not paused
```
Every interior must be proven reachable this way (door to door) before you call it done.

## 3. Hero models (Blender -> GLB)

A landmark is a GLB written by a Blender Python script. No image textures: materials are flat colours plus shared detail textures chosen by material name, and all lettering is drawn by the game from sign markers.

1. Footprint: `.venv/bin/python tools/footprint.py <hero_id> "<building name or OSM id>"` writes `blender/footprints/<hero_id>.json` (outline, courtyards, size, placement angle, nearby roads and neighbours in the model's local frame) and prints the line for the placement file. `--list` shows every building. `--flip` turns the model's +X the other way.
2. Model script `blender/<hero_id>.py` using `blender/bgr.py` (read its docstrings; `blender/example_room.py` is a complete small example). Build with
   `caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/<hero_id>.py`
   and export to `public/models/<hero_id>.glb`. A build takes seconds: iterate.
3. Placement `src/heroes/<hero_id>.hero.json`:
   ```json
   { "id": "library", "glb": "models/library.glb", "x": 258.1, "z": -49.8, "angle": 48.0,
     "replaces": ["w374521827"], "interiorDistance": 45, "vars": { "name": "Library" } }
   ```
   `angle` = degrees counter-clockwise from east that the model's +X points to. `replaces` = the generic OSM buildings to hide (only when the GLB exists). `y` defaults to the pad height of the first replaced building. `copies: [{id, x, z, angle, replaces, vars}]` draws exterior-only instanced copies of the same model at other footprints (one draw call per material for all copies).
4. The model's local frame: Blender X along the building's long axis, Y to the left of it, Z up, origin on the ground at the centre of the footprint rectangle. Ground floor at +0.45 m (a plinth) unless the photos say otherwise, with steps or a ramp at each entrance (the player steps up 0.42 m at most, climbs slopes up to 52 degrees).

### Node naming (the game reads these)

| name | meaning |
|---|---|
| `COL_box_*`, `COL_ramp_*` | invisible collision box: an empty whose scale is the half extents (`b.collider_box`, `b.collider_ramp`, or `collide=True` on `box/wall/slab/column/cyl/stairs/roof/rail`) |
| `COL_cyl_*`, `COL_mesh_*` | cylinder; triangle mesh from the node's geometry |
| `MK_<type>_<name>` | marker with custom properties. Names must be unique inside a model |
| `DOOR_<name>` | door leaf, origin at the hinge. Properties: `auto` (default true: opens as the player comes near), `open` (degrees), `swing` (+1/-1, default away from the player), `locked` (true or a message), `label` |
| `ANIM_spin_<name>` | spins about its up axis (`speed` rad/s): ceiling fans |
| `INT_<name>` | interior group, drawn only when the camera is near (`interiorDistance`). Put furniture, room walls and interior markers inside `with b.obj('INT_...'):` |
| `DET_<name>` | small exterior detail (railings, pipes, planters): hidden beyond `detailDistance` (default 170 m) |

Marker types understood by the core: `spawn` (the one named `player`, i.e. `MK_spawn_player`, is where the game starts: feet position and facing; others are free for plugins), `entrance` (`place` = place id: the spot just outside the main door, where the guide arrow and NPCs head for; every landmark needs one), `sign` (`text`, `w`, `h`, `fg`, `bg`, `font`, `border`, `lit`, `double`; `|` breaks lines; `{name}` style placeholders are filled from the placement's `vars`), `zone` (interior volume: `cam` = camera distance inside, 0 = first person; `label`; `place` = place id to mark visited; `indoor`), `light` (`color`, `power`, `range`, `always`): the nearest few get real lights at night.
Marker types handled by plugins (place them generously; they are free): `npc` (`role`, `pose: stand|sit|counter|walk`, `line` = something they say, `look`), `seat`, `prop` (`kind: football|basketball|chair|bucket|cone|box|bottle|shuttle|ttball ...`: loose physics objects), `sound` (`kind: fan|chatter|kitchen|tv|music|ac|tap ...`, `radius`), `info` (`title`, `text`: a readable notice or menu, shown as a card), `item` (`kind`: something to pick up), `cycle`, `door` is NOT a marker (use `DOOR_`).

### Materials (first word of the name decides)

`plaster_ rooftile_ paver_ brick_ wood_ stone_ concrete_ tile_ checker_ corrugated_ laterite_ fabric_ asphalt_ grass_` get a shared tileable detail texture multiplied by the base colour (UVs are in metres; `bgr.py` generates them). `glass_` is see-through, `emit_` always glows, `night_` glows only at night (lit windows, lamps), `metal_` painted metal. Anything else renders as authored. Use the palette in `bgr.PAL` (measured from footage) and keep the number of materials per model small.

### Budgets (hard limits, measured with `tests/shot.mjs`)

- Exterior of one landmark: at most 25 draw calls (= meshes; one per object-and-material pair) and 120k triangles. Interiors: at most 40 more draw calls and 150k triangles, all inside `INT_` groups.
- Whole frame on the `high` tier at 1600x900, anywhere on campus: under 350 draw calls, under 1.6 M triangles, 60 fps on an Apple-silicon MacBook.
- Use `b.at(...)` (baked transform) for repeated parts, not `b.obj(...)`. Every `b.obj` costs draw calls.

### Draw calls

Every landmark arrives as ten to thirty meshes, one per object and material, and `src/world/merged.ts` joins them: one merged mesh for the outside, one for the see-through parts, the same per `INT_` group, and per model for its copies. You do not have to do anything for it, and your code does not change:

- The real meshes stay in the scene under their names. They are only out of the camera's sight (`layers.mask = 0`), so `getObjectByName`, moving, hiding and recolouring go on working. Close to the camera every change is seen in the same frame: a part that moves is drawn on its own until it has been back in its place for 1.5 s; a hidden part leaves the merged mesh; colour, glow, roughness and opacity are copied every frame.
- **What joins**: plain `MeshStandardMaterial`s (flat, or with the shared detail textures of `src/world/detail.ts`), up to 32 per merged mesh. **What stays on its own**: a texture of its own (signs, photos), a shader patch (`onBeforeCompile`), `polygonOffset`, `renderOrder`, a material array, `ANIM_` nodes, skinned figures. `canMerge()` in `src/world/merged_material.ts` is the exact list. Each of these costs a draw call (two if it throws a shadow), so use them only where they show.
- To keep one mesh out on purpose, set `mesh.renderOrder = 1` before the model is 1.2 s old. Do not change `layers` yourself: that is how the merging hides the real meshes.
- **Distance levels**: a background worker (`levels.worker.ts`, rules in `levels.ts`) makes four simpler triangle lists for every part (4, 12, 30 and 80 cm). Every separate solid is looked at on its own: thinner than half that size both ways (a rail, a bracket) it goes as a whole; thin one way (a pane, a board) it loses its narrow edges and its faces stay exactly where they are; only solids of more than 24 triangles are really simplified, by a third of their own thickness at most. So a pane set 2 cm in front of a wall stays in front of it. A list is used only where its size is under 0.7 of a pixel on a computer, 2 on a phone and 2.5 on a phone's low tier. Each part looks at its own distance, so the near end of a long building stays sharp while its far end is simple. For cheap far views: many separate small solids are fine, one welded mesh with hundreds of openings is not (it stays as it is). `node --experimental-strip-types tests/levels_check.mjs` tests the rules without a browser.
- The outside is joined 1.2 s after the model arrives (plugins dress it first), interiors when they are first shown. Interiors out of range for 45 s give their memory back.
- On phones the meshes that could not join (signs, own textures) are not drawn while they are under 5 pixels tall.
- On phones the far ground and the hills are two draw calls instead of forty to sixty (`src/world/ground_one.ts`).
- Things under `heroes.group` work out their world matrix only when they say they changed: `matrixAutoUpdate` left on, or `updateMatrix()` after a move. If you write `mesh.matrix` directly, set `matrixWorldNeedsUpdate = true`.

For comparing: `?merge=0`, `?levels=0` and `?ground=0` switch the three off, and `game.heroes.merged.stats()` tells what is held. `node tests/perf_views.mjs [views|walk] tier=high|phone|low [time=day] [cpu=4,6] [ab]` measures thirteen heavy viewpoints, says who draws what, and with `ab` compares the picture with and without. `node tests/merged_check.mjs` tests the behaviour above, `node tests/perf_profile.mjs` shows where a slow processor's time goes.

Phone budgets (`src/core/quality.ts`, table `PHONE`), 390x844 at 3x: low tier 150 calls and 350 k triangles, medium 250 calls and 700 k triangles. A phone starts on low unless its chip is clearly one of the quickest, and never above medium.

## 4. Performance rules (applies to everyone)

Measure, do not guess: `renderer.info` after a render (the debug overlay and `tests/shot.mjs` print it).

1. **Repeats are instanced.** Trees, lamp posts, benches, people in the distance, cycles, chairs: `THREE.InstancedMesh` (or `BatchedMesh` for mixed geometry with one material). Never one `Mesh` per tree.
2. **Static things are merged per area and frozen**: merge by material within a district (not across the whole campus, so frustum culling still works), then `mesh.matrixAutoUpdate = false; mesh.updateMatrix()`.
3. **Level of detail by distance**: hide small things beyond `quality.propDistance`; update visibility a few times a second, not every frame; give far objects cheaper geometry.
4. **No allocation in `update`/`fixedUpdate`**: reuse vectors and arrays (module-level temporaries).
5. **Do not change the number of lights or flip shader-defining material flags at runtime** (`transparent`, `side`, adding maps): it recompiles shaders and stutters. Fade with intensity or opacity instead. No extra shadow-casting lights; the sun is the only one.
6. **Textures**: prefer `detailTexture(kind)` from `src/world/detail.ts` or a small canvas texture (at most 512 px; signs are generated). No large image downloads. Set `colorSpace = SRGBColorSpace` on colour textures.
7. **Shadows**: only things that matter cast (`castShadow`); small props and transparent things do not.
8. **Loading**: nothing your plugin does may block the first frame for long. Heavy generation goes in chunks (`await new Promise(requestAnimationFrame)` between them) or is deferred until the player is near.
9. Dispose what you remove (`geometry.dispose()`, `material.dispose()`, `texture.dispose()`).
10. **Downloads go through `src/core/net.ts`**: `bytes(url)` and `json(url)` instead of `fetch` for anything over a few kilobytes (models already do, through `loadGLTF`). A production build ships a gzip-packed copy of every file in `public/models` and `public/data` and the downloader unpacks it, retries a flaky connection, and feeds the loading bar. A file the very first frame needs can be asked for early with `prefetch(url)`. The first visit downloads about 5 MB before the game starts (the hostel the player wakes up in, terrain, physics, code); every other landmark streams in afterwards. Keep it that way: nothing new may be added to the first wave without a reason.
11. **The picture's resolution is dynamic** (`game.resScale`, in `src/core/game.ts`): while the frame rate stays under 50 the game draws smaller and stretches, and it returns to full size when there is room. Size anything that depends on the drawing buffer from `renderer.domElement.width/height` or in `game.onResize`, never from a number remembered at start-up. Tests and screenshots run at a fixed size (`?res=auto` turns the governor on in a test browser, `?res=fixed` off anywhere).

The installed reference skills are worth reading for your area: `.claude/skills/threejs-performance/SKILL.md`, `threejs-physics`, `threejs-geometry` (instancing, batching, merging), `threejs-lighting`, `threejs-materials`, `threejs-shaders`, `threejs-audio`, `threejs-animation`, `threejs-loaders`, `threejs-asset-pipeline`, `threejs-gameplay-systems`, `threejs-game-ui-designer`, `threejs-debug-profiler`, `threejs-qa-release`. They target three.js r188. Where a skill and the installed package disagree, the package's own type definitions in `node_modules` win: check there instead of guessing an API.

## 5. Physics rules

- One Rapier world, fixed 60 Hz step, rendering interpolates (`game.alpha`). Gravity is -19.6 (snappy, game-like).
- The player is a kinematic capsule (radius 0.3, height 1.74) driven by Rapier's character controller: auto-step 0.42 m, snap-to-ground, max climb 52 degrees, slides along walls. See `src/physics/character.ts`.
- Static colliders: boxes and cylinders first; triangle meshes only for shapes that need them. Attach to `game.physics.fixed` with `WORLD_GROUPS`.
- Collision groups (`physics.ts`): `G_WORLD` solid scenery, `G_PLAYER`, `G_NPC`, `G_BOUNDARY` (invisible campus wall), `G_DYNAMIC` loose objects, `G_SENSOR`. Use the ready-made `WORLD_GROUPS`, `DYNAMIC_GROUPS` etc.
- Loose objects are dynamic rigid bodies with `DYNAMIC_GROUPS`; keep the previous and current transform per body and interpolate with `game.alpha` when drawing. Let them sleep; cap their number; remove those far from the player.
- Moving scenery (doors, barriers, lifts) is a `kinematicPositionBased` body moved with `setNextKinematicTranslation/Rotation` inside `fixedUpdate`.
- Nothing may let the player leave the play polygon, get stuck inside geometry, or fall through a floor. After adding colliders, run `node tests/boundary.mjs 25` if you built anything near the edge.
- The campus limit has three layers (`src/world/boundary.ts`): an exact geometric limit on every step of the player's body (`boundary.confine`, set as `player.body.limit`), invisible wall colliders, and a last-resort check that puts the player back. Anything that moves the player goes through `player.body.move()` and gets all three for free. If you ever move the player or something they ride by another route, pass each step through `game.boundary.confine(pos, fromX, fromZ, margin)` yourself.
- Keep static boxes modest in size. Rapier's shape sweeps lose accuracy against very large boxes: one 320 m wall slab let a fast capsule step through it now and then, while the same wall in 12 m pieces holds. Split anything longer than about 30 m.
- Rapier's character mover never steps back out of a wall it has been let into. The player's body has a guard for that (`wallGuard` in `character.ts`): if a step ends inside fixed geometry that the step before was clear of, it is pushed straight back out. It ignores kinematic bodies, so doors and barriers behave as before.
- After `body.teleport()` the collider is moved at once (`propagateModifiedBodyPositionsToColliders`), so the first move at the new place is worked out there and not at the old one.
- `?colliders` in the URL shows every collider.

## 6. House rules

- Names of people are generic or fictional. No real students, staff or shopkeepers.
- The game is unofficial: never copy the institute's crest or logo art. Brand names on shop signs are plain text only, no logos.
- Assets: self-made, or CC0 from Poly Haven, Kenney, Quaternius, ambientCG or freesound (CC0 only). Every outside asset gets a line in `CREDITS.md` (name, author, source URL, licence).
- Requests to outside services use a generic User-Agent and carry no personal details.
- Language of in-game text: friendly Hinglish in Roman script, short. Campus slang is welcome ("lite", "ghot", "compre", "night canteen"). Nothing crude.
- Long jobs (Blender, builds, long tests) run under `caffeinate -dimsu`.
- **Do not run git commit, push, publish or deploy.** Leave your work in the working tree; the lead commits.
- Screenshots of work in progress go to `screenshots/wip/` (ignored by git). Finished, good ones to `screenshots/` with a clear name.
- Finish with a short report: what you built, files you own, how you verified it (numbers: fps, draw calls, triangles; tests run), what is unverified or guessed, what you need from the core.
