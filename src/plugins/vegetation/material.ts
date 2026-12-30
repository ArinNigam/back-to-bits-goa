// Shared foliage shading: lit by the game's sun and sky only (so plants go dark at night), wind in the
// vertex shader, wet darkening, light shining through leaves when you look towards the sun.
import * as THREE from 'three';
import type { Game } from '../../core/game';

export const uniforms = {
  uLeaf: { value: null as THREE.Texture | null },
  uTime: { value: 0 },
  /** wind strength 0..1 */
  uWind: { value: 0.25 },
  uWindDir: { value: new THREE.Vector3(0.8, 0, -0.6) },
  uWet: { value: 0 },
  /** diffuse part of the sky reflection map, which Lambert materials do not receive on their own */
  uAmb: { value: new THREE.Color() },
  /** the player's chest in view space, and 1 while foliage between the camera and the player is cut away */
  uFocus: { value: new THREE.Vector3(0, 0, -8) },
  uCut: { value: 0 },
  /** world up, in view space */
  uUp: { value: new THREE.Vector3(0, 1, 0) },
};

const _focus = new THREE.Vector3();

export function updateUniforms(game: Game): void {
  const e = game.env;
  uniforms.uTime.value = game.elapsed;
  uniforms.uWind.value = 0.12 + e.wind * e.wind * 0.95;
  uniforms.uWet.value = e.wetness;
  uniforms.uAmb.value.copy(e.hemi.color).lerp(e.fogColor, 0.5).multiplyScalar(0.44 * (1 - e.indoor * 0.55) * (0.12 + 0.88 * (1 - e.night)));
  // Leaves and branches between the follow camera and the player are cut away, so walking under a tree never
  // fills the screen with a crown. Not for fixed or free cameras (photo mode, cutscenes): they keep whole trees.
  const p = game.player?.body.position;
  if (p && game.follow && !game.follow.override) {
    _focus.set(p.x, p.y + 1.1, p.z).applyMatrix4(game.camera.matrixWorldInverse);
    const far = _focus.length();
    uniforms.uFocus.value.copy(_focus);
    uniforms.uUp.value.set(0, 1, 0).transformDirection(game.camera.matrixWorldInverse);
    uniforms.uCut.value = far > 0.6 && far < 24 ? 1 : 0;
  } else {
    uniforms.uCut.value = 0;
  }
}

const FRAG_PARS = /* glsl */ `
uniform vec3 uAmb;
uniform float uWet;
// keep thin leaves from vanishing in the distance: smaller mips get their opacity back
float leafAlpha(float a, vec2 texel) {
  float m = max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)));
  return a * (1.0 + 0.28 * clamp(0.5 * log2(max(m, 1.0)), 0.0, 5.0));
}`;

const NORMAL = /* glsl */ `
float faceDirection = 1.0; // leaves are lit by their puffy normal on both sides
vec3 normal = normalize(vNormal);
vec3 nonPerturbedNormal = normal;`;

const light = (leafK: string) => /* glsl */ `#include <lights_fragment_end>
reflectedLight.indirectDiffuse += uAmb * diffuseColor.rgb;
#if NUM_DIR_LIGHTS > 0
{
  vec3 sunL = directionalLights[0].direction;
  float back = pow(saturate(dot(-normalize(vViewPosition), sunL)), 5.0);
  float wrap = saturate(0.45 - 0.55 * dot(normal, sunL)) * 0.5;
  reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(1.15, 1.2, 0.55) * RECIPROCAL_PI * (wrap + back * 0.55) * ${leafK};
}
#endif`;

const WET = /* glsl */ `#include <color_fragment>
diffuseColor.rgb *= 1.0 - 0.34 * uWet;`;

/** leaves let part of the light through, so their own shadows are softer than those of walls */
const SOFT_SHADOW = THREE.ShaderChunk.lights_fragment_begin.replace(/(getShadow\( directionalShadowMap\[ i \][^;]*\)) : 1\.0;/, 'mix( 0.34 * vLeaf, 1.0, $1 ) : 1.0;');

