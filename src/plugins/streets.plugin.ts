// Street furniture and minor landmarks: lamps, kerbs, breakers, benches, bins, boards, signs with real
// lettering, parked vehicles, the flag pole, children's park, solar farm, water tank, mandir, Shanti Kunj.
//
// Materials and tiny stand-ins are created here so their shaders compile behind the loading screen; the
// thousands of placements are then worked out in short slices between frames (streets/*).
import * as THREE from 'three';
import type { Game } from '../core/game';
import { mulberry32 } from '../world/campus';
import { detailTexture } from '../world/detail';
import { Batch } from './streets/batch';
import { Geo } from './streets/geo';
import { Kit } from './streets/kit';
import { childrensPark, flagPole, lateriteBank, openWater, sculpture, shantiKunj, solarFarm, temple, treatmentPlant, waterTank, type FlagSpot } from './streets/landmarks';
import { benches, bins, boardsAndTaps, bollards, directionBoards, lamps, otherSigns, parked } from './streets/place';
import { buildKerbs, edging, giveWay, insideRoads, manholes, snap, speedBreaker, zebra, CROSS } from './streets/roads';
import { makeSeats, type Seats } from './streets/seats';
import { SignSheet } from './streets/signs';
import { Site } from './streets/site';

export const order = 150;

const SLICE_MS = 4;

