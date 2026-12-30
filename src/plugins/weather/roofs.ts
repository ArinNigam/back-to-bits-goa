// Where the rain lands. A small grid around the camera stores, for every square metre, the ground height,
// the height of whatever stands above it (roof, walkway, balcony) and how much the surface splashes.
// Cells are found with single rays, a few per frame and only when the camera reaches new ground; the
// shaders read the grid from a texture, so rain stops at real roofs while it still falls beside them.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { RAPIER } from '../../physics/physics';
import type { Surface } from '../../world/terrain';

export const ROOF_N = 56;
const SPLASH: Record<Surface, number> = { asphalt: 1, paver: 0.95, court: 1, floor: 0.9, dirt: 0.5, soil: 0.35, grass: 0.22 };

export class RoofMap {
  readonly texture: THREE.DataTexture;
  readonly uniforms = { uRoof: { value: null as THREE.Texture | null }, uUnder: { value: 0 } };
  /** true when a roof is over the camera */
  covered = false;
  /** true when a roof is over the player's head */
  playerCovered = false;
  private data = new Float32Array(ROOF_N * ROOF_N * 4).fill(-1);
  private order: Int16Array;
  private cursor = 0;
  private cx = 1e9;
  private cz = 1e9;
  private wait = 0;
  private recheck = 0;

  constructor(private game: Game) {
    this.texture = new THREE.DataTexture(this.data, ROOF_N, ROOF_N, THREE.RGBAFormat, THREE.FloatType);
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
    this.uniforms.uRoof.value = this.texture;
    // offsets from the camera cell, nearest first
    const h = ROOF_N / 2;
    const o: [number, number][] = [];
    for (let i = -h; i < h; i++) for (let k = -h; k < h; k++) o.push([i, k]);
    o.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]);
    this.order = new Int16Array(o.flat());
  }

  /** Up-rays for the camera and the player, five times a second. */
  look(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.2;
    const g = this.game;
    const c = g.camera.position;
    const p = g.player.renderPos;
    this.covered = g.physics.raycast(c.x, c.y, c.z, 0, 1, 0, 40) !== null;
    this.playerCovered = g.physics.raycast(p.x, p.y + 1.6, p.z, 0, 1, 0, 40) !== null;
    this.uniforms.uUnder.value = this.covered ? 1 : 0;
  }

  /** Fill at most `rays` missing cells. */
  fill(rays: number): void {
    const cam = this.game.camera.position;
    const cx = Math.floor(cam.x);
    const cz = Math.floor(cam.z);
    if (cx !== this.cx || cz !== this.cz) {
      this.cx = cx;
      this.cz = cz;
      this.cursor = 0;
    }
    const n = this.order.length / 2;
    const d = this.data;
    let changed = false;
    for (let checks = 0; this.cursor < n && rays > 0 && checks < 900; checks++, this.cursor++) {
      const x = cx + this.order[this.cursor * 2];
      const z = cz + this.order[this.cursor * 2 + 1];
      const i = (mod(z) * ROOF_N + mod(x)) * 4;
      if (d[i + 3] === key(x, z)) continue;
      this.probe(x, z, i);
      rays--;
      changed = true;
    }
    if (this.cursor >= n && --this.recheck <= 0) {
      // models and doors arrive late: go over the finished grid again, very slowly
      this.recheck = 6;
      const k = Math.floor(Math.random() * Math.min(n, 900));
      const x = cx + this.order[k * 2];
      const z = cz + this.order[k * 2 + 1];
      const i = (mod(z) * ROOF_N + mod(x)) * 4;
      const before = d[i + 1];
      this.probe(x, z, i);
      changed = Math.abs(before - d[i + 1]) > 0.05;
    }
    if (changed) this.texture.needsUpdate = true;
  }

  private probe(x: number, z: number, i: number): void {
    const g = this.game;
    const px = x + 0.5;
    const pz = z + 0.5;
    const ground = g.campus.heightAt(px, pz);
    const d = this.data;
    let top = ground;
    let splash = SPLASH[g.terrain.surfaceAt(px, pz)] ?? 0.5;
    const hit = g.physics.raycast(px, ground + 45, pz, 0, -1, 0, 44.8);
    // round things are trunks and pillars: too thin to keep anyone dry
    if (hit && hit.collider.shapeType() !== RAPIER.ShapeType.Cylinder) {
      top = Math.max(ground, ground + 45 - hit.toi);
      if (top > ground + 0.12) splash = 0.9;
    }
    d[i] = ground;
    d[i + 1] = top;
    d[i + 2] = splash;
    d[i + 3] = key(x, z);
  }
}

function mod(v: number): number {
  return ((v % ROOF_N) + ROOF_N) % ROOF_N;
}
function key(x: number, z: number): number {
  return (x + 1024) * 2048 + z + 1024;
}

export const GLSL_ROOF = /* glsl */ `
uniform highp sampler2D uRoof;
uniform float uUnder;
vec4 roofCell(vec2 c) {
  vec4 t = texelFetch(uRoof, ivec2(mod(c, ${ROOF_N}.0)), 0);
  // a cell that has not been looked at yet: assume the same sky as over the camera
  if (abs(t.w - ((c.x + 1024.0) * 2048.0 + c.y + 1024.0)) > 0.5) return vec4(-1.0, uUnder > 0.5 ? 1e4 : -1.0, 0.0, 0.0);
  return vec4(t.xyz, 1.0);
}
// share of the surrounding square metre that has something above height y
float roofOver(vec3 p, out float top) {
  vec2 q = p.xz - 0.5;
  vec2 c = floor(q);
  vec2 f = q - c;
  vec4 r = vec4(roofCell(c).y, roofCell(c + vec2(1.0, 0.0)).y, roofCell(c + vec2(0.0, 1.0)).y, roofCell(c + vec2(1.0)).y);
  vec4 o = step(vec4(p.y), r);
  top = max(max(r.x, r.y), max(r.z, r.w));
  return mix(mix(o.x, o.y, f.x), mix(o.z, o.w, f.x), f.y);
}
`;
