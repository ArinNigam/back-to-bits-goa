// Light and air shared by every effect in the weather and life plugins: one set of uniforms fed from the
// environment, plus the GLSL that uses them. Nothing here adds lights or passes.
import * as THREE from 'three';
import type { Game } from '../../core/game';

export const look = {
  uTime: { value: 0 },
  uFogCol: { value: new THREE.Color() },
  uFogDen: { value: 0.0003 },
  /** towards the sun, or the moon at night */
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() },
  uSkyCol: { value: new THREE.Color() },
  uGroundCol: { value: new THREE.Color() },
};

/** the south-west monsoon blows towards the north-east; the trees lean the same way */
export const WIND_DIR = new THREE.Vector3(0.8, 0, -0.6);

let stamp = -1;
let stampPaused = false;
export function updateLook(game: Game): void {
  if (stamp === game.frame && stampPaused === game.paused) return;
  stamp = game.frame;
  stampPaused = game.paused;
  const e = game.env;
  look.uTime.value = game.elapsed;
  look.uFogCol.value.copy(e.fog.color);
  look.uFogDen.value = e.fog.density;
  look.uSunDir.value.copy(e.lightDir);
  look.uSunCol.value.copy(e.sun.color).multiplyScalar(e.sun.intensity / Math.PI);
  look.uSkyCol.value.copy(e.hemi.color).multiplyScalar(e.hemi.intensity / Math.PI);
  look.uGroundCol.value.copy(e.hemi.groundColor).multiplyScalar(e.hemi.intensity / Math.PI);
}

/** Uniform block for a lit effect: the shared values by reference, the renderer's point lights, and your own. */
export function litUniforms(own: Record<string, THREE.IUniform> = {}): Record<string, THREE.IUniform> {
  return Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.lights), look, own);
}

export const GLSL_LOOK = /* glsl */ `
uniform float uTime, uFogDen;
uniform vec3 uFogCol, uSunDir, uSunCol, uSkyCol, uGroundCol;
float fogAt(float d) { float f = uFogDen * d; return 1.0 - exp(-f * f); }
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 h31(float p) { vec3 q = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
`;

/** vec3 lampLight(vec3 viewPosition): what the real street and shop lamps add at a point in the air */
export const GLSL_LAMPS = /* glsl */ `
#if NUM_POINT_LIGHTS > 0
struct PointLight { vec3 position; vec3 color; float distance; float decay; };
uniform PointLight pointLights[NUM_POINT_LIGHTS];
#endif
vec3 lampLight(vec3 vp) {
  vec3 c = vec3(0.0);
  #if NUM_POINT_LIGHTS > 0
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
    vec3 d = pointLights[i].position - vp;
    float q = dot(d, d);
    float r = pointLights[i].distance;
    float k = r > 0.0 ? clamp(1.0 - (q * q) / (r * r * r * r), 0.0, 1.0) : 1.0;
    c += pointLights[i].color * (k * k / (1.2 + q));
  }
  #endif
  return c;
}
`;

export const GLSL_OUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/** small deterministic generator, so every visit has the same trees-and-birds layout */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** an instanced quad with corners (-1..1, -1..1) in `position.xy` */
export function quadGeometry(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** a mesh that follows the camera or is placed by its shader: never culled, never moved by the scene graph */
export function effectMesh(geo: THREE.BufferGeometry, mat: THREE.Material, name: string, order: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.frustumCulled = false;
  m.matrixAutoUpdate = false;
  m.castShadow = m.receiveShadow = false;
  m.renderOrder = order;
  return m;
}
