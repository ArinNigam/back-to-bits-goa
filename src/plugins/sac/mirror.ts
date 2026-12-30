// The mirror walls of the dance hall and the gym. A real reflection is drawn only on the high tiers and only
// while the player stands in that hall; otherwise the pale glass of the model is seen.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { Game } from '../../core/game';
import type { HallId, Halls } from './halls';

export class Mirrors {
  private list: { mesh: Reflector; hall: HallId }[] = [];
  /** scene parts that never show up in an indoor mirror */
  private skip: THREE.Object3D[] = [];
  private scan = 0;

  constructor(
    private game: Game,
    private halls: Halls,
  ) {
    if (game.quality.tier !== 'high' && game.quality.tier !== 'ultra') return;
    for (const m of halls.hero.markersOf('mirror')) {
      const h = Number(m.extras.h);
      const spans = m.extras.panels
        ? String(m.extras.panels)
            .split(';')
            .map((s) => s.split(',').map(Number))
        : [[-Number(m.extras.w) / 2, Number(m.extras.w) / 2]];
      const pos: number[] = [];
      const idx: number[] = [];
      // the panels are given along the building; the mirror's own x axis may run the other way
      const along = new THREE.Vector3(1, 0, 0).applyQuaternion(m.quaternion).dot(new THREE.Vector3(1, 0, 0).transformDirection(halls.hero.root.matrixWorld)) < 0 ? -1 : 1;
      for (const [a, b] of spans) {
        const n = pos.length / 3;
        const x0 = Math.min(a * along, b * along);
        const x1 = Math.max(a * along, b * along);
        pos.push(x0, -h / 2, 0, x1, -h / 2, 0, x1, h / 2, 0, x0, h / 2, 0);
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      const mesh = new Reflector(geo, { textureWidth: 1024, textureHeight: 576, clipBias: 0.003, color: 0x8e9090, multisample: 0 });
      mesh.name = `sac:mirror:${m.name}`;
      mesh.position.copy(m.position).add(new THREE.Vector3(0, 0, 0.004).applyQuaternion(m.quaternion));
      mesh.quaternion.copy(m.quaternion);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      const draw = mesh.onBeforeRender;
      mesh.onBeforeRender = (r, s, c, g, mat, gr) => {
        const hidden = this.skip.filter((o) => o.visible);
        for (const o of hidden) o.visible = false;
        draw.call(mesh, r, s, c, g, mat, gr);
        for (const o of hidden) o.visible = true;
      };
      this.list.push({ mesh, hall: m.name as HallId });
      halls.signGroup.add(mesh);
    }
  }

  update(dt: number): void {
    if (!this.list.length) return;
    const g = this.game;
    const b = g.player.body.position;
    const at = this.halls.hallAt({ x: b.x, y: b.y + 0.9, z: b.z });
    let any = false;
    for (const m of this.list) {
      m.mesh.visible = m.hall === at && this.halls.isShown(m.hall);
      any ||= m.mesh.visible;
    }
    this.scan -= dt;
    if (!any || this.scan > 0) return;
    this.scan = 1;
    // keep lights (their number is baked into the shaders), people, this building and its lettering
    const hasLight = (o: THREE.Object3D) => {
      let f = false;
      o.traverse((c) => (f ||= (c as THREE.Light).isLight === true));
      return f;
    };
    this.skip = g.scene.children.filter((o) => o !== g.heroes.group && o !== g.player.avatar?.root && !/npc|people|sac|^sky$/i.test(o.name) && !hasLight(o));
    for (const o of g.heroes.group.children) if (o !== this.halls.hero.root && o !== this.halls.signGroup && !(o as THREE.Light).isLight) this.skip.push(o);
  }
}
