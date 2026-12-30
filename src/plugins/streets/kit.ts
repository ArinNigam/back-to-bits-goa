// Shared context of the builders: batches, sign helper, lamps, seats.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import { mulberry32 } from '../../world/campus';
import { Batch } from './batch';
import { Geo } from './geo';
import { LAMP_HEADS, lampBollard, lampCurl, lampGlow, lampSolar, lampSteel, lampTwin, posts, type LampKind } from './models';
import { Tiles } from './roads';
import type { Need, Site } from './site';
import { face, roundFace, type SignSheet, type Tile } from './signs';

export interface Seat {
  x: number;
  y: number;
  z: number;
  /** direction the sitter faces */
  heading: number;
  /** seat height above y */
  h: number;
  /** usable width */
  w: number;
  spot: string | null;
  /** index of the swing this seat hangs from */
  swing?: number;
}

export interface Swing {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** rope length */
  len: number;
  color: string;
}

/** Everything a builder can add to. */
export class Kit {
  readonly seats: Seat[] = [];
  readonly swings: Swing[] = [];
  readonly road = new Tiles();
  readonly pools = new Tiles();
  readonly signs: Batch[] = [];
  readonly rand = mulberry32(20260101);
  readonly lampAt: { x: number; z: number; kind: LampKind }[] = [];
  readonly count: Record<string, number> = {};
  /** lamp heads for the halo sprites: x, y, z, size */
  readonly halos: number[] = [];
  private lampGeo = {} as Record<LampKind, { near: number; far: number; glow: number }>;
  private cache = new Map<string, number>();

  constructor(
    readonly game: Game,
    readonly site: Site,
    readonly props: Batch,
    readonly glow: Batch,
    /** vertex colours times the shared plaster texture: buildings and sculptures */
    readonly plaster: Batch,
    /** smooth, shiny things: solar panels, water in tanks */
    readonly shiny: Batch,
    /** painted per instance */
    readonly vehicles: Batch,
    readonly sheet: SignSheet,
    private signMaterial: (page: number) => THREE.Material,
  ) {
    const make = { curl: lampCurl, twin: lampTwin, steel: lampSteel, solar: lampSolar } as const;
    for (const k of Object.keys(LAMP_HEADS) as LampKind[]) {
      const near = k === 'bollard' ? props.geo(lampBollard()) : props.geo(make[k](false));
      this.lampGeo[k] = { near, far: k === 'bollard' ? near : props.geo(make[k](true)), glow: glow.geo(lampGlow(k)) };
    }
  }

  tally(what: string, n = 1): void {
    this.count[what] = (this.count[what] ?? 0) + n;
  }

  /** one shared geometry per key in the props batch */
  geo(key: string, make: () => THREE.BufferGeometry): number {
    let g = this.cache.get(key);
    if (g === undefined) this.cache.set(key, (g = this.props.geo(make())));
    return g;
  }

  h(x: number, z: number): number {
    return this.site.h(x, z);
  }

  /** lowest ground under a footprint, so nothing hovers on a slope */
  low(x: number, z: number, r: number): number {
    return Math.min(this.h(x, z), this.h(x + r, z), this.h(x - r, z), this.h(x, z + r), this.h(x, z - r));
  }

  high(x: number, z: number, r: number): number {
    return Math.max(this.h(x, z), this.h(x + r, z), this.h(x - r, z), this.h(x, z + r), this.h(x, z - r));
  }

