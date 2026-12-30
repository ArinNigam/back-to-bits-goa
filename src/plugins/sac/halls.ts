// The inside of the SAC as separately drawn halls: which ones are worth drawing, the tube-light glow of
// their surfaces, and all small lettering of a hall packed into one texture (one draw call per hall).
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';
import { drawBoard } from './boards';

/** foyer = lobby, stair tower and passage; annexe = lobby of the dance hall; games = carrom room and prayer room */
export type HallId = 'foyer' | 'badminton' | 'store' | 'annexe' | 'dance' | 'squash' | 'snooker' | 'games' | 'gym' | 'tt' | 'rooftop';

type Box = [number, number, number, number, number, number];

interface HallSpec {
  /** hero-local box: x0, y0, z0, x1, y1, z1 (metres, z up, as in blender/sac.py) */
  box: Box;
  /** a second box for a hall that is not one block (the stair tower stands taller than the lobby) */
  more?: Box;
  /** drawn from outside the building when the camera is this close */
  outside: number;
  /** halls next door: [id, doorway x, doorway y, doorway z, draw it when the camera is this near the doorway] */
  next: [HallId, number, number, number, number][];
}

// Floors (blender/sac.py): ground +0.45, first +4.65, second +8.85.
//   ground: squash behind the back of the stair hall, carrom and prayer rooms in the east hall, badminton, dance hall
//   first:  snooker room directly above the squash court, gym in the east hall, roof top
//   second: table tennis at the top of the east hall
const HALLS: Record<HallId, HallSpec> = {
  foyer: {
    box: [-5, -14, 0, 4.5, 11, 8.8],
    more: [-5, 11, 0, 4.5, 24.9, 12.2],
    outside: 26,
    next: [
      ['badminton', -5, 4.45, 1.6, 6],
      ['annexe', -5, 10.2, 1.6, 9],
      ['games', 4.5, 6.95, 1.6, 12],
      ['games', 4.5, -7.2, 1.6, 9],
      ['squash', 4.5, 19.45, 1.6, 11],
      ['gym', 4.5, 7, 5.8, 15],
      ['snooker', 4.5, 19.45, 5.8, 10],
      ['rooftop', 4.5, 15.8, 5.8, 6],
      ['tt', 4.5, 12.4, 10, 10],
    ],
  },
  badminton: { box: [-44, -19, 0, -5, 8.5, 12.8], outside: 14, next: [['foyer', -5, 4.45, 1.6, 7], ['store', -27.9, 8.5, 1.6, 6]] },
  store: { box: [-36, 8.5, 0, -23, 15.9, 4.4], outside: 5, next: [['badminton', -27.9, 8.5, 1.6, 7]] },
  annexe: { box: [-12.3, 8.5, 0, -5, 16, 4.5], outside: 4, next: [['foyer', -5, 10.2, 1.6, 12], ['dance', -9.55, 16, 1.6, 6]] },
  dance: { box: [-22.6, 16, 0, -5.8, 23.5, 6.4], outside: 14, next: [['annexe', -9.55, 16, 1.6, 6]] },
  squash: { box: [4.5, 16.7, 0, 17.2, 24.9, 4.5], outside: 4, next: [['foyer', 4.5, 19.45, 1.6, 12]] },
  snooker: { box: [4.5, 16.7, 4.5, 17.2, 24.9, 8.3], outside: 12, next: [['foyer', 4.5, 19.45, 5.8, 9], ['rooftop', 10.4, 16.7, 6.4, 7], ['rooftop', 17.1, 20.8, 6.4, 7]] },
  games: { box: [4.5, -14, 0, 22, 14, 4.5], outside: 3, next: [['foyer', 4.5, 6.95, 1.6, 9], ['foyer', 4.5, -7.2, 1.6, 9]] },
  gym: { box: [4.5, -14, 4.5, 22, 14, 8.7], outside: 16, next: [['foyer', 4.5, 7, 5.8, 12]] },
  tt: { box: [4.5, -14, 8.7, 22, 14, 15.6], outside: 14, next: [['foyer', 4.5, 12.4, 10, 9]] },
  rooftop: { box: [4.5, 3.5, 4.6, 29.6, 24.9, 7], outside: 60, next: [['foyer', 4.5, 15.8, 5.8, 6], ['snooker', 10.4, 16.7, 6.4, 9], ['snooker', 17.1, 20.8, 6.4, 9]] },
};
const IDS = Object.keys(HALLS) as HallId[];

const _v = new THREE.Vector3();

