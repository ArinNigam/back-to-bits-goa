// Where people take pictures on this campus, and how busy each spot is through the day.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { NavGraph } from '../nav/graph';
import { BLOCKED } from '../nav/mask';

type XZ = [number, number];

export interface GroupSpot {
  id: string;
  /** place id: which lines people use when they are talked to */
  place: string;
  /** where the group stands, about */
  at: XZ;
  /** which way from the group the photographer stands (need not be of length one): their backs are to the view */
  to: XZ;
  /** how far the photographer steps back */
  dist: number;
  /** under a roof on purpose (the Spine) */
  roof?: boolean;
  /** how much people want a picture here at hour h, 0..1 */
  pull: (h: number) => number;
}

/** 1 between a and b, falling off over `f` hours */
const win = (h: number, a: number, b: number, f = 0.5): number => (h >= a && h <= b ? 1 : h < a ? Math.max(0, 1 - (a - h) / f) : Math.max(0, 1 - (h - b) / f));
const golden = (h: number): number => win(h, 16.8, 18.7, 0.5);

export const GROUP_SPOTS: GroupSpot[] = [
  // the forecourt: the Dome behind them (it is to the north-east)
  { id: 'dome', place: 'b_dome', at: [204, -141], to: [-0.72, 0.69], dist: 4.6, pull: (h) => 0.95 * win(h, 8, 21.5) },
  { id: 'dome2', place: 'b_dome', at: [199.5, -152], to: [-0.8, 0.6], dist: 4.2, pull: (h) => 0.45 * win(h, 10, 20) + 0.45 * golden(h) },
  // the name wall on both sides of the main gate: on the footpath, looking along the wall as in everybody's first picture
  { id: 'gate_w', place: 'main_gate', at: [-255.7, 420], to: [0.75, -0.66], dist: 4, pull: (h) => 0.72 * win(h, 8.5, 19.5) },
  { id: 'gate_e', place: 'main_gate', at: [-224.4, 419.5], to: [-0.55, -0.83], dist: 4, pull: (h) => 0.4 * win(h, 10, 19) },
  // the lawns towards sunset, the sun behind them
  { id: 'lawns', place: 'central_lawns', at: [12, 41], to: [0.95, -0.3], dist: 4.2, pull: (h) => 0.12 * win(h, 8, 21) + 0.8 * golden(h) },
  { id: 'lawns2', place: 'central_lawns', at: [27, 24], to: [0.9, -0.42], dist: 3.8, pull: (h) => 0.55 * golden(h) },
  // the curved front of the library
  { id: 'library', place: 'library', at: [246.5, -59.6], to: [-0.76, -0.65], dist: 4.4, pull: (h) => 0.5 * win(h, 9.5, 21) },
  // along the Spine in the evening
  { id: 'spine', place: 'd_spine', at: [410.2, -122.9], to: [-0.97, 0.25], dist: 4.4, roof: true, pull: (h) => 0.15 * win(h, 9, 23) + 0.8 * win(h, 18.3, 22.6) },
];

/** how many groups there are on the whole campus */
export function groupsAt(h: number): number {
  if (h >= 23.4 || h < 6.6) return 0;
  if (h < 9) return 1;
  if (h >= 16.6 && h < 18.9) return 5;
  if (h < 20.5) return 3;
  return 2;
}

export function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The spots in use at this hour (they change every hour of the game's clock). */
export function busySpots(h: number, rain: number, day = 0): Set<string> {
  const out = new Set<string>();
  if (rain > 0.25) return out;
  const n = groupsAt(h);
  if (!n) return out;
  const epoch = Math.floor(h) + day * 24;
  GROUP_SPOTS.map((s, i) => ({ id: s.id, w: s.pull(h) * (0.72 + 0.28 * hash(i + 1, epoch)) }))
    .filter((s) => s.w > 0.08)
    .sort((a, b) => b.w - a.w)
    .slice(0, n)
    .forEach((s) => out.add(s.id));
  return out;
}

/** The covered way of the Spine as it really stands (its line was moved after the first map). */
export function spineAxis(game: Game): { x: number; z: number; ux: number; uz: number; len: number } | null {
  const w = game.service<{ segments: { family: string; length: number; from: { x: number; z: number }; to: { x: number; z: number } }[] }>('walkways');
  let best: { x: number; z: number; ux: number; uz: number; len: number } | null = null;
  for (const s of w?.segments ?? []) {
    if (s.family !== 'spine' || (best && s.length <= best.len)) continue;
    const l = Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z) || 1;
    best = { x: s.from.x, z: s.from.z, ux: (s.to.x - s.from.x) / l, uz: (s.to.z - s.from.z) / l, len: s.length };
  }
  return best;
}

