// Fetches the sample character whose skeleton and clips the game animates people with, and makes
// public/models/rig.glb from it. The file is Adobe Mixamo's, distributed with the three.js examples; it is not
// ours to license, so it is not in this repository. Runs before `npm run dev` and `npm run build`; does nothing
// when rig.glb is there.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const URL_ = 'https://raw.githubusercontent.com/mrdoob/three.js/r188/examples/models/gltf/Xbot.glb';
const SHA = '002f8d269de68e5dce3d25195caf390d1aa359bbfaae3fcf4c8dc78ec36c3ba5';
const SRC = 'blender/rig/xbot.glb';
const OUT = 'public/models/rig.glb';
const sha = (b) => createHash('sha256').update(b).digest('hex');

if (!existsSync(OUT)) {
  if (!existsSync(SRC) || sha(readFileSync(SRC)) !== SHA) {
    console.log('fetching the character rig from the three.js examples ...');
    const r = await fetch(URL_);
    if (!r.ok) throw new Error(`could not fetch the character rig: HTTP ${r.status} ${URL_}`);
    const b = Buffer.from(await r.arrayBuffer());
    if (sha(b) !== SHA) throw new Error('the fetched character rig is not the expected file');
    mkdirSync('blender/rig', { recursive: true });
    writeFileSync(SRC, b);
  }
  execFileSync(process.execPath, ['tools/strip_rig.mjs'], { stdio: 'inherit' });
}