function inBox(b: Box, x: number, y: number, z: number): boolean {
  return x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5];
}
function inside(h: HallSpec, x: number, y: number, z: number): boolean {
  return inBox(h.box, x, y, z) || (h.more !== undefined && inBox(h.more, x, y, z));
}
function boxAway(b: Box, x: number, y: number, z: number): number {
  return Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[1] - y, 0, y - b[4]), Math.max(b[2] - z, 0, z - b[5]));
}
function away(h: HallSpec, x: number, y: number, z: number): number {
  const d = boxAway(h.box, x, y, z);
  return h.more ? Math.min(d, boxAway(h.more, x, y, z)) : d;
}

export class Halls {
  /** electric light on the surfaces of the halls (0 = lights off) */
  readonly glow = { value: new THREE.Vector3() };
  private groups = new Map<HallId, THREE.Object3D[]>();
  private want = new Set<HallId>();
  private inv = new THREE.Matrix4();
  private tick = 0;
  private level = 0.3;
  readonly signGroup = new THREE.Group();
  /** halls whose signs are still to be drawn: one a frame, all at once is a visible stutter on a phone */
  private toLetter: (() => void)[] = [];

  constructor(
    private game: Game,
    readonly hero: Hero,
  ) {
    this.inv.copy(hero.root.matrixWorld).invert();
    this.signGroup.name = 'sac:signs';
    for (const id of IDS) {
      const n = hero.node(`INT_${id}`);
      this.groups.set(id, n ? [n] : []);
    }
    this.light();
    this.lettering();
    game.heroes.group.add(this.signGroup);
  }

  /** world -> hero-local (x along the building, y to the left of it, z up) */
  local(p: { x: number; y: number; z: number }, out = _v): THREE.Vector3 {
    out.set(p.x, p.y, p.z).applyMatrix4(this.inv);
    return out.set(out.x, -out.z, out.y);
  }

  hallAt(p: { x: number; y: number; z: number }): HallId | null {
    const l = this.local(p);
    for (const id of IDS) if (id !== 'rooftop' && inside(HALLS[id], l.x, l.y, l.z)) return id;
    return null;
  }

  isInside(p: { x: number; y: number; z: number }): boolean {
    const l = this.local(p);
    if (l.z < 0.2) return false;
    for (const id of IDS) if (id !== 'rooftop' && inside(HALLS[id], l.x, l.y, l.z)) return true;
    return l.x > 4.4 && l.x < 29.6 && l.y > 3.5 && l.y < 24.9 && l.z < 9; // passage and roof top
  }

  patch(m: THREE.MeshStandardMaterial): void {
    const glow = this.glow;
    m.onBeforeCompile = (s) => {
      s.uniforms.uSacGlow = glow;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSacGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uSacGlow;');
    };
    m.customProgramCacheKey = () => 'sac-glow';
  }

