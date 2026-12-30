# Library (hero `library`)

- Model `public/models/library.glb`: built from scratch by `blender/library.py`. No outside models or textures.
- Footprint: relation 6039406 and the connected ways from OpenStreetMap (© OpenStreetMap contributors, ODbL),
  through `campus.json`. Lawn heights sampled from the game's own terrain.
- Signs, rules board, "Vox Pop" board, posters, clock and all paintings: drawn in code
  (`src/plugins/library/atlas.ts`). The paintings are our own compositions in the spirit of the ones on site, not copies.
  The round emblem is a plain ring with an open book; the institute crest is not used.
- Framed portraits are abstract shapes and show nobody. Names on boards and spoken lines were written for this project.
- `src/plugins/library/pack.mjs` compresses the model at build time with meshoptimizer (Arseny Kapoulkine, MIT licence).

No photographs, logos or downloaded files are shipped. Reference photographs were used for looking only.