export function plantMaterial(coverage: boolean): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: coverage });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec3 aUvl;
        attribute vec2 aSway;
        varying vec3 vUvl;
        varying float vLeaf;
        uniform float uTime, uWind;
        uniform vec3 uWindDir;`)
      .replace('#include <color_vertex>', /* glsl */ `
        vColor = vec4(color, 1.0);
        vUvl = aUvl;
        vLeaf = aUvl.z == 6.0 || aUvl.z == 10.0 ? 0.0 : 1.0;
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aSway.y);
        #endif`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
        {
          float ph = instanceMatrix[3].x * 0.071 + instanceMatrix[3].z * 0.093;
          float gust = 0.55 + 0.75 * sin(uTime * 1.05 + ph) + 0.4 * sin(uTime * 2.3 + ph * 2.7);
          vec3 w = (vec4(uWindDir, 0.0) * instanceMatrix).xyz / dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz);
          transformed += w * (gust * aSway.x * uWind);
          float fl = sin(uTime * (5.0 + 3.0 * uWind) + position.x * 3.1 + position.y * 2.3 + position.z * 2.7 + ph);
          transformed += normal * (fl * min(aSway.x, 0.4) * 0.22 * uWind * vLeaf);
        }
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray uLeaf;
        uniform vec3 uFocus;
        uniform float uCut;
        uniform vec3 uUp;
        varying vec3 vUvl;
        varying float vLeaf;
        ${FRAG_PARS}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec4 tx = texture(uLeaf, vec3(vUvl.xy, floor(vUvl.z + 0.5)));
        diffuseColor.rgb *= tx.rgb;
        diffuseColor.a = leafAlpha(tx.a, vUvl.xy * 256.0);
        if (uCut > 0.5) {
          // a cone from the lens to the player, with a dithered rim. Only what stands above the player's
          // shoulders is cut (crowns and branches): hedges, beds and grass stay whole.
          vec3 fp = -vViewPosition;
          float along = clamp(dot(fp, uFocus) / dot(uFocus, uFocus), 0.0, 1.0);
          float off = length(fp - uFocus * along);
          float rim = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (along < 0.94 && dot(fp - uFocus, uUp) > 0.25 && off < mix(2.3, 1.15, along) * (0.72 + 0.28 * rim)) discard;
        }`)
      .replace('#include <color_fragment>', WET)
      .replace('#include <normal_fragment_begin>', NORMAL)
      .replace('#include <lights_fragment_begin>', SOFT_SHADOW)
      .replace('#include <lights_fragment_end>', light('vLeaf'));
  };
  m.customProgramCacheKey = () => 'veg-plant-3';
  return m;
}

/** Shadow pass for leaves: same cut-out, no wind (the difference is not visible). */
export function plantDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLeaf = uniforms.uLeaf;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aUvl;\nvarying vec3 vUvl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUvl = aUvl;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uLeaf;\nvarying vec3 vUvl;')
      .replace('#include <map_fragment>', 'if (texture(uLeaf, vec3(vUvl.xy, floor(vUvl.z + 0.5))).a < 0.4) discard;');
  };
  m.customProgramCacheKey = () => 'veg-depth-1';
  return m;
}

// ---------------------------------------------------------------- impostors

/** Picture sheet: 8 x 4 tiles; species k uses tile 2k (seen from the side) and 2k+1 (seen from above). */
export const SHEET = { cols: 8, rows: 4, px: 256, elevations: [0.14, 0.85] };

export function impostorMaterial(sheet: THREE.Texture, cards: THREE.Vector2[], coverage: boolean): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ alphaTest: 0.4, alphaToCoverage: coverage });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uSheet: { value: sheet }, uCard: { value: cards } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 iPos;  // foot of the tree, scale
        attribute vec4 iTint; // colour, species / 255
        uniform vec2 uCard[16]; // half size of the picture, height of its centre
        uniform float uTime, uWind;
        varying vec2 vTile;
        varying vec3 vTint;
        varying float vBloom;`)
      .replace('#include <begin_vertex>', /* glsl */ `
        int sp = int(iTint.w * 255.0 + 0.5);
        vec2 cd = uCard[sp] * iPos.w;
        vec3 toCam = cameraPosition - (iPos.xyz + vec3(0.0, cd.y, 0.0));
        vec3 dirC = normalize(toCam);
        vec3 rt = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-4, 0.0, 0.0));
        vec3 upv = cross(dirC, rt);
        vec2 q = position.xy; // -1..1
        float top = step(0.5, dirC.y);
        float lean = sin(uTime * 1.1 + iPos.x * 0.07 + iPos.z * 0.09) * uWind * 0.14 * (q.y * 0.5 + 0.5) * (1.0 - top);
        // odd instances are mirrored so neighbours do not look cloned
        float flip = fract(iPos.x * 3.7 + iPos.z * 1.3) < 0.5 ? -1.0 : 1.0;
        vec3 transformed = iPos.xyz + vec3(0.0, cd.y, 0.0) + rt * (q.x * cd.x + lean) + upv * (q.y * cd.x);
        float idx = float(sp) * 2.0 + top;
        vTile = (vec2(mod(idx, 8.0), floor(idx / 8.0)) + vec2(q.x * flip, q.y) * 0.5 + 0.5) / vec2(8.0, 4.0);
        vTint = iTint.rgb * iTint.rgb * 2.0;
        vBloom = sp == 5 || sp == 6 || sp == 12 || sp == 14 ? 1.0 : 0.0; // only the white blossoms take the tint
        vNormal = normalize(normalMatrix * (rt * q.x * 0.85 + upv * (q.y * 0.75 + 0.25) + dirC * 0.55 + vec3(0.0, 0.35, 0.0)));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uSheet;
        varying vec2 vTile;
        varying vec3 vTint;
        varying float vBloom;
        ${FRAG_PARS}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec4 tx = texture2D(uSheet, vTile);
        vec3 alb = tx.rgb * tx.rgb;
        float white = smoothstep(0.74, 0.9, min(alb.r, min(alb.g, alb.b)) / max(0.001, max(alb.r, max(alb.g, alb.b))));
        diffuseColor.rgb *= alb * mix(vec3(1.0), vTint, mix(1.0, white, vBloom));
        diffuseColor.a = leafAlpha(tx.a, vTile * vec2(2048.0, 1024.0));`)
      .replace('#include <color_fragment>', WET)
      .replace('#include <normal_fragment_begin>', NORMAL)
      .replace('#include <lights_fragment_end>', light('0.8'));
  };
  m.customProgramCacheKey = () => 'veg-impostor-1';
  return m;
}

/** Unlit picture-taking material for the sheet. Stores the square root of the colour. */
export function bakeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uLeaf: uniforms.uLeaf },
    vertexShader: /* glsl */ `
      attribute vec3 aUvl; attribute vec3 color; varying vec3 vUvl; varying vec3 vC;
      void main() { vUvl = aUvl; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp sampler2DArray;
      uniform sampler2DArray uLeaf; varying vec3 vUvl; varying vec3 vC;
      void main() {
        vec4 t = texture(uLeaf, vec3(vUvl.xy, floor(vUvl.z + 0.5)));
        if (t.a < 0.35) discard;
        gl_FragColor = vec4(sqrt(t.rgb * vC), 1.0);
      }`,
  });
}
