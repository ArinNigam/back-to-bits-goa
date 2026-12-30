// The low flight. The airport is about five kilometres west of campus, so every few minutes an airliner on
// final approach crosses from the east, gear down, close enough to stop a lecture. One draw call for the
// aircraft and one for its lights; other plugins follow it through the `ambient` service.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Game } from '../../core/game';
import { GLSL_LOOK, GLSL_OUT, effectMesh, look, quadGeometry } from '../weather/look';

const HEADING = (100 * Math.PI) / 180; // of the nose from -z towards -x: a little south of due west
const SPEED = 72;
const FROM = -3600; // metres along the line; 0 is over the campus
const TO = 4300;
const LOW = 165; // above the lawns
const SLOPE = 0.036;

const LIGHT_VERT = /* glsl */ `
${GLSL_LOOK}
attribute vec4 aLamp;  // place on the aircraft, size
attribute vec4 aTone;  // colour; kind: 0 steady 1 strobe 2 beacon 3 landing light
uniform float uDark, uPx;
varying vec2 vUv;
varying vec3 vCol;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec3 w = (modelMatrix * vec4(aLamp.xyz, 1.0)).xyz;
  float d = distance(w, cameraPosition);
  float t = uTime, k = 0.8;
  if (aTone.w > 2.5) {
    // landing lights point forward and down
    vec3 nose = normalize((modelMatrix * vec4(0.0, -0.12, 1.0, 0.0)).xyz);
    k = 0.12 + 3.2 * pow(max(dot(nose, (cameraPosition - w) / d), 0.0), 5.0);
  } else if (aTone.w > 1.5) k = 1.4 * smoothstep(0.12, 0.0, abs(fract(t * 0.9) - 0.5));
  else if (aTone.w > 0.5) { float f = fract(t * 0.85); k = 2.4 * (step(f, 0.05) + step(abs(f - 0.14), 0.025)); }
  k *= mix(0.3, 1.0, uDark) * exp(-uFogDen * d * 0.45);
  if (k < 0.01) return;
  vec4 mv = viewMatrix * vec4(w, 1.0);
  float r = max(aLamp.w * (0.6 + 0.4 * uDark), d * uPx * 3.2);
  mv.xy += position.xy * r;
  mv.z += 2.5;
  gl_Position = projectionMatrix * mv;
  vUv = position.xy;
  vCol = aTone.rgb * k;
}`;
const LIGHT_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
void main() {
  float r = length(vUv);
  float a = smoothstep(0.3, 0.05, r) + 0.3 * pow(max(0.0, 1.0 - r), 2.6);
  gl_FragColor = vec4(vCol * a, 1.0);
  ${GLSL_OUT}
}`;

/** A single-aisle airliner, nose towards +z, in metres. Plain colours, no real livery. */
function airliner(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string, shade?: (x: number, y: number, z: number, c: THREE.Color) => void) => {
    const q = g.index ? g.toNonIndexed() : g;
    q.deleteAttribute('uv');
    const p = q.getAttribute('position');
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      c.set(color);
      shade?.(p.getX(i), p.getY(i), p.getZ(i), c);
      col.set([c.r, c.g, c.b], i * 3);
    }
    q.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(q);
  };
  /** flat panel with a little thickness, from outline points in its own plane */
  const panel = (pts: number[][], t: number, color: string, place: (g: THREE.BufferGeometry) => void) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: t, bevelEnabled: false });
    g.translate(0, 0, -t / 2);
    place(g);
    add(g, color);
  };
  const R = 1.98;
  const body = new THREE.LatheGeometry(
    [[0.02, 18.6], [0.7, 18.2], [1.25, 17.4], [1.7, 16], [R, 13.6], [R, -8], [1.75, -12], [1.05, -16.5], [0.35, -18.9], [0.02, -19]].map(([r, z]) => new THREE.Vector2(r, z)),
    14,
  );
  body.rotateX(Math.PI / 2);
  // cheat line, cockpit glass and a grey belly are all vertex colours
  add(body.toNonIndexed(), '#eef0f2', (_x, y, z, c) => {
    if (y < -0.9) c.set('#b9c0c7');
    if (z > 15.4 && z < 17.6 && y > 0.45) c.set('#20262c');
    if (z < -13.4) c.set('#d9642c');
  });
  // window strip on each side
  for (const s of [-1, 1]) {
    const w = new THREE.PlaneGeometry(25, 0.34);
    w.rotateY((s * Math.PI) / 2);
    w.translate(s * (R + 0.015), 0.42, 1.2);
    add(w, '#39434d');
  }
  for (const s of [-1, 1]) {
    // wing: swept, slight dihedral, winglet
    panel([[0, 3.4], [16.9, -4.6], [16.9, -6.1], [5.6, -3.2], [0, -3.4]], 0.42, '#c9ced3', (g) => {
      g.rotateX(Math.PI / 2);
      g.scale(s, -1, 1);
      g.translate(s * 1.3, 0, 0);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - Math.abs(p.getX(i)) / 24) - 1.15 + (Math.abs(p.getX(i)) - 1.3) * 0.09);
    });
    panel([[0, 0], [1.4, 0], [0.7, 2], [0.1, 2]], 0.12, '#d9642c', (g) => {
      g.rotateY(Math.PI / 2);
      g.translate(s * 18.15, 0.3, -4.7);
    });
    // flaps hang out on approach
    panel([[0, 0], [8.6, -0.7], [8.6, -1.6], [0, -1.7]], 0.12, '#aab1b8', (g) => {
      g.rotateX(Math.PI / 2 + 0.5);
      g.scale(s, 1, 1);
      g.translate(s * 2.4, -1.35, -2.9);
    });
    panel([[0, 1.6], [5.6, -1.4], [5.6, -2.4], [0, -1.6]], 0.2, '#c9ced3', (g) => {
      g.rotateX(Math.PI / 2);
      g.scale(s, 1, 1);
      g.translate(s * 0.6, 0.95, -16.3);
    });
    const engine = new THREE.CylinderGeometry(1.02, 0.78, 4.1, 12);
    engine.rotateX(Math.PI / 2);
    engine.translate(s * 5.7, -2.15, 2.3);
    add(engine, '#dfe3e6', (_x, _y, z, c) => {
      if (z > 4.2) c.set('#8c949c');
    });
    const intake = new THREE.CircleGeometry(0.86, 12);
    intake.translate(s * 5.7, -2.15, 4.37);
    add(intake, '#1b1f23');
    const strut = new THREE.BoxGeometry(0.3, 2, 0.3);
    strut.translate(s * 3.4, -2.7, -1.4);
    add(strut, '#9aa1a8');
    const wheels = new THREE.CylinderGeometry(0.58, 0.58, 1, 10);
    wheels.rotateZ(Math.PI / 2);
    wheels.translate(s * 3.4, -3.7, -1.4);
    add(wheels, '#17191b');
  }
  panel([[0, 0], [5.4, 0], [7.2, 6.4], [5.1, 6.4]], 0.26, '#d9642c', (g) => {
    g.rotateY(Math.PI / 2);
    g.translate(0, 1.5, -11.6);
  });
  const nose = new THREE.BoxGeometry(0.24, 1.9, 0.24);
  nose.translate(0, -2.6, 13.2);
  add(nose, '#9aa1a8');
  const nw = new THREE.CylinderGeometry(0.4, 0.4, 0.5, 10);
  nw.rotateZ(Math.PI / 2);
  nw.translate(0, -3.6, 13.2);
  add(nw, '#17191b');
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

/** place x, y, z, size, r, g, b, kind. Port (left, +x here) red, starboard green. */
const LAMPS = [
  [18.2, 0.4, -4.6, 1.1, 1, 0.06, 0.04, 0],
  [-18.2, 0.4, -4.6, 1.1, 0.05, 1, 0.22, 0],
  [0, 0.6, -19.1, 0.9, 1, 0.95, 0.85, 0],
  [18.2, 0.5, -5.6, 1.8, 1, 1, 1, 1],
  [-18.2, 0.5, -5.6, 1.8, 1, 1, 1, 1],
  [0, 2.15, 0, 1.4, 1, 0.08, 0.04, 2],
  [0, -2.2, 0, 1.4, 1, 0.08, 0.04, 2],
  [2.2, -1.1, 3.2, 2.6, 1, 0.94, 0.8, 3],
  [-2.2, -1.1, 3.2, 2.6, 1, 0.94, 0.8, 3],
  [0, -2.4, 13.4, 1.8, 1, 0.94, 0.8, 3],
];

export class Plane {
  /** shared with the audio plugin */
  readonly state = { x: 0, y: 500, z: 0, active: false };
  readonly body: THREE.Mesh;
  readonly lights: THREE.Mesh;
  private wait = 40 + Math.random() * 30;
  private s = 0;
  private side = 0;
  private told = false;
  private base = 70;
  private u: Record<string, THREE.IUniform>;
  private dir = new THREE.Vector3(-Math.sin(HEADING), 0, -Math.cos(HEADING));

  constructor(private game: Game) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.body = new THREE.Mesh(airliner(), m);
    this.body.name = 'life_plane';
    this.body.matrixAutoUpdate = false;
    this.body.visible = false;
    this.body.rotation.set(-0.045, Math.atan2(this.dir.x, this.dir.z), 0, 'YXZ'); // nose held up on approach
    const g = quadGeometry();
    g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(new Float32Array(LAMPS.flatMap((l) => l.slice(0, 4))), 4));
    g.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(LAMPS.flatMap((l) => l.slice(4))), 4));
    g.instanceCount = LAMPS.length;
    this.u = { ...look, uDark: { value: 0 }, uPx: { value: 0.001 } };
    this.lights = effectMesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 'life_plane_lights', 7);
    this.lights.visible = false;
    game.scene.add(this.body, this.lights);
    this.base = game.campus.heightAt(26, 36);
  }

  /** Start a pass now, `from` metres before the campus (used by the tests). */
  pass(from = FROM, side = (Math.random() - 0.5) * 60): void {
    this.s = from;
    this.side = side;
    this.told = false;
    this.state.active = true;
  }

  update(dt: number): void {
    const g = this.game;
    const st = this.state;
    if (!st.active) {
      this.wait -= dt;
      if (this.wait > 0) return;
      this.pass();
    }
    this.s += SPEED * dt;
    if (this.s > TO) {
      st.active = false;
      this.body.visible = this.lights.visible = false;
      // every four or five minutes; fewer land in a storm
      this.wait = (150 + Math.random() * 130) * (g.env.weather === 'storm' ? 1.8 : 1);
      return;
    }
    // the line runs over the lawns between the A side and the academic block
    st.x = 90 + this.dir.x * this.s + this.dir.z * this.side;
    st.z = -45 + this.dir.z * this.s - this.dir.x * this.side;
    st.y = this.base + LOW - this.s * SLOPE;
    this.body.position.set(st.x, st.y, st.z);
    this.body.rotation.z = Math.sin(this.s * 0.004) * 0.02;
    this.body.updateMatrix();
    this.lights.matrix.copy(this.body.matrix);
    this.lights.matrixWorldNeedsUpdate = true;
    this.body.matrixWorldNeedsUpdate = true;
    this.body.visible = this.lights.visible = true;
    this.u.uDark.value = g.env.night;
    this.u.uPx.value = (2 * Math.tan((g.camera.fov * Math.PI) / 360)) / Math.max(1, g.renderer.domElement.height);
    // the audio layer follows `state` for the long approach; this is the roar as it goes over
    if (!this.told && this.s > -210) {
      this.told = true;
      g.events.emitAny('sfx', { name: 'plane', x: st.x, y: st.y, z: st.z, volume: 2, radius: 1200 });
    }
  }
}
