import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GroundsApi } from '../grounds.plugin';
import type { Game } from '../../core/game';
import { kinds, type Kind, type Prop } from './kinds';

// Subdivide the 20 faces at their corners, then project the panels back
// onto a sphere. Five black corner wedges meet at each icosahedron vertex.
function football() {
  const ico = new T.IcosahedronGeometry(1);
  const p = ico.getAttribute('position');
  const positions: number[] = [],
    colors: number[] = [];
  const black = new T.Color(0x172135),
    ivory = new T.Color(0xfffced),
    seam = new T.Color(0x899199);
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: T.Color) {
    for (const v of [a, b, c]) {
      positions.push(v.x * 0.11, v.y * 0.11, v.z * 0.11);
      colors.push(color.r, color.g, color.b);
    }
  }
  function patch(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: T.Color) {
    const ab = a.clone().lerp(b, 0.5).normalize(),
      bc = b.clone().lerp(c, 0.5).normalize(),
      ca = c.clone().lerp(a, 0.5).normalize();
    tri(a, ab, ca, color);
    tri(b, bc, ab, color);
    tri(c, ca, bc, color);
    tri(ab, bc, ca, color);
  }
  for (let i = 0; i < p.count; i += 3) {
    const v = [0, 1, 2].map((j) => new T.Vector3().fromBufferAttribute(p, i + j));
    const mid = v[0].clone().add(v[1]).add(v[2]).normalize();
    for (let j = 0; j < 3; j++) {
      const a = v[j],
        b = v[(j + 1) % 3],
        c = v[(j + 2) % 3];
      const u = a
          .clone()
          .lerp(b, 1 / 3)
          .normalize(),
        w = a
          .clone()
          .lerp(c, 1 / 3)
          .normalize(),
        t = b
          .clone()
          .lerp(a, 1 / 3)
          .normalize();
      const u1 = u.clone().lerp(mid, 0.03).normalize(),
        t1 = t.clone().lerp(mid, 0.03).normalize();
      patch(a, u, w, black);
      patch(mid, w, u, ivory);
      patch(u, t, t1, seam);
      patch(u, t1, u1, seam);
      patch(mid, u1, t1, ivory);
    }
  }
  ico.dispose();
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute(
    'normal',
    new T.Float32BufferAttribute(
      positions.map((x) => x / 0.11),
      3,
    ),
  );
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return geo;
}

