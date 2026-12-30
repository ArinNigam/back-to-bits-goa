// Build step for the Library model (called by blender/library.py, never shipped): packs a GLB with
// EXT_meshopt_compression, which the game's loader already decodes. Geometry stays the same to about a millimetre.
//   node src/plugins/library/pack.mjs public/models/library.glb
import fs from 'node:fs';
import { MeshoptEncoder as E } from 'meshoptimizer/encoder';

const file = process.argv[2];
const glb = fs.readFileSync(file);
const jsonLen = glb.readUInt32LE(12);
const doc = JSON.parse(glb.subarray(20, 20 + jsonLen).toString());
const bin = glb.subarray(28 + jsonLen);
await E.ready;

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPE = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const read = (i) => {
  const a = doc.accessors[i];
  const v = doc.bufferViews[a.bufferView];
  const T = TYPE[a.componentType];
  const n = a.count * WIDTH[a.type];
  const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (v.byteStride && v.byteStride !== WIDTH[a.type] * T.BYTES_PER_ELEMENT) throw new Error('interleaved input is not supported');
  return new T(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * T.BYTES_PER_ELEMENT));
};

const accessors = [];
const views = [];
const chunks = [];
let packed = 0;
let plain = 0;
function push(data, count, stride, mode, filter, accessor) {
  const bytes = E.encodeGltfBuffer(data, count, stride, mode);
  const ext = { buffer: 0, byteOffset: packed, byteLength: bytes.length, byteStride: stride, count, mode };
  if (filter) ext.filter = filter;
  const view = { buffer: 1, byteOffset: plain, byteLength: count * stride, target: mode === 'ATTRIBUTES' ? 34962 : 34963, extensions: { EXT_meshopt_compression: ext } };
  if (mode === 'ATTRIBUTES') view.byteStride = stride;
  views.push(view);
  chunks.push(bytes, new Uint8Array((4 - (bytes.length % 4)) % 4));
  packed += bytes.length + ((4 - (bytes.length % 4)) % 4);
  plain += count * stride + ((4 - ((count * stride) % 4)) % 4);
  return accessors.push({ bufferView: views.length - 1, count, ...accessor }) - 1;
}
/** reorder a vertex array of `width` components */
const shuffle = (src, width, remap, count) => {
  const out = new src.constructor(count * width);
  for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) for (let k = 0; k < width; k++) out[remap[i] * width + k] = src[i * width + k];
  return out;
};

for (const mesh of doc.meshes) {
  for (const p of mesh.primitives) {
    const material = p.material === undefined ? '' : doc.materials[p.material].name;
    const indices = Uint32Array.from(read(p.indices));
    const [remap, count] = E.reorderMesh(indices, true, true);
    const old = p.attributes;
    p.attributes = {};
    const pos = shuffle(read(old.POSITION), 3, remap, count);
    const min = [1e9, 1e9, 1e9];
    const max = [-1e9, -1e9, -1e9];
    const packedPos = E.encodeFilterExp(pos, count, 12, 16);
    pos.forEach((v, i) => {
      min[i % 3] = Math.min(min[i % 3], v);
      max[i % 3] = Math.max(max[i % 3], v);
    });
    p.attributes.POSITION = push(packedPos, count, 12, 'ATTRIBUTES', 'EXPONENTIAL', { componentType: 5126, type: 'VEC3', min, max });
    if (old.NORMAL !== undefined) {
      const n = shuffle(read(old.NORMAL), 3, remap, count);
      const n4 = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) n4.set([n[i * 3], n[i * 3 + 1], n[i * 3 + 2], 0], i * 4);
      p.attributes.NORMAL = push(E.encodeFilterOct(n4, count, 4, 8), count, 4, 'ATTRIBUTES', 'OCTAHEDRAL', { componentType: 5120, normalized: true, type: 'VEC3' });
    }
    // only materials with a shared detail texture need texture coordinates (docs/ENGINE.md, section 3)
    if (old.TEXCOORD_0 !== undefined && !/^(flat|glass|emit|night|metal)_/.test(material)) {
      const uv = shuffle(read(old.TEXCOORD_0), 2, remap, count);
      p.attributes.TEXCOORD_0 = push(E.encodeFilterExp(uv, count, 8, 15), count, 8, 'ATTRIBUTES', 'EXPONENTIAL', { componentType: 5126, type: 'VEC2' });
    }
    if (old.COLOR_0 !== undefined) {
      const c = shuffle(read(old.COLOR_0), 4, remap, count);
      p.attributes.COLOR_0 = push(new Uint8Array(c.buffer), count, 8, 'ATTRIBUTES', null, { componentType: 5123, normalized: true, type: 'VEC4' });
    }
    const wide = count > 65535;
    const idx = wide ? indices : Uint16Array.from(indices);
    p.indices = push(new Uint8Array(idx.buffer), indices.length, wide ? 4 : 2, 'TRIANGLES', null, { componentType: wide ? 5125 : 5123, type: 'SCALAR' });
  }
}

doc.accessors = accessors;
doc.bufferViews = views;
doc.buffers = [{ byteLength: packed }, { byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } }];
doc.extensionsUsed = [...new Set([...(doc.extensionsUsed ?? []), 'EXT_meshopt_compression', 'KHR_mesh_quantization'])];
doc.extensionsRequired = [...new Set([...(doc.extensionsRequired ?? []), 'EXT_meshopt_compression', 'KHR_mesh_quantization'])];
const json = Buffer.from(JSON.stringify(doc));
const jsonPad = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const body = Buffer.concat(chunks);
const head = Buffer.alloc(20);
head.write('glTF', 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(28 + jsonPad.length + body.length, 8);
head.writeUInt32LE(jsonPad.length, 12);
head.write('JSON', 16);
const mid = Buffer.alloc(8);
mid.writeUInt32LE(body.length, 0);
mid.write('BIN\0', 4);
fs.writeFileSync(file, Buffer.concat([head, jsonPad, mid, body]));
console.log(`[pack] ${(glb.length / 1e6).toFixed(2)} MB -> ${((28 + jsonPad.length + body.length) / 1e6).toFixed(2)} MB`);