  /** Rooms have no windows worth mentioning: give their surfaces the even light of the ceiling tubes. */
  private light(): void {
    const made = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    for (const list of this.groups.values()) {
      for (const g of list) {
        if (g.name === 'INT_rooftop') continue;
        g.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const src = mesh.material as THREE.MeshStandardMaterial;
          if (!src.isMeshStandardMaterial || src.transparent || src.name.startsWith('emit')) return;
          let m = made.get(src);
          if (!m) {
            m = src.clone();
            m.userData = { conventionApplied: true };
            this.patch(m);
            made.set(src, m);
          }
          mesh.material = m;
        });
      }
    }
  }

  /** Pack every indoor sign and painted board of a hall into one texture on one mesh. */
  private lettering(): void {
    const g = this.game;
    const per = new Map<HallId, { m: Marker; w: number; h: number; old?: THREE.Mesh }[]>();
    const hallOf = (n: THREE.Object3D | null): HallId | null => {
      for (let o = n; o; o = o.parent) if (o.name.startsWith('INT_')) return o.name.slice(4) as HallId;
      return null;
    };
    for (const m of this.hero.markers) {
      const hall = hallOf(m.node);
      if (!hall) continue;
      const old = m.type === 'sign' ? (g.heroes.group.getObjectByName(`sign:${m.placement}:${m.name}`) as THREE.Mesh | undefined) : undefined;
      if (!old && m.type !== 'board') continue;
      const list = per.get(hall) ?? [];
      list.push({ m, w: Number(m.extras.w), h: Number(m.extras.h), old });
      per.set(hall, list);
    }
    const W = 1024;
    const letter = (hall: HallId, list: { m: Marker; w: number; h: number; old?: THREE.Mesh }[]): void => {
      const items = list
        .flatMap((s) => {
          const img = s.old
            ? ((s.old.material as THREE.MeshStandardMaterial).map?.image as HTMLCanvasElement | undefined)
            : drawBoard(String(s.m.extras.kind), s.w, s.h);
          return img ? [{ ...s, img }] : [];
        })
        .map((s) => {
          const k = Math.min(1, 250 / Math.max(s.w, 0.6) / (s.img.width / s.w) + (s.m.type === 'board' ? 0.35 : 0));
          return { ...s, pw: Math.max(8, Math.round(s.img.width * k)), ph: Math.max(8, Math.round(s.img.height * k)), x: 0, y: 0 };
        })
        .sort((a, b) => b.ph - a.ph);
      if (!items.length) return;
      let x = 2;
      let y = 2;
      let row = 0;
      for (const s of items) {
        if (x + s.pw + 4 > W) {
          x = 2;
          y += row + 4;
          row = 0;
        }
        s.x = x;
        s.y = y;
        x += s.pw + 4;
        row = Math.max(row, s.ph);
      }
      const H = THREE.MathUtils.ceilPowerOfTwo(y + row + 4);
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const c = cv.getContext('2d')!;
      c.fillStyle = '#d8d4c8';
      c.fillRect(0, 0, W, H);
      const pos: number[] = [];
      const nor: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (const s of items) {
        c.drawImage(s.img, s.x, s.y, s.pw, s.ph);
        const base = pos.length / 3;
        const n = new THREE.Vector3(0, 0, 1).applyQuaternion(s.m.quaternion);
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          _v.set((sx * s.w) / 2, (sy * s.h) / 2, 0.002).applyQuaternion(s.m.quaternion).add(s.m.position);
          pos.push(_v.x, _v.y, _v.z);
          nor.push(n.x, n.y, n.z);
          uv.push((s.x + (sx > 0 ? s.pw : 0)) / W, 1 - (s.y + (sy > 0 ? 0 : s.ph)) / H);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        if (s.old) {
          s.old.removeFromParent();
          s.old.geometry.dispose();
          const om = s.old.material as THREE.MeshStandardMaterial;
          om.map?.dispose();
          om.dispose();
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = g.quality.anisotropy;
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      this.patch(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `sac:lettering:${hall}`;
      mesh.matrixAutoUpdate = false;
      this.signGroup.add(mesh);
      // a model older or newer than this table may carry a group the table does not know: it is simply never drawn
      const group = this.groups.get(hall);
      if (group) group.push(mesh);
      else this.groups.set(hall, [mesh]);
      mesh.visible = this.want.has(hall);
    };
    for (const [hall, list] of per) this.toLetter.push(() => letter(hall, list));
  }

  isShown(id: HallId): boolean {
    return this.want.has(id);
  }

  update(dt: number, lightsOn: boolean): void {
    const g = this.game;
    this.toLetter.shift()?.();
    // tubes on while the building is open, a trace of daylight otherwise
    const night = g.env?.night ?? 0;
    const target = lightsOn ? 0.34 + 0.1 * night : 0.1 * (1 - night) + 0.02;
    this.level += (target - this.level) * (1 - Math.exp(-dt * 2));
    this.glow.value.set(this.level * 1.06, this.level * 0.97, this.level * 0.8);

    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.12;
    this.want.clear();
    if (this.hero.interiorVisible) {
      const l = this.local(g.camera.position);
      const { x, y, z } = l;
      let at: HallId | null = null;
      for (const id of IDS) if (id !== 'rooftop' && inside(HALLS[id], x, y, z)) at = id;
      if (!at && inside(HALLS.rooftop, x, y, z)) at = 'rooftop';
      if (!at && x > 4.5 && x < 29.7 && y > 3.5 && y < 16.7 && z < 4.6) at = 'foyer'; // the passage belongs to the foyer group
      if (at) {
        this.want.add(at);
        for (const [id, dx, dy, dz, reach] of HALLS[at].next) if (Math.hypot(x - dx, y - dy, z - dz) < reach) this.want.add(id);
        if (at === 'rooftop') this.want.add('rooftop');
      } else {
        for (const id of IDS) if (away(HALLS[id], x, y, z) < HALLS[id].outside) this.want.add(id);
      }
      const ph = this.hallAt({ x: g.player.body.position.x, y: g.player.body.position.y + 0.9, z: g.player.body.position.z });
      if (ph) this.want.add(ph);
    }
    for (const [id, list] of this.groups) {
      const on = this.want.has(id);
      for (const o of list) o.visible = on;
    }
  }
}