export default async function install(game: Game): Promise<void> {
  const root = new THREE.Group();
  root.name = 'streets';
  root.matrixAutoUpdate = false;
  game.scene.add(root);

  // ---- materials
  const props = new THREE.MeshStandardMaterial({ name: 'streets_props', vertexColors: true, roughness: 0.68, metalness: 0 });
  const paint = new THREE.MeshStandardMaterial({ name: 'streets_paint', vertexColors: true, roughness: 0.34, metalness: 0.12 });
  const plaster = new THREE.MeshStandardMaterial({ name: 'streets_plaster', vertexColors: true, roughness: 0.86, map: detailTexture('plaster') });
  const shiny = new THREE.MeshStandardMaterial({ name: 'streets_panels', vertexColors: true, roughness: 0.22, metalness: 0.25 });
  const kerb = new THREE.MeshStandardMaterial({ name: 'streets_kerb', vertexColors: true, roughness: 0.9, map: detailTexture('concrete'), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const glow = new THREE.MeshStandardMaterial({ name: 'streets_glow', vertexColors: true, roughness: 0.5, emissive: 0xffdfae, emissiveIntensity: 0 });
  const pool = new THREE.MeshBasicMaterial({ name: 'streets_pool', vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const waterMat = new THREE.MeshStandardMaterial({ name: 'streets_water', vertexColors: true, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.8, envMapIntensity: 0.6, normalMap: ripples(), normalScale: new THREE.Vector2(0.35, 0.35) });
  const sheet = new SignSheet(game.quality.anisotropy);
  const signMats: THREE.MeshStandardMaterial[] = [];
  const signMat = (page: number): THREE.MeshStandardMaterial => {
    let m = signMats[page];
    if (!m) {
      const tex = sheet.pages[page].tex;
      m = signMats[page] = new THREE.MeshStandardMaterial({ name: `streets_signs${page}`, map: tex, roughness: 0.55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 });
    }
    return m;
  };
  signMat(0);
  signMat(1);

  const B = {
    kerbs: new Batch('kerbs', kerb, false),
    props: new Batch('props', props, true),
    vehicles: new Batch('vehicles', paint, true),
    plaster: new Batch('plaster', plaster, true),
    shiny: new Batch('panels', shiny, true),
    glow: new Batch('glow', glow, false, false),
    pools: new Batch('pools', pool, false, false),
    water: new Batch('water', waterMat, false),
  };

  // ---- stand-ins, one speck per material far below the ground, so the boot-time shader compile sees them
  const specks: THREE.BatchedMesh[] = [];
  const speck = new Geo().box(0, 0, 0, 0.01, 0.01, 0.01).build();
  for (const [m, cast, colored] of [[kerb, false, false], [props, true, false], [paint, true, true], [plaster, true, false], [shiny, true, false], [glow, false, false], [pool, false, false], [waterMat, false, false], [signMats[0], false, false], [signMats[1], false, false]] as const) {
    const s = new THREE.BatchedMesh(1, speck.attributes.position.count, speck.index!.count, m);
    const id = s.addInstance(s.addGeometry(speck));
    s.setMatrixAt(id, new THREE.Matrix4().makeTranslation(0, -500, 0));
    if (colored) s.setColorAt(id, new THREE.Color(1, 1, 1));
    s.castShadow = cast;
    s.receiveShadow = true;
    s.frustumCulled = false;
    s.perObjectFrustumCulled = false;
    root.add(s);
    specks.push(s);
  }

  // soft glare around burning lamps, one draw call for all of them
  const haloMat = new THREE.ShaderMaterial({
    name: 'streets_halo',
    uniforms: { uNight: { value: 0 }, uScale: { value: 500 }, uFar: { value: 700 } },
    vertexShader: `attribute float aSize; uniform float uScale; uniform float uFar; varying float vK;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = max(0.1, -mv.z);
        mv.xyz *= 1.0 - min(0.02, 0.35 / d); // a touch towards the eye, so the lamp housing does not cut it
        vK = (1.0 - smoothstep(uFar * 0.6, uFar, d)) * smoothstep(1.5, 5.0, d);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uScale / d, 2.0, 220.0);
      }`,
    fragmentShader: `uniform float uNight; varying float vK;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = max(0.0, 1.0 - r);
        gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * (pow(a, 3.0) * 0.55 + pow(a, 14.0) * 1.6) * uNight * vK, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Points(haloGeometry([0, -500, 0, 1]), haloMat);
  halo.name = 'streets_halo';
  halo.frustumCulled = false;
  halo.renderOrder = 3;
  halo.matrixAutoUpdate = false;
  root.add(halo);

  // moving cloth: bends more towards its free edge, driven by the wind
  const wind = { uTime: { value: 0 }, uWind: { value: 0.25 } };
  const flagMat = new THREE.MeshStandardMaterial({ name: 'streets_flag', vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  flagMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, wind);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
      .replace(
        '#include <beginnormal_vertex>',
        `float fk = uv.x;
         float amp = (0.05 + 0.2 * uWind) * fk;
         float ph = uv.x * 7.5 - uTime * (2.2 + 4.5 * uWind) + uv.y * 1.3;
         vec3 objectNormal = normalize(vec3(-cos(ph) * amp * 2.5, 0.0, 1.0));`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
         float droop = (1.0 - smoothstep(0.05, 0.5, uWind)) * 0.75;
         transformed.z += sin(ph) * amp + sin(ph * 0.43 + 1.7) * amp * 0.6;
         transformed.x *= 1.0 - 0.45 * droop;
         transformed.y -= fk * (0.25 + 1.3 * droop) + sin(ph * 0.7) * 0.05 * fk;`,
      );
  };
  const cloth = flagGeometry(3, 2);
  const flag = new THREE.Mesh(cloth, flagMat);
  flag.name = 'streets_flag';
  flag.position.set(0, -500, 0);
  flag.frustumCulled = false;
  root.add(flag);

  // ---- the work, cut into slices
  const stats = { ready: false, buildMs: 0, longestSliceMs: 0, slices: 0, updateMs: 0, counts: {} as Record<string, number>, triangles: 0 };
  const batches: Batch[] = [];
  let kit: Kit | null = null;
  let seats: Seats | null = null;
  let flagAt: FlagSpot | null = null;
  let pond: { x: number; y: number; z: number; r: number } | null = null;
  let koi: THREE.InstancedMesh | null = null;

  function* build(): Generator<void> {
    const site = new Site(game);
    yield;
    const k = (kit = new Kit(game, site, B.props, B.glow, B.plaster, B.shiny, B.vehicles, sheet, signMat));
    yield;
    const roads = insideRoads(game);
    // speed breakers first: other things keep off them. Positions are a guess, none is identifiable in the footage.
    for (const [x, z] of [[-228, 316], [-203, 338], [-60, 118], [62, 112], [-196, 72], [180, 118], [-330, 128]] as const) {
      const p = speedBreaker(game, site, k.road, roads, x, z);
      site.add(p.x, p.z, 2);
      k.tally('speed_breaker');
    }
    yield;
    // single pieces that need their place before the rows fill up
    flagAt = flagPole(k, 187.2, -124.1);
    sculpture(k, 161, -117, 0.75);
    yield* waterTank(k, 108, 279);
    yield* temple(k);
    yield* solarFarm(k);
    pond = yield* shantiKunj(k, B.water, -203, 332, facing(game, -203, 332));
    yield* childrensPark(k);
    yield* treatmentPlant(k, B.water);
    yield* openWater(k, B.water);
    yield* lateriteBank(k);
    // rows along roads and paths
    yield* directionBoards(k);
    yield* otherSigns(k);
    yield* lamps(k);
    yield* benches(k);
    yield* boardsAndTaps(k);
    yield* bins(k);
    bollards(k);
    yield* parked(k);
    // road surface details
    yield* buildKerbs(game, site, k.road, roads);
    for (const [x, z] of [[205, -35], [181, -59], [232, -120], [312, 30], [118, -128]] as const) {
      zebra(site, k.road, roads, x, z);
      k.tally('zebra');
    }
    manholes(site, k.road, roads);
    const cross = roads.find((r) => r.id === CROSS);
    if (cross) {
      giveWay(site, k.road, cross, 'start');
      giveWay(site, k.road, cross, 'end');
    }
    for (const id of ['w346559954', 'w1479724994', 'w978901703', 'w346559962', 'w362800555']) {
      const r = roads.find((q) => q.id === id);
      if (r) giveWay(site, k.road, r, 'end');
    }
    // the low dark laterite edge behind the lettering by the cross road
    edging(site, k.road, [[128, -72], [134, -76], [141, -77.5], [149, -75.5], [155, -70]], 0.36, 0.34, '#6e3b2a');
    yield;
    for (const g of k.road.map.values()) {
      if (g.triangles) B.kerbs.world(g.build(), 1.15);
      yield;
    }
    for (const g of k.pools.map.values()) {
      if (g.triangles) B.pools.world(g.build(), 2);
      yield;
    }
    sheet.done();
    yield;
    batches.push(...Object.values(B), ...k.signs.filter(Boolean));
    for (const b of batches) {
      yield* b.build();
      if (b.mesh) {
        if (b === B.pools) b.mesh.renderOrder = 2;
        if (b === B.water) b.mesh.renderOrder = 1;
      }
      yield;
    }
    const cam = game.camera.position;
    const far = game.quality.propDistance;
    for (const b of batches) {
      if (!b.mesh) continue;
      b.cull(cam.x, cam.z, far);
      root.add(b.mesh);
      yield;
    }
    for (const s of specks) {
      root.remove(s);
      s.dispose();
    }
    speck.dispose();
    seats = makeSeats(k, paint, swingGeometry());
    if (seats.mesh) root.add(seats.mesh);
    if (pond) {
      koi = new THREE.InstancedMesh(koiGeometry(), paint, 7);
      koi.name = 'streets_koi';
      koi.frustumCulled = false;
      ['#e8792a', '#f1efe8', '#e8792a', '#c9331f', '#f1b24a', '#e8792a', '#f1efe8'].forEach((c, i) => koi!.setColorAt(i, new THREE.Color(c)));
      root.add(koi);
    }
    halo.geometry = haloGeometry(k.halos);
    root.add(halo);
    if (flagAt) {
      const f = flagAt as FlagSpot;
      flag.position.set(f.x, f.y, f.z);
      flag.rotation.y = -0.5;
      flag.updateMatrix();
      flag.frustumCulled = true;
      flag.geometry.boundingSphere!.radius = 4;
    }
    for (const b of batches) stats.triangles += b.mesh ? b.mesh.geometry.index!.count / 3 : 0;
    stats.counts = k.count;
  }

  const job = build();
  const t0 = performance.now();
  let slow = 0;
  const m4 = new THREE.Matrix4();
  const qy = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const at = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  const work = (): void => {
    const s = performance.now();
    let done: boolean | undefined;
    do {
      done = job.next().done;
      stats.slices++;
    } while (!done && performance.now() - s < SLICE_MS);
    stats.longestSliceMs = Math.max(stats.longestSliceMs, performance.now() - s);
    if (done) {
      stats.ready = true;
      stats.buildMs = Math.round(performance.now() - t0);
    }
  };

  game.add({
    update(dt: number): void {
      if (!stats.ready) {
        work();
        return;
      }
      const s = performance.now();
      const env = game.env;
      const cam = game.camera.position;
      slow -= dt;
      if (slow <= 0) {
        slow = 0.25;
        for (const b of batches) b.cull(cam.x, cam.z, game.quality.propDistance);
        const night = THREE.MathUtils.smoothstep(env.night, 0.25, 0.6);
        glow.emissiveIntensity = night * 3.2;
        pool.color.setScalar(night * 0.95);
        halo.visible = night > 0.01;
        haloMat.uniforms.uNight.value = night;
        haloMat.uniforms.uScale.value = (game.renderer.domElement.height * 0.5) / Math.tan(THREE.MathUtils.degToRad(game.camera.fov / 2));
        haloMat.uniforms.uFar.value = game.quality.propDistance * 4;
        if (B.pools.mesh) B.pools.mesh.visible = night > 0.01 && B.pools.shown > 0;
        for (const m of signMats) if (m) m.emissiveIntensity = night * 0.16;
        flag.visible = flagAt !== null && (cam.x - flagAt.x) ** 2 + (cam.z - flagAt.z) ** 2 < 420 * 420;
        if (koi && pond) koi.visible = (cam.x - pond.x) ** 2 + (cam.z - pond.z) ** 2 < 32 * 32;
      }
      wind.uTime.value = game.elapsed % 1000;
      wind.uWind.value += (env.wind - wind.uWind.value) * Math.min(1, dt);
      const nm = waterMat.normalMap!;
      nm.offset.set((game.elapsed * 0.011) % 1, (game.elapsed * 0.007) % 1);
      if (koi && pond && koi.visible) {
        const p = pond;
        for (let i = 0; i < koi.count; i++) {
          const t = game.elapsed * (0.16 + i * 0.017) * (i % 2 ? 1 : -1) + i * 1.9;
          const r = p.r * (0.45 + 0.2 * Math.sin(t * 1.7 + i) + (i % 3) * 0.13);
          at.set(p.x + Math.cos(t) * r, p.y - 0.045, p.z + Math.sin(t) * r);
          const dir = i % 2 ? 1 : -1;
          koi.setMatrixAt(i, m4.compose(at, qy.setFromAxisAngle(up, Math.atan2(-Math.sin(t) * dir, Math.cos(t) * dir) + Math.sin(game.elapsed * 5 + i) * 0.12), one));
        }
        koi.instanceMatrix.needsUpdate = true;
      }
      seats?.update(dt);
      stats.updateMs += (performance.now() - s - stats.updateMs) * 0.05;
    },
  });

  game.services.set('streets', {
    stats,
    get seats() {
      return kit?.seats ?? [];
    },
    get lamps() {
      return kit?.lampAt ?? [];
    },
    get batches() {
      return batches.map((b) => ({ name: b.name, items: b.count, shown: b.shown }));
    },
    /** the sitting system: `current` is the seat in use */
    get sitting() {
      return seats;
    },
  });
}

/** heading from a spot towards the nearest road */
function facing(game: Game, x: number, z: number): number {
  const { line, s } = snap(insideRoads(game), x, z);
  const p = { x: 0, z: 0, dx: 0, dz: 0 };
  line.at(s, p);
  return Math.atan2(p.x - x, p.z - z);
}

/** three plain bands: saffron, white, green */
function flagGeometry(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 20, 9);
  g.translate(w / 2 + 0.06, -h / 2, 0);
  const uv = g.attributes.uv;
  const colors = new Float32Array(uv.count * 3);
  // flat bands need their own vertices, so split the grid into triangles
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const flat = g.toNonIndexed();
  g.dispose();
  const c = flat.attributes.color;
  const v = flat.attributes.uv;
  const bands = [new THREE.Color('#1c7a34'), new THREE.Color('#f4f3ee'), new THREE.Color('#e8801c')];
  for (let i = 0; i < c.count; i += 3) {
    const mid = (v.getY(i) + v.getY(i + 1) + v.getY(i + 2)) / 3;
    const b = bands[Math.min(2, Math.floor(mid * 3))];
    for (let k = 0; k < 3; k++) c.setXYZ(i + k, b.r, b.g, b.b);
  }
  flat.computeBoundingSphere();
  return flat;
}

function haloGeometry(list: number[]): THREE.BufferGeometry {
  const n = list.length / 4;
  const pos = new Float32Array(n * 3);
  const size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos.set([list[i * 4], list[i * 4 + 1], list[i * 4 + 2]], i * 3);
    size[i] = list[i * 4 + 3];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  return g;
}

/** ropes and seat hanging from the pivot at the origin */
function swingGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.color('#c9cdce');
  for (const s of [-0.22, 0.22]) g.tube([[s, 0, 0], [s, -1.92, 0]], 0.011, 4);
  g.color('#ffffff').box(0, -1.93, 0, 0.5, 0.04, 0.2, '');
  return g.build();
}

function koiGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.color('#ffffff').ball(0, 0, 0.02, 0.045, 0.035, 0.15, 7, 5);
  g.quad([-0.06, 0, -0.24], [0.06, 0, -0.24], [0.012, 0, -0.11], [-0.012, 0, -0.11]);
  return g.build();
}

/** small tileable ripple normal map */
function ripples(): THREE.Texture {
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  // many small waves in every direction; whole wave numbers keep the tile seamless
  const rand = mulberry32(77);
  const waves: [number, number, number, number][] = [];
  while (waves.length < 26) {
    const a = Math.round((rand() * 2 - 1) * 13);
    const b = Math.round((rand() * 2 - 1) * 13);
    const l = Math.hypot(a, b);
    if (l > 2.5 && l < 13) waves.push([a, b, 0.55 / l, rand() * 6.28]);
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let dx = 0;
      let dy = 0;
      for (const [a, b, k, p] of waves) {
        const q = Math.cos(((a * x + b * y) / n) * Math.PI * 2 + p) * k;
        dx += q * a * 0.12;
        dy += q * b * 0.12;
      }
      const l = Math.hypot(dx, dy, 1);
      const i = (y * n + x) * 4;
      img.data[i] = 127.5 - (dx / l) * 127.5;
      img.data[i + 1] = 127.5 - (dy / l) * 127.5;
      img.data[i + 2] = 127.5 + 127.5 / l;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(1 / 5);
  return t;
}
