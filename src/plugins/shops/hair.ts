// The haircut: a small hair mesh on the head bone. Everything is made here from a sphere.
import * as THREE from 'three';
import type { Avatar } from '../../player/avatar';
import type { HairStyle } from './data';

export const HAIR_COLOURS = ['#1d1613', '#5a2f1a', '#a4501f', '#7a1f33', '#c79a4b'];

/** Fraction of hair at a direction on the head (0 = skin). x = the wearer's left, y = up, z = forward. */
function cover(style: HairStyle | 'beard', x: number, y: number, z: number): number {
  const s = THREE.MathUtils.smoothstep;
  if (style === 'beard') return s(z, 0.05, 0.3) * s(-y, 0.22, 0.42) * (1 - s(-y, 0.93, 1));
  // hairline: high on the forehead, round the ears, low in the neck
  const line = z > 0.25 ? 0.46 - 0.1 * Math.abs(x) : THREE.MathUtils.lerp(-0.5, 0.1, s(z, -0.5, 0.25));
  const edge = style === 'fauji' ? line + 0.1 : line;
  return s(y, edge, edge + 0.12);
}

function lift(style: HairStyle | 'beard', x: number, y: number, z: number): number {
  const a = Math.atan2(x, z);
  if (style === 'beard') return 0.045 + 0.012 * Math.sin(a * 40);
  if (style === 'fauji') return 0.035;
  if (style === 'spike') return 0.07 + Math.max(0, y) * (0.12 + 0.14 * Math.abs(Math.sin(x * 11 + 0.6) * Math.cos(z * 9)));
  // side part: a groove on the left, combed over to the right, a little height in front
  const part = Math.exp(-(((x - 0.36) / 0.07) ** 2)) * Math.max(0, y);
  return 0.075 + 0.1 * Math.max(0, y) * Math.max(0, z + 0.35) + 0.03 * (x < 0.36 ? 1 : 0) - 0.09 * part + 0.01 * Math.sin((x - z * 0.4) * 34);
}

function build(style: HairStyle | 'beard'): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 40, 28);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const keep = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = cover(style, x, y, z);
    keep[i] = k;
    const r = 1 + (k > 0 ? lift(style, x, y, z) * k - 0.02 * (1 - k) : -0.05);
    pos.setXYZ(i, x * r, y * r, z * r);
  }
  const src = g.index!;
  const out: number[] = [];
  for (let i = 0; i < src.count; i += 3) {
    const p = src.getX(i);
    const q = src.getX(i + 1);
    const r = src.getX(i + 2);
    if (keep[p] + keep[q] + keep[r] > 0.02) out.push(p, q, r);
  }
  g.setIndex(out);
  g.deleteAttribute('uv');
  // the skull of the figure (src/player/body.ts) in the head bone's frame (centimetres); a beard sits on the chin
  if (style === 'beard') g.scale(5.9, 5.1, 4.8).translate(0, -0.4, 6.0);
  else g.scale(9.8, 11.7, 11.2).translate(0, 10.4, 1.55);
  g.computeVertexNormals();
  return g;
}

export class Hair {
  private mat = new THREE.MeshStandardMaterial({ color: HAIR_COLOURS[0], roughness: 0.72, side: THREE.DoubleSide });
  private meshes = new Map<string, THREE.Mesh>();
  private on = '';

  /** Dresses the head. Cheap to call often: nothing happens when it already looks like that. */
  wear(av: Avatar | null, style: HairStyle | 'zero' | null, beard: boolean, colour: number): void {
    const head = av?.bones.get('Head');
    if (!head) return;
    const key = `${head.uuid}:${style}:${beard}:${colour}`;
    if (key === this.on) return;
    this.on = key;
    this.mat.color.set(HAIR_COLOURS[colour % HAIR_COLOURS.length]);
    this.put(head, 'beard', beard);
    for (const s of ['side', 'fauji', 'spike'] as const) this.put(head, s, style === s);
  }

  private put(head: THREE.Bone, style: HairStyle | 'beard', want: boolean): void {
    let m = this.meshes.get(style);
    if (!m) {
      if (!want) return;
      m = new THREE.Mesh(build(style), this.mat);
      m.name = `shops_hair_${style}`;
      m.castShadow = true;
      this.meshes.set(style, m);
    }
    if (want) head.add(m);
    else m.removeFromParent();
  }
}
