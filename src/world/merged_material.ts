// One material for a whole building. A landmark model has ten to twenty materials that differ only in colour,
// gloss, glow and which shared detail texture they carry, and each of them used to cost a draw call. Here every
// vertex knows the number of its material (a "slot"), the slots' values sit in a small uniform table that is
// copied from the real materials every frame (so a lamp a plugin switches still switches), and the detail
// textures are the layers of one texture array. The shading is three.js's own standard shader, fed per slot, so
// the picture is the same as with the separate materials.
import * as THREE from 'three';

/** most materials one merged mesh can hold */
export const SLOTS = 32;
const ROWS = 3;
const SIZE = 256;

/** detail texture -> its layer. A texture gets the next free layer when a landmark first uses it. */
const layers = new WeakMap<THREE.Texture, number>();
let filled = 0;
const LAYERS = 14;
let array: THREE.DataArrayTexture | null = null;

/** The shared detail textures as one array texture (3.7 MB with the smaller sizes). */
function detailArray(): THREE.DataArrayTexture {
  if (array) return array;
  array = new THREE.DataArrayTexture(new Uint8Array(SIZE * SIZE * 4 * LAYERS), SIZE, SIZE, LAYERS);
  array.format = THREE.RGBAFormat;
  array.type = THREE.UnsignedByteType;
  array.colorSpace = THREE.SRGBColorSpace;
  array.wrapS = array.wrapT = THREE.RepeatWrapping;
  array.magFilter = THREE.LinearFilter;
  array.minFilter = THREE.LinearMipmapLinearFilter;
  array.generateMipmaps = true;
  array.name = 'detail_array';
  array.needsUpdate = true;
  return array;
}

/** The layer of a shared detail texture, -1 for "no texture", -2 for a texture that is not one of them. */
export function layerOf(t: THREE.Texture | null): number {
  if (!t) return -1;
  const known = layers.get(t);
  if (known !== undefined) return known;
  let layer = -2;
  const c = t.image as HTMLCanvasElement | undefined;
  if (t.name.startsWith('detail_') && c instanceof HTMLCanvasElement && c.width === SIZE && c.height === SIZE) {
    if (filled < LAYERS) {
      layer = filled++;
      const a = detailArray();
      const row = SIZE * 4;
      const copy = document.createElement('canvas');
      copy.width = copy.height = SIZE;
      const ctx = copy.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(c, 0, 0);
      const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
      const data = a.image.data as Uint8Array;
      // a canvas is turned upside down on its way to the graphics card, an array texture is not: turn it here
      for (let y = 0; y < SIZE; y++) data.set(px.subarray((SIZE - 1 - y) * row, (SIZE - y) * row), layer * SIZE * row + y * row);
      a.anisotropy = Math.max(a.anisotropy, t.anisotropy);
      a.needsUpdate = true;
    }
  }
  layers.set(t, layer);
  return layer;
}

const plainCompile = THREE.Material.prototype.onBeforeCompile;

/** Whether the merged shader can draw a material exactly. Anything out of the ordinary keeps its own draw call. */
export function canMerge(mat: THREE.Material | THREE.Material[]): mat is THREE.MeshStandardMaterial {
  if (Array.isArray(mat)) return false;
  const m = mat as THREE.MeshPhysicalMaterial;
  return (
    m.isMeshStandardMaterial === true &&
    !m.isMeshPhysicalMaterial &&
    m.onBeforeCompile === plainCompile &&
    m.blending === THREE.NormalBlending &&
    m.side !== THREE.BackSide &&
    m.shadowSide === null &&
    m.depthTest &&
    m.colorWrite &&
    m.fog &&
    m.toneMapped &&
    m.alphaTest === 0 &&
    !m.alphaHash &&
    !m.polygonOffset &&
    !m.flatShading &&
    !m.wireframe &&
    !m.normalMap &&
    !m.roughnessMap &&
    !m.metalnessMap &&
    !m.emissiveMap &&
    !m.aoMap &&
    !m.lightMap &&
    !m.alphaMap &&
    !m.displacementMap &&
    !m.envMap &&
    (m.transparent || m.depthWrite) &&
    layerOf(m.map) > -2 &&
    (!m.bumpMap || m.bumpMap === m.map)
  );
}

export class MergedMaterial extends THREE.MeshStandardMaterial {
  /** the real materials, by slot */
  readonly slots: THREE.MeshStandardMaterial[] = [];
  private readonly table = new Float32Array(SLOTS * ROWS * 4);

