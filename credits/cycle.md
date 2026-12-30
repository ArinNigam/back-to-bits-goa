# The cycle

Everything here was made for Back to BITS Goa. No downloaded models, textures, recordings or code.

- **The machine** (`src/plugins/cycle/model.ts`): a generic Indian roadster built in code from tubes, rings and
  plates, 3952 triangles, vertex colours on one shared material. It copies no maker's frame, badge or name.
  There is no `blender/cycle.py` or `public/models/cycle.glb`: nothing is loaded for it.
- **The ride** (`src/plugins/cycle/ride.ts`, `spec.ts`): an original single-track model on the game's own
  character controller and Rapier (already a dependency of the game).
- **The rider's pose** (`src/plugins/cycle/rider.ts`): two-bone reaches written for this plugin, laid over the
  player's own figure.
- **Sound** (`src/plugins/cycle/sound.ts`): wind, tyre, freewheel, brake squeal, skid and rattle are synthesised
  on the spot with Web Audio and play into the audio plugin's master volume. The bell, clatter, chain, thud and
  bark one-shots are the audio plugin's own generated sounds, requested through the `sfx` and `bell` events.
- **Words**: the Hinglish lines and keepsake texts were written for the game. No real people are named.