function model(k: Kind) {
  if (k === 'football') return football();
  const s = kinds[k],
    parts: T.BufferGeometry[] = [];
  const blue = 0x139bd9,
    white = 0xf6f5e9,
    ink = 0x291d1a,
    red = 0xcc211e,
    steel = 0xb4c0c3;
  function add(g: T.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.translate(x, y, z);
    geo.deleteAttribute('uv');
    const c = new T.Color(color);
    const rgb = new Float32Array(geo.getAttribute('position').count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3));
    parts.push(geo);
  }
  const box = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, rx = 0, rz = 0) =>
    add(new T.BoxGeometry(w, h, d).rotateX(rx).rotateZ(rz), c, x, y, z);
  const tube = (top: number, base: number, h: number, c: number, y = 0, open = false) =>
    add(new T.CylinderGeometry(top, base, h, 16, 1, open), c, 0, y);
  const ring = (r: number, w: number, c: number, y = 0, rx = Math.PI / 2) => add(new T.TorusGeometry(r, w, 5, 24).rotateX(rx), c, 0, y);
  switch (k) {
    case 'basketball':
    case 'tennis':
    case 'cricketball':
    case 'volleyball': {
      const r = s.r,
        basket = k === 'basketball';
      add(new T.SphereGeometry(r, 20, 14), basket ? 0xe7611e : k === 'tennis' ? 0xdef135 : k === 'cricketball' ? 0xa21721 : 0xffd438);
      if (basket || k === 'cricketball') {
        ring(r, 0.002, basket ? ink : white);
        if (basket) ring(r, 0.002, ink, 0, 0);
      }
      if (k !== 'cricketball') {
        const count = k === 'volleyball' ? 3 : basket ? 2 : 1;
        for (let j = 0; j < count; j++) {
          const points = [];
          for (let i = 0; i < 48; i++) {
            const a = (i * Math.PI) / 24,
              b = (basket ? 0.65 : 0.78) * Math.cos(2 * a) + (basket ? 0.94 : 0);
            points.push(new T.Vector3(Math.cos(a) * Math.sin(b), Math.sin(a) * Math.sin(b), Math.cos(b)).multiplyScalar(r));
            if (!basket) points[i].set(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)).multiplyScalar(r);
          }
          const geo = new T.TubeGeometry(
            new T.CatmullRomCurve3(points, true),
            48,
            k === 'volleyball' ? 0.012 : basket ? 0.0022 : 0.0015,
            5,
            true,
          );
          add(geo.rotateY((j * Math.PI * 2) / count), basket ? ink : k === 'tennis' || j === 1 ? white : 0x1659ad);
        }
      }
      break;
    }
    case 'chair':
      box(0.46, 0.054, 0.44, red);
      box(0.43, 0.021, 0.405, 0xe13526, 0, 0.028, 0.01);
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) box(0.041, 0.428, 0.041, red, side * 0.187, -0.224, end * 0.18, -end * 0.12, side * 0.105);
        box(0.044, 0.384, 0.04, red, side * 0.201, 0.213, -0.207, -0.14);
        box(0.038, 0.19, 0.038, red, side * 0.217, 0.111, 0.146);
        box(0.048, 0.035, 0.37, red, side * 0.217, 0.208, -0.017);
      }
      box(0.44, 0.078, 0.04, 0xd92c21, 0, 0.39, -0.232, -0.14);
      for (let i = -4; i <= 4; i++) box(0.028, 0.32, 0.026, red, i * 0.042, 0.194, -0.207, -0.14);
      break;
    case 'bucket':
    case 'dustbin':
    case 'glass':
    case 'mug': {
      const r = s.r,
        h = s.h,
        c = k === 'bucket' ? blue : k === 'dustbin' ? 0x147757 : k === 'mug' ? 0xf09628 : steel;
      tube(r, 0.8 * r, h * 2, c, 0, true);
      tube(0.945 * r, 0.75 * r, h * 1.94, new T.Color(c).multiplyScalar(0.5).getHex(), 0, true);
      tube(0.81 * r, 0.81 * r, 0.012, c, -h + 0.006);
      ring(r, r * 0.058, c, h);
      if (k === 'bucket') {
        ring(r * 0.965, 0.006, white, h * 0.64);
        add(new T.TorusGeometry(0.163, 0.005, 5, 20, Math.PI).rotateX(2.2), steel, 0, 0.108);
        box(0.105, 0.019, 0.019, white, 0, 0.012, 0.132);
      }
      if (k === 'dustbin') {
        tube(0.263, 0.263, 0.055, 0x124a41, 0.363);
        tube(0.26, 0.26, 0.064, white, 0.22);
      }
      if (k === 'mug') add(new T.TorusGeometry(0.039, 0.008, 5, 12), c, 0.067);
      break;
    }
    case 'cone':
      box(0.294, 0.043, 0.294, 0x292c30, 0, -0.218);
      tube(0.024, 0.125, 0.43, 0xff5214, 0.018);
      tube(0.051, 0.066, 0.063, white, 0.126);
      tube(0.08, 0.095, 0.063, white, 0.004);
      break;
    case 'bottle':
      tube(0.04, 0.04, 0.198, 0x8accdb, -0.03);
      tube(0.017, 0.04, 0.036, 0xc1e4ed, 0.087);
      tube(0.019, 0.019, 0.026, 0x175fbe, 0.117);
      tube(0.041, 0.041, 0.068, 0x1479bf, -0.023);
      tube(0.0415, 0.0415, 0.021, white, -0.022);
      break;
    case 'box':
      box(0.42, 0.28, 0.32, 0xc79459);
      box(0.056, 0.282, 0.322, 0xe2b675);
      box(0.003, 0.002, 0.322, 0xa5784b, 0, 0.141);
      box(0.11, 0.067, 0.004, white, -0.115, 0.031, 0.16);
      for (let i = 0; i < 10; i++) box(0.003 + (i % 3) * 0.001, 0.039, 0.002, ink, -0.152 + i * 0.008, 0.03, 0.163);
      break;
    case 'stumps':
      for (const x of [-0.114, 0, 0.114]) {
        add(new T.CylinderGeometry(0.019, 0.019, 0.712, 8), 0xe2bb7b, x);
        for (const y of [0.18, 0.24]) add(new T.CylinderGeometry(0.02, 0.02, 0.045, 8), red, x, y);
      }
      for (const x of [-0.057, 0.057]) box(0.115, 0.017, 0.017, 0xffda99, x, 0.363);
      break;
    case 'plate':
      tube(0.14, 0.115, 0.025, steel);
      ring(0.137, 0.005, white, 0.012);
      break;
    case 'duster':
      box(0.15, 0.026, 0.057, 0xa06b38, 0, 0.012);
      box(0.15, 0.025, 0.054, ink, 0, -0.013);
      break;
    case 'chalk':
      box(0.066, 0.015, 0.015, white);
      break;
    case 'dumbbell':
      box(0.28, 0.029, 0.029, steel);
      for (const x of [-0.11, 0.11]) add(new T.CylinderGeometry(0.08, 0.08, 0.078, 10).rotateZ(Math.PI / 2), 0x292932, x);
  }
  const geo = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geo;
}

