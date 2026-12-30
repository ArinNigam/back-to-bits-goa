// Room number plates (MK_plate markers): maroon with white bold digits, beside every door.
// All plates of one hostel are one mesh with a shared digit atlas, hidden when the hostel is far.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Hero, Marker } from '../../world/hero';

const CELL_W = 48;
const CELL_H = 80;

function atlas(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = CELL_H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6b1f2a';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#f6f1e6';
  ctx.font = `800 ${Math.round(CELL_H * 0.72)}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let d = 0; d < 10; d++) ctx.fillText(String(d), d * CELL_W + CELL_W / 2, CELL_H * 0.54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

export interface PlateSet {
  mesh: THREE.Mesh;
  centre: THREE.Vector3;
  radius: number;
}

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _n = new THREE.Vector3();

/** One mesh per placement (the hostel itself and each exterior copy). */
export function buildPlates(game: Game, hero: Hero): PlateSet[] {
  const byPlacement = new Map<string, Marker[]>();
  for (const m of hero.markers) {
    if (m.type !== 'plate') continue;
    const list = byPlacement.get(m.placement) ?? [];
    list.push(m);
    byPlacement.set(m.placement, list);
  }
  if (!byPlacement.size) return [];
  const map = atlas(game.quality.anisotropy);
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  material.name = 'hostel_plates';
  const out: PlateSet[] = [];
  const uw = CELL_W / 512;
  for (const [placement, list] of byPlacement) {
    const pos = new Float32Array(list.length * 3 * 4 * 3);
    const nor = new Float32Array(list.length * 3 * 4 * 3);
    const uv = new Float32Array(list.length * 3 * 4 * 2);
    const idx = new Uint32Array(list.length * 3 * 6);
    let v = 0;
    let t = 0;
    for (const m of list) {
      const text = String(m.extras.text ?? m.name).padStart(3, '0').slice(-3);
      const w = Number(m.extras.w ?? 0.2);
      const h = Number(m.extras.h ?? 0.125);
      _x.set(1, 0, 0).applyQuaternion(m.quaternion);
      _y.set(0, 1, 0).applyQuaternion(m.quaternion);
      _n.set(0, 0, 1).applyQuaternion(m.quaternion);
      for (let k = 0; k < 3; k++) {
        const d = text.charCodeAt(k) - 48;
        const x0 = -w / 2 + (w * k) / 3;
        const x1 = x0 + w / 3;
        // the digit cells are narrower than a third of the plate: take a little maroon from both sides
        const u0 = (Number.isFinite(d) && d >= 0 && d <= 9 ? d : 0) * uw;
        const corners: [number, number, number, number][] = [
          [x0, -h / 2, u0, 0],
          [x1, -h / 2, u0 + uw, 0],
          [x1, h / 2, u0 + uw, 1],
          [x0, h / 2, u0, 1],
        ];
        const base = v / 3;
        for (const [cx, cy, cu, cv] of corners) {
          pos[v] = m.position.x + _x.x * cx + _y.x * cy + _n.x * 0.003;
          pos[v + 1] = m.position.y + _x.y * cx + _y.y * cy + _n.y * 0.003;
          pos[v + 2] = m.position.z + _x.z * cx + _y.z * cy + _n.z * 0.003;
          nor[v] = _n.x;
          nor[v + 1] = _n.y;
          nor[v + 2] = _n.z;
          uv[(v / 3) * 2] = cu;
          uv[(v / 3) * 2 + 1] = cv;
          v += 3;
        }
        idx.set([base, base + 1, base + 2, base, base + 2, base + 3], t);
        t += 6;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = `hostel:plates:${placement}`;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    game.scene.add(mesh);
    out.push({ mesh, centre: geo.boundingSphere!.center.clone(), radius: geo.boundingSphere!.radius });
  }
  return out;
}
