# Vegetation

No outside models, textures, photos or sounds are used. Every plant, leaf picture, hedge, flower bed and
grass tuft is generated in code (`src/plugins/vegetation/`).

Positions come from two sources:

- **OpenStreetMap** (tree nodes, land use, roads, buildings), © OpenStreetMap contributors, ODbL.
  Already credited for the campus data in `public/data/campus.json`.
- **The official campus map image**: tree symbol positions, the curved hedge ribbons and the place of the
  "BITS-PILANI GOA" lettering were measured from it. Only coordinates are stored (`data.ts`); no part of
  the image is shipped.

Reference photos were only looked at. No crest or logo is reproduced.