export class Instances {
  private readonly batches = new Map<Kind, T.InstancedMesh>();
  private readonly material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.63, side: T.DoubleSide });
  private readonly matrix = new T.Matrix4();
  private readonly q = new T.Quaternion();
  private readonly p = new T.Vector3();
  private readonly unit = new T.Vector3(1, 1, 1);
  private readonly shade: T.InstancedMesh;
  private readonly grounds?: GroundsApi;
  constructor(
    private game: Game,
    cap: number,
  ) {
    this.grounds = game.service('grounds');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const soft = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    soft.addColorStop(0, '#11182790');
    soft.addColorStop(0.5, '#11182750');
    soft.addColorStop(1, '#11182700');
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, 64, 64);
    const mat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false });
    this.shade = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, cap);
    this.shade.name = 'props_contact';
    this.shade.frustumCulled = false;
    this.shade.count = 0;
    this.shade.renderOrder = 2;
    this.shade.instanceMatrix.setUsage(T.DynamicDrawUsage);
    game.scene.add(this.shade);
  }
  prepare(k: Kind, capacity: number) {
    const old = this.batches.get(k);
    if (old && capacity <= old.instanceMatrix.count) return;
    const mesh = new T.InstancedMesh(old?.geometry ?? model(k), this.material, Math.max(16, capacity * 2));
    if (old) {
      this.game.scene.remove(old);
      old.dispose();
    }
    mesh.count = 0;
    mesh.name = 'props_' + k;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.game.scene.add(mesh);
    this.batches.set(k, mesh);
  }
  draw(items: Prop[], alpha: number) {
    this.shade.count = 0;
    for (const mesh of this.batches.values()) mesh.count = 0;
    for (const a of items) {
      if (!a.visible || a.invalid) continue;
      const mesh = this.batches.get(a.kind)!;
      this.p.lerpVectors(a.prev, a.pos, alpha);
      this.q.slerpQuaternions(a.oldRot, a.rot, alpha);
      mesh.setMatrixAt(mesh.count++, this.matrix.compose(this.p, this.q, this.unit));
      if (a.body && this.p.distanceToSquared(this.game.player.renderPos) < 32 * 32) {
        const { x, y, z } = this.p;
        const pad = this.grounds?.padHeight(x, z);
        const floor = pad !== undefined && Number.isFinite(pad) ? pad : this.game.campus.heightAt(x, z);
        const lift = y - floor - a.spec.h;
        if (lift < 1 && lift > -0.4) {
          const size = (a.spec.r * 3.8 + 0.035) * (1 - Math.max(0, lift) * 0.6);
          this.shade.setMatrixAt(this.shade.count++, this.matrix.makeScale(size, 1, size).setPosition(x, floor + 0.025, z));
        }
      }
    }
    this.shade.visible = this.shade.count > 0;
    if (this.shade.visible) this.shade.instanceMatrix.needsUpdate = true;
    for (const mesh of this.batches.values()) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
