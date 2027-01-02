// Light columns for mission markers and targets: a handful of meshes sharing one geometry.
import * as THREE from 'three';
import type { Game } from '../../core/game';

export class Beacons {
  private geo: THREE.CylinderGeometry;
  private live = new Set<THREE.Mesh>();
  show = true;

  constructor(private game: Game) {
    const col = new THREE.CylinderGeometry(0.42, 0.7, 1, 14, 1, true);
    col.translate(0, 0.5, 0);
    const cp = col.attributes.position;
    const rgba = new Float32Array(cp.count * 4);
    for (let i = 0; i < cp.count; i++) rgba.set([1, 1, 1, cp.getY(i) > 0.5 ? 0 : 0.6], i * 4);
    col.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    this.geo = col;
  }

  add(p: { x: number; y: number; z: number }, color: number, tall = 14, wide = 1): () => void {
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.position.set(p.x, p.y - 0.05, p.z);
    m.scale.set(tall > 8 ? wide * 1.4 : wide * 0.7, tall, tall > 8 ? wide * 1.4 : wide * 0.7);
    m.renderOrder = 5;
    m.frustumCulled = false;
    m.name = 'mission_beacon';
    m.visible = this.show;
    this.game.scene.add(m);
    this.live.add(m);
    return () => {
      if (!this.live.delete(m)) return;
      this.game.scene.remove(m);
      (m.material as THREE.Material).dispose();
    };
  }

  setShow(on: boolean): void {
    this.show = on;
    for (const m of this.live) m.visible = on;
  }

  update(time: number): void {
    for (const m of this.live) (m.material as THREE.MeshBasicMaterial).opacity = 0.75 + 0.25 * Math.sin(time * 3 + m.position.x);
  }
}
