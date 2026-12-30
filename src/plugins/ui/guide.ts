// "Rasta dikhao": a pin and light column at the destination, a moving ribbon on the ground along the
// route, and a screen-edge arrow with the distance left.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { Place } from '../../world/places';
import { pointInPolygon } from '../../world/campus';
import { esc, html, icon, metres, setText, $ } from './dom';
import type { Shell } from './shell';

const PINK = 0xd62f86;
const MAX = 900;
const HALF = 0.5;
const AHEAD = 130;

const VERT = /* glsl */ `
attribute float aAlong;
attribute float aSide;
varying float vAlong;
varying float vSide;
void main() {
  vAlong = aAlong;
  vSide = aSide;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = /* glsl */ `
uniform float uStart;
uniform float uEnd;
uniform float uTime;
varying float vAlong;
varying float vSide;
void main() {
  float d = vAlong - uStart;
  float fade = smoothstep(0.4, 2.4, d) * (1.0 - smoothstep(${(AHEAD * 0.55).toFixed(1)}, ${AHEAD.toFixed(1)}, d)) * smoothstep(0.0, 1.5, uEnd - vAlong);
  float a = abs(vSide);
  float f = fract((vAlong + a * 0.62) / 2.1 - uTime * 0.85);
  float w = fwidth((vAlong + a * 0.62) / 2.1) + 0.01;
  float chev = smoothstep(0.0, w, f) * (1.0 - smoothstep(0.42, 0.42 + w, f)) * (1.0 - smoothstep(0.86, 0.94, a));
  float edge = smoothstep(0.86, 0.9, a);
  vec3 col = mix(vec3(0.98, 0.03, 0.36), vec3(1.0, 0.93, 0.8), max(chev, edge * 0.8));
  gl_FragColor = vec4(col, fade * (0.74 + 0.22 * max(chev, edge)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Guide {
  target: Place | null = null;
  goalX = 0;
  goalZ = 0;
  /** metres still to go, along the route */
  left = 0;
  /** the route in use, for the maps */
  route: { x: number; z: number }[] = [];
  /** bumped whenever target or route changes */
  version = 0;
  readonly el: HTMLElement;

  private goalY = 0;
  private hasDoor = false;
  private xs = new Float32Array(MAX);
  private zs = new Float32Array(MAX);
  private along = new Float32Array(MAX);
  private n = 0;
  private at = 0;
  private timer = 0;
  private sinceRoute = 0;
  private pos = new Float32Array(MAX * 6);
  private alongAttr = new Float32Array(MAX * 2);
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private ribbon: THREE.Mesh;
  private beacon = new THREE.Group();
  private pin: THREE.Mesh;
  private halo: THREE.Mesh;
  private v = new THREE.Vector3();
  private arrow: HTMLElement;
  private dist: HTMLElement;
  private name: HTMLElement;
  private shownOn = false;
  private lastT = '';
  private lastA = '';

  constructor(
    private game: Game,
    private shell: Shell,
  ) {
    const side = new Float32Array(MAX * 2);
    const idx = new Uint16Array((MAX - 1) * 6);
    for (let i = 0; i < MAX; i++) {
      side[i * 2] = -1;
      side[i * 2 + 1] = 1;
      if (i < MAX - 1) idx.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlong', new THREE.BufferAttribute(this.alongAttr, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uStart: { value: 0 }, uEnd: { value: 0 }, uTime: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    });
    this.ribbon = new THREE.Mesh(this.geo, this.mat);
    this.ribbon.name = 'ui_route';
    this.ribbon.frustumCulled = false;
    this.ribbon.matrixAutoUpdate = false;
    this.ribbon.renderOrder = 4;
    this.ribbon.visible = false;

    // light column: vertex alpha fades it out towards the sky
    const col = new THREE.CylinderGeometry(0.55, 0.9, 46, 20, 1, true);
    const cp = col.attributes.position;
    const rgba = new Float32Array(cp.count * 4);
    const base = new THREE.Color(PINK);
    for (let i = 0; i < cp.count; i++) rgba.set([base.r, base.g, base.b, cp.getY(i) > 0 ? 0 : 0.62], i * 4);
    col.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    col.translate(0, 23, 0);
    const colMesh = new THREE.Mesh(col, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    colMesh.renderOrder = 5;
    // map pin: one lathe, tip down
    const prof = [[0.02, 0], [0.2, 0.36], [0.44, 0.78], [0.58, 1.12], [0.6, 1.36], [0.52, 1.62], [0.32, 1.84], [0, 1.92]].map((p) => new THREE.Vector2(p[0], p[1]));
    this.pin = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), new THREE.MeshStandardMaterial({ color: PINK, roughness: 0.45, emissive: PINK, emissiveIntensity: 0.55 }));
    const ringGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
    this.halo = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.halo.position.y = 0.12;
    this.beacon.add(colMesh, this.pin, this.halo);
    this.beacon.name = 'ui_beacon';
    this.beacon.visible = false;
    game.scene.add(this.ribbon, this.beacon);

    this.el = html(`<div class="bu-wp" hidden><span class="bu-wp-arrow">${icon('arrow')}</span><span class="bu-wp-tag"><b></b><i></i></span></div>`);
    this.arrow = $(this.el, '.bu-wp-arrow');
    this.name = $(this.el, 'b');
    this.dist = $(this.el, 'i');
    shell.root.appendChild(this.el);

    game.events.on('guide', ({ placeId }) => this.set(placeId));
    // keep the guide out of people's photos
    game.events.on('photoMode', ({ on }) => (this.beacon.visible = this.ribbon.visible = !on && !!this.target));
  }

  private set(id: string | null): void {
    const p = id ? this.game.places.get(id) : undefined;
    this.version++;
    if (!p) {
      this.target = null;
      this.route = [];
      this.n = 0;
      this.ribbon.visible = this.beacon.visible = false;
      return;
    }
    this.target = p;
    this.hasDoor = !!p.door;
    this.goalX = p.door?.x ?? p.x;
    this.goalZ = p.door?.z ?? p.z;
    this.goalY = this.groundAt(this.goalX, this.goalZ);
    this.beacon.position.set(this.goalX, this.goalY, this.goalZ);
    this.name.textContent = p.name.length > 17 && p.short ? p.short : p.name;
    this.compute();
    this.beacon.visible = this.ribbon.visible = true;
  }

  private groundAt(x: number, z: number): number {
    const h = this.game.campus.heightAt(x, z);
    const g = this.game.physics.groundBelow(x, h + 1.4, z, 3);
    return g !== null && g > h - 0.1 ? g : h;
  }

  private compute(): void {
    const g = this.game;
    const p = g.player.body.position;
    const direct = Math.hypot(this.goalX - p.x, this.goalZ - p.z);
    const legs = direct > 12 ? g.nav?.route(p.x, p.z, this.goalX, this.goalZ) : null;
    const pts = [{ x: p.x, z: p.z }, ...(legs ?? []), { x: this.goalX, z: this.goalZ }];
    this.route = pts;
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const step = Math.max(1.6, total / (MAX - 2));
    let n = 0;
    let acc = 0;
    let next = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1e-4) continue;
      while (next <= acc + len && n < MAX - 1) {
        const t = (next - acc) / len;
        this.xs[n] = a.x + (b.x - a.x) * t;
        this.zs[n] = a.z + (b.z - a.z) * t;
        this.along[n++] = next;
        next += step;
      }
      acc += len;
    }
    this.xs[n] = this.goalX;
    this.zs[n] = this.goalZ;
    this.along[n++] = total;
    this.n = n;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      let dx = this.xs[i1] - this.xs[i0];
      let dz = this.zs[i1] - this.zs[i0];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const y = this.groundAt(this.xs[i], this.zs[i]) + 0.1;
      this.pos.set([this.xs[i] + dz * HALF, y, this.zs[i] - dx * HALF, this.xs[i] - dz * HALF, y, this.zs[i] + dx * HALF], i * 6);
      this.alongAttr[i * 2] = this.alongAttr[i * 2 + 1] = this.along[i];
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAlong.needsUpdate = true;
    this.at = 0;
    this.left = total;
    this.sinceRoute = 0;
    this.mat.uniforms.uStart.value = 0;
    this.mat.uniforms.uEnd.value = total;
    this.version++;
    this.window();
  }

  /** Draw only the stretch that is close enough to be visible. */
  private window(): void {
    const from = Math.max(0, this.at - 2);
    let to = this.at;
    while (to < this.n - 1 && this.along[to] < this.along[this.at] + AHEAD) to++;
    this.geo.setDrawRange(from * 6, Math.max(0, (to - from) * 6));
  }

  private arrived(px: number, pz: number): boolean {
    const t = this.target!;
    const d = Math.hypot(this.goalX - px, this.goalZ - pz);
    if (d < (this.hasDoor ? 4.5 : Math.max(5, t.radius))) return true;
    const b = t.osm ? this.game.campus.buildingsById.get(t.osm) : undefined;
    return !!b && d < 200 && pointInPolygon(px, pz, b.outer);
  }

  update(dt: number): void {
    const t = this.target;
    if (!t) return;
    const time = this.game.elapsed;
    this.mat.uniforms.uTime.value = time;
    this.pin.position.y = 2.5 + Math.sin(time * 2.4) * 0.28;
    this.pin.rotation.y = time;
    const k = (time * 0.6) % 1;
    this.halo.scale.setScalar(0.8 + k * 2.6);
    (this.halo.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;

    const u = this.mat.uniforms.uStart;
    u.value += (this.along[this.at] - u.value) * Math.min(1, dt * 6);
    this.sinceRoute += dt;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.15;
    const p = this.game.player.body.position;
    if (this.arrived(p.x, p.z)) {
      const name = t.name;
      this.game.events.emit('guide', { placeId: null });
      this.game.events.emit('toast', { text: `Pahunch gaye: ${esc(name)}`, kind: 'friend', ms: 3200 });
      this.shell.sfx('goal', 0.5);
      return;
    }
    let best = this.at;
    let bd = Infinity;
    for (let i = Math.max(0, this.at - 12); i < Math.min(this.n, this.at + 45); i++) {
      const d = (this.xs[i] - p.x) ** 2 + (this.zs[i] - p.z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    const off = Math.sqrt(bd);
    if (off > (this.route.length > 2 ? 14 : 5) && this.sinceRoute > 1.5) this.compute();
    else if (best !== this.at) {
      this.at = best;
      this.window();
    }
    this.left = this.along[this.n - 1] - this.along[this.at] + (off > 3 ? off : 0);
    setText(this.dist, metres(this.left));
  }

  /** After the camera has moved: place the tag over the pin, or clamp it to the edge with an arrow. */
  late(): void {
    const on = !!this.target;
    if (on !== this.shownOn) {
      this.shownOn = on;
      this.el.hidden = !on;
    }
    if (!on) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const v = this.v.set(this.goalX, this.goalY + 5.2, this.goalZ).project(this.game.camera);
    const behind = v.z > 1;
    let x = (v.x * 0.5 + 0.5) * w;
    let y = (0.5 - v.y * 0.5) * h;
    if (behind) {
      x = w - x;
      y = h * 2;
    }
    const mx = Math.min(74, w * 0.16);
    const top = w < 700 ? 150 : 92;
    const bottom = h - (h < 500 ? 110 : w < 700 ? 320 : 165);
    let deg = 180; // on screen: the arrow points down at the pin
    if (behind || x < mx || x > w - mx || y < top || y > bottom) {
      const cx = w / 2;
      const cy = (top + bottom) / 2;
      const dx = x - cx;
      const dy = y - cy;
      const s = Math.min(Math.abs(dx) > 1e-3 ? (w / 2 - mx) / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-3 ? (bottom - top) / 2 / Math.abs(dy) : 1e9);
      x = cx + dx * Math.min(1, s);
      y = cy + dy * Math.min(1, s);
      deg = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI);
    }
    const tr = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    if (tr !== this.lastT) this.el.style.transform = this.lastT = tr;
    const ar = `rotate(${deg}deg)`;
    if (ar !== this.lastA) this.arrow.style.transform = this.lastA = ar;
  }
}
