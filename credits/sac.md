# Student Activity Centre (hero `sac`)

- Model `public/models/sac.glb`: built from scratch by `blender/sac.py`. Footprint from OpenStreetMap
  (way 360813949, © OpenStreetMap contributors, ODbL).
- Direction board, timings board, mural, squash etiquette board and all signs: drawn in code
  (`src/plugins/sac/boards.ts` and the sign markers of the model). The mural is an abstract of our own, not a copy.
- Bats, rackets, shuttle and ball: built in code (`src/plugins/sac/gear.ts`).
- The table tennis opponent is one of the game's own generated people (`src/player/body.ts`) on the shared skeleton (`public/models/rig.glb`).
- Sounds: events only, played by the audio layer.

No outside textures, models, logos or photographs are shipped. Reference photographs were used for looking only.
