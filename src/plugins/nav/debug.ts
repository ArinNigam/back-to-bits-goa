// ?navdebug: draws the whole graph (roads white, lawn links green, shortcuts yellow, entrances
// magenta) and a sample route from the player, so the network can be checked by eye.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { E_ENTRANCE, E_LAWN, E_LINK, NavGraph } from './graph';

export class NavDebug {
  private lines: THREE.LineSegments | null = null;
  private routeLine: THREE.Line;
  private routeGeo = new THREE.BufferGeometry();
  private routePos = new Float32Array(3 * 600);
  private timer = 0;
  private builtEdges = -1;
  private label: HTMLElement;
  private target: { x: number; z: number } | null = null;

  constructor(
    private game: Game,
    private nav: NavGraph,
  ) {
    this.routeGeo.setAttribute('position', new THREE.BufferAttribute(this.routePos, 3));
    this.routeGeo.setDrawRange(0, 0);
    this.routeLine = new THREE.Line(this.routeGeo, new THREE.LineBasicMaterial({ color: 0xff3b6b, depthTest: false, transparent: true }));
    this.routeLine.frustumCulled = false;
    this.routeLine.renderOrder = 999;
    game.scene.add(this.routeLine);
    this.label = document.createElement('div');
    this.label.style.cssText = 'position:absolute;left:12px;bottom:12px;font:12px/1.4 ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,.55);padding:6px 9px;border-radius:6px;white-space:pre';
    game.ui.appendChild(this.label);
    const to = game.url.get('navto');
    if (to) {
      const [x, z] = to.split(',').map(Number);
      if (Number.isFinite(x) && Number.isFinite(z)) this.target = { x, z };
    }
  }

  private build(): void {
    const nav = this.nav;
    if (this.lines) {
      this.game.scene.remove(this.lines);
      this.lines.geometry.dispose();
    }
    const pos: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    for (let e = 0; e < nav.ea.length; e++) {
      const a = nav.ea[e];
      const b = nav.eb[e];
      if (!nav.hasLiveEdge(e)) continue;
      const t = nav.etype[e];
      const inMain = nav.main[a] === 1;
      if (!inMain) c.set(0xff2222);
      else if (t === E_LAWN) c.set(0x49e06a);
      else if (t === E_LINK) c.set(0xffd23f);
      else if (t === E_ENTRANCE) c.set(0xff4df0);
      else if (nav.ecovered[e]) c.set(0x58c7ff);
      else c.set(0xffffff);
      pos.push(nav.nx[a], nav.ny[a] + 0.35, nav.nz[a], nav.nx[b], nav.ny[b] + 0.35, nav.nz[b]);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.9 }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 998;
    this.game.scene.add(this.lines);
    this.builtEdges = nav.stats.edges;
  }

  update(dt: number): void {
    const nav = this.nav;
    if (this.builtEdges !== nav.stats.edges) this.build();
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 1.5;
    const p = this.game.player.body.position;
    const to = this.target ?? this.game.places.get('library') ?? { x: 258, z: -50 };
    const t0 = performance.now();
    const r = nav.route(p.x, p.z, to.x, to.z);
    const ms = performance.now() - t0;
    let n = 0;
    if (r) {
      for (const q of r) {
        if (n >= 600) break;
        this.routePos[n * 3] = q.x;
        this.routePos[n * 3 + 1] = this.game.campus.heightAt(q.x, q.z) + 0.6;
        this.routePos[n * 3 + 2] = q.z;
        n++;
      }
    }
    this.routeGeo.setDrawRange(0, n);
    this.routeGeo.attributes.position.needsUpdate = true;
    const s = nav.stats;
    this.label.textContent =
      `nav: ${s.mainNodes}/${s.nodes} nodes  ${s.edges} edges (road ${s.road}, lawn ${s.lawn}, link ${s.link}, door ${s.entrance})\n` +
      `components ${s.components}  built in ${s.buildMs} ms  removed by physics ${s.removedByPhysics}\n` +
      `route to ${to.x.toFixed(0)},${to.z.toFixed(0)}: ${r ? r.length + ' points, ' + NavGraph.length(r).toFixed(0) + ' m' : 'none'} in ${ms.toFixed(2)} ms`;
  }
}
