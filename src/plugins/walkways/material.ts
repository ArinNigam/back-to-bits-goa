// One material for everything a walkway is made of. The shared detail textures (src/world/detail.ts) are
// copied into the layers of a single array texture and every vertex names its layer, so a whole stretch of
// walkway (roof, posts, floor, brick piers, plants) is one draw call instead of eight.
import * as THREE from 'three';
import { detailTexture, type DetailKind } from '../../world/detail';

/** Texture layers. The number is stored per vertex. */
export const L = {
  plain: 0, // painted surfaces: a hint of plaster
  tile: 1, // clay roof tiles
  brick: 2,
  stone: 3, // polished floor slabs
  plank: 4, // white boarded ceiling, joints run down the slope
  motif: 5, // red patterned floor tiles with a cream star
  leaf: 6, // no texture
  lamp: 7, // no texture, glows at night
  metal: 8, // no texture, black painted steel
  rough: 9, // unpolished concrete / stone tops
} as const;
export type Layer = (typeof L)[keyof typeof L];

const SIZE = 256;
const TEX_LAYERS = 7;
/** metres covered by one repeat, per layer; the geometry builder divides its UVs by this */
export const REPEAT: number[] = [3.2, 1.2, 1.2, 2.4, 2, 0.6, 1, 1, 1, 3.2];

export interface WalkUniforms {
  uAtlas: { value: THREE.DataArrayTexture };
  uNight: { value: number };
  uDay: { value: number };
  uWet: { value: number };
}

function drawPlank(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const x = c.getContext('2d')!;
  x.fillStyle = '#f4f2ee';
  x.fillRect(0, 0, SIZE, SIZE);
  // 2 m of ceiling: four boards, a dark joint and a soft bevel between them
  for (let i = 0; i < 4; i++) {
    const u = (i * SIZE) / 4;
    x.fillStyle = i % 2 ? 'rgba(120,110,100,0.05)' : 'rgba(255,255,255,0.35)';
    x.fillRect(u, 0, SIZE / 4, SIZE);
    x.fillStyle = 'rgba(70,64,60,0.62)';
    x.fillRect(u, 0, 3, SIZE);
    x.fillStyle = 'rgba(70,64,60,0.16)';
    x.fillRect(u + 3, 0, 4, SIZE);
  }
  return c;
}

/** The encaustic floor tile of the Grand Spine: red squares alternating with a cream eight-point star. */
function drawMotif(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const x = c.getContext('2d')!;
  const h = SIZE / 2;
  const star = (cx: number, cy: number) => {
    x.fillStyle = '#ead9b8';
    x.fillRect(cx - h / 2, cy - h / 2, h, h);
    x.fillStyle = '#8f3a2c';
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      x.beginPath();
      x.moveTo(cx + (sx * h) / 2, cy + (sy * h) / 2);
      x.lineTo(cx + sx * h * 0.16, cy + (sy * h) / 2);
      x.lineTo(cx + (sx * h) / 2, cy + sy * h * 0.16);
      x.fill();
    }
    x.fillStyle = '#4a2a26';
    x.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const r = i % 2 ? h * 0.17 : h * 0.4;
      x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    x.fill();
    x.fillStyle = '#e2b765';
    x.beginPath();
    x.arc(cx, cy, h * 0.11, 0, 7);
    x.fill();
  };
  x.fillStyle = '#b5483a';
  x.fillRect(0, 0, SIZE, SIZE);
  star(h / 2, h / 2);
  star(h * 1.5, h * 1.5);
  x.strokeStyle = 'rgba(40,20,16,0.55)';
  x.lineWidth = 2;
  x.strokeRect(0, 0, h, h);
  x.strokeRect(h, h, h, h);
  return c;
}

function buildAtlas(anisotropy: number): THREE.DataArrayTexture {
  const data = new Uint8Array(SIZE * SIZE * 4 * TEX_LAYERS);
  const from = (kind: DetailKind) => detailTexture(kind).image as HTMLCanvasElement;
  const sources = [from('plaster'), from('rooftile'), from('brick'), from('stone'), drawPlank(), drawMotif(), from('concrete')];
  sources.forEach((src, i) => {
    const px = src.getContext('2d')!.getImageData(0, 0, SIZE, SIZE).data;
    data.set(px, i * SIZE * SIZE * 4);
  });
  const t = new THREE.DataArrayTexture(data, SIZE, SIZE, TEX_LAYERS);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.name = 'walkway_layers';
  t.needsUpdate = true;
  return t;
}

