# Credits: covered walkways and the Grand Spine

Everything in `src/plugins/walkways.plugin.ts` and `src/plugins/walkways/` is self-made for this game. No outside
models, textures, fonts, sounds or images are used.

- **Geometry** (roofs, posts, beams, piers, benches, planters, leaves, lanterns, gateways): generated in TypeScript at load.
- **Textures**: the shared detail textures of the game (`src/world/detail.ts`, also self-made) plus two drawn on a
  canvas here: the white boarded ceiling and the red patterned floor tile.
- **Signs, notice boards and posters**: drawn on a canvas in `signs.ts` with system fonts. All notice texts are invented.
  Direction boards carry plain text only, no crest and no logos.
- **D side** (`x_d_*` ways in `tools/overrides.json`): the covered ring round DH-1 to DH-4, its gateways, the link to the
  D-Mess and the Spine's roof over the road are laid out from the owner's memory, checked by eye against a campus tour
  video and a satellite picture. Neither is shipped, traced or used as a texture.
- **Layout**: the lines of the walkways come from `public/data/campus.json`, built from OpenStreetMap
  (© OpenStreetMap contributors, ODbL), which is credited in the main `CREDITS.md`.
- Reference photos were only looked at for proportions, colours and sign wording. None is shipped or traced.
