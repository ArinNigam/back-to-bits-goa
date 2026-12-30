// People v2 check: asserts the numbers, then shoots line-ups of the generated figure on a plain stage.
//   node tests/people_check.mjs [assert] [hair] [clothes] [roles] [poses] [lod] [weights] [face] [crowd]   (default: all)
// Pictures go to screenshots/wip/people/. Exit code 1 when an assertion fails.
import fs from 'node:fs';
import { launch, openGame, sleep } from './lib.mjs';

const want = process.argv.slice(2);
const on = (k) => (want.length === 0 && k !== 'turn') || want.includes(k);
const OUT = 'screenshots/wip/people';
fs.mkdirSync(OUT, { recursive: true });

const BUDGETS = [2400, 3200, 4200, 5200, 6000, 13000];
const { browser, page, logs } = await launch({ width: 1600, height: 900 });
let failed = 0;
const fail = (m) => {
  failed++;
  console.log('FAIL ' + m);
};

try {
  // no plugins, no landmark models: just the ground, the sky and the player
  await openGame(page, { only: 'none', heroes: 'none', freeze: '1', t: '10.5', w: 'clear', q: 'high', at: '26,36' }, 150000);

  await sleep(2500); // the opening card fades out

  // ---- the stage: a grey floor and wall, and helpers to stand figures on it
  await page.evaluate(async () => {
    const F = await import('/src/player/figure.ts');
    const L = await import('/src/player/looks.ts');
    const g = window.__game;
    const V3 = g.camera.position.constructor;
    const Mesh = g.player.figure.mesh.constructor.__proto__; // THREE.Mesh
    const ox = 26;
    const oz = 36;
    const oy = g.campus.heightAt(ox, oz) + 0.6;
    const P = (window.__P = { F, L, g, ox, oy, oz, figs: [], V3 });
    F.people.life = false;
    g.player.figure.root.visible = false;
    g.player.respawnAt(ox, oy + 40, oz + 60);
    g.player.mode = 'frozen';
    // stage
    const geoC = g.player.figure.mesh.geometry.constructor; // BufferGeometry
    const matC = g.player.figure.mesh.material.constructor; // MeshStandardMaterial
    const attrC = g.player.figure.mesh.geometry.attributes.position.constructor;
    const quad = (pts, color) => {
      const geo = new geoC();
      geo.setAttribute('position', new attrC(new Float32Array(pts.flat()), 3));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      const m = new Mesh(geo, new matC({ color, roughness: 1 }));
      m.receiveShadow = true;
      g.scene.add(m);
      return m;
    };
    P.floor = quad([[ox - 30, oy, oz + 30], [ox + 30, oy, oz + 30], [ox + 30, oy, oz - 30], [ox - 30, oy, oz - 30]], 0x8d8f8c);
    P.wall = quad([[ox - 30, oy, oz - 6], [ox + 30, oy, oz - 6], [ox + 30, oy + 30, oz - 6], [ox - 30, oy + 30, oz - 6]], 0xa9aba6);
    P.clear = () => {
      for (const f of P.figs) g.scene.remove(f.root);
      P.figs.length = 0;
    };
    /** stand one person at (x, z) on the stage, facing `heading` (0 = towards the camera) */
    P.add = async (budget, look, x, z = 0, heading = 0, o = {}) => {
      const tpl = await F.buildTemplate(budget);
      const f = new F.Figure(tpl);
      f.setLook(look, !!o.umbrella);
      f.root.visible = true;
      f.mesh.castShadow = true;
      f.mesh.frustumCulled = false;
      f.root.position.set(ox + x, oy + (o.y || 0), oz + z);
      f.root.rotation.y = heading;
      g.scene.add(f.root);
      P.figs.push(f);
      const a = f.avatar;
      if (o.rain) f.setRain(true);
      if (o.sit) {
        f.sit = 1;
        f.sitStyle = o.sit;
      }
      if (o.slump) f.slump = 1;
      if (o.air) a.air = 1;
      if (o.phone) a.phone = 1;
      if (o.yaw) f.lookYaw = o.yaw;
      const speed = o.speed || 0;
      for (let i = 0; i < 60; i++) f.update(1 / 30, speed, 1);
      if (o.clip) {
        // freeze a clip at a given moment
        for (const n of ['idle', 'walk', 'run']) a.actions.get(n).time = o.time ?? 0;
        f.update(1e-4, speed, 1);
      }
      if (o.abs) {
        // absolute rotations from the bind pose (a T-pose with every bone axis-aligned)
        const E = a.bones.get('Hips').rotation.constructor;
        for (const [name, x2, y2, z2] of o.abs) a.bones.get(name).quaternion.setFromEuler(new E(x2, y2, z2));
      }
      if (o.bones) {
        const E = a.bones.get('Hips').rotation.constructor;
        const Q = a.bones.get('Hips').quaternion.constructor;
        for (const [name, x2, y2, z2] of o.bones) a.bones.get(name).quaternion.multiply(new Q().setFromEuler(new E(x2, y2, z2)));
      }
      return f;
    };
    /** camera: from (x, y, z) on the stage looking at (tx, ty, tz), with a field of view */
    P.cam = (x, y, z, tx, ty, tz, fov = 30) => {
      g.follow.override = (c) => {
        c.position.set(ox + x, oy + y, oz + z);
        c.lookAt(ox + tx, oy + ty, oz + tz);
        if (c.fov !== fov) {
          c.fov = fov;
          c.updateProjectionMatrix();
        }
      };
    };
    P.turn = (h) => {
      for (const f of P.figs) f.root.rotation.y = h;
    };
  });
  const shot = async (name, wait = 350) => {
    await sleep(wait);
    await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 90 });
  };
  /** a row of people, shot from the front, three-quarter, side and back */
  const row = async (name, budget, looks, o = {}) => {
    await page.evaluate(
      async ({ budget, looks, o }) => {
        const P = window.__P;
        P.clear();
        const gap = o.gap ?? 0.82;
        for (const [i, l] of looks.entries()) await P.add(budget, l.look ?? l, (i - (looks.length - 1) / 2) * gap, 0, 0, { ...(o.pose || {}), ...(l.pose || {}) });
        const w = looks.length * gap;
        const fov = o.fov ?? 24;
        const dist = Math.max(o.minDist ?? 0, (w / 2 + 0.15) / Math.tan(((fov / 2) * Math.PI) / 180) / (16 / 9));
        const h = o.h ?? 0.95;
        P.cam(0, h + (o.up ?? 0.25), dist, 0, h, 0, fov);
      },
      { budget, looks, o },
    );
    for (const [view, h] of o.views ?? [['front', 0], ['q', 0.75], ['side', Math.PI / 2], ['back', Math.PI]]) {
      await page.evaluate((h) => window.__P.turn(h), h);
      await shot(`${name}_${view}`);
    }
  };
  const base = { skin: 0xb57e55, shirt: 0xd9a02a, sleeve: 0xd9a02a, arm: 0xb57e55, pants: 0x232c47, shin: 0xb57e55, foot: 0xb57e55, sole: 0x18181b, hair: 0x15110f, hairStyle: 1, cap: -1, pack: -1, umbrella: 0x1e2f55, scale: 1, build: 1 };
  const B = (patch) => ({ ...base, ...patch });

  // ---------------------------------------------------------------- numbers
  if (on('assert')) {
    const res = await page.evaluate(async (BUDGETS) => {
      const { F, L } = window.__P;
      const out = [];
      for (const b of BUDGETS) {
        const tpl = await F.buildTemplate(b);
        const geo = tpl.geometry;
        const pos = geo.attributes.position.array;
        const nor = geo.attributes.normal.array;
        const sw = geo.attributes.skinWeight.array;
        const si = geo.attributes.skinIndex.array;
        let nan = 0;
        let zero = 0;
        let badBone = 0;
        let badNormal = 0;
        const nb = F.KEEP.length + 3;
        for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i]) || !Number.isFinite(nor[i])) nan++;
        for (let i = 0; i < sw.length; i += 4) {
          const s = sw[i] + sw[i + 1] + sw[i + 2] + sw[i + 3];
          if (!Number.isFinite(s)) nan++;
          else if (Math.abs(s - 1) > 1e-3) zero++;
          for (let k = 0; k < 4; k++) if (si[i + k] >= nb) badBone++;
        }
        for (let i = 0; i < nor.length; i += 3) if (Math.abs(Math.hypot(nor[i], nor[i + 1], nor[i + 2]) - 1) > 1e-2) badNormal++;
        // every kind of person: how many triangles do they really draw?
        let lo = 1e9;
        let hi = 0;
        let sum = 0;
        let n = 0;
        let s = 12345;
        const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
        for (const role of ['student', 'student', 'student', 'student', 'wingie', 'guard', 'mess', 'shopkeeper', 'librarian', 'prof']) {
          for (let i = 0; i < 300; i++) {
            const look = L.makeLook(rand, role);
            const t = F.lookTriangles(tpl, look, i % 3 === 0);
            lo = Math.min(lo, t);
            hi = Math.max(hi, t);
            sum += t;
            n++;
          }
        }
        // the bones other code poses by name
        const fig = new F.Figure(tpl);
        const missing = F.KEEP.filter((name) => !fig.avatar.bones.get(name));
        fig.setLook(F.REFERENCE_LOOK, false);
        const drawn = fig.mesh.geometry.drawRange.count / 3;
        out.push({ budget: b, reference: tpl.triangles, drawn, ms: +tpl.buildMs.toFixed(1), verts: pos.length / 3, crowdMin: lo, crowdMax: hi, crowdMean: Math.round(sum / n), nan, zero, badBone, badNormal, missing, clips: [...fig.avatar.actions.keys()] });
      }
      return out;
    }, BUDGETS);
    for (const r of res) {
      console.log(JSON.stringify(r));
      if (Math.abs(r.reference - r.budget) > r.budget * 0.1) fail(`${r.budget}: reference look draws ${r.reference} triangles`);
      if (r.drawn !== r.reference) fail(`${r.budget}: figure draws ${r.drawn}, expected ${r.reference}`);
      if (r.crowdMean > r.budget * 1.1 || r.crowdMean < r.budget * 0.9) fail(`${r.budget}: the average person draws ${r.crowdMean}`);
      // the outlier: umbrella up, backpack, long hair, glasses and a beard all at once (their size does not shrink with the budget)
      if (r.crowdMax > r.budget * 1.35) fail(`${r.budget}: the heaviest person draws ${r.crowdMax}`);
      // the game's own template (the player's) is built once during loading, before the engine has warmed up:
      // it takes about twice as long as the ones this test builds afterwards
      if (r.ms > 120) fail(`${r.budget}: template took ${r.ms} ms`);
      if (r.nan) fail(`${r.budget}: ${r.nan} NaN values`);
      if (r.zero) fail(`${r.budget}: ${r.zero} vertices whose weights do not sum to 1`);
      if (r.badBone) fail(`${r.budget}: ${r.badBone} weights on a bone that does not exist`);
      if (r.badNormal) fail(`${r.budget}: ${r.badNormal} normals not unit length`);
      if (r.missing.length) fail(`${r.budget}: bones missing: ${r.missing}`);
      for (const c of ['idle', 'walk', 'run', 'agree']) if (!r.clips.includes(c)) fail(`${r.budget}: clip ${c} missing`);
    }
  }

  // ---------------------------------------------------------------- pictures
  if (on('face')) {
    await page.evaluate(async (look) => {
      const P = window.__P;
      P.clear();
      await P.add(13000, look, -0.3, 0, 0.35);
      await P.add(13000, { ...look, hairStyle: 2, skin: 0xc68e63, beard: 'none', glasses: 0x121214, shirt: 0x2c7a7b, sleeve: 0x2c7a7b, arm: 0xc68e63, scale: 0.93, build: 0.9 }, 0.3, 0, -0.35);
      P.cam(0, 1.68, 1.25, 0, 1.63, 0, 32);
    }, B({ beard: 'stubble' }));
    await shot('face_1m');
    await page.evaluate(() => window.__P.cam(0.9, 1.7, 0.75, 0, 1.63, 0, 32));
    await shot('face_side');
    await page.evaluate(() => window.__P.cam(0, 1.7, 5, 0, 1.0, 0, 40));
    await shot('face_5m');
  }
  if (on('turn')) {
    // one person seen from five sides, and the head close up: the quick look while shaping
    const who = {
      a: B({ beard: 'stubble' }),
      b: B({ hairStyle: 2, skin: 0xc68e63, glasses: 0x121214, shirt: 0x2c7a7b, sleeve: 0x2c7a7b, arm: 0xc68e63, shin: 0xc68e63, foot: 0xc68e63, scale: 0.93, build: 0.9, top: 'kurta', trim: 0xe2b93b, pants: 0x2f4466 }),
      c: B({ hairStyle: 4, top: 'shirt', tuck: true, shirt: 0x9db3c8, sleeve: 0x9db3c8, pants: 0x2c2e33, shin: 0x2c2e33, foot: 0x1b1b1e, sole: 0x101012, beard: 'tache', glasses: 0x3a2a1c }),
      d: B({ hairStyle: 6, top: 'jacket', shirt: 0x17171a, sleeve: 0xe9dcc0, arm: 0xe9dcc0, trim: 0x2a2a2e, cuff: 0x1c1c20, pants: 0x3c5a85, shin: 0x3c5a85, foot: 0xe9e6df, sole: 0xe9e6df, pack: 0x8a2b2b, scale: 0.94, build: 0.92 }),
    };
    const budget = Number(process.env.BUDGET || 13000);
    for (const key of (process.env.WHO || 'a').split(',')) {
      const turns = [0, 0.75, Math.PI / 2, Math.PI, -2.3];
      await page.evaluate(
        async ({ look, turns, budget }) => {
          const P = window.__P;
          P.clear();
          for (const [i, h] of turns.entries()) await P.add(budget, look, (i - 2) * 0.95, 0, h);
          P.cam(0, 1.15, 9.4, 0, 0.93, 0, 14);
        },
        { look: who[key], turns, budget },
      );
      await shot(`turn_${key}`, 1500);
      await page.evaluate((turns) => {
        const P = window.__P;
        for (const [i, f] of P.figs.entries()) f.root.position.x = P.ox + (i - 2) * 0.42;
        P.cam(0, 1.68, 9.4, 0, 1.6, 0, 7.6);
        void turns;
      }, turns);
      await shot(`turn_${key}_head`);
    }
  }
  if (on('hair')) {
    const styles = [0, 1, 4, 5, 8, 2, 6, 3, 7].map((h) => B({ hairStyle: h, ...(h === 2 || h === 6 || h === 3 || h === 7 ? { scale: 0.93, build: 0.9, shirt: 0x2c7a7b, sleeve: 0x2c7a7b } : {}), ...(h === 8 ? { hair: 0x6b6763 } : {}) }));
    await row('hair_13000', 13000, styles, { h: 1.6, up: 0.1, gap: 0.5, fov: 14 });
    await row('hair_4200', 4200, styles, { h: 1.6, up: 0.1, gap: 0.5, fov: 14 });
    const extras = [B({ cap: 0x27375e, hairStyle: 0 }), B({ cap: 0xdfe6ea, capStyle: 'net' }), B({ beard: 'stubble', hairStyle: 0 }), B({ beard: 'full', hairStyle: 4 }), B({ beard: 'tache', hairStyle: 4 }), B({ glasses: 0x121214 }), B({ hairStyle: -1 }), B({ cap: 0xb8322a, hairStyle: 6, scale: 0.93, build: 0.9 }), B({ glasses: 0x3a2a1c, beard: 'full', hairStyle: 5 })];
    await row('heads_13000', 13000, extras, { h: 1.6, up: 0.1, gap: 0.5, fov: 14 });
    await row('heads_4200', 4200, extras, { h: 1.6, up: 0.1, gap: 0.5, fov: 14 });
  }
  if (on('clothes')) {
    const S = 0xb57e55;
    const list = [
      B({}),
      B({ stripe: 0xf2efe6, shirt: 0x27375e, sleeve: 0x27375e }),
      B({ print: 0x16161a, shirt: 0xe8e4da, sleeve: 0xe8e4da, pants: 0x18181b, shin: 0x18181b }),
      B({ trim: 0x16161a, cuff: 0x16161a, shirt: 0xe8e4da, sleeve: 0xe8e4da }),
      B({ top: 'polo', shirt: 0x1f5d45, sleeve: 0x1f5d45, trim: 0xf2efe6, pants: 0x2f4466, shin: 0x2f4466, foot: 0xe9e6df, sole: 0xe9e6df }),
      B({ top: 'shirt', shirt: 0x9db3c8, sleeve: 0x9db3c8, arm: 0x9db3c8, pants: 0x2c2e33, shin: 0x2c2e33, foot: 0x1b1b1e, sole: 0x101012, tuck: true }),
      B({ top: 'jacket', shirt: 0x17171a, sleeve: 0xe9dcc0, arm: 0xe9dcc0, trim: 0x2a2a2e, cuff: 0x1c1c20, pants: 0x3c5a85, shin: 0x3c5a85, foot: 0xe9e6df, sole: 0xe9e6df }),
      B({ top: 'kurta', shirt: 0xb23a48, sleeve: 0xb23a48, arm: 0xb23a48, trim: 0xe2b93b, pants: 0xe6dccb, shin: 0xe6dccb, hairStyle: 2, scale: 0.92, build: 0.9 }),
      B({ top: 'kurta', shirt: 0xe6dccb, sleeve: 0xe6dccb, arm: S, trim: 0x24345c, pants: 0x2f4466, shin: 0x2f4466 }),
      B({ arm: 0xd9a02a, pants: 0x33363b, shin: 0x33363b, pack: 0x1f2d4d }),
    ];
    await row('clothes_13000', 13000, list, { fov: 20 });
    await row('clothes_4200', 4200, list, { fov: 20, views: [['front', 0], ['back', Math.PI]] });
  }
  if (on('roles')) {
    const looks = await page.evaluate(() => {
      const { L } = window.__P;
      let s = 77;
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      const out = {};
      for (const role of ['guard', 'mess', 'shopkeeper', 'librarian', 'prof']) out[role] = [0, 1].map(() => L.makeLook(rand, role));
      out.students = [...Array(40)].map(() => L.makeLook(rand, 'student'));
      return out;
    });
    await row('roles_13000', 13000, [...looks.guard, ...looks.mess, ...looks.shopkeeper, ...looks.librarian, ...looks.prof], { fov: 20, views: [['front', 0], ['q', 0.75], ['back', Math.PI]] });
    await row('roles_4200', 4200, [...looks.guard, ...looks.mess, ...looks.shopkeeper, ...looks.librarian, ...looks.prof], { fov: 20, views: [['front', 0]] });
    for (let i = 0; i < 4; i++) await row(`batch${i}_5200`, 5200, looks.students.slice(i * 10, i * 10 + 10), { fov: 20, views: [['front', 0]] });
    await row('batch0_5200', 5200, looks.students.slice(0, 10), { fov: 20, views: [['back', Math.PI]] });
  }
  if (on('poses')) {
    const SIT_BENCH = 1;
    const SIT_GROUND = 2;
    const pants = { pants: 0x33363b, shin: 0x33363b };
    const poses = [
      ['idle', {}],
      ['walk_a', { speed: 1.5, clip: true, time: 0.22 }],
      ['walk_b', { speed: 1.5, clip: true, time: 0.72 }],
      ['run_a', { speed: 6, clip: true, time: 0.18 }],
      ['run_b', { speed: 6, clip: true, time: 0.5 }],
      ['jump', { speed: 6, clip: true, time: 0.3, air: true }],
      ['phone', { phone: true }],
      ['bench', { sit: SIT_BENCH, y: -0.45 }],
      ['ground', { sit: SIT_GROUND, y: -0.91 }],
      ['slump', { sit: SIT_BENCH, slump: true, y: -0.45 }],
      ['umbrella', { umbrella: true, rain: true }],
      ['overhead', { abs: [['RightArm', 0, 0, -1.4], ['LeftArm', 0, 0, 1.4], ['RightForeArm', 0, 0, -0.25], ['LeftForeArm', 0, 0, 0.25]] }],
      ['swing', { abs: [['RightArm', 0, 0.9, 0.5], ['RightForeArm', 0, 1.0, 0], ['LeftArm', 0, 0.3, -1.1], ['Spine1', 0, -0.4, 0]] }],
      ['lookback', { yaw: 1.2 }],
    ];
    const only = process.env.VARIANT;
    for (const [variant, patch] of [['shorts', {}], ['pants', { ...pants, top: 'kurta', arm: 0xd9a02a, trim: 0x24345c }], ['jacket', { ...pants, top: 'jacket', shirt: 0x17171a, sleeve: 0xe9dcc0, arm: 0xe9dcc0, pack: 0x1f2d4d, hairStyle: 6, foot: 0xe9e6df, sole: 0xe9e6df }]]) {
      if (only && only !== variant) continue;
      for (let k = 0; k < poses.length; k += 7) {
        const part = poses.slice(k, k + 7);
        await row(`pose_${variant}_${k / 7}`, 13000, part.map(([, pose]) => ({ look: B(patch), pose })), { fov: 22, gap: 1.25, views: [['q', 0.7], ['side', -Math.PI / 2], ['back', Math.PI - 0.5]] });
      }
    }
    await row('pose_low_0', 2400, poses.slice(0, 7).map(([, pose]) => ({ look: B({}), pose })), { fov: 22, gap: 1.25, views: [['q', 0.7]] });
    await row('pose_low_1', 2400, poses.slice(7).map(([, pose]) => ({ look: B({}), pose })), { fov: 22, gap: 1.25, views: [['q', 0.7]] });
  }
  if (on('weights')) {
    // close-ups of the joints in hard poses
    const SIT_BENCH = 1;
    const set = async (pose, patch = {}) =>
      page.evaluate(
        async ({ look, pose }) => {
          const P = window.__P;
          P.clear();
          await P.add(13000, look, 0, 0, 0, pose);
        },
        { look: B(patch), pose },
      );
    const views = async (name, list) => {
      if (process.env.W && !process.env.W.split(',').some((k) => name.includes(k))) return;
      for (const [v, c] of list) {
        await page.evaluate((c) => window.__P.cam(...c), c);
        await shot(`w_${name}_${v}`, 250);
      }
    };
    await set({ phone: true });
    await views('elbow_phone', [['front', [-0.3, 1.55, 1.5, -0.1, 1.48, 0, 30]], ['side', [-1.5, 1.55, 0.4, -0.1, 1.48, 0, 30]], ['back', [-0.7, 1.55, -1.3, -0.1, 1.48, 0, 30]]]);
    await set({ sit: 2, y: -0.91 });
    await views('ground', [['front', [0.5, 0.9, 1.9, 0, 0.25, 0.1, 34]], ['side', [1.9, 0.6, 0.5, 0, 0.25, 0.1, 34]], ['top', [0.2, 2.0, 1.0, 0, 0.1, 0.15, 34]], ['back', [-0.7, 0.8, -1.8, 0, 0.3, 0, 34]]]);
    await set({ sit: 2, y: -0.91 }, { pants: 0x33363b, shin: 0x33363b, top: 'kurta', hairStyle: 2 });
    await views('ground_pants', [['front', [0.5, 0.9, 1.9, 0, 0.25, 0.1, 34]]]);
    await set({ sit: SIT_BENCH, slump: true, y: -0.45 });
    await views('slump', [['front', [0.9, 1.0, 1.8, 0, 0.6, 0.2, 34]], ['side', [1.9, 0.8, 0.3, 0, 0.6, 0.2, 34]]]);
    await set({ umbrella: true, rain: true });
    await views('umbrella', [['front', [-0.5, 1.5, 1.6, -0.1, 1.45, 0.1, 34]], ['side', [-1.8, 1.5, 0.5, -0.1, 1.45, 0.1, 34]], ['far', [0.8, 1.6, 4.2, 0, 1.3, 0, 34]]]);
    await set({ abs: [['RightArm', 0, 0, -1.4], ['LeftArm', 0, 0, 1.4]] });
    await views('shoulder_up', [['front', [0, 1.6, 1.6, 0, 1.55, 0, 36]], ['back', [0.3, 1.7, -1.6, 0, 1.55, 0, 36]]]);
    await set({});
    await views('shoulder_idle', [['front', [0.4, 1.5, 1.4, 0, 1.35, 0, 32]], ['back', [-0.4, 1.6, -1.4, 0, 1.35, 0, 32]], ['side', [1.5, 1.45, 0.1, 0, 1.35, 0, 32]]]);
    await set({ sit: SIT_BENCH, y: -0.45 });
    await views('hip_sit', [['front', [0.9, 0.9, 1.5, 0, 0.45, 0.2, 34]], ['side', [1.7, 0.7, 0.3, 0, 0.45, 0.2, 34]], ['back', [-0.9, 1.0, -1.5, 0, 0.5, 0, 34]]]);
    await set({ sit: SIT_BENCH, y: -0.45 }, { pants: 0x33363b, shin: 0x33363b, foot: 0xe9e6df, sole: 0xe9e6df });
    await views('hip_sit_pants', [['front', [0.9, 0.9, 1.5, 0, 0.45, 0.2, 34]], ['side', [1.7, 0.7, 0.3, 0, 0.45, 0.2, 34]]]);
    await set({ speed: 6, clip: true, time: 0.18 });
    await views('run', [['front', [0.8, 1.0, 1.9, 0, 0.8, 0, 36]], ['side', [2.0, 0.9, 0, 0, 0.8, 0, 36]], ['back', [-0.6, 1.1, -1.9, 0, 0.8, 0, 36]]]);
    await set({});
    await views('feet', [['front', [0.35, 0.35, 0.8, 0, 0.1, 0, 36]], ['side', [0.9, 0.3, 0.1, 0, 0.1, 0, 36]]]);
    await set({}, { foot: 0xe9e6df, sole: 0xf2efe6, sock: 0xe9e6df });
    await views('shoes', [['front', [0.35, 0.35, 0.8, 0, 0.1, 0, 36]]]);
    await set({});
    await views('hand', [['front', [0.55, 1.0, 0.7, 0.25, 0.85, 0, 30]], ['back', [0.6, 1.0, -0.7, 0.25, 0.85, 0, 30]]]);
  }
  if (on('salon')) {
    // the salon's own cuts (src/plugins/shops/hair.ts) on the new head: side part, spikes, fauji, zero, and the beard
    await page.evaluate(async (look) => {
      const P = window.__P;
      P.clear();
      const H = await import('/src/plugins/shops/hair.ts');
      const cuts = [['side', false, 0], ['spike', false, 0], ['fauji', false, 0], ['zero', false, 0], ['side', true, 0], ['spike', true, 2], ['zero', true, 0]];
      for (const [i, [style, beard, colour]] of cuts.entries()) {
        const f = await P.add(13000, { ...look, hairStyle: -1 }, (i - 3) * 0.62, 0, 0, {});
        new H.Hair().wear(f.avatar, style, beard, colour);
      }
    }, base);
    for (const [v, c] of [['front', [0, 1.62, 5.2, 0, 1.6, 0, 24]], ['q', [3.2, 1.7, 4.2, 0, 1.6, 0, 24]], ['side', [5.4, 1.62, 0.3, 0, 1.6, 0, 24]], ['back', [-2.4, 1.75, -4.6, 0, 1.6, 0, 24]], ['top', [0, 3.6, 3.6, 0, 1.6, 0, 24]]]) {
      await page.evaluate((c) => window.__P.cam(...c), c);
      await shot(`salon_${v}`, 300);
    }
  }
  if (on('lod')) {
    for (const [name, dist, fov] of [['3m', 3, 50], ['10m', 10, 50], ['30m', 30, 50]]) {
      await page.evaluate(
        async ({ BUDGETS, look, dist, fov }) => {
          const P = window.__P;
          P.clear();
          for (const [i, b] of BUDGETS.entries()) await P.add(b, i % 2 ? { ...look, hairStyle: 2, top: 'kurta', shirt: 0xb23a48, sleeve: 0xb23a48, arm: look.skin, trim: 0xe2b93b, pants: 0x2f4466, shin: 0x2f4466, pack: 0x1a1a1d, glasses: 0x121214 } : { ...look, beard: 'stubble' }, (i - 2.5) * (dist < 5 ? 0.62 : 0.85), 0, 0.3);
          P.cam(0, 1.5, dist, 0, 0.95, 0, fov);
        },
        { BUDGETS, look: base, dist, fov },
      );
      await shot(`lod_${name}`);
    }
    // the same row closer, to compare budgets properly
    await page.evaluate(() => window.__P.cam(0, 1.3, 6.2, 0, 0.95, 0, 20));
    await shot('lod_close');
  }
} finally {
  if (logs.length) console.log('console:\n' + [...new Set(logs)].slice(0, 30).join('\n'));
  await browser.close();
}
console.log(failed ? `${failed} check(s) failed` : 'people check: ok');
process.exit(failed ? 1 : 0);
