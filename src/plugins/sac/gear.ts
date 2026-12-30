// Bats, rackets, ball and shuttle for the small games: tiny vertex-coloured meshes sharing one material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
}
const merge = (list: THREE.BufferGeometry[]) => mergeGeometries(list, false)!;

/** table tennis bat: blade in the x-y plane, handle towards -y, red face +z, black face -z */
export function batGeometry(): THREE.BufferGeometry {
  const face = (c: string, z: number) => paint(new THREE.CylinderGeometry(0.078, 0.078, 0.004, 18).rotateX(Math.PI / 2).translate(0, 0, z), c);
  return merge([
    paint(new THREE.CylinderGeometry(0.08, 0.08, 0.007, 18).rotateX(Math.PI / 2), '#c49a62'),
    face('#c3282d', 0.0055),
    face('#1c1c1f', -0.0055),
    paint(new THREE.BoxGeometry(0.026, 0.105, 0.022).translate(0, -0.122, 0), '#a8743f'),
  ]);
}

/** badminton racket: grip at the origin, head towards +y, strings in the x-y plane */
export function racketGeometry(): THREE.BufferGeometry {
  const parts = [
    paint(new THREE.CylinderGeometry(0.014, 0.015, 0.18, 8).translate(0, 0.0, 0), '#f1efe8'),
    paint(new THREE.CylinderGeometry(0.0045, 0.0045, 0.24, 6).translate(0, 0.2, 0), '#23262b'),
    paint(new THREE.TorusGeometry(0.115, 0.0055, 6, 26).scale(0.88, 1.12, 1).translate(0, 0.448, 0), '#c22d34'),
  ];
  for (let i = -4; i <= 4; i++) {
    const k = i / 5;
    const l = Math.sqrt(1 - k * k);
    parts.push(paint(new THREE.BoxGeometry(0.0016, 0.25 * l, 0.0016).translate(k * 0.1, 0.448, 0), '#eceade'));
    parts.push(paint(new THREE.BoxGeometry(0.2 * l, 0.0016, 0.0016).translate(0, 0.448 + k * 0.128, 0), '#eceade'));
  }
  return merge(parts);
}

/** shuttlecock, cork towards -y; drawn about 1.4 times life size so that it can be followed */
export function shuttleGeometry(): THREE.BufferGeometry {
  const k = 1.4;
  const cone = new THREE.CylinderGeometry(0.034 * k, 0.013 * k, 0.06 * k, 16, 1, true).translate(0, 0.042 * k, 0);
  const inner = cone.clone().scale(0.93, 1, 0.93);
  inner.setIndex([...inner.index!.array].reverse());
  inner.attributes.normal.array.forEach((v, i, a) => (a[i] = -v));
  return merge([
    paint(cone, '#fbfaf4'),
    paint(inner, '#dcd9cd'),
    paint(new THREE.TorusGeometry(0.02 * k, 0.0014 * k, 4, 14).rotateX(Math.PI / 2).translate(0, 0.03 * k, 0), '#8e9094'),
    paint(new THREE.SphereGeometry(0.0135 * k, 10, 7).translate(0, 0.008 * k, 0), '#efe2c4'),
  ]);
}

export function ballGeometry(r: number, color = '#ffffff'): THREE.BufferGeometry {
  return paint(new THREE.SphereGeometry(r, 14, 10), color);
}

/** soft round shadow that lies on a surface */
export function blob(size: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, 'rgba(0,0,0,.62)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.renderOrder = 2;
  return m;
}
