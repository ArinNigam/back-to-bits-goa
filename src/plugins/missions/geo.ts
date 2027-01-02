// Where things are, for the missions: points given in a model's own frame (x, y, z up, metres, as in blender/*.py)
// turned into world points, and a few markers with a measured fallback.
import * as THREE from 'three';
import type { Game } from '../../core/game';
import type { V3 } from './engine';

export type Frame = (x: number, y: number, z: number) => V3;

/** Points of a model's frame -> world. The model must be loaded. */
export function frame(g: Game, heroId: string): Frame {
  const hero = g.heroes.get(heroId);
  if (!hero) throw new Error(`model ${heroId} is not loaded`);
  hero.root.updateMatrixWorld(true);
  const m = hero.root.matrixWorld.clone();
  const t = new THREE.Vector3();
  return (x, y, z) => {
    t.set(x, z, -y).applyMatrix4(m);
    return { x: t.x, y: t.y, z: t.z };
  };
}

/** Wait for a model (far ones arrive in the background). */
export async function need(g: Game, ...ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => g.heroes.whenLoaded(id)));
}

export function marker(g: Game, heroId: string, type: string, name: string, fallback: V3): V3 {
  const m = g.heroes.marker(heroId, type, name);
  return m ? { x: m.position.x, y: m.position.y, z: m.position.z } : fallback;
}

/** The spot outside a place's main door. */
export function entrance(g: Game, place: string, fallback: V3): V3 {
  for (const m of g.heroes.markers('entrance')) if (m.extras.place === place) return { x: m.position.x, y: m.position.y, z: m.position.z };
  return fallback;
}

/** A point on the open ground. */
export function ground(g: Game, x: number, z: number): V3 {
  const h = g.campus.heightAt(x, z);
  return { x, y: g.physics.groundBelow(x, h + 1.6, z, 4) ?? h, z };
}

export const heading = (from: V3, to: V3): number => Math.atan2(to.x - from.x, to.z - from.z);
export const up = (p: V3, dy: number): V3 => ({ x: p.x, y: p.y + dy, z: p.z });
export const dist = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.z - b.z);
