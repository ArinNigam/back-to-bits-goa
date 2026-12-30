// Ground: chunked height-grid mesh with a material that blends soil, grass, asphalt, pavers and dirt
// using masks rasterised from the map data. Also the far backdrop terrain and the water plane.
import * as THREE from 'three';
import type { Game, System } from '../core/game';
import type { Campus, HeightGrid, Road, XZ } from './campus';
import { makeGroundTextures } from './textures';

export type Surface = 'asphalt' | 'paver' | 'grass' | 'soil' | 'dirt' | 'floor' | 'court';

const VEHICLE = new Set(['trunk', 'trunk_link', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);
const PAVED_FOOT = new Set(['footway', 'pedestrian', 'steps', 'cycleway']);
const DIRT = new Set(['track', 'path']);
const LAWN_SPORTS = new Set(['cricket', 'soccer', 'football', 'multi', 'athletics', 'hockey']);

export class Terrain implements System {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  readonly uniforms = {
    uMask: { value: null as THREE.Texture | null },
    uBiome: { value: null as THREE.Texture | null },
    uSoil: { value: null as THREE.Texture | null },
    uGrass: { value: null as THREE.Texture | null },
    uAsphalt: { value: null as THREE.Texture | null },
    uPaver: { value: null as THREE.Texture | null },
    uNoise: { value: null as THREE.Texture | null },
    uOrigin: { value: new THREE.Vector2() },
    uSize: { value: new THREE.Vector2(1, 1) },
    uWet: { value: 0 },
    uGreen: { value: 0.4 },
    uPuddle: { value: 0 },
  };
  water!: THREE.Mesh;
  farMesh!: THREE.Object3D;
  private chunks: { geo: THREE.BufferGeometry; x: number; z: number; reach: number; ranges: [number, number][]; level: number }[] = [];
  /** distance from the camera to a chunk's edge beyond which it is drawn at half, then quarter, resolution */
  private lodAt: [number, number] = [170, 480];
  private lodTimer = 0;
  /** CPU copy of the mask at 1 texel per metre: r asphalt, g paver, b lawn, a dirt */
  private maskCpu!: Uint8Array;
  private maskW = 0;
  private maskH = 0;
  private green = 0.4;

  constructor(
    private game: Game,
    private campus: Campus,
  ) {
    const q = game.quality;
    const tex = makeGroundTextures(q.anisotropy);
    this.uniforms.uSoil.value = tex.soil;
    this.uniforms.uGrass.value = tex.grass;
    this.uniforms.uAsphalt.value = tex.asphalt;
    this.uniforms.uPaver.value = tex.paver;
    this.uniforms.uNoise.value = tex.noise;

    const g = campus.ground;
    this.uniforms.uOrigin.value.set(g.x0, g.z0);
    this.uniforms.uSize.value.set(g.width, g.depth);
    this.uniforms.uMask.value = this.buildMask(q.maskScale);
    this.uniforms.uBiome.value = this.buildBiome();

    this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec3 vGroundPos;
          uniform sampler2D uMask, uBiome, uSoil, uGrass, uAsphalt, uPaver, uNoise;
          uniform vec2 uOrigin, uSize;
          uniform float uWet, uGreen, uPuddle;
          float gRough;
          float edgeMask(float v) {
            float w = clamp(fwidth(v) * 0.75, 0.015, 0.3);
            return smoothstep(0.5 - w, 0.5 + w, v);
          }`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          vec2 gp = vGroundPos.xz;
          vec2 uvM = (gp - uOrigin) / uSize;
          vec4 m = texture2D(uMask, uvM);
          vec4 bio4 = texture2D(uBiome, uvM);
          vec3 bio = bio4.rgb;
          float tended = bio4.a;
          // ground worn bare beside roads and paths (a blurred read of the mask)
          vec4 mWide = texture2D(uMask, uvM, 3.5);
          float worn = clamp(max(mWide.r, mWide.g) * 1.6 + mWide.a, 0.0, 1.0);
          vec3 nz = texture2D(uNoise, gp * 0.0041).rgb;
          vec3 nz2 = texture2D(uNoise, gp * 0.037).rgb;
          float camD = length(cameraPosition - vGroundPos);
          float nearK = 1.0 - smoothstep(60.0, 220.0, camD);

          vec3 soilNear = texture2D(uSoil, gp * 0.31).rgb;
          vec3 soilFar = texture2D(uSoil, gp * 0.043).rgb;
          vec3 soil = mix(soilFar, soilNear, 0.35 + 0.65 * nearK) * (0.86 + 0.3 * nz.r);
          vec3 grassNear = texture2D(uGrass, gp * 0.37).rgb;
          vec3 grassFar = texture2D(uGrass, gp * 0.051).rgb;
          vec3 grassTex = mix(grassFar, grassNear, 0.3 + 0.7 * nearK);

          // wild ground: soil with patchy grass, greener in the monsoon
          float wild = clamp(bio.g * 1.15 + tended * 0.42 + (nz.g - 0.52) * 1.5 + (nz2.r - 0.5) * 0.6 + uGreen - worn * 0.55, 0.0, 1.0);
          wild = smoothstep(0.25, 0.75, wild);
          // rough grass: straw-coloured when dry, deep green after rain; patchier than the kept lawns
          vec3 wildGrass = grassTex * mix(vec3(1.22, 1.0, 0.62), vec3(0.92, 1.0, 0.78), clamp(uGreen * 1.6 + 0.1 + nz.b * 0.25, 0.0, 1.0)) * (0.82 + 0.3 * nz.r);
          vec3 col = mix(soil, wildGrass, wild * 0.94);
          // built-up ground is paler and dustier
          col = mix(col, soil * vec3(1.08, 1.04, 0.98) + 0.03, bio.b * 0.55 * (1.0 - wild));
          // forest floor: darker, leaf litter
          col = mix(col, mix(soil * vec3(0.52, 0.5, 0.4), grassTex * vec3(0.55, 0.7, 0.5), 0.45 + 0.3 * nz2.g), bio.r * 0.85);
          gRough = 0.96;

          float lawn = edgeMask(m.b);
          // kept lawns: brighter, even, with faint mowing stripes
          float stripe = 0.965 + 0.07 * smoothstep(0.42, 0.58, abs(fract((gp.x * 0.7071 + gp.y * 0.7071) / 7.0) - 0.5) * 2.0);
          vec3 lawnCol = grassTex * vec3(1.04, 1.13, 0.8) * (0.93 + 0.14 * nz2.g) * stripe;
          col = mix(col, lawnCol, lawn);

          float dirt = edgeMask(m.a);
          col = mix(col, soil * vec3(1.12, 1.06, 1.0) + 0.02, dirt * 0.9);

          float pav = edgeMask(m.g);
          vec3 pavCol = texture2D(uPaver, gp * 0.42).rgb * (0.9 + 0.2 * nz.b);
          col = mix(col, pavCol, pav);
          gRough = mix(gRough, 0.82, pav);

          float asp = edgeMask(m.r);
          vec3 aspCol = texture2D(uAsphalt, gp * 0.27).rgb * (0.88 + 0.24 * nz.g);
          // laterite dust drifts onto the tarmac at its edges
          float dust = (1.0 - smoothstep(0.5, 0.92, m.r)) * 0.55 + nz2.b * 0.08;
          aspCol = mix(aspCol, soil * 0.9, clamp(dust, 0.0, 0.6));
          col = mix(col, aspCol, asp);
          gRough = mix(gRough, 0.86, asp);

          // rain: everything darkens, hard surfaces go glossy, puddles collect in the low noise
          float hard = max(asp, pav);
          float wetK = uWet * (0.55 + 0.45 * hard);
          col *= 1.0 - 0.42 * wetK;
          float pud = smoothstep(0.62, 0.72, nz2.g + nz.r * 0.25) * uPuddle * max(hard, dirt * 0.8);
          col = mix(col, col * 0.55, pud);
          gRough = mix(gRough, 0.32, wetK * hard);
          gRough = mix(gRough, 0.04, pud);
          diffuseColor.rgb = col;
          `,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;');
    };
    this.material.customProgramCacheKey = () => 'ground-v3';

    this.buildChunks(g, q.terrainStride);
    this.buildSkirt(g);
    this.buildFar();
    this.buildWater();
    game.scene.add(this.group);
  }

  update(dt: number): void {
    this.lodTimer -= dt;
    if (this.lodTimer <= 0) {
      this.lodTimer = 0.25;
      this.levels();
    }
    const env = this.game.env;
    if (!env) return;
    this.uniforms.uWet.value = env.wetness;
    this.uniforms.uPuddle.value = Math.max(0, env.wetness - 0.25) / 0.75;
    // the campus greens up in the rain and holds it for a while
    this.green += ((env.wetness > 0.3 ? 0.62 : 0.4) - this.green) * 0.0015;
    this.uniforms.uGreen.value = this.green;
    // sink the far terrain a little when the camera is high so its coarse grid never shows through
    this.water.position.x = this.game.camera.position.x;
    this.water.position.z = this.game.camera.position.z;
  }

  // ------------------------------------------------------------ masks

  private drawRoads(ctx: CanvasRenderingContext2D, scale: number, pick: (r: Road) => boolean, widen = 0): void {
    const g = this.campus.ground;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#fff';
    for (const r of this.campus.json.roads) {
      if (!pick(r)) continue;
      ctx.lineWidth = (r.width + widen) * scale;
      ctx.beginPath();
      for (let i = 0; i < r.pts.length; i++) {
        const x = (r.pts[i][0] - g.x0) * scale;
        const y = (r.pts[i][1] - g.z0) * scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  private fillPolys(ctx: CanvasRenderingContext2D, scale: number, polys: { outer: XZ[]; holes: XZ[][] }[]): void {
    const g = this.campus.ground;
    ctx.fillStyle = '#fff';
    for (const p of polys) {
      ctx.beginPath();
      for (const ring of [p.outer, ...p.holes]) {
        for (let i = 0; i < ring.length; i++) {
          const x = (ring[i][0] - g.x0) * scale;
          const y = (ring[i][1] - g.z0) * scale;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }
  }

  private buildMask(scale: number): THREE.DataTexture {
    const g = this.campus.ground;
    const w = Math.round(g.width * scale);
    const h = Math.round(g.depth * scale);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const packed = new Uint8Array(w * h * 4);
    const areas = this.campus.json.areas;
    const layers: ((ctx: CanvasRenderingContext2D) => void)[] = [
      // R: asphalt
      (cx) => {
        this.drawRoads(cx, scale, (r) => VEHICLE.has(r.kind) && !r.covered);
        this.fillPolys(cx, scale, areas.filter((a) => a.kind === 'parking'));
      },
      // G: paved footpaths and plazas
      (cx) => {
        this.drawRoads(cx, scale, (r) => PAVED_FOOT.has(r.kind) && !r.covered);
        this.fillPolys(cx, scale, areas.filter((a) => a.kind === 'plaza'));
      },
      // B: kept lawns and grass sports fields
      (cx) => {
        this.fillPolys(
          cx,
          scale,
          areas.filter((a) => a.kind === 'garden' || a.kind === 'grass' || (a.kind === 'pitch' && LAWN_SPORTS.has(a.sport ?? ''))),
        );
      },
      // A: dirt tracks and worn ground
      (cx) => {
        this.drawRoads(cx, scale, (r) => DIRT.has(r.kind) && !r.covered);
        this.fillPolys(cx, scale, areas.filter((a) => a.kind === 'dirt'));
      },
    ];
    for (let ch = 0; ch < 4; ch++) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      layers[ch](ctx);
      const d = ctx.getImageData(0, 0, w, h).data;
      for (let i = 0, n = w * h; i < n; i++) packed[i * 4 + ch] = d[i * 4];
    }
    // CPU copy at 1 texel / m for footstep surface lookups
    const cw = Math.round(g.width);
    const chh = Math.round(g.depth);
    this.maskW = cw;
    this.maskH = chh;
    if (scale === 1) this.maskCpu = packed;
    else {
      this.maskCpu = new Uint8Array(cw * chh * 4);
      for (let y = 0; y < chh; y++) {
        for (let x = 0; x < cw; x++) {
          const si = (Math.min(h - 1, Math.round(y * scale)) * w + Math.min(w - 1, Math.round(x * scale))) * 4;
          const di = (y * cw + x) * 4;
          this.maskCpu[di] = packed[si];
          this.maskCpu[di + 1] = packed[si + 1];
          this.maskCpu[di + 2] = packed[si + 2];
          this.maskCpu[di + 3] = packed[si + 3];
        }
      }
    }
    const tex = new THREE.DataTexture(packed, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = Math.min(8, this.game.quality.anisotropy);
    tex.needsUpdate = true;
    return tex;
  }

  private buildBiome(): THREE.Texture {
    const g = this.campus.ground;
    const scale = 0.25;
    const w = Math.round(g.width * scale);
    const h = Math.round(g.depth * scale);
    const packed = new Uint8Array(w * h * 4);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const areas = this.campus.json.areas;
    const sets: string[][] = [
      ['wood'],
      ['grassland', 'scrub', 'heath', 'farmland', 'meadow', 'wetland'],
      ['residential', 'industrial', 'commercial', 'retail', 'construction', 'religious', 'quarry'],
    ];
    for (let ch = 0; ch < 3; ch++) {
      ctx.filter = 'none';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.filter = 'blur(2.5px)';
      this.fillPolys(ctx, scale, areas.filter((a) => sets[ch].includes(a.kind)));
      const d = ctx.getImageData(0, 0, w, h).data;
      for (let i = 0, n = w * h; i < n; i++) packed[i * 4 + ch] = d[i * 4];
    }
    // alpha: inside the campus wall, where the ground is tended (greener, mown verges)
    ctx.filter = 'none';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.filter = 'blur(1.5px)';
    this.fillPolys(ctx, scale, [{ outer: this.campus.json.campus, holes: [] }]);
    const dA = ctx.getImageData(0, 0, w, h).data;
    for (let i = 0, n = w * h; i < n; i++) packed[i * 4 + 3] = dA[i * 4];
    ctx.filter = 'none';
    const tex = new THREE.DataTexture(packed, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.NoColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  /** What the ground is made of at (x, z); used for footsteps and cycle grip. */
  surfaceAt(x: number, z: number): Surface {
    const g = this.campus.ground;
    const px = Math.floor(x - g.x0);
    const pz = Math.floor(z - g.z0);
    if (px < 0 || pz < 0 || px >= this.maskW || pz >= this.maskH) return 'soil';
    const i = (pz * this.maskW + px) * 4;
    const m = this.maskCpu;
    if (m[i] > 127) return 'asphalt';
    if (m[i + 1] > 127) return 'paver';
    if (m[i + 2] > 127) return 'grass';
    if (m[i + 3] > 127) return 'dirt';
    return 'soil';
  }

  // ------------------------------------------------------------ meshes

  /**
   * The ground as square chunks. Every chunk carries three index lists over the same vertices (every cell,
   * every second, every fourth) and update() draws the coarser ones for chunks far from the camera. A short
   * skirt hangs down from each chunk's edge so that neighbours at different levels never show a crack.
   */
  private buildChunks(g: HeightGrid, stride: number): void {
    // cells per chunk side (in strided cells): chunks stay about 190 m wide whatever the stride, so the
    // levels of detail change at the same distances on every quality tier
    const CH = Math.max(16, Math.round(64 / stride));
    const SKIRT = 2.5; // metres the skirt hangs down
    const cellsX = Math.floor((g.nx - 1) / stride);
    const cellsZ = Math.floor((g.nz - 1) / stride);
    const n = new THREE.Vector3();
    /** sample positions 0..len in steps of `step`, always ending exactly at len */
    const steps = (len: number, step: number): number[] => {
      const out: number[] = [];
      for (let i = 0; i < len; i += step) out.push(i);
      out.push(len);
      return out;
    };
    for (let cz = 0; cz < cellsZ; cz += CH) {
      for (let cx = 0; cx < cellsX; cx += CH) {
        const w = Math.min(CH, cellsX - cx);
        const d = Math.min(CH, cellsZ - cz);
        const row = w + 1;
        const grid = row * (d + 1);
        // border ring (clockwise from the corner at i = 0, j = 0), duplicated lower for the skirt
        const ring: number[] = [];
        for (let i = 0; i < w; i++) ring.push(i);
        for (let j = 0; j < d; j++) ring.push(j * row + w);
        for (let i = w; i > 0; i--) ring.push(d * row + i);
        for (let j = d; j > 0; j--) ring.push(j * row);
        const ringAt = new Map<number, number>();
        ring.forEach((v, k) => ringAt.set(v, k));
        const pos = new Float32Array((grid + ring.length) * 3);
        const nor = new Float32Array((grid + ring.length) * 3);
        let p = 0;
        let yMin = Infinity;
        let yMax = -Infinity;
        for (let j = 0; j <= d; j++) {
          for (let i = 0; i <= w; i++) {
            const ix = (cx + i) * stride;
            const iz = (cz + j) * stride;
            const x = g.x0 + ix * g.cell;
            const z = g.z0 + iz * g.cell;
            const y = g.at(ix, iz);
            pos[p] = x;
            pos[p + 1] = y;
            pos[p + 2] = z;
            if (y < yMin) yMin = y;
            if (y > yMax) yMax = y;
            g.normalAt(x, z, n);
            nor[p] = n.x;
            nor[p + 1] = n.y;
            nor[p + 2] = n.z;
            p += 3;
          }
        }
        for (const v of ring) {
          pos[p] = pos[v * 3];
          pos[p + 1] = pos[v * 3 + 1] - SKIRT;
          pos[p + 2] = pos[v * 3 + 2];
          nor[p] = nor[v * 3];
          nor[p + 1] = nor[v * 3 + 1];
          nor[p + 2] = nor[v * 3 + 2];
          p += 3;
        }
        const idx: number[] = [];
        const ranges: [number, number][] = [];
        for (const step of [1, 2, 4]) {
          const from = idx.length;
          const xs = steps(w, step);
          const zs = steps(d, step);
          for (let j = 0; j < zs.length - 1; j++) {
            for (let i = 0; i < xs.length - 1; i++) {
              const a = zs[j] * row + xs[i]; // (x, z)
              const b = zs[j] * row + xs[i + 1]; // (x+1, z)
              const c = zs[j + 1] * row + xs[i]; // (x, z+1)
              const e = zs[j + 1] * row + xs[i + 1]; // (x+1, z+1)
              idx.push(a, c, b, c, e, b);
            }
          }
          // skirt along the border at this level's spacing
          const edge: number[] = [];
          for (const i of xs.slice(0, -1)) edge.push(i);
          for (const j of zs.slice(0, -1)) edge.push(j * row + w);
          for (const i of xs.slice(1).reverse()) edge.push(d * row + i);
          for (const j of zs.slice(1).reverse()) edge.push(j * row);
          for (let k = 0; k < edge.length; k++) {
            const a = edge[k];
            const b = edge[(k + 1) % edge.length];
            const a2 = grid + ringAt.get(a)!;
            const b2 = grid + ringAt.get(b)!;
            idx.push(a, b, a2, b, b2, a2);
          }
          ranges.push([from, idx.length - from]);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setIndex(new THREE.BufferAttribute(pos.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), 1));
        const x0 = g.x0 + cx * stride * g.cell;
        const z0 = g.z0 + cz * stride * g.cell;
        const sx = w * stride * g.cell;
        const sz = d * stride * g.cell;
        geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, yMin - SKIRT, z0), new THREE.Vector3(x0 + sx, yMax, z0 + sz));
        geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
        geo.setDrawRange(ranges[0][0], ranges[0][1]);
        const mesh = new THREE.Mesh(geo, this.material);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.name = `ground_${cx}_${cz}`;
        this.group.add(mesh);
        this.chunks.push({ geo, x: x0 + sx / 2, z: z0 + sz / 2, reach: Math.hypot(sx, sz) / 2, ranges, level: 0 });
      }
    }
  }

  /** Coarser ground for chunks that are far from the camera (a few times a second). */
  private levels(): void {
    const cam = this.game.camera.position;
    const [near, far] = this.lodAt;
    for (const c of this.chunks) {
      const dist = Math.hypot(cam.x - c.x, cam.z - c.z) - c.reach;
      // a little slack before going back to a finer level, so a chunk on the threshold does not flicker
      const slack = 1.08;
      let level = c.level;
      if (level === 0) level = dist > far ? 2 : dist > near ? 1 : 0;
      else if (level === 1) level = dist > far ? 2 : dist < near / slack ? 0 : 1;
      else level = dist < near / slack ? 0 : dist < far / slack ? 1 : 2;
      if (level === c.level) continue;
      c.level = level;
      c.geo.setDrawRange(c.ranges[level][0], c.ranges[level][1]);
    }
  }

  /** Vertical curtain around the near terrain so there is never a gap to the far terrain. */
  private buildSkirt(g: HeightGrid): void {
    const pos: number[] = [];
    const idx: number[] = [];
    const drop = 60;
    const edge = (pts: [number, number][]) => {
      const base = pos.length / 3;
      for (const [x, z] of pts) {
        const y = g.heightAt(x, z);
        pos.push(x, y, z, x, y - drop, z);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    };
    const step = g.cell * 4;
    const n: [number, number][] = [];
    const s: [number, number][] = [];
    for (let x = g.x0; x <= g.x1 + 0.01; x += step) {
      n.push([Math.min(x, g.x1), g.z0]);
      s.push([Math.min(x, g.x1), g.z1]);
    }
    const w: [number, number][] = [];
    const e: [number, number][] = [];
    for (let z = g.z0; z <= g.z1 + 0.01; z += step) {
      w.push([g.x0, Math.min(z, g.z1)]);
      e.push([g.x1, Math.min(z, g.z1)]);
    }
    edge(n);
    edge(s);
    edge(w);
    edge(e);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ color: 0x6f5a3c, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
  }

  private buildFar(): void {
    const f = this.campus.far;
    const g = this.campus.ground;
    const nx = f.nx;
    const nz = f.nz;
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const inset = f.cell * 1.2;
    const c = new THREE.Color();
    const low = new THREE.Color('#5d7a45');
    const high = new THREE.Color('#7a8f52');
    const dry = new THREE.Color('#9a7a52');
    const shore = new THREE.Color('#a89a78');
    let p = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = f.x0 + i * f.cell;
        const z = f.z0 + j * f.cell;
        let y = f.at(i, j);
        // sink the part that lies under the detailed terrain so it never pokes through
        const inside = x > g.x0 + inset && x < g.x1 - inset && z > g.z0 + inset && z < g.z1 - inset;
        if (inside) y -= 45;
        else if (x > g.x0 - f.cell && x < g.x1 + f.cell && z > g.z0 - f.cell && z < g.z1 + f.cell) y = Math.min(y, g.heightAt(x, z) - 1.5);
        pos[p] = x;
        pos[p + 1] = y;
        pos[p + 2] = z;
        const h = f.at(i, j);
        const v = (Math.sin(x * 0.0031) * Math.cos(z * 0.0027) + 1) * 0.5;
        c.copy(low).lerp(high, Math.min(1, h / 120));
        c.lerp(dry, v * 0.35);
        if (h < 2.5) c.lerp(shore, 1 - Math.max(0, h) / 2.5);
        col[p] = c.r;
        col[p + 1] = c.g;
        col[p + 2] = c.b;
        p += 3;
      }
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let k = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        const b = a + 1;
        const cc = a + nx;
        const e = cc + 1;
        idx[k++] = a;
        idx[k++] = cc;
        idx[k++] = b;
        idx[k++] = cc;
        idx[k++] = e;
        idx[k++] = b;
      }
    }
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    whole.setAttribute('color', new THREE.BufferAttribute(col, 3));
    whole.setIndex(new THREE.BufferAttribute(idx, 1));
    whole.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // Drawn as tiles that share the one vertex buffer, so the part behind the camera is culled and tiles
    // that lie wholly under the sea are never drawn at all (it used to be 320k triangles in every frame).
    const far = new THREE.Group();
    far.name = 'far_terrain';
    const T = 66; // cells per tile side (a multiple of every step below, so neighbouring tiles share their edge samples)
    // The hills are kilometres away: lighter tiers draw every second or third sample of them.
    const tier = this.game.quality.tier;
    const step = tier === 'low' ? 3 : tier === 'medium' ? 2 : 1;
    /** sample offsets 0..len in steps of `step`, always ending exactly at len */
    const samples = (len: number): number[] => {
      const out: number[] = [];
      for (let i = 0; i < len; i += step) out.push(i);
      out.push(len);
      return out;
    };
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let tz = 0; tz < nz - 1; tz += T) {
      for (let tx = 0; tx < nx - 1; tx += T) {
        const w = Math.min(T, nx - 1 - tx);
        const d = Math.min(T, nz - 1 - tz);
        box.makeEmpty();
        for (let j = tz; j <= tz + d; j++) for (let i = tx; i <= tx + w; i++) box.expandByPoint(v.fromArray(pos, (j * nx + i) * 3));
        if (box.max.y < 0.2) continue; // sea: the water plane covers it
        const xs = samples(w);
        const zs = samples(d);
        const part = new Uint32Array((xs.length - 1) * (zs.length - 1) * 6);
        let q = 0;
        for (let j = 0; j < zs.length - 1; j++) {
          for (let i = 0; i < xs.length - 1; i++) {
            const a = (tz + zs[j]) * nx + tx + xs[i];
            const b = (tz + zs[j]) * nx + tx + xs[i + 1];
            const cc = (tz + zs[j + 1]) * nx + tx + xs[i];
            const e = (tz + zs[j + 1]) * nx + tx + xs[i + 1];
            part[q++] = a;
            part[q++] = cc;
            part[q++] = b;
            part[q++] = cc;
            part[q++] = e;
            part[q++] = b;
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', whole.getAttribute('position'));
        geo.setAttribute('color', whole.getAttribute('color'));
        geo.setAttribute('normal', whole.getAttribute('normal'));
        geo.setIndex(new THREE.BufferAttribute(part, 1));
        geo.boundingBox = box.clone();
        geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const mesh = new THREE.Mesh(geo, mat);
        mesh.matrixAutoUpdate = false;
        mesh.name = `far_${tx}_${tz}`;
        far.add(mesh);
      }
    }
    this.farMesh = far;
    this.group.add(far);
  }

  private buildWater(): void {
    const geo = new THREE.PlaneGeometry(60000, 60000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x2f6f86, roughness: 0.18, metalness: 0.0, envMapIntensity: 1.4 });
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = 0.35;
    this.water.name = 'water';
    this.group.add(this.water);
  }
}