/** Can somebody stand at (x, z)? Returns the height of the ground there, or null. */
export function standable(game: Game, x: number, z: number, level: number | null, roof: boolean, room = 0.42): number | null {
  const nav = game.nav as NavGraph | null;
  if (nav && nav.ground(x, z) === BLOCKED) return null;
  if (!game.boundary.contains(x, z)) return null;
  if (!roof && game.terrain.surfaceAt(x, z) === 'asphalt') return null; // not on the road
  const ph = game.physics;
  const y0 = (level ?? game.campus.heightAt(x, z)) + 1.4;
  const y = ph.groundBelow(x, y0, z, 4);
  if (y === null || y0 - y < 0.05 || (level !== null && Math.abs(y - level) > 0.4)) return null;
  // even ground under both feet: not across a kerb or the edge of a planter
  for (let i = 0; i < 4; i++) {
    const g = ph.groundBelow(x + (i === 0 ? 0.24 : i === 1 ? -0.24 : 0), y + 0.6, z + (i === 2 ? 0.24 : i === 3 ? -0.24 : 0), 2);
    if (g === null || Math.abs(g - y) > 0.055) return null;
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (ph.raycast(x, y + 0.42, z, Math.cos(a), 0, Math.sin(a), room) || ph.raycast(x, y + 1.15, z, Math.cos(a), 0, Math.sin(a), room)) return null;
  }
  if (!roof && ph.raycast(x, y + 1.9, z, 0, 1, 0, 40)) return null;
  return y;
}

export interface Layout {
  /** index 0 = the photographer */
  slots: THREE.Vector3[];
  /** round the phone afterwards; index 0 = who holds it */
  round: THREE.Vector3[];
  /** the middle of the posing row, chest high */
  middle: THREE.Vector3;
}

const SIDE = 0.62; // (two people of radius 0.27 and the 0.03 the mover keeps between them, and a little air)

/**
 * Work out where everybody stands: the row as wished if it is free, otherwise the nearest place (and the nearest
 * angle) where the ground is level, nothing is in the way, and the photographer sees everybody.
 */
export function layout(game: Game, spot: GroupSpot, people: number): Layout | null {
  let [cx, cz] = spot.at;
  let [tx, tz] = spot.to;
  if (spot.id === 'spine') {
    const a = spineAxis(game);
    if (a) {
      const k = Math.min(26, a.len * 0.4);
      cx = a.x + a.ux * k;
      cz = a.z + a.uz * k;
      tx = -a.ux;
      tz = -a.uz;
    }
  }
  const base = Math.atan2(tx, tz);
  const n = people - 1;
  for (const r of [0, 0.7, 1.4, 2.2, 3.2, 4.4]) {
    const around = r === 0 ? 1 : 8;
    for (let k = 0; k < around; k++) {
      const x = cx + Math.cos((k / around) * Math.PI * 2) * r;
      const z = cz + Math.sin((k / around) * Math.PI * 2) * r;
      const level = standable(game, x, z, null, !!spot.roof);
      if (level === null) continue;
      for (const turn of [0, 0.2, -0.2, 0.42, -0.42]) {
        for (const dist of [spot.dist, spot.dist - 0.8]) {
          const out = tryAt(game, spot, x, z, level, base + turn, dist, n);
          if (out) return out;
        }
      }
    }
  }
  return null;
}

function tryAt(game: Game, spot: GroupSpot, x: number, z: number, level: number, a: number, dist: number, n: number): Layout | null {
  const fx = Math.sin(a);
  const fz = Math.cos(a);
  const put = (f: number, s: number, room?: number): THREE.Vector3 | null => {
    const px = x + fx * f - fz * s;
    const pz = z + fz * f + fx * s;
    const y = standable(game, px, pz, level, !!spot.roof, room);
    return y === null ? null : new THREE.Vector3(px, y, pz);
  };
  const cam = put(dist, 0);
  if (!cam) return null;
  const slots = [cam];
  for (let i = 0; i < n; i++) {
    const s = (i - (n - 1) / 2) * SIDE;
    // a shallow bow: the ones at the ends stand a little closer to the camera
    const p = put(0.12 * Math.abs(s), s);
    if (!p) return null;
    const dx = p.x - cam.x;
    const dz = p.z - cam.z;
    const d = Math.hypot(dx, dz);
    if (game.physics.raycast(cam.x, cam.y + 1.5, cam.z, dx / d, (p.y - cam.y) / d, dz / d, d)) return null;
    slots.push(p);
  }
  // round the one who took it: left, right, then behind the shoulders
  const round = [cam];
  for (const [f, s] of [[-0.12, 0.64], [-0.12, -0.64], [0.56, 0.36], [0.56, -0.36], [-0.66, 0.38], [-0.66, -0.38]]) {
    if (round.length > n) break;
    const p = put(dist + f, s, 0.3);
    if (p) round.push(p);
  }
  if (round.length <= n) return null;
  const middle = new THREE.Vector3(x, level + 1.3, z);
  return { slots, round, middle };
}