  /** `like`: a material of the group, for whether and how the group is see-through */
  constructor(like: THREE.MeshStandardMaterial) {
    super({ color: 0xffffff });
    this.name = 'merged';
    this.side = like.transparent ? like.side : THREE.FrontSide;
    this.transparent = like.transparent;
    this.depthWrite = like.depthWrite;
    this.forceSinglePass = like.forceSinglePass;
    const table = { value: this.table };
    const detail = { value: detailArray() };
    this.onBeforeCompile = (shader) => {
      shader.uniforms.uSlots = table;
      shader.uniforms.uDetail = detail;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 aMix; // rgb: square root of the vertex colour, a: slot
          uniform vec4 uSlots[${SLOTS * ROWS}];
          varying vec4 vSlotA; // colour, roughness
          varying vec4 vSlotB; // glow, metalness
          varying vec3 vSlotC; // texture layer, relief, opacity
          varying vec2 vSlotUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          int slot = int(aMix.a * 255.0 + 0.5) * ${ROWS};
          vSlotA = uSlots[slot];
          vSlotA.rgb *= aMix.rgb * aMix.rgb;
          vSlotB = uSlots[slot + 1];
          vec4 slotC = uSlots[slot + 2];
          vSlotC = slotC.xzw;
          vSlotUv = uv * slotC.y;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform highp sampler2DArray uDetail;
          varying vec4 vSlotA;
          varying vec4 vSlotB;
          varying vec3 vSlotC;
          varying vec2 vSlotUv;
          // the relief of three.js's bumpmap_pars_fragment
          vec3 slotRelief(vec3 p, vec3 n, vec2 dH, float faceDirection) {
            vec3 sx = normalize(dFdx(p));
            vec3 sy = normalize(dFdy(p));
            vec3 r1 = cross(sy, n);
            vec3 r2 = cross(n, sx);
            float det = dot(sx, r1) * faceDirection;
            vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
            return normalize(abs(det) * n - g);
          }`,
        )
        .replace(
          '#include <map_fragment>',
          `vec2 slotDx = dFdx(vSlotUv);
          vec2 slotDy = dFdy(vSlotUv);
          float slotLayer = floor(vSlotC.x + 0.5);
          diffuseColor.rgb *= vSlotA.rgb;
          diffuseColor.a *= vSlotC.z;
          if (slotLayer >= 0.0) diffuseColor.rgb *= textureGrad(uDetail, vec3(vSlotUv, slotLayer), slotDx, slotDy).rgb;`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSlotA.a;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSlotB.a;')
        .replace(
          '#include <normal_fragment_maps>',
          `if (vSlotC.y > 0.0) {
            float h0 = textureGrad(uDetail, vec3(vSlotUv, slotLayer), slotDx, slotDy).x;
            float hx = textureGrad(uDetail, vec3(vSlotUv + slotDx, slotLayer), slotDx, slotDy).x;
            float hy = textureGrad(uDetail, vec3(vSlotUv + slotDy, slotLayer), slotDx, slotDy).x;
            normal = slotRelief(-vViewPosition, normal, vSlotC.y * vec2(hx - h0, hy - h0), faceDirection);
          }`,
        )
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vSlotB.rgb;');
    };
    this.customProgramCacheKey = () => 'merged-landmark';
  }

  /** Slot number of a real material; -1 when the table is full. */
  slotFor(m: THREE.MeshStandardMaterial): number {
    let i = this.slots.indexOf(m);
    if (i < 0 && this.slots.length < SLOTS) i = this.slots.push(m) - 1;
    return i;
  }

  /** Copy the real materials' present values into the table (once per drawn frame). */
  refresh(): void {
    const t = this.table;
    for (let i = 0; i < this.slots.length; i++) {
      const m = this.slots[i];
      const o = i * ROWS * 4;
      t[o] = m.color.r;
      t[o + 1] = m.color.g;
      t[o + 2] = m.color.b;
      t[o + 3] = m.roughness;
      t[o + 4] = m.emissive.r * m.emissiveIntensity;
      t[o + 5] = m.emissive.g * m.emissiveIntensity;
      t[o + 6] = m.emissive.b * m.emissiveIntensity;
      t[o + 7] = m.metalness;
      t[o + 8] = layerOf(m.map);
      t[o + 9] = m.map ? m.map.repeat.x : 0;
      t[o + 10] = m.bumpMap ? m.bumpScale : 0;
      t[o + 11] = m.opacity;
    }
  }
}