  /** nearest free spot to the wanted one, within `reach` metres */
  find(x: number, z: number, r: number, need: Need = {}, reach = 6): [number, number] | null {
    if (this.site.take(x, z, r, need)) return [x, z];
    for (let d = 1; d <= reach; d += 1) {
      const n = Math.max(6, Math.round(d * 5));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + d;
        const px = x + Math.cos(a) * d;
        const pz = z + Math.sin(a) * d;
        if (this.site.take(px, pz, r, need)) return [px, pz];
      }
    }
    return null;
  }

  lamp(kind: LampKind, x: number, z: number, ry: number): void {
    const y = this.low(x, z, 0.2);
    const g = this.lampGeo[kind];
    const small = kind === 'bollard';
    this.props.put(g.near, x, y, z, ry, small ? { far: 0.6 } : { far: 2.2, lod: g.far, near: 0.3 });
    this.glow.put(g.glow, x, y, z, ry, { far: small ? 1 : 4 });
    const [r, h] = kind === 'twin' ? [0.2, 3] : kind === 'steel' ? [0.13, 4] : kind === 'bollard' ? [0.1, 0.5] : [0.13, 2.4];
    this.game.physics.addCylinder(x, y + h, z, h, r);
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const v = new THREE.Vector3();
    let px = 0;
    let pz = 0;
    for (const p of LAMP_HEADS[kind]) {
      v.set(x + p[0] * c + p[2] * s, y + p[1] - 0.12, z - p[0] * s + p[2] * c);
      px += v.x / LAMP_HEADS[kind].length;
      pz += v.z / LAMP_HEADS[kind].length;
      this.halos.push(v.x, v.y, v.z, small ? 0.5 : kind === 'steel' ? 2.3 : 1.7);
      if (kind !== 'twin') this.light(kind, v);
    }
    if (kind === 'twin') this.light(kind, v.set(x, y + 6.1, z));
    this.pool(px, pz, kind === 'steel' ? 7.5 : kind === 'twin' ? 6.5 : kind === 'bollard' ? 1.7 : 4.8, kind === 'bollard' ? 0.32 : 0.5, kind === 'steel' || kind === 'solar');
    this.lampAt.push({ x, z, kind });
    this.tally(`lamp_${kind}`);
  }

  private light(kind: LampKind, v: THREE.Vector3): void {
    if (kind === 'bollard') return; // the painted pool of light is enough at knee height
    const [power, range] = kind === 'steel' ? [46, 20] : kind === 'twin' ? [34, 17] : [22, 13];
    this.game.heroes.addLight(v, kind === 'steel' || kind === 'solar' ? '#fff1da' : '#ffd6a0', power, range);
  }

  /** soft disc of light on the ground, following its shape */
  private pool(x: number, z: number, r: number, k: number, cool: boolean): void {
    const g = this.pools.get(x, z);
    const base = cool ? new THREE.Color('#fff0da') : new THREE.Color('#ffcf94');
    const rings = r > 3 ? [0, 0.3, 0.62, 1] : [0, 0.5, 1];
    const seg = r > 3 ? 12 : 8;
    const start = g.pos.length / 3;
    const c = new THREE.Color();
    rings.forEach((q, i) => {
      c.copy(base).multiplyScalar(k * (1 - q) ** 1.6);
      g.color(c);
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const px = x + Math.cos(a) * r * q;
        const pz = z + Math.sin(a) * r * q;
        g.vert(px, this.h(px, pz) + 0.05, pz, 0, 1, 0, 0, 0);
        if (i === 0) continue;
      }
    });
    for (let i = 1; i < rings.length; i++) {
      for (let s = 0; s < seg; s++) {
        const a = start + (i - 1) * seg + s;
        const b = start + (i - 1) * seg + ((s + 1) % seg);
        if (i > 1) g.tri(a, b, a + seg);
        g.tri(b, b + seg, a + seg);
      }
    }
  }

  private signBatch(page: number): Batch {
    return (this.signs[page] ??= new Batch(`signs${page}`, this.signMaterial(page), false));
  }

  /** put lettering made in a sign's own frame (facing +z) at a place */
  letters(page: number, g: Geo, x: number, y: number, z: number, ry: number, far = 0.8): void {
    const b = this.signBatch(page);
    b.put(b.geo(g.build()), x, y, z, ry, { far });
  }

  /** A framed board. Bottom edge at height `y0` above the ground; `post` null = no posts. */
  board(x: number, z: number, ry: number, y0: number, w: number, h: number, tiles: { t: Tile; x: number; y: number; w: number; h: number }[], o: { back?: string; post?: string; both?: boolean; posts?: 1 | 2; far?: number } = {}): void {
    const y = this.low(x, z, 0.15);
    const g = new Geo();
    g.color(o.back ?? '#5b6164').box(0, y0 + h / 2, 0, w + 0.05, h + 0.05, 0.035, '');
    const n = o.posts ?? (w > 0.9 ? 2 : 1);
    const gap = n === 2 ? w - 0.3 : 0;
    g.color(o.post ?? '#7d8486');
    for (const px of n === 2 ? [-gap / 2, gap / 2] : [0]) {
      g.cyl(px, -0.1, -0.05, y0 + h + 0.05, 0.034, 0.034, 6);
      const c = Math.cos(ry);
      const s = Math.sin(ry);
      this.game.physics.addCylinder(x + px * c - 0.05 * s, y + (y0 + h) / 2, z - px * s - 0.05 * c, (y0 + h) / 2, 0.06);
    }
    this.props.put(this.props.geo(g.build()), x, y, z, ry, { far: 0.9 });
    const pages = new Map<number, Geo>();
    for (const side of o.both ? [0, Math.PI] : [0]) {
      for (const q of tiles) {
        let p = pages.get(q.t.page);
        if (!p) pages.set(q.t.page, (p = new Geo()));
        p.at(0, 0, 0, side, () => face(p!, q.t, q.x, y0 + h / 2 + q.y, 0.024, q.w, q.h));
      }
    }
    for (const [page, p] of pages) this.letters(page, p, x, y, z, ry, o.far ?? 0.7);
    this.tally('sign');
  }

  /** round or eight-sided plate on one post */
  plate(x: number, z: number, ry: number, t: Tile, r: number, seg: number, color: string): void {
    const y = this.low(x, z, 0.1);
    const g = new Geo();
    const cy = 2.15;
    const turn = seg === 8 ? Math.PI / 8 : 0;
    g.color('#7d8486').cyl(0, -0.1, -0.04, cy + 0.4, 0.032, 0.032, 6);
    g.color(color);
    const m = g.vert(0, cy, -0.004, 0, 0, -1, 0, 0);
    for (let i = 0; i <= seg; i++) g.vert(Math.cos(turn + (i / seg) * Math.PI * 2) * r, cy + Math.sin(turn + (i / seg) * Math.PI * 2) * r, -0.004, 0, 0, -1, 0, 0);
    for (let i = 0; i < seg; i++) g.tri(m, m + i + 2, m + i + 1);
    this.props.put(this.props.geo(g.build()), x, y, z, ry, { far: 0.8 });
    const p = new Geo();
    roundFace(p, t, 0, cy, 0.004, r, seg, turn);
    this.letters(t.page, p, x, y, z, ry);
    this.game.physics.addCylinder(x, y + 1.2, z, 1.2, 0.06);
    this.tally('sign');
  }

  seat(s: Seat): void {
    this.seats.push(s);
  }

  /** small box collider turned with the prop */
  solid(x: number, y: number, z: number, w: number, h: number, d: number, ry: number): void {
    this.game.physics.addBox(x, y + h / 2, z, w / 2, h / 2, d / 2, ry);
  }

  postsGeo(h: number, gap: number): number {
    return this.geo(`posts${h}_${gap}`, () => posts(h, gap));
  }
}
