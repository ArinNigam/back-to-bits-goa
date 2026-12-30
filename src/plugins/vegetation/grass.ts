// Grass around the camera: one instanced mesh whose tufts sit on a wrapping grid. The vertex shader reads
// the ground height and what may grow there from two small textures, so it costs no CPU time at all.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { L } from './textures';
import type { Site } from './site';
import { RAPIER, RAY_WORLD } from '../../physics/physics';
import { uniforms } from './material';

export class Grass {
  readonly mesh: THREE.Mesh;
  private mask: Uint8Array;
  private maskTex: THREE.DataTexture;
  private centre = { value: new THREE.Vector2() };
  private fwd = new THREE.Vector3();
  readonly radius: number;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  /** the terrain's own collider: everything else that lies on the ground counts as built */
  private terrain: RAPIER.Collider | undefined;
  private stale = false;
  /** scratch: world positions of the vertices of the mesh being looked at */
  private world = new Float32Array(3 * 4096);

  constructor(
    private game: Game,
    private site: Site,
  ) {
    const ultra = game.quality.tier === 'ultra';
    const n = ultra ? 190 : 148;
    this.radius = ultra ? 30 : 24;
    const step = (this.radius * 2) / n;
    const g = game.campus.ground;

    // R: kept lawn, G: wild ground. Starts empty and is filled in by paint()
    this.mask = new Uint8Array(site.w * site.h * 2);
    this.maskTex = new THREE.DataTexture(this.mask, site.w, site.h, THREE.RGFormat, THREE.UnsignedByteType);
    this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter;
    this.maskTex.unpackAlignment = 1;
    this.maskTex.needsUpdate = true;
    const height = new THREE.DataTexture(g.h, g.nx, g.nz, THREE.RedFormat, THREE.FloatType);
    height.needsUpdate = true;

    const geo = new THREE.InstancedBufferGeometry();
    const p: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k < 2; k++) {
      const c = Math.cos(k * 1.7);
      const s = Math.sin(k * 1.7);
      p.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(...[0, 1, 2, 0, 2, 3].map((q) => q + k * 4));
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(8).fill([0, 1, 0]).flat(), 3));
    geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const cell = new Float32Array(n * n * 2);
    for (let i = 0; i < n * n; i++) {
      cell[i * 2] = i % n;
      cell[i * 2 + 1] = Math.floor(i / n);
    }
    geo.setAttribute('iCell', new THREE.InstancedBufferAttribute(cell, 2));
    geo.instanceCount = n * n;

    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: game.quality.antialias });
    const own = {
      uMaskV: { value: this.maskTex },
      uHeight: { value: height },
      uGrassTex: game.terrain.uniforms.uGrass,
      uGreen: game.terrain.uniforms.uGreen,
      uCentre: this.centre,
      uGrid: { value: new THREE.Vector4(g.x0, g.z0, g.cell, 0) },
      uDim: { value: new THREE.Vector4(g.nx, g.nz, step, n) },
    };
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms, own);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec2 aUv, iCell;
          uniform sampler2D uMaskV, uHeight, uGrassTex;
          uniform vec2 uCentre;
          uniform vec4 uGrid, uDim;
          uniform float uTime, uWind, uGreen;
          varying vec3 vUvl, vCol, vPetal;
          float hs(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          float H(ivec2 c) { return texelFetch(uHeight, clamp(c, ivec2(0), ivec2(uDim.xy) - 1), 0).r; }
          float groundY(vec2 w) {
            vec2 f = (w - uGrid.xy) / uGrid.z; ivec2 c = ivec2(floor(f)); vec2 a = f - vec2(c);
            float h10 = H(c + ivec2(1, 0)), h01 = H(c + ivec2(0, 1));
            if (a.x + a.y <= 1.0) { float h = H(c); return h + a.x * (h10 - h) + a.y * (h01 - h); }
            float h = H(c + ivec2(1, 1)); return h + (1.0 - a.x) * (h01 - h) + (1.0 - a.y) * (h10 - h);
          }`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec2 base = floor(uCentre / uDim.z) - uDim.w * 0.5;
          vec2 id = base + iCell;
          float h1 = hs(id), h2 = hs(id + 71.3), h3 = hs(id + 17.9);
          vec2 w = (id + vec2(h1, h2)) * uDim.z;
          vec2 k = texture2D(uMaskV, (w - uGrid.xy) / ((uDim.xy - 1.0) * uGrid.z)).rg;
          float edge = smoothstep(0.72, 1.0, k.g);
          float wildP = step(0.02, edge) * step(h3, 0.35 + 0.55 * edge);
          float lawnP = step(0.8, k.r);
          float on = max(wildP * (1.0 - lawnP), lawnP);
          float d = distance(w, uCentre);
          float fade = 1.0 - smoothstep(uDim.z * uDim.w * 0.3, uDim.z * uDim.w * 0.49, d);
          float patchy = 0.55 + 0.9 * hs(floor(w * 0.21));
          float tall = mix((0.2 + 0.3 * h1) * patchy * (0.45 + 0.55 * edge), 0.055 + 0.05 * h1, lawnP) * fade * on;
          float wide = mix(0.24, 0.2, lawnP) * fade * on * (0.8 + 0.5 * h2);
          float bloom = step(0.965, hs(id + 5.5)) * (1.0 - lawnP * 0.6);
          tall *= 1.0 + bloom * 0.25;
          float an = h2 * 6.283, ca = cos(an), sa = sin(an);
          vec3 transformed = vec3(position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca);
          transformed *= vec3(wide, tall, wide);
          float gust = 0.5 + sin(uTime * 1.6 + w.x * 0.25 + w.y * 0.19) * 0.6 + sin(uTime * 4.1 + h1 * 6.0) * 0.25;
          transformed.xz += vec2(0.8, -0.6) * gust * uWind * position.y * tall * 0.75;
          transformed += vec3(w.x, on > 0.0 ? groundY(w) - 0.012 : -500.0, w.y);
          // same colour as the ground below, darker at the root and brighter at the tip
          vec3 gt = textureLod(uGrassTex, w * 0.37, 4.0).rgb;
          vec3 lawnC = gt * vec3(0.86, 1.06, 0.72);
          vec3 wildC = gt * mix(vec3(1.05, 0.98, 0.62), vec3(0.9, 1.05, 0.8), clamp(uGreen * 1.5 + 0.2, 0.0, 1.0));
          vCol = mix(wildC, lawnC, lawnP) * (0.9 + 0.35 * position.y) * (0.85 + 0.35 * h3) * mix(vec3(1.0, 0.86, 0.95), vec3(1.12), lawnP);
          vPetal = h1 < 0.4 ? vec3(0.95, 0.72, 0.08) : h1 < 0.7 ? vec3(0.95) : vec3(0.72, 0.3, 0.72);
          vUvl = vec3(aUv, bloom > 0.5 ? ${L.meadow}.0 : ${L.blades}.0);`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          precision highp sampler2DArray;
          uniform sampler2DArray uLeaf;
          uniform vec3 uAmb;
          uniform float uWet;
          varying vec3 vUvl, vCol, vPetal;`)
        .replace('#include <map_fragment>', /* glsl */ `
          vec4 tx = texture(uLeaf, vec3(vUvl.xy, floor(vUvl.z + 0.5)));
          float petal = smoothstep(0.85, 0.97, min(tx.r, tx.b)) * step(${L.meadow}.0 - 0.5, vUvl.z);
          diffuseColor.rgb = mix(vCol * (0.45 + 0.75 * tx.g), vPetal, petal) * (1.0 - 0.3 * uWet);
          diffuseColor.a = tx.a * 1.35;`)
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += uAmb * diffuseColor.rgb;');
    };
    mat.customProgramCacheKey = () => 'veg-grass-1';
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'veg_grass';
  }

  /** Decide metre by metre what grows where: lawns, wild ground, nothing on hard surfaces. */
  *paint(): Generator<void> {
    const s = this.site;
    const t = this.game.terrain;
    const n = s.w;
    const row = new Uint8Array(n * s.h);
    for (let z = 0; z < s.h; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        if (s.solid[i] > 20) continue;
        const k = t.surfaceAt(s.x0 + x + 0.5, s.z0 + z + 0.5);
        row[i] = k === 'grass' ? 1 : k === 'soil' ? 2 : 0;
      }
      if (z % 40 === 39) yield;
    }
    // keep a metre away from buildings and courts; road edges stay soft because the texture is filtered
    for (let z = 1; z < s.h - 1; z++) {
      for (let x = 1; x < n - 1; x++) {
        const i = z * n + x;
        const v = row[i];
        if (!v || s.solid[i - 1] > 20 || s.solid[i + 1] > 20 || s.solid[i - n] > 20 || s.solid[i + n] > 20) continue;
        if (v === 1) this.mask[i * 2] = 255;
        else this.mask[i * 2 + 1] = 255;
      }
      if (z % 60 === 59) yield;
    }
    this.maskTex.needsUpdate = true;
  }

  /**
   * Something built lies over the ground here: paving, steps, a floor, a plinth, a bench. Only things that never
   * move count (no people, doors or vehicles), from a hand's width under the ground to above head height.
   */
  private builtOver(x: number, z: number): boolean {
    const r = this.ray;
    r.origin.x = x;
    r.origin.y = this.game.campus.heightAt(x, z) + 2.1;
    r.origin.z = z;
    const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.ONLY_FIXED;
    return this.game.physics.world.castRay(r, 2.18, true, flags, RAY_WORLD, this.terrain) !== null;
  }

  /**
   * Take the grass away wherever something built lies over the ground inside a rectangle (world metres). The
   * terrain only knows the mapped roads and paths; forecourts, porch steps, walkway floors and plinths come with
   * the landmark models, and grass used to grow straight through them. Run it again for a model that arrives late.
   */
  *clearBuilt(ax: number, az: number, bx: number, bz: number, upload = true): Generator<void> {
    const s = this.site;
    const n = s.w;
    const i0 = Math.max(1, Math.floor(ax - s.x0));
    const i1 = Math.min(n - 2, Math.ceil(bx - s.x0));
    const k0 = Math.max(1, Math.floor(az - s.z0));
    const k1 = Math.min(s.h - 2, Math.ceil(bz - s.z0));
    if (i1 < i0 || k1 < k0) return;
    if (!this.terrain) {
      this.game.physics.world.forEachCollider((c) => {
        if (!this.terrain && c.shapeType() === RAPIER.ShapeType.HeightField) this.terrain = c;
      });
    }
    const w = i1 - i0 + 1;
    const built = new Uint8Array(w * (k1 - k0 + 1));
    const grows = (i: number, k: number) => this.mask[(k * n + i) * 2] || this.mask[(k * n + i) * 2 + 1];
    // a ray costs about a microsecond: hand the thread back after a millisecond or two of them
    let spent = 0;
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        if (!grows(i, k)) continue;
        if (this.builtOver(s.x0 + i + 0.5, s.z0 + k + 0.5)) built[(k - k0) * w + i - i0] = 1;
        if (++spent % 1200 === 0) yield;
      }
      if (k % 64 === 63) yield;
    }
    // edges: the middle of the square metre is clear, but a slab reaches into it
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        const c = (k - k0) * w + i - i0;
        if (built[c] || !grows(i, k)) continue;
        if (!((i > i0 && built[c - 1]) || (i < i1 && built[c + 1]) || (k > k0 && built[c - w]) || (k < k1 && built[c + w]))) continue;
        const x = s.x0 + i + 0.5;
        const z = s.z0 + k + 0.5;
        if (this.builtOver(x - 0.3, z - 0.3) || this.builtOver(x + 0.3, z - 0.3) || this.builtOver(x - 0.3, z + 0.3) || this.builtOver(x + 0.3, z + 0.3)) built[c] = 2;
        if (++spent % 300 === 0) yield;
      }
      if (k % 64 === 63) yield;
    }
    let changed = false;
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        if (!built[(k - k0) * w + i - i0]) continue;
        const m = (k * n + i) * 2;
        this.mask[m] = this.mask[m + 1] = 0;
        changed = true;
      }
      if (k % 128 === 127) yield;
    }
    if (changed && upload) this.maskTex.needsUpdate = true;
    else if (changed) this.stale = true;
  }

  /**
   * Take the grass away under what a landmark model lays flat on the ground WITHOUT a solid slab: a painted path,
   * an apron, a kerb. Every triangle that lies flat (up to about 35 degrees) within a step of the terrain counts.
   * `matrix` puts the geometry into the world. Nothing is uploaded: call flush() afterwards.
   */
  *clearUnderMesh(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): Generator<void> {
    const pos = geometry.getAttribute('position');
    if (!pos) return;
    const s = this.site;
    const n = s.w;
    const mask = this.mask;
    const campus = this.game.campus;
    const nv = pos.count;
    if (this.world.length < nv * 3) this.world = new Float32Array(Math.ceil(nv * 1.25) * 3);
    const w = this.world;
    const e = matrix.elements;
    let work = 0;
    for (let i = 0; i < nv; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      w[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      w[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      w[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (++work > 5000) {
        work = 0;
        yield;
      }
    }
    const index = geometry.getIndex();
    const nt = (index ? index.count : nv) / 3;
    const ia = index ? (index.array as ArrayLike<number>) : null;
    let changed = false;
    for (let t = 0; t < nt; t++) {
      // hand the thread back after about a millisecond: a triangle counts 2, a square metre 1, a height look-up 12
      if ((work += 2) > 5000) {
        work = 0;
        yield;
      }
      const a = (ia ? ia[t * 3] : t * 3) * 3;
      const b = (ia ? ia[t * 3 + 1] : t * 3 + 1) * 3;
      const c = (ia ? ia[t * 3 + 2] : t * 3 + 2) * 3;
      const ax = w[a], ay = w[a + 1], az = w[a + 2];
      const ux = w[b] - ax, uy = w[b + 1] - ay, uz = w[b + 2] - az;
      const vx = w[c] - ax, vy = w[c + 1] - ay, vz = w[c + 2] - az;
      // which square metres can it touch, and does anything grow there at all? (most of a building: no)
      const i0 = Math.max(1, Math.floor(ax + Math.min(0, ux, vx) - s.x0));
      const i1 = Math.min(n - 2, Math.floor(ax + Math.max(0, ux, vx) - s.x0));
      const k0 = Math.max(1, Math.floor(az + Math.min(0, uz, vz) - s.z0));
      const k1 = Math.min(s.h - 2, Math.floor(az + Math.max(0, uz, vz) - s.z0));
      if (i1 < i0 || k1 < k0) continue;
      work += (i1 - i0 + 1) * (k1 - k0 + 1);
      let any = false;
      for (let k = k0; k <= k1 && !any; k++) for (let i = i0; i <= i1; i++) if (mask[(k * n + i) * 2] || mask[(k * n + i) * 2 + 1]) { any = true; break; }
      if (!any) continue;
      // lying flat?
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      if (ny * ny < 0.67 * (nx * nx + ny * ny + nz * nz) || ny * ny < 1e-12) continue;
      for (let k = k0; k <= k1; k++) {
        for (let i = i0; i <= i1; i++) {
          const m = (k * n + i) * 2;
          if (!mask[m] && !mask[m + 1]) continue;
          // the middle of the square and four points round it: is one of them on the triangle, near the ground?
          for (let q = 0; q < 5; q++) {
            const px = s.x0 + i + 0.5 + (q === 0 ? 0 : q & 1 ? 0.3 : -0.3) - ax;
            const pz = s.z0 + k + 0.5 + (q === 0 ? 0 : q < 3 ? 0.3 : -0.3) - az;
            // barycentric coordinates in the ground plane (ny is twice the triangle's area there, signed)
            const bu = (pz * vx - px * vz) / ny;
            const bv = (px * uz - pz * ux) / ny;
            if (bu < 0 || bv < 0 || bu + bv > 1) continue;
            const d = ay + bu * uy + bv * vy - campus.heightAt(px + ax, pz + az);
            if ((work += 12) > 5000) {
              work = 0;
              yield;
            }
            if (d > -0.3 && d < 0.6) {
              mask[m] = mask[m + 1] = 0;
              changed = true;
              break;
            }
          }
        }
      }
    }
    if (changed) this.stale = true;
  }

  /** send the mask to the graphics card after one or more clearBuilt(..., false) */
  flush(): void {
    if (this.stale) this.maskTex.needsUpdate = true;
    this.stale = false;
  }

  /** 0 = no grass on this square metre, 1 = lawn, 2 = wild grass */
  at(x: number, z: number): number {
    const s = this.site;
    const i = Math.floor(x - s.x0);
    const k = Math.floor(z - s.z0);
    if (i < 0 || k < 0 || i >= s.w || k >= s.h) return 0;
    const m = (k * s.w + i) * 2;
    return this.mask[m] ? 1 : this.mask[m + 1] ? 2 : 0;
  }

  update(): void {
    const cam = this.game.camera;
    cam.getWorldDirection(this.fwd);
    const l = Math.hypot(this.fwd.x, this.fwd.z) || 1;
    const k = this.radius * 0.62;
    this.centre.value.set(cam.position.x + (this.fwd.x / l) * k, cam.position.z + (this.fwd.z / l) * k);
    // never tied to env.indoor: grass must show through doors and windows, and that value only fades towards 0
    this.mesh.visible = cam.position.y - this.game.campus.heightAt(cam.position.x, cam.position.z) < 22;
  }
}
