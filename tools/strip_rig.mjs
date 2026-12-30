// Makes public/models/rig.glb from the Xbot sample character: the skeleton and the five clips the game
// plays, cut down to the bones it keeps. Every person in the game is a body generated in code
// (src/player/body.ts) on this skeleton, so the mannequin's own meshes are dead weight in the download.
//
//   node tools/strip_rig.mjs [source=blender/rig/xbot.glb] [out=public/models/rig.glb]
//
// Keep KEEP and CLIPS in step with src/player/figure.ts.
import { readFileSync, writeFileSync } from 'node:fs';

const KEEP = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
];
const CLIPS = ['idle', 'walk', 'run', 'agree', 'headShake'];
const bare = (n) => n.replace(/^mixamorig:?/, '');

const src = process.argv[2] || 'blender/rig/xbot.glb';
const out = process.argv[3] || 'public/models/rig.glb';

const glb = readFileSync(src);
if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB file');
const jsonLen = glb.readUInt32LE(12);
const j = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen + 8;
const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLen));

// ---- nodes: the meshes go; indices stay as they are so that skins and animations still point at the right bones
const meshNodes = new Set();
j.nodes.forEach((n, i) => {
  if (n.mesh !== undefined) meshNodes.add(i);
});
for (const n of j.nodes) {
  if (n.children) n.children = n.children.filter((c) => !meshNodes.has(c));
  delete n.mesh;
  delete n.skin;
}
for (const i of meshNodes) j.nodes[i] = { name: 'unused' };
for (const s of j.scenes) s.nodes = s.nodes.filter((c) => !meshNodes.has(c));

// ---- skins: the joint list is what tells a loader which nodes are bones; the bind matrices went with the meshes
j.skins = (j.skins || []).map((s) => ({ joints: s.joints, ...(s.skeleton !== undefined ? { skeleton: s.skeleton } : {}) }));

// ---- animations: the clips the game plays; rotations of the kept bones and the bob of the hips
const accessors = [];
const views = [];
const chunks = [];
let offset = 0;
const moved = new Map();
const take = (index) => {
  if (moved.has(index)) return moved.get(index);
  const a = j.accessors[index];
  const v = j.bufferViews[a.bufferView];
  if (v.byteStride) throw new Error('interleaved animation data is not handled');
  const comps = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  if (!comps || a.componentType !== 5126) throw new Error(`unexpected animation accessor ${a.type}/${a.componentType}`);
  const start = (v.byteOffset || 0) + (a.byteOffset || 0);
  const length = a.count * comps * 4;
  chunks.push(bin.subarray(start, start + length));
  views.push({ buffer: 0, byteOffset: offset, byteLength: length });
  offset += length;
  const copy = { bufferView: views.length - 1, componentType: 5126, count: a.count, type: a.type };
  if (a.min) copy.min = a.min;
  if (a.max) copy.max = a.max;
  accessors.push(copy);
  moved.set(index, accessors.length - 1);
  return accessors.length - 1;
};

const animations = [];
for (const name of CLIPS) {
  const a = j.animations.find((x) => x.name === name);
  if (!a) throw new Error(`clip ${name} is not in ${src}`);
  const samplers = [];
  const channels = [];
  for (const c of a.channels) {
    const bone = bare(j.nodes[c.target.node].name || '');
    const path = c.target.path;
    if (!KEEP.includes(bone)) continue;
    if (!(path === 'rotation' || (path === 'translation' && bone === 'Hips'))) continue;
    const s = a.samplers[c.sampler];
    samplers.push({ input: take(s.input), output: take(s.output), interpolation: s.interpolation || 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: c.target.node, path } });
  }
  animations.push({ name, samplers, channels });
}
for (const bone of KEEP) {
  if (!j.nodes.some((n) => bare(n.name || '') === bone)) throw new Error(`bone ${bone} is not in ${src}`);
}

const body = Buffer.concat(chunks);
const outJson = {
  asset: { version: '2.0', generator: 'bits-goa-ride tools/strip_rig.mjs' },
  scene: j.scene ?? 0,
  scenes: j.scenes,
  nodes: j.nodes,
  skins: j.skins,
  animations,
  accessors,
  bufferViews: views,
  buffers: [{ byteLength: body.length }],
};

const pad = (buf, fill) => {
  const extra = (4 - (buf.length % 4)) % 4;
  return extra ? Buffer.concat([buf, Buffer.alloc(extra, fill)]) : buf;
};
const jsonChunk = pad(Buffer.from(JSON.stringify(outJson), 'utf8'), 0x20);
const binChunk = pad(body, 0);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
const h1 = Buffer.alloc(8);
h1.writeUInt32LE(jsonChunk.length, 0);
h1.writeUInt32LE(0x4e4f534a, 4);
const h2 = Buffer.alloc(8);
h2.writeUInt32LE(binChunk.length, 0);
h2.writeUInt32LE(0x004e4942, 4);
writeFileSync(out, Buffer.concat([header, h1, jsonChunk, h2, binChunk]));
const kb = (n) => (n / 1024).toFixed(0) + ' KB';
console.log(`${src} ${kb(glb.length)} -> ${out} ${kb(12 + 16 + jsonChunk.length + binChunk.length)}: ${animations.length} clips, ${animations.reduce((n, a) => n + a.channels.length, 0)} tracks, ${j.nodes.length} nodes`);
