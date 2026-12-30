// Writes public/data/heroes.json: the markers of every landmark model (public/models/*.glb), in the
// model's own frame, so that the game knows where doors, seats and signs will be before a model has been
// downloaded (far models arrive while the game runs; see Heroes.plan() in src/world/hero.ts).
//
//   node tools/hero_manifest.mjs
//
// Run it after any model has been rebuilt. A stale or missing file is harmless: plugins that lay things
// out around doors then only learn about a far building when its model arrives.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = path.join(root, 'public/models');
const outFile = path.join(root, 'public/data/heroes.json');

function readGlbJson(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  const len = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('first chunk is not JSON');
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

// column-major 4x4 helpers
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function compose(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
const local = (n) => n.matrix ?? compose(n.translation, n.rotation, n.scale);
// the same clean-up three.js applies to node names (PropertyBinding.sanitizeNodeName)
const sanitize = (name) => name.replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');
const round = (v) => Math.round(v * 1e4) / 1e4;

const out = {};
let total = 0;
for (const file of fs.readdirSync(modelsDir).filter((f) => f.endsWith('.glb')).sort()) {
  const id = file.replace(/\.glb$/, '');
  let json;
  try {
    json = readGlbJson(path.join(modelsDir, file));
  } catch (err) {
    console.warn(`skip ${file}: ${err.message}`);
    continue;
  }
  const nodes = json.nodes ?? [];
  const markers = [];
  const seen = new Set();
  const walk = (index, parent, inInterior) => {
    const n = nodes[index];
    const m = mul(parent, local(n));
    const name = sanitize(n.name ?? '');
    const interior = inInterior || name.startsWith('INT_');
    if (name.startsWith('MK_')) {
      const entry = { n: name, m: m.map(round) };
      if (n.extras && Object.keys(n.extras).length) entry.e = n.extras;
      if (interior) entry.i = 1;
      // duplicated names get a suffix from the loader that cannot be predicted: leave those to the real model
      if (seen.has(name)) entry.dup = 1;
      seen.add(name);
      markers.push(entry);
    }
    for (const c of n.children ?? []) walk(c, m, interior);
  };
  for (const r of json.scenes?.[json.scene ?? 0]?.nodes ?? []) walk(r, IDENT, false);
  const dups = new Set(markers.filter((k) => k.dup).map((k) => k.n));
  const kept = markers.filter((k) => !dups.has(k.n));
  if (!kept.length) continue;
  out[id] = { markers: kept };
  total += kept.length;
  console.log(`${id}: ${kept.length} markers${dups.size ? ` (${dups.size} duplicated names left out)` : ''}`);
}
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(`wrote ${path.relative(root, outFile)}: ${Object.keys(out).length} models, ${total} markers, ${(fs.statSync(outFile).size / 1024).toFixed(0)} KB`);
