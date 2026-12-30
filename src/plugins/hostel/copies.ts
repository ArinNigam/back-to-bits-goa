// Only AH-2 has a furnished room 217, washrooms and common room. The other five hostels are the same shell, so
// their room-217 doorway, its window, the washroom doorways and the common room are shut here: one small mesh for all of them
// (one draw call) plus a static collider per door. The model says where with MK_shut markers
// (position = centre, scale = half extents, kind = 'door' | 'pane').
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Hero } from '../../world/hero';
import { COPY_COMMON } from './lines';

const DOOR = new THREE.Color('#E2D8BC');
const DOOR_EDGE = new THREE.Color('#CDBF9C');
const PANE = new THREE.Color('#27343B');

// unit cube faces: normal, then the four corners (counter-clockwise seen from outside)
const FACES: [number[], number[][]][] = [
  [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]],
  [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
  [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
  [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
  [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
  [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
];

export function shutCopies(game: Game, hero: Hero): THREE.Mesh | null {
  const list = hero.markers.filter((m) => m.type === 'shut' && m.placement !== hero.id);
  if (!list.length) return null;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const m of list) {
    const pane = m.extras.kind === 'pane';
    // the thin axis of a door is its face: the two big faces are lighter than the edges
    const thin = Math.min(m.scale.x, m.scale.y, m.scale.z);
    for (const [fn, corners] of FACES) {
      const base = pos.length / 3;
      n.set(fn[0], fn[1], fn[2]);
      const big = Math.abs(n.x) * m.scale.x + Math.abs(n.y) * m.scale.y + Math.abs(n.z) * m.scale.z <= thin + 1e-6;
      const c = pane ? PANE : big ? DOOR : DOOR_EDGE;
      n.applyQuaternion(m.quaternion);
      for (const k of corners) {
        v.set(k[0] * m.scale.x, k[1] * m.scale.y, k[2] * m.scale.z).applyQuaternion(m.quaternion).add(m.position);
        pos.push(v.x, v.y, v.z);
        nor.push(n.x, n.y, n.z);
        col.push(c.r, c.g, c.b);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    if (!pane) game.physics.addBoxQuat(m.position, m.scale, m.quaternion);
    // the common-room door of the other hostels can be tried, and stays shut
    if (m.name === 'common_l') {
      game.interact.add({
        id: `hostel:shut:${m.placement}:common`,
        position: m.position,
        radius: 1.5,
        maxDy: 1.4,
        label: 'Open the door',
        onUse: () => {
          game.events.emitAny('sfx', { name: 'thud', x: m.position.x, y: m.position.y, z: m.position.z, volume: 0.6 });
          game.events.emit('toast', { text: COPY_COMMON, kind: 'info', ms: 3200 });
        },
      });
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
  mat.name = 'hostel_shut';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'hostel:shut';
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  game.scene.add(mesh);
  return mesh;
}