export interface WalkMaterials {
  solid: THREE.MeshStandardMaterial;
  /** the same look, drawn from both sides: leaves and other thin things */
  thin: THREE.MeshStandardMaterial;
  uniforms: WalkUniforms;
}

export function makeMaterials(anisotropy: number): WalkMaterials {
  const uniforms: WalkUniforms = {
    uAtlas: { value: buildAtlas(anisotropy) },
    uNight: { value: 0 },
    uDay: { value: 1 },
    uWet: { value: 0 },
  };
  const make = (name: string, side: THREE.Side) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side });
    m.name = name;
    // the roofs are thin: casting from their upper face avoids stripes on the tiles
    m.shadowSide = THREE.FrontSide;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          attribute vec4 aCol; // rgb = sRGB colour, a = layer / 255
          attribute vec4 aFx;  // x = warm lamp light at night, y = cool lamp light at night, z = bounced daylight
          flat varying float vLayer;
          varying vec3 vWalkCol;
          varying vec3 vFx;
          varying vec2 vWalkUv;`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          vLayer = floor(aCol.a * 255.0 + 0.5);
          vWalkCol = pow(aCol.rgb, vec3(2.2));
          vFx = aFx.xyz;
          vWalkUv = uv;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          uniform sampler2DArray uAtlas;
          uniform float uNight, uDay, uWet;
          flat varying float vLayer;
          varying vec3 vWalkCol;
          varying vec3 vFx;
          varying vec2 vWalkUv;
          const float WALK_ROUGH[10] = float[10](0.86, 0.84, 0.88, 0.37, 0.7, 0.42, 0.75, 0.4, 0.5, 0.8);
          vec3 walkBump(vec3 pos, vec3 n, vec2 dH, float fd) {
            vec3 sx = dFdx(pos), sy = dFdy(pos);
            vec3 r1 = cross(sy, n), r2 = cross(n, sx);
            float det = dot(sx, r1) * fd;
            return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
          }`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          int layer = int(vLayer);
          float texLayer = layer == 9 ? 6.0 : min(vLayer, 5.0);
          // sampled outside the branch so the derivatives stay valid
          vec3 walkTex = texture(uAtlas, vec3(vWalkUv, texLayer)).rgb;
          if (layer >= 6 && layer <= 8) walkTex = vec3(1.0);
          diffuseColor.rgb *= vWalkCol * walkTex;
          float walkRough = WALK_ROUGH[layer];
          if (layer == 1) { // clay drinks the rain and darkens
            diffuseColor.rgb *= 1.0 - 0.38 * uWet;
            walkRough = mix(walkRough, 0.42, uWet);
          }`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = walkRough;')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          {
            float amp = layer == 1 ? 0.03 : (layer == 2 ? 0.012 : 0.0);
            vec2 dx = dFdx(vWalkUv), dy = dFdy(vWalkUv);
            float h0 = walkTex.g;
            float hx = texture(uAtlas, vec3(vWalkUv + dx, texLayer)).g;
            float hy = texture(uAtlas, vec3(vWalkUv + dy, texLayer)).g;
            // fades out before the relief gets smaller than a pixel
            amp *= 1.0 - smoothstep(0.02, 0.09, max(length(dx), length(dy)));
            if (amp > 0.0) normal = walkBump(-vViewPosition, normal, amp * vec2(hx - h0, hy - h0), faceDirection);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          vec3 lampLight = vFx.x * vec3(0.9, 0.6, 0.34) + vFx.y * vec3(0.95, 0.97, 1.0);
          if (layer == 7) totalEmissiveRadiance += vWalkCol * (0.12 * uDay + 2.4 * uNight);
          else totalEmissiveRadiance += diffuseColor.rgb * (lampLight * uNight + vFx.z * uDay);`,
        );
    };
    m.customProgramCacheKey = () => 'walkway-v1';
    return m;
  };
  return { solid: make('walkway_solid', THREE.FrontSide), thin: make('walkway_thin', THREE.DoubleSide), uniforms };
}
